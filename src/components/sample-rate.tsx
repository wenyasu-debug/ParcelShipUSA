import { useEffect, useMemo, useState } from "react";
import { EMPTY_ADDRESS } from "@/components/address-fields";
import { PRODUCT_NAME } from "@/lib/brand";
import { formatCents } from "@/lib/format";
import { packageWeightBreakdown, quoteRates } from "@/lib/shipping/engine";
import { samplePackageRates } from "@/lib/server/quote";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

type LiveQuote = {
  serviceCode: string;
  serviceName: string;
  carrier: string;
  transitLabel: string;
  totalCents: number;
};

export function SampleRate({ embedded = false }: { embedded?: boolean }) {
  const [fromZip, setFromZip] = useState("98109");
  const [toZip, setToZip] = useState("95014");
  const [weight, setWeight] = useState("5");
  const [lengthIn, setLengthIn] = useState("12");
  const [widthIn, setWidthIn] = useState("9");
  const [heightIn, setHeightIn] = useState("6");
  const [live, setLive] = useState<LiveQuote[] | null>(null);
  const [liveSource, setLiveSource] = useState<"ups" | "estimated" | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const { t } = useI18n();

  const lb = Math.min(150, Math.max(0.1, Number(weight) || 1));
  const l = Math.min(108, Math.max(1, Number(lengthIn) || 1));
  const w = Math.min(108, Math.max(1, Number(widthIn) || 1));
  const h = Math.min(108, Math.max(1, Number(heightIn) || 1));
  const pkg = {
    weightLb: lb,
    lengthIn: l,
    widthIn: w,
    heightIn: h,
    packageType: "customer_packaging" as const,
  };

  const estimated = useMemo(() => {
    const from = { ...EMPTY_ADDRESS, name: "A", street1: "1", city: "X", state: "WA", postalCode: fromZip };
    const to = {
      ...EMPTY_ADDRESS,
      name: "B",
      street1: "1",
      city: "Y",
      state: "CA",
      postalCode: toZip,
      isResidential: true,
    };
    return quoteRates(from, to, pkg, 15);
  }, [fromZip, toZip, lb, l, w, h]);

  const shown: LiveQuote[] =
    live ??
    estimated.map((q) => ({
      serviceCode: q.serviceCode,
      serviceName: q.serviceName,
      carrier: "",
      transitLabel: q.transitLabel,
      totalCents: q.totalCents,
    }));

  useEffect(() => {
    if (fromZip.length !== 5 || toZip.length !== 5) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setPending(true);
      setError(null);
      void samplePackageRates({
        data: {
          fromZip,
          toZip,
          weightLb: lb,
          lengthIn: l,
          widthIn: w,
          heightIn: h,
        },
      })
        .then((res) => {
          if (cancelled) return;
          setLive(res.quotes);
          setLiveSource(res.source);
          setSelected((current) =>
            res.quotes.some((q) => q.serviceCode === current) ? current : (res.quotes[0]?.serviceCode ?? null),
          );
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setLive(null);
          setLiveSource(null);
          setError(err instanceof Error ? err.message : "Could not update the sample rate.");
        })
        .finally(() => {
          if (!cancelled) setPending(false);
        });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [fromZip, toZip, lb, l, w, h]);

  const wt = packageWeightBreakdown(pkg);
  const picked = shown.find((q) => q.serviceCode === selected) ?? shown[0];

  return (
    <section id="rates" className={embedded ? "" : "mx-auto max-w-6xl px-4 py-16 md:px-8"}>
      <div className="max-w-xl">
        <h2 className="font-display text-3xl font-medium">{t("rate.title")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("rate.lead")}
          {picked ? ` ${t("rate.selected")}: ${picked.serviceName} ${formatCents(picked.totalCents)}.` : ""}
        </p>
      </div>
      <div className="mt-8 grid gap-8 md:grid-cols-[20rem_1fr]">
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="from-zip">{t("rate.from")}</Label>
              <Input
                id="from-zip"
                value={fromZip}
                onChange={(e) => setFromZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
                inputMode="numeric"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="to-zip">{t("rate.to")}</Label>
              <Input
                id="to-zip"
                value={toZip}
                onChange={(e) => setToZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
                inputMode="numeric"
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="wt">{t("rate.weight")}</Label>
            <Input id="wt" value={weight} onChange={(e) => setWeight(e.target.value)} inputMode="decimal" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="grid gap-1.5">
              <Label htmlFor="len">L (in)</Label>
              <Input id="len" value={lengthIn} onChange={(e) => setLengthIn(e.target.value)} inputMode="decimal" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="wid">W (in)</Label>
              <Input id="wid" value={widthIn} onChange={(e) => setWidthIn(e.target.value)} inputMode="decimal" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="hgt">H (in)</Label>
              <Input id="hgt" value={heightIn} onChange={(e) => setHeightIn(e.target.value)} inputMode="decimal" />
            </div>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Scale {wt.scaleLb} lb · DIM {wt.dimLb} lb · billed {wt.billableLb} lb
            {pending ? ` · ${t("rate.updating")}` : ""}
          </p>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>
        <div className="min-w-0 overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[28rem] text-left text-sm">
            <caption className="sr-only">Sample rates the customer can change</caption>
            <thead className="border-b border-border bg-secondary/50 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-3 py-2 font-medium">{t("rate.service")}</th>
                <th className="px-3 py-2 font-medium">{t("rate.transit")}</th>
                <th className="px-3 py-2 text-right font-medium">{PRODUCT_NAME}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((q) => {
                const active = picked?.serviceCode === q.serviceCode;
                return (
                  <tr
                    key={q.serviceCode}
                    className={cn(
                      "cursor-pointer border-b border-border last:border-0",
                      active ? "bg-secondary" : "hover:bg-secondary/40",
                    )}
                    onClick={() => setSelected(q.serviceCode)}
                  >
                    <td className="px-3 py-2.5 font-medium">
                      {q.serviceName}
                      {q.carrier ? (
                        <div className="text-xs font-normal text-muted-foreground">{q.carrier}</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">{q.transitLabel}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-medium">
                      {formatCents(q.totalCents)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
            {liveSource === "ups"
              ? "Live carrier rates for this package, plus the 15% markup. Click a row to change the selected rate."
              : "Estimated until the carrier rate returns. Change any field to rate again."}
          </p>
        </div>
      </div>
    </section>
  );
}
