import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AddressFields, EMPTY_ADDRESS } from "@/components/address-fields";
import { RateCompareTable } from "@/components/rate-compare-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { listAddresses, saveAddress } from "@/lib/server/addresses";
import { getMyProfile } from "@/lib/server/profile";
import { createQuotedShipment, previewRates } from "@/lib/server/shipments";
import { getChannelOrder } from "@/lib/server/stores";
import { getRateSource } from "@/lib/server/ups";
import { COMPANY_NAME } from "@/lib/brand";
import { useI18n } from "@/lib/i18n";
import type { AddressInput, PackageType, RateMode, RateQuote, SavedAddress } from "@/lib/shipping/types";
import { simpleRateCodeFor, SIMPLE_RATE_LABEL, packageWeightBreakdown } from "@/lib/shipping/engine";

export const Route = createFileRoute("/ship/")({
  validateSearch: (search: Record<string, unknown>) => {
    const raw = search.order;
    const order = typeof raw === "string" || typeof raw === "number" ? Number(raw) : NaN;
    return Number.isInteger(order) && order > 0 ? { order } : {};
  },
  component: ShipForm,
});

const SAMPLE_FROM: AddressInput = {
  name: "Shipping Desk",
  company: COMPANY_NAME,
  street1: "410 Terry Ave N",
  street2: "",
  city: "Seattle",
  state: "WA",
  postalCode: "98109",
  country: "US",
  phone: "2065550100",
  isResidential: false,
};

const SAMPLE_TO: AddressInput = {
  name: "Ada Lovelace",
  company: "Analytical Engines",
  street1: "1 Infinite Loop",
  street2: "",
  city: "Cupertino",
  state: "CA",
  postalCode: "95014",
  country: "US",
  phone: "4085550199",
  isResidential: true,
};

function complete(a: AddressInput) {
  return (
    a.name.trim().length > 1 &&
    a.street1.trim().length > 2 &&
    a.city.trim().length > 1 &&
    a.state.length === 2 &&
    a.postalCode.length === 5
  );
}

function ShipForm() {
  const { t } = useI18n();
  const { order: channelOrderId } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [from, setFrom] = useState<AddressInput>({ ...EMPTY_ADDRESS, isResidential: false });
  const [to, setTo] = useState<AddressInput>({ ...EMPTY_ADDRESS, isResidential: true });
  const [weightLb, setWeightLb] = useState("5");
  const [lengthIn, setLengthIn] = useState("12");
  const [widthIn, setWidthIn] = useState("9");
  const [heightIn, setHeightIn] = useState("6");
  const [packageType, setPackageType] = useState<PackageType>("customer_packaging");
  const [quotes, setQuotes] = useState<RateQuote[] | null>(null);
  const [rateMode, setRateMode] = useState<RateMode>("shop");
  const [selected, setSelected] = useState<string | null>(null);
  const [showWholesale, setShowWholesale] = useState(false);
  const [saveFrom, setSaveFrom] = useState(false);
  const [saveTo, setSaveTo] = useState(false);
  const [prefilled, setPrefilled] = useState(false);
  const [linkedOrderId, setLinkedOrderId] = useState<number | null>(null);
  const [appliedOrderId, setAppliedOrderId] = useState<number | null>(null);

  const addresses = useQuery({ queryKey: ["addresses"], queryFn: () => listAddresses() });
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => getMyProfile() });
  const rateSource = useQuery({ queryKey: ["rate-source"], queryFn: () => getRateSource() });
  const channelOrder = useQuery({
    queryKey: ["channel-order", channelOrderId],
    queryFn: () => getChannelOrder({ data: channelOrderId! }),
    enabled: Boolean(channelOrderId),
  });

  useEffect(() => {
    if (prefilled || !addresses.data?.length || from.street1) return;
    const origin = addresses.data.find((a) => a.kind === "ship_from" || a.kind === "both");
    if (origin) setFrom(savedToInput(origin));
    setPrefilled(true);
  }, [addresses.data, from.street1, prefilled]);

  useEffect(() => {
    const row = channelOrder.data;
    if (!row || appliedOrderId === row.id) return;
    setTo(row.ship);
    setWeightLb(String(row.weightLb));
    setLengthIn(String(row.lengthIn));
    setWidthIn(String(row.widthIn));
    setHeightIn(String(row.heightIn));
    setQuotes(null);
    setLinkedOrderId(row.id);
    setAppliedOrderId(row.id);
  }, [channelOrder.data, appliedOrderId]);

  const pkg = {
    weightLb: Number(weightLb) || 1,
    lengthIn: Number(lengthIn) || 6,
    widthIn: Number(widthIn) || 6,
    heightIn: Number(heightIn) || 4,
    packageType,
  };

  const rateMut = useMutation({
    mutationFn: (mode: RateMode) =>
      previewRates({
        data: { from, to, package: pkg, rateMode: mode },
      }),
    onSuccess: (res, mode) => {
      setRateMode(mode);
      setQuotes(res.quotes);
      setSelected(res.quotes[0]?.serviceCode ?? null);
      setShowWholesale(res.isOperator);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not rate"),
  });

  const addMut = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error("Select a service");
      const shipment = await createQuotedShipment({
        data: {
          from,
          to,
          package: pkg,
          serviceCode: selected,
          rateMode,
          channelOrderId: linkedOrderId ?? undefined,
        },
      });
      if (saveFrom) {
        await saveAddress({ data: { label: from.company || from.name, kind: "ship_from", address: from } });
      }
      if (saveTo) {
        await saveAddress({ data: { label: to.company || to.name, kind: "ship_to", address: to } });
      }
      return shipment;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["desk-summary"] });
      await qc.invalidateQueries({ queryKey: ["cart"] });
      await qc.invalidateQueries({ queryKey: ["addresses"] });
      await qc.invalidateQueries({ queryKey: ["store-desk"] });
      toast.success("Added to cart");
      void navigate({ to: "/cart" });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not add"),
  });

  const applySaved = (id: string, which: "from" | "to") => {
    const found = addresses.data?.find((a) => String(a.id) === id);
    if (!found) return;
    const next = savedToInput(found);
    if (which === "from") setFrom(next);
    else setTo(next);
    setQuotes(null);
  };

  const fromBook = (addresses.data ?? []).filter((a) => a.kind !== "ship_to");
  const toBook = (addresses.data ?? []).filter((a) => a.kind !== "ship_from");
  const ready = complete(from) && complete(to);
  const wt = packageWeightBreakdown(pkg);

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">{t("ship.kicker")}</p>
          <h1 className="mt-1 font-display text-3xl font-medium">{t("page.ship")}</h1>
          {channelOrder.data && linkedOrderId === channelOrder.data.id ? (
            <p className="mt-1 text-sm text-muted-foreground">
              {channelOrder.data.channelName} order {channelOrder.data.externalId} · {channelOrder.data.items}
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">
              {rateSource.data?.source === "ups"
                ? rateSource.data.environment === "production"
                  ? t("ship.live")
                  : t("ship.test")
                : t("ship.estimated")}
            </p>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setFrom(SAMPLE_FROM);
            setTo(SAMPLE_TO);
            setLinkedOrderId(null);
            setQuotes(null);
          }}
        >
          {t("ship.sample")}
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("ship.from")}</CardTitle>
            {fromBook.length > 0 ? (
              <Select onChange={(e) => applySaved(e.target.value, "from")} defaultValue="">
                <option value="">{t("ship.book")}</option>
                {fromBook.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label || a.name} — {a.city}, {a.state}
                  </option>
                ))}
              </Select>
            ) : (
              <p className="text-xs text-muted-foreground">
                {t("ship.origins")}
              </p>
            )}
          </CardHeader>
          <CardContent className="grid gap-3">
            <AddressFields idPrefix="from" value={from} onChange={(v) => { setFrom(v); setQuotes(null); }} />
            <label className="flex h-11 items-center gap-2 text-sm">
              <Checkbox checked={saveFrom} onChange={(e) => setSaveFrom(e.target.checked)} />
              {t("ship.saveBook")}
            </label>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("ship.to")}</CardTitle>
            {toBook.length > 0 ? (
              <Select onChange={(e) => applySaved(e.target.value, "to")} defaultValue="">
                <option value="">{t("ship.book")}</option>
                {toBook.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label || a.name} — {a.city}, {a.state}
                  </option>
                ))}
              </Select>
            ) : null}
          </CardHeader>
          <CardContent className="grid gap-3">
            <AddressFields idPrefix="to" value={to} onChange={(v) => { setTo(v); setQuotes(null); }} />
            <label className="flex h-11 items-center gap-2 text-sm">
              <Checkbox checked={saveTo} onChange={(e) => setSaveTo(e.target.checked)} />
              {t("ship.saveBook")}
            </label>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("ship.package")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-5">
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="pkg">{t("ship.packaging")}</Label>
            <Select
              id="pkg"
              value={packageType}
              onChange={(e) => {
                setPackageType(e.target.value as PackageType);
                setQuotes(null);
              }}
            >
              <option value="customer_packaging">{t("ship.yourBox")}</option>
              <option value="ups_letter">UPS Letter</option>
              <option value="ups_pak">UPS Pak</option>
              <option value="ups_express_box">UPS Express Box</option>
            </Select>
          </div>
          <Field label={t("ship.weight")} id="w">
            <Input id="w" value={weightLb} onChange={(e) => { setWeightLb(e.target.value); setQuotes(null); }} inputMode="decimal" />
          </Field>
          <Field label="L" id="l">
            <Input id="l" value={lengthIn} onChange={(e) => { setLengthIn(e.target.value); setQuotes(null); }} inputMode="decimal" />
          </Field>
          <Field label="W × H" id="wh">
            <div className="grid grid-cols-2 gap-2">
              <Input value={widthIn} onChange={(e) => { setWidthIn(e.target.value); setQuotes(null); }} inputMode="decimal" />
              <Input value={heightIn} onChange={(e) => { setHeightIn(e.target.value); setQuotes(null); }} inputMode="decimal" />
            </div>
          </Field>
        </CardContent>
        <CardContent className="flex flex-wrap items-center gap-2 pt-0">
          <Button type="button" onClick={() => rateMut.mutate("shop")} disabled={rateMut.isPending || !ready}>
            {rateMut.isPending && rateMut.variables === "shop" ? t("ship.rating") : t("ship.getRate")}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => rateMut.mutate("simple")}
            disabled={rateMut.isPending || !ready}
          >
            {rateMut.isPending && rateMut.variables === "simple" ? t("ship.rating") : t("ship.simple")}
          </Button>
          {!ready ? (
            <p className="text-xs text-muted-foreground">{t("ship.needAddress")}</p>
          ) : simpleRateCodeFor(pkg) ? (
            <p className="text-xs text-muted-foreground">
              Simple Rate box {simpleRateCodeFor(pkg)} · {SIMPLE_RATE_LABEL[simpleRateCodeFor(pkg)!]}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">Package is over 1,728 cu in — Simple Rate not available.</p>
          )}
          <p className="basis-full text-xs leading-relaxed text-muted-foreground">
            UPS bills the greater of scale weight and dimensional weight (L × W × H ÷ {wt.divisor}).
            Scale {wt.scaleLb} lb · DIM {wt.dimLb} lb ·{" "}
            <span className="text-foreground">billed {wt.billableLb} lb</span>
            {wt.dimWins
              ? " — this box is priced on size, which raises the rate."
              : " — scale weight is higher, so size does not raise the rate."}
          </p>
        </CardContent>
      </Card>

      {quotes ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {rateMode === "simple" && quotes[0]?.simpleRateCode
                ? `Simple Rate · ${quotes[0].simpleRateCode}`
                : "Select a service"}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <RateCompareTable
              quotes={quotes}
              selected={selected}
              onSelect={setSelected}
              showWholesale={showWholesale}
              sourceLabel={
                rateMode === "simple" && quotes[0]?.simpleRateCode
                  ? `UPS Simple Rate ${quotes[0].simpleRateCode}`
                  : rateSource.data?.source === "ups"
                    ? rateSource.data.environment === "production"
                      ? "Live carrier rates"
                      : "Test carrier rates"
                    : "Estimated rates (UPS not connected)"
              }
            />
            <Button
              type="button"
              size="lg"
              disabled={!selected || addMut.isPending}
              onClick={() => addMut.mutate()}
            >
              {addMut.isPending ? "Adding…" : "Add to cart"}
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function Field({
  label,
  id,
  children,
}: {
  label: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function savedToInput(a: SavedAddress): AddressInput {
  return {
    name: a.name,
    company: a.company,
    street1: a.street1,
    street2: a.street2,
    city: a.city,
    state: a.state,
    postalCode: a.postalCode,
    country: a.country,
    phone: a.phone,
    isResidential: a.isResidential,
  };
}
