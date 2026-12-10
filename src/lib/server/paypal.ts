import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { PAYPAL_EMAIL } from "@/lib/brand";
import { getSql } from "@/lib/db";
import { mapOrder, mapShipment } from "./map";
import { requirePermission } from "./rbac";

async function payeeEmail(): Promise<string> {
  const sql = await getSql();
  const rows = await sql`select paypal_email from platform_settings where id = 1`;
  const email = String(rows[0]?.paypal_email ?? "").trim();
  return email || PAYPAL_EMAIL;
}

export const getPaypalPayee = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async () => ({ email: await payeeEmail() }));

export const savePaypalPayee = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { email: string }) => data)
  .handler(async ({ context, data }) => {
    await requirePermission(context.userId, "pricing");
    const email = data.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error("Enter a PayPal email.");
    }
    const sql = await getSql();
    await sql`
      insert into platform_settings (id, default_markup_percent, paypal_email)
      values (1, 15, ${email})
      on conflict (id) do update set paypal_email = ${email}
    `;
    return { email };
  });

/** Open a PayPal charge for the cart. Does not mint labels. */
export const startPaypalCheckout = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { shipmentIds: number[] }) => data)
  .handler(async ({ context, data }) => {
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
        throw new Error("Every shipment needs a service before payment.");
      }
    }
    const subtotal = shipments.reduce(
      (sum, s) => sum + (s.upsRateCents ?? 0) + (s.fuelCents ?? 0) + (s.surchargeCents ?? 0),
      0,
    );
    const markup = shipments.reduce((sum, s) => sum + (s.markupCents ?? 0), 0);
    const total = shipments.reduce((sum, s) => sum + (s.customerRateCents ?? 0), 0);
    const email = await payeeEmail();

    const orderRows = await sql`
      insert into orders (
        user_id, status, subtotal_cents, markup_cents, total_cents, shipment_count
      ) values (
        ${context.userId}, 'pending_payment', ${subtotal}, ${markup}, ${total}, ${shipments.length}
      ) returning *
    `;
    const order = mapOrder(orderRows[0]!);
    await sql.query(
      `update shipments set order_id = $1, status = 'pending_payment', updated_at = now()
       where user_id = $2 and status = 'quoted' and id in (${idAt(3)})`,
      [order.id, context.userId, ...ids],
    );
    await sql`
      insert into payments (
        user_id, order_id, amount_cents, status, method, processor_ref
      ) values (
        ${context.userId}, ${order.id}, ${total}, 'pending', 'paypal', ${email}
      )
    `;
    return {
      orderId: order.id,
      amountCents: total,
      shipmentCount: shipments.length,
      email,
    };
  });

/** Customer left PayPal without paying. Put the cart back. No label is created. */
export const cancelPaypalCheckout = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((orderId: number) => orderId)
  .handler(async ({ context, data: orderId }) => {
    const sql = await getSql();
    const orders = await sql`
      select id from orders
      where id = ${orderId} and user_id = ${context.userId} and status = 'pending_payment'
      limit 1
    `;
    if (!orders[0]) return { ok: false as const };
    await sql`
      update payments set status = 'failed', failure_reason = 'Left PayPal before paying'
      where order_id = ${orderId} and user_id = ${context.userId} and status = 'pending' and method = 'paypal'
    `;
    await sql`
      update orders set status = 'failed'
      where id = ${orderId} and user_id = ${context.userId} and status = 'pending_payment'
    `;
    await sql`
      update shipments set status = 'quoted', order_id = null, updated_at = now()
      where user_id = ${context.userId} and order_id = ${orderId} and tracking_number is null
    `;
    return { ok: true as const };
  });

/** Weekly statement charge opened at PayPal. The week stays open until PayPal confirms. */
export const startPaypalStatement = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { statementId: number }) => data)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const statements = await sql`
      select id from statements
      where id = ${data.statementId} and user_id = ${context.userId} and status = 'open'
      limit 1
    `;
    if (!statements[0]) throw new Error("That statement is not open.");
    const orders = await sql`
      select id, total_cents from orders
      where statement_id = ${data.statementId}
        and user_id = ${context.userId}
        and status = 'on_account'
      order by id asc
    `;
    if (orders.length === 0) throw new Error("Nothing to bill on this statement.");
    const total = orders.reduce((sum, row) => sum + Number(row.total_cents ?? 0), 0);
    if (total <= 0) throw new Error("Statement total is zero.");
    const email = await payeeEmail();
    const orderId = Number(orders[0]!.id);
    await sql`
      insert into payments (
        user_id, order_id, amount_cents, status, method, processor_ref
      ) values (
        ${context.userId}, ${orderId}, ${total}, 'pending', 'paypal', ${email}
      )
    `;
    return { statementId: data.statementId, orderId, amountCents: total, email };
  });
