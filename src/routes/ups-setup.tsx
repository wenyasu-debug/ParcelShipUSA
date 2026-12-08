import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { AuthGate } from "@/components/auth-gate";
import { RequireRole } from "@/components/require-role";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  disconnectUps,
  getUpsStatus,
  saveUpsSettings,
  testUpsConnection,
  type UpsStatus,
} from "@/lib/server/ups";

export const Route = createFileRoute("/ups-setup")({ component: Page });

const PORTAL_STEPS = [
  "Sign in at easypost.com and open API Keys.",
  "Copy a Test key (EZTK) while you are wiring the desk. A Production key (EZAK) buys real labels.",
  "Add a UPS carrier account under Carrier Accounts. EasyPost rates UPS through that account.",
  "Paste the API key here. Add the ca_ id only if you want one UPS account instead of every UPS account on the key.",
  "Save and test. A good key returns UPS services for a sample box.",
];

function Page() {
  return (
    <AuthGate>
      <AppShell>
        <RequireRole permission="carriers">
          <Setup />
        </RequireRole>
      </AppShell>
    </AuthGate>
  );
}

function Setup() {
  return (
    <div className="grid gap-6">
      <div>
        <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">Operator</p>
        <h1 className="mt-1 font-display text-3xl font-medium">EasyPost</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Quotes and labels go through api.easypost.com. EasyPost calls UPS on the carrier
          account attached to this key. Labels are bought only after payment verifies.
        </p>
      </div>
      <div className="grid max-w-xl gap-6">
        <EnvCompareCard />
        <ChecklistCard />
        <CredentialsCard />
      </div>
    </div>
  );
}

function EnvCompareCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Test key vs production key</CardTitle>
        <p className="text-sm text-muted-foreground">
          The key prefix picks the mode. There is no separate host switch.
        </p>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full min-w-[20rem] text-left text-sm">
          <thead className="border-b border-border text-xs tracking-wide text-muted-foreground uppercase">
            <tr>
              <th className="py-2 pr-3 font-medium"> </th>
              <th className="py-2 pr-3 font-medium">Test (EZTK)</th>
              <th className="py-2 font-medium">Production (EZAK)</th>
            </tr>
          </thead>
          <tbody className="align-top">
            {[
              ["Host", "api.easypost.com", "api.easypost.com"],
              ["Rates", "Test carrier rates. Not your live UPS invoice.", "Live UPS rates on the carrier account."],
              ["Labels", "Sample labels. Not for a real pickup.", "Real tracking. UPS bills the carrier account."],
              ["Use for", "Wire the desk and the print flow.", "Labels you hand to a driver."],
            ].map(([k, sand, prod]) => (
              <tr key={k} className="border-b border-border last:border-0">
                <th className="py-2.5 pr-3 font-medium">{k}</th>
                <td className="py-2.5 pr-3 text-muted-foreground">{sand}</td>
                <td className="py-2.5 text-muted-foreground">{prod}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

function ChecklistCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Connect EasyPost</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-3">
          {PORTAL_STEPS.map((step, i) => (
            <li key={step} className="flex gap-3 text-sm">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-medium text-paper">
                {i + 1}
              </span>
              <span className="pt-0.5 text-muted-foreground">{step}</span>
            </li>
          ))}
        </ol>
        <a
          className="mt-5 inline-flex h-11 items-center gap-2 text-sm font-medium underline"
          href="https://www.easypost.com/account/api-keys"
          target="_blank"
          rel="noreferrer"
        >
          Open easypost.com API keys
          <ExternalLink className="size-3.5" />
        </a>
      </CardContent>
    </Card>
  );
}

function CredentialsCard() {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ["ups-status"], queryFn: () => getUpsStatus() });
  const [apiKey, setApiKey] = useState("");
  const [carrierAccountId, setCarrierAccountId] = useState("");
  const current = status.data;

  const saveMut = useMutation({
    mutationFn: async () => {
      await saveUpsSettings({ data: { apiKey, carrierAccountId } });
      return testUpsConnection();
    },
    onSuccess: async (res) => {
      setApiKey("");
      await qc.invalidateQueries({ queryKey: ["ups-status"] });
      await qc.invalidateQueries({ queryKey: ["rate-source"] });
      if (res.ok) toast.success(`EasyPost connected — ${res.services} UPS services quoted`);
      else {
        toast.success("API key saved");
        toast.error(res.reason);
      }
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not save"),
  });

  const testMut = useMutation({
    mutationFn: () => testUpsConnection(),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ["ups-status"] });
      await qc.invalidateQueries({ queryKey: ["rate-source"] });
      if (res.ok) toast.success(`EasyPost connected — ${res.services} UPS services quoted`);
      else toast.error(res.reason);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Test failed"),
  });

  const disconnectMut = useMutation({
    mutationFn: () => disconnectUps(),
    onSuccess: async () => {
      setApiKey("");
      setCarrierAccountId("");
      await qc.invalidateQueries({ queryKey: ["ups-status"] });
      await qc.invalidateQueries({ queryKey: ["rate-source"] });
      toast.success("EasyPost disconnected — estimated rates will be used");
    },
  });

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>API key</CardTitle>
          <UpsBadge status={current} />
        </div>
        <p className="text-sm text-muted-foreground">
          The key stays on the server. A test key never buys a live UPS label.
        </p>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveMut.mutate();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="ep-key">EasyPost API key</Label>
            <Input
              id="ep-key"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={current?.hasKey ? "Saved — leave blank to keep" : "EZTK… or EZAK…"}
              autoComplete="new-password"
            />
            {current?.apiKeyMasked ? (
              <p className="text-xs text-muted-foreground">Saved key {current.apiKeyMasked}</p>
            ) : null}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ep-ca">UPS carrier account (optional)</Label>
            <Input
              id="ep-ca"
              value={carrierAccountId}
              onChange={(e) => setCarrierAccountId(e.target.value)}
              placeholder={current?.carrierAccountMasked ?? "ca_… leave blank for every UPS account"}
              autoComplete="off"
            />
          </div>
          {current?.lastError ? (
            <p className="whitespace-pre-wrap rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {current.lastError}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="submit" disabled={saveMut.isPending}>
              {saveMut.isPending ? "Connecting…" : "Save and test"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={testMut.isPending || !current?.configured}
              onClick={() => testMut.mutate()}
            >
              {testMut.isPending ? "Testing…" : "Test connection"}
            </Button>
            {current?.configured ? (
              <Button
                type="button"
                variant="ghost"
                disabled={disconnectMut.isPending}
                onClick={() => disconnectMut.mutate()}
              >
                Disconnect
              </Button>
            ) : null}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function UpsBadge({ status }: { status?: UpsStatus }) {
  if (!status) return <Badge>Checking</Badge>;
  if (status.configured && status.connectedAt) {
    return (
      <Badge variant="paid">{status.environment === "production" ? "EasyPost live" : "EasyPost test"}</Badge>
    );
  }
  if (status.configured) return <Badge variant="warn">Saved — test to confirm</Badge>;
  return <Badge>Not connected</Badge>;
}
