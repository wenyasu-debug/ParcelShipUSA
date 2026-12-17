import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { CONTACT_EMAIL, CONTACT_PHONE, SITE_URL } from "@/lib/brand";
import { getSql } from "@/lib/db";
import { formatCents, formatDate, formatWeight } from "@/lib/format";
import { requirePermission } from "@/lib/server/rbac";
import { paypalCheckoutUrl } from "@/lib/shipping/paypal";
import { mintShipmentsAfterVerify } from "./checkout";
import { mapOrder, mapShipment } from "./map";
import { isAccountBilling, parseBillingLevel, type BillingLevel } from "@/lib/shipping/types";
import { periodDueIso, periodStart } from "@/lib/shipping/billing-period";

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
    labels: {
      id: number;
      trackingNumber: string | null;
      weightOz: number;
      amountCents: number;
    }[];
  }[];
};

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
    values (${userId}, ${start}, ${periodDueIso(level, start)}, ${level})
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
      const orderIds = orders.map((order) => Number(order.id));
      const ships =
        orderIds.length === 0
          ? []
          : await sql.query(
              `select id, order_id, tracking_number, weight_oz, customer_rate_cents
               from shipments
               where user_id = $1
                 and order_id = any($2::int[])
                 and status <> 'voided'
               order by id asc`,
              [context.userId, orderIds],
            );
      const labelsByOrder = new Map<number, StatementView["orders"][number]["labels"]>();
      for (const ship of ships) {
        const orderId = Number(ship.order_id);
        const list = labelsByOrder.get(orderId) ?? [];
        list.push({
          id: Number(ship.id),
          trackingNumber: ship.tracking_number == null ? null : String(ship.tracking_number),
          weightOz: Number(ship.weight_oz ?? 0),
          amountCents: Number(ship.customer_rate_cents ?? 0),
        });
        labelsByOrder.set(orderId, list);
      }
      views.push(
        mapStatement(
          row,
          orders.map((o) => ({
            id: Number(o.id),
            totalCents: Number(o.total_cents),
            shipmentCount: Number(o.shipment_count),
            createdAt: String(o.created_at),
            status: String(o.status),
            labels: labelsByOrder.get(Number(o.id)) ?? [],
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

export type OperatorStatement = {
  id: number;
  status: "open" | "paid";
  billingLevel: BillingLevel;
  periodStart: string;
  dueAt: string;
  totalCents: number;
  customer: string;
  email: string | null;
  lines: {
    shipmentId: number;
    orderId: number;
    trackingNumber: string | null;
    serviceName: string | null;
    destination: string;
    lengthIn: number;
    widthIn: number;
    heightIn: number;
    weightOz: number;
    amountCents: number;
    labeledAt: string | null;
  }[];
};

function ymd(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const match = String(value ?? "").match(/\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : "";
}

async function loadOperatorStatement(statementId: number): Promise<OperatorStatement & { userId: string }> {
  const sql = await getSql();
  if (!Number.isFinite(statementId) || statementId <= 0) throw new Error("Choose a statement.");
  if (await sql`select id from statements where id = ${statementId} and status = 'open'`.then((rows) => rows[0])) {
    await refreshStatement(statementId);
  }
  const rows = await sql`
    select s.*, p.email, p.display_name, p.company_name
    from statements s
    join profiles p on p.user_id = s.user_id
    where s.id = ${statementId}
    limit 1
  `;
  if (!rows[0]) throw new Error("Statement not found.");
  const row = rows[0];
  const ships = await sql`
    select sh.id, sh.order_id, sh.tracking_number, sh.service_name, sh.to_city, sh.to_state, sh.to_postal,
           sh.customer_rate_cents, sh.labeled_at, sh.length_in, sh.width_in, sh.height_in, sh.weight_oz
    from shipments sh
    join orders o on o.id = sh.order_id and o.user_id = sh.user_id
    where o.statement_id = ${statementId}
      and o.status in ('on_account', 'paid')
      and sh.status in ('labeled', 'paid')
    order by sh.id asc
  `;
  const lines = ships.map((ship) => ({
    shipmentId: Number(ship.id),
    orderId: Number(ship.order_id),
    trackingNumber: ship.tracking_number == null ? null : String(ship.tracking_number),
    serviceName: ship.service_name == null ? null : String(ship.service_name),
    destination: [ship.to_city, ship.to_state, ship.to_postal].filter(Boolean).join(", "),
    lengthIn: Number(ship.length_in ?? 0),
    widthIn: Number(ship.width_in ?? 0),
    heightIn: Number(ship.height_in ?? 0),
    weightOz: Number(ship.weight_oz ?? 0),
    amountCents: Number(ship.customer_rate_cents ?? 0),
    labeledAt: ship.labeled_at == null ? null : String(ship.labeled_at),
  }));
  const totalCents = lines.reduce((sum, line) => sum + line.amountCents, 0);
  return {
    id: Number(row.id),
    userId: String(row.user_id),
    status: String(row.status) === "paid" ? "paid" : "open",
    billingLevel: parseBillingLevel(row.billing_level),
    periodStart: ymd(row.week_start),
    dueAt: ymd(row.due_at),
    totalCents,
    customer:
      String(row.company_name ?? "").trim() ||
      String(row.display_name ?? "").trim() ||
      String(row.email ?? "").trim() ||
      "Customer",
    email: row.email == null || String(row.email).trim() === "" ? null : String(row.email).trim(),
    lines,
  };
}

export const operatorStatement = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((statementId: number) => statementId)
  .handler(async ({ context, data }): Promise<OperatorStatement> => {
    await requirePermission(context.userId, "customers");
    const statement = await loadOperatorStatement(data);
    const { userId: _userId, ...view } = statement;
    return view;
  });

export const sendStatementInvoice = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { statementId: number }) => data)
  .handler(async ({ context, data }) => {
    await requirePermission(context.userId, "customers");
    const statement = await loadOperatorStatement(data.statementId);
    if (!statement.email) throw new Error("This customer has no email address.");
    if (statement.lines.length === 0 || statement.totalCents <= 0) {
      throw new Error("This statement has no charges to invoice.");
    }
    const key = process.env.RESEND_API_KEY?.trim();
    if (!key) throw new Error("Invoice email is not set up yet. Write to info@parcelshipusa.com.");
    const sql = await getSql();
    const payeeRows = await sql`select paypal_email from platform_settings where id = 1`;
    const payee = String(payeeRows[0]?.paypal_email ?? "").trim();
    const open = statement.status === "open";
    const payUrl = open
      ? paypalCheckoutUrl({
          email: payee,
          amountCents: statement.totalCents,
          itemName: `Parcelship USA statement ${statement.id}`,
          custom: `statement-${statement.id}`,
          returnUrl: `${SITE_URL}/billing?paypal=return`,
          cancelUrl: `${SITE_URL}/billing?paypal=cancel`,
        })
      : null;
    const period = statement.periodStart ? formatDate(statement.periodStart) : `statement ${statement.id}`;
    const due = statement.dueAt ? formatDate(statement.dueAt) : "";
    const level =
      statement.billingLevel === "monthly"
        ? "Monthly bill"
        : statement.billingLevel === "biweekly"
          ? "Bi-weekly bill"
          : "Weekly bill";
    const lines = statement.lines
      .map((line) => {
        const when = line.labeledAt ? formatDate(line.labeledAt) : "";
        const size =
          line.lengthIn && line.widthIn && line.heightIn
            ? `${line.lengthIn}×${line.widthIn}×${line.heightIn} in`
            : "";
        return [
          when,
          line.trackingNumber ?? "No tracking",
          line.serviceName ?? "",
          line.destination,
          size,
          line.weightOz ? formatWeight(line.weightOz) : "",
          formatCents(line.amountCents),
        ]
          .filter(Boolean)
          .join(" · ");
      })
      .join("\n");
    const from = process.env.RESET_EMAIL_FROM?.trim() || "Parcelship USA <info@parcelshipusa.com>";
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [statement.email],
        subject: `${open ? "Invoice" : "Receipt"} · ${level} · ${period}`,
        text: [
          "Parcelship USA",
          `${open ? "Invoice" : "Receipt"} · ${level}`,
          `Customer: ${statement.customer}`,
          `Period starting ${period}`,
          due ? `Due ${due}` : "",
          "",
          lines,
          "",
          `Total ${formatCents(statement.totalCents)}`,
          "",
          open
            ? `Pay with PayPal: ${payUrl}`
            : "This statement is paid. No payment is due.",
          `Or sign in and open the statement: ${SITE_URL}/billing`,
          "",
          `${CONTACT_EMAIL} · ${CONTACT_PHONE}`,
        ]
          .filter((line) => line !== "")
          .join("\n"),
      }),
    });
    if (!res.ok) throw new Error(`Could not send the invoice (${res.status}).`);
    return { email: statement.email, statementId: statement.id };
  });
