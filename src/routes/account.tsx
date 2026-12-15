import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { AuthGate } from "@/components/auth-gate";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import { COMPANY_NAME } from "@/lib/brand";
import { useI18n } from "@/lib/i18n";
import { isAccountBilling } from "@/lib/shipping/types";
import { getMyProfile, updateMyProfile } from "@/lib/server/profile";

export const Route = createFileRoute("/account")({ component: AccountPage });

function AccountPage() {
  return (
    <AuthGate>
      <AppShell>
        <Account />
      </AppShell>
    </AuthGate>
  );
}

function Account() {
  const { t } = useI18n();
  const user = useCurrentUser();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["profile"], queryFn: () => getMyProfile() });
  const [displayName, setDisplayName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");

  useEffect(() => {
    if (!q.data) return;
    setDisplayName(q.data.displayName ?? user?.displayName ?? "");
    setCompanyName(q.data.companyName ?? "");
    setEmail(q.data.email ?? user?.primaryEmail ?? "");
  }, [q.data, user?.displayName, user?.primaryEmail]);

  const mut = useMutation({
    mutationFn: () =>
      updateMyProfile({ data: { displayName, companyName, email } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["profile"] });
      toast.success("Account updated");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not save"),
  });

  return (
    <div className="grid max-w-xl gap-6">
      <div>
        <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">{t("nav.account")}</p>
        <h1 className="mt-1 font-display text-3xl font-medium">{t("page.account")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          <span className="text-foreground">
            {q.data?.role === "operator" ? t("account.roleOp") : t("account.roleCust")}
          </span>
          . {q.data?.role === "operator" ? t("account.opHelp") : t("account.custHelp")}
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t("account.company")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              mut.mutate();
            }}
          >
            <div className="grid gap-1.5">
              <Label htmlFor="dn">{t("form.name")}</Label>
              <Input id="dn" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="co">{t("form.company")}</Label>
              <Input
                id="co"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder={COMPANY_NAME}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="em">{t("auth.email")}</Label>
              <Input id="em" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <Button type="submit" disabled={mut.isPending}>
              {mut.isPending ? t("account.saving") : t("account.save")}
            </Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("account.billing")}</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          <p>
            <span className="text-foreground">
              {q.data?.billingLevel === "monthly"
                ? t("account.monthly")
                : q.data?.billingLevel === "biweekly"
                  ? t("account.biweekly")
                  : q.data?.billingLevel === "weekly"
                    ? t("account.weekly")
                    : t("account.prepaid")}
            </span>
            . {t("account.onlyOp")}
            {isAccountBilling(q.data?.billingLevel) ? (
              <>
                {" "}
                <Link to="/billing" className="text-foreground underline-offset-4 hover:underline">
                  {t("account.open")}
                </Link>
              </>
            ) : null}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
