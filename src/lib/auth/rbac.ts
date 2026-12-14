import type { UserRole } from "@/lib/shipping/types";

/** What each role is allowed to do. Operator includes every customer permission. */
export const ROLE_PERMISSIONS = {
  customer: ["ship", "labels", "addresses", "orders", "account"],
  operator: [
    "ship",
    "labels",
    "addresses",
    "orders",
    "account",
    "pricing",
    "carriers",
    "templates",
    "customers",
  ],
} as const;

export type Permission = (typeof ROLE_PERMISSIONS.operator)[number];

export function roleAllows(role: UserRole | string | null | undefined, permission: Permission): boolean {
  if (role !== "customer" && role !== "operator") return false;
  return (ROLE_PERMISSIONS[role] as readonly string[]).includes(permission);
}

/** Route that requires a permission, if it is not open to every signed-in user. */
export function pathPermission(path: string): Permission | null {
  if (path === "/admin" || path.startsWith("/admin/")) return "pricing";
  if (path === "/reps" || path.startsWith("/reps/")) return "customers";
  if (path === "/ups-setup" || path.startsWith("/ups-setup/")) return "carriers";
  if (path === "/labels/templates" || path.startsWith("/labels/templates/")) return "templates";
  return null;
}
