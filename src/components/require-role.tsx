import { Navigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { roleAllows, type Permission } from "@/lib/auth/rbac";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { getMyProfile } from "@/lib/server/profile";
import { Skeleton } from "./ui/skeleton";

/** Signed-in gate for a permission. Sends anyone without it to `fallback`. */
export function RequireRole({
  permission,
  fallback = "/desk",
  children,
}: {
  permission: Permission;
  fallback?: string;
  children: ReactNode;
}) {
  const user = useCurrentUser();
  const profile = useQuery({
    queryKey: ["profile", user?.id],
    queryFn: () => getMyProfile(),
    enabled: Boolean(user?.id),
  });
  if (profile.isPending) return <Skeleton className="h-40" />;
  if (!roleAllows(profile.data?.role, permission)) return <Navigate to={fallback} />;
  return <>{children}</>;
}
