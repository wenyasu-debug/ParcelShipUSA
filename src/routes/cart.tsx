import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { AuthGate } from "@/components/auth-gate";
import { PaymentForm } from "@/components/payment-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { formatCents, formatWeight } from "@/lib/format";
import { releaseOnWeeklyAccount } from "@/lib/server/billing";
import { cancelPaypalCheckout, confirmPaypalCheckout, getPaypalPayee, startPaypalCheckout } from "@/lib/server/paypal";
import { paypalCheckoutUrl } from "@/lib/shipping/paypal";
import { getMyProfile } from "@/lib/server/profile";
import { listCart, removeShipment, updateShipmentService } from "@/lib/server/shipments";
import { SERVICE_CODES, SERVICE_META, isAccountBilling } from "@/lib/shipping/types";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/cart")({ component: CartPage });

function CartPage() {
  return (
    <AuthGate>
      <AppShell>
        <Cart />
      </AppShell>
    </AuthGate>
  );
}

function Cart() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [paypalNote, setPaypalNote] = useState<string | null>(null);
  const cart = useQuery({ queryKey: ["cart"], queryFn: () => listCart() });
  const payee = useQuery({ queryKey: ["paypal-payee"], queryFn: () => getPaypalPayee() });
  const me = useQuery({ queryKey: ["profile"], queryFn: () => getMyProfile() });
  const level = me.data?.billingLevel;
  const account = isAccountBilling(level);
  const note =
    level === "monthly" ? t("cart.monthlyNote") : level === "biweekly" ? t("cart.biweeklyNote") : t("cart.weeklyNote");
  const lead =
    level === "monthly" ? t("cart.monthlyLead") : level === "biweekly" ? t("cart.biweeklyLead") : t("cart.releaseLead");
  const releaseLabel =
    level === "monthly" ? t("cart.monthlyBtn") : level === "biweekly" ? t("cart.biweeklyBtn") : t("cart.releaseBtn");
  const items = cart.data ?? [];
  const total = items.reduce((s, i) => s + (i.customerRateCents ?? 0), 0);

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["cart"] });
    await qc.invalidateQueries({ queryKey: ["desk-summary"] });
  };

  const paypalMut = useMutation({
    mutationFn: () => startPaypalCheckout({ data: { shipmentIds: items.map((i) => i.id) } }),
    onSuccess: async (res) => {
      const origin = window.location.origin;
      const url = paypalCheckoutUrl({
        email: res.email,
        amountCents: res.amountCents,
        itemName: `Parcelship USA labels (${res.shipmentCount})`,
        custom: String(res.orderId),
        returnUrl: `${origin}/cart?paypal=return&order=${res.orderId}`,
        cancelUrl: `${origin}/cart?paypal=cancel&order=${res.orderId}`,
      });
      window.location.assign(url);
    },
    onError: (err) => setError(err instanceof Error ? err.message : "PayPal could not open"),
  });

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const flag = q.get("paypal");
    const orderId = Number(q.get("order"));
    if (flag === "return" && Number.isFinite(orderId) && orderId > 0) {
      setPaypalNote("PayPal payment received. Releasing the carrier label…");
      void confirmPaypalCheckout({ data: { orderId } })
        .then(async (res) => {
          await refresh();
          await qc.invalidateQueries({ queryKey: ["orders"] });
          await qc.invalidateQueries({ queryKey: ["labels"] });
          if (res.labelErrors.length > 0) {
            setPaypalNote(res.labelErrors.map((e) => e.reason).join(" "));
            return;
          }
          void navigate({ to: "/print/$orderId", params: { orderId: String(orderId) } });
        })
        .catch((err) => {
          setPaypalNote(err instanceof Error ? err.message : "PayPal payment could not release the label.");
        });
    }
    if (flag === "cancel" && Number.isFinite(orderId) && orderId > 0) {
      void cancelPaypalCheckout({ data: orderId }).then(async () => {
        setPaypalNote("PayPal payment was canceled. Nothing was charged and no label was printed.");
        await refresh();
      });
    }
    // Restore the cart once if PayPal sent the customer back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const releaseMut = useMutation({
    mutationFn: () =>
      releaseOnWeeklyAccount({ data: { shipmentIds: items.map((i) => i.id) } }),
    onSuccess: async (res) => {
      await refresh();
      await qc.invalidateQueries({ queryKey: ["orders"] });
      await qc.invalidateQueries({ queryKey: ["labels"] });
      await qc.invalidateQueries({ queryKey: ["statements"] });
      toast.success(
        level === "monthly"
          ? "Labels released to this month's statement."
          : level === "biweekly"
            ? "Labels released to this period's statement."
            : "Labels released to this week's statement.",
      );
      void navigate({ to: "/print/$orderId", params: { orderId: String(res.order.id) } });
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Could not release labels"),
  });

  return (
    <div className="grid gap-6">
      <div>
        <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">{t("cart.kicker")}</p>
        <h1 className="mt-1 font-display text-3xl font-medium">
          {account ? t("cart.release") : t("cart.pay")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {account ? lead : t("cart.payLead")}
        </p>
      </div>

      {items.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 py-10">
            <p className="text-sm text-muted-foreground">{t("cart.empty")}</p>
            <div className="flex gap-2">
              <Button asChild>
                <Link to="/ship">{t("desk.one")}</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/ship/bulk">{t("desk.bulk")}</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
          <div className="grid gap-2">
            {items.map((s) => (
              <Card key={s.id}>
                <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">
                      {s.toName} · {s.toCity}, {s.toState} {s.toPostal}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      From {s.fromCity}, {s.fromState} · {formatWeight(s.weightOz)} · Zone {s.zone}
                    </div>
                  </div>
                  {(SERVICE_CODES as readonly string[]).includes(s.serviceCode ?? "") ? (
                    <Select
                      className="sm:w-48"
                      value={s.serviceCode ?? "ground"}
                      onChange={async (e) => {
                        await updateShipmentService({
                          data: { id: s.id, serviceCode: e.target.value },
                        });
                        await refresh();
                      }}
                    >
                      {SERVICE_CODES.map((code) => (
                        <option key={code} value={code}>
                          {SERVICE_META[code].short}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <div className="text-sm sm:w-48">{s.serviceName ?? s.serviceCode}</div>
                  )}
                  <div className="font-mono text-sm tabular-nums">
                    {formatCents(s.customerRateCents)}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await removeShipment({ data: s.id });
                      await refresh();
                    }}
                  >
                    {t("cart.remove")}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
          <Card className="h-fit">
            <CardHeader>
              <CardTitle>{t("cart.checkout")}</CardTitle>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                  {items.length} {t("cart.labels")}
                </span>
                <Badge>{formatCents(total)}</Badge>
              </div>
            </CardHeader>
            <CardContent>
              {paypalNote ? (
                <p className="mb-4 rounded-md bg-secondary px-3 py-2 text-sm">{paypalNote}</p>
              ) : null}
              {me.isPending ? null : account ? (
                <div className="grid gap-4">
                  <p className="text-sm text-muted-foreground">
                    {formatCents(total)} {note}
                  </p>
                  {error ? (
                    <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
                      {error}
                    </p>
                  ) : null}
                  <Button
                    type="button"
                    size="lg"
                    disabled={releaseMut.isPending}
                    onClick={() => {
                      setError(null);
                      releaseMut.mutate();
                    }}
                  >
                    {releaseMut.isPending ? t("cart.releasing") : releaseLabel}
                  </Button>
                </div>
              ) : (
                <PaymentForm
                  amountCents={total}
                  submitting={paypalMut.isPending}
                  error={error}
                  paypalEmail={payee.data?.email}
                  onPaypal={() => {
                    setError(null);
                    paypalMut.mutate();
                  }}
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
