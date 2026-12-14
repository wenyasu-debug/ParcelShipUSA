import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { AuthGate } from "@/components/auth-gate";
import { RequireRole } from "@/components/require-role";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCents, formatDateTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import {
  assignCustomerRep,
  listRepresentatives,
  representativeReport,
  saveRepresentative,
  type RepCustomer,
  type Representative,
} from "@/lib/server/reps";

export const Route = createFileRoute("/reps")({ component: RepsPage });

function RepsPage() {
  return (
    <AuthGate>
      <AppShell>
        <RequireRole permission="customers">
          <Reps />
        </RequireRole>
      </AppShell>
    </AuthGate>
  );
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function Reps() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ["representatives"],
    queryFn: () => listRepresentatives(),
  });
  const [repId, setRepId] = useState<number | null>(null);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [draft, setDraft] = useState({ name: "", email: "", phone: "", startDate: today() });

  useEffect(() => {
    if (repId == null && list.data?.operatorRepId) setRepId(list.data.operatorRepId);
  }, [list.data?.operatorRepId, repId]);

  const report = useQuery({
    queryKey: ["rep-report", repId, fromDate, toDate],
    queryFn: () => representativeReport({ data: { repId: repId!, fromDate, toDate } }),
    enabled: repId != null,
  });

  const add = useMutation({
    mutationFn: () =>
      saveRepresentative({
        data: {
          name: draft.name,
          email: draft.email,
          phone: draft.phone,
          startDate: draft.startDate,
        },
      }),
    onSuccess: async () => {
      setDraft({ name: "", email: "", phone: "", startDate: today() });
      await qc.invalidateQueries({ queryKey: ["representatives"] });
      toast.success("Representative saved");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not save"),
  });

  return (
    <div className="mx-auto grid max-w-6xl gap-8">
      <div>
        <p className="text-xs font-medium tracking-wide text-primary uppercase">{t("nav.reps")}</p>
        <h1 className="mt-1 font-display text-3xl font-medium">{t("page.reps")}</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{t("reps.lead")}</p>
      </div>

      {list.isPending ? <Skeleton className="h-40" /> : null}
      {list.error ? (
        <p className="text-sm text-destructive">
          {list.error instanceof Error ? list.error.message : "Could not load representatives."}
        </p>
      ) : null}

      {list.data ? (
        <>
          <section className="grid gap-3">
            <h2 className="font-display text-xl font-medium">{t("reps.table")}</h2>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[46rem] text-left text-sm">
                <thead className="border-b border-border bg-secondary/50 text-xs tracking-wide text-muted-foreground uppercase">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t("reps.no")}</th>
                    <th className="px-3 py-2 font-medium">{t("reps.name")}</th>
                    <th className="px-3 py-2 font-medium">{t("reps.email")}</th>
                    <th className="px-3 py-2 font-medium">{t("reps.phone")}</th>
                    <th className="px-3 py-2 font-medium">{t("reps.start")}</th>
                    <th className="px-3 py-2 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {list.data.representatives.map((rep) => (
                    <RepRow
                      key={rep.id}
                      rep={rep}
                      onSaved={() => qc.invalidateQueries({ queryKey: ["representatives"] })}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <Card>
            <CardHeader>
              <CardTitle>{t("reps.add")}</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                className="grid gap-3 sm:grid-cols-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  add.mutate();
                }}
              >
                <div className="grid gap-1.5">
                  <Label htmlFor="rep-name">{t("reps.name")}</Label>
                  <Input
                    id="rep-name"
                    value={draft.name}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    required
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="rep-email">{t("reps.email")}</Label>
                  <Input
                    id="rep-email"
                    type="email"
                    value={draft.email}
                    onChange={(event) => setDraft({ ...draft, email: event.target.value })}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="rep-phone">{t("reps.phone")}</Label>
                  <Input
                    id="rep-phone"
                    value={draft.phone}
                    onChange={(event) => setDraft({ ...draft, phone: event.target.value })}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="rep-start">{t("reps.start")}</Label>
                  <Input
                    id="rep-start"
                    type="date"
                    value={draft.startDate}
                    onChange={(event) => setDraft({ ...draft, startDate: event.target.value })}
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={add.isPending}>
                    {add.isPending ? t("auth.wait") : t("reps.add")}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <section className="grid gap-3">
            <h2 className="font-display text-xl font-medium">{t("reps.assign")}</h2>
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="border-b border-border bg-secondary/50 text-xs tracking-wide text-muted-foreground uppercase">
                  <tr>
                    <th className="px-3 py-2 font-medium">{t("reps.customer")}</th>
                    <th className="px-3 py-2 font-medium">{t("reps.rep")}</th>
                    <th className="px-3 py-2 font-medium">{t("reps.commission")}</th>
                    <th className="px-3 py-2 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {list.data.customers.map((customer) => (
                    <AssignRow
                      key={customer.userId}
                      customer={customer}
                      reps={list.data.representatives}
                      onSaved={() => {
                        void qc.invalidateQueries({ queryKey: ["representatives"] });
                        void qc.invalidateQueries({ queryKey: ["rep-report"] });
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="grid gap-3">
            <h2 className="font-display text-xl font-medium">{t("reps.report")}</h2>
            <div className="flex flex-wrap items-end gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="report-rep">{t("reps.rep")}</Label>
                <Select
                  id="report-rep"
                  value={repId ?? ""}
                  onChange={(event) => setRepId(Number(event.target.value))}
                >
                  {list.data.representatives.map((rep) => (
                    <option key={rep.id} value={rep.id}>
                      {rep.repNo} · {rep.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="report-from">{t("reps.from")}</Label>
                <Input id="report-from" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="report-to">{t("reps.to")}</Label>
                <Input id="report-to" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={!report.data}
                onClick={() => report.data && downloadReport(report.data)}
              >
                {t("reps.download")}
              </Button>
            </div>
            {report.isPending ? <Skeleton className="h-24" /> : null}
            {report.data ? (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Card>
                    <CardContent className="py-4">
                      <p className="text-xs text-muted-foreground">{t("reps.shipments")}</p>
                      <p className="font-display text-2xl">{report.data.shipmentCount}</p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="py-4">
                      <p className="text-xs text-muted-foreground">{t("reps.sales")}</p>
                      <p className="font-display text-2xl">{formatCents(report.data.salesCents)}</p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="py-4">
                      <p className="text-xs text-muted-foreground">{t("reps.earned")}</p>
                      <p className="font-display text-2xl">{formatCents(report.data.commissionCents)}</p>
                    </CardContent>
                  </Card>
                </div>
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full min-w-[52rem] text-left text-sm">
                    <thead className="border-b border-border bg-secondary/50 text-xs tracking-wide text-muted-foreground uppercase">
                      <tr>
                        <th className="px-3 py-2 font-medium">{t("reps.when")}</th>
                        <th className="px-3 py-2 font-medium">{t("reps.customer")}</th>
                        <th className="px-3 py-2 font-medium">{t("reps.service")}</th>
                        <th className="px-3 py-2 font-medium">{t("reps.amount")}</th>
                        <th className="px-3 py-2 font-medium">{t("reps.commission")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.data.transactions.length === 0 ? (
                        <tr>
                          <td className="px-3 py-6 text-muted-foreground" colSpan={5}>
                            {t("reps.empty")}
                          </td>
                        </tr>
                      ) : (
                        report.data.transactions.map((row) => (
                          <tr key={row.shipmentId} className="border-b border-border last:border-0">
                            <td className="px-3 py-3">
                              <div>{formatDateTime(row.labeledAt)}</div>
                              <div className="text-xs text-muted-foreground">{row.trackingNumber || "—"}</div>
                            </td>
                            <td className="px-3 py-3">
                              <div className="font-medium">{row.customerName}</div>
                              <div className="text-xs text-muted-foreground">{row.destination}</div>
                            </td>
                            <td className="px-3 py-3">{row.serviceName || "—"}</td>
                            <td className="px-3 py-3 tabular-nums">{formatCents(row.amountCents)}</td>
                            <td className="px-3 py-3 tabular-nums">
                              {formatCents(row.commissionCents)}
                              <span className="ml-1 text-xs text-muted-foreground">{row.commissionPercent}%</span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : null}
          </section>
        </>
      ) : null}
    </div>
  );
}

function RepRow({ rep, onSaved }: { rep: Representative; onSaved: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(rep.name);
  const [email, setEmail] = useState(rep.email ?? "");
  const [phone, setPhone] = useState(rep.phone ?? "");
  const [startDate, setStartDate] = useState(rep.startDate);
  useEffect(() => {
    setName(rep.name);
    setEmail(rep.email ?? "");
    setPhone(rep.phone ?? "");
    setStartDate(rep.startDate);
  }, [rep]);
  const save = useMutation({
    mutationFn: () =>
      saveRepresentative({ data: { id: rep.id, name, email, phone, startDate } }),
    onSuccess: () => {
      toast.success(`${rep.repNo} saved`);
      onSaved();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not save"),
  });
  return (
    <tr className="border-b border-border last:border-0">
      <td className="px-3 py-3 font-medium tabular-nums">{rep.repNo}</td>
      <td className="px-3 py-3">
        <Input value={name} onChange={(event) => setName(event.target.value)} />
      </td>
      <td className="px-3 py-3">
        <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
      </td>
      <td className="px-3 py-3">
        <Input value={phone} onChange={(event) => setPhone(event.target.value)} />
      </td>
      <td className="px-3 py-3">
        <Input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
      </td>
      <td className="px-3 py-3">
        <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate()}>
          {t("reps.save")}
        </Button>
      </td>
    </tr>
  );
}

function AssignRow({
  customer,
  reps,
  onSaved,
}: {
  customer: RepCustomer;
  reps: Representative[];
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [repId, setRepId] = useState(String(customer.repId ?? reps[0]?.id ?? ""));
  const [commission, setCommission] = useState(String(customer.commissionPercent));
  useEffect(() => setRepId(String(customer.repId ?? reps[0]?.id ?? "")), [customer.repId, reps]);
  useEffect(() => setCommission(String(customer.commissionPercent)), [customer.commissionPercent]);
  const save = useMutation({
    mutationFn: () =>
      assignCustomerRep({
        data: { userId: customer.userId, repId: Number(repId), commissionPercent: Number(commission) },
      }),
    onSuccess: () => {
      toast.success(`${customer.name} assigned`);
      onSaved();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not assign"),
  });
  return (
    <tr className="border-b border-border last:border-0">
      <td className="px-3 py-3">
        <div className="font-medium">{customer.name}</div>
        <div className="text-xs text-muted-foreground">
          {customer.email || "—"}
          {customer.role === "operator" ? ` · ${t("account.roleOp")}` : ""}
        </div>
      </td>
      <td className="px-3 py-3">
        <Select value={repId} onChange={(event) => setRepId(event.target.value)}>
          {reps.map((rep) => (
            <option key={rep.id} value={rep.id}>
              {rep.repNo} · {rep.name}
            </option>
          ))}
        </Select>
      </td>
      <td className="px-3 py-3">
        <Input
          inputMode="decimal"
          value={commission}
          onChange={(event) => setCommission(event.target.value)}
          className="w-24"
        />
      </td>
      <td className="px-3 py-3">
        <Button type="button" size="sm" disabled={save.isPending} onClick={() => save.mutate()}>
          {t("reps.save")}
        </Button>
      </td>
    </tr>
  );
}

function downloadReport(report: {
  representative: Representative;
  transactions: {
    labeledAt: string | null;
    trackingNumber: string | null;
    customerName: string;
    destination: string;
    serviceName: string | null;
    amountCents: number;
    commissionPercent: number;
    commissionCents: number;
  }[];
}) {
  const header = ["Date", "Customer", "Destination", "Service", "Tracking", "Amount", "Commission %", "Commission"];
  const lines = report.transactions.map((row) =>
    [
      row.labeledAt ?? "",
      row.customerName,
      row.destination,
      row.serviceName ?? "",
      row.trackingNumber ?? "",
      (row.amountCents / 100).toFixed(2),
      String(row.commissionPercent),
      (row.commissionCents / 100).toFixed(2),
    ]
      .map((cell) => `"${cell.replaceAll('"', '""')}"`)
      .join(","),
  );
  const csv = [header.join(","), ...lines].join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `rep-${report.representative.repNo}-report.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
