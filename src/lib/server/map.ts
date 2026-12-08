import type {
  LabelPayload,
  OrderRow,
  PackageType,
  Profile,
  SavedAddress,
  ServiceCode,
  ShipmentRow,
  ShipmentStatus,
  UserRole,
  BillingLevel,
} from "@/lib/shipping/types";

function num(v: unknown, fallback = 0): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function str(v: unknown): string {
  return v == null ? "" : String(v);
}

function strNull(v: unknown): string | null {
  if (v == null || v === "") return null;
  return String(v);
}

function bool(v: unknown): boolean {
  return v === true || v === "t" || v === "true" || v === 1 || v === "1";
}

export function mapProfile(row: Record<string, unknown>): Profile {
  return {
    userId: str(row.user_id),
    email: strNull(row.email),
    displayName: strNull(row.display_name),
    companyName: strNull(row.company_name),
    role: (str(row.role) === "operator" ? "operator" : "customer") as UserRole,
    markupPercent: num(row.markup_percent, 15),
    billingLevel: (str(row.billing_level) === "weekly" ? "weekly" : "prepaid") as BillingLevel,
  };
}

export function mapAddress(row: Record<string, unknown>): SavedAddress {
  const kindRaw = str(row.kind);
  const kind =
    kindRaw === "ship_from" || kindRaw === "ship_to" ? kindRaw : "both";
  return {
    id: num(row.id),
    label: strNull(row.label),
    kind,
    name: str(row.name),
    company: strNull(row.company),
    street1: str(row.street1),
    street2: strNull(row.street2),
    city: str(row.city),
    state: str(row.state),
    postalCode: str(row.postal_code),
    country: str(row.country) || "US",
    phone: strNull(row.phone),
    isResidential: bool(row.is_residential),
  };
}

export function mapShipment(row: Record<string, unknown>): ShipmentRow {
  let labelPayload: LabelPayload | null = null;
  const raw = row.label_payload;
  if (typeof raw === "string" && raw) {
    try {
      labelPayload = JSON.parse(raw) as LabelPayload;
    } catch {
      labelPayload = null;
    }
  }
  const pkg = str(row.package_type) as PackageType;
  return {
    id: num(row.id),
    userId: str(row.user_id),
    orderId: row.order_id == null ? null : num(row.order_id),
    status: str(row.status) as ShipmentStatus,
    fromName: str(row.from_name),
    fromCompany: strNull(row.from_company),
    fromStreet1: str(row.from_street1),
    fromStreet2: strNull(row.from_street2),
    fromCity: str(row.from_city),
    fromState: str(row.from_state),
    fromPostal: str(row.from_postal),
    fromCountry: str(row.from_country) || "US",
    fromPhone: strNull(row.from_phone),
    fromResidential: bool(row.from_residential),
    toName: str(row.to_name),
    toCompany: strNull(row.to_company),
    toStreet1: str(row.to_street1),
    toStreet2: strNull(row.to_street2),
    toCity: str(row.to_city),
    toState: str(row.to_state),
    toPostal: str(row.to_postal),
    toCountry: str(row.to_country) || "US",
    toPhone: strNull(row.to_phone),
    toResidential: bool(row.to_residential),
    weightOz: num(row.weight_oz),
    lengthIn: num(row.length_in),
    widthIn: num(row.width_in),
    heightIn: num(row.height_in),
    packageType: pkg || "customer_packaging",
    serviceCode: (strNull(row.service_code) as ServiceCode | null) ?? null,
    serviceName: strNull(row.service_name),
    zone: row.zone == null ? null : num(row.zone),
    billableLb: row.billable_lb == null ? null : num(row.billable_lb),
    upsRateCents: row.ups_rate_cents == null ? null : num(row.ups_rate_cents),
    fuelCents: row.fuel_cents == null ? null : num(row.fuel_cents),
    surchargeCents: row.surcharge_cents == null ? null : num(row.surcharge_cents),
    markupPercent: row.markup_percent == null ? null : num(row.markup_percent),
    markupCents: row.markup_cents == null ? null : num(row.markup_cents),
    customerRateCents: row.customer_rate_cents == null ? null : num(row.customer_rate_cents),
    trackingNumber: strNull(row.tracking_number),
    labelPayload,
    labeledAt: strNull(row.labeled_at),
    upsShipmentId: strNull(row.ups_shipment_id),
    labelError: strNull(row.label_error),
    simpleRateCode: (strNull(row.simple_rate_code) as ShipmentRow["simpleRateCode"]) ?? null,
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

export function mapOrder(row: Record<string, unknown>): OrderRow {
  return {
    id: num(row.id),
    userId: str(row.user_id),
    status: str(row.status) as OrderRow["status"],
    subtotalCents: num(row.subtotal_cents),
    markupCents: num(row.markup_cents),
    totalCents: num(row.total_cents),
    shipmentCount: num(row.shipment_count),
    paymentId: row.payment_id == null ? null : num(row.payment_id),
    paidAt: strNull(row.paid_at),
    createdAt: str(row.created_at),
    billingLevel: (str(row.billing_level) === "weekly" ? "weekly" : "prepaid") as BillingLevel,
    statementId: row.statement_id == null ? null : num(row.statement_id),
    settledAt: strNull(row.settled_at),
  };
}

export function shipmentFrom(s: ShipmentRow) {
  return {
    name: s.fromName,
    company: s.fromCompany,
    street1: s.fromStreet1,
    street2: s.fromStreet2,
    city: s.fromCity,
    state: s.fromState,
    postalCode: s.fromPostal,
    country: s.fromCountry,
    phone: s.fromPhone,
    isResidential: s.fromResidential,
  };
}

export function shipmentTo(s: ShipmentRow) {
  return {
    name: s.toName,
    company: s.toCompany,
    street1: s.toStreet1,
    street2: s.toStreet2,
    city: s.toCity,
    state: s.toState,
    postalCode: s.toPostal,
    country: s.toCountry,
    phone: s.toPhone,
    isResidential: s.toResidential,
  };
}
