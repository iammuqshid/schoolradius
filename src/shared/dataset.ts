/**
 * The whole school list as one compact JSON file, so the site can run without a server:
 * the import writes it (public/data/schools.json) and the browser searches it locally.
 *
 * Each school is a fixed-order array instead of an object, which keeps the file small:
 * about 10,000 schools ≈ 1.2 MB raw, ≈ 250 KB compressed.
 */
import { boundingBox, haversineKm } from './geo';
import { matchesFilters, schoolsCloserThan, searchSchools } from './search';
import { slugify } from './slug';
import type {
  CloserResponse,
  Gender,
  LatLng,
  Medium,
  MetaResponse,
  OverviewPoint,
  School,
  SchoolType,
  SearchFilters,
  SearchQuery,
  SearchResponse,
} from './types';

/** [id, census, name, type N|P|'', district#, zone#, city, address, lat, lng, medium bits S=1 T=2 E=4, gender B|G|M|'', gradeFrom, gradeTo, category] */
export type PackedSchool = [
  number,
  string | null,
  string,
  'N' | 'P' | '',
  number,
  number,
  string | null,
  string | null,
  number | null,
  number | null,
  number,
  'B' | 'G' | 'M' | '',
  number | null,
  number | null,
  string | null,
];

export interface Dataset {
  version: 1;
  generatedAt: string;
  lastImport: MetaResponse['lastImport'];
  districts: string[];
  zones: string[];
  schools: PackedSchool[];
}

const round5 = (v: number | null) => (v === null ? null : Math.round(v * 1e5) / 1e5);

export function packDataset(schools: School[], lastImport: MetaResponse['lastImport'], generatedAt = new Date().toISOString()): Dataset {
  const districts = [...new Set(schools.map((s) => s.district ?? ''))].sort();
  const zones = [...new Set(schools.map((s) => s.educationZone ?? ''))].sort();
  const di = new Map(districts.map((d, i) => [d, i]));
  const zi = new Map(zones.map((z, i) => [z, i]));
  return {
    version: 1,
    generatedAt,
    lastImport,
    districts,
    zones,
    schools: schools.map((s) => [
      s.id,
      s.censusNo,
      s.name,
      s.schoolType === 'National' ? 'N' : s.schoolType === 'Provincial' ? 'P' : '',
      di.get(s.district ?? '')!,
      zi.get(s.educationZone ?? '')!,
      s.city,
      s.address,
      round5(s.latitude),
      round5(s.longitude),
      (s.mediums.includes('Sinhala') ? 1 : 0) | (s.mediums.includes('Tamil') ? 2 : 0) | (s.mediums.includes('English') ? 4 : 0),
      s.gender === 'Boys' ? 'B' : s.gender === 'Girls' ? 'G' : s.gender === 'Mixed' ? 'M' : '',
      s.gradeFrom,
      s.gradeTo,
      s.category,
    ]),
  };
}

const TYPE: Record<string, SchoolType | null> = { N: 'National', P: 'Provincial', '': null };
const GENDER: Record<string, Gender | null> = { B: 'Boys', G: 'Girls', M: 'Mixed', '': null };

export function unpackSchools(d: Dataset): School[] {
  return d.schools.map(([id, censusNo, name, t, di, zi, city, address, lat, lng, m, g, gradeFrom, gradeTo, category]) => {
    const mediums: Medium[] = [];
    if (m & 1) mediums.push('Sinhala');
    if (m & 2) mediums.push('Tamil');
    if (m & 4) mediums.push('English');
    return {
      id,
      censusNo,
      name,
      schoolType: TYPE[t],
      district: d.districts[di] || null,
      educationZone: d.zones[zi] || null,
      city,
      address,
      latitude: lat,
      longitude: lng,
      mediums,
      gender: GENDER[g],
      gradeFrom,
      gradeTo,
      category,
    };
  });
}

/** Same figures the server's /api/meta used to return. */
export function computeMeta(schools: School[], lastImport: MetaResponse['lastImport']): MetaResponse {
  const located = schools.filter((s) => s.latitude !== null && s.longitude !== null);
  const spans = new Map<string, { from: number; to: number; count: number }>();
  for (const s of located) {
    if (s.gradeFrom === null || s.gradeTo === null) continue;
    const k = `${s.gradeFrom}-${s.gradeTo}`;
    const e = spans.get(k) ?? { from: s.gradeFrom, to: s.gradeTo, count: 0 };
    e.count++;
    spans.set(k, e);
  }
  return {
    districts: [...new Set(located.map((s) => s.district).filter((d): d is string => !!d))].sort(),
    hasGradeData: schools.some((s) => s.gradeFrom !== null),
    yearSpans: [...spans.entries()]
      .sort(([, a], [, b]) => a.from - b.from || a.to - b.to)
      .map(([span, e]) => ({ span, count: e.count })),
    totals: { schools: schools.length, searchable: located.length, withoutCoordinates: schools.length - located.length },
    lastImport,
  };
}

const round3 = (km: number) => Math.round(km * 1000) / 1000;

/** Everything the app needs, answered in memory. */
export class SchoolIndex {
  readonly schools: School[];
  readonly meta: MetaResponse;
  private readonly byId: Map<number, School>;
  private readonly located: School[];

  constructor(schools: School[], lastImport: MetaResponse['lastImport']) {
    this.schools = schools;
    this.meta = computeMeta(schools, lastImport);
    this.byId = new Map(schools.map((s) => [s.id, s]));
    this.located = schools.filter((s) => s.latitude !== null && s.longitude !== null);
  }

  static fromDataset(d: Dataset) {
    return new SchoolIndex(unpackSchools(d), d.lastImport);
  }

  get(id: number): School | null {
    return this.byId.get(id) ?? null;
  }

  /** Located schools inside the bounding box of a circle (the exact radius check happens in searchSchools). */
  near(center: LatLng, radiusKm: number): School[] {
    if (!Number.isFinite(radiusKm)) return this.located; // any distance: the whole island
    const b = boundingBox(center, radiusKm);
    return this.located.filter((s) => s.latitude! >= b.minLat && s.latitude! <= b.maxLat && s.longitude! >= b.minLng && s.longitude! <= b.maxLng);
  }

  search(query: SearchQuery): SearchResponse {
    const { results, summary } = searchSchools(this.near(query.location, query.radiusKm), query);
    return { query, summary, results: results.map((r) => ({ ...r, distanceKm: round3(r.distanceKm) })) };
  }

  /** Schools closer to home than school `id`; null if the school is unknown or has no location. */
  closer(id: number, location: LatLng, filters: SearchFilters): CloserResponse | null {
    const target = this.get(id);
    if (!target || target.latitude === null || target.longitude === null) return null;
    const targetKm = haversineKm(location, { lat: target.latitude, lng: target.longitude });
    const out = schoolsCloserThan(this.near(location, targetKm), location, target, filters)!;
    return {
      query: { ...filters, location, radiusKm: round3(out.target.distanceKm) },
      target: { ...out.target, distanceKm: round3(out.target.distanceKm) },
      summary: out.summary,
      results: out.results.map((r) => ({ ...r, distanceKm: round3(r.distanceKm) })),
    };
  }

  /** Located schools as compact map points, optionally limited by the (non-radius) filters. */
  overview(filters?: SearchFilters): OverviewPoint[] {
    const list = filters ? this.located.filter((s) => matchesFilters(s, filters)) : this.located;
    return list.map((s) => [
      s.id,
      s.latitude!,
      s.longitude!,
      s.schoolType === 'National' ? 'N' : s.schoolType === 'Provincial' ? 'P' : 'U',
      s.name,
    ]);
  }

  /** The `n` nearest located schools to a school (for its page). */
  nearest(s: School, n: number): { school: School; km: number }[] {
    if (s.latitude === null || s.longitude === null) return [];
    const here = { lat: s.latitude, lng: s.longitude };
    return this.near(here, 8)
      .filter((o) => o.id !== s.id)
      .map((o) => ({ school: o, km: haversineKm(here, { lat: o.latitude!, lng: o.longitude! }) }))
      .sort((a, b) => a.km - b.km)
      .slice(0, n);
  }
}

/** Stable page path for a school: /school/<census>-<name-slug>/ (falls back to the id). */
export const schoolPath = (s: Pick<School, 'id' | 'censusNo' | 'name'>) => `/school/${s.censusNo ?? `id${s.id}`}-${slugify(s.name)}/`;
export const districtPath = (district: string) => `/district/${slugify(district)}/`;
