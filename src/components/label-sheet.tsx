import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BoldLayout, BrandLayout, ClassicLayout, SplitLayout, StandardLayout, UpsOfficialLayout, UspsOfficialLayout } from "@/components/label-layouts";
import { getLabelSettings } from "@/lib/server/label-settings";
import {
  DEFAULT_LABEL_SETTINGS,
  type LabelSettings,
} from "@/lib/shipping/label-templates";
import { hideEasyPostOnUsps } from "@/lib/shipping/label-pdf";
import { labelView } from "@/lib/shipping/label-view";
import type { LabelPayload } from "@/lib/shipping/types";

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
    const raw = `data:${mime};base64,${payload.labelImageBase64}`;
    return <CarrierLabelImage raw={raw} alt={`${payload.serviceName || "Carrier"} label ${payload.trackingNumber}`} png={payload.labelImageFormat === "PNG"} base64={payload.labelImageBase64 ?? ""} />;
  }

  const view = labelView(payload, weightOz, { lengthIn, widthIn, heightIn });
  const layout = resolved.template;

  return (
    <article className="label-print relative mx-auto aspect-[4/6] w-full max-w-[400px] overflow-hidden rounded-sm border border-black bg-white text-black">
      {layout === "ups" ? (
        <UpsOfficialLayout view={view} />
      ) : layout === "usps" ? (
        <UspsOfficialLayout view={view} />
      ) : layout === "brand" ? (
        <BrandLayout view={view} settings={resolved} />
      ) : layout === "split" ? (
        <SplitLayout view={view} settings={resolved} />
      ) : layout === "bold" ? (
        <BoldLayout view={view} settings={resolved} />
      ) : layout === "classic" ? (
        <ClassicLayout view={view} settings={resolved} />
      ) : (
        <StandardLayout view={view} />
      )}
    </article>
  );
}

function CarrierLabelImage({ raw, alt, png, base64 }: { raw: string; alt: string; png: boolean; base64: string }) {
  const [src, setSrc] = useState(raw);
  useEffect(() => {
    if (!png) {
      setSrc(raw);
      return;
    }
    let cancel = false;
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    hideEasyPostOnUsps(bytes)
      .then((cleaned) => {
        if (cancel) return;
        let text = "";
        for (let i = 0; i < cleaned.length; i += 0x8000) {
          text += String.fromCharCode(...cleaned.subarray(i, i + 0x8000));
        }
        setSrc(`data:image/png;base64,${btoa(text)}`);
      })
      .catch(() => setSrc(raw));
    return () => {
      cancel = true;
    };
  }, [raw, png, base64]);
  return (
    <article className="label-print relative mx-auto aspect-[4/6] w-full max-w-[400px] overflow-hidden rounded-sm border border-ink bg-white text-ink shadow-[var(--shadow-border)]">
      <img src={src} alt={alt} className="h-full w-full object-contain [image-rendering:crisp-edges]" />
    </article>
  );
}
