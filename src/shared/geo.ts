import type { LatLng } from './types';
import { SRI_LANKA_BOUNDS } from './constants';

/** Mean Earth radius in kilometres (IUGG). */
export const EARTH_RADIUS_KM = 6371.0088;

const toRad = (deg: number) => (deg * Math.PI) / 180;

/**
 * Straight-line (great-circle) distance between two points in kilometres,
 * using the haversine formula. Accurate to well under 0.5% at city scale.
 */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Tolerance applied to the inclusive radius check so that a school sitting exactly
 * on the boundary is not excluded by floating-point noise (≈ 1 mm).
 */
export const RADIUS_EPSILON_KM = 1e-6;

export function isWithinRadius(distanceKm: number, radiusKm: number): boolean {
  return distanceKm <= radiusKm + RADIUS_EPSILON_KM;
}

/**
 * Bounding box that fully contains a circle of `radiusKm` around `center`.
 * Used as a cheap SQL pre-filter before the exact haversine check.
 */
export function boundingBox(center: LatLng, radiusKm: number) {
  const latDelta = (radiusKm / EARTH_RADIUS_KM) * (180 / Math.PI);
  const cosLat = Math.max(Math.cos(toRad(center.lat)), 1e-6);
  const lngDelta = latDelta / cosLat;
  return {
    minLat: center.lat - latDelta,
    maxLat: center.lat + latDelta,
    minLng: center.lng - lngDelta,
    maxLng: center.lng + lngDelta,
  };
}

export function isFiniteCoordinate(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

type Bounds = typeof SRI_LANKA_BOUNDS;
const inBounds = (lat: number, lng: number, b: Bounds) =>
  lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng;

export const isInSriLanka = (lat: number, lng: number) => inBounds(lat, lng, SRI_LANKA_BOUNDS);

export type CoordinateCheck =
  | { status: 'valid'; lat: number; lng: number; warnings: string[] }
  | { status: 'missing' }
  | { status: 'invalid'; reason: string };

/**
 * Validate a pair of raw coordinates from the dataset.
 * - Missing either value → `missing` (school is kept but not searchable).
 * - Values that are obviously swapped (lng in the lat column) are corrected with a warning.
 * - Points outside Sri Lanka → `invalid`.
 */
export function checkCoordinates(rawLat: unknown, rawLng: unknown): CoordinateCheck {
  const lat = toNumber(rawLat);
  const lng = toNumber(rawLng);
  if (lat === null || lng === null) {
    if (lat === null && lng === null) return { status: 'missing' };
    return { status: 'invalid', reason: 'Only one of latitude/longitude is present' };
  }
  if (lat === 0 && lng === 0) return { status: 'invalid', reason: 'Coordinates are 0,0' };

  const warnings: string[] = [];
  let la = lat;
  let ln = lng;
  if (!isInSriLanka(la, ln) && isInSriLanka(ln, la)) {
    [la, ln] = [ln, la];
    warnings.push('Latitude and longitude appeared swapped and were corrected');
  }
  if (!isFiniteCoordinate(la, ln)) return { status: 'invalid', reason: 'Coordinates out of range' };
  if (!isInSriLanka(la, ln)) {
    return { status: 'invalid', reason: `Coordinates (${lat}, ${lng}) are outside Sri Lanka` };
  }
  return { status: 'valid', lat: la, lng: ln, warnings };
}

function toNumber(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim();
  if (!s) return null;
  const n = Number(s.replace(/[°\s]/g, ''));
  return Number.isFinite(n) ? n : null;
}
