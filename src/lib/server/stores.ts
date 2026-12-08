import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql, type Sql } from "@/lib/db";
import { channelOrdersFromBody, type ChannelOrderDraft } from "@/lib/shipping/channel-order";
import { channelById, sampleChannelOrders } from "@/lib/shipping/channels";
import type { AddressInput } from "@/lib/shipping/types";

export type StoreStatus = "connected" | "paused";
export type ChannelOrderStatus = "open" | "in_cart" | "labeled" | "pushed" | "skipped";

export type StoreRow = {
  id: number;
  channel: string;
  channelName: string;
  kind: "marketplace" | "store";
  name: string;
  domain: string | null;
  status: StoreStatus;
  keyLast4: string | null;
  ingestToken: string;
  openCount: number;
};

export type ChannelOrderRow = {
  id: number;
  storeId: number;
  storeName: string;
  channel: string;
  channelName: string;
  kind: "marketplace" | "store";
  externalId: string;
  buyerName: string;
  email: string | null;
  items: string;
  weightLb: number;
  lengthIn: number;
  widthIn: number;
  heightIn: number;
  ship: AddressInput;
  status: ChannelOrderStatus;
  shipmentId: number | null;
  trackingNumber: string | null;
};

function num(v: unknown, fallback = 0): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function str(v: unknown): string {
  return v == null ? "" : String(v);
}

function strNull(v: unknown): string | null {
  if (v == null || v === "") return null;
  return String(v);
}

function bool(v: unknown): boolean {
  return v === true || v === "t" || v === "true" || v === 1 || v === "1";
}

function newToken(): string {
  return `${crypto.randomUUID().replace(/-/g, "")}${crypto.randomUUID().replace(/-/g, "")}`;
}

function cleanDomain(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim().replace(/^https?:\/\//i, "").replace(/\/$/, "");
  return v ? v.slice(0, 120) : null;
}

function last4(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  return v ? v.slice(-4) : null;
}

function channelMeta(id: string) {
  return channelById(id) ?? { id, name: id, kind: "store" as const };
}

function orderStatus(row: Record<string, unknown>): ChannelOrderStatus {
  const shipmentStatus = str(row.shipment_status);
  if (row.pushed_at && shipmentStatus !== "voided") return "pushed";
  if (shipmentStatus === "voided") return "open";
  if (str(row.shipment_tracking) && shipmentStatus !== "voided") return "labeled";
  if (row.shipment_id != null && shipmentStatus && shipmentStatus !== "voided") return "in_cart";
  if (str(row.status) === "skipped") return "skipped";
  return "open";
}

function mapOrder(row: Record<string, unknown>): ChannelOrderRow {
  const meta = channelMeta(str(row.channel));
  const tracking = strNull(row.shipment_tracking) ?? strNull(row.tracking_number);
  return {
    id: num(row.id),
    storeId: num(row.store_id),
    storeName: str(row.store_name),
    channel: meta.id,
    channelName: meta.name,
    kind: meta.kind,
    externalId: str(row.external_id),
    buyerName: str(row.buyer_name),
    email: strNull(row.email),
    items: str(row.items),
    weightLb: num(row.weight_lb, 1),
    lengthIn: num(row.length_in, 8),
    widthIn: num(row.width_in, 6),
    heightIn: num(row.height_in, 4),
    ship: {
      name: str(row.ship_name),
      company: strNull(row.ship_company),
      street1: str(row.ship_street1),
      street2: strNull(row.ship_street2),
      city: str(row.ship_city),
      state: str(row.ship_state),
      postalCode: str(row.ship_postal),
      country: str(row.ship_country) || "US",
      phone: strNull(row.ship_phone),
      isResidential: bool(row.ship_residential),
    },
    status: orderStatus(row),
    shipmentId:
      row.shipment_id == null || str(row.shipment_status) === "voided" ? null : num(row.shipment_id),
    trackingNumber: str(row.shipment_status) === "voided" ? null : tracking,
  };
}

function mapStore(row: Record<string, unknown>, openCount = 0): StoreRow {
  const meta = channelMeta(str(row.channel));
  return {
    id: num(row.id),
    channel: meta.id,
    channelName: meta.name,
    kind: meta.kind,
    name: str(row.name),
    domain: strNull(row.domain),
    status: str(row.status) === "paused" ? "paused" : "connected",
    keyLast4: strNull(row.key_last4),
    ingestToken: str(row.ingest_token),
    openCount,
  };
}

async function loadOrders(sql: Sql, userId: string): Promise<ChannelOrderRow[]> {
  const rows = await sql`
    select co.*, st.name as store_name, st.channel,
      s.status as shipment_status, s.tracking_number as shipment_tracking
    from channel_orders co
    join stores st on st.id = co.store_id
    left join shipments s on s.id = co.shipment_id and s.user_id = co.user_id
    where co.user_id = ${userId}
    order by co.created_at desc
    limit 300
  `;
  return rows.map(mapOrder);
}

async function writeOrders(
  sql: Sql,
  userId: string,
  storeId: number,
  drafts: ChannelOrderDraft[],
): Promise<{ imported: number; skipped: number }> {
  let imported = 0;
  let skipped = 0;
  for (const d of drafts) {
    const existing = await sql`
      select id, shipment_id from channel_orders
      where store_id = ${storeId} and external_id = ${d.externalId} and user_id = ${userId}
    `;
    if (existing[0]?.shipment_id != null) {
      skipped += 1;
      continue;
    }
    const ship = d.ship;
    if (existing[0]) {
      await sql`
        update channel_orders set
          buyer_name = ${d.buyerName},
          email = ${d.email},
          ship_name = ${ship.name},
          ship_company = ${ship.company ?? null},
          ship_street1 = ${ship.street1},
          ship_street2 = ${ship.street2 ?? null},
          ship_city = ${ship.city},
          ship_state = ${ship.state},
          ship_postal = ${ship.postalCode},
          ship_country = ${ship.country ?? "US"},
          ship_phone = ${ship.phone ?? null},
          ship_residential = ${ship.isResidential ?? true},
          items = ${d.items},
          weight_lb = ${d.weightLb},
          length_in = ${d.lengthIn},
          width_in = ${d.widthIn},
          height_in = ${d.heightIn},
          status = 'open'
        where id = ${existing[0].id} and user_id = ${userId}
      `;
    } else {
      await sql`
        insert into channel_orders (
          user_id, store_id, external_id, buyer_name, email,
          ship_name, ship_company, ship_street1, ship_street2, ship_city, ship_state,
          ship_postal, ship_country, ship_phone, ship_residential,
          items, weight_lb, length_in, width_in, height_in
        ) values (
          ${userId}, ${storeId}, ${d.externalId}, ${d.buyerName}, ${d.email},
          ${ship.name}, ${ship.company ?? null}, ${ship.street1}, ${ship.street2 ?? null},
          ${ship.city}, ${ship.state}, ${ship.postalCode}, ${ship.country ?? "US"},
          ${ship.phone ?? null}, ${ship.isResidential ?? true},
          ${d.items}, ${d.weightLb}, ${d.lengthIn}, ${d.widthIn}, ${d.heightIn}
        )
      `;
    }
    imported += 1;
  }
  return { imported, skipped };
}

export class IngestError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function ingestChannelPayload(token: string, body: unknown) {
  const trimmed = token.trim();
  if (!trimmed) throw new IngestError("Missing bearer token", 401);
  const sql = await getSql();
  const stores = await sql`
    select id, user_id, status from stores where ingest_token = ${trimmed}
  `;
  const store = stores[0];
  if (!store) throw new IngestError("Unknown store", 401);
  if (str(store.status) !== "connected") throw new IngestError("Store is paused", 409);
  const drafts = channelOrdersFromBody(body);
  return writeOrders(sql, str(store.user_id), num(store.id), drafts);
}

export const storeDesk = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const storeRows = await sql`
      select s.id, s.channel, s.name, s.domain, s.status, s.key_last4, s.ingest_token,
        (select count(*) from channel_orders co
          where co.store_id = s.id and co.user_id = s.user_id
            and co.status <> 'skipped' and co.shipment_id is null) as open_count
      from stores s
      where s.user_id = ${context.userId}
      order by s.created_at desc
    `;
    const orders = await loadOrders(sql, context.userId);
    const stores = storeRows.map((row) => mapStore(row, num(row.open_count)));
    return { stores, orders };
  });

export const saveStore = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (data: { id?: number; channel: string; name: string; domain?: string; apiKey?: string }) => data,
  )
  .handler(async ({ context, data }): Promise<StoreRow> => {
    const meta = channelById(data.channel);
    if (!meta) throw new Error("Choose a marketplace or store.");
    const name = data.name.trim().slice(0, 80);
    if (name.length < 2) throw new Error("Store name is required.");
    const domain = cleanDomain(data.domain);
    const sql = await getSql();
    if (data.id) {
      const existing = await sql`
        select id from stores where id = ${data.id} and user_id = ${context.userId}
      `;
      if (!existing[0]) throw new Error("Store not found");
      const nextKey = (data.apiKey ?? "").trim();
      const rows = nextKey
        ? await sql`
            update stores set
              name = ${name},
              domain = ${domain},
              api_key = ${nextKey},
              key_last4 = ${last4(nextKey)}
            where id = ${data.id} and user_id = ${context.userId}
            returning id, channel, name, domain, status, key_last4, ingest_token
          `
        : await sql`
            update stores set name = ${name}, domain = ${domain}
            where id = ${data.id} and user_id = ${context.userId}
            returning id, channel, name, domain, status, key_last4, ingest_token
          `;
      return mapStore(rows[0]!);
    }
    const key = (data.apiKey ?? "").trim();
    const rows = await sql`
      insert into stores (user_id, channel, name, domain, api_key, key_last4, ingest_token)
      values (
        ${context.userId}, ${meta.id}, ${name}, ${domain},
        ${key || null}, ${last4(key)}, ${newToken()}
      )
      returning id, channel, name, domain, status, key_last4, ingest_token
    `;
    return mapStore(rows[0]!);
  });

export const setStoreStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { id: number; status: StoreStatus }) => data)
  .handler(async ({ context, data }) => {
    const status = data.status === "paused" ? "paused" : "connected";
    const sql = await getSql();
    const rows = await sql`
      update stores set status = ${status}
      where id = ${data.id} and user_id = ${context.userId}
      returning id
    `;
    if (!rows[0]) throw new Error("Store not found");
    return { ok: true };
  });

export const deleteStore = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: number) => id)
  .handler(async ({ context, data: id }) => {
    const sql = await getSql();
    await sql`delete from stores where id = ${id} and user_id = ${context.userId}`;
    return { ok: true };
  });

export const importChannelOrders = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { storeId: number; orders: ChannelOrderDraft[] }) => ({
    storeId: data.storeId,
    orders: (data.orders ?? []).slice(0, 200),
  }))
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const stores = await sql`
      select id from stores where id = ${data.storeId} and user_id = ${context.userId}
    `;
    if (!stores[0]) throw new Error("Store not found");
    return writeOrders(sql, context.userId, data.storeId, data.orders);
  });

export const importSampleOrders = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((storeId: number) => storeId)
  .handler(async ({ context, data: storeId }) => {
    const sql = await getSql();
    const stores = await sql`
      select id, channel from stores where id = ${storeId} and user_id = ${context.userId}
    `;
    if (!stores[0]) throw new Error("Store not found");
    const drafts = channelOrdersFromBody(sampleChannelOrders(str(stores[0].channel)));
    return writeOrders(sql, context.userId, storeId, drafts);
  });

export const skipChannelOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: number) => id)
  .handler(async ({ context, data: id }) => {
    const sql = await getSql();
    const rows = await sql`
      update channel_orders set status = 'skipped'
      where id = ${id} and user_id = ${context.userId} and shipment_id is null
      returning id
    `;
    if (!rows[0]) throw new Error("Order is already in a shipment");
    return { ok: true };
  });

export const recordChannelTracking = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: number) => id)
  .handler(async ({ context, data: id }) => {
    const sql = await getSql();
    const rows = await sql`
      select co.id, s.tracking_number
      from channel_orders co
      join shipments s on s.id = co.shipment_id and s.user_id = co.user_id
      where co.id = ${id} and co.user_id = ${context.userId}
        and s.tracking_number is not null
        and s.status <> 'voided'
    `;
    const tracking = strNull(rows[0]?.tracking_number);
    if (!tracking) throw new Error("Print the label before recording tracking.");
    await sql`
      update channel_orders set
        tracking_number = ${tracking},
        pushed_at = now(),
        status = 'pushed'
      where id = ${id} and user_id = ${context.userId}
    `;
    return { trackingNumber: tracking };
  });

export const getChannelOrder = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: number) => id)
  .handler(async ({ context, data: id }): Promise<ChannelOrderRow> => {
    const sql = await getSql();
    const rows = await sql`
      select co.*, st.name as store_name, st.channel,
        s.status as shipment_status, s.tracking_number as shipment_tracking
      from channel_orders co
      join stores st on st.id = co.store_id
      left join shipments s on s.id = co.shipment_id and s.user_id = co.user_id
      where co.id = ${id} and co.user_id = ${context.userId}
    `;
    if (!rows[0]) throw new Error("Store order not found");
    return mapOrder(rows[0]);
  });
