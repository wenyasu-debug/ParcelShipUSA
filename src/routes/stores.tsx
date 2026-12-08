import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { AuthGate } from "@/components/auth-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CHANNEL_ORDER_CSV_TEMPLATE, parseChannelOrderCsv } from "@/lib/shipping/csv";
import { CHANNELS, type ChannelId } from "@/lib/shipping/channels";
import { PRODUCT_NAME } from "@/lib/brand";
import { useI18n } from "@/lib/i18n";
import {
  deleteStore,
  importChannelOrders,
  importSampleOrders,
  recordChannelTracking,
  saveStore,
  setStoreStatus,
  skipChannelOrder,
  storeDesk,
  type ChannelOrderRow,
  type ChannelOrderStatus,
  type StoreRow,
} from "@/lib/server/stores";

export const Route = createFileRoute("/stores")({ component: StoresPage });

function StoresPage() {
  return (
    <AuthGate>
      <AppShell>
        <Stores />
      </AppShell>
    </AuthGate>
  );
}

const STATUS_LABEL: Record<ChannelOrderStatus, string> = {
  open: "Open",
  in_cart: "In cart",
  labeled: "Labeled",
  pushed: "Tracking saved",
  skipped: "Skipped",
};

function Stores() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const desk = useQuery({ queryKey: ["store-desk"], queryFn: () => storeDesk() });
  const stores = desk.data?.stores ?? [];
  const orders = desk.data?.orders ?? [];
  const [connect, setConnect] = useState<ChannelId | null>(null);
  const [editing, setEditing] = useState<StoreRow | null>(null);
  const [selectedId, setSelectedId] = useState<number | "all" | null>(null);
  const [csvFor, setCsvFor] = useState<number | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["store-desk"] });
  const activeId = selectedId ?? stores[0]?.id ?? "all";
  const selected = stores.find((s) => s.id === activeId) ?? null;
  const visible = orders.filter((o) => activeId === "all" || o.storeId === activeId);
  const openCount = orders.filter((o) => o.status === "open").length;

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">{t("nav.stores")}</p>
          <h1 className="mt-1 font-display text-3xl font-medium">{t("page.stores")}</h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Pull orders in by CSV or by posting to the store ingest URL. Ship them here, then record
            the tracking number on the order. {PRODUCT_NAME} does not call the marketplace itself.
          </p>
        </div>
        <p className="text-sm text-muted-foreground">{openCount} open</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChannelGroup
          title="Marketplaces"
          channels={CHANNELS.filter((c) => c.kind === "marketplace")}
          onPick={setConnect}
        />
        <ChannelGroup
          title="Your store"
          channels={CHANNELS.filter((c) => c.kind === "store")}
          onPick={setConnect}
        />
      </div>

      {stores.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-sm text-muted-foreground">
            No channel connected. Pick Amazon, Shopify, or another tile above.
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-border bg-secondary/50 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-3 py-2 font-medium">Channel</th>
                <th className="px-3 py-2 font-medium">Name</th>
                <th className="px-3 py-2 font-medium">Domain</th>
                <th className="px-3 py-2 font-medium">Key</th>
                <th className="px-3 py-2 font-medium">Open</th>
                <th className="px-3 py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {stores.map((store) => (
                <tr key={store.id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2">
                    <Badge variant={store.kind === "marketplace" ? "ink" : "default"}>
                      {store.channelName}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 font-medium">{store.name}</td>
                  <td className="px-3 py-2 text-muted-foreground">{store.domain || "—"}</td>
                  <td className="px-3 py-2 font-mono text-xs">{store.keyLast4 ? `••••${store.keyLast4}` : "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{store.openCount}</td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => setSelectedId(store.id)}>
                        Orders
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(store)}>
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await setStoreStatus({
                            data: {
                              id: store.id,
                              status: store.status === "paused" ? "connected" : "paused",
                            },
                          });
                          await refresh();
                        }}
                      >
                        {store.status === "paused" ? "Resume" : "Pause"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          if (!confirm(`Remove ${store.name} and its orders?`)) return;
                          await deleteStore({ data: store.id });
                          if (selectedId === store.id) setSelectedId("all");
                          await refresh();
                        }}
                      >
                        Remove
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected ? <IngestPanel store={selected} /> : null}

      <section className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-xl font-medium">Orders</h2>
          <div className="flex flex-wrap gap-2">
            <Select
              value={activeId === "all" ? "all" : String(activeId)}
              onChange={(e) => setSelectedId(e.target.value === "all" ? "all" : Number(e.target.value))}
            >
              <option value="all">All channels</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.channelName} — {s.name}
                </option>
              ))}
            </Select>
            <Button
              type="button"
              variant="outline"
              disabled={!selected}
              onClick={() => selected && setCsvFor(selected.id)}
            >
              Import CSV
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!selected}
              onClick={async () => {
                if (!selected) return;
                const res = await importSampleOrders({ data: selected.id });
                toast.success(`Imported ${res.imported} sample orders`);
                await refresh();
              }}
            >
              Load samples
            </Button>
          </div>
        </div>
        {visible.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-sm text-muted-foreground">
              {stores.length === 0
                ? "Connect a channel, then import its orders."
                : "No orders for this channel. Import a CSV or load samples."}
            </CardContent>
          </Card>
        ) : (
          <OrderTable rows={visible} onChanged={refresh} />
        )}
      </section>

      <ConnectDialog
        channel={connect}
        editing={editing}
        onOpenChange={(open) => {
          if (!open) {
            setConnect(null);
            setEditing(null);
          }
        }}
        onSaved={async (row) => {
          setConnect(null);
          setEditing(null);
          setSelectedId(row.id);
          await refresh();
        }}
      />
      <CsvDialog
        storeId={csvFor}
        onOpenChange={(open) => {
          if (!open) setCsvFor(null);
        }}
        onImported={async (n) => {
          setCsvFor(null);
          toast.success(`Imported ${n} orders`);
          await refresh();
        }}
      />
    </div>
  );
}

function ChannelGroup({
  title,
  channels,
  onPick,
}: {
  title: string;
  channels: readonly { id: ChannelId; name: string }[];
  onPick: (id: ChannelId) => void;
}) {
  return (
    <Card>
      <CardContent className="grid gap-3 py-5">
        <p className="text-xs tracking-[0.16em] uppercase text-muted-foreground">{title}</p>
        <div className="flex flex-wrap gap-2">
          {channels.map((c) => (
            <Button key={c.id} type="button" variant="outline" onClick={() => onPick(c.id)}>
              {c.name}
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function IngestPanel({ store }: { store: StoreRow }) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const url = `${origin}/api/stores/ingest`;
  return (
    <Card>
      <CardContent className="grid gap-3 py-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-medium">
            {store.channelName} · {store.name}
          </p>
          <Badge variant={store.status === "paused" ? "warn" : "paid"}>
            {store.status === "paused" ? "Paused" : "Connected"}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          POST orders as JSON with <span className="font-mono text-xs">Authorization: Bearer</span> and
          this token. A paused store rejects the call.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <CopyField label="Ingest URL" value={url} />
          <CopyField label="Bearer token" value={store.ingestToken} />
        </div>
      </CardContent>
    </Card>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input readOnly value={value} className="font-mono text-xs" />
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            toast.success("Copied");
          }}
        >
          Copy
        </Button>
      </div>
    </div>
  );
}

function OrderTable({ rows, onChanged }: { rows: ChannelOrderRow[]; onChanged: () => Promise<void> | void }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[52rem] text-left text-sm">
        <thead className="border-b border-border bg-secondary/50 text-xs tracking-wide text-muted-foreground uppercase">
          <tr>
            <th className="px-3 py-2 font-medium">Order</th>
            <th className="px-3 py-2 font-medium">Buyer</th>
            <th className="px-3 py-2 font-medium">Ship to</th>
            <th className="px-3 py-2 font-medium">Items</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium" />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-border last:border-0">
              <td className="px-3 py-2">
                <div className="font-medium">{row.externalId}</div>
                <div className="text-xs text-muted-foreground">{row.channelName}</div>
              </td>
              <td className="px-3 py-2">{row.buyerName}</td>
              <td className="px-3 py-2 text-muted-foreground">
                {row.ship.city}, {row.ship.state} {row.ship.postalCode}
              </td>
              <td className="px-3 py-2">
                {row.items}
                <div className="text-xs text-muted-foreground">{row.weightLb} lb</div>
              </td>
              <td className="px-3 py-2">
                <Badge
                  variant={
                    row.status === "pushed" ? "paid" : row.status === "labeled" ? "ink" : row.status === "in_cart" ? "warn" : "default"
                  }
                >
                  {STATUS_LABEL[row.status]}
                </Badge>
                {row.trackingNumber ? (
                  <div className="mt-1 font-mono text-xs">{row.trackingNumber}</div>
                ) : null}
              </td>
              <td className="px-3 py-2">
                <div className="flex justify-end gap-2">
                  {row.status === "open" || row.status === "skipped" ? (
                    <Button asChild size="sm">
                      <Link to="/ship" search={{ order: row.id }}>
                        Ship
                      </Link>
                    </Button>
                  ) : null}
                  {row.status === "in_cart" ? (
                    <Button asChild size="sm" variant="outline">
                      <Link to="/cart">In cart</Link>
                    </Button>
                  ) : null}
                  {row.status === "labeled" ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={async () => {
                        const res = await recordChannelTracking({ data: row.id });
                        toast.success(`Tracking ${res.trackingNumber} saved on the order`);
                        await onChanged();
                      }}
                    >
                      Save tracking
                    </Button>
                  ) : null}
                  {row.status === "open" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        await skipChannelOrder({ data: row.id });
                        await onChanged();
                      }}
                    >
                      Skip
                    </Button>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ConnectDialog({
  channel,
  editing,
  onOpenChange,
  onSaved,
}: {
  channel: ChannelId | null;
  editing: StoreRow | null;
  onOpenChange: (open: boolean) => void;
  onSaved: (row: StoreRow) => void;
}) {
  const open = channel != null || editing != null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open ? (
          <ConnectForm
            key={editing ? `e-${editing.id}` : channel ?? "new"}
            channel={editing?.channel ?? channel ?? "custom"}
            editing={editing}
            onSaved={onSaved}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ConnectForm({
  channel,
  editing,
  onSaved,
}: {
  channel: string;
  editing: StoreRow | null;
  onSaved: (row: StoreRow) => void;
}) {
  const meta = CHANNELS.find((c) => c.id === channel);
  const [name, setName] = useState(editing?.name ?? meta?.name ?? "");
  const [domain, setDomain] = useState(editing?.domain ?? "");
  const [apiKey, setApiKey] = useState("");
  const [picked, setPicked] = useState(channel);
  const mut = useMutation({
    mutationFn: () =>
      saveStore({
        data: {
          id: editing?.id,
          channel: picked,
          name,
          domain,
          apiKey,
        },
      }),
    onSuccess: (row) => {
      toast.success(editing ? "Store updated" : "Channel connected");
      onSaved(row);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not save"),
  });
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        mut.mutate();
      }}
    >
      <DialogTitle>{editing ? "Edit channel" : `Connect ${meta?.name ?? "channel"}`}</DialogTitle>
      <div className="grid gap-1.5">
        <Label htmlFor="store-channel">Channel</Label>
        <Select
          id="store-channel"
          value={picked}
          disabled={Boolean(editing)}
          onChange={(e) => setPicked(e.target.value)}
        >
          {CHANNELS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.kind === "marketplace" ? "Marketplace" : "Store"} — {c.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="store-name">Name</Label>
        <Input id="store-name" value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="store-domain">Domain</Label>
        <Input
          id="store-domain"
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          placeholder="shop.example.com"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="store-key">API key</Label>
        <Input
          id="store-key"
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={editing?.keyLast4 ? `Saved ····${editing.keyLast4}` : "Optional, stored on the server"}
          autoComplete="off"
        />
      </div>
      <Button type="submit" disabled={mut.isPending}>
        {mut.isPending ? "Saving…" : editing ? "Save" : "Connect"}
      </Button>
    </form>
  );
}

function CsvDialog({
  storeId,
  onOpenChange,
  onImported,
}: {
  storeId: number | null;
  onOpenChange: (open: boolean) => void;
  onImported: (n: number) => void;
}) {
  const [raw, setRaw] = useState(CHANNEL_ORDER_CSV_TEMPLATE);
  const mut = useMutation({
    mutationFn: async () => {
      if (!storeId) throw new Error("Choose a channel first");
      const parsed = parseChannelOrderCsv(raw);
      if (parsed.rows.length === 0) {
        throw new Error(parsed.errors.map((e) => `Line ${e.line}: ${e.message}`).join(" ") || "Nothing to import.");
      }
      if (parsed.errors.length) {
        toast.error(parsed.errors.map((e) => `Line ${e.line}: ${e.message}`).join(" "));
      }
      return importChannelOrders({ data: { storeId, orders: parsed.rows } });
    },
    onSuccess: (res) => onImported(res.imported),
    onError: (err) => toast.error(err instanceof Error ? err.message : "Import failed"),
  });
  return (
    <Dialog open={storeId != null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Import orders</DialogTitle>
        <Textarea className="mt-4 min-h-40 font-mono text-xs" value={raw} onChange={(e) => setRaw(e.target.value)} />
        <Button className="mt-3" type="button" disabled={mut.isPending} onClick={() => mut.mutate()}>
          {mut.isPending ? "Importing…" : "Import"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
