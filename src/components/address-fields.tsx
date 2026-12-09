import type { ReactNode } from "react";
import { useI18n } from "@/lib/i18n";
import { US_STATES } from "@/lib/shipping/states";
import type { AddressInput } from "@/lib/shipping/types";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Select } from "./ui/select";
import { Checkbox } from "./ui/checkbox";

export function AddressFields({
  value,
  onChange,
  idPrefix,
}: {
  value: AddressInput;
  onChange: (next: AddressInput) => void;
  idPrefix: string;
}) {
  const { t } = useI18n();
  const set = (patch: Partial<AddressInput>) => onChange({ ...value, ...patch });
  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("form.name")} htmlFor={`${idPrefix}-name`}>
          <Input
            id={`${idPrefix}-name`}
            value={value.name}
            onChange={(e) => set({ name: e.target.value })}
            autoComplete="name"
            required
          />
        </Field>
        <Field label={t("form.company")} htmlFor={`${idPrefix}-company`}>
          <Input
            id={`${idPrefix}-company`}
            value={value.company ?? ""}
            onChange={(e) => set({ company: e.target.value })}
            autoComplete="organization"
          />
        </Field>
      </div>
      <Field label={t("form.street")} htmlFor={`${idPrefix}-street1`}>
        <Input
          id={`${idPrefix}-street1`}
          value={value.street1}
          onChange={(e) => set({ street1: e.target.value })}
          autoComplete="address-line1"
          required
        />
      </Field>
      <Field label={t("form.street2")} htmlFor={`${idPrefix}-street2`}>
        <Input
          id={`${idPrefix}-street2`}
          value={value.street2 ?? ""}
          onChange={(e) => set({ street2: e.target.value })}
          autoComplete="address-line2"
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-6">
        <div className="sm:col-span-3">
          <Field label={t("form.city")} htmlFor={`${idPrefix}-city`}>
            <Input
              id={`${idPrefix}-city`}
              value={value.city}
              onChange={(e) => set({ city: e.target.value })}
              autoComplete="address-level2"
              required
            />
          </Field>
        </div>
        <div className="sm:col-span-1">
          <Field label={t("form.state")} htmlFor={`${idPrefix}-state`}>
            <Select
              id={`${idPrefix}-state`}
              value={value.state}
              onChange={(e) => set({ state: e.target.value })}
              required
            >
              <option value="">—</option>
              {US_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label={t("form.zip")} htmlFor={`${idPrefix}-zip`}>
            <Input
              id={`${idPrefix}-zip`}
              value={value.postalCode}
              onChange={(e) => set({ postalCode: e.target.value.replace(/\D/g, "").slice(0, 5) })}
              inputMode="numeric"
              autoComplete="postal-code"
              required
            />
          </Field>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("form.phone")} htmlFor={`${idPrefix}-phone`}>
          <Input
            id={`${idPrefix}-phone`}
            value={value.phone ?? ""}
            onChange={(e) => set({ phone: e.target.value })}
            autoComplete="tel"
          />
        </Field>
        <label className="mt-6 flex h-11 items-center gap-2 text-sm">
          <Checkbox
            checked={Boolean(value.isResidential)}
            onChange={(e) => set({ isResidential: e.target.checked })}
          />
          {t("form.residential")}
        </label>
      </div>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

export const EMPTY_ADDRESS: AddressInput = {
  name: "",
  company: "",
  street1: "",
  street2: "",
  city: "",
  state: "",
  postalCode: "",
  country: "US",
  phone: "",
  isResidential: false,
};
