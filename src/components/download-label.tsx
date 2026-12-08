import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  buildLetterHalfPdf,
  buildThermalPdf,
  pdfObjectUrl,
  printLetterHalfSheet,
  printThermal4x6,
} from "@/lib/shipping/label-pdf";
import { getLabelSettings } from "@/lib/server/label-settings";
import { DEFAULT_LABEL_SETTINGS } from "@/lib/shipping/label-templates";
import type { LabelPayload } from "@/lib/shipping/types";
import { Button } from "./ui/button";

function saveBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

type LabelItem = { payload: LabelPayload; weightOz?: number };
type ReadyFile = { url: string; name: string; kind: "4x6" | "letter" };

export function DownloadLabelButtons({
  payload,
  weightOz,
  items,
  filenameBase,
  showPrint = true,
  compact = false,
}: {
  payload?: LabelPayload;
  weightOz?: number;
  items?: LabelItem[];
  filenameBase?: string;
  showPrint?: boolean;
  compact?: boolean;
}) {
  const set = items ?? (payload ? [{ payload, weightOz }] : []);
  const base = filenameBase ?? set[0]?.payload.trackingNumber ?? "parcelship-label";
  const [busy, setBusy] = useState<"4x6" | "letter" | null>(null);
  const [file, setFile] = useState<ReadyFile | null>(null);
  const fileRef = useRef<ReadyFile | null>(null);
  const settingsQ = useQuery({ queryKey: ["label-settings"], queryFn: () => getLabelSettings() });
  const settings = settingsQ.data ?? DEFAULT_LABEL_SETTINGS;
  const disabled = set.length === 0 || busy != null;

  useEffect(() => {
    return () => {
      if (fileRef.current) URL.revokeObjectURL(fileRef.current.url);
    };
  }, []);

  function remember(next: ReadyFile) {
    if (fileRef.current) URL.revokeObjectURL(fileRef.current.url);
    fileRef.current = next;
    setFile(next);
  }

  async function save(kind: "4x6" | "letter") {
    setBusy(kind);
    try {
      const bytes =
        kind === "4x6" ? await buildThermalPdf(set, settings) : await buildLetterHalfPdf(set, settings);
      const name = kind === "4x6" ? `${base}-4x6.pdf` : `${base}-letter.pdf`;
      const url = pdfObjectUrl(bytes);
      remember({ url, name, kind });
      toast.success(kind === "4x6" ? "4×6 PDF is ready below" : "Letter PDF is ready below");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not build PDF");
    } finally {
      setBusy(null);
    }
  }

  const viewer = file ? (
    <div className={compact ? "basis-full" : "sm:col-span-2"}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {file.kind === "4x6" ? "Thermal 4×6" : "Letter ½ sheet"} · if the save is blocked, the PDF is on this page.
        </p>
        <a
          href={file.url}
          download={file.name}
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Save {file.name}
        </a>
      </div>
      <iframe title={file.name} src={file.url} className="h-[720px] w-full rounded-lg border border-border bg-white" />
    </div>
  ) : null;

  if (compact) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={disabled} onClick={() => void save("4x6")}>
          {busy === "4x6" ? "Saving…" : "4×6 thermal"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled}
          onClick={() => void save("letter")}
        >
          {busy === "letter" ? "Saving…" : "Letter ½ sheet"}
        </Button>
        {viewer}
      </div>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="grid gap-2 rounded-lg border border-border bg-card p-4">
        <div className="text-sm font-medium">Thermal 4×6</div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          PDF at 4 inches by 6 inches. One label per page, full bleed — for a thermal label printer.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={disabled} onClick={() => void save("4x6")}>
            {busy === "4x6" ? "Saving…" : "Open 4×6 PDF"}
          </Button>
          {showPrint ? (
            <Button type="button" variant="outline" disabled={disabled} onClick={() => printThermal4x6()}>
              Print 4×6
            </Button>
          ) : null}
        </div>
      </div>
      <div className="grid gap-2 rounded-lg border border-border bg-card p-4">
        <div className="text-sm font-medium">Letter ½ sheet · portrait paper</div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Letter paper stays portrait. The 4×6 label is turned landscape on the top half. Fold or cut at the dashed line.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={disabled} onClick={() => void save("letter")}>
            {busy === "letter" ? "Saving…" : "Open letter PDF"}
          </Button>
          {showPrint ? (
            <Button type="button" variant="outline" disabled={disabled} onClick={() => printLetterHalfSheet()}>
              Print letter
            </Button>
          ) : null}
        </div>
      </div>
      {viewer}
    </div>
  );
}

export function trackingCsv(rows: { trackingNumber: string; serviceName: string | null; toName: string; toCity: string; toState: string; toPostal: string }[]): string {
  const header = "tracking,service,to_name,to_city,to_state,to_postal";
  const lines = rows.map((r) =>
    [r.trackingNumber, r.serviceName ?? "", r.toName, r.toCity, r.toState, r.toPostal]
      .map((v) => `"${v.replaceAll('"', '""')}"`)
      .join(","),
  );
  return [header, ...lines].join("\n");
}

export function downloadText(filename: string, text: string, mime = "text/csv;charset=utf-8") {
  saveBlob(filename, new Blob([text], { type: mime }));
}