/**
 * UPS REST client (OAuth + Rating Shop + Ship).
 * Labels must only be requested after payment is verified.
 */
import {
  SERVICE_CODES,
  SERVICE_META,
  type AddressInput,
  type PackageInput,
  type PackageType,
  type ServiceCode,
  type SimpleRateCode,
} from "./types";
import { pricedQuote, zoneForZips, billablePounds, SIMPLE_RATE_LABEL, simpleRateCodeFor } from "./engine";
import type { RateQuote } from "./types";

export type UpsEnvironment = "sandbox" | "production";
export type UpsPickupType = "01" | "03" | "06";

export type UpsCredentials = {
  clientId: string;
  clientSecret: string;
  accountNumber: string;
  environment: UpsEnvironment;
  pickupType: UpsPickupType;
  negotiatedRates: boolean;
};

const PICKUP_META: Record<
  UpsPickupType,
  { description: string; classification: string; classificationName: string }
> = {
  "01": {
    description: "Daily Pickup",
    classification: "00",
    classificationName: "Rates Associated with Shipper Number",
  },
  "03": {
    description: "Customer Counter",
    classification: "04",
    classificationName: "Retail",
  },
  "06": {
    description: "One Time Pickup",
    classification: "00",
    classificationName: "Rates Associated with Shipper Number",
  },
};

export function normalizePickupType(value: string | null | undefined): UpsPickupType {
  if (value === "03" || value === "06") return value;
  return "01";
}

export type UpsShipResult = {
  trackingNumber: string;
  shipmentId: string;
  labelImageBase64: string | null;
  labelImageFormat: "GIF" | "PNG" | "ZPL" | null;
};

const PKG_CODE: Record<PackageType, string> = {
  customer_packaging: "02",
  ups_letter: "01",
  ups_pak: "04",
  ups_express_box: "21",
};

const CODE_BY_UPS: Record<string, ServiceCode> = Object.fromEntries(
  SERVICE_CODES.map((code) => [SERVICE_META[code].upsService, code]),
) as Record<string, ServiceCode>;

const HINTS: Record<string, string> = {
  "10400": "Send grant_type=client_credentials in the form body, not JSON.",
  "10401":
    "Re-copy Client ID and Secret from your app on developer.ups.com (clipboard icon, no extra spaces). The shipper number must be the 6-character UPS account on that app. Sandbox talks to UPS CIE; Production talks to live UPS — switch Environment if this ID belongs to the other host.",
  "10429": "UPS rate-limited this desk. Wait a minute and test again.",
  "120100": "The UPS account number does not match the shipper number bound to this app.",
  "250002":
    "OAuth succeeded, but this API product is not on the app (or the token is stale). On developer.ups.com open the app → Add Products → enable Rating and Shipping, wait a minute, then Test connection. Confirm Environment is Sandbox while testing CIE.",
  "250003": "This looks like a legacy access key. Create an OAuth app on developer.ups.com and paste Client ID + Secret.",
};

export class UpsHttpError extends Error {
  status: number;
  code: string | null;
  path: string;
  constructor(message: string, status: number, path: string, code: string | null = null) {
    super(message);
    this.name = "UpsHttpError";
    this.status = status;
    this.path = path;
    this.code = code;
  }
}

export function sanitizeCopied(value: string): string {
  return value.trim().replace(/^['"]+|['"]+$/g, "").trim();
}

export function normalizeAccountNumber(value: string): string {
  return sanitizeCopied(value).replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

function baseUrl(env: UpsEnvironment) {
  return env === "production" ? "https://onlinetools.ups.com" : "https://wwwcie.ups.com";
}

function envLabel(env: UpsEnvironment) {
  return env === "production" ? "Production" : "Sandbox";
}

function transId(): string {
  // UPS docs: transId length 32. A UUID with hyphens is 36.
  return crypto.randomUUID().replace(/-/g, "");
}

function clip(value: string, max: number) {
  return value.trim().slice(0, max);
}

function digits(raw: string | null | undefined, min = 0): string {
  const d = (raw ?? "").replace(/\D/g, "");
  if (d.length < min) return d;
  return d;
}

function phone(raw: string | null | undefined): string {
  const d = digits(raw, 0);
  if (d.length >= 10) return d.slice(0, 15);
  return "4045550100";
}

function extractUpsError(body: unknown): { code: string | null; message: string | null } {
  if (body == null) return { code: null, message: null };
  if (typeof body === "string") {
    const trimmed = body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return { code: null, message: trimmed.slice(0, 240) || null };
  }
  const o = body as {
    response?: { errors?: { message?: string; code?: string }[] };
    errors?: { message?: string; code?: string }[];
    error?: string;
    error_description?: string;
    message?: string;
  };
  const first = o.response?.errors?.[0] ?? o.errors?.[0];
  const code = first?.code ? String(first.code) : null;
  const message =
    first?.message ||
    o.error_description ||
    (typeof o.error === "string" ? o.error : null) ||
    (typeof o.message === "string" ? o.message : null);
  return { code, message: message ? String(message) : null };
}

export function formatUpsError(body: unknown, fallback: string, status?: number): { message: string; code: string | null } {
  const parsed = extractUpsError(body);
  const base = parsed.message || fallback;
  const withStatus = parsed.message ? base : status ? `${base} (${status})` : base;
  const withCode = parsed.code && !withStatus.includes(parsed.code) ? `UPS ${parsed.code}: ${withStatus}` : withStatus;
  const hint = parsed.code ? HINTS[parsed.code] : undefined;
  const extra =
    !hint && /clientid is invalid/i.test(withCode) ? HINTS["10401"] : hint;
  return {
    code: parsed.code,
    message: extra ? `${withCode} — ${extra}` : withCode,
  };
}

function asArray<T>(v: T | T[] | undefined | null): T[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

function moneyCents(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(String(raw ?? "").replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

function addrBlock(a: AddressInput, residential?: boolean) {
  const line = [a.street1, a.street2].filter((s): s is string => Boolean(s && s.trim())).map((s) => clip(s, 35));
  return {
    Name: clip(a.company?.trim() || a.name, 35),
    AttentionName: clip(a.name, 35),
    Phone: { Number: phone(a.phone) },
    Address: {
      AddressLine: line.length === 1 ? line[0] : line,
      City: clip(a.city, 30),
      StateProvinceCode: a.state.toUpperCase(),
      PostalCode: a.postalCode.replace(/\D/g, "").slice(0, 5),
      CountryCode: (a.country ?? "US").toUpperCase(),
      ...(residential ? { ResidentialAddressIndicator: "Y" } : {}),
    },
  };
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text().catch(() => "");
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text.slice(0, 400);
  }
}

function commonHeaders(accountNumber: string, extra: Record<string, string> = {}) {
  return {
    transId: transId(),
    transactionSrc: "ParcelshipUSA",
    Accept: "application/json",
    "x-merchant-id": accountNumber,
    ...extra,
  };
}

async function fetchTokenAt(
  env: UpsEnvironment,
  creds: UpsCredentials,
): Promise<{ token: string; expiresIn: number }> {
  const url = `${baseUrl(env)}/security/v1/oauth/token`;
  const basic = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString("base64");
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: commonHeaders(creds.accountNumber, {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      }),
      body: "grant_type=client_credentials",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    const why = err instanceof Error ? err.message : "network error";
    throw new UpsHttpError(
      `Could not reach UPS ${envLabel(env)} (${why}).`,
      0,
      "/security/v1/oauth/token",
    );
  }
  const json = await readBody(res);
  const parsed = json as { access_token?: string; expires_in?: string | number };
  if (!res.ok || !parsed.access_token) {
    const formatted = formatUpsError(json, `UPS OAuth failed on ${envLabel(env)}`, res.status);
    throw new UpsHttpError(formatted.message, res.status, "/security/v1/oauth/token", formatted.code);
  }
  const expiresIn = Number(parsed.expires_in ?? 14399);
  return { token: parsed.access_token, expiresIn: Number.isFinite(expiresIn) ? expiresIn : 14399 };
}

export async function fetchUpsToken(creds: UpsCredentials): Promise<{ token: string; expiresIn: number }> {
  try {
    return await fetchTokenAt(creds.environment, creds);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    const code = err instanceof UpsHttpError ? err.code : null;
    const looksInvalid = code === "10401" || /clientid is invalid|invalid_client/i.test(msg);
    if (!looksInvalid) throw err;
    const other: UpsEnvironment = creds.environment === "sandbox" ? "production" : "sandbox";
    try {
      await fetchTokenAt(other, creds);
    } catch {
      throw err;
    }
    throw new UpsHttpError(
      `These credentials work on ${envLabel(other)}, not ${envLabel(creds.environment)}. Switch Environment to ${envLabel(other)} and save again.`,
      401,
      "/security/v1/oauth/token",
      "10401",
    );
  }
}

async function upsFetch<T>(
  creds: UpsCredentials,
  token: string,
  path: string,
  body: unknown,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${baseUrl(creds.environment)}${path}`, {
      method: "POST",
      headers: commonHeaders(creds.accountNumber, {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      }),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25_000),
    });
  } catch (err) {
    const why = err instanceof Error ? err.message : "network error";
    throw new UpsHttpError(`Could not reach UPS (${why}) at ${path}.`, 0, path);
  }
  const json = await readBody(res);
  if (!res.ok) {
    const formatted = formatUpsError(json, `UPS request failed at ${path}`, res.status);
    throw new UpsHttpError(formatted.message, res.status, path, formatted.code);
  }
  return json as T;
}

function packageNode(pkg: PackageInput) {
  return {
    PackagingType: { Code: PKG_CODE[pkg.packageType] ?? "02", Description: "Package" },
    Dimensions: {
      UnitOfMeasurement: { Code: "IN", Description: "Inches" },
      Length: String(Math.max(1, Math.round(pkg.lengthIn))),
      Width: String(Math.max(1, Math.round(pkg.widthIn))),
      Height: String(Math.max(1, Math.round(pkg.heightIn))),
    },
    PackageWeight: {
      UnitOfMeasurement: { Code: "LBS", Description: "Pounds" },
      Weight: Math.max(0.1, pkg.weightLb).toFixed(1),
    },
  };
}

function ratePayload(
  creds: UpsCredentials,
  from: AddressInput,
  to: AddressInput,
  pkg: PackageInput,
  option: "Shop" | "Shoptimeintransit" | "Rate",
) {
  const shipper = addrBlock(from, false);
  const pickup = PICKUP_META[normalizePickupType(creds.pickupType)];
  return {
    RateRequest: {
      Request: {
        RequestOption: option,
        TransactionReference: { CustomerContext: "waybill-rate" },
      },
      PickupType: { Code: creds.pickupType, Description: pickup.description },
      CustomerClassification: {
        Code: pickup.classification,
        Description: pickup.classificationName,
      },
      Shipment: {
        Shipper: {
          ...shipper,
          ShipperNumber: creds.accountNumber,
        },
        ShipTo: addrBlock(to, Boolean(to.isResidential)),
        ShipFrom: shipper,
        PaymentDetails: {
          ShipmentCharge: {
            Type: "01",
            BillShipper: { AccountNumber: creds.accountNumber },
          },
        },
        ...(creds.negotiatedRates
          ? { ShipmentRatingOptions: { NegotiatedRatesIndicator: "Y" } }
          : {}),
        Package: packageNode(pkg),
      },
    },
  };
}

function chargeCents(node: unknown): number {
  if (node == null) return 0;
  if (Array.isArray(node)) return chargeCents(node[0]);
  if (typeof node === "object") {
    const o = node as Record<string, unknown>;
    if (o.MonetaryValue != null) return moneyCents(o.MonetaryValue);
    const nested = o.TotalCharge ?? o.TotalCharges ?? o.TotalChargesWithTaxes ?? o.GrandTotal;
    if (nested != null) return chargeCents(nested);
  }
  return moneyCents(node);
}

function negotiatedCentsFromRow(row: Record<string, unknown>): number {
  const nrc = row.NegotiatedRateCharges;
  if (nrc && typeof nrc === "object") {
    const o = nrc as Record<string, unknown>;
    const v =
      chargeCents(o.TotalCharge) ||
      chargeCents(o.TotalCharges) ||
      chargeCents(o.TotalChargesWithTaxes);
    if (v > 0) return v;
  }
  const nr = row.NegotiatedRates;
  if (nr && typeof nr === "object") {
    const net = (nr as Record<string, unknown>).NetSummaryCharges;
    const v = chargeCents(net);
    if (v > 0) return v;
  }
  return 0;
}

function quotesFromRated(
  json: Record<string, unknown>,
  fromPostal: string,
  toPostal: string,
  pkg: PackageInput,
  markupPercent: number,
  simpleRateCode?: SimpleRateCode,
): RateQuote[] {
  const rateResponse = (json as { RateResponse?: { RatedShipment?: unknown } }).RateResponse;
  const rated = asArray(rateResponse?.RatedShipment as Record<string, unknown>[] | undefined);
  const zone = zoneForZips(fromPostal, toPostal);
  const fallbackBillable = billablePounds(pkg);
  const quotes: RateQuote[] = [];
  for (const row of rated) {
    const svc = String((row.Service as { Code?: string } | undefined)?.Code ?? "");
    const serviceCode = CODE_BY_UPS[svc];
    if (!serviceCode) continue;
    const published =
      chargeCents(row.TotalCharges) ||
      chargeCents(row.TotalCharge) ||
      moneyCents((row.TransportationCharges as { MonetaryValue?: string } | undefined)?.MonetaryValue) +
        moneyCents((row.ServiceOptionsCharges as { MonetaryValue?: string } | undefined)?.MonetaryValue);
    const negotiated = negotiatedCentsFromRow(row);
    const wholesale = negotiated > 0 ? negotiated : published;
    const billedRaw = Number((row.BillingWeight as { Weight?: string } | undefined)?.Weight);
    const billableLb = Number.isFinite(billedRaw) && billedRaw > 0 ? billedRaw : fallbackBillable;
    const tnt = row.TimeInTransit as
      | { ServiceSummary?: { EstimatedArrival?: { BusinessDaysInTransit?: string } } }
      | undefined;
    const days = Number(tnt?.ServiceSummary?.EstimatedArrival?.BusinessDaysInTransit);
    quotes.push(
      pricedQuote({
        serviceCode,
        wholesaleCents: wholesale,
        fuelCents: 0,
        surchargeCents: 0,
        zone,
        billableLb,
        transitDays: Number.isFinite(days) && days > 0 ? days : SERVICE_META[serviceCode].transitDays,
        markupPercent,
        source: "ups",
        simpleRateCode,
        publishedCents: published > 0 ? published : undefined,
        negotiatedCents: negotiated > 0 ? negotiated : undefined,
      }),
    );
  }
  quotes.sort((a, b) => SERVICE_CODES.indexOf(a.serviceCode as (typeof SERVICE_CODES)[number]) - SERVICE_CODES.indexOf(b.serviceCode as (typeof SERVICE_CODES)[number]));
  return quotes;
}

export async function shopUpsRates(args: {
  creds: UpsCredentials;
  token: string;
  from: AddressInput;
  to: AddressInput;
  pkg: PackageInput;
  markupPercent: number;
}): Promise<RateQuote[]> {
  const { creds, token, from, to, pkg, markupPercent } = args;
  const payloadShopTnt = ratePayload(creds, from, to, pkg, "Shoptimeintransit");
  const payloadShop = ratePayload(creds, from, to, pkg, "Shop");

  let json: Record<string, unknown>;
  try {
    json = await upsFetch(creds, token, "/api/rating/v2409/shop", payloadShopTnt);
  } catch (first) {
    try {
      json = await upsFetch(creds, token, "/api/rating/v2409/shop", payloadShop);
    } catch (second) {
      const versionMiss =
        second instanceof UpsHttpError && (second.status === 404 || second.status === 405);
      if (!versionMiss) throw second;
      json = await upsFetch(creds, token, "/api/rating/v1/shop", payloadShop);
    }
    void first;
  }

  const quotes = quotesFromRated(json, from.postalCode, to.postalCode, pkg, markupPercent);
  if (quotes.length === 0) throw new Error("UPS shop returned no matching services.");
  return quotes;
}

const SIMPLE_RATE_PATHS = [
  "/api/rating/v2409/simple-rate",
  "/api/rating/v2409/SimpleRate",
  "/api/rating/v1/simple-rate",
];

const SIMPLE_RATE_SERVICES: ServiceCode[] = ["ground", "3day", "2day", "nda_saver"];

function simpleRatePayload(
  creds: UpsCredentials,
  from: AddressInput,
  to: AddressInput,
  pkg: PackageInput,
  box: SimpleRateCode,
  serviceCode?: ServiceCode,
) {
  const base = ratePayload(creds, from, to, pkg, serviceCode ? "Rate" : "Shop");
  const shipment = base.RateRequest.Shipment as Record<string, unknown>;
  shipment.Package = {
    ...packageNode(pkg),
    SimpleRate: { Code: box, Description: SIMPLE_RATE_LABEL[box] },
  };
  if (serviceCode) {
    shipment.Service = {
      Code: SERVICE_META[serviceCode].upsService,
      Description: SERVICE_META[serviceCode].name,
    };
  }
  return base;
}

export async function shopUpsSimpleRates(args: {
  creds: UpsCredentials;
  token: string;
  from: AddressInput;
  to: AddressInput;
  pkg: PackageInput;
  markupPercent: number;
}): Promise<RateQuote[]> {
  const { creds, token, from, to, pkg, markupPercent } = args;
  const box = simpleRateCodeFor(pkg);
  if (!box) {
    throw new Error(
      "Simple Rate only covers boxes up to 1,728 cubic inches (12×12×12). Use Get pkg rate for this package.",
    );
  }

  const shopBody = simpleRatePayload(creds, from, to, pkg, box);
  let lastErr: unknown = null;
  for (const path of SIMPLE_RATE_PATHS) {
    try {
      const json = await upsFetch<Record<string, unknown>>(creds, token, path, shopBody);
      const quotes = quotesFromRated(json, from.postalCode, to.postalCode, pkg, markupPercent, box);
      if (quotes.length > 0) return quotes;
    } catch (err) {
      lastErr = err;
      if (err instanceof UpsHttpError && (err.status === 404 || err.status === 405)) continue;
    }
  }

  const collected: RateQuote[] = [];
  for (const service of SIMPLE_RATE_SERVICES) {
    const body = simpleRatePayload(creds, from, to, pkg, box, service);
    for (const path of ["/api/rating/v2409/Rate", "/api/rating/v1/rate", ...SIMPLE_RATE_PATHS]) {
      try {
        const json = await upsFetch<Record<string, unknown>>(creds, token, path, body);
        const quotes = quotesFromRated(json, from.postalCode, to.postalCode, pkg, markupPercent, box);
        collected.push(...quotes);
        break;
      } catch (err) {
        lastErr = err;
      }
    }
  }
  const seen = new Set<string>();
  const unique = collected.filter((q) => {
    if (seen.has(q.serviceCode)) return false;
    seen.add(q.serviceCode);
    return true;
  });
  unique.sort((a, b) => SERVICE_CODES.indexOf(a.serviceCode as (typeof SERVICE_CODES)[number]) - SERVICE_CODES.indexOf(b.serviceCode as (typeof SERVICE_CODES)[number]));
  if (unique.length > 0) return unique;
  if (lastErr instanceof Error) throw lastErr;
  throw new Error("UPS Simple Rate returned no services for this box.");
}

export async function createUpsShipment(args: {
  creds: UpsCredentials;
  token: string;
  from: AddressInput;
  to: AddressInput;
  pkg: PackageInput;
  serviceCode: ServiceCode;
  simpleRateCode?: SimpleRateCode | null;
}): Promise<UpsShipResult> {
  const { creds, token, from, to, pkg, serviceCode, simpleRateCode } = args;
  const shipper = addrBlock(from, false);
  const payload = {
    ShipmentRequest: {
      Request: {
        RequestOption: "nonvalidate",
        SubVersion: "2409",
        TransactionReference: { CustomerContext: "waybill-ship" },
      },
      Shipment: {
        Description: "ELS shipment",
        Shipper: {
          ...shipper,
          ShipperNumber: creds.accountNumber,
        },
        ShipTo: addrBlock(to, Boolean(to.isResidential)),
        ShipFrom: shipper,
        PaymentInformation: {
          ShipmentCharge: {
            Type: "01",
            BillShipper: { AccountNumber: creds.accountNumber },
          },
        },
        Service: {
          Code: SERVICE_META[serviceCode].upsService,
          Description: SERVICE_META[serviceCode].name,
        },
        Package: {
          Description: "Parcel",
          Packaging: { Code: PKG_CODE[pkg.packageType] ?? "02", Description: "Package" },
          ...(simpleRateCode
            ? { SimpleRate: { Code: simpleRateCode, Description: SIMPLE_RATE_LABEL[simpleRateCode] } }
            : {}),
          Dimensions: {
            UnitOfMeasurement: { Code: "IN", Description: "Inches" },
            Length: String(Math.max(1, Math.round(pkg.lengthIn))),
            Width: String(Math.max(1, Math.round(pkg.widthIn))),
            Height: String(Math.max(1, Math.round(pkg.heightIn))),
          },
          PackageWeight: {
            UnitOfMeasurement: { Code: "LBS", Description: "Pounds" },
            Weight: Math.max(0.1, pkg.weightLb).toFixed(1),
          },
        },
        LabelSpecification: {
          LabelImageFormat: { Code: "GIF", Description: "GIF" },
          HTTPUserAgent: "Mozilla/4.5",
          LabelStockSize: { Height: "6", Width: "4" },
        },
      },
    },
  };

  let json: Record<string, unknown>;
  try {
    json = await upsFetch(creds, token, "/api/shipments/v2409/ship", payload);
  } catch (err) {
    const versionMiss = err instanceof UpsHttpError && (err.status === 404 || err.status === 405);
    if (!versionMiss) throw err;
    json = await upsFetch(creds, token, "/api/shipments/v1/ship", payload);
  }

  const results = (json as { ShipmentResponse?: { ShipmentResults?: Record<string, unknown> } })
    .ShipmentResponse?.ShipmentResults;
  if (!results) throw new Error("UPS did not return shipment results.");
  const pkgResults = asArray(results.PackageResults as Record<string, unknown>[] | undefined)[0];
  const tracking =
    String(pkgResults?.TrackingNumber ?? results.ShipmentIdentificationNumber ?? "").replace(/\s+/g, "");
  if (!tracking) throw new Error("UPS did not return a tracking number.");
  const label = pkgResults?.ShippingLabel as { GraphicImage?: string; ImageFormat?: { Code?: string } } | undefined;
  const formatRaw = String(label?.ImageFormat?.Code ?? "GIF").toUpperCase();
  const format = formatRaw === "PNG" || formatRaw === "ZPL" || formatRaw === "GIF" ? formatRaw : "GIF";
  return {
    trackingNumber: tracking,
    shipmentId: String(results.ShipmentIdentificationNumber ?? tracking),
    labelImageBase64: label?.GraphicImage ? String(label.GraphicImage).replace(/\s+/g, "") : null,
    labelImageFormat: label?.GraphicImage ? format : null,
  };
}
