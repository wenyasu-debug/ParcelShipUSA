import { formatCents } from "@/lib/format";
import { PRODUCT_NAME } from "@/lib/brand";
import type { RateQuote } from "@/lib/shipping/types";
import { cn } from "@/lib/cn";

export function RateCompareTable({
  quotes,
  selected,
  onSelect,
  showWholesale,
  sourceLabel,
}: {
  quotes: RateQuote[];
  selected: string | null;
  onSelect: (code: string) => void;
  showWholesale?: boolean;
  sourceLabel: string;
}) {
  const hasPublished = quotes.some((q) => (q.publishedCents ?? 0) > 0);
  return (
    <div className="grid gap-3">
      <p className="text-xs leading-relaxed text-muted-foreground">
        <span className="text-foreground">{sourceLabel}</span>
        {showWholesale
          ? ` — Published is the carrier list rate. ${PRODUCT_NAME} is the account rate plus markup.`
          : " — this is your price."}
      </p>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="border-b border-border bg-secondary/50 text-xs tracking-wide text-muted-foreground uppercase">
            <tr>
              <th className="px-3 py-2 font-medium">Service</th>
              <th className="px-3 py-2 font-medium">Transit</th>
              <th className="px-3 py-2 font-medium">Billed</th>
              {showWholesale ? (
                <th className="px-3 py-2 text-right font-medium">{hasPublished ? "Published" : "Carrier"}</th>
              ) : null}
              <th className="px-3 py-2 text-right font-medium">{PRODUCT_NAME}</th>
            </tr>
          </thead>
          <tbody>
            {quotes.map((q) => {
              const active = selected === q.serviceCode;
              return (
                <tr
                  key={q.serviceCode}
                  className={cn(
                    "cursor-pointer border-b border-border last:border-0",
                    active ? "bg-secondary" : "hover:bg-secondary/40",
                  )}
                  onClick={() => onSelect(q.serviceCode)}
                >
                  <td className="px-3 py-2.5">
                    <div className="font-medium">{q.serviceName}</div>
                    <div className="text-xs text-muted-foreground">
                      {q.carrier ?? (q.source === "ups" ? "Carrier account" : "Estimated")}
                      {q.simpleRateCode ? ` · Simple Rate ${q.simpleRateCode}` : ""}
                      {q.publishedCents ? " · list vs account" : ""}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">{q.transitLabel}</td>
                  <td className="px-3 py-2.5 tabular-nums text-muted-foreground">{q.billableLb} lb</td>
                  {showWholesale ? (
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {q.publishedCents
                        ? formatCents(q.publishedCents)
                        : q.negotiatedCents
                          ? formatCents(q.negotiatedCents)
                          : "—"}
                    </td>
                  ) : null}
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium">
                    {formatCents(q.totalCents)}
                    {active ? (
                      <span className="ml-2 text-[10px] tracking-wide text-muted-foreground uppercase">
                        Selected
                      </span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
