import { useEffect, useRef, useState } from "react";
import { LabelSheet } from "@/components/label-sheet";
import { Button } from "@/components/ui/button";
import { printLetterHalfSheet, printThermal4x6 } from "@/lib/shipping/label-pdf";
import { formatTracking } from "@/lib/shipping/label";
import type { LabelPayload } from "@/lib/shipping/types";

type PreviewLabel = { payload: LabelPayload; weightOz?: number };

const PAPER = {
  "4x6": { w: 4, h: 6, label: "Thermal 4×6" },
  letter: { w: 8.5, h: 11, label: "Letter ½ sheet" },
} as const;

export function PrintPreview({ labels }: { labels: PreviewLabel[] }) {
  const [format, setFormat] = useState<keyof typeof PAPER>("4x6");
  const [index, setIndex] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.45);
  const paper = PAPER[format];
  const label = labels[Math.min(index, Math.max(labels.length - 1, 0))];

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fit = () => {
      const availW = Math.max(el.clientWidth - 48, 160);
      const availH = Math.min(window.innerHeight * 0.62, 560);
      const next = Math.min(availW / (paper.w * 96), availH / (paper.h * 96), 1);
      setScale(Number.isFinite(next) && next > 0 ? next : 0.4);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [paper.w, paper.h]);

  if (!label) return null;

  return (
    <section className="no-print grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-medium">Print preview</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {paper.label}
            {format === "letter" ? " · portrait paper, landscape label on the top half" : " · one label fills the page"}
            {" · "}
            {formatTracking(label.payload.trackingNumber)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(PAPER) as (keyof typeof PAPER)[]).map((id) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={format === id ? "default" : "outline"}
              onClick={() => setFormat(id)}
            >
              {PAPER[id].label}
            </Button>
          ))}
        </div>
      </div>
      <div ref={stageRef} className="overflow-hidden rounded-xl border border-border bg-secondary/60 p-6">
        <div
          className="mx-auto"
          style={{ width: paper.w * 96 * scale, height: paper.h * 96 * scale }}
        >
          <div
            className="bg-white shadow-[0_12px_40px_rgba(0,0,0,0.18)]"
            style={{
              width: `${paper.w}in`,
              height: `${paper.h}in`,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
          >
            {format === "4x6" ? (
              <div className="preview-fill h-full w-full">
                <LabelSheet payload={label.payload} weightOz={label.weightOz} />
              </div>
            ) : (
              <LetterSheet label={label} />
            )}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={index <= 0}
            onClick={() => setIndex((n) => Math.max(0, n - 1))}
          >
            Previous
          </Button>
          <span className="text-sm tabular-nums text-muted-foreground">
            {Math.min(index, labels.length - 1) + 1} of {labels.length}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={index >= labels.length - 1}
            onClick={() => setIndex((n) => Math.min(labels.length - 1, n + 1))}
          >
            Next
          </Button>
        </div>
        <Button
          type="button"
          onClick={() => (format === "4x6" ? printThermal4x6() : printLetterHalfSheet())}
        >
          Print {labels.length > 1 ? `all ${labels.length}` : "this label"}
        </Button>
      </div>
    </section>
  );
}

function LetterSheet({ label }: { label: PreviewLabel }) {
  return (
    <div className="relative h-full w-full">
      <div className="absolute top-[0.75in] left-1/2 h-[4in] w-[6in] -translate-x-1/2 overflow-hidden">
        <div className="preview-fill absolute top-1/2 left-1/2 h-[6in] w-[4in] -translate-x-1/2 -translate-y-1/2 rotate-90">
          <LabelSheet payload={label.payload} weightOz={label.weightOz} />
        </div>
      </div>
      <p className="absolute top-[5.5in] right-[0.35in] left-[0.35in] border-t border-dashed border-neutral-800 pt-1 text-center text-[9px] tracking-[0.16em] text-neutral-800 uppercase">
        Fold / cut · portrait paper · landscape label on the top half
      </p>
    </div>
  );
}
