import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCents, formatDateTime, formatWeight } from "@/lib/format";
import { PRODUCT_NAME } from "@/lib/brand";
import { channelById } from "@/lib/shipping/channels";
import { shippingBoard, type ShippingDetail } from "@/lib/server/shipments";
import type { ShipmentStatus } from "@/lib/shipping/types";
import { useI18n, type MessageKey } from "@/lib/i18n";

const FILTERS: { id: "all" | ShipmentStatus; label: MessageKey }[] = [
  { id: "all", label: "board.all" },
  { id: "quoted", label: "board.cart" },
  { id: "pending_payment", label: "board.paying" },
  { id: "labeled", label: "board.labeled" },
  { id: "voided", label: "board.voided" },
];

const PACKAGE_LABEL: Record<string, string> = {
  customer_packaging: "Customer package",
  ups_letter: "UPS Letter",
  ups_pak: "UPS Pak",
  ups_express_box: "Express box",
};

function statusLabel(status: string) {
  if (status === "quoted") return "In cart";
  if (status === "pending_payment") return "Paying";
  return status.replaceAll("_", " ");
}

function statusVariant(status: string) {
  if (status === "labeled" || status === "paid") return "paid" as const;
  if (status === "quoted" || status === "pending_payment") return "warn" as const;
  if (status === "voided") return "danger" as const;
  return "default" as const;
}

function place(name: string, city: string, state: string, postal: string) {
  return `${name} · ${city}, ${state} ${postal}`;
}

export function ShippingBoard() {
  const { t } = useI18n();
  const q = useQuery({ queryKey: ["shipping-board"], queryFn: () => shippingBoard() });
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const rows = q.data ?? [];
  const needle = query.trim().toLowerCase();

  const visible = useMemo(() => {
    return rows.filter((row) => {
      if (filter !== "all" && row.status !== filter) return false;
      if (!needle) return true;
      const channel = channelById(row.storeChannel ?? "")?.name ?? row.storeChannel ?? "";
      const hay = [
        row.fromName,
        row.fromCity,
        row.fromPostal,
        row.toName,
        row.toCompany,
        row.toCity,
        row.toState,
        row.toPostal,
        row.serviceName,
        row.trackingNumber,
        row.externalId,
        row.storeName,
        channel,
        String(row.id),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [rows, filter, needle]);

  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-medium">{t("board.title")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("board.lead")}</p>
        </div>
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("board.search")}
          className="w-full sm:w-64"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((item) => {
          const count =
            item.id === "all" ? rows.length : rows.filter((row) => row.status === item.id).length;
          return (
            <Button
              key={item.id}
              type="button"
              size="sm"
              variant={filter === item.id ? "default" : "outline"}
              onClick={() => setFilter(item.id)}
            >
              {t(item.label)}
              <span className="tabular-nums opacity-70">{count}</span>
            </Button>
          );
        })}
      </div>
      {q.isPending ? (
        <Skeleton className="h-40" />
      ) : visible.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-sm text-muted-foreground">
            {rows.length === 0
              ? t("board.none")
              : t("board.nomatch")}
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[56rem] text-left text-sm">
            <thead className="border-b border-border bg-secondary/50 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-3 py-2 font-medium">When</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">To</th>
                <th className="px-3 py-2 font-medium">Service</th>
                <th className="px-3 py-2 font-medium">Package</th>
                <th className="px-3 py-2 text-right font-medium">{PRODUCT_NAME}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <ShipmentRows
                  key={row.id}
                  row={row}
                  open={openId === row.id}
                  onToggle={() => setOpenId((id) => (id === row.id ? null : row.id))}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function ShipmentRows({
  row,
  open,
  onToggle,
}: {
  row: ShippingDetail;
  open: boolean;
  onToggle: () => void;
}) {
  const channel = channelById(row.storeChannel ?? "")?.name;
  return (
    <>
      <tr className="border-b border-border last:border-0">
        <td className="px-3 py-2 text-muted-foreground">{formatDateTime(row.createdAt)}</td>
        <td className="px-3 py-2">
          <Badge variant={statusVariant(row.status)}>{statusLabel(row.status)}</Badge>
        </td>
        <td className="px-3 py-2">
          <button type="button" className="text-left" onClick={onToggle}>
            <div className="font-medium">{row.toName}</div>
            <div className="text-xs text-muted-foreground">
              {row.toCity}, {row.toState} {row.toPostal}
            </div>
          </button>
        </td>
        <td className="px-3 py-2">
          {row.serviceName ?? "—"}
          {row.zone != null ? (
            <div className="text-xs text-muted-foreground">Zone {row.zone}</div>
          ) : null}
        </td>
        <td className="px-3 py-2">
          {formatWeight(row.weightOz)}
          <div className="text-xs text-muted-foreground">
            {row.lengthIn}×{row.widthIn}×{row.heightIn} in
          </div>
        </td>
        <td className="px-3 py-2 text-right font-mono tabular-nums">
          {formatCents(row.customerRateCents)}
          <div>
            <button type="button" className="text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={onToggle}>
              {open ? "Hide" : "Details"}
            </button>
          </div>
        </td>
      </tr>
      {open ? (
        <tr className="border-b border-border bg-secondary/30">
          <td colSpan={6} className="px-3 py-4">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Block title="From">
                {place(row.fromName, row.fromCity, row.fromState, row.fromPostal)}
                <div>{row.fromStreet1}{row.fromStreet2 ? `, ${row.fromStreet2}` : ""}</div>
                <div>{row.fromCompany || "No company"}</div>
                <div>{row.fromResidential ? "Residential" : "Commercial"}</div>
              </Block>
              <Block title="To">
                {place(row.toName, row.toCity, row.toState, row.toPostal)}
                <div>{row.toStreet1}{row.toStreet2 ? `, ${row.toStreet2}` : ""}</div>
                <div>{row.toCompany || "No company"}</div>
                <div>{row.toResidential ? "Residential" : "Commercial"}</div>
                {row.toPhone ? <div>{row.toPhone}</div> : null}
              </Block>
              <Block title="Package">
                <div>{PACKAGE_LABEL[row.packageType] ?? row.packageType}</div>
                <div>
                  {formatWeight(row.weightOz)} · {row.lengthIn}×{row.widthIn}×{row.heightIn} in
                </div>
                <div>Billable {row.billableLb ?? "—"} lb{row.zone != null ? ` · zone ${row.zone}` : ""}</div>
                {row.simpleRateCode ? <div>Simple Rate {row.simpleRateCode}</div> : null}
              </Block>
              <Block title="Price">
                <div className="font-medium text-foreground">{PRODUCT_NAME} {formatCents(row.customerRateCents)}</div>
              </Block>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span>Shipment {row.id}</span>
              {row.orderId ? <span>Order {row.orderId}</span> : null}
              {row.trackingNumber ? <span className="font-mono">{row.trackingNumber}</span> : null}
              {row.externalId ? (
                <span>
                  {channel ?? "Store"} {row.storeName ? `· ${row.storeName}` : ""} · {row.externalId}
                </span>
              ) : null}
              {row.labelError ? <span className="text-destructive">{row.labelError}</span> : null}
              <span className="ml-auto flex gap-2">
                {row.status === "labeled" ? (
                  <>
                    <Button asChild size="sm" variant="outline">
                      <Link to="/labels/$id" params={{ id: String(row.id) }}>
                        Label
                      </Link>
                    </Button>
                    {row.trackingNumber ? (
                      <Button asChild size="sm" variant="outline">
                        <Link to="/track" search={{ n: row.trackingNumber }}>
                          Track
                        </Link>
                      </Button>
                    ) : null}
                  </>
                ) : null}
                {row.status === "quoted" ? (
                  <Button asChild size="sm" variant="outline">
                    <Link to="/cart">Cart</Link>
                  </Button>
                ) : null}
              </span>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 text-sm text-muted-foreground">
      <div className="text-xs tracking-[0.16em] uppercase">{title}</div>
      <div className="grid gap-0.5 text-foreground">{children}</div>
    </div>
  );
}
