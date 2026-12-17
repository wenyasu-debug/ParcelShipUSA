import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getUpsStatus, type UpsStatus } from "@/lib/server/ups";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { AuthGate } from "@/components/auth-gate";
import { RequireRole } from "@/components/require-role";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { operatorStatement, sendStatementInvoice } from "@/lib/server/billing";
import {
  listCustomers,
  setCustomerBilling,
  setCustomerMarkup,
  setDefaultMarkup,
} from "@/lib/server/profile";
import { Select } from "@/components/ui/select";
import { formatCents, formatDate, formatWeight } from "@/lib/format";
import { isAccountBilling, type BillingLevel } from "@/lib/shipping/types";
import { getPaypalPayee, savePaypalPayee } from "@/lib/server/paypal";
import { PAYPAL_EMAIL } from "@/lib/brand";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/admin")({ component: AdminPage });

function AdminPage() {
  return (
    <AuthGate>
      <AppShell>
        <RequireRole permission="pricing">
          <Admin />
        </RequireRole>
      </AppShell>
    </AuthGate>
  );
}

function Admin() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ["customers"],
    queryFn: () => listCustomers(),
  });
  const [defaultMarkup, setDefault] = useState("");
  const [defaultReady, setDefaultReady] = useState(false);
  const [paypalEmail, setPaypalEmail] = useState(PAYPAL_EMAIL);
  const payee = useQuery({ queryKey: ["paypal-payee"], queryFn: () => getPaypalPayee() });

  useEffect(() => {
    if (defaultReady || !list.data) return;
    setDefault(String(list.data.defaultMarkupPercent ?? 15));
    setDefaultReady(true);
  }, [defaultReady, list.data]);

  useEffect(() => {
    if (payee.data?.email) setPaypalEmail(payee.data.email);
  }, [payee.data?.email]);

  const customers = list.data?.customers ?? [];

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">Operator</p>
          <h1 className="mt-1 font-display text-3xl font-medium">{t("page.customers")}</h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Every signed-in account is listed here. Set the markup each customer pays on top of the
            account rate. They never see that percent. New accounts start at{" "}
            {list.data?.defaultMarkupPercent ?? 15}%.
          </p>
        </div>
        <Button asChild>
          <Link to="/reps">{t("nav.reps")}</Link>
        </Button>
      </div>

      <UpsStatusCard />

      <Card className="max-w-md">
        <CardHeader>
          <CardTitle>Default for new customers</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const n = Number(defaultMarkup);
              if (!Number.isFinite(n)) {
                toast.error("Enter a markup percent.");
                return;
              }
              await setDefaultMarkup({ data: { markupPercent: n } });
              await qc.invalidateQueries({ queryKey: ["customers"] });
              toast.success("Default markup saved");
            }}
          >
            <div className="grid flex-1 gap-1.5">
              <Label htmlFor="def">Percent</Label>
              <Input
                id="def"
                inputMode="decimal"
                placeholder="15"
                value={defaultMarkup}
                onChange={(e) => setDefault(e.target.value)}
              />
            </div>
            <Button type="submit" className="mt-6">
              Save
            </Button>
          </form>
          <p className="mt-3 text-xs text-muted-foreground">
            Starts at 15%. Saving this does not change customers who already have a rate.
          </p>
        </CardContent>
      </Card>

      <Card className="max-w-md">
        <CardHeader>
          <CardTitle>PayPal account</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const saved = await savePaypalPayee({ data: { email: paypalEmail } });
                setPaypalEmail(saved.email);
                await qc.invalidateQueries({ queryKey: ["paypal-payee"] });
                toast.success("PayPal account saved");
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Could not save PayPal");
              }
            }}
          >
            <Label htmlFor="paypal">PayPal email</Label>
            <Input
              id="paypal"
              type="email"
              value={paypalEmail}
              onChange={(e) => setPaypalEmail(e.target.value)}
            />
            <Button type="submit" className="w-fit">
              Save
            </Button>
          </form>
          <p className="mt-3 text-xs text-muted-foreground">
            Cart and statement charges are sent to this PayPal account. Labels on a statement print now. Prepaid labels stay locked until PayPal confirms the payment.
          </p>
        </CardContent>
      </Card>

      <section className="grid gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-xl font-medium">All customers</h2>
          {list.data ? (
            <p className="text-sm tabular-nums text-muted-foreground">{customers.length}</p>
          ) : null}
        </div>
        {list.isPending ? <Skeleton className="h-24" /> : null}
        {list.isError ? (
          <Card>
            <CardContent className="py-8 text-sm text-destructive">
              {list.error instanceof Error ? list.error.message : "Could not load customers."}
            </CardContent>
          </Card>
        ) : null}
        {list.data && customers.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-sm text-muted-foreground">
              No customers yet. Each person who signs in starts at {list.data.defaultMarkupPercent}%.
            </CardContent>
          </Card>
        ) : null}
        {customers.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="border-b border-border bg-secondary/50 text-xs tracking-wide text-muted-foreground uppercase">
                <tr>
                  <th className="px-3 py-2 font-medium">Customer</th>
                  <th className="px-3 py-2 font-medium">Billing</th>
                  <th className="px-3 py-2 font-medium">Markup</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((c) => (
                  <MarkupRow
                    key={c.userId}
                    userId={c.userId}
                    name={c.companyName || c.displayName || c.email || c.userId}
                    email={c.email}
                    role={c.role}
                    markup={c.markupPercent}
                    billingLevel={c.billingLevel}
                    openCents={c.openCents}
                    onSaved={async () => {
                      await qc.invalidateQueries({ queryKey: ["customers"] });
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <StatementCharges rows={list.data?.statementCharges ?? []} />
      </section>
    </div>
  );
}

function billingName(level: BillingLevel): string {
  if (level === "monthly") return "Monthly bill";
  if (level === "biweekly") return "Bi-weekly bill";
  if (level === "weekly") return "Weekly bill";
  return "Pay before print";
}

function StatementCharges({
  rows,
}: {
  rows: {
    id: number;
    customer: string;
    email: string | null;
    billingLevel: BillingLevel;
    status: string;
    statementStatus: string | null;
    totalCents: number;
    shipmentCount: number;
    createdAt: string;
    periodStart: string;
    dueAt: string;
    statementId: number | null;
  }[];
}) {
  const [openId, setOpenId] = useState<number | null>(null);
  const groups = useMemo(() => {
    const byStatement = new Map<number, typeof rows>();
    const loose: typeof rows = [];
    for (const row of rows) {
      if (row.statementId == null) {
        loose.push(row);
        continue;
      }
      const list = byStatement.get(row.statementId) ?? [];
      list.push(row);
      byStatement.set(row.statementId, list);
    }
    return { statements: [...byStatement.entries()], loose };
  }, [rows]);
  const detail = useQuery({
    queryKey: ["operator-statement", openId],
    queryFn: () => operatorStatement({ data: openId! }),
    enabled: openId != null,
  });
  const send = useMutation({
    mutationFn: (statementId: number) => sendStatementInvoice({ data: { statementId } }),
    onSuccess: (res) => toast.success(`Invoice sent to ${res.email}`),
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not send the invoice"),
  });

  return (
    <div className="mt-6 grid gap-3">
      <div>
        <h2 className="font-display text-xl font-medium">Customer statements</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Open a weekly, bi-weekly, or monthly statement to see its labels. Send an invoice when the customer should pay.
        </p>
      </div>
      {rows.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-sm text-muted-foreground">No statement charges yet.</CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className="border-b border-border bg-secondary/50 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-3 py-2 font-medium">Customer</th>
                <th className="px-3 py-2 font-medium">Billing</th>
                <th className="px-3 py-2 font-medium">Period</th>
                <th className="px-3 py-2 font-medium">Labels</th>
                <th className="px-3 py-2 font-medium">Amount</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {groups.statements.map(([statementId, charges]) => {
                const first = charges[0]!;
                const open = charges.some((row) => row.status === "on_account") && first.statementStatus !== "paid";
                const amount = charges.reduce((sum, row) => sum + row.totalCents, 0);
                const labels = charges.reduce((sum, row) => sum + row.shipmentCount, 0);
                return (
                  <tr key={statementId} className="border-b border-border last:border-0">
                    <td className="px-3 py-3">
                      <div className="font-medium">{first.customer}</div>
                      <div className="text-xs text-muted-foreground">{first.email ?? "No email"}</div>
                    </td>
                    <td className="px-3 py-3">{billingName(first.billingLevel)}</td>
                    <td className="px-3 py-3">
                      {first.periodStart ? formatDate(first.periodStart) : "—"}
                      {first.dueAt ? (
                        <div className="text-xs text-muted-foreground">Due {formatDate(first.dueAt)}</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 tabular-nums">{labels}</td>
                    <td className="px-3 py-3 font-mono tabular-nums">{formatCents(amount)}</td>
                    <td className="px-3 py-3">
                      <Badge variant={open ? "warn" : "paid"}>{open ? "Open" : "Paid"}</Badge>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" variant="outline" onClick={() => setOpenId(statementId)}>
                          View
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={!first.email || send.isPending}
                          onClick={() => send.mutate(statementId)}
                        >
                          {open ? "Send invoice" : "Send receipt"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {groups.loose.map((row) => {
                const open = row.status === "on_account";
                return (
                  <tr key={`order-${row.id}`} className="border-b border-border last:border-0">
                    <td className="px-3 py-3">
                      <div className="font-medium">{row.customer}</div>
                      <div className="text-xs text-muted-foreground">Order {row.id}</div>
                    </td>
                    <td className="px-3 py-3">{billingName(row.billingLevel)}</td>
                    <td className="px-3 py-3">{row.createdAt ? formatDate(row.createdAt) : "—"}</td>
                    <td className="px-3 py-3 tabular-nums">{row.shipmentCount}</td>
                    <td className="px-3 py-3 font-mono tabular-nums">{formatCents(row.totalCents)}</td>
                    <td className="px-3 py-3">
                      <Badge variant={open ? "warn" : "paid"}>{open ? "Open" : "Paid"}</Badge>
                    </td>
                    <td className="px-3 py-3" />
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {openId != null ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {detail.data
                ? `${detail.data.customer} · ${billingName(detail.data.billingLevel)}`
                : "Statement"}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {detail.isPending ? <p className="text-sm text-muted-foreground">Loading statement…</p> : null}
            {detail.isError ? (
              <p className="text-sm text-destructive">
                {detail.error instanceof Error ? detail.error.message : "Could not open this statement."}
              </p>
            ) : null}
            {detail.data ? (
              <>
                <p className="text-sm text-muted-foreground">
                  {detail.data.periodStart ? `Period starting ${formatDate(detail.data.periodStart)}` : "Statement"}
                  {detail.data.dueAt ? ` · due ${formatDate(detail.data.dueAt)}` : ""}
                  {" · "}
                  {formatCents(detail.data.totalCents)}
                </p>
                {detail.data.lines.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No labels on this statement.</p>
                ) : (
                  <ul className="grid gap-2 text-sm">
                    {detail.data.lines.map((line) => (
                      <li key={line.shipmentId} className="flex flex-wrap items-baseline justify-between gap-3">
                        <span>
                          {line.trackingNumber ?? "No tracking"}
                          {line.serviceName ? ` · ${line.serviceName}` : ""}
                          {line.destination ? ` · ${line.destination}` : ""}
                          {line.lengthIn && line.widthIn && line.heightIn
                            ? ` · ${line.lengthIn}×${line.widthIn}×${line.heightIn} in`
                            : ""}
                          {line.weightOz ? ` · ${formatWeight(line.weightOz)}` : ""}
                        </span>
                        <span className="font-mono tabular-nums">{formatCents(line.amountCents)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function UpsStatusCard() {
  const status = useQuery({ queryKey: ["ups-status"], queryFn: () => getUpsStatus() });
  const current = status.data;
  return (
    <Card className="max-w-xl">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>EasyPost</CardTitle>
          <UpsBadge status={current} />
        </div>
      </CardHeader>
      <CardContent className="grid gap-3">
        <p className="text-sm text-muted-foreground">
          The EasyPost API key and optional UPS carrier account live on the EasyPost page.
        </p>
        {current?.lastError ? (
          <p className="whitespace-pre-wrap rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {current.lastError}
          </p>
        ) : null}
        <Button asChild>
          <Link to="/ups-setup">Configure EasyPost</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function MarkupRow({
  userId,
  name,
  email,
  role,
  markup,
  billingLevel,
  openCents,
  onSaved,
}: {
  userId: string;
  name: string;
  email: string | null;
  role: string;
  markup: number;
  billingLevel: BillingLevel;
  openCents: number;
  onSaved: () => void;
}) {
  const [value, setValue] = useState(String(markup));
  const [level, setLevel] = useState<BillingLevel>(billingLevel);
  useEffect(() => setLevel(billingLevel), [billingLevel]);
  useEffect(() => setValue(String(markup)), [markup]);
  const mut = useMutation({
    mutationFn: () => {
      const n = Number(value);
      if (!Number.isFinite(n)) throw new Error("Enter a markup percent.");
      return setCustomerMarkup({ data: { userId, markupPercent: n } });
    },
    onSuccess: () => {
      toast.success(`${name} is set to ${Number(value)}%`);
      onSaved();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });
  const billMut = useMutation({
    mutationFn: (next: BillingLevel) =>
      setCustomerBilling({ data: { userId, billingLevel: next } }),
    onSuccess: (_res, next) => {
      setLevel(next);
      toast.success(
        next === "monthly"
          ? "Monthly billing on"
          : next === "biweekly"
            ? "Bi-weekly billing on"
            : next === "weekly"
              ? "Weekly billing on"
              : "Pay-before-print on",
      );
      onSaved();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed"),
  });
  return (
    <tr className="border-b border-border last:border-0">
      <td className="px-3 py-3">
        <div className="font-medium">{name}</div>
        <div className="text-xs text-muted-foreground">
          {email || role}
          {email ? ` · ${role}` : ""}
          {isAccountBilling(billingLevel) ? ` · ${billingName(billingLevel)}` : ""}
          {openCents > 0 ? ` · open ${formatCents(openCents)}` : ""}
        </div>
      </td>
      <td className="px-3 py-3">
        <Select
          aria-label={`Billing for ${name}`}
          value={level}
          disabled={billMut.isPending}
          onChange={(e) => billMut.mutate(e.target.value as BillingLevel)}
        >
          <option value="prepaid">Pay before print</option>
          <option value="weekly">Weekly bill</option>
          <option value="biweekly">Bi-weekly bill</option>
          <option value="monthly">Monthly bill</option>
        </Select>
      </td>
      <td className="px-3 py-3">
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            mut.mutate();
          }}
        >
          <Input
            aria-label={`Markup for ${name}`}
            className="w-24"
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <span className="text-sm text-muted-foreground">%</span>
          <Button type="submit" size="sm" disabled={mut.isPending}>
            Save
          </Button>
        </form>
      </td>
    </tr>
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
