import { createServerFn } from "@tanstack/react-start";
import type { AddressInput, PackageInput, PackageType, RateMode, RateQuote } from "@/lib/shipping/types";
import { quoteRates, resolveZipPlace } from "@/lib/shipping/engine";
import { shopEasyPostRates } from "@/lib/shipping/easypost";
import { getSql } from "@/lib/db";
import { loadEasyPostCredentials } from "./ups";

export async function quotesForShipment(args: {
  from: AddressInput;
  to: AddressInput;
  pkg: PackageInput;
  markupPercent: number;
  rateMode?: RateMode;
}): Promise<{ quotes: RateQuote[]; source: "ups" | "estimated" }> {
  const creds = await loadEasyPostCredentials();
  const simple = args.rateMode === "simple";
  if (!creds) {
    if (simple) throw new Error("Connect a carrier account to use Simple Rate.");
    return { quotes: quoteRates(args.from, args.to, args.pkg, args.markupPercent), source: "estimated" };
  }
  try {
    const quotes = await shopEasyPostRates({
      creds,
      from: args.from,
      to: args.to,
      pkg: args.pkg,
      markupPercent: args.markupPercent,
      simple,
    });
    return { quotes, source: "ups" };
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Carrier rating failed.";
    try {
      const sql = await getSql();
      await sql`update platform_settings set ups_last_error = ${reason} where id = 1`;
    } catch {
      // Schema or DB errors still surface as the original rating failure.
    }
    throw err instanceof Error ? err : new Error(reason);
  }
}

export const samplePackageRates = createServerFn({ method: "POST" })
  .validator((data: {
    fromZip: string;
    toZip: string;
    weightLb: number;
    lengthIn: number;
    widthIn: number;
    heightIn: number;
    residential?: boolean;
    packageType?: PackageType;
  }) => data)
  .handler(async ({ data }) => {
    const zip = (value: string) => value.replace(/\D/g, "").slice(0, 5);
    const fromZip = zip(data.fromZip);
    const toZip = zip(data.toZip);
    if (fromZip.length !== 5 || toZip.length !== 5) {
      throw new Error("Enter a 5-digit from ZIP and to ZIP.");
    }
    const [fromPlace, toPlace] = await Promise.all([
      resolveZipPlace(fromZip),
      resolveZipPlace(toZip),
    ]);
    const state = (value: string) => value.trim().toUpperCase().slice(0, 2);
    const fromState = state(fromPlace.state);
    const toState = state(toPlace.state);
    if (fromState.length !== 2 || toState.length !== 2) {
      throw new Error("Enter a from state and a to state.");
    }
    const num = (value: number, min: number, max: number, fallback: number) => {
      const n = Number(value);
      if (!Number.isFinite(n)) return fallback;
      return Math.min(max, Math.max(min, n));
    };
    const from = {
      name: "Shipper",
      street1: "100 Main St",
      city: fromPlace.city,
      state: fromState,
      postalCode: fromZip,
      country: "US",
      phone: "2065550100",
      isResidential: false,
    };
    const to = {
      name: "Receiver",
      street1: "200 Main St",
      city: toPlace.city,
      state: toState,
      postalCode: toZip,
      country: "US",
      phone: "4085550199",
      isResidential: data.residential === true,
    };
    const packageType: PackageType =
      data.packageType === "ups_letter" ||
      data.packageType === "ups_pak" ||
      data.packageType === "ups_express_box"
        ? data.packageType
        : "customer_packaging";
    const pkg = {
      weightLb: num(data.weightLb, 0.1, 150, 1),
      lengthIn: num(data.lengthIn, 1, 108, 1),
      widthIn: num(data.widthIn, 1, 108, 1),
      heightIn: num(data.heightIn, 1, 108, 1),
      packageType,
    };
    const { quotes, source } = await quotesForShipment({
      from,
      to,
      pkg,
      markupPercent: 15,
    });
    return {
      source,
      quotes: quotes.map((q) => ({
        serviceCode: q.serviceCode,
        serviceName: q.serviceName,
        carrier: q.carrier ?? "",
        transitLabel: q.transitLabel,
        totalCents: q.totalCents,
      })),
    };
  });
