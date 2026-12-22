/**
 * EasyPost client. Rates and labels go through api.easypost.com.
 * A label is bought only after payment is verified.
 */
import {
  type AddressInput,
  type PackageInput,
  type RateQuote,
  type SimpleRateCode,
} from "./types";
import { billablePounds, simpleRateCodeFor, zoneForZips } from "./engine";
import type { UpsEnvironment } from "./ups";
import { COMPANY_NAME } from "@/lib/brand";

const API = "https://api.easypost.com/v2";

export type EasyPostCredentials = {
  apiKey: string;
  carrierAccountId: string | null;
  environment: UpsEnvironment;
};

export function easypostEnvironment(apiKey: string): UpsEnvironment {
  return apiKey.startsWith("EZAK") ? "production" : "sandbox";
}

export function isEasyPostKey(value: string): boolean {
  return /^EZ[A-Z]{2}/.test(value);
}

function authHeader(apiKey: string) {
  return `Basic ${btoa(`${apiKey}:`)}`;
}

function clip(value: string, max: number) {
  return value.trim().slice(0, max);
}

function addressBody(a: AddressInput, residential: boolean, companyFallback?: string) {
  const company = a.company?.trim() || companyFallback || "";
  return {
    name: clip(a.name, 50) || "Shipper",
    company: company ? clip(company, 50) : undefined,
    street1: clip(a.street1, 50),
    street2: a.street2?.trim() ? clip(a.street2, 50) : undefined,
    city: clip(a.city, 50),
    state: a.state.trim().toUpperCase(),
    zip: a.postalCode.trim(),
    country: (a.country ?? "US").toUpperCase(),
    phone: (a.phone ?? "").replace(/\D/g, "").slice(0, 15) || "4045550100",
    residential,
  };
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text().catch(() => "");
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { error: { message: text.slice(0, 240) } };
  }
}

function errorMessage(body: unknown, fallback: string): string {
  const o = body as { error?: { message?: string; code?: string; errors?: { message?: string }[] } };
  const nested = o.error?.errors?.map((e) => e.message).filter(Boolean).join(" ");
  const message = o.error?.message || nested;
  if (!message) return fallback;
  return o.error?.code ? `${message} (${o.error.code})` : message;
}

type EasyRate = {
  id?: string;
  carrier?: string;
  service?: string;
  rate?: string;
  list_rate?: string | null;
  retail_rate?: string | null;
  delivery_days?: number | null;
  est_delivery_days?: number | null;
  carrier_account_id?: string;
};

type EasyShipment = {
  id?: string;
  rates?: EasyRate[];
  tracking_code?: string | null;
  postage_label?: {
    label_url?: string | null;
    label_pdf_url?: string | null;
    label_file_type?: string | null;
  } | null;
  messages?: { carrier?: string; message?: string; type?: string }[];
};

function moneyCents(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(String(raw ?? "").replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 100);
}

function publishedRateCents(rate: EasyRate): number {
  return moneyCents(rate.list_rate) || moneyCents(rate.retail_rate) || moneyCents(rate.rate);
}

/** EasyPost carrier transit: `delivery_days`, then `est_delivery_days`. */
function carrierTransitDays(rate: EasyRate): number | null {
  const raw = rate.delivery_days ?? rate.est_delivery_days;
  const days = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(days) || days <= 0) return null;
  return Math.round(days);
}

function transitLabelFromDays(days: number | null): string {
  if (days == null) return "Not quoted";
  if (days === 1) return "1 day";
  return `${days} days`;
}

function carrierLabel(carrier: string): string {
  const known: Record<string, string> = {
    usps: "USPS",
    ups: "UPS",
    dhlexpress: "DHL Express",
    dhlecs: "DHL eCommerce",
  };
  return known[carrier.toLowerCase()] ?? carrier;
}

function serviceLabel(service: string): string {
  const spaced = service
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return spaced
    .replace(/\bGroundadvantage\b/i, "Ground Advantage")
    .replace(/\bNextdayair\b/i, "Next Day Air")
    .replace(/\b2nd Day Air\b/i, "2nd Day Air");
}

function quoteSlug(carrier: string, service: string): string {
  return `${carrier}:${service}`.toLowerCase();
}

function predefinedPackage(type: PackageInput["packageType"]): string | null {
  if (type === "ups_letter") return "UPSLetter";
  if (type === "ups_pak") return "Pak";
  if (type === "ups_express_box") return "SmallExpressBox";
  return null;
}

async function createShipment(
  creds: EasyPostCredentials,
  from: AddressInput,
  to: AddressInput,
  pkg: PackageInput,
): Promise<EasyShipment> {
  const ounces = Math.max(1, Math.round(pkg.weightLb * 16));
  const predefined = predefinedPackage(pkg.packageType);
  const body = {
    shipment: {
      to_address: addressBody(to, to.isResidential !== false),
      from_address: addressBody(from, from.isResidential === true, COMPANY_NAME),
      parcel: {
        length: String(pkg.lengthIn),
        width: String(pkg.widthIn),
        height: String(pkg.heightIn),
        weight: String(ounces),
        ...(predefined ? { predefined_package: predefined } : {}),
      },
      options: {
        label_format: "PNG",
        label_size: "4x6",
        currency: "USD",
        print_custom_1: COMPANY_NAME,
      },
    },
  };
  const res = await fetch(`${API}/shipments`, {
    method: "POST",
    headers: {
      Authorization: authHeader(creds.apiKey),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(body),
  });
  const json = (await readJson(res)) as EasyShipment & { error?: unknown };
  if (!res.ok) {
    throw new Error(errorMessage(json, `Carrier rating failed (${res.status}).`));
  }
  return json;
}

function noRateMessage(shipment: EasyShipment): string {
  const notes = (shipment.messages ?? [])
    .map((m) => [m.carrier, m.message].filter(Boolean).join(": "))
    .filter(Boolean)
    .slice(0, 3);
  return notes.length
    ? `No carrier rates returned. ${notes.join(" ")}`
    : "No carrier rates returned for this package.";
}

export async function shopEasyPostRates(args: {
  creds: EasyPostCredentials;
  from: AddressInput;
  to: AddressInput;
  pkg: PackageInput;
  markupPercent: number;
  simple?: boolean;
}): Promise<RateQuote[]> {
  const cube = args.simple ? simpleRateCodeFor(args.pkg) : null;
  if (args.simple && !cube) {
    throw new Error("Package is over 1,728 cu in — Simple Rate is not available.");
  }
  const shipment = await createShipment(args.creds, args.from, args.to, args.pkg);
  const rates = shipment.rates ?? [];
  if (!rates.length) throw new Error(noRateMessage(shipment));
  const zone = zoneForZips(args.from.postalCode, args.to.postalCode);
  const billableLb = billablePounds(args.pkg);
  const markup = Number.isFinite(args.markupPercent) ? Math.max(0, args.markupPercent) : 15;
  const best = new Map<string, EasyRate>();
  for (const rate of rates) {
    const carrier = String(rate.carrier ?? "").trim();
    const service = String(rate.service ?? "").trim();
    if (!carrier || !service || !rate.id) continue;
    if (carrier.toLowerCase().startsWith("fedex")) continue;
    const slug = quoteSlug(carrier, service);
    const account = moneyCents(rate.rate);
    const prev = best.get(slug);
    const prevAccount = prev ? moneyCents(prev.rate) : Number.POSITIVE_INFINITY;
    if (!prev || (account > 0 && account < prevAccount)) best.set(slug, rate);
  }
  if (!best.size) throw new Error(noRateMessage(shipment));
  const quotes: RateQuote[] = [...best.entries()].map(([slug, rate]) => {
    const account = moneyCents(rate.rate);
    const published = publishedRateCents(rate);
    const days = carrierTransitDays(rate);
    const markupCents = Math.round((account * markup) / 100);
    const carrier = carrierLabel(String(rate.carrier));
    const name = `${carrier} ${serviceLabel(String(rate.service))}`;
    return {
      serviceCode: slug,
      serviceName: name,
      carrier,
      transitDays: days ?? 0,
      transitLabel: transitLabelFromDays(days),
      zone,
      billableLb,
      wholesaleCents: account,
      fuelCents: 0,
      surchargeCents: 0,
      markupPercent: markup,
      markupCents,
      totalCents: account + markupCents,
      source: "ups",
      simpleRateCode: cube ?? undefined,
      publishedCents: published > account ? published : undefined,
      negotiatedCents: account,
    };
  });
  quotes.sort((a, b) => a.totalCents - b.totalCents || a.serviceName.localeCompare(b.serviceName));
  return quotes;
}

async function labelBase64(url: string, apiKey: string): Promise<string | null> {
  const headers = { Authorization: authHeader(apiKey) };
  let res = await fetch(url, { headers });
  if (!res.ok) res = await fetch(url);
  if (!res.ok) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function isPdf(b64: string | null): boolean {
  if (!b64) return false;
  return b64.startsWith("JVBERi");
}

async function easyPostShipment(apiKey: string, shipmentId: string): Promise<EasyShipment | null> {
  const res = await fetch(`${API}/shipments/${encodeURIComponent(shipmentId)}`, {
    headers: { Authorization: authHeader(apiKey), Accept: "application/json" },
  });
  if (!res.ok) return null;
  return (await readJson(res)) as EasyShipment;
}

async function easyPostPdfUrl(apiKey: string, shipmentId: string): Promise<string | null> {
  let shipment = await easyPostShipment(apiKey, shipmentId);
  let url = shipment?.postage_label?.label_pdf_url ?? "";
  const type = String(shipment?.postage_label?.label_file_type ?? "").toLowerCase();
  if (!url && type.includes("pdf")) url = shipment?.postage_label?.label_url ?? "";
  if (url) return url;
  const res = await fetch(`${API}/shipments/${encodeURIComponent(shipmentId)}/label?file_format=PDF`, {
    method: "GET",
    headers: {
      Authorization: authHeader(apiKey),
      Accept: "application/json",
    },
  });
  if (!res.ok) return null;
  shipment = (await readJson(res)) as EasyShipment;
  url = shipment.postage_label?.label_pdf_url ?? "";
  const nextType = String(shipment.postage_label?.label_file_type ?? "").toLowerCase();
  if (!url && nextType.includes("pdf")) url = shipment.postage_label?.label_url ?? "";
  return url || null;
}

/** Official EasyPost PDF for a shipment that was already bought. */
export async function fetchEasyPostLabelPdf(apiKey: string, shipmentId: string): Promise<string | null> {
  const url = await easyPostPdfUrl(apiKey, shipmentId);
  if (!url) return null;
  const pdf = await labelBase64(url, apiKey);
  return isPdf(pdf) ? pdf : null;
}

export async function buyEasyPostLabel(args: {
  creds: EasyPostCredentials;
  from: AddressInput;
  to: AddressInput;
  pkg: PackageInput;
  serviceCode: string;
  simpleRateCode?: SimpleRateCode | null;
}): Promise<{
  trackingNumber: string;
  shipmentId: string;
  labelImageBase64: string | null;
  labelImageFormat: "PNG" | "GIF" | null;
  labelPdfBase64: string | null;
}> {
  const shipment = await createShipment(args.creds, args.from, args.to, args.pkg);
  const wanted = args.serviceCode.toLowerCase();
  const match = (shipment.rates ?? []).find((rate) => {
    const slug = quoteSlug(String(rate.carrier ?? ""), String(rate.service ?? ""));
    return slug === wanted && Boolean(rate.id);
  });
  if (!match?.id || !shipment.id) {
    throw new Error(match ? "The carrier did not return a rate id." : noRateMessage(shipment));
  }
  const res = await fetch(`${API}/shipments/${shipment.id}/buy`, {
    method: "POST",
    headers: {
      Authorization: authHeader(args.creds.apiKey),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ rate: { id: match.id } }),
  });
  const bought = (await readJson(res)) as EasyShipment;
  if (!res.ok) throw new Error(errorMessage(bought, `Label purchase failed (${res.status}).`));
  const tracking = String(bought.tracking_code ?? "").trim();
  if (!tracking) throw new Error("The label was bought but no tracking number came back.");
  const shipmentId = String(bought.id ?? shipment.id);
  let current: EasyShipment | null = bought;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (current?.postage_label?.label_url || current?.postage_label?.label_pdf_url) break;
    if (attempt === 4) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
    current = (await easyPostShipment(args.creds.apiKey, shipmentId)) ?? current;
  }
  const label = current?.postage_label;
  const fileType = String(label?.label_file_type ?? "").toLowerCase();
  const imageUrl = label?.label_url && !fileType.includes("pdf") ? label.label_url : "";
  const image = imageUrl ? await labelBase64(imageUrl, args.creds.apiKey) : null;
  const imageIsPng = Boolean(image) && !isPdf(image) && !image!.startsWith("R0lGOD");
  const imageIsGif = Boolean(image) && image!.startsWith("R0lGOD");
  const pdf = await fetchEasyPostLabelPdf(args.creds.apiKey, shipmentId);
  return {
    trackingNumber: tracking,
    shipmentId,
    labelImageBase64: imageIsPng || imageIsGif ? image : null,
    labelImageFormat: imageIsGif ? "GIF" : imageIsPng ? "PNG" : null,
    labelPdfBase64: pdf,
  };
}

/** Ask the carrier to cancel a purchased label. refund_status is submitted, refunded, or rejected. */
export async function refundEasyPostShipment(apiKey: string, shipmentId: string): Promise<string> {
  const res = await fetch(`${API}/shipments/${encodeURIComponent(shipmentId)}/refund`, {
    method: "POST",
    headers: {
      Authorization: authHeader(apiKey),
      Accept: "application/json",
    },
  });
  const body = (await readJson(res)) as { refund_status?: string };
  if (!res.ok) {
    const message = errorMessage(body, `The carrier did not void this label (${res.status}).`);
    if (/already refunded|already been refunded|refunded/i.test(message)) return "refunded";
    throw new Error(message);
  }
  const status = String(body.refund_status ?? "submitted");
  if (status === "rejected") throw new Error("The carrier rejected the void.");
  return status;
}
