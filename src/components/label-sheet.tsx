import { useQuery } from "@tanstack/react-query";
import { BoldLayout, BrandLayout, ClassicLayout, SplitLayout, StandardLayout } from "@/components/label-layouts";
import { getLabelSettings } from "@/lib/server/label-settings";
import {
  DEFAULT_LABEL_SETTINGS,
  type LabelSettings,
} from "@/lib/shipping/label-templates";
import { labelView } from "@/lib/shipping/label-view";
import type { LabelPayload } from "@/lib/shipping/types";
import { cn } from "@/lib/cn";

export function LabelSheet({
  payload,
  weightOz,
  lengthIn,
  widthIn,
  heightIn,
  settings,
}: {
  payload: LabelPayload;
  weightOz?: number;
  lengthIn?: number | null;
  widthIn?: number | null;
  heightIn?: number | null;
  settings?: LabelSettings;
}) {
  const q = useQuery({
    queryKey: ["label-settings"],
    queryFn: () => getLabelSettings(),
    enabled: settings == null,
  });
  const resolved = settings ?? q.data ?? DEFAULT_LABEL_SETTINGS;
  const carrierImage =
    Boolean(payload.labelImageBase64) && payload.labelImageFormat !== "ZPL";

  if (carrierImage) {
    const mime = payload.labelImageFormat === "PNG" ? "image/png" : "image/gif";
    const carrier = payload.serviceName || "Carrier";
    return (
      <article className="label-print relative mx-auto aspect-[4/6] w-full max-w-[400px] overflow-hidden rounded-sm border border-ink bg-white text-ink shadow-[var(--shadow-border)]">
        <img
          src={`data:${mime};base64,${payload.labelImageBase64}`}
          alt={`${carrier} label ${payload.trackingNumber}`}
          className="h-full w-full object-contain"
        />
      </article>
    );
  }

  const view = labelView(payload, weightOz, { lengthIn, widthIn, heightIn });
  const custom = settings != null && resolved.template !== "stock";
  const layout = resolved.template;

  if (!custom) {
    return (
      <article className="label-print relative mx-auto aspect-[4/6] w-full max-w-[400px] overflow-hidden rounded-sm border border-black bg-white text-black">
        <StandardLayout view={view} />
      </article>
    );
  }

  return (
    <article
      className={cn(
        "label-print relative mx-auto aspect-[4/6] w-full max-w-[400px] overflow-hidden rounded-sm border border-ink bg-white text-ink shadow-[var(--shadow-border)]",
      )}
    >
      {layout === "brand" ? (
        <BrandLayout view={view} settings={resolved} />
      ) : layout === "split" ? (
        <SplitLayout view={view} settings={resolved} />
      ) : layout === "bold" ? (
        <BoldLayout view={view} settings={resolved} />
      ) : (
        <ClassicLayout view={view} settings={resolved} />
      )}
    </article>
  );
}
