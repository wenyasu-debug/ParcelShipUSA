import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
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
  const profile = await sql`
    select rep_id, commission_percent from profiles where user_id = ${args.userId} limit 1
  `;
  const repId = profile[0]?.rep_id ?? null;
  const commissionPercent = profile[0]?.commission_percent ?? 3;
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
          rep_id = ${repId},
          commission_percent = ${commissionPercent},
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
 * Card checkout is off. Customers pay with PayPal (`startPaypalCheckout`).
 */
export const checkoutAndPay = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: PayInput) => data)
  .handler(async () => {
    throw new Error("Card payment is turned off. Pay with PayPal.");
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
    const me = await sql`select role from profiles where user_id = ${context.userId} limit 1`;
    const operator = me[0]?.role === "operator";
    const orders = operator
      ? await sql`
          select o.*, p.card_last4, p.card_brand, p.status as payment_status, p.processor_ref
          from orders o
          left join payments p on p.id = o.payment_id
          where o.id = ${id} and o.status in ('paid', 'on_account')
        `
      : await sql`
          select o.*, p.card_last4, p.card_brand, p.status as payment_status, p.processor_ref
          from orders o
          left join payments p on p.id = o.payment_id
          where o.id = ${id} and o.user_id = ${context.userId}
        `;
    if (!orders[0]) throw new Error("Order not found");
    const order = mapOrder(orders[0]);
    const shipRows = await sql`
      select * from shipments where order_id = ${id} and user_id = ${order.userId} order by id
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
    const me = await sql`select role from profiles where user_id = ${context.userId} limit 1`;
    const operator = me[0]?.role === "operator";
    const rows = await sql`
      select s.* from shipments s
      join orders o on o.id = s.order_id and o.user_id = s.user_id
      where s.id = ${id}
        and (${operator} or s.user_id = ${context.userId})
        and o.status in ('paid', 'on_account')
        and s.status = 'paid'
        and s.tracking_number is null
    `;
    if (!rows[0]) throw new Error("No paid shipment waiting for a label.");
    const s = mapShipment(rows[0]);
    const profile = await sql`
      select rep_id, commission_percent from profiles where user_id = ${s.userId} limit 1
    `;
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
          rep_id = ${profile[0]?.rep_id ?? null},
          commission_percent = ${profile[0]?.commission_percent ?? 3},
          updated_at = now()
        where id = ${s.id} and user_id = ${s.userId} and tracking_number is null
        returning *
      `;
      if (!updated[0]) throw new Error("Label could not be saved.");
      return mapShipment(updated[0]);
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Carrier label request failed.";
      await sql`
        update shipments set label_error = ${reason}, updated_at = now()
        where id = ${s.id} and user_id = ${s.userId}
      `;
      throw new Error(reason);
    }
  });
