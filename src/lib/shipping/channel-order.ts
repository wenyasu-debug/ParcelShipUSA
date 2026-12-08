import type { AddressInput } from "./types";
import { addressGaps, cleanAddress } from "./validate";

export type ChannelOrderDraft = {
  externalId: string;
  buyerName: string;
  email: string | null;
  ship: AddressInput;
  items: string;
  weightLb: number;
  lengthIn: number;
  widthIn: number;
  heightIn: number;
};

function str(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return "";
}

function num(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : Number(str(v));
  return Number.isFinite(n) ? n : fallback;
}

function field(obj: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = str(obj[key]);
    if (value) return value;
  }
  return "";
}

function asRecord(v: unknown): Record<string, unknown> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  return v as Record<string, unknown>;
}

export function channelOrderFromRecord(raw: Record<string, unknown>): ChannelOrderDraft {
  const ship = asRecord(raw.ship) ?? {};
  const externalId = field(raw, ["externalId", "external_id", "order_id", "orderId"]).slice(0, 64);
  if (!externalId) throw new Error("externalId is required.");
  const buyerName = field(raw, ["buyerName", "buyer_name", "buyer"]) || field(ship, ["name"]);
  const residentialRaw = raw.residential ?? raw.ship_residential ?? ship.residential ?? ship.isResidential;
  const residential =
    residentialRaw == null || residentialRaw === ""
      ? true
      : residentialRaw === true ||
        residentialRaw === 1 ||
        /^(1|true|yes|y)$/i.test(String(residentialRaw));
  const address: AddressInput = {
    name: field(ship, ["name"]) || field(raw, ["ship_name", "shipName"]) || buyerName,
    company: field(ship, ["company"]) || field(raw, ["ship_company", "company"]) || null,
    street1: field(ship, ["street1", "address1", "line1"]) || field(raw, ["ship_street1", "street1"]),
    street2: field(ship, ["street2", "address2", "line2"]) || field(raw, ["ship_street2", "street2"]) || null,
    city: field(ship, ["city"]) || field(raw, ["ship_city", "city"]),
    state: field(ship, ["state"]) || field(raw, ["ship_state", "state"]),
    postalCode:
      field(ship, ["postalCode", "postal", "zip"]) || field(raw, ["ship_postal", "postal", "zip"]),
    country: field(ship, ["country"]) || field(raw, ["country"]) || "US",
    phone: field(ship, ["phone"]) || field(raw, ["ship_phone", "phone"]) || null,
    isResidential: residential,
  };
  const gaps = addressGaps(address);
  if (gaps.length) throw new Error(`${externalId} ship-to is incomplete: ${gaps.join(", ")}.`);
  return {
    externalId,
    buyerName: (buyerName || address.name).slice(0, 80),
    email: field(raw, ["email"]) || null,
    ship: cleanAddress(address),
    items: (field(raw, ["items", "item_summary", "title"]) || "Merchandise").slice(0, 240),
    weightLb: Math.min(150, Math.max(0.1, num(raw.weightLb ?? raw.weight_lb, 1))),
    lengthIn: Math.max(1, num(raw.lengthIn ?? raw.length_in, 8)),
    widthIn: Math.max(1, num(raw.widthIn ?? raw.width_in, 6)),
    heightIn: Math.max(1, num(raw.heightIn ?? raw.height_in, 4)),
  };
}

export function channelOrdersFromBody(body: unknown): ChannelOrderDraft[] {
  const list = Array.isArray(body)
    ? body
    : asRecord(body) && Array.isArray((body as { orders?: unknown }).orders)
      ? (body as { orders: unknown[] }).orders
      : [body];
  if (list.length === 0) throw new Error("No orders in the payload.");
  if (list.length > 200) throw new Error("Send at most 200 orders at a time.");
  return list.map((item, i) => {
    const rec = asRecord(item);
    if (!rec) throw new Error(`Order ${i + 1} must be an object.`);
    return channelOrderFromRecord(rec);
  });
}
