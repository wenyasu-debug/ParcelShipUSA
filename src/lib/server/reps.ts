import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { CONTACT_PHONE, OPERATOR_EMAIL } from "@/lib/brand";
import { getSql } from "@/lib/db";
import { requirePermission } from "@/lib/server/rbac";

type Sql = Awaited<ReturnType<typeof getSql>>;

export type Representative = {
  id: number;
  repNo: string;
  name: string;
  email: string | null;
  phone: string | null;
  startDate: string;
  userId: string | null;
};

export type RepCustomer = {
  userId: string;
  name: string;
  email: string | null;
  role: "operator" | "customer";
  repId: number | null;
  repNo: string | null;
  commissionPercent: number;
};

export type RepTransaction = {
  shipmentId: number;
  labeledAt: string | null;
  trackingNumber: string | null;
  serviceName: string | null;
  destination: string;
  customerName: string;
  customerEmail: string | null;
  amountCents: number;
  commissionPercent: number;
  commissionCents: number;
};

function num(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function str(v: unknown): string {
  return v == null ? "" : String(v);
}

function strNull(v: unknown): string | null {
  if (v == null || v === "") return null;
  return String(v);
}

function dateOnly(v: unknown): string {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const raw = str(v);
  const iso = raw.match(/\d{4}-\d{2}-\d{2}/);
  if (iso) return iso[0];
  const parsed = new Date(raw);
  if (raw && !Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function mapRep(row: Record<string, unknown>): Representative {
  return {
    id: num(row.id),
    repNo: str(row.rep_no),
    name: str(row.name),
    email: strNull(row.email),
    phone: strNull(row.phone),
    startDate: dateOnly(row.start_date),
    userId: strNull(row.user_id),
  };
}

function padRepNo(n: number): string {
  return String(Math.max(1, n)).padStart(3, "0");
}

function cleanEmail(value: string | null | undefined): string | null {
  const email = (value ?? "").trim().toLowerCase();
  return email || null;
}

async function nextRepNo(sql: Sql): Promise<string> {
  const rows = await sql`select rep_no from representatives`;
  let max = 0;
  for (const row of rows) {
    const n = Number.parseInt(str(row.rep_no), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return padRepNo(max + 1);
}

/** Make sure rep 001 is the operator, and every customer has that rep at 3%. */
export async function ensureRepresentatives(sql: Sql): Promise<Representative> {
  const operators = await sql`
    select user_id, email, display_name, company_name, created_at
    from profiles
    where role = 'operator' or lower(email) = ${OPERATOR_EMAIL}
    order by case when role = 'operator' then 0 else 1 end, created_at asc
    limit 1
  `;
  const operator = operators[0];
  const email = cleanEmail(strNull(operator?.email) ?? OPERATOR_EMAIL) ?? OPERATOR_EMAIL;
  const found = await sql`
    select * from representatives
    where lower(email) = ${email}
       or (${operator?.user_id ?? null}::text is not null and user_id = ${operator?.user_id ?? null})
    order by rep_no asc
    limit 1
  `;
  let rep = found[0];
  if (!rep) {
    const name =
      str(operator?.display_name).trim() ||
      str(operator?.company_name).trim() ||
      "Operator";
    const start = operator?.created_at ? dateOnly(operator.created_at) : new Date().toISOString().slice(0, 10);
    const inserted = await sql`
      insert into representatives (rep_no, name, email, phone, start_date, user_id)
      values (${await nextRepNo(sql)}, ${name}, ${email}, ${CONTACT_PHONE}, ${start}, ${operator?.user_id ?? null})
      on conflict (rep_no) do nothing
      returning *
    `;
    rep =
      inserted[0] ??
      (
        await sql`
          select * from representatives
          where lower(email) = ${email}
          order by rep_no asc
          limit 1
        `
      )[0];
  } else if (operator?.user_id && !rep.user_id) {
    const linked = await sql`
      update representatives set user_id = ${operator.user_id}
      where id = ${rep.id}
      returning *
    `;
    rep = linked[0] ?? rep;
  }
  if (!rep) throw new Error("Could not create the operator representative.");

  await sql`
    update profiles
    set rep_id = ${rep.id},
        commission_percent = case when commission_percent is null then 3 else commission_percent end
    where rep_id is null
  `;
  await sql`
    update shipments s
    set rep_id = p.rep_id,
        commission_percent = p.commission_percent
    from profiles p
    where s.user_id = p.user_id
      and s.rep_id is null
      and s.status in ('labeled', 'paid')
      and p.rep_id is not null
  `;
  return mapRep(rep);
}

export const listRepresentatives = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await requirePermission(context.userId, "customers");
    const operatorRep = await ensureRepresentatives(sql);
    const reps = (await sql`select * from representatives order by rep_no asc`).map((row) =>
      mapRep(row),
    );
    const customers = await sql`
      select p.user_id, p.email, p.display_name, p.company_name, p.role,
             p.rep_id, p.commission_percent, r.rep_no
      from profiles p
      left join representatives r on r.id = p.rep_id
      order by p.created_at asc
    `;
    return {
      operatorRepId: operatorRep.id,
      representatives: reps,
      customers: customers.map((row) => ({
        userId: str(row.user_id),
        name: str(row.company_name).trim() || str(row.display_name).trim() || str(row.email) || str(row.user_id),
        email: strNull(row.email),
        role: str(row.role) === "operator" ? "operator" : "customer",
        repId: row.rep_id == null ? null : num(row.rep_id),
        repNo: strNull(row.rep_no),
        commissionPercent: num(row.commission_percent, 3),
      })) satisfies RepCustomer[],
    };
  });

export const saveRepresentative = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    (data: {
      id?: number | null;
      name: string;
      email?: string | null;
      phone?: string | null;
      startDate: string;
    }) => data,
  )
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await requirePermission(context.userId, "customers");
    await ensureRepresentatives(sql);
    const name = data.name.trim();
    if (!name) throw new Error("Enter the representative name.");
    const email = cleanEmail(data.email);
    if (email && !email.includes("@")) throw new Error("Enter a valid email.");
    const phone = (data.phone ?? "").trim() || null;
    const startDate = (data.startDate ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw new Error("Enter a start date.");

    if (data.id) {
      const rows = await sql`
        update representatives
        set name = ${name}, email = ${email}, phone = ${phone}, start_date = ${startDate}
        where id = ${data.id}
        returning *
      `;
      if (!rows[0]) throw new Error("Representative not found.");
      return mapRep(rows[0]);
    }

    const rows = await sql`
      insert into representatives (rep_no, name, email, phone, start_date)
      values (${await nextRepNo(sql)}, ${name}, ${email}, ${phone}, ${startDate})
      returning *
    `;
    return mapRep(rows[0]!);
  });

export const assignCustomerRep = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { userId: string; repId: number; commissionPercent: number }) => data)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await requirePermission(context.userId, "customers");
    await ensureRepresentatives(sql);
    if (!Number.isFinite(data.commissionPercent)) throw new Error("Enter a commission percent.");
    const commission = Math.round(Math.min(100, Math.max(0, data.commissionPercent)) * 100) / 100;
    const rep = await sql`select id from representatives where id = ${data.repId} limit 1`;
    if (!rep[0]) throw new Error("Representative not found.");
    const rows = await sql`
      update profiles
      set rep_id = ${data.repId}, commission_percent = ${commission}, updated_at = now()
      where user_id = ${data.userId}
      returning user_id
    `;
    if (!rows[0]) throw new Error("Customer not found.");
    return { userId: data.userId, repId: data.repId, commissionPercent: commission };
  });

export const representativeReport = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { repId: number; fromDate?: string | null; toDate?: string | null }) => data)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await requirePermission(context.userId, "customers");
    await ensureRepresentatives(sql);
    const fromDate = (data.fromDate ?? "").trim() || null;
    const toDate = (data.toDate ?? "").trim() || null;
    if (fromDate && !/^\d{4}-\d{2}-\d{2}$/.test(fromDate)) throw new Error("Enter a start date.");
    if (toDate && !/^\d{4}-\d{2}-\d{2}$/.test(toDate)) throw new Error("Enter an end date.");
    const repRows = await sql`select * from representatives where id = ${data.repId} limit 1`;
    if (!repRows[0]) throw new Error("Representative not found.");
    const rows = await sql`
      select s.id, s.labeled_at, s.created_at, s.tracking_number, s.service_name,
             s.to_city, s.to_state, s.to_postal, s.customer_rate_cents,
             coalesce(s.commission_percent, p.commission_percent, 3) as commission_percent,
             p.email, p.display_name, p.company_name
      from shipments s
      join profiles p on p.user_id = s.user_id
      where s.status in ('labeled', 'paid')
        and coalesce(s.rep_id, p.rep_id) = ${data.repId}
        and (${fromDate}::date is null or coalesce(s.labeled_at, s.created_at)::date >= ${fromDate}::date)
        and (${toDate}::date is null or coalesce(s.labeled_at, s.created_at)::date <= ${toDate}::date)
      order by coalesce(s.labeled_at, s.created_at) desc, s.id desc
    `;
    const transactions: RepTransaction[] = rows.map((row) => {
      const amountCents = Math.max(0, Math.round(num(row.customer_rate_cents)));
      const commissionPercent = num(row.commission_percent, 3);
      const commissionCents = Math.round((amountCents * commissionPercent) / 100);
      const destination = [str(row.to_city), str(row.to_state), str(row.to_postal)].filter(Boolean).join(", ");
      return {
        shipmentId: num(row.id),
        labeledAt: row.labeled_at == null && row.created_at == null ? null : new Date(str(row.labeled_at || row.created_at)).toISOString(),
        trackingNumber: strNull(row.tracking_number),
        serviceName: strNull(row.service_name),
        destination,
        customerName: str(row.company_name).trim() || str(row.display_name).trim() || str(row.email) || "Customer",
        customerEmail: strNull(row.email),
        amountCents,
        commissionPercent,
        commissionCents,
      };
    });
    return {
      representative: mapRep(repRows[0]),
      transactions,
      shipmentCount: transactions.length,
      salesCents: transactions.reduce((sum, row) => sum + row.amountCents, 0),
      commissionCents: transactions.reduce((sum, row) => sum + row.commissionCents, 0),
    };
  });
