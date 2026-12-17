import { useState } from "react";
import { PRODUCT_NAME } from "@/lib/brand";
import { formatCents } from "@/lib/format";
import { packageWeightBreakdown } from "@/lib/shipping/engine";
import { samplePackageRates } from "@/lib/server/quote";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import type { PackageType } from "@/lib/shipping/types";

type LiveQuote = {
  serviceCode: string;
  serviceName: string;
  carrier: string;
  transitLabel: string;
  totalCents: number;
};

export function SampleRate({ embedded = false }: { embedded?: boolean }) {
  const [fromZip, setFromZip] = useState("");
  const [toZip, setToZip] = useState("");
  const [weight, setWeight] = useState("");
  const [lengthIn, setLengthIn] = useState("");
  const [widthIn, setWidthIn] = useState("");
  const [heightIn, setHeightIn] = useState("");
  const [packageType, setPackageType] = useState<PackageType>("customer_packaging");
  const [residential, setResidential] = useState(false);
  const [live, setLive] = useState<LiveQuote[] | null>(null);
  const [liveSource, setLiveSource] = useState<"ups" | "estimated" | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const { t } = useI18n();

  const clearQuote = () => {
    setLive(null);
    setLiveSource(null);
    setSelected(null);
  };

  const lb = Number(weight);
  const l = Number(lengthIn);
  const w = Number(widthIn);
  const h = Number(heightIn);
  const dimsReady = [lb, l, w, h].every((n) => Number.isFinite(n) && n > 0);
  const wt = dimsReady
    ? packageWeightBreakdown({
        weightLb: lb,
        lengthIn: l,
        widthIn: w,
        heightIn: h,
        packageType,
      })
    : null;

  const calculate = async () => {
    setError(null);
    if (fromZip.length !== 5 || toZip.length !== 5 || !dimsReady) {
      setError("Enter a 5-digit from ZIP, a 5-digit to ZIP, the weight, and the box size.");
      clearQuote();
      return;
    }
    setPending(true);
    try {
      const res = await samplePackageRates({
        data: {
          fromZip,
          toZip,
          weightLb: lb,
          lengthIn: l,
          widthIn: w,
          heightIn: h,
          residential,
          packageType,
        },
      });
      setLive(res.quotes);
      setLiveSource(res.source);
      setSelected(res.quotes[0]?.serviceCode ?? null);
    } catch (err) {
      clearQuote();
      setError(err instanceof Error ? err.message : "Could not calculate the rate.");
    } finally {
      setPending(false);
    }
  };

  const picked = live?.find((q) => q.serviceCode === selected) ?? live?.[0];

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
        <form
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            void calculate();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="from-zip">{t("rate.from")}</Label>
              <Input
                id="from-zip"
                value={fromZip}
                autoComplete="off"
                onChange={(e) => {
                  clearQuote();
                  setFromZip(e.target.value.replace(/\D/g, "").slice(0, 5));
                }}
                inputMode="numeric"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="to-zip">{t("rate.to")}</Label>
              <Input
                id="to-zip"
                value={toZip}
                autoComplete="off"
                onChange={(e) => {
                  clearQuote();
                  setToZip(e.target.value.replace(/\D/g, "").slice(0, 5));
                }}
                inputMode="numeric"
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pkg">{t("ship.packaging")}</Label>
            <Select
              id="pkg"
              value={packageType}
              onChange={(e) => {
                clearQuote();
                setPackageType(e.target.value as PackageType);
              }}
            >
              <option value="customer_packaging">{t("ship.yourBox")}</option>
              <option value="ups_letter">UPS Letter</option>
              <option value="ups_pak">UPS Pak</option>
              <option value="ups_express_box">UPS Express Box</option>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="wt">{t("rate.weight")}</Label>
            <Input
              id="wt"
              value={weight}
              autoComplete="off"
              onChange={(e) => {
                clearQuote();
                setWeight(e.target.value);
              }}
              inputMode="decimal"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="grid gap-1.5">
              <Label htmlFor="len">L (in)</Label>
              <Input
                id="len"
                value={lengthIn}
                autoComplete="off"
                onChange={(e) => {
                  clearQuote();
                  setLengthIn(e.target.value);
                }}
                inputMode="decimal"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="wid">W (in)</Label>
              <Input
                id="wid"
                value={widthIn}
                autoComplete="off"
                onChange={(e) => {
                  clearQuote();
                  setWidthIn(e.target.value);
                }}
                inputMode="decimal"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="hgt">H (in)</Label>
              <Input
                id="hgt"
                value={heightIn}
                autoComplete="off"
                onChange={(e) => {
                  clearQuote();
                  setHeightIn(e.target.value);
                }}
                inputMode="decimal"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={residential}
              onChange={(e) => {
                clearQuote();
                setResidential(e.target.checked);
              }}
            />
            {t("rate.residential")}
          </label>
          {wt ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Scale {wt.scaleLb} lb · DIM {wt.dimLb} lb · billed {wt.billableLb} lb
            </p>
          ) : null}
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
          <Button type="submit" disabled={pending}>
            {pending ? t("rate.updating") : t("rate.calculate")}
          </Button>
        </form>
        <div className="min-w-0 overflow-x-auto rounded-lg border border-border">
          {live && live.length > 0 ? (
            <>
              <table className="w-full min-w-[28rem] text-left text-sm">
                <caption className="sr-only">Calculated service rates</caption>
                <thead className="border-b border-border bg-secondary/50 text-xs tracking-wide text-muted-foreground uppercase">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t("rate.service")}</th>
                    <th className="px-3 py-2 font-medium">{t("rate.transit")}</th>
                    <th className="px-3 py-2 text-right font-medium">{PRODUCT_NAME}</th>
                  </tr>
                </thead>
                <tbody>
                  {live.map((q) => {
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
                {liveSource === "ups" ? t("rate.live") : t("rate.estimated")}
              </p>
            </>
          ) : (
            <p className="px-4 py-10 text-sm text-muted-foreground">{t("rate.empty")}</p>
          )}
        </div>
      </div>
    </section>
  );
}
