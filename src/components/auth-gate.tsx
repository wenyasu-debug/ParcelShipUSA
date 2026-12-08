import { Navigate } from "@tanstack/react-router";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { signedOutToHome } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import type { ReactNode } from "react";
import { Skeleton } from "./ui/skeleton";

export function AuthGate({ children }: { children: ReactNode }) {
  const { user, isPending } = useCurrentUserState();
  if (isPending && !signedOutToHome()) {
    return (
      <div className="flex min-h-screen bg-background">
        <div className="hidden w-60 border-r border-border p-5 md:block">
          <Skeleton className="h-8 w-32" />
          <div className="mt-8 space-y-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        </div>
        <div className="flex-1 p-6">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="mt-6 h-40 w-full" />
        </div>
      </div>
    );
  }
  if (!user || signedOutToHome()) return signedOutToHome() ? <Navigate to="/" /> : <RedirectToSignIn />;
  return <>{children}</>;
}
