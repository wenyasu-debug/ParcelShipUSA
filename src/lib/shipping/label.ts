import { SERVICE_META, type AddressInput, type LabelPayload, type ServiceCode } from "./types";

const CODE128_B_START = 104;
const CODE128_STOP = 106;
const PATTERNS = [
  "11011001100","11001101100","11001100110","10010011000","10010001100",
  "10001001100","10011001000","10011000100","10001100100","11001001000",
  "11001000100","11000100100","10110011100","10011011100","10011001110",
  "10111001100","10011101100","10011100110","11001110010","11001011100",
  "11001001110","11011100100","11001110100","11101101110","11101001100",
  "11100101100","11100100110","11101100100","11100110100","11100110010",
  "11011011000","11011000110","11000110110","10100011000","10001011000",
  "10001000110","10110001000","10001101000","10001100010","11010001000",
  "11000101000","11000100010","10110111000","10110001110","10001101110",
  "10111011000","10111000110","10001110110","11101110110","11010001110",
  "11000101110","11011101000","11011100010","11011101110","11101011000",
  "11101000110","11100010110","11101101000","11101100010","11100011010",
  "11101111010","11001000010","11110001010","10100110000","10100001100",
  "10010110000","10010000110","10000101100","10000100110","10110010000",
  "10110000100","10011010000","10011000010","10000110100","10000110010",
  "11000010010","11001010000","11110111010","11000010100","10001111010",
  "10100111100","10010111100","10010011110","10111100100","10011110100",
  "10011110010","11110100100","11110010100","11110010010","11011011110",
  "11011110110","11110110110","10101111000","10100011110","10001011110",
  "10111101000","10111100010","11110101000","11110100010","10111011110",
  "10111101110","11101011110","11110101110","11010000100","11010010000",
  "11010011100","11000111010",
];

function code128Bits(text: string): string {
  const values: number[] = [CODE128_B_START];
  for (const ch of text) {
    const code = ch.charCodeAt(0) - 32;
    values.push(code >= 0 && code <= 94 ? code : 16);
  }
  let checksum = CODE128_B_START;
  for (let i = 1; i < values.length; i += 1) checksum += values[i]! * i;
  values.push(checksum % 103);
  values.push(CODE128_STOP);
  return values.map((v) => PATTERNS[v] ?? PATTERNS[0]).join("") + "11";
}

export function code128Path(text: string, x: number, y: number, w: number, h: number): string {
  const bits = code128Bits(text);
  const module = Math.max(1, Math.round((w / bits.length) * 4) / 4);
  const used = module * bits.length;
  const origin = x + Math.max(0, (w - used) / 2);
  let d = "";
  let i = 0;
  while (i < bits.length) {
    if (bits[i] !== "1") {
      i += 1;
      continue;
    }
    let j = i;
    while (j < bits.length && bits[j] === "1") j += 1;
    const barX = (origin + i * module).toFixed(2);
    const barW = ((j - i) * module).toFixed(2);
    d += `M${barX} ${y}h${barW}v${h}h-${barW}z`;
    i = j;
  }
  return d;
}

function mod10Check(digits: string): number {
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    const n = Number(digits[i]);
    const v = i % 2 === 0 ? n : n * 2;
    sum += v > 9 ? v - 9 : v;
  }
  return (10 - (sum % 10)) % 10;
}

export function makeTrackingNumber(shipmentId: number, service: ServiceCode): string {
  const shipper = "WABL01";
  const svc = SERVICE_META[service]?.upsService ?? "03";
  const seq = String(10_000_000 + (shipmentId % 9_000_000)).slice(1);
  const body = `${svc}${seq}`;
  const check = mod10Check(body.replace(/\D/g, ""));
  return `1Z${shipper}${body}${check}`;
}

export function formatTracking(tn: string): string {
  const d = tn.replace(/\s+/g, "").toUpperCase();
  if (d.length === 18 && d.startsWith("1Z")) {
    return `${d.slice(0, 2)} ${d.slice(2, 8)} ${d.slice(8, 10)} ${d.slice(10, 14)} ${d.slice(14, 17)} ${d.slice(17)}`;
  }
  return d;
}

export function normalizeTracking(tn: string): string {
  return tn.replace(/\s+/g, "").toUpperCase();
}

export function routingCode(zip: string, service: string): string {
  const z = zip.replace(/\D/g, "").padStart(5, "0").slice(0, 5);
  const code = SERVICE_META[service as ServiceCode]?.upsService ?? "03";
  return `${z.slice(0, 3)} ${z.slice(3)} ${code}`;
}

export function buildLabelPayload(args: {
  trackingNumber: string;
  serviceCode: string;
  serviceName?: string | null;
  zone: number;
  billableLb: number;
  from: AddressInput;
  to: AddressInput;
  lengthIn?: number | null;
  widthIn?: number | null;
  heightIn?: number | null;
}): LabelPayload {
  const known = SERVICE_META[args.serviceCode as ServiceCode];
  return {
    trackingNumber: args.trackingNumber,
    serviceCode: args.serviceCode,
    serviceName: args.serviceName || known?.name || args.serviceCode,
    zone: args.zone,
    billableLb: args.billableLb,
    from: args.from,
    to: args.to,
    shipDate: new Date().toISOString().slice(0, 10),
    maxicodeSeed: args.trackingNumber,
    lengthIn: args.lengthIn,
    widthIn: args.widthIn,
    heightIn: args.heightIn,
  };
}

export function maxicodeDots(seed: string, cols = 12, rows = 12): boolean[][] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const grid: boolean[][] = [];
  for (let r = 0; r < rows; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < cols; c += 1) {
      h ^= Math.imul(h, 2246822519);
      row.push(((h >>> (c % 24)) & 1) === 1);
    }
    grid.push(row);
  }
  const midR = Math.floor(rows / 2);
  const midC = Math.floor(cols / 2);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const d = Math.abs(r - midR) + Math.abs(c - midC);
      if (d === 0 || d === 2) grid[r]![c] = true;
      if (d === 1) grid[r]![c] = false;
    }
  }
  return grid;
}
