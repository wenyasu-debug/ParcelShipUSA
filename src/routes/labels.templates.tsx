import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { LabelSheet } from "@/components/label-sheet";
import { RequireRole } from "@/components/require-role";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getLabelSettings, saveLabelSettings } from "@/lib/server/label-settings";
import type { LabelPayload } from "@/lib/shipping/types";
import {
  DEFAULT_LABEL_SETTINGS,
  LABEL_TEMPLATE_META,
  SAMPLE_LABEL_PAYLOAD,
  type LabelSettings,
  type LabelTemplateId,
} from "@/lib/shipping/label-templates";
import { cn } from "@/lib/cn";

function sampleFor(id: LabelTemplateId): LabelPayload {
  if (id === "fedex") {
    return {
      ...SAMPLE_LABEL_PAYLOAD,
      serviceName: "FedEx Ground",
      serviceCode: "fedex:ground",
      trackingNumber: "794612345678",
    };
  }
  if (id === "usps") {
    return {
      ...SAMPLE_LABEL_PAYLOAD,
      serviceName: "USPS Ground Advantage",
      serviceCode: "usps:groundadvantage",
      trackingNumber: "9400111899223344556677",
    };
  }
  return SAMPLE_LABEL_PAYLOAD;
}

export const Route = createFileRoute("/labels/templates")({ component: TemplatesPage });

function TemplatesPage() {
  return (
    <RequireRole permission="templates" fallback="/labels">
      <Studio />
    </RequireRole>
  );
}

function Studio() {
  const qc = useQueryClient();
  const saved = useQuery({ queryKey: ["label-settings"], queryFn: () => getLabelSettings() });
  const [draft, setDraft] = useState<LabelSettings>(DEFAULT_LABEL_SETTINGS);

  useEffect(() => {
    if (saved.data) setDraft(saved.data);
  }, [saved.data]);

  const mut = useMutation({
    mutationFn: () => saveLabelSettings({ data: draft }),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ["label-settings"] });
      setDraft(res);
      toast.success("Label template saved");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not save"),
  });

  function patch(partial: Partial<LabelSettings>) {
    setDraft((d) => ({ ...d, ...partial }));
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="grid min-w-0 gap-6">
        <div>
          <p className="text-xs tracking-[0.2em] uppercase text-muted-foreground">Operator</p>
          <h1 className="mt-1 font-display text-3xl font-medium">Label templates</h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Choose the official UPS, FedEx, or USPS 4×6 layout. A purchased label still prints the carrier’s own file when the account returns one.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {LABEL_TEMPLATE_META.map((t) => {
            const active = draft.template === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => patch({ template: t.id as LabelTemplateId })}
                className={cn(
                  "rounded-lg border px-4 py-3 text-left transition-colors",
                  active ? "border-ink bg-secondary" : "border-border bg-card hover:border-ink/40",
                )}
              >
                <div className="text-sm font-medium">{t.name}</div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t.blurb}</p>
              </button>
            );
          })}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Chrome</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={draft.showLogo}
                onChange={(e) => patch({ showLogo: e.target.checked })}
              />
              Parcelship mark
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={draft.showFrom}
                onChange={(e) => patch({ showFrom: e.target.checked })}
              />
              Ship-from address
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={draft.showMaxicode}
                onChange={(e) => patch({ showMaxicode: e.target.checked })}
              />
              MaxiCode
            </label>
            <div className="grid gap-1.5">
              <Label htmlFor="footer">Footer</Label>
              <Input
                id="footer"
                value={draft.footer}
                maxLength={80}
                onChange={(e) => patch({ footer: e.target.value })}
              />
            </div>
            <Button type="button" onClick={() => mut.mutate()} disabled={mut.isPending}>
              {mut.isPending ? "Saving…" : "Save template"}
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="lg:sticky lg:top-8">
        <p className="mb-3 text-xs tracking-[0.16em] uppercase text-muted-foreground">Live 4×6</p>
        <LabelSheet payload={sampleFor(draft.template)} settings={draft} />
      </div>
    </div>
  );
}
