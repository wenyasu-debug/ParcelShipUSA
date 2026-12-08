import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AddressFields, EMPTY_ADDRESS } from "@/components/address-fields";
import { AppShell } from "@/components/app-shell";
import { AuthGate } from "@/components/auth-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteAddress,
  importAddresses,
  listAddresses,
  saveAddress,
} from "@/lib/server/addresses";
import { ADDRESS_CSV_TEMPLATE, parseAddressCsv } from "@/lib/shipping/csv";
import type { AddressInput, AddressKind, SavedAddress } from "@/lib/shipping/types";
import { addressGaps } from "@/lib/shipping/validate";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/addresses")({ component: AddressesPage });

function AddressesPage() {
  return (
    <AuthGate>
      <AppShell>
        <Addresses />
      </AppShell>
    </AuthGate>
  );
}

function Addresses() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["addresses"], queryFn: () => listAddresses() });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SavedAddress | null>(null);
  const [csvOpen, setCsvOpen] = useState(false);

  const refresh = () => qc.invalidateQueries({ queryKey: ["addresses"] });

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">{t("nav.addresses")}</p>
          <h1 className="mt-1 font-display text-3xl font-medium">{t("page.addresses")}</h1>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => setCsvOpen(true)}>
            {t("addr.import")}
          </Button>
          <Button
            type="button"
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            {t("addr.add")}
          </Button>
        </div>
      </div>

      {list.data && list.data.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-sm text-muted-foreground">
            {t("addr.empty")}
          </CardContent>
        </Card>
      ) : (
        <AddressRows
          rows={list.data ?? []}
          onEdit={(a) => {
            setEditing(a);
            setOpen(true);
          }}
          onDelete={async (id) => {
            await deleteAddress({ data: id });
            await refresh();
            await qc.invalidateQueries({ queryKey: ["desk-summary"] });
          }}
        />
      )}

      <AddressDialog
        open={open}
        onOpenChange={setOpen}
        initial={editing}
        onSaved={async () => {
          setOpen(false);
          await refresh();
          await qc.invalidateQueries({ queryKey: ["desk-summary"] });
        }}
      />
      <CsvDialog
        open={csvOpen}
        onOpenChange={setCsvOpen}
        onImported={async (n) => {
          setCsvOpen(false);
          toast.success(`Imported ${n} addresses`);
          await refresh();
          await qc.invalidateQueries({ queryKey: ["desk-summary"] });
        }}
      />
    </div>
  );
}

function AddressRows({
  rows,
  onEdit,
  onDelete,
}: {
  rows: SavedAddress[];
  onEdit: (row: SavedAddress) => void;
  onDelete: (id: number) => void;
}) {
  const { t } = useI18n();
  const ordered = [...rows].sort((a, b) => {
    const gap = addressGaps(b).length - addressGaps(a).length;
    if (gap) return gap;
    return (a.label || a.name).localeCompare(b.label || b.name);
  });
  const incomplete = ordered.filter((a) => addressGaps(a).length > 0).length;
  return (
    <div className="grid gap-2">
      <p className="text-xs text-muted-foreground">
        {incomplete
          ? `${incomplete} incomplete — name, street, city, two-letter state, and a five-digit ZIP are required.`
          : "Every saved address has name, street, city, state, and ZIP."}
      </p>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead className="border-b border-border bg-secondary/50 text-xs tracking-wide text-muted-foreground uppercase">
            <tr>
              <th className="px-3 py-2 font-medium">Label</th>
              <th className="px-3 py-2 font-medium">Use</th>
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Street</th>
              <th className="px-3 py-2 font-medium">City</th>
              <th className="px-3 py-2 font-medium">State</th>
              <th className="px-3 py-2 font-medium">ZIP</th>
              <th className="px-3 py-2 font-medium">Missing</th>
              <th className="px-3 py-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {ordered.map((a) => {
              const gaps = addressGaps(a);
              return (
                <tr key={a.id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2 font-medium">{a.label || a.name || "—"}</td>
                  <td className="px-3 py-2">
                    <Badge>{a.kind.replaceAll("_", " ")}</Badge>
                  </td>
                  <Cell value={a.name} missing={gaps.includes("name")} />
                  <Cell value={[a.street1, a.street2].filter(Boolean).join(", ")} missing={gaps.includes("street")} />
                  <Cell value={a.city} missing={gaps.includes("city")} />
                  <Cell value={a.state} missing={gaps.includes("state")} />
                  <Cell value={a.postalCode} missing={gaps.includes("ZIP")} />
                  <td className="px-3 py-2">
                    {gaps.length ? (
                      <Badge variant="warn">{gaps.join(", ")}</Badge>
                    ) : (
                      <Badge variant="paid">Complete</Badge>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => onEdit(a)}>
                        {t("addr.edit")}
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => onDelete(a.id)}>
                        {t("addr.delete")}
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Cell({ value, missing }: { value: string; missing: boolean }) {
  return (
    <td className={missing ? "px-3 py-2 text-warn" : "px-3 py-2"}>
      {value?.trim() ? value : "—"}
    </td>
  );
}

function AddressDialog({
  open,
  onOpenChange,
  initial,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  initial: SavedAddress | null;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<AddressKind>("both");
  const [address, setAddress] = useState<AddressInput>(EMPTY_ADDRESS);

  const reset = (row: SavedAddress | null) => {
    if (row) {
      setLabel(row.label ?? "");
      setKind(row.kind);
      setAddress({
        name: row.name,
        company: row.company,
        street1: row.street1,
        street2: row.street2,
        city: row.city,
        state: row.state,
        postalCode: row.postalCode,
        country: row.country,
        phone: row.phone,
        isResidential: row.isResidential,
      });
    } else {
      setLabel("");
      setKind("both");
      setAddress(EMPTY_ADDRESS);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (v) reset(initial);
        onOpenChange(v);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogTitle>{initial ? t("addr.edit") : t("addr.add")}</DialogTitle>
        <form
          className="mt-4 grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            await saveAddress({
              data: { id: initial?.id, label, kind, address },
            });
            onSaved();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="alabel">Label</Label>
              <Input id="alabel" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Warehouse" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="akind">Use as</Label>
              <Select id="akind" value={kind} onChange={(e) => setKind(e.target.value as AddressKind)}>
                <option value="both">From or to</option>
                <option value="ship_from">From only</option>
                <option value="ship_to">To only</option>
              </Select>
            </div>
          </div>
          <AddressFields idPrefix="book" value={address} onChange={setAddress} />
          <Button type="submit">{t("addr.save")}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CsvDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onImported: (n: number) => void;
}) {
  const [raw, setRaw] = useState(ADDRESS_CSV_TEMPLATE);
  const mut = useMutation({
    mutationFn: async () => {
      const parsed = parseAddressCsv(raw);
      if (parsed.rows.length === 0) {
        throw new Error(
          parsed.errors.map((e) => `Line ${e.line}: ${e.message}`).join(" ") || "Nothing to import.",
        );
      }
      if (parsed.errors.length) {
        toast.error(parsed.errors.map((e) => `Line ${e.line}: ${e.message}`).join(" "));
      }
      return importAddresses({ data: parsed.rows });
    },
    onSuccess: (res) => onImported(res.imported),
    onError: (err) => toast.error(err instanceof Error ? err.message : "Import failed"),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Import addresses</DialogTitle>
        <Textarea
          className="mt-4 min-h-40 font-mono text-xs"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
        />
        <Button className="mt-3" type="button" disabled={mut.isPending} onClick={() => mut.mutate()}>
          {mut.isPending ? "Importing…" : "Import"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
