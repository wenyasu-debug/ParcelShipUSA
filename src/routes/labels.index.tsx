import { useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RefundInstructions } from "@/components/refund-instructions";
import { DownloadLabelButtons } from "@/components/download-label";
import { LabelSheet } from "@/components/label-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatCents, formatDate, formatWeight } from "@/lib/format";
import { formatTracking } from "@/lib/shipping/label";
import { retryLabel, voidPaidLabel } from "@/lib/server/checkout";
import { releasePendingPaypalLabels } from "@/lib/server/paypal";
import { listShipments } from "@/lib/server/shipments";
import { getMyProfile } from "@/lib/server/profile";
import { isAccountBilling } from "@/lib/shipping/types";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/labels/")({ component: Labels });

function Labels() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["labels"],
    queryFn: () => listShipments({ data: { status: ["labeled", "paid"] } }),
  });
  useEffect(() => {
    let cancel = false;
    void releasePendingPaypalLabels()
      .then(async (res) => {
        if (cancel || res.orders.length === 0) return;
        await qc.invalidateQueries({ queryKey: ["labels"] });
        await qc.invalidateQueries({ queryKey: ["desk-summary"] });
        const failed = res.orders.flatMap((o) => o.labelErrors);
        if (failed.length > 0) toast.error(failed[0]?.reason ?? "Carrier label was not released");
        else toast.success("PayPal payment confirmed. Label released.");
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [qc]);
  const me = useQuery({ queryKey: ["profile"], queryFn: () => getMyProfile() });
  const operator = me.data?.role === "operator";
  const items = q.data ?? [];
  const retryMut = useMutation({
    mutationFn: (id: number) => retryLabel({ data: id }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["labels"] });
      toast.success("Carrier label released");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not retry"),
  });
  const voidMut = useMutation({
    mutationFn: (id: number) => voidPaidLabel({ data: id }),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ["labels"] });
      await qc.invalidateQueries({ queryKey: ["statements"] });
      await qc.invalidateQueries({ queryKey: ["orders"] });
      toast.success(res.billed ? t("labels.voidedBill") : t("labels.voidedPaid"));
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not void the label"),
  });

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">{t("nav.labels")}</p>
          <h1 className="mt-1 font-display text-3xl font-medium">{t("page.labels")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {operator ? t("labels.operatorLead") : t("labels.lead")}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link to="/ship">{t("page.ship")}</Link>
        </Button>
      </div>
      <RefundInstructions operator={operator} />

      {items.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-sm text-muted-foreground">
            {t("labels.empty")}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((s) => (
            <div key={s.id} className="grid min-w-0 gap-3">
              {s.labelPayload ? (
                <LabelSheet
                  payload={s.labelPayload}
                  weightOz={s.weightOz}
                  lengthIn={s.lengthIn}
                  widthIn={s.widthIn}
                  heightIn={s.heightIn}
                />
              ) : (
                <Card>
                  <CardContent className="grid gap-3 py-6">
                    <Badge variant="warn">Awaiting carrier label</Badge>
                    <p className="text-sm">
                      Payment verified. The carrier has not released this label yet.
                    </p>
                    {s.labelError ? (
                      <p className="text-sm text-destructive">{s.labelError}</p>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      disabled={retryMut.isPending}
                      onClick={() => retryMut.mutate(s.id)}
                    >
                      Retry label
                    </Button>
                  </CardContent>
                </Card>
              )}
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{s.toName}</div>
                  {operator && s.accountName ? (
                    <div className="truncate text-xs text-muted-foreground">
                      {s.accountName}
                      {s.billingLevel && isAccountBilling(s.billingLevel)
                        ? s.billingLevel === "monthly"
                          ? " · Monthly bill"
                          : s.billingLevel === "biweekly"
                            ? " · Bi-weekly bill"
                            : " · Weekly bill"
                        : " · Paid"}
                    </div>
                  ) : null}
                  <div className="truncate font-mono text-xs text-muted-foreground">
                    {s.trackingNumber ? formatTracking(s.trackingNumber) : "No tracking yet"}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {formatWeight(s.weightOz)}
                    {s.lengthIn && s.widthIn && s.heightIn
                      ? ` · ${s.lengthIn}×${s.widthIn}×${s.heightIn} in`
                      : ""}
                  </div>
                </div>
                <Badge variant={s.status === "labeled" ? "paid" : "warn"}>
                  {formatCents(s.customerRateCents)}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-2">
                {s.status === "labeled" && s.labelPayload ? (
                  <>
                    <DownloadLabelButtons
                      payload={{
                        ...s.labelPayload,
                        lengthIn: s.lengthIn,
                        widthIn: s.widthIn,
                        heightIn: s.heightIn,
                      }}
                      weightOz={s.weightOz}
                      shipmentIds={[s.id]}
                      compact
                      showPrint={false}
                    />
                    <Button asChild size="sm" variant="ghost">
                      <Link to="/labels/$id" params={{ id: String(s.id) }}>
                        Open
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={voidMut.isPending}
                      onClick={() => {
                        if (!window.confirm(t("labels.voidConfirm"))) return;
                        voidMut.mutate(s.id);
                      }}
                    >
                      {voidMut.isPending ? t("labels.voiding") : t("labels.void")}
                    </Button>
                  </>
                ) : null}
                {s.orderId ? (
                  <Button asChild size="sm" variant="outline">
                    <Link to="/print/$orderId" params={{ orderId: String(s.orderId) }}>
                      Order
                    </Link>
                  </Button>
                ) : null}
              </div>
              <p className="text-xs text-faint">{formatDate(s.labeledAt)}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
