export const SERVICE_CODES = [
  "ground",
  "3day",
  "2day",
  "nda_saver",
  "nda",
  "nda_early",
] as const;

export type ServiceCode = (typeof SERVICE_CODES)[number];

export const SERVICE_META: Record<
  ServiceCode,
  { name: string; short: string; upsService: string; transitDays: number }
> = {
  ground: { name: "UPS Ground", short: "Ground", upsService: "03", transitDays: 5 },
  "3day": { name: "UPS 3 Day Select", short: "3 Day Select", upsService: "12", transitDays: 3 },
  "2day": { name: "UPS 2nd Day Air", short: "2nd Day Air", upsService: "02", transitDays: 2 },
  nda_saver: { name: "UPS Next Day Air Saver", short: "NDA Saver", upsService: "13", transitDays: 1 },
  nda: { name: "UPS Next Day Air", short: "Next Day Air", upsService: "01", transitDays: 1 },
  nda_early: { name: "UPS Next Day Air Early", short: "NDA Early", upsService: "14", transitDays: 1 },
};

export type PackageType =
  | "customer_packaging"
  | "ups_letter"
  | "ups_pak"
  | "ups_express_box";

export type SimpleRateCode = "XS" | "S" | "M" | "L" | "XL";
export type RateMode = "shop" | "simple";

export type ShipmentStatus =
  | "draft"
  | "quoted"
  | "pending_payment"
  | "paid"
  | "labeled"
  | "voided";

export type OrderStatus = "pending_payment" | "paid" | "on_account" | "failed" | "voided";

export type BillingLevel = "prepaid" | "weekly" | "biweekly" | "monthly";

export function parseBillingLevel(value: unknown): BillingLevel {
  const level = String(value ?? "");
  if (level === "weekly" || level === "biweekly" || level === "monthly") return level;
  return "prepaid";
}

/** Labels print now and the charge waits on a statement. */
export function isAccountBilling(level: string | null | undefined): level is "weekly" | "biweekly" | "monthly" {
  return level === "weekly" || level === "biweekly" || level === "monthly";
}

/** Labels exist only after a card verifies, or after a weekly account is released. */
export function orderReleasesLabels(status: string): boolean {
  return status === "paid" || status === "on_account";
}

export type PaymentStatus = "pending" | "verified" | "failed";

export type UserRole = "customer" | "operator";

export type AddressKind = "ship_from" | "ship_to" | "both";

export type AddressInput = {
  name: string;
  company?: string | null;
  street1: string;
  street2?: string | null;
  city: string;
  state: string;
  postalCode: string;
  country?: string;
  phone?: string | null;
  isResidential?: boolean;
};

export type SavedAddress = AddressInput & {
  id: number;
  label: string | null;
  kind: AddressKind;
};

export type PackageInput = {
  weightLb: number;
  lengthIn: number;
  widthIn: number;
  heightIn: number;
  packageType: PackageType;
};

export type RateQuote = {
  serviceCode: string;
  serviceName: string;
  carrier?: string;
  transitDays: number;
  transitLabel: string;
  zone: number;
  billableLb: number;
  wholesaleCents: number;
  fuelCents: number;
  surchargeCents: number;
  markupPercent: number;
  markupCents: number;
  totalCents: number;
  source?: "ups" | "estimated";
  simpleRateCode?: SimpleRateCode;
  publishedCents?: number;
  negotiatedCents?: number;
};

export type LabelPayload = {
  trackingNumber: string;
  serviceCode: string;
  serviceName: string;
  zone: number;
  billableLb: number;
  from: AddressInput;
  to: AddressInput;
  shipDate: string;
  maxicodeSeed: string;
  lengthIn?: number | null;
  widthIn?: number | null;
  heightIn?: number | null;
  source?: "ups" | "waybill";
  labelImageBase64?: string | null;
  labelImageFormat?: "GIF" | "PNG" | "ZPL" | null;
  /** Official carrier PDF from EasyPost. Printed as-is so the barcode stays scannable. */
  labelPdfBase64?: string | null;
};

export type Profile = {
  userId: string;
  email: string | null;
  displayName: string | null;
  companyName: string | null;
  role: UserRole;
  markupPercent: number;
  billingLevel: BillingLevel;
};

export type ShipmentRow = {
  id: number;
  userId: string;
  orderId: number | null;
  status: ShipmentStatus;
  fromName: string;
  fromCompany: string | null;
  fromStreet1: string;
  fromStreet2: string | null;
  fromCity: string;
  fromState: string;
  fromPostal: string;
  fromCountry: string;
  fromPhone: string | null;
  fromResidential: boolean;
  toName: string;
  toCompany: string | null;
  toStreet1: string;
  toStreet2: string | null;
  toCity: string;
  toState: string;
  toPostal: string;
  toCountry: string;
  toPhone: string | null;
  toResidential: boolean;
  weightOz: number;
  lengthIn: number;
  widthIn: number;
  heightIn: number;
  packageType: PackageType;
  serviceCode: string | null;
  serviceName: string | null;
  zone: number | null;
  billableLb: number | null;
  upsRateCents: number | null;
  fuelCents: number | null;
  surchargeCents: number | null;
  markupPercent: number | null;
  markupCents: number | null;
  customerRateCents: number | null;
  trackingNumber: string | null;
  labelPayload: LabelPayload | null;
  labeledAt: string | null;
  upsShipmentId: string | null;
  labelError: string | null;
  simpleRateCode: SimpleRateCode | null;
  createdAt: string;
  updatedAt: string;
};

export type OrderRow = {
  id: number;
  userId: string;
  status: OrderStatus;
  subtotalCents: number;
  markupCents: number;
  totalCents: number;
  shipmentCount: number;
  paymentId: number | null;
  paidAt: string | null;
  createdAt: string;
  billingLevel: BillingLevel;
  statementId: number | null;
  settledAt: string | null;
};
