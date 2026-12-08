import { COMPANY_NAME } from "@/lib/brand";
import { channelOrderFromRecord, type ChannelOrderDraft } from "./channel-order";
import { addressGaps } from "./validate";
import type { AddressInput, AddressKind, PackageType, ServiceCode } from "./types";
import { SERVICE_CODES } from "./types";

export type CsvShipmentRow = {
  from: AddressInput;
  to: AddressInput;
  weightLb: number;
  lengthIn: number;
  widthIn: number;
  heightIn: number;
  packageType: PackageType;
  serviceCode: ServiceCode | null;
};

export type CsvParseError = { line: number; message: string };

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

function indexMap(header: string[]): Map<string, number> {
  const map = new Map<string, number>();
  header.forEach((h, i) => map.set(h.trim().toLowerCase().replace(/\s+/g, "_"), i));
  return map;
}

function cell(row: string[], idx: Map<string, number>, key: string): string {
  const i = idx.get(key);
  if (i == null) return "";
  return row[i] ?? "";
}

function num(raw: string, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function truthy(raw: string): boolean {
  return /^(1|true|yes|y)$/i.test(raw.trim());
}

function serviceOf(raw: string): ServiceCode | null {
  const v = raw.trim().toLowerCase().replace(/\s+/g, "_");
  if (!v) return null;
  const aliases: Record<string, ServiceCode> = {
    ground: "ground",
    "03": "ground",
    "3day": "3day",
    "3_day": "3day",
    "12": "3day",
    "2day": "2day",
    "2nd": "2day",
    "02": "2day",
    nda_saver: "nda_saver",
    saver: "nda_saver",
    "13": "nda_saver",
    nda: "nda",
    nextday: "nda",
    "01": "nda",
    nda_early: "nda_early",
    early: "nda_early",
    "14": "nda_early",
  };
  if (aliases[v]) return aliases[v];
  return (SERVICE_CODES as readonly string[]).includes(v) ? (v as ServiceCode) : null;
}

function pkgType(raw: string): PackageType {
  const v = raw.trim().toLowerCase();
  if (v === "ups_letter" || v === "letter") return "ups_letter";
  if (v === "ups_pak" || v === "pak") return "ups_pak";
  if (v === "ups_express_box" || v === "express_box") return "ups_express_box";
  return "customer_packaging";
}

function addr(row: string[], idx: Map<string, number>, prefix: string): AddressInput {
  return {
    name: cell(row, idx, `${prefix}_name`),
    company: cell(row, idx, `${prefix}_company`) || null,
    street1: cell(row, idx, `${prefix}_street1`),
    street2: cell(row, idx, `${prefix}_street2`) || null,
    city: cell(row, idx, `${prefix}_city`),
    state: cell(row, idx, `${prefix}_state`),
    postalCode: cell(row, idx, `${prefix}_postal`) || cell(row, idx, `${prefix}_zip`),
    country: "US",
    phone: cell(row, idx, `${prefix}_phone`) || null,
    isResidential: truthy(cell(row, idx, `${prefix}_residential`)),
  };
}

export function parseShipmentCsv(text: string): { rows: CsvShipmentRow[]; errors: CsvParseError[] } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return { rows: [], errors: [{ line: 1, message: "CSV needs a header and at least one row." }] };
  const idx = indexMap(splitCsvLine(lines[0]!));
  const rows: CsvShipmentRow[] = [];
  const errors: CsvParseError[] = [];
  lines.slice(1).forEach((line, i) => {
    const n = i + 2;
    try {
      const row = splitCsvLine(line);
      const from = addr(row, idx, "from");
      const to = addr(row, idx, "to");
      const fromGaps = addressGaps(from);
      const toGaps = addressGaps(to);
      if (fromGaps.length) throw new Error(`From address is incomplete: ${fromGaps.join(", ")}.`);
      if (toGaps.length) throw new Error(`To address is incomplete: ${toGaps.join(", ")}.`);
      rows.push({
        from,
        to,
        weightLb: Math.max(0.1, num(cell(row, idx, "weight_lb"), 1)),
        lengthIn: Math.max(1, num(cell(row, idx, "length_in"), 6)),
        widthIn: Math.max(1, num(cell(row, idx, "width_in"), 6)),
        heightIn: Math.max(1, num(cell(row, idx, "height_in"), 4)),
        packageType: pkgType(cell(row, idx, "package_type")),
        serviceCode: serviceOf(cell(row, idx, "service")),
      });
    } catch (err) {
      errors.push({ line: n, message: err instanceof Error ? err.message : "Could not parse row." });
    }
  });
  return { rows, errors };
}

function kindOf(raw: string): AddressKind {
  const v = raw.trim().toLowerCase();
  if (v === "ship_from" || v === "from") return "ship_from";
  if (v === "ship_to" || v === "to") return "ship_to";
  return "both";
}

export function parseAddressCsv(text: string): {
  rows: { label: string; kind: AddressKind; address: AddressInput }[];
  errors: CsvParseError[];
} {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return { rows: [], errors: [{ line: 1, message: "CSV needs a header and at least one row." }] };
  const idx = indexMap(splitCsvLine(lines[0]!));
  const rows: { label: string; kind: AddressKind; address: AddressInput }[] = [];
  const errors: CsvParseError[] = [];
  lines.slice(1).forEach((line, i) => {
    const n = i + 2;
    try {
      const row = splitCsvLine(line);
      const address: AddressInput = {
        name: cell(row, idx, "name"),
        company: cell(row, idx, "company") || null,
        street1: cell(row, idx, "street1"),
        street2: cell(row, idx, "street2") || null,
        city: cell(row, idx, "city"),
        state: cell(row, idx, "state"),
        postalCode: cell(row, idx, "postal") || cell(row, idx, "zip"),
        country: "US",
        phone: cell(row, idx, "phone") || null,
        isResidential: truthy(cell(row, idx, "residential")),
      };
      const gaps = addressGaps(address);
      if (gaps.length) throw new Error(`Address is incomplete: ${gaps.join(", ")}.`);
      rows.push({
        label: cell(row, idx, "label") || address.name,
        kind: kindOf(cell(row, idx, "kind")),
        address,
      });
    } catch (err) {
      errors.push({ line: n, message: err instanceof Error ? err.message : "Could not parse row." });
    }
  });
  return { rows, errors };
}

export const SHIPMENT_CSV_TEMPLATE = [
  "from_name,from_company,from_street1,from_street2,from_city,from_state,from_postal,from_phone,from_residential,to_name,to_company,to_street1,to_street2,to_city,to_state,to_postal,to_phone,to_residential,weight_lb,length_in,width_in,height_in,service",
  `Shipping Desk,${COMPANY_NAME},410 Terry Ave N,,Seattle,WA,98109,2065550100,false,Ada Lovelace,Analytical Engines,1 Infinite Loop,,Cupertino,CA,95014,4085550199,true,4.5,12,9,6,ground`,
  `Shipping Desk,${COMPANY_NAME},410 Terry Ave N,,Seattle,WA,98109,2065550100,false,Grace Hopper,COBOL Labs,200 Park Ave,,New York,NY,10166,2125550142,false,8,14,10,8,2day`,
].join("\n");

export const ADDRESS_CSV_TEMPLATE = [
  "label,kind,name,company,street1,street2,city,state,postal,phone,residential",
  `Warehouse,ship_from,Shipping Desk,${COMPANY_NAME},410 Terry Ave N,,Seattle,WA,98109,2065550100,false`,
  "Customer,ship_to,Ada Lovelace,Analytical Engines,1 Infinite Loop,,Cupertino,CA,95014,4085550199,true",
].join("\n");

export const CHANNEL_ORDER_CSV_TEMPLATE = [
  "external_id,buyer_name,email,ship_name,ship_company,ship_street1,ship_street2,ship_city,ship_state,ship_postal,ship_phone,residential,items,weight_lb,length_in,width_in,height_in",
  "AMZ-104821,Mina Chen,mina.chen@example.com,Mina Chen,,88 King St,Apt 4,San Francisco,CA,94107,4155550148,true,Canvas tote x 1,1.2,14,10,2",
  "AMZ-104822,Jonah Hale,jonah.hale@example.com,Jonah Hale,Hale Studio,200 Park Ave,,New York,NY,10166,2125550142,false,Desk lamp x 1,4.5,16,10,8",
].join("\n");

export function parseChannelOrderCsv(text: string): {
  rows: ChannelOrderDraft[];
  errors: CsvParseError[];
} {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { rows: [], errors: [{ line: 1, message: "CSV needs a header and at least one order." }] };
  }
  const idx = indexMap(splitCsvLine(lines[0]!));
  const rows: ChannelOrderDraft[] = [];
  const errors: CsvParseError[] = [];
  lines.slice(1).forEach((line, i) => {
    const n = i + 2;
    try {
      const cells = splitCsvLine(line);
      const rec: Record<string, string> = {};
      for (const [key, at] of idx) rec[key] = cells[at] ?? "";
      rows.push(channelOrderFromRecord(rec));
    } catch (err) {
      errors.push({ line: n, message: err instanceof Error ? err.message : "Could not parse row." });
    }
  });
  return { rows, errors };
}
