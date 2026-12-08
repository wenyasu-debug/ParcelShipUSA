import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { chargeCard } from "@/lib/shipping/processor";
import { orderReleasesLabels, type OrderRow, type ShipmentRow } from "@/lib/shipping/types";
import { mapOrder, mapShipment } from "./map";
import { mintLabel } from "./mint";

export type PayInput = {
  shipmentIds: number[];
  pan: string;
  expMonth: number;
  expYear: number;
  cvc: string;
  billingPostal: string;
  nameOnCard: string;
};

/**
 * Mint tracking and label bytes for an order whose payment is already verified
 * (card) or whose weekly account has been released. Never call this before that.
 */
export async function mintShipmentsAfterVerify(args: {
  userId: string;
  orderId: number;
  shipments: ShipmentRow[];
}): Promise<{ labeled: ShipmentRow[]; labelErrors: { id: number; reason: string }[] }> {
  const sql = await getSql();
  const labeled: ShipmentRow[] = [];
  const labelErrors: { id: number; reason: string }[] = [];
  for (const s of args.shipments) {
    try {
      const minted = await mintLabel(s);
      const updated = await sql`
        update shipments set
          status = 'labeled',
          tracking_number = ${minted.trackingNumber},
          label_payload = ${JSON.stringify(minted.payload)},
          ups_shipment_id = ${minted.upsShipmentId},
          label_error = null,
          labeled_at = now(),
          updated_at = now()
        where id = ${s.id}
          and user_id = ${args.userId}
          and order_id = ${args.orderId}
          and tracking_number is null
        returning *
      `;
      if (updated[0]) labeled.push(mapShipment(updated[0]));
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Carrier label request failed.";
      await sql`
        update shipments set
          status = 'paid',
          label_error = ${reason},
          updated_at = now()
        where id = ${s.id} and user_id = ${args.userId} and order_id = ${args.orderId}
      `;
      labelErrors.push({ id: s.id, reason });
    }
  }
  return { labeled, labelErrors };
}

/**
 * Charge the card, verify the processor result, THEN buy the carrier label.
 * Labels and tracking numbers are never written unless payment.status = verified.
 */
export const checkoutAndPay = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: PayInput) => data)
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

    const charge = chargeCard({
      pan: data.pan,
      expMonth: data.expMonth,
      expYear: data.expYear,
      cvc: data.cvc,
      amountCents: total,
      postalCode: data.billingPostal,
    });

    if (!charge.ok || charge.status !== "verified") {
      const reason = !charge.ok ? charge.reason : "Payment could not be verified.";
      const pay = await sql`
        insert into payments (
          user_id, order_id, amount_cents, status, card_last4, card_brand, failure_reason
        ) values (
          ${context.userId}, ${order.id}, ${total}, 'failed',
          ${charge.last4}, ${charge.brand}, ${reason}
        ) returning id
      `;
      await sql`
        update orders set status = 'failed', payment_id = ${Number(pay[0]!.id)}
        where id = ${order.id} and user_id = ${context.userId}
      `;
      await sql.query(
        `update shipments set status = 'quoted', order_id = null, updated_at = now()
         where user_id = $1 and order_id = $2 and tracking_number is null`,
        [context.userId, order.id],
      );
      return {
        ok: false as const,
        reason,
        orderId: order.id,
      };
    }

    // Payment verified — only now mint tracking numbers and label payloads.
    const pay = await sql`
      insert into payments (
        user_id, order_id, amount_cents, status, card_last4, card_brand,
        processor_ref, verified_at
      ) values (
        ${context.userId}, ${order.id}, ${total}, 'verified',
        ${charge.last4}, ${charge.brand}, ${charge.processorRef}, now()
      ) returning id
    `;
    const paymentId = Number(pay[0]!.id);

    const locked = await sql`
      update orders
      set status = 'paid', payment_id = ${paymentId}, paid_at = now()
      where id = ${order.id} and user_id = ${context.userId} and status = 'pending_payment'
      returning *
    `;
    if (!locked[0]) {
      throw new Error("Order could not be marked paid.");
    }

    const labeled: ShipmentRow[] = [];
    const labelErrors: { id: number; reason: string }[] = [];
    const minted = await mintShipmentsAfterVerify({
      userId: context.userId,
      orderId: order.id,
      shipments,
    });
    labeled.push(...minted.labeled);
    labelErrors.push(...minted.labelErrors);

    return {
      ok: true as const,
      order: mapOrder(locked[0]),
      last4: charge.last4,
      brand: charge.brand,
      shipments: labeled,
      labelErrors,
    };
  });

export const listOrders = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<(OrderRow & { last4: string | null; brand: string | null })[]> => {
    const sql = await getSql();
    const rows = await sql`
      select o.*, p.card_last4, p.card_brand
      from orders o
      left join payments p on p.id = o.payment_id
      where o.user_id = ${context.userId}
      order by o.created_at desc
      limit 100
    `;
    return rows.map((row) => ({
      ...mapOrder(row),
      last4: row.card_last4 == null ? null : String(row.card_last4),
      brand: row.card_brand == null ? null : String(row.card_brand),
    }));
  });

export const getOrder = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((id: number) => id)
  .handler(async ({ context, data: id }) => {
    const sql = await getSql();
    const orders = await sql`
      select o.*, p.card_last4, p.card_brand, p.status as payment_status, p.processor_ref
      from orders o
      left join payments p on p.id = o.payment_id
      where o.id = ${id} and o.user_id = ${context.userId}
    `;
    if (!orders[0]) throw new Error("Order not found");
    const order = mapOrder(orders[0]);
    const shipRows = await sql`
      select * from shipments where order_id = ${id} and user_id = ${context.userId} order by id
    `;
    const shipments = shipRows.map(mapShipment).map((s) => {
      if (!orderReleasesLabels(order.status) || s.status !== "labeled") {
        return { ...s, trackingNumber: null, labelPayload: null };
      }
      return s;
    });
    return {
      order,
      shipments,
      last4: orders[0].card_last4 == null ? null : String(orders[0].card_last4),
      brand: orders[0].card_brand == null ? null : String(orders[0].card_brand),
      paymentStatus: orders[0].payment_status == null ? null : String(orders[0].payment_status),
    };
  });

export const retryLabel = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: number) => id)
  .handler(async ({ context, data: id }): Promise<ShipmentRow> => {
    const sql = await getSql();
    const rows = await sql`
      select s.* from shipments s
      join orders o on o.id = s.order_id
      where s.id = ${id}
        and s.user_id = ${context.userId}
        and o.user_id = ${context.userId}
        and o.status in ('paid', 'on_account')
        and s.status = 'paid'
        and s.tracking_number is null
    `;
    if (!rows[0]) throw new Error("No paid shipment waiting for a label.");
    const s = mapShipment(rows[0]);
    try {
      const minted = await mintLabel(s);
      const updated = await sql`
        update shipments set
          status = 'labeled',
          tracking_number = ${minted.trackingNumber},
          label_payload = ${JSON.stringify(minted.payload)},
          ups_shipment_id = ${minted.upsShipmentId},
          label_error = null,
          labeled_at = now(),
          updated_at = now()
        where id = ${s.id} and user_id = ${context.userId} and tracking_number is null
        returning *
      `;
      if (!updated[0]) throw new Error("Label could not be saved.");
      return mapShipment(updated[0]);
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Carrier label request failed.";
      await sql`
        update shipments set label_error = ${reason}, updated_at = now()
        where id = ${s.id} and user_id = ${context.userId}
      `;
      throw new Error(reason);
    }
  });
