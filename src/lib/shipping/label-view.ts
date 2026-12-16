import { formatWeight } from "@/lib/format";
import { code128Path, formatTracking, maxicodeDots, routingCode } from "./label";
import type { LabelPayload } from "./types";

export function addrLines(addr: LabelPayload["from"]): string[] {
  return [
    addr.name,
    addr.company ?? "",
    addr.street1,
    addr.street2 ?? "",
    `${addr.city} ${addr.state} ${addr.postalCode}`,
  ].filter((line) => line && line.trim());
}

function carrierOf(serviceName: string): string {
  const keys = ["UPS", "USPS", "FedEx", "DHL Express", "DHL", "Canada Post"];
  return keys.find((key) => serviceName.toLowerCase().startsWith(key.toLowerCase())) ?? "";
}

export function labelView(
  payload: LabelPayload,
  weightOz?: number,
  size?: { lengthIn?: number | null; widthIn?: number | null; heightIn?: number | null },
) {
  const carrier = carrierOf(payload.serviceName);
  const service = (carrier ? payload.serviceName.slice(carrier.length) : payload.serviceName)
    .replace(/^UPS\s+/i, "")
    .trim();
  const weightLb = weightOz != null ? formatWeight(weightOz) : `${payload.billableLb} lb`;
  const length = size?.lengthIn ?? payload.lengthIn;
  const width = size?.widthIn ?? payload.widthIn;
  const height = size?.heightIn ?? payload.heightIn;
  const dimensions =
    length && width && height ? `${length}×${width}×${height} in` : "";
  const weight = [weightLb, dimensions].filter(Boolean).join(" · ");
  return {
    carrier: carrier || "CARRIER",
    service: service || payload.serviceName,
    serviceUpper: (service || payload.serviceName).toUpperCase(),
    weight,
    route: routingCode(payload.to.postalCode, payload.serviceCode),
    tracking: formatTracking(payload.trackingNumber),
    trackingRaw: payload.trackingNumber,
    toLines: addrLines(payload.to),
    fromLines: addrLines(payload.from),
    toBlock: addrLines(payload.to).join("\n"),
    fromBlock: addrLines(payload.from).join("\n"),
    barcode: code128Path(payload.trackingNumber, 16, 8, 368, 58),
    barcodeWide: code128Path(payload.trackingNumber, 24, 10, 352, 64),
    dots: maxicodeDots(payload.maxicodeSeed, 15, 15),
    zone: payload.zone,
    shipDate: payload.shipDate,
    billableLb: payload.billableLb,
  };
}

export type LabelView = ReturnType<typeof labelView>;
