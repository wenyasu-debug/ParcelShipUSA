import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SignedIn, SignedOut } from "@/lib/auth/gates";
import { formatDateTime } from "@/lib/format";
import { formatTracking, normalizeTracking } from "@/lib/shipping/label";
import { publicTrack } from "@/lib/server/tracking";
import { LanguageToggle, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/track")({
  validateSearch: (search: Record<string, unknown>) => {
    const n = typeof search.n === "string" ? search.n : "";
    return n ? { n } : ({} as { n?: string });
  },
  component: TrackPage,
});

function TrackPage() {
  const { t } = useI18n();
  const { n = "" } = Route.useSearch();
  const navigate = useNavigate();
  const [value, setValue] = useState(n);
  const tn = normalizeTracking(n);
  const q = useQuery({
    queryKey: ["track", tn],
    queryFn: () => publicTrack({ data: tn }),
    enabled: tn.length >= 10,
  });
  const result = q.data;

  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-4 py-5">
        <Link to="/">
          <Logo />
        </Link>
        <LanguageToggle className="px-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" />
        <SignedOut>
          <Button asChild variant="outline" size="sm">
            <Link to="/login">{t("auth.signIn")}</Link>
          </Button>
        </SignedOut>
        <SignedIn>
          <Button asChild variant="outline" size="sm">
            <Link to="/desk">{t("nav.desk")}</Link>
          </Button>
        </SignedIn>
      </header>
      <main className="mx-auto grid max-w-3xl gap-8 px-4 py-8">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">{t("track.kicker")}</p>
          <h1 className="mt-1 font-display text-3xl font-medium">{t("track.follow")}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{t("track.lead")}</p>
        </div>
        <form
          className="flex flex-col gap-3 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            void navigate({ to: "/track", search: { n: value } });
          }}
        >
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value.toUpperCase())}
            placeholder="1Z WABL01 …"
            aria-label="Tracking number"
            className="font-mono"
          />
          <Button type="submit">{t("track.button")}</Button>
        </form>

        {tn.length >= 10 && q.isPending ? (
          <p className="text-sm text-muted-foreground">{t("track.looking")} {formatTracking(tn)}…</p>
        ) : null}

        {q.data && !q.data.found ? (
          <Card>
            <CardContent className="py-8 text-sm text-muted-foreground">
              {t("track.none")}
            </CardContent>
          </Card>
        ) : null}

        {result?.found ? (
          <div className="grid gap-4">
            <Card>
              <CardContent className="py-5">
                <div className="font-mono text-sm tracking-wide">
                  {formatTracking(result.trackingNumber)}
                </div>
                <div className="mt-1 font-display text-2xl">{result.serviceName}</div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {result.fromCity}, {result.fromState} → {result.toCity}, {result.toState}{" "}
                  {result.toPostal}
                </p>
              </CardContent>
            </Card>
            <ol className="grid gap-0">
              {result.events.map((ev, i) => (
                <li key={`${ev.at}-${ev.title}`} className="grid grid-cols-[12px_1fr] gap-4">
                  <div className="flex flex-col items-center">
                    <span className={`mt-1 size-2.5 rounded-full ${i === 0 ? "bg-ink" : "bg-rule"}`} />
                    {i < result.events.length - 1 ? <span className="w-px flex-1 bg-border" /> : null}
                  </div>
                  <div className="pb-5">
                    <div className="text-sm font-medium">{ev.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {ev.location} · {formatDateTime(ev.at)}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </main>
    </div>
  );
}
