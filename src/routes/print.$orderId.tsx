import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { DownloadLabelButtons, downloadText, trackingCsv } from "@/components/download-label";
import { LabelSheet } from "@/components/label-sheet";
import { PrintPreview } from "@/components/print-preview";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { AuthGate } from "@/components/auth-gate";
import { orderReleasesLabels } from "@/lib/shipping/types";
import { formatCents } from "@/lib/format";
import { PRODUCT_NAME } from "@/lib/brand";
import { getOrder } from "@/lib/server/checkout";

export const Route = createFileRoute("/print/$orderId")({ component: PrintPage });

function PrintPage() {
  const { orderId } = Route.useParams();
  return (
    <AuthGate>
      <PrintOrder id={Number(orderId)} />
    </AuthGate>
  );
}

function PrintOrder({ id }: { id: number }) {
  const q = useQuery({
    queryKey: ["order", id],
    queryFn: () => getOrder({ data: id }),
  });
  const data = q.data;
  const labeled = data?.shipments.filter((s) => s.labelPayload && s.trackingNumber) ?? [];

  return (
    <div className="min-h-screen bg-background">
      <header className="no-print mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4">
        <Link to="/desk">
          <Logo />
        </Link>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={labeled.length === 0}
            onClick={() =>
              downloadText(
                `waybill-order-${id}.csv`,
                trackingCsv(
                  labeled.map((s) => ({
                    trackingNumber: s.trackingNumber ?? "",
                    serviceName: s.serviceName,
                    toName: s.toName,
                    toCity: s.toCity,
                    toState: s.toState,
                    toPostal: s.toPostal,
                  })),
                ),
              )
            }
          >
            Tracking CSV
          </Button>
          <Button asChild variant="outline">
            <Link to="/labels">Back to labels</Link>
          </Button>
        </div>
      </header>

      {q.isPending ? (
        <p className="px-4 text-sm text-muted-foreground">Loading order…</p>
      ) : !data || !orderReleasesLabels(data.order.status) ? (
        <div className="mx-auto max-w-lg px-4 py-16">
          <h1 className="font-display text-2xl">Payment not verified</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This order has no labels. {PRODUCT_NAME} does not buy a carrier label until the charge
            clears.
          </p>
        </div>
      ) : (
        <div className="mx-auto grid max-w-4xl gap-8 px-4 py-6">
          <div className="no-print rounded-xl border border-border bg-card p-5">
            <div className="text-xs tracking-[0.16em] uppercase text-muted-foreground">
              Order {data.order.id} ·{" "}
              {data.order.status === "on_account" ? "on statement" : "payment verified"}
            </div>
            <div className="mt-1 font-display text-2xl">{formatCents(data.order.totalCents)}</div>
            <p className="mt-1 text-sm text-muted-foreground">
              {labeled.length} labels
              {data.order.status === "on_account"
                ? " · billed on the open statement"
                : ` · card ending ${data.last4 ?? "••••"}`}
            </p>
            <div className="mt-4">
              <DownloadLabelButtons
                items={labeled
                  .filter((s) => s.labelPayload)
                  .map((s) => ({
                    payload: {
                      ...s.labelPayload!,
                      lengthIn: s.lengthIn,
                      widthIn: s.widthIn,
                      heightIn: s.heightIn,
                    },
                    weightOz: s.weightOz,
                  }))}
                shipmentIds={labeled.filter((s) => s.labelPayload).map((s) => s.id)}
                filenameBase={`waybill-order-${id}`}
                showPrint
              />
            </div>
          </div>
          <PrintPreview
            labels={labeled
              .filter((s) => s.labelPayload)
              .map((s) => ({
                payload: {
                  ...s.labelPayload!,
                  lengthIn: s.lengthIn,
                  widthIn: s.widthIn,
                  heightIn: s.heightIn,
                },
                weightOz: s.weightOz,
              }))}
          />
          <div className="print-root screen-hidden">
            {labeled.map((s) => (
              <div key={s.id} className="break-after-page">
                <div className="letter-landscape-frame">
                  <div className="label-landscape-slot">
                    <LabelSheet
                      payload={s.labelPayload!}
                      weightOz={s.weightOz}
                      lengthIn={s.lengthIn}
                      widthIn={s.widthIn}
                      heightIn={s.heightIn}
                    />
                  </div>
                  <p className="letter-fold">Fold / cut · portrait paper · landscape label on the top half</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
