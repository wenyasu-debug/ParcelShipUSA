import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { lbToOz, ozToLb } from "@/lib/format";
import { pickQuote, resolvePackage } from "@/lib/shipping/engine";
import { quotesForShipment } from "./quote";
import { assertAddress, assertPackage, cleanAddress } from "@/lib/shipping/validate";
import type {
  AddressInput,
  LabelPayload,
  PackageInput,
  PackageType,
  RateMode,
  RateQuote,
  ShipmentRow,
} from "@/lib/shipping/types";
import { fetchEasyPostLabelPdf } from "@/lib/shipping/easypost";
import { orderReleasesLabels, parseBillingLevel } from "@/lib/shipping/types";
import { mapProfile, mapShipment, shipmentFrom, shipmentTo } from "./map";
import { loadEasyPostCredentials } from "./ups";

export type ShipmentDraftInput = {
  from: AddressInput;
  to: AddressInput;
  package: PackageInput;
  serviceCode?: string | null;
  rateMode?: RateMode;
};

function hideMarkup(q: RateQuote): RateQuote {
  return {
    ...q,
    wholesaleCents: q.totalCents,
    fuelCents: 0,
    surchargeCents: 0,
    markupPercent: 0,
    markupCents: 0,
    publishedCents: undefined,
    negotiatedCents: undefined,
  };
}

async function markupFor(userId: string): Promise<number> {
  const sql = await getSql();
  const rows = await sql`select markup_percent, role from profiles where user_id = ${userId}`;
  if (rows[0]) return Number(rows[0].markup_percent ?? 15);
  const settings = await sql`select default_markup_percent from platform_settings where id = 1`;
  return Number(settings[0]?.default_markup_percent ?? 15);
}

function prepareDraft(input: ShipmentDraftInput) {
  const from = cleanAddress(input.from);
  const to = cleanAddress(input.to);
  assertAddress(from, "From");
  assertAddress(to, "To");
  const pkg = resolvePackage(input.package);
  assertPackage(pkg);
  return { from, to, pkg };
}

async function quotesFor(input: ShipmentDraftInput, markup: number) {
  const { from, to, pkg } = prepareDraft(input);
  const { quotes, source } = await quotesForShipment({
    from,
    to,
    pkg,
    markupPercent: markup,
    rateMode: input.rateMode,
  });
  return { from, to, pkg, quotes, source };
}

export const previewRates = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: ShipmentDraftInput) => data)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    const me = await sql`select * from profiles where user_id = ${context.userId}`;
    const profile = me[0] ? mapProfile(me[0]) : null;
    const operator = profile?.role === "operator";
    const markup = profile?.markupPercent ?? (await markupFor(context.userId));
    const { quotes, source } = await quotesFor(data, markup);
    return {
      quotes: operator ? quotes : quotes.map(hideMarkup),
      markupPercent: operator ? markup : undefined,
      isOperator: operator,
      source,
    };
  });

export const createQuotedShipment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: ShipmentDraftInput & { serviceCode: string; channelOrderId?: number }) => data)
  .handler(async ({ context, data }): Promise<ShipmentRow> => {
    const markup = await markupFor(context.userId);
    const { from: f, to: t, pkg, quotes } = await quotesFor(data, markup);
    const quote = pickQuote(quotes, data.serviceCode);
    const sql = await getSql();
    if (data.channelOrderId) {
      const own = await sql`
        select id from channel_orders
        where id = ${data.channelOrderId} and user_id = ${context.userId}
      `;
      if (!own[0]) throw new Error("Store order not found");
    }
    const rows = await sql`
      insert into shipments (
        user_id, status,
        from_name, from_company, from_street1, from_street2, from_city, from_state,
        from_postal, from_country, from_phone, from_residential,
        to_name, to_company, to_street1, to_street2, to_city, to_state,
        to_postal, to_country, to_phone, to_residential,
        weight_oz, length_in, width_in, height_in, package_type,
        service_code, service_name, zone, billable_lb,
        ups_rate_cents, fuel_cents, surcharge_cents, markup_percent, markup_cents, customer_rate_cents,
        simple_rate_code
      ) values (
        ${context.userId}, 'quoted',
        ${f.name}, ${f.company ?? null}, ${f.street1}, ${f.street2 ?? null}, ${f.city}, ${f.state.toUpperCase()},
        ${f.postalCode}, ${f.country ?? "US"}, ${f.phone ?? null}, ${f.isResidential ?? false},
        ${t.name}, ${t.company ?? null}, ${t.street1}, ${t.street2 ?? null}, ${t.city}, ${t.state.toUpperCase()},
        ${t.postalCode}, ${t.country ?? "US"}, ${t.phone ?? null}, ${t.isResidential ?? true},
        ${lbToOz(pkg.weightLb)}, ${pkg.lengthIn}, ${pkg.widthIn}, ${pkg.heightIn}, ${pkg.packageType},
        ${quote.serviceCode}, ${quote.serviceName}, ${quote.zone}, ${quote.billableLb},
        ${quote.wholesaleCents}, ${quote.fuelCents}, ${quote.surchargeCents},
        ${quote.markupPercent}, ${quote.markupCents}, ${quote.totalCents},
        ${quote.simpleRateCode ?? null}
      ) returning *
    `;
    if (data.channelOrderId) {
      await sql`
        update channel_orders set
          shipment_id = ${rows[0]!.id},
          status = 'open',
          pushed_at = null
        where id = ${data.channelOrderId} and user_id = ${context.userId}
      `;
    }
    return mapShipment(rows[0]!);
  });

export const importQuotedShipments = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((rows: ShipmentDraftInput[]) => rows.slice(0, 200))
  .handler(async ({ context, data: rows }): Promise<{ created: number; ids: number[] }> => {
    const markup = await markupFor(context.userId);
    const sql = await getSql();
    const ids: number[] = [];
    for (const data of rows) {
      const { from: f, to: t, pkg, quotes } = await quotesFor(data, markup);
      const service = data.serviceCode ?? "ground";
      const quote = pickQuote(quotes, service);
      const inserted = await sql`
        insert into shipments (
          user_id, status,
          from_name, from_company, from_street1, from_street2, from_city, from_state,
          from_postal, from_country, from_phone, from_residential,
          to_name, to_company, to_street1, to_street2, to_city, to_state,
          to_postal, to_country, to_phone, to_residential,
          weight_oz, length_in, width_in, height_in, package_type,
          service_code, service_name, zone, billable_lb,
          ups_rate_cents, fuel_cents, surcharge_cents, markup_percent, markup_cents, customer_rate_cents
        ) values (
          ${context.userId}, 'quoted',
          ${f.name}, ${f.company ?? null}, ${f.street1}, ${f.street2 ?? null}, ${f.city}, ${f.state.toUpperCase()},
          ${f.postalCode}, ${f.country ?? "US"}, ${f.phone ?? null}, ${f.isResidential ?? false},
          ${t.name}, ${t.company ?? null}, ${t.street1}, ${t.street2 ?? null}, ${t.city}, ${t.state.toUpperCase()},
          ${t.postalCode}, ${t.country ?? "US"}, ${t.phone ?? null}, ${t.isResidential ?? true},
          ${lbToOz(pkg.weightLb)}, ${pkg.lengthIn}, ${pkg.widthIn}, ${pkg.heightIn}, ${pkg.packageType},
          ${quote.serviceCode}, ${quote.serviceName}, ${quote.zone}, ${quote.billableLb},
          ${quote.wholesaleCents}, ${quote.fuelCents}, ${quote.surchargeCents},
          ${quote.markupPercent}, ${quote.markupCents}, ${quote.totalCents}
        ) returning id
      `;
      ids.push(Number(inserted[0]!.id));
    }
    return { created: ids.length, ids };
  });

export const updateShipmentService = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { id: number; serviceCode: string }) => data)
  .handler(async ({ context, data }): Promise<ShipmentRow> => {
    const sql = await getSql();
    const rows = await sql`
      select * from shipments
      where id = ${data.id} and user_id = ${context.userId}
        and status in ('draft', 'quoted')
    `;
    if (!rows[0]) throw new Error("Shipment not found");
    const s = mapShipment(rows[0]);
    const markup = await markupFor(context.userId);
    const pkg: PackageInput = {
      weightLb: ozToLb(s.weightOz),
      lengthIn: s.lengthIn,
      widthIn: s.widthIn,
      heightIn: s.heightIn,
      packageType: s.packageType,
    };
    const quote = pickQuote(
      (
        await quotesForShipment({
          from: shipmentFrom(s),
          to: shipmentTo(s),
          pkg,
          markupPercent: markup,
          rateMode: s.simpleRateCode ? "simple" : "shop",
        })
      ).quotes,
      data.serviceCode,
    );
    const updated = await sql`
      update shipments set
        status = 'quoted',
        service_code = ${quote.serviceCode},
        service_name = ${quote.serviceName},
        zone = ${quote.zone},
        billable_lb = ${quote.billableLb},
        ups_rate_cents = ${quote.wholesaleCents},
        fuel_cents = ${quote.fuelCents},
        surcharge_cents = ${quote.surchargeCents},
        markup_percent = ${quote.markupPercent},
        markup_cents = ${quote.markupCents},
        customer_rate_cents = ${quote.totalCents},
        simple_rate_code = ${quote.simpleRateCode ?? s.simpleRateCode},
        updated_at = now()
      where id = ${data.id} and user_id = ${context.userId}
      returning *
    `;
    return mapShipment(updated[0]!);
  });

export const removeShipment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: number) => id)
  .handler(async ({ context, data: id }) => {
    const sql = await getSql();
    await sql`
      delete from shipments
      where id = ${id} and user_id = ${context.userId}
        and status in ('draft', 'quoted')
        and tracking_number is null
    `;
    return { ok: true };
  });

export const listCart = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ShipmentRow[]> => {
    const sql = await getSql();
    const rows = await sql`
      select * from shipments
      where user_id = ${context.userId} and status = 'quoted'
      order by created_at desc
    `;
    return rows.map(mapShipment);
  });

export type ListedShipment = ShipmentRow & {
  accountName: string | null;
  billingLevel: ReturnType<typeof parseBillingLevel> | null;
};

async function viewerIsOperator(sql: Awaited<ReturnType<typeof getSql>>, userId: string) {
  const me = await sql`select role from profiles where user_id = ${userId} limit 1`;
  return me[0]?.role === "operator";
}

export const listShipments = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((data?: { status?: string | string[] }) => data ?? {})
  .handler(async ({ context, data }): Promise<ListedShipment[]> => {
    const sql = await getSql();
    const statuses = Array.isArray(data.status) ? data.status : data.status ? [data.status] : [];
    const labelView = statuses.length > 0 && statuses.every((status) => status === "labeled" || status === "paid");
    if (labelView && (await viewerIsOperator(sql, context.userId))) {
      const rows = await sql.query(
        `select s.*,
                coalesce(nullif(p.company_name, ''), nullif(p.display_name, ''), p.email) as account_name,
                o.billing_level
         from shipments s
         join orders o on o.id = s.order_id and o.user_id = s.user_id
         left join profiles p on p.user_id = s.user_id
         where s.status = any($1::text[])
           and o.status in ('paid', 'on_account')
         order by coalesce(s.labeled_at, s.created_at) desc
         limit 200`,
        [statuses],
      );
      return rows.map((row) => ({
        ...mapShipment(row),
        accountName: row.account_name == null || row.account_name === "" ? null : String(row.account_name),
        billingLevel: parseBillingLevel(row.billing_level),
      }));
    }
    if (statuses.length > 0) {
      const rows = await sql.query(
        `select * from shipments
         where user_id = $1 and status = any($2::text[])
         order by created_at desc
         limit 200`,
        [context.userId, statuses],
      );
      return rows.map((row) => ({ ...mapShipment(row), accountName: null, billingLevel: null }));
    }
    const rows = await sql`
      select * from shipments
      where user_id = ${context.userId}
      order by created_at desc
      limit 200
    `;
    return rows.map((row) => ({ ...mapShipment(row), accountName: null, billingLevel: null }));
  });

export const getShipment = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((id: number) => id)
  .handler(async ({ context, data: id }): Promise<ShipmentRow> => {
    const sql = await getSql();
    const operator = await viewerIsOperator(sql, context.userId);
    const rows = operator
      ? await sql`select * from shipments where id = ${id}`
      : await sql`select * from shipments where id = ${id} and user_id = ${context.userId}`;
    if (!rows[0]) throw new Error("Shipment not found");
    const s = mapShipment(rows[0]);
    if (s.status !== "labeled" || !s.trackingNumber) {
      return { ...s, trackingNumber: null, labelPayload: null };
    }
    if (s.orderId) {
      const paid = operator
        ? await sql`
            select status from orders
            where id = ${s.orderId} and user_id = ${s.userId} and status in ('paid', 'on_account')
          `
        : await sql`
            select status from orders
            where id = ${s.orderId} and user_id = ${context.userId}
          `;
      if (!orderReleasesLabels(String(paid[0]?.status ?? ""))) {
        return { ...s, trackingNumber: null, labelPayload: null };
      }
    }
    return s;
  });

/** Pull the official EasyPost PDF onto a label that was saved as a picture, so the barcode can be printed unchanged. */
export const ensureLabelPdf = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: number) => {
    const n = Number(id);
    if (!Number.isInteger(n) || n <= 0) throw new Error("Shipment not found");
    return n;
  })
  .handler(async ({ context, data: id }): Promise<string | null> => {
    const sql = await getSql();
    const operator = await viewerIsOperator(sql, context.userId);
    const rows = operator
      ? await sql`select id, ups_shipment_id, label_payload from shipments where id = ${id} and status = 'labeled'`
      : await sql`select id, ups_shipment_id, label_payload from shipments where id = ${id} and user_id = ${context.userId} and status = 'labeled'`;
    if (!rows[0]) return null;
    const raw = rows[0].label_payload;
    let payload: LabelPayload | null = null;
    if (typeof raw === "string" && raw) {
      try {
        payload = JSON.parse(raw) as LabelPayload;
      } catch {
        payload = null;
      }
    } else if (raw && typeof raw === "object") {
      payload = raw as LabelPayload;
    }
    if (!payload) return null;
    if (payload.labelPdfBase64) return payload.labelPdfBase64;
    const carrierId = String(rows[0].ups_shipment_id ?? "");
    if (!carrierId.startsWith("shp_")) return null;
    const creds = await loadEasyPostCredentials();
    if (!creds) return null;
    const pdf = await fetchEasyPostLabelPdf(creds.apiKey, carrierId);
    if (!pdf) return null;
    payload.labelPdfBase64 = pdf;
    await sql`update shipments set label_payload = ${JSON.stringify(payload)}, updated_at = now() where id = ${id}`;
    return pdf;
  });

export const deskSummary = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    const cart = await sql`
      select count(*)::int as n, coalesce(sum(customer_rate_cents), 0)::int as total
      from shipments where user_id = ${context.userId} and status = 'quoted'
    `;
    const labeled = await sql`
      select count(*)::int as n, coalesce(sum(customer_rate_cents), 0)::int as total
      from shipments where user_id = ${context.userId} and status = 'labeled'
    `;
    const recent = await sql`
      select * from shipments
      where user_id = ${context.userId} and status = 'labeled'
      order by labeled_at desc nulls last, created_at desc
      limit 6
    `;
    const addresses = await sql`
      select count(*)::int as n from addresses where user_id = ${context.userId}
    `;
    return {
      cartCount: Number(cart[0]?.n ?? 0),
      cartTotalCents: Number(cart[0]?.total ?? 0),
      labelCount: Number(labeled[0]?.n ?? 0),
      spendCents: Number(labeled[0]?.total ?? 0),
      addressCount: Number(addresses[0]?.n ?? 0),
      recent: recent.map(mapShipment),
    };
  });

export type ShippingDetail = ShipmentRow & {
  externalId: string | null;
  storeName: string | null;
  storeChannel: string | null;
};

export const shippingBoard = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ShippingDetail[]> => {
    const sql = await getSql();
    const rows = await sql`
      select
        s.id, s.user_id, s.order_id, s.status,
        s.from_name, s.from_company, s.from_street1, s.from_street2, s.from_city, s.from_state,
        s.from_postal, s.from_country, s.from_phone, s.from_residential,
        s.to_name, s.to_company, s.to_street1, s.to_street2, s.to_city, s.to_state,
        s.to_postal, s.to_country, s.to_phone, s.to_residential,
        s.weight_oz, s.length_in, s.width_in, s.height_in, s.package_type,
        s.service_code, s.service_name, s.zone, s.billable_lb,
        s.ups_rate_cents, s.fuel_cents, s.surcharge_cents, s.markup_percent, s.markup_cents,
        s.customer_rate_cents, s.tracking_number, s.labeled_at, s.ups_shipment_id,
        s.label_error, s.simple_rate_code, s.created_at, s.updated_at,
        ch.external_id, ch.store_name, ch.store_channel
      from shipments s
      left join lateral (
        select co.external_id, st.name as store_name, st.channel as store_channel
        from channel_orders co
        join stores st on st.id = co.store_id
        where co.shipment_id = s.id and co.user_id = s.user_id
        order by co.id desc
        limit 1
      ) ch on true
      where s.user_id = ${context.userId}
      order by s.created_at desc
      limit 200
    `;
    const me = await sql`select role from profiles where user_id = ${context.userId}`;
    const operator = me[0]?.role === "operator";
    return rows.map((row) => {
      const detail: ShippingDetail = {
        ...mapShipment(row),
        labelPayload: null,
        externalId: row.external_id == null || row.external_id === "" ? null : String(row.external_id),
        storeName: row.store_name == null || row.store_name === "" ? null : String(row.store_name),
        storeChannel: row.store_channel == null || row.store_channel === "" ? null : String(row.store_channel),
      };
      if (operator) return detail;
      return {
        ...detail,
        upsRateCents: null,
        fuelCents: null,
        surchargeCents: null,
        markupPercent: null,
        markupCents: null,
      };
    });
  });

export type { PackageType };
