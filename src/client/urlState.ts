/**
 * Keeps the current view in the page address, so a refresh, a bookmark or a
 * shared link shows the same home, filters and comparison.
 *
 *   ?lat=6.89643&lng=79.85962&place=Bambalapitiya&r=3&medium=Sinhala&for=Girls&type=National&district=Colombo&span=1-13&closer=8
 *   (g1=1 = any span starting at Grade 1)
 */
import type { Gender, MediumFilter, SchoolTypeFilter } from '../shared/types';
import { GENDERS, MAX_RADIUS_KM, MEDIUM_FILTERS, MIN_RADIUS_KM, SCHOOL_TYPE_FILTERS } from '../shared/constants';
import { isInSriLanka } from '../shared/geo';

export interface UrlFilters {
  medium: MediumFilter | '';
  gender: Gender | '';
  schoolType: SchoolTypeFilter;
  district: string;
  /** null = any distance */
  radiusKm: number | null;
  grade1: boolean;
  yearSpan: string;
}

export interface UrlState {
  home: { lat: number; lng: number; label: string | null } | null;
  filters: Partial<UrlFilters>;
  closerId: number | null;
}

const pick = <T extends string>(v: string | null, allowed: readonly T[]): T | undefined =>
  allowed.find((a) => a.toLowerCase() === (v ?? '').toLowerCase());

export function parseUrlState(search: string): UrlState {
  const q = new URLSearchParams(search);
  const lat = Number(q.get('lat'));
  const lng = Number(q.get('lng'));
  const home =
    q.has('lat') && q.has('lng') && Number.isFinite(lat) && Number.isFinite(lng) && isInSriLanka(lat, lng)
      ? { lat, lng, label: q.get('place')?.slice(0, 120) || null }
      : null;

  const filters: Partial<UrlFilters> = {};
  const r = Number(q.get('r'));
  if (q.get('r') === 'any') filters.radiusKm = null;
  else if (q.has('r') && Number.isFinite(r) && r >= MIN_RADIUS_KM && r <= MAX_RADIUS_KM) filters.radiusKm = r;
  const medium = pick(q.get('medium'), MEDIUM_FILTERS);
  if (medium) filters.medium = medium;
  const gender = pick(q.get('for'), GENDERS);
  if (gender) filters.gender = gender;
  const type = pick(q.get('type'), SCHOOL_TYPE_FILTERS);
  if (type) filters.schoolType = type;
  const district = q.get('district');
  if (district && district.length <= 60) filters.district = district;
  if (q.get('g1') === '1') filters.grade1 = true;
  const span = q.get('span');
  if (span && /^\d{1,2}-\d{1,2}$/.test(span)) filters.yearSpan = span;

  const closer = Number(q.get('closer'));
  return { home, filters, closerId: Number.isInteger(closer) && closer > 0 ? closer : null };
}

export function buildUrlSearch(s: {
  home: UrlState['home'];
  filters: UrlFilters;
  closerId: number | null;
  searched: boolean;
}): string {
  const q = new URLSearchParams();
  if (s.home) {
    q.set('lat', s.home.lat.toFixed(5));
    q.set('lng', s.home.lng.toFixed(5));
    if (s.home.label) q.set('place', s.home.label);
  }
  const f = s.filters;
  // No r = any distance (the default); older links with r=any still work.
  if (f.radiusKm !== null && Number.isFinite(f.radiusKm)) q.set('r', String(f.radiusKm));
  if (f.medium) q.set('medium', f.medium);
  if (f.gender) q.set('for', f.gender);
  if (f.schoolType !== 'Both') q.set('type', f.schoolType);
  if (f.district) q.set('district', f.district);
  if (f.grade1) q.set('g1', '1');
  if (f.yearSpan) q.set('span', f.yearSpan);
  if (s.closerId !== null && s.searched) q.set('closer', String(s.closerId));
  const str = q.toString();
  return str ? `?${str}` : '';
}
