import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { AuthGate } from "@/components/auth-gate";
import { PaymentForm } from "@/components/payment-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCents, formatDate, formatWeight } from "@/lib/format";
import { listStatements } from "@/lib/server/billing";
import { getPaypalPayee, startPaypalStatement } from "@/lib/server/paypal";
import { paypalCheckoutUrl } from "@/lib/shipping/paypal";
import { getMyProfile } from "@/lib/server/profile";
import { isAccountBilling } from "@/lib/shipping/types";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/billing")({ component: BillingPage });

function BillingPage() {
  return (
    <AuthGate>
      <AppShell>
        <Billing />
      </AppShell>
    </AuthGate>
  );
}

function Billing() {
  const { t } = useI18n();
  const me = useQuery({ queryKey: ["profile"], queryFn: () => getMyProfile() });
  const list = useQuery({ queryKey: ["statements"], queryFn: () => listStatements() });
  const payee = useQuery({ queryKey: ["paypal-payee"], queryFn: () => getPaypalPayee() });
  const [payingId, setPayingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const statements = list.data ?? [];
  const open = statements.filter((s) => s.status === "open" && s.totalCents > 0);
  const level = me.data?.billingLevel;
  const account = isAccountBilling(level);
  const period =
    level === "monthly" ? "month" : level === "biweekly" ? "two weeks" : "week";
  const lead =
    level === "monthly"
      ? "Labels print as you ship. The calendar month is due at midnight Pacific on the 1st. Pay it once — not per label."
      : level === "biweekly"
        ? "Labels print as you ship. Each two-week period starts Monday and is due at midnight Pacific on the Monday it ends. Pay it once — not per label."
        : level === "weekly"
          ? "Labels print as you ship. Monday through Sunday is due at midnight Pacific the following Monday. Pay it once — not per label."
          : "This account pays before each label. Statement billing is turned on by the operator.";

  const paypalMut = useMutation({
    mutationFn: (statementId: number) => startPaypalStatement({ data: { statementId } }),
    onSuccess: (res) => {
      const origin = window.location.origin;
      window.location.assign(
        paypalCheckoutUrl({
          email: res.email,
          amountCents: res.amountCents,
          itemName: `Parcelship USA ${period} statement ${res.statementId}`,
          custom: `statement-${res.statementId}`,
          returnUrl: `${origin}/billing?paypal=return`,
          cancelUrl: `${origin}/billing?paypal=cancel`,
        }),
      );
    },
    onError: (err) => setError(err instanceof Error ? err.message : "PayPal could not open"),
  });

  return (
    <div className="grid gap-6">
      <div>
        <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">{t("nav.billing")}</p>
        <h1 className="mt-1 font-display text-3xl font-medium">{t("page.billing")}</h1>
        <p className="mt-1 max-w-xl text-sm text-muted-foreground">{lead}</p>
      </div>

      {statements.length === 0 ? (
        <Card>
          <CardContent className="grid gap-3 py-10">
            <p className="text-sm text-muted-foreground">No statement yet.</p>
            {account ? (
              <Link to="/ship" className="text-sm font-medium text-foreground underline-offset-4 hover:underline">
                Ship a parcel
              </Link>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {statements.map((s) => {
            const dueLabel = formatDate(s.dueAt);
            const openThis = s.status === "open";
            return (
              <Card key={s.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>
                      {s.billingLevel === "monthly" ? "Month" : s.billingLevel === "biweekly" ? "Period" : "Week"} of{" "}
                      {formatDate(s.weekStart)}
                    </CardTitle>
                    <Badge variant={s.status === "paid" ? "paid" : s.overdue ? "warn" : "ink"}>
                      {s.status === "paid" ? "Paid" : s.overdue ? "Due" : "Open"}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="grid gap-4">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <div className="font-mono text-2xl tabular-nums">{formatCents(s.totalCents)}</div>
                      <p className="text-sm text-muted-foreground">
                        {s.shipmentCount} labels
                        {openThis ? ` · due ${dueLabel}` : s.paidAt ? ` · paid ${formatDate(s.paidAt)}` : ""}
                      </p>
                    </div>
                    {openThis && s.totalCents > 0 && payingId !== s.id ? (
                      <Button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setPayingId(s.id);
                        }}
                      >
                        Pay this statement
                      </Button>
                    ) : null}
                  </div>
                  <ul className="grid gap-1 text-sm">
                    {s.orders.flatMap((o) =>
                      o.labels.length > 0
                        ? o.labels.map((label) => (
                            <li key={label.id} className="flex justify-between gap-3 text-muted-foreground">
                              <Link
                                to="/print/$orderId"
                                params={{ orderId: String(o.id) }}
                                className="text-foreground underline-offset-4 hover:underline"
                              >
                                {label.trackingNumber ?? `Order ${o.id}`}
                                {label.weightOz ? ` · ${formatWeight(label.weightOz)}` : ""}
                              </Link>
                              <span className="font-mono tabular-nums text-foreground">
                                {formatCents(label.amountCents)}
                              </span>
                            </li>
                          ))
                        : [
                            <li key={o.id} className="flex justify-between gap-3 text-muted-foreground">
                              <Link
                                to="/print/$orderId"
                                params={{ orderId: String(o.id) }}
                                className="text-foreground underline-offset-4 hover:underline"
                              >
                                Order {o.id} · {o.shipmentCount} labels
                              </Link>
                              <span className="font-mono tabular-nums text-foreground">
                                {formatCents(o.totalCents)}
                              </span>
                            </li>,
                          ],
                    )}
                  </ul>
                  {payingId === s.id ? (
                    <PaymentForm
                      amountCents={s.totalCents}
                      submitting={paypalMut.isPending}
                      error={error}
                      paypalEmail={payee.data?.email}
                      onPaypal={() => {
                        setError(null);
                        paypalMut.mutate(s.id);
                      }}
                    />
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {open.length > 1 ? (
        <p className="text-sm text-muted-foreground">
          Older weeks stay open until each one is paid.
        </p>
      ) : null}
    </div>
  );
}
