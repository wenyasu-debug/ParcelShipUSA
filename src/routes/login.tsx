import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { authClient, authEnabled, endPreviousSession, signedOutToHome } from "@/lib/auth/client";
import { isOperatorEmail } from "@/lib/brand";
import { LanguageToggle, useI18n } from "@/lib/i18n";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/login")({ component: Login });

function Login() {
  const { user, isPending } = useCurrentUserState();
  const { t } = useI18n();
  const freshSignIn = useRef(signedOutToHome());
  const [ready, setReady] = useState(!freshSignIn.current);

  useEffect(() => {
    if (!freshSignIn.current) return;
    let cancel = false;
    void endPreviousSession().finally(() => {
      if (!cancel) setReady(true);
    });
    return () => {
      cancel = true;
    };
  }, []);

  if (!ready) {
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <p className="text-sm text-muted-foreground">Clearing the previous sign-in…</p>
      </div>
    );
  }
  if (!freshSignIn.current && !isPending && user) return <Navigate to="/desk" />;

  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <aside className="relative hidden flex-col justify-between bg-ink p-10 text-paper md:flex">
        <Link to="/">
          <Logo className="text-paper" />
        </Link>
        <div>
          <h1 className="font-display text-4xl font-medium tracking-tight">
            {t("login.title")}
          </h1>
          <p className="mt-4 max-w-sm text-sm text-paper/70">
            {t("login.aside")}
          </p>
        </div>
        <p className="text-xs text-paper/50">{t("login.foot")}</p>
      </aside>

      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 md:hidden">
            <Link to="/">
              <Logo />
            </Link>
          </div>
          <div className="mb-6 flex items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-medium">{t("auth.signIn")}</h2>
            <LanguageToggle />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("login.lead")}
          </p>

          {authEnabled ? (
            <div className="mt-6 grid gap-6">
              <Tabs defaultValue="signin">
                <TabsList className="w-full">
                  <TabsTrigger value="signin" className="flex-1">
                    {t("auth.signIn")}
                  </TabsTrigger>
                  <TabsTrigger value="signup" className="flex-1">
                    {t("auth.signUp")}
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="signin" className="mt-4">
                  <EmailForm mode="signin" />
                </TabsContent>
                <TabsContent value="signup" className="mt-4">
                  <EmailForm mode="signup" />
                </TabsContent>
              </Tabs>
              <OperatorSignIn />
            </div>
          ) : (
            <p className="mt-6 text-sm text-muted-foreground">{t("auth.disabled")}</p>
          )}
        </div>
      </main>
    </div>
  );
}

function EmailForm({ mode }: { mode: "signin" | "signup" }) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const person = String(data.get("name") ?? name).trim();
        const address = String(data.get("email") ?? email).trim();
        const secret = String(data.get("password") ?? password);
        setName(person);
        setEmail(address);
        setPassword(secret);
        setError(null);
        setPending(true);
        try {
          if (isOperatorEmail(address)) {
            throw new Error(t("auth.operatorOnly"));
          }
          await endPreviousSession();
          if (mode === "signup") {
            const { error: err } = await authClient.signUp.email({
              email: address,
              password: secret,
              name: person || address.split("@")[0] || "Shipper",
              callbackURL: "/desk",
            });
            if (err) throw new Error(err.message ?? "Could not create account");
          } else {
            const signed = await authClient.signIn.email({
              email: address,
              password: secret,
              callbackURL: "/desk",
            });
            if (signed.error) {
              const created = await authClient.signUp.email({
                email: address,
                password: secret,
                name: address.split("@")[0] || "Shipper",
                callbackURL: "/desk",
              });
              if (created.error) {
                const exists = /already/i.test(created.error.message ?? "");
                throw new Error(
                  exists
                    ? (signed.error.message ?? "Could not sign in")
                    : (created.error.message ?? "Could not create account"),
                );
              }
            }
          }
          window.location.href = "/desk";
        } catch (err) {
          setError(err instanceof Error ? err.message : "Something went wrong");
          setPending(false);
        }
      }}
    >
      {mode === "signup" ? (
        <div className="grid gap-1.5">
          <Label htmlFor={`${mode}-name`}>{t("auth.name")}</Label>
          <Input id={`${mode}-name`} name="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoCapitalize="words" />
        </div>
      ) : null}
      <div className="grid gap-1.5">
        <Label htmlFor={`${mode}-email`}>{t("auth.email")}</Label>
        <Input
          id={`${mode}-email`}
          name="email"
          type="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          required
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${mode}-password`}>{t("auth.password")}</Label>
        <Input
          id={`${mode}-password`}
          name="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="go"
          minLength={8}
          required
        />
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={pending}>
        {pending ? t("auth.wait") : mode === "signup" ? t("auth.signUp") : t("auth.signIn")}
      </Button>
    </form>
  );
}

function OperatorSignIn() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="grid gap-3 border-t border-border pt-6"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const address = String(data.get("email") ?? email).trim();
        const secret = String(data.get("password") ?? password);
        setEmail(address);
        setPassword(secret);
        setError(null);
        if (!isOperatorEmail(address)) {
          setError(t("auth.operatorOnly"));
          return;
        }
        setPending(true);
        try {
          await endPreviousSession();
          const signed = await authClient.signIn.email({
            email: address,
            password: secret,
            callbackURL: "/desk",
          });
          if (signed.error) {
            const created = await authClient.signUp.email({
              email: address,
              password: secret,
              name: "Operator",
              callbackURL: "/desk",
            });
            if (created.error) {
              throw new Error(signed.error.message ?? "Could not sign in");
            }
          }
          window.location.href = "/desk";
        } catch (err) {
          setError(err instanceof Error ? err.message : "Something went wrong");
          setPending(false);
        }
      }}
    >
      <div>
        <h3 className="font-display text-lg font-medium">{t("auth.operator")}</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          {t("auth.operatorNote")}
        </p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="operator-email">{t("auth.operatorEmail")}</Label>
        <Input
          id="operator-email"
          name="email"
          type="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="operator-password">{t("auth.password")}</Label>
        <Input
          id="operator-password"
          name="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="go"
          minLength={8}
          required
        />
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={pending}>
        {pending ? t("auth.wait") : t("auth.operatorButton")}
      </Button>
    </form>
  );
}
