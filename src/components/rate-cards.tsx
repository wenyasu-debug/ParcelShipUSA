import { formatCents } from "@/lib/format";
import type { RateQuote } from "@/lib/shipping/types";
import { cn } from "@/lib/cn";

export function RateCards({
  quotes,
  selected,
  onSelect,
}: {
  quotes: RateQuote[];
  selected: string | null;
  onSelect: (code: string) => void;
}) {
  return (
    <div className="grid gap-2">
      {quotes.map((q) => {
        const active = selected === q.serviceCode;
        return (
          <button
            key={q.serviceCode}
            type="button"
            onClick={() => onSelect(q.serviceCode)}
            className={cn(
              "flex w-full items-center gap-4 rounded-lg border px-4 py-3 text-left transition-colors",
              active
                ? "border-ink bg-ink text-paper"
                : "border-border bg-card hover:border-ink/40",
            )}
          >
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{q.serviceName}</div>
              <div className={cn("text-xs", active ? "text-paper/70" : "text-muted-foreground")}>
                {q.transitLabel} · Zone {q.zone} · {q.billableLb} lb billed
                {q.carrier ? ` · ${q.carrier}` : q.source === "ups" ? " · Carrier account" : ""}
                {q.simpleRateCode ? ` · Simple Rate ${q.simpleRateCode}` : ""}
              </div>
            </div>
            <div className="text-right">
              <div className="font-mono text-base tabular-nums">{formatCents(q.totalCents)}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
