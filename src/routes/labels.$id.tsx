import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { DownloadLabelButtons } from "@/components/download-label";
import { LabelSheet } from "@/components/label-sheet";
import { RefundInstructions } from "@/components/refund-instructions";
import { PrintPreview } from "@/components/print-preview";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { voidPaidLabel } from "@/lib/server/checkout";
import { formatTracking } from "@/lib/shipping/label";
import { getMyProfile } from "@/lib/server/profile";
import { getShipment } from "@/lib/server/shipments";

export const Route = createFileRoute("/labels/$id")({ component: LabelDetailPage });

function LabelDetailPage() {
  const { id } = Route.useParams();
  return <LabelDetail id={Number(id)} />;
}

function LabelDetail({ id }: { id: number }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["profile"], queryFn: () => getMyProfile() });
  const q = useQuery({
    queryKey: ["shipment", id],
    queryFn: () => getShipment({ data: id }),
  });
  const voidMut = useMutation({
    mutationFn: () => voidPaidLabel({ data: id }),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ["labels"] });
      toast.success(res.billed ? t("labels.voidedBill") : t("labels.voidedPaid"));
      void navigate({ to: "/labels" });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not void the label"),
  });
  const s = q.data;

  if (q.isPending) return <p className="text-sm text-muted-foreground">Loading label…</p>;
  if (!s || !s.labelPayload || !s.trackingNumber) {
    return (
      <div className="grid gap-3">
        <h1 className="font-display text-2xl">Label not available</h1>
        <p className="text-sm text-muted-foreground">
          This shipment has no label. Labels are generated only after payment is verified.
        </p>
        <Button asChild>
          <Link to="/cart">Go to cart</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      <div className="no-print grid gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">Label</p>
            <h1 className="font-mono text-lg">{formatTracking(s.trackingNumber)}</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {s.orderId ? (
              <Button asChild variant="outline">
                <Link to="/print/$orderId" params={{ orderId: String(s.orderId) }}>
                  Print order
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="ghost">
              <Link to="/track" search={{ n: s.trackingNumber }}>
                Track
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={voidMut.isPending}
              onClick={() => {
                if (!window.confirm(t("labels.voidConfirm"))) return;
                voidMut.mutate();
              }}
            >
              {voidMut.isPending ? t("labels.voiding") : t("labels.void")}
            </Button>
          </div>
        </div>
        <DownloadLabelButtons
          payload={{ ...s.labelPayload, lengthIn: s.lengthIn, widthIn: s.widthIn, heightIn: s.heightIn }}
          weightOz={s.weightOz}
          shipmentIds={[s.id]}
          showPrint={false}
        />
        <PrintPreview
          labels={[
            {
              payload: { ...s.labelPayload, lengthIn: s.lengthIn, widthIn: s.widthIn, heightIn: s.heightIn },
              weightOz: s.weightOz,
            },
          ]}
        />
        <RefundInstructions operator={me.data?.role === "operator"} />
      </div>
      <div className="print-root screen-hidden">
        <div>
          <div className="letter-landscape-frame">
            <div className="label-landscape-slot">
              <LabelSheet
                payload={s.labelPayload}
                weightOz={s.weightOz}
                lengthIn={s.lengthIn}
                widthIn={s.widthIn}
                heightIn={s.heightIn}
              />
            </div>
            <p className="letter-fold">Fold / cut · portrait paper · landscape label on the top half</p>
          </div>
        </div>
      </div>
    </div>
  );
}
