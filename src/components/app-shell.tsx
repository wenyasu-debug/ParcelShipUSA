import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  BookUser,
  CalendarClock,
  KeyRound,
  LayoutDashboard,
  LayoutTemplate,
  Menu,
  Package,
  Receipt,
  Settings2,
  ShoppingCart,
  Store,
  Truck,
  Upload,
  UserRound,
  Users,
} from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { UserButton } from "@/lib/auth/gates";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { deskSummary } from "@/lib/server/shipments";
import { ensureProfile, getMyProfile } from "@/lib/server/profile";
import { LanguageToggle, useI18n } from "@/lib/i18n";
import { pathPermission, roleAllows } from "@/lib/auth/rbac";
import { isOperatorEmail } from "@/lib/brand";
import { isAccountBilling } from "@/lib/shipping/types";
import { cn } from "@/lib/cn";
import type { MessageKey } from "@/lib/i18n";
import { Logo } from "./logo";
import { Button } from "./ui/button";
import { Sheet, SheetClose, SheetContent, SheetTrigger } from "./ui/sheet";

const NAV: { to: string; label: MessageKey; icon: typeof LayoutDashboard }[] = [
  { to: "/desk", label: "nav.desk", icon: LayoutDashboard },
  { to: "/ship", label: "nav.ship", icon: Package },
  { to: "/ship/bulk", label: "nav.bulk", icon: Upload },
  { to: "/stores", label: "nav.stores", icon: Store },
  { to: "/cart", label: "nav.cart", icon: ShoppingCart },
  { to: "/labels", label: "nav.labels", icon: Truck },
  { to: "/addresses", label: "nav.addresses", icon: BookUser },
  { to: "/orders", label: "nav.orders", icon: Receipt },
  { to: "/account", label: "nav.account", icon: Settings2 },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const user = useCurrentUser();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    void ensureProfile({
      data: { email: user?.primaryEmail, displayName: user?.displayName },
    });
  }, [user?.id, user?.primaryEmail, user?.displayName]);

  const profileQ = useQuery({
    queryKey: ["profile", user?.id],
    queryFn: () => getMyProfile(),
    enabled: Boolean(user?.id),
  });
  const summaryQ = useQuery({
    queryKey: ["desk-summary"],
    queryFn: () => deskSummary(),
  });

  const cartCount = summaryQ.data?.cartCount ?? 0;
  const isOperator = profileQ.data?.role === "operator" || isOperatorEmail(user?.primaryEmail);

  const accountBilling = isAccountBilling(profileQ.data?.billingLevel);

  const items = [
    ...NAV.slice(0, 7),
    ...(accountBilling ? [{ to: "/billing", label: "nav.billing" as MessageKey, icon: CalendarClock }] : []),
    ...NAV.slice(7),
    ...(isOperator
      ? [
          { to: "/reps", label: "nav.reps" as MessageKey, icon: UserRound },
          { to: "/admin", label: "nav.customers" as MessageKey, icon: Users },
          { to: "/labels/templates", label: "nav.templates" as MessageKey, icon: LayoutTemplate },
          { to: "/ups-setup", label: "EasyPost" as const, icon: KeyRound },
        ]
      : []),
  ].filter((item) => {
    const permission = pathPermission(item.to);
    const role = isOperator ? "operator" : profileQ.data?.role;
    return !permission || roleAllows(role, permission);
  });

  const nav = (mobile = false) => (
    <nav className="flex flex-col gap-1">
      {items.map((item) => {
        const active =
          item.to === "/desk"
            ? pathname === "/desk"
            : item.to === "/labels"
              ? pathname === "/labels" || pathname.startsWith("/labels/") && !pathname.startsWith("/labels/templates")
              : pathname === item.to || pathname.startsWith(`${item.to}/`);
        const Icon = item.icon;
        const node = (
          <Link
            to={item.to}
            className={cn(
              "flex h-11 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors",
              active
                ? "bg-ink text-paper"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
            <span className="flex-1">{item.label === "EasyPost" ? "EasyPost" : t(item.label)}</span>
            {item.to === "/cart" && cartCount > 0 ? (
              <span className="tabular-nums text-xs">{cartCount}</span>
            ) : null}
          </Link>
        );
        return mobile ? (
          <SheetClose key={item.to} asChild>
            {node}
          </SheetClose>
        ) : (
          <div key={item.to}>{node}</div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col overflow-hidden border-r border-border bg-card/70 p-4 md:flex">
        <Link to="/desk" className="px-1 py-2">
          <Logo compact />
        </Link>
        <div className="mt-6 min-h-0 flex-1 overflow-y-auto">{nav()}</div>
        <div className="border-t border-border pt-4">
          <LanguageToggle className="mb-3 block px-3 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" />
          <UserButton />
        </div>
      </aside>

      <div className="md:pl-60">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-background/90 px-4 backdrop-blur-sm md:hidden">
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={t("nav.menu")}>
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="p-4">
              <Link to="/desk" className="mb-6 block pt-2">
                <Logo compact />
              </Link>
              <LanguageToggle className="mb-4 block px-3 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" />
              {nav(true)}
            </SheetContent>
          </Sheet>
          <Logo compact />
          <UserButton />
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  );
}
