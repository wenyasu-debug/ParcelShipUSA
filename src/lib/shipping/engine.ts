import {
  SERVICE_CODES,
  SERVICE_META,
  type AddressInput,
  type PackageInput,
  type PackageType,
  type RateQuote,
  type ServiceCode,
  type SimpleRateCode,
} from "./types";

type LatLng = { lat: number; lng: number };

/** Sectional-center approximations for US ZIP prefixes. */
const ZIP_BANDS: { lo: number; hi: number; lat: number; lng: number; city: string; state: string }[] = [
  { lo: 0, hi: 99, lat: 42.36, lng: -71.06, city: "Boston", state: "MA" },
  { lo: 100, hi: 149, lat: 40.71, lng: -74.01, city: "New York", state: "NY" },
  { lo: 150, hi: 196, lat: 40.44, lng: -79.99, city: "Pittsburgh", state: "PA" },
  { lo: 197, hi: 199, lat: 39.74, lng: -75.55, city: "Wilmington", state: "DE" },
  { lo: 200, hi: 205, lat: 38.91, lng: -77.04, city: "Washington", state: "DC" },
  { lo: 206, hi: 219, lat: 39.29, lng: -76.61, city: "Baltimore", state: "MD" },
  { lo: 220, hi: 246, lat: 37.54, lng: -77.44, city: "Richmond", state: "VA" },
  { lo: 247, hi: 268, lat: 38.35, lng: -81.63, city: "Charleston", state: "WV" },
  { lo: 270, hi: 289, lat: 35.78, lng: -78.64, city: "Raleigh", state: "NC" },
  { lo: 290, hi: 299, lat: 34.0, lng: -81.03, city: "Columbia", state: "SC" },
  { lo: 300, hi: 319, lat: 33.75, lng: -84.39, city: "Atlanta", state: "GA" },
  { lo: 320, hi: 349, lat: 28.54, lng: -81.38, city: "Orlando", state: "FL" },
  { lo: 350, hi: 369, lat: 33.52, lng: -86.81, city: "Birmingham", state: "AL" },
  { lo: 370, hi: 385, lat: 36.16, lng: -86.78, city: "Nashville", state: "TN" },
  { lo: 386, hi: 397, lat: 32.3, lng: -90.18, city: "Jackson", state: "MS" },
  { lo: 400, hi: 427, lat: 38.25, lng: -85.76, city: "Louisville", state: "KY" },
  { lo: 430, hi: 459, lat: 39.96, lng: -83.0, city: "Columbus", state: "OH" },
  { lo: 460, hi: 479, lat: 39.77, lng: -86.16, city: "Indianapolis", state: "IN" },
  { lo: 480, hi: 499, lat: 42.33, lng: -83.05, city: "Detroit", state: "MI" },
  { lo: 500, hi: 528, lat: 41.59, lng: -93.62, city: "Des Moines", state: "IA" },
  { lo: 530, hi: 549, lat: 43.04, lng: -87.91, city: "Milwaukee", state: "WI" },
  { lo: 550, hi: 567, lat: 44.98, lng: -93.27, city: "Minneapolis", state: "MN" },
  { lo: 570, hi: 577, lat: 43.55, lng: -96.73, city: "Sioux Falls", state: "SD" },
  { lo: 580, hi: 588, lat: 46.88, lng: -96.79, city: "Fargo", state: "ND" },
  { lo: 590, hi: 599, lat: 45.78, lng: -108.5, city: "Billings", state: "MT" },
  { lo: 600, hi: 629, lat: 41.88, lng: -87.63, city: "Chicago", state: "IL" },
  { lo: 630, hi: 658, lat: 38.63, lng: -90.2, city: "St Louis", state: "MO" },
  { lo: 660, hi: 679, lat: 39.1, lng: -94.58, city: "Kansas City", state: "KS" },
  { lo: 680, hi: 693, lat: 41.26, lng: -95.94, city: "Omaha", state: "NE" },
  { lo: 700, hi: 714, lat: 29.95, lng: -90.07, city: "New Orleans", state: "LA" },
  { lo: 716, hi: 729, lat: 34.75, lng: -92.29, city: "Little Rock", state: "AR" },
  { lo: 730, hi: 749, lat: 35.47, lng: -97.52, city: "Oklahoma City", state: "OK" },
  { lo: 750, hi: 799, lat: 32.78, lng: -96.8, city: "Dallas", state: "TX" },
  { lo: 800, hi: 816, lat: 39.74, lng: -104.99, city: "Denver", state: "CO" },
  { lo: 820, hi: 831, lat: 41.14, lng: -104.82, city: "Cheyenne", state: "WY" },
  { lo: 832, hi: 838, lat: 43.62, lng: -116.2, city: "Boise", state: "ID" },
  { lo: 840, hi: 847, lat: 40.76, lng: -111.89, city: "Salt Lake City", state: "UT" },
  { lo: 850, hi: 865, lat: 33.45, lng: -112.07, city: "Phoenix", state: "AZ" },
  { lo: 870, hi: 884, lat: 35.08, lng: -106.65, city: "Albuquerque", state: "NM" },
  { lo: 889, hi: 898, lat: 36.17, lng: -115.14, city: "Las Vegas", state: "NV" },
  { lo: 900, hi: 966, lat: 34.05, lng: -118.24, city: "Los Angeles", state: "CA" },
  { lo: 967, hi: 968, lat: 21.31, lng: -157.86, city: "Honolulu", state: "HI" },
  { lo: 970, hi: 979, lat: 45.52, lng: -122.68, city: "Portland", state: "OR" },
  { lo: 980, hi: 994, lat: 47.61, lng: -122.33, city: "Seattle", state: "WA" },
  { lo: 995, hi: 999, lat: 61.22, lng: -149.9, city: "Anchorage", state: "AK" },
];

const FUEL_BPS = 1625; // 16.25%
const RESIDENTIAL_CENTS = 545;
const DIM_DIVISOR = 139;

const SERVICE_CURVE: Record<ServiceCode, { base: number; perLb: number; exp: number }> = {
  ground: { base: 850, perLb: 78, exp: 0.92 },
  "3day": { base: 1420, perLb: 108, exp: 0.9 },
  "2day": { base: 1880, perLb: 148, exp: 0.88 },
  nda_saver: { base: 2460, perLb: 198, exp: 0.86 },
  nda: { base: 3180, perLb: 248, exp: 0.85 },
  nda_early: { base: 4860, perLb: 318, exp: 0.84 },
};

const ZONE_MULT = [0, 0, 1, 1.14, 1.32, 1.54, 1.82, 2.16, 2.58];

const PKG_DIMS: Record<Exclude<PackageType, "customer_packaging">, PackageInput> = {
  ups_letter: {
    weightLb: 0.5,
    lengthIn: 12.5,
    widthIn: 9.5,
    heightIn: 0.5,
    packageType: "ups_letter",
  },
  ups_pak: {
    weightLb: 2,
    lengthIn: 16,
    widthIn: 12.5,
    heightIn: 2,
    packageType: "ups_pak",
  },
  ups_express_box: {
    weightLb: 5,
    lengthIn: 13,
    widthIn: 11,
    heightIn: 2,
    packageType: "ups_express_box",
  },
};

export function normalizePostal(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 5).padStart(5, "0");
}

export function zipPlace(zip: string): { city: string; state: string } {
  const n = parseInt(normalizePostal(zip).slice(0, 3), 10);
  const band = ZIP_BANDS.find((b) => n >= b.lo && n <= b.hi);
  return band ? { city: band.city, state: band.state } : { city: "Kansas City", state: "KS" };
}

type ZipPlace = { city: string; state: string };

const zipPlaceCache = new Map<string, ZipPlace>();

/** City and state from a Zippopotam.us payload. Null when the body has no place. */
export function placeFromZippopotam(body: unknown): ZipPlace | null {
  const places = (body as { places?: { "place name"?: string; "state abbreviation"?: string }[] } | null)
    ?.places;
  const place = places?.[0];
  const city = place?.["place name"]?.trim();
  const state = place?.["state abbreviation"]?.trim().toUpperCase();
  if (!city || !state || state.length !== 2) return null;
  return { city, state };
}

/**
 * City that actually belongs to the ZIP. The prefix bands in `zipPlace` are only
 * a fallback: they call 95014 Los Angeles, and UPS then omits transit time.
 */
export async function resolveZipPlace(zip: string): Promise<ZipPlace> {
  const code = normalizePostal(zip);
  if (code.length !== 5) return zipPlace(code);
  const cached = zipPlaceCache.get(code);
  if (cached) return cached;
  try {
    const res = await fetch(`https://api.zippopotam.us/us/${code}`, {
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const found = placeFromZippopotam(await res.json());
      if (found) {
        zipPlaceCache.set(code, found);
        return found;
      }
    }
  } catch {
    // Offline or the lookup is down — the coarse band is still a city string.
  }
  return zipPlace(code);
}

export function zipToLatLng(zip: string): LatLng {
  const n = parseInt(normalizePostal(zip).slice(0, 3), 10);
  if (!Number.isFinite(n)) return { lat: 39.83, lng: -98.58 };
  const band = ZIP_BANDS.find((b) => n >= b.lo && n <= b.hi);
  if (!band) return { lat: 39.83, lng: -98.58 };
  const t = (n - band.lo) / Math.max(1, band.hi - band.lo);
  return {
    lat: band.lat + (t - 0.5) * 1.4,
    lng: band.lng + (t - 0.5) * 1.8,
  };
}

function rad(d: number) {
  return (d * Math.PI) / 180;
}

export function milesBetween(a: LatLng, b: LatLng): number {
  const R = 3959;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function zoneForZips(fromZip: string, toZip: string): number {
  const a = normalizePostal(fromZip);
  const b = normalizePostal(toZip);
  if (a.slice(0, 3) === b.slice(0, 3)) return 2;
  const miles = milesBetween(zipToLatLng(a), zipToLatLng(b));
  if (miles < 150) return 2;
  if (miles < 300) return 3;
  if (miles < 600) return 4;
  if (miles < 1000) return 5;
  if (miles < 1400) return 6;
  if (miles < 1800) return 7;
  return 8;
}

export function billablePounds(pkg: PackageInput): number {
  const actual = Math.max(0.1, pkg.weightLb);
  if (pkg.packageType === "ups_letter") return Math.max(actual, 0.5);
  const dim =
    (Math.max(1, pkg.lengthIn) * Math.max(1, pkg.widthIn) * Math.max(1, pkg.heightIn)) /
    DIM_DIVISOR;
  return Math.max(1, Math.ceil(Math.max(actual, dim) * 2) / 2);
}

/** Scale vs dimensional vs billed pounds. UPS charges the greater of scale and DIM. */
export function packageWeightBreakdown(pkg: PackageInput) {
  const scaleLb = Math.max(0.1, pkg.weightLb);
  const dimRaw =
    pkg.packageType === "ups_letter"
      ? scaleLb
      : (Math.max(1, pkg.lengthIn) * Math.max(1, pkg.widthIn) * Math.max(1, pkg.heightIn)) /
        DIM_DIVISOR;
  const billableLb = billablePounds(pkg);
  return {
    scaleLb,
    dimLb: Math.round(dimRaw * 10) / 10,
    billableLb,
    cubeIn: Math.round(
      Math.max(1, pkg.lengthIn) * Math.max(1, pkg.widthIn) * Math.max(1, pkg.heightIn),
    ),
    dimWins: billableLb > scaleLb + 0.049,
    divisor: DIM_DIVISOR,
  };
}

function wholesaleCents(service: ServiceCode, zone: number, billableLb: number): number {
  const curve = SERVICE_CURVE[service];
  const z = ZONE_MULT[zone] ?? ZONE_MULT[8];
  const raw = (curve.base + curve.perLb * billableLb ** curve.exp) * z;
  return Math.round(raw / 5) * 5;
}

function transitFor(service: ServiceCode, zone: number): number {
  const base = SERVICE_META[service].transitDays;
  if (service === "ground") {
    if (zone <= 2) return 1;
    if (zone === 3) return 2;
    if (zone === 4) return 3;
    if (zone === 5) return 4;
    if (zone === 6) return 5;
    return 6;
  }
  return base;
}

function transitLabel(days: number): string {
  if (days <= 1) return "1 business day";
  return `${days} business days`;
}

export const SIMPLE_RATE_LABEL: Record<SimpleRateCode, string> = {
  XS: "Extra Small",
  S: "Small",
  M: "Medium",
  L: "Large",
  XL: "Extra Large",
};

export function simpleRateCodeFor(pkg: PackageInput): SimpleRateCode | null {
  const cube = Math.max(0, pkg.lengthIn) * Math.max(0, pkg.widthIn) * Math.max(0, pkg.heightIn);
  if (cube < 1) return null;
  if (cube <= 100) return "XS";
  if (cube <= 250) return "S";
  if (cube <= 650) return "M";
  if (cube <= 1050) return "L";
  if (cube <= 1728) return "XL";
  return null;
}

export function pricedQuote(args: {
  serviceCode: ServiceCode;
  wholesaleCents: number;
  fuelCents?: number;
  surchargeCents?: number;
  zone: number;
  billableLb: number;
  transitDays?: number;
  markupPercent: number;
  source?: "ups" | "estimated";
  simpleRateCode?: RateQuote["simpleRateCode"];
  publishedCents?: number;
  negotiatedCents?: number;
}): RateQuote {
  const fuel = args.fuelCents ?? 0;
  const surcharge = args.surchargeCents ?? 0;
  const markup = Number.isFinite(args.markupPercent) ? Math.max(0, args.markupPercent) : 15;
  const preMarkup = args.wholesaleCents + fuel + surcharge;
  const markupCents = Math.round((preMarkup * markup) / 100);
  const days = args.transitDays ?? SERVICE_META[args.serviceCode].transitDays;
  return {
    serviceCode: args.serviceCode,
    serviceName: SERVICE_META[args.serviceCode].name,
    transitDays: days,
    transitLabel: transitLabel(days),
    zone: args.zone,
    billableLb: args.billableLb,
    wholesaleCents: args.wholesaleCents,
    fuelCents: fuel,
    surchargeCents: surcharge,
    markupPercent: markup,
    markupCents,
    totalCents: preMarkup + markupCents,
    source: args.source ?? "estimated",
    simpleRateCode: args.simpleRateCode,
    publishedCents: args.publishedCents,
    negotiatedCents: args.negotiatedCents,
  };
}

export function quoteRates(
  from: AddressInput,
  to: AddressInput,
  pkg: PackageInput,
  markupPercent: number,
): RateQuote[] {
  const zone = zoneForZips(from.postalCode, to.postalCode);
  const billableLb = billablePounds(pkg);
  const residential = to.isResidential ? RESIDENTIAL_CENTS : 0;
  const markup = Number.isFinite(markupPercent) ? Math.max(0, markupPercent) : 15;

  return SERVICE_CODES.map((serviceCode) => {
    const wholesale = wholesaleCents(serviceCode, zone, billableLb);
    const fuel = Math.round((wholesale * FUEL_BPS) / 10000);
    return pricedQuote({
      serviceCode,
      wholesaleCents: wholesale,
      fuelCents: fuel,
      surchargeCents: residential,
      zone,
      billableLb,
      transitDays: transitFor(serviceCode, zone),
      markupPercent: markup,
      source: "estimated",
    });
  });
}

export function pickQuote(quotes: RateQuote[], service: string): RateQuote {
  const upsSlug: Record<string, string> = {
    ground: "ups:ground",
    "3day": "ups:3dayselect",
    "2day": "ups:2nddayair",
    nda_saver: "ups:nextdayairsaver",
    nda: "ups:nextdayair",
    nda_early: "ups:nextdayairearlyam",
  };
  const found =
    quotes.find((q) => q.serviceCode === service) ??
    quotes.find((q) => q.serviceCode === upsSlug[service]);
  if (!found) throw new Error("That service is no longer in the quote. Rate again.");
  return found;
}

export function resolvePackage(pkg: PackageInput): PackageInput {
  if (pkg.packageType === "customer_packaging") {
    return {
      ...pkg,
      weightLb: Math.max(0.1, pkg.weightLb),
      lengthIn: Math.max(1, pkg.lengthIn),
      widthIn: Math.max(1, pkg.widthIn),
      heightIn: Math.max(1, pkg.heightIn),
    };
  }
  const preset = PKG_DIMS[pkg.packageType];
  return { ...preset, weightLb: Math.max(preset.weightLb, pkg.weightLb) };
}
