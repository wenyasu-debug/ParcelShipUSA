import { createServerFn } from "@tanstack/react-start";
import { getSql } from "@/lib/db";
import { normalizeTracking } from "@/lib/shipping/label";
import { SERVICE_META, type ServiceCode } from "@/lib/shipping/types";

export type TrackEvent = {
  at: string;
  title: string;
  location: string;
};

export type TrackResult =
  | { found: false }
  | {
      found: true;
      trackingNumber: string;
      serviceName: string;
      status: string;
      fromCity: string;
      fromState: string;
      toCity: string;
      toState: string;
      toPostal: string;
      labeledAt: string;
      transitDays: number;
      events: TrackEvent[];
    };

function eventsFor(args: {
  labeledAt: string;
  transitDays: number;
  fromCity: string;
  fromState: string;
  toCity: string;
  toState: string;
}): TrackEvent[] {
  const origin = new Date(args.labeledAt);
  if (Number.isNaN(origin.getTime())) return [];
  const all: { at: Date; title: string; location: string }[] = [
    {
      at: origin,
      title: "Label created — payment verified",
      location: `${args.fromCity}, ${args.fromState}`,
    },
    {
      at: new Date(origin.getTime() + 90 * 60 * 1000),
      title: "Origin scan",
      location: `${args.fromCity}, ${args.fromState}`,
    },
    {
      at: new Date(origin.getTime() + 16 * 60 * 60 * 1000),
      title: "Departed facility",
      location: `${args.fromCity}, ${args.fromState}`,
    },
  ];
  if (args.transitDays >= 2) {
    all.push({
      at: new Date(origin.getTime() + (args.transitDays - 1) * 24 * 60 * 60 * 1000),
      title: "Arrived at destination facility",
      location: `${args.toCity}, ${args.toState}`,
    });
  }
  all.push({
    at: new Date(origin.getTime() + args.transitDays * 24 * 60 * 60 * 1000 + 4 * 60 * 60 * 1000),
    title: "Delivered",
    location: `${args.toCity}, ${args.toState}`,
  });
  const now = Date.now();
  const visible = all.filter((e) => e.at.getTime() <= now);
  const rows = visible.length > 0 ? visible : all.slice(0, 1);
  return rows
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .map((e) => ({
      at: e.at.toISOString(),
      title: e.title,
      location: e.location,
    }));
}

export const publicTrack = createServerFn({ method: "GET" })
  .validator((tn: string) => normalizeTracking(tn))
  .handler(async ({ data: tn }): Promise<TrackResult> => {
    if (tn.length < 10) return { found: false };
    const sql = await getSql();
    const rows = await sql`
      select tracking_number, service_name, service_code, to_city, to_state, to_postal,
             from_city, from_state, labeled_at, status
      from shipments
      where tracking_number = ${tn} and status = 'labeled'
      limit 1
    `;
    const row = rows[0];
    if (!row || !row.tracking_number) return { found: false };
    const serviceCode = String(row.service_code ?? "ground") as ServiceCode;
    const transitDays = SERVICE_META[serviceCode]?.transitDays ?? 5;
    const labeledAt = String(row.labeled_at ?? "");
    const fromCity = String(row.from_city ?? "");
    const fromState = String(row.from_state ?? "");
    const toCity = String(row.to_city ?? "");
    const toState = String(row.to_state ?? "");
    return {
      found: true,
      trackingNumber: String(row.tracking_number),
      serviceName: String(row.service_name ?? "UPS"),
      status: "in_transit",
      fromCity,
      fromState,
      toCity,
      toState,
      toPostal: String(row.to_postal ?? ""),
      labeledAt,
      transitDays,
      events: eventsFor({
        labeledAt,
        transitDays,
        fromCity,
        fromState,
        toCity,
        toState,
      }),
    };
  });
