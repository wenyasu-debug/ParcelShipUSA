import type { AddressInput, PackageInput } from "./types";

export function normalizeZip(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 5);
}

export function addressGaps(a: AddressInput): string[] {
  const gaps: string[] = [];
  if (!a.name?.trim()) gaps.push("name");
  if (!a.street1?.trim()) gaps.push("street");
  if (!a.city?.trim()) gaps.push("city");
  if (!/^[A-Za-z]{2}$/.test((a.state ?? "").trim())) gaps.push("state");
  if (normalizeZip(a.postalCode ?? "").length !== 5) gaps.push("ZIP");
  if ((a.country ?? "US").toUpperCase() !== "US") gaps.push("country");
  return gaps;
}

export function assertAddress(a: AddressInput, role: string): void {
  if (!a.name?.trim()) throw new Error(`${role}: name is required.`);
  if (!a.street1?.trim()) throw new Error(`${role}: street is required.`);
  if (!a.city?.trim()) throw new Error(`${role}: city is required.`);
  if (!/^[A-Za-z]{2}$/.test((a.state ?? "").trim())) {
    throw new Error(`${role}: use a two-letter state code.`);
  }
  const zip = normalizeZip(a.postalCode ?? "");
  if (zip.length !== 5) throw new Error(`${role}: ZIP must be five digits.`);
  if ((a.country ?? "US").toUpperCase() !== "US") {
    throw new Error(`${role}: only U.S. addresses are supported.`);
  }
}

export function assertPackage(pkg: PackageInput): void {
  if (!Number.isFinite(pkg.weightLb) || pkg.weightLb < 0.1) {
    throw new Error("Weight must be at least 0.1 lb.");
  }
  if (pkg.weightLb > 150) throw new Error("UPS rejects packages over 150 lb.");
  if (pkg.lengthIn < 1 || pkg.widthIn < 1 || pkg.heightIn < 1) {
    throw new Error("Package dimensions must be at least 1 inch.");
  }
  const girth = pkg.lengthIn + 2 * (pkg.widthIn + pkg.heightIn);
  if (girth > 165) throw new Error("Package exceeds UPS maximum size.");
}

export function cleanAddress(a: AddressInput): AddressInput {
  return {
    name: a.name.trim(),
    company: a.company?.trim() || null,
    street1: a.street1.trim(),
    street2: a.street2?.trim() || null,
    city: a.city.trim(),
    state: a.state.trim().toUpperCase(),
    postalCode: normalizeZip(a.postalCode),
    country: (a.country ?? "US").toUpperCase(),
    phone: a.phone?.trim() || null,
    isResidential: Boolean(a.isResidential),
  };
}
