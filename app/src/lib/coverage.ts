import { settings } from "./db";

/**
 * C5-04, C6-04, X-07: is a location within the service radius of the base?
 * Great-circle distance from coordinates the client gave from their own
 * device; no third-party geocoder. With no coordinates the answer is
 * "unknown", never "inside" — the office checks the address by hand.
 */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export type Coverage = { status: "inside" | "outside" | "unknown"; km?: number; radius: number };

export async function coverage(lat: number | null, lng: number | null): Promise<Coverage> {
  const s = await settings();
  const radius = Number(s.service_radius_km) || 15;
  const bLat = Number(s.service_base_lat);
  const bLng = Number(s.service_base_lng);
  if (lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(bLat) || !Number.isFinite(bLng)) {
    return { status: "unknown", radius };
  }
  const km = Math.round(distanceKm(bLat, bLng, lat, lng) * 10) / 10;
  return { status: km <= radius ? "inside" : "outside", km, radius };
}

/** Parse a posted coordinate; NaN and out-of-range become null. */
export function coord(v: FormDataEntryValue | null, max: number): number | null {
  const n = typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && Math.abs(n) <= max ? n : null;
}
