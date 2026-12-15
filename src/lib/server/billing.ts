import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { mintShipmentsAfterVerify } from "./checkout";
import { mapOrder, mapShipment } from "./map";
import { isAccountBilling, parseBillingLevel, type BillingLevel } from "@/lib/shipping/types";

export type StatementView = {
  id: number;
  status: "open" | "paid";
  weekStart: string;
  dueAt: string;
  billingLevel: BillingLevel;
  totalCents: number;
  shipmentCount: number;
  openedAt: string;
  paidAt: string | null;
  overdue: boolean;
  orders: {
    id: number;
    totalCents: number;
    shipmentCount: number;
    createdAt: string;
    status: string;
  }[];
};

function weekStartUtc(now = new Date()): string {
  const utc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = utc.getUTCDay();
  utc.setUTCDate(utc.getUTCDate() - (day === 0 ? 6 : day - 1));
  return utc.toISOString().slice(0, 10);
}

function periodStart(level: Exclude<BillingLevel, "prepaid">, now = new Date()): string {
  if (level === "monthly") {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  }
  const monday = weekStartUtc(now);
  if (level === "weekly") return monday;
  const anchor = Date.UTC(2024, 0, 1);
  const start = new Date(`${monday}T00:00:00.000Z`).getTime();
  const days = Math.round((start - anchor) / 86_400_000);
  const offset = ((days % 14) + 14) % 14;
  return new Date(start - offset * 86_400_000).toISOString().slice(0, 10);
}

function dueIso(level: Exclude<BillingLevel, "prepaid">, start: string): string {
  const due = new Date(`${start}T00:00:00.000Z`);
  if (level === "monthly") due.setUTCMonth(due.getUTCMonth() + 1);
  else due.setUTCDate(due.getUTCDate() + (level === "biweekly" ? 14 : 7));
  return due.toISOString();
}

async function accountBilling(userId: string): Promise<Exclude<BillingLevel, "prepaid">> {
  const sql = await getSql();
  const rows = await sql`select billing_level from profiles where user_id = ${userId} limit 1`;
  const level = parseBillingLevel(rows[0]?.billing_level);
  if (!isAccountBilling(level)) {
    throw new Error("This account pays before each label.");
  }
  return level;
}

async function ensureOpenStatement(userId: string, level: Exclude<BillingLevel, "prepaid">): Promise<number> {
  const sql = await getSql();
  const start = periodStart(level);
  const open = await sql`
    select id from statements
    where user_id = ${userId} and status = 'open' and week_start = ${start} and billing_level = ${level}
    order by id asc
    limit 1
  `;
  if (open[0]) return Number(open[0].id);
  const inserted = await sql`
    insert into statements (user_id, week_start, due_at, billing_level)
    values (${userId}, ${start}, ${dueIso(level, start)}, ${level})
    returning id
  `;
  return Number(inserted[0]!.id);
}

async function refreshStatement(statementId: number) {
  const sql = await getSql();
  await sql`
    update statements set
      total_cents = coalesce((
        select sum(total_cents) from orders
        where statement_id = ${statementId} and status = 'on_account'
      ), 0),
      shipment_count = coalesce((
        select sum(shipment_count) from orders
        where statement_id = ${statementId} and status = 'on_account'
      ), 0)
    where id = ${statementId} and status = 'open'
  `;
}

function asIso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  if (v == null || v === "") return "";
  return String(v);
}

function mapStatement(row: Record<string, unknown>, orders: StatementView["orders"]): StatementView {
  const dueAt = asIso(row.due_at);
  const status = String(row.status) === "paid" ? "paid" : "open";
  const weekRaw = asIso(row.week_start);
  return {
    id: Number(row.id),
    status,
    weekStart: weekRaw.slice(0, 10),
    dueAt,
    billingLevel: parseBillingLevel(row.billing_level),
    totalCents: Number(row.total_cents ?? 0),
    shipmentCount: Number(row.shipment_count ?? 0),
    openedAt: asIso(row.opened_at),
    paidAt: row.paid_at == null ? null : asIso(row.paid_at),
    overdue: status === "open" && dueAt !== "" && new Date(dueAt).getTime() < Date.now(),
    orders,
  };
}

/**
 * Weekly accounts: operator already approved terms. Record a verified
 * account release (no card), then mint. Money is collected when the statement is paid.
 */
export const releaseOnWeeklyAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { shipmentIds: number[] }) => data)
  .handler(async ({ context, data }) => {
    const level = await accountBilling(context.userId);
    const ids = Array.from(new Set(data.shipmentIds)).slice(0, 200);
    if (ids.length === 0) throw new Error("Select at least one shipment.");

    const sql = await getSql();
    const idAt = (offset: number) => ids.map((_, i) => `$${i + offset}`).join(", ");
    const quoted = await sql.query(
      `select * from shipments
       where user_id = $1 and status = 'quoted' and id in (${idAt(2)})
       order by id asc`,
      [context.userId, ...ids],
    );
    if (quoted.length !== ids.length) {
      throw new Error("One or more shipments are no longer in the cart.");
    }
    const shipments = quoted.map(mapShipment);
    for (const s of shipments) {
      if (s.trackingNumber || s.labelPayload) {
        throw new Error("A selected shipment already has a label.");
      }
      if (!s.serviceCode || !s.customerRateCents) {
        throw new Error("Every shipment needs a service before it can be billed.");
      }
    }

    const subtotal = shipments.reduce(
      (sum, s) => sum + (s.upsRateCents ?? 0) + (s.fuelCents ?? 0) + (s.surchargeCents ?? 0),
      0,
    );
    const markup = shipments.reduce((sum, s) => sum + (s.markupCents ?? 0), 0);
    const total = shipments.reduce((sum, s) => sum + (s.customerRateCents ?? 0), 0);
    const statementId = await ensureOpenStatement(context.userId, level);

    const orderRows = await sql`
      insert into orders (
        user_id, status, subtotal_cents, markup_cents, total_cents, shipment_count,
        billing_level, statement_id
      ) values (
        ${context.userId}, 'pending_payment', ${subtotal}, ${markup}, ${total}, ${shipments.length},
        ${level}, ${statementId}
      ) returning *
    `;
    const order = mapOrder(orderRows[0]!);

    await sql.query(
      `update shipments set order_id = $1, status = 'pending_payment', updated_at = now()
       where user_id = $2 and status = 'quoted' and id in (${idAt(3)})`,
      [order.id, context.userId, ...ids],
    );

    const pay = await sql`
      insert into payments (
        user_id, order_id, amount_cents, status, method, card_brand,
        processor_ref, verified_at
      ) values (
        ${context.userId}, ${order.id}, ${total}, 'verified', ${level}, 'account',
        ${`TERMS-${order.id}`}, now()
      ) returning id
    `;
    const paymentId = Number(pay[0]!.id);
    const locked = await sql`
      update orders
      set status = 'on_account', payment_id = ${paymentId}
      where id = ${order.id} and user_id = ${context.userId} and status = 'pending_payment'
      returning *
    `;
    if (!locked[0]) throw new Error("Weekly order could not be opened.");

    const minted = await mintShipmentsAfterVerify({
      userId: context.userId,
      orderId: order.id,
      shipments,
    });
    await refreshStatement(statementId);

    return {
      ok: true as const,
      order: mapOrder(locked[0]),
      last4: null as string | null,
      brand: "account",
      shipments: minted.labeled,
      labelErrors: minted.labelErrors,
    };
  });

export const listStatements = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<StatementView[]> => {
    const sql = await getSql();
    const rows = await sql`
      select * from statements
      where user_id = ${context.userId}
      order by id desc
      limit 24
    `;
    const views: StatementView[] = [];
    for (const row of rows) {
      if (String(row.status) === "open") await refreshStatement(Number(row.id));
    }
    const fresh = await sql`
      select * from statements
      where user_id = ${context.userId}
      order by id desc
      limit 24
    `;
    for (const row of fresh) {
      const orders = await sql`
        select id, total_cents, shipment_count, created_at, status
        from orders
        where statement_id = ${Number(row.id)} and user_id = ${context.userId}
        order by id asc
      `;
      views.push(
        mapStatement(
          row,
          orders.map((o) => ({
            id: Number(o.id),
            totalCents: Number(o.total_cents),
            shipmentCount: Number(o.shipment_count),
            createdAt: String(o.created_at),
            status: String(o.status),
          })),
        ),
      );
    }
    return views;
  });

export const settleWeeklyStatement = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { statementId: number }) => data)
  .handler(async () => {
    throw new Error("Card payment is turned off. Pay the statement with PayPal.");
  });
