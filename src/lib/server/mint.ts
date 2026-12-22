import { ozToLb } from "@/lib/format";
import { buyEasyPostLabel } from "@/lib/shipping/easypost";
import { buildLabelPayload, makeTrackingNumber } from "@/lib/shipping/label";
import type { LabelPayload, ServiceCode, ShipmentRow } from "@/lib/shipping/types";
import { loadEasyPostCredentials } from "./ups";
import { shipmentFrom, shipmentTo } from "./map";

export async function mintLabel(s: ShipmentRow): Promise<{
  trackingNumber: string;
  payload: LabelPayload;
  upsShipmentId: string | null;
}> {
  const service = s.serviceCode as ServiceCode;
  const from = shipmentFrom(s);
  const to = shipmentTo(s);
  const pkg = {
    weightLb: ozToLb(s.weightOz),
    lengthIn: s.lengthIn,
    widthIn: s.widthIn,
    heightIn: s.heightIn,
    packageType: s.packageType,
  };

  const creds = await loadEasyPostCredentials();
  if (creds) {
    const shipped = await buyEasyPostLabel({
      creds,
      from,
      to,
      pkg,
      serviceCode: service,
      simpleRateCode: s.simpleRateCode,
    });
    const payload = buildLabelPayload({
      trackingNumber: shipped.trackingNumber,
      serviceCode: service,
      serviceName: s.serviceName,
      zone: s.zone ?? 5,
      billableLb: s.billableLb ?? 1,
      from,
      to,
      lengthIn: s.lengthIn,
      widthIn: s.widthIn,
      heightIn: s.heightIn,
    });
    payload.source = "ups";
    payload.labelImageBase64 = shipped.labelImageBase64;
    payload.labelImageFormat = shipped.labelImageFormat;
    payload.labelPdfBase64 = shipped.labelPdfBase64;
    return {
      trackingNumber: shipped.trackingNumber,
      payload,
      upsShipmentId: shipped.shipmentId,
    };
  }

  const tracking = makeTrackingNumber(s.id, service);
  const payload = buildLabelPayload({
    trackingNumber: tracking,
    serviceCode: service,
    zone: s.zone ?? 5,
    billableLb: s.billableLb ?? 1,
    from,
    to,
    lengthIn: s.lengthIn,
    widthIn: s.widthIn,
    heightIn: s.heightIn,
  });
  payload.source = "waybill";
  return { trackingNumber: tracking, payload, upsShipmentId: null };
}
