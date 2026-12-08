import { roleAllows, type Permission } from "@/lib/auth/rbac";
import { getSql } from "@/lib/db";
import type { UserRole } from "@/lib/shipping/types";

export async function requirePermission(userId: string, permission: Permission): Promise<UserRole> {
  const sql = await getSql();
  const me = await sql`select role from profiles where user_id = ${userId} limit 1`;
  const role = me[0]?.role === "operator" ? "operator" : me[0] ? "customer" : null;
  if (!roleAllows(role, permission)) throw new Error("Forbidden");
  return role ?? "customer";
}
