import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { COMPANY_NAME, isOperatorEmail } from "@/lib/brand";
import { getSql } from "@/lib/db";
import { requirePermission } from "@/lib/server/rbac";
import { ensureRepresentatives } from "@/lib/server/reps";
import { mapProfile } from "./map";
import { isAccountBilling, parseBillingLevel, type BillingLevel, type Profile } from "@/lib/shipping/types";

async function accountEmail(sql: Awaited<ReturnType<typeof getSql>>, userId: string, fallback?: string | null) {
  try {
    const rows = await sql`select email from "user" where id = ${userId} limit 1`;
    const stored = rows[0]?.email;
    if (typeof stored === "string" && stored.trim()) return stored;
  } catch {
    /* auth user table is not ready yet */
  }
  return fallback ?? null;
}

async function loadProfile(userId: string, email?: string | null, displayName?: string | null) {
  const sql = await getSql();
  const resolvedEmail = await accountEmail(sql, userId, email);
  const operator = isOperatorEmail(resolvedEmail);
  const role = operator ? "operator" : "customer";
  const existing = await sql`select * from profiles where user_id = ${userId} limit 1`;
  if (existing[0]) {
    try {
      await ensureRepresentatives(sql);
    } catch (err) {
      console.error("[reps] could not assign the default representative", err);
    }
    const current = await sql`select * from profiles where user_id = ${userId} limit 1`;
    const row = current[0] ?? existing[0];
    if (row.role !== role || (resolvedEmail && row.email !== resolvedEmail)) {
      const upgraded = await sql`
        update profiles
        set role = ${role}, email = ${resolvedEmail ?? existing[0].email}, updated_at = now()
        where user_id = ${userId}
        returning *
      `;
      return mapProfile(upgraded[0]!);
    }
    return mapProfile(row);
  }

  const settings = await sql`select default_markup_percent from platform_settings where id = 1`;
  const markup = Number(settings[0]?.default_markup_percent ?? 15);

  const inserted = await sql`
    insert into profiles (user_id, email, display_name, company_name, role, markup_percent)
    values (${userId}, ${resolvedEmail}, ${displayName ?? null}, ${COMPANY_NAME}, ${role}, ${markup})
    returning *
  `;
  try {
    await ensureRepresentatives(sql);
  } catch (err) {
    console.error("[reps] could not assign the default representative", err);
  }
  const assigned = await sql`select * from profiles where user_id = ${userId} limit 1`;
  return mapProfile(assigned[0] ?? inserted[0]!);
}

export const ensureProfile = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { email?: string | null; displayName?: string | null }) => data)
  .handler(async ({ context, data }): Promise<Profile> => {
    return loadProfile(context.userId, data.email, data.displayName);
  });

export const getMyProfile = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Profile> => {
    const profile = await loadProfile(context.userId);
    if (profile.role === "operator") return profile;
    return { ...profile, markupPercent: 0 };
  });

export const updateMyProfile = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { displayName?: string; companyName?: string; email?: string }) => data)
  .handler(async ({ context, data }): Promise<Profile> => {
    if (isOperatorEmail(data.email)) {
      await requirePermission(context.userId, "customers");
    }
    await loadProfile(context.userId, data.email, data.displayName);
    const sql = await getSql();
    const rows = await sql`
      update profiles
      set display_name = coalesce(${data.displayName ?? null}, display_name),
          company_name = coalesce(${data.companyName ?? null}, company_name),
          email = coalesce(${data.email ?? null}, email),
          updated_at = now()
      where user_id = ${context.userId}
      returning *
    `;
    return mapProfile(rows[0]!);
  });

export const listCustomers = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await getSql();
    await requirePermission(context.userId, "customers");
    const rows = await sql`select * from profiles order by created_at asc`;
    const settings = await sql`select default_markup_percent from platform_settings where id = 1`;
    const open = await sql`
      select user_id, coalesce(sum(total_cents), 0)::int as open_cents
      from orders
      where status = 'on_account'
      group by user_id
    `;
    const openByUser = new Map(open.map((row) => [String(row.user_id), Number(row.open_cents)]));
    return {
      customers: rows.map((row) => ({
        ...mapProfile(row),
        openCents: openByUser.get(String(row.user_id)) ?? 0,
      })),
      defaultMarkupPercent: Number(settings[0]?.default_markup_percent ?? 15),
    };
  });

export const setCustomerMarkup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { userId: string; markupPercent: number }) => data)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await requirePermission(context.userId, "customers");
    if (!Number.isFinite(data.markupPercent)) throw new Error("Enter a markup percent.");
    const markup = Math.round(Math.min(200, Math.max(0, data.markupPercent)) * 100) / 100;
    const rows = await sql`
      update profiles
      set markup_percent = ${markup}, updated_at = now()
      where user_id = ${data.userId}
      returning *
    `;
    if (!rows[0]) throw new Error("Customer not found");
    return mapProfile(rows[0]);
  });

export const setDefaultMarkup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { markupPercent: number }) => data)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await requirePermission(context.userId, "pricing");
    if (!Number.isFinite(data.markupPercent)) throw new Error("Enter a markup percent.");
    const markup = Math.round(Math.min(200, Math.max(0, data.markupPercent)) * 100) / 100;
    await sql`
      insert into platform_settings (id, default_markup_percent)
      values (1, ${markup})
      on conflict (id) do update set default_markup_percent = ${markup}
    `;
    return { defaultMarkupPercent: markup };
  });

export const setCustomerBilling = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((data: { userId: string; billingLevel: BillingLevel }) => data)
  .handler(async ({ context, data }) => {
    const sql = await getSql();
    await requirePermission(context.userId, "customers");
    const level = parseBillingLevel(data.billingLevel);
    if (!isAccountBilling(level) && level !== "prepaid") {
      throw new Error("Unknown billing level");
    }
    const rows = await sql`
      update profiles
      set billing_level = ${level}, updated_at = now()
      where user_id = ${data.userId}
      returning *
    `;
    if (!rows[0]) throw new Error("Customer not found");
    return mapProfile(rows[0]);
  });
