import { COMPANY_NAME, COMPANY_SHORT } from "@/lib/brand";
import type { LabelPayload } from "./types";

export const LABEL_TEMPLATE_IDS = [
  "ups",
  "fedex",
  "usps",
  "stock",
  "classic",
  "brand",
  "split",
  "bold",
] as const;
export type LabelTemplateId = (typeof LABEL_TEMPLATE_IDS)[number];

export type LabelSettings = {
  template: LabelTemplateId;
  footer: string;
  showLogo: boolean;
  showFrom: boolean;
  showMaxicode: boolean;
};

export const DEFAULT_LABEL_SETTINGS: LabelSettings = {
  template: "stock",
  footer: `${COMPANY_NAME} · prepaid`,
  showLogo: true,
  showFrom: true,
  showMaxicode: true,
};

export const LABEL_TEMPLATE_META: {
  id: LabelTemplateId;
  name: string;
  blurb: string;
}[] = [
  {
    id: "ups",
    name: "UPS official",
    blurb: "UPS 4×6: service bar, ship-to, MaxiCode, routing code, then the tracking barcode.",
  },
  {
    id: "fedex",
    name: "FedEx official",
    blurb: "FedEx 4×6: service box, ship-to, tracking number, and barcode. No MaxiCode.",
  },
  {
    id: "usps",
    name: "USPS official",
    blurb: "USPS 4×6: service, postage box, ship-to, USPS tracking number, then the barcode.",
  },
  {
    id: "stock",
    name: "Standard carrier",
    blurb: "Generic 4×6. A purchased label still prints the carrier file when the account returns one.",
  },
  {
    id: "classic",
    name: "Classic 4×6",
    blurb: "Service on top, ship-to with MaxiCode, barcode, then ship-from.",
  },
  {
    id: "brand",
    name: "Parcelship brand",
    blurb: "Ink header with the Parcelship mark and company name. Large delivery address.",
  },
  {
    id: "split",
    name: "Parcelship split",
    blurb: "From and to in columns, like a paper waybill. Barcode across the middle.",
  },
  {
    id: "bold",
    name: "Bold service",
    blurb: "Oversized service name. Barcode low on the label for scanners.",
  },
];

export function normalizeLabelSettings(raw: Partial<LabelSettings> | null | undefined): LabelSettings {
  const template = LABEL_TEMPLATE_IDS.includes(raw?.template as LabelTemplateId)
    ? (raw!.template as LabelTemplateId)
    : DEFAULT_LABEL_SETTINGS.template;
  const footer = (raw?.footer ?? DEFAULT_LABEL_SETTINGS.footer).trim() || DEFAULT_LABEL_SETTINGS.footer;
  return {
    template,
    footer: footer.slice(0, 80),
    showLogo: raw?.showLogo !== false,
    showFrom: raw?.showFrom !== false,
    showMaxicode: raw?.showMaxicode !== false,
  };
}

export const SAMPLE_LABEL_PAYLOAD: LabelPayload = {
  trackingNumber: "1ZELS001030000017",
  serviceCode: "ground",
  serviceName: "UPS Ground",
  zone: 5,
  billableLb: 5,
  shipDate: "02 Sep 2026",
  maxicodeSeed: "1ZELS00103000001795014",
  source: "waybill",
  from: {
    name: "Shipping Desk",
    company: COMPANY_NAME,
    street1: "410 Terry Ave N",
    street2: "",
    city: "Seattle",
    state: "WA",
    postalCode: "98109",
    country: "US",
    phone: "2065550100",
    isResidential: false,
  },
  to: {
    name: "Ada Lovelace",
    company: "Analytical Engines",
    street1: "1 Infinite Loop",
    street2: "",
    city: "Cupertino",
    state: "CA",
    postalCode: "95014",
    country: "US",
    phone: "4085550199",
    isResidential: true,
  },
};

export { COMPANY_NAME, COMPANY_SHORT };
