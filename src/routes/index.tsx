import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { ArrowRight, CreditCard, Lock, Printer, Truck } from "lucide-react";
import { Logo } from "@/components/logo";
import { SampleRate } from "@/components/sample-rate";
import { COMPANY_NAME, COMPANY_SHORT, CONTACT_EMAIL, CONTACT_PHONE, CONTACT_PHONE_TEL, SITE_DOMAIN, SITE_URL } from "@/lib/brand";
import { LanguageToggle, useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { SignedIn, SignedOut } from "@/lib/auth/gates";
import { signedOutToHome } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const { user, isPending } = useCurrentUserState();
  const { t } = useI18n();
  const atHomeAfterSignOut = signedOutToHome();
  if (!atHomeAfterSignOut && !isPending && user) return <Navigate to="/desk" />;
  return (
    <div className="min-h-screen overflow-x-hidden bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-5 md:px-8">
        <Logo />
        <div className="flex shrink-0 items-center gap-2">
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
            <Link to="/track">{t("auth.track")}</Link>
          </Button>
          <LanguageToggle className="px-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" />
          {atHomeAfterSignOut ? (
            <>
              <Button asChild variant="ghost" className="hidden sm:inline-flex">
                <Link to="/login">{t("auth.signIn")}</Link>
              </Button>
              <Button asChild>
                <Link to="/login">{t("auth.getStarted")}</Link>
              </Button>
            </>
          ) : (
            <>
          <SignedOut>
            <Button asChild variant="ghost" className="hidden sm:inline-flex">
              <Link to="/login">{t("auth.signIn")}</Link>
            </Button>
            <Button asChild>
              <Link to="/login">{t("auth.getStarted")}</Link>
            </Button>
          </SignedOut>
          <SignedIn>
            <Button asChild>
              <Link to="/desk">{t("auth.goDesk")}</Link>
            </Button>
          </SignedIn>
            </>
          )}
        </div>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-8 md:grid-cols-2 md:px-8 md:py-16">
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-[0.22em] uppercase text-muted-foreground">
            {SITE_DOMAIN}
          </p>
          <h1 className="mt-3 font-display text-[2.4rem] leading-[1.05] font-medium tracking-tight text-ink sm:text-5xl md:text-6xl">
            {t("home.quote")}
          </h1>
          <h2 className="mt-4 font-display text-2xl leading-snug font-medium text-ink md:text-3xl">
            {t("home.rate")}
          </h2>
          <p className="mt-3 font-display text-xl leading-snug text-muted-foreground md:text-3xl">
            {t("home.never")}
          </p>
          <p className="mt-5 max-w-md text-base text-muted-foreground">
            {t("home.body")}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link to="/login">
                {t("home.start")}
                <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <a href="#rates">{t("home.sample")}</a>
            </Button>
          </div>
        </div>
        <HeroLabel />
      </section>

      <section className="border-y border-border bg-card/60">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:grid-cols-4 md:px-8">
          {[
            { n: "01", title: t("home.step1"), body: t("home.step1b") },
            { n: "02", title: t("home.step2"), body: t("home.step2b") },
            { n: "03", title: t("home.step3"), body: t("home.step3b") },
            { n: "04", title: t("home.step4"), body: t("home.step4b") },
          ].map((step) => (
            <div key={step.n} className="min-w-0">
              <div className="font-mono text-xs tracking-[0.18em] text-faint">{step.n}</div>
              <h2 className="mt-2 font-medium">{step.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-8 px-4 py-12 md:grid-cols-4 md:px-8">
        {[
          {
            icon: Truck,
            title: t("home.ups"),
            body: t("home.upsb"),
          },
          {
            icon: Lock,
            title: t("home.one"),
            body: t("home.oneb"),
          },
          {
            icon: CreditCard,
            title: t("home.card"),
            body: t("home.cardb"),
          },
          {
            icon: Printer,
            title: t("home.print"),
            body: t("home.printb"),
          },
        ].map((item) => (
          <div key={item.title} className="grid min-w-0 gap-3">
            <item.icon className="size-5 text-primary" />
            <h2 className="font-medium">{item.title}</h2>
            <p className="text-sm text-muted-foreground">{item.body}</p>
          </div>
        ))}
      </section>

      <SampleRate />

      <section className="mx-auto max-w-6xl px-4 py-10 md:px-8">
        <h2 className="font-display text-2xl font-medium">{t("home.contact")}</h2>
        <dl className="mt-4 grid max-w-md gap-2 text-sm">
          <div className="grid grid-cols-[6.5rem_1fr] items-baseline gap-3">
            <dt className="text-muted-foreground">{t("home.email")}</dt>
            <dd>
              <a href={`mailto:${CONTACT_EMAIL}`} className="text-foreground underline-offset-4 hover:underline">
                {CONTACT_EMAIL}
              </a>
            </dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] items-baseline gap-3">
            <dt className="text-muted-foreground">{t("home.tel")}</dt>
            <dd>
              <a href={`tel:${CONTACT_PHONE_TEL}`} className="text-foreground underline-offset-4 hover:underline">
                {CONTACT_PHONE}
              </a>
            </dd>
          </div>
          <div className="grid grid-cols-[6.5rem_1fr] items-baseline gap-3">
            <dt className="text-muted-foreground">{t("home.city")}</dt>
            <dd className="text-foreground">{t("home.place")}</dd>
          </div>
        </dl>
      </section>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-10 text-xs text-muted-foreground md:px-8">
        <a href={SITE_URL} className="hover:text-foreground">
          {SITE_DOMAIN}
        </a>
        <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-foreground">
          {CONTACT_EMAIL}
        </a>
        <span>{t("home.place")}</span>
        <Link to="/track" className="hover:text-foreground">
          {t("home.trackPkg")}
        </Link>
        <span>{t("home.locked")}</span>
      </footer>
    </div>
  );
}

function HeroLabel() {
  return (
    <div className="relative mx-auto w-full max-w-sm min-w-0 overflow-hidden">
      <div className="absolute inset-0 -z-10 rounded-[2rem] bg-secondary/80" />
      <div className="aspect-[4/6] overflow-hidden rounded-sm border border-ink bg-white p-4 text-black shadow-[var(--shadow-border)]">
        <div className="flex items-start justify-between border-b-2 border-black pb-2">
          <div>
            <div className="font-display text-3xl font-semibold tracking-tight">Ground</div>
            <div className="text-[10px] tracking-[0.2em] uppercase">UPS · {COMPANY_SHORT}</div>
          </div>
          <div className="text-right font-mono text-[11px]">
            ZONE 8
            <div>5.0 lb</div>
          </div>
        </div>
        <div className="mt-4 text-[10px] tracking-[0.16em] uppercase text-neutral-500">Ship to</div>
        <div className="mt-1 text-sm leading-snug">
          Ada Lovelace
          <br />
          1 Infinite Loop
          <br />
          Cupertino CA 95014
        </div>
        <div className="mt-6 overflow-hidden border-y border-black py-3">
          <div className="flex h-12 items-end gap-px">
            {Array.from({ length: 48 }).map((_, i) => (
              <span
                key={i}
                className="bg-black"
                style={{ width: i % 5 === 0 ? 3 : 2, height: 28 + ((i * 7) % 18) }}
              />
            ))}
          </div>
          <div className="mt-1 text-center font-mono text-[11px] tracking-wider">
            1Z WABL01 03 0000 001 7
          </div>
        </div>
        <div className="mt-4 text-[10px] tracking-[0.16em] uppercase text-neutral-500">From</div>
        <div className="text-xs">{COMPANY_NAME} · Seattle WA 98109</div>
      </div>
    </div>
  );
}
