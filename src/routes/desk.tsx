import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BookUser, Package, Store, Upload } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { AuthGate } from "@/components/auth-gate";
import { ShippingBoard } from "@/components/shipping-board";
import { SampleRate } from "@/components/sample-rate";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCents } from "@/lib/format";
import { getMyProfile } from "@/lib/server/profile";
import { deskSummary } from "@/lib/server/shipments";
import { getRateSource } from "@/lib/server/ups";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/desk")({ component: DeskPage });

function DeskPage() {
  return (
    <AuthGate>
      <AppShell>
        <Desk />
      </AppShell>
    </AuthGate>
  );
}

function Desk() {
  const summary = useQuery({ queryKey: ["desk-summary"], queryFn: () => deskSummary() });
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => getMyProfile() });
  const rateSource = useQuery({ queryKey: ["rate-source"], queryFn: () => getRateSource() });
  const { t } = useI18n();
  const data = summary.data;

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">{t("desk.kicker")}</p>
          <h1 className="mt-1 font-display text-3xl font-medium">
            {profile.data?.companyName || profile.data?.displayName || t("desk.fallback")}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("desk.afterPay")}
            {rateSource.data?.source === "ups"
              ? rateSource.data.environment === "production"
                ? t("desk.live")
                : t("desk.test")
              : "."}
            {profile.data?.role === "operator" ? t("desk.markup") : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {profile.data?.role === "operator" && rateSource.data?.source !== "ups" ? (
            <Button asChild variant="outline">
              <Link to="/ups-setup">{t("desk.connect")}</Link>
            </Button>
          ) : null}
          <Button asChild>
            <Link to="/ship">
              {t("desk.new")}
              <ArrowRight className="size-4" />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/ship/bulk">{t("desk.bulk")}</Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          label={t("desk.cart")}
          value={data ? String(data.cartCount) : null}
          hint={data ? formatCents(data.cartTotalCents) : ""}
        />
        <Stat
          label={t("desk.bought")}
          value={data ? String(data.labelCount) : null}
          hint={data ? formatCents(data.spendCents) : ""}
        />
        <Stat
          label={t("desk.saved")}
          value={data ? String(data.addressCount) : null}
          hint={t("desk.book")}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Quick to="/ship" icon={Package} title={t("desk.one")} body={t("desk.oneb")} />
        <Quick to="/ship/bulk" icon={Upload} title={t("desk.many")} body={t("desk.manyb")} />
        <Quick to="/stores" icon={Store} title={t("desk.stores")} body={t("desk.storesb")} />
        <Quick to="/addresses" icon={BookUser} title={t("desk.addr")} body={t("desk.addrb")} />
      </div>

      <SampleRate embedded />

      <ShippingBoard />
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | null;
  hint: string;
}) {
  return (
    <Card>
      <CardContent className="py-5">
        <div className="text-xs tracking-[0.16em] uppercase text-muted-foreground">{label}</div>
        <div className="mt-2 font-display text-3xl font-medium tabular-nums">
          {value ?? <Skeleton className="h-9 w-16" />}
        </div>
        <div className="mt-1 text-xs text-faint">{hint}</div>
      </CardContent>
    </Card>
  );
}

function Quick({
  to,
  icon: Icon,
  title,
  body,
}: {
  to: string;
  icon: typeof Package;
  title: string;
  body: string;
}) {
  return (
    <Link
      to={to}
      className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-border)] transition-colors hover:border-ink/30"
    >
      <Icon className="size-5 text-primary" />
      <div className="mt-3 font-medium">{title}</div>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
    </Link>
  );
}
