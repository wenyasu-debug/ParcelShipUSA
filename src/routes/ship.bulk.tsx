import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { parseShipmentCsv, SHIPMENT_CSV_TEMPLATE } from "@/lib/shipping/csv";
import { importQuotedShipments } from "@/lib/server/shipments";
import type { CsvShipmentRow } from "@/lib/shipping/csv";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/ship/bulk")({ component: Bulk });

function Bulk() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [raw, setRaw] = useState("");
  const [parsed, setParsed] = useState<CsvShipmentRow[] | null>(null);
  const [errors, setErrors] = useState<{ line: number; message: string }[]>([]);
  const [drag, setDrag] = useState(false);

  const importMut = useMutation({
    mutationFn: () => {
      if (!parsed?.length) throw new Error("Nothing to import");
      return importQuotedShipments({
        data: parsed.map((row) => ({
          from: row.from,
          to: row.to,
          package: {
            weightLb: row.weightLb,
            lengthIn: row.lengthIn,
            widthIn: row.widthIn,
            heightIn: row.heightIn,
            packageType: row.packageType,
          },
          serviceCode: row.serviceCode ?? "ground",
        })),
      });
    },
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ["cart"] });
      await qc.invalidateQueries({ queryKey: ["desk-summary"] });
      toast.success(`${res.created} shipments rated and added to cart`);
      void navigate({ to: "/cart" });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Import failed"),
  });

  function runParse(text: string) {
    const result = parseShipmentCsv(text);
    setParsed(result.rows);
    setErrors(result.errors);
  }

  async function takeFile(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    setRaw(text);
    runParse(text);
  }

  return (
    <div className="grid gap-6">
      <div>
        <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">{t("nav.bulk")}</p>
        <h1 className="mt-1 font-display text-3xl font-medium">{t("page.bulk")}</h1>
        <p className="mt-1 max-w-xl text-sm text-muted-foreground">
          Paste or drop a CSV. Each row is rated at your account price and placed in the cart.
          One card payment covers the whole batch — labels stay locked until that payment
          verifies.
        </p>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle>CSV</CardTitle>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setRaw(SHIPMENT_CSV_TEMPLATE);
                runParse(SHIPMENT_CSV_TEMPLATE);
              }}
            >
              Load sample
            </Button>
            <Button asChild variant="ghost" size="sm">
              <a
                href={`data:text/csv;charset=utf-8,${encodeURIComponent(SHIPMENT_CSV_TEMPLATE)}`}
                download="parcelship-shipments.csv"
              >
                Download template
              </a>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              void takeFile(e.dataTransfer.files[0]);
            }}
            className={`flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center text-sm ${
              drag ? "border-ink bg-secondary" : "border-border bg-background"
            }`}
          >
            <span className="text-muted-foreground">Drop a CSV here, or choose a file</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                void takeFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          <Textarea
            value={raw}
            onChange={(e) => {
              setRaw(e.target.value);
              setParsed(null);
            }}
            placeholder="from_name,from_street1,..."
            className="min-h-40 font-mono text-xs"
          />
          <Button type="button" variant="secondary" onClick={() => runParse(raw)} disabled={!raw.trim()}>
            Preview rows
          </Button>
        </CardContent>
      </Card>

      {errors.length > 0 ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/8 px-4 py-3 text-sm text-destructive">
          {errors.slice(0, 8).map((err) => (
            <div key={`${err.line}-${err.message}`}>
              Line {err.line}: {err.message}
            </div>
          ))}
        </div>
      ) : null}

      {parsed && parsed.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{parsed.length} ready to rate</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="text-xs tracking-wide uppercase text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">To</th>
                    <th className="py-2 pr-3">From</th>
                    <th className="py-2 pr-3">Weight</th>
                    <th className="py-2">Service</th>
                  </tr>
                </thead>
                <tbody>
                  {parsed.slice(0, 25).map((row, i) => (
                    <tr key={i} className="border-t border-border">
                      <td className="py-2 pr-3">
                        {row.to.name}, {row.to.city} {row.to.state}
                      </td>
                      <td className="py-2 pr-3">
                        {row.from.city} {row.from.state}
                      </td>
                      <td className="py-2 pr-3 tabular-nums">{row.weightLb} lb</td>
                      <td className="py-2">{row.serviceCode ?? "ground"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {parsed.length > 25 ? (
              <p className="text-xs text-muted-foreground">Showing 25 of {parsed.length}.</p>
            ) : null}
            <Button
              type="button"
              size="lg"
              disabled={importMut.isPending}
              onClick={() => importMut.mutate()}
            >
              {importMut.isPending ? "Rating…" : `Rate ${parsed.length} and add to cart`}
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
