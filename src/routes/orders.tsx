import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/app-shell";
import { AuthGate } from "@/components/auth-gate";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatCents, formatDateTime } from "@/lib/format";
import { listOrders } from "@/lib/server/checkout";
import { isAccountBilling, orderReleasesLabels } from "@/lib/shipping/types";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/orders")({ component: OrdersPage });

function OrdersPage() {
  return (
    <AuthGate>
      <AppShell>
        <Orders />
      </AppShell>
    </AuthGate>
  );
}

function statusVariant(status: string) {
  if (status === "paid") return "paid" as const;
  if (status === "on_account") return "warn" as const;
  if (status === "failed") return "danger" as const;
  if (status === "pending_payment") return "warn" as const;
  return "default" as const;
}

function statusLabel(status: string) {
  if (status === "on_account") return "on statement";
  return status.replaceAll("_", " ");
}

function Orders() {
  const { t } = useI18n();
  const q = useQuery({ queryKey: ["orders"], queryFn: () => listOrders() });
  const items = q.data ?? [];

  return (
    <div className="grid gap-6">
      <div>
        <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">{t("orders.kicker")}</p>
        <h1 className="mt-1 font-display text-3xl font-medium">{t("page.orders")}</h1>
      </div>
      {items.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-sm text-muted-foreground">
            {t("orders.none")}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-2">
          {items.map((o) => {
            const inner = (
              <>
                <div>
                  <div className="text-sm font-medium">
                    Order {o.id} · {o.shipmentCount} labels
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {formatDateTime(o.createdAt)}
                    {isAccountBilling(o.billingLevel) && o.status === "on_account"
                      ? o.billingLevel === "monthly"
                        ? " · on monthly statement"
                        : o.billingLevel === "biweekly"
                          ? " · on bi-weekly statement"
                          : " · on weekly statement"
                      : o.last4
                        ? ` · ${o.brand ?? "card"} •••• ${o.last4}`
                        : ""}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant={statusVariant(o.status)}>{statusLabel(o.status)}</Badge>
                  <span className="font-mono text-sm tabular-nums">{formatCents(o.totalCents)}</span>
                </div>
              </>
            );
            const className =
              "flex items-center justify-between gap-4 rounded-lg border border-border bg-card px-4 py-4";
            return orderReleasesLabels(o.status) ? (
              <Link
                key={o.id}
                to="/print/$orderId"
                params={{ orderId: String(o.id) }}
                className={className}
              >
                {inner}
              </Link>
            ) : (
              <div key={o.id} className={className}>
                {inner}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
