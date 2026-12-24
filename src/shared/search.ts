import type {
  School,
  SchoolResult,
  SearchFilters,
  SearchQuery,
  SearchSummary,
} from './types';
import { haversineKm, isWithinRadius } from './geo';

/**
 * Returns true when a school satisfies every selected (non-empty) filter.
 *
 * Medium semantics (parent-oriented):
 *  - `Sinhala` → school offers Sinhala medium (including bilingual schools)
 *  - `Tamil`   → school offers Tamil medium (including bilingual schools)
 *  - `Both`    → school offers both Sinhala and Tamil medium
 * Gender semantics: a mixed school admits both boys and girls, so
 *  - `Boys`  → boys' schools and mixed schools
 *  - `Girls` → girls' schools and mixed schools
 *  - `Mixed` → mixed schools only
 * School type `Both` (or unset) means no restriction.
 */
export function matchesFilters(school: School, filters: SearchFilters): boolean {
  const { medium, gender, schoolType, district, grade1, yearSpan } = filters;

  if (medium) {
    const m = school.mediums;
    const ok =
      medium === 'Both'
        ? m.includes('Sinhala') && m.includes('Tamil')
        : m.includes(medium);
    if (!ok) return false;
  }
  if (gender) {
    const ok = gender === 'Mixed' ? school.gender === 'Mixed' : school.gender === gender || school.gender === 'Mixed';
    if (!ok) return false;
  }
  if (schoolType && schoolType !== 'Both' && school.schoolType !== schoolType) return false;
  if (district && (school.district ?? '').toLowerCase() !== district.toLowerCase()) return false;
  if (grade1 && school.gradeFrom !== 1) return false;
  if (yearSpan && `${school.gradeFrom}-${school.gradeTo}` !== yearSpan) return false;
  return true;
}

/** Stable ordering: nearest first, then by name for equal distances. */
export function compareByDistance(a: SchoolResult, b: SchoolResult): number {
  return a.distanceKm - b.distanceKm || a.name.localeCompare(b.name);
}

export function summarise(results: SchoolResult[]): SearchSummary {
  const byType = { National: 0, Provincial: 0, Unspecified: 0 };
  for (const r of results) {
    if (r.schoolType === 'National') byType.National++;
    else if (r.schoolType === 'Provincial') byType.Provincial++;
    else byType.Unspecified++;
  }
  return { total: results.length, byType };
}

/**
 * Schools that are closer to `location` than `target` (strictly), matching the
 * filters: everything inside the circle centred on home that reaches the target.
 * The search radius plays no part; the target itself is excluded.
 */
export function schoolsCloserThan(
  schools: Iterable<School>,
  location: SearchQuery['location'],
  target: School,
  filters: SearchFilters,
): { target: SchoolResult; results: SchoolResult[]; summary: SearchSummary } | null {
  if (target.latitude === null || target.longitude === null) return null;
  const targetKm = haversineKm(location, { lat: target.latitude, lng: target.longitude });
  const { results } = searchSchools(schools, { ...filters, location, radiusKm: targetKm });
  const closer = results.filter((r) => r.id !== target.id && r.distanceKm < targetKm - 1e-9);
  return {
    target: { ...target, latitude: target.latitude, longitude: target.longitude, distanceKm: targetKm },
    results: closer,
    summary: summarise(closer),
  };
}

/**
 * The single search pipeline used by the API. Map markers, the results list and
 * the counts are all derived from the array this returns, so they cannot disagree.
 */
export function searchSchools(
  schools: Iterable<School>,
  query: SearchQuery,
): { results: SchoolResult[]; summary: SearchSummary } {
  const results: SchoolResult[] = [];
  for (const s of schools) {
    if (s.latitude === null || s.longitude === null) continue; // AC: no coords → not searchable
    if (!matchesFilters(s, query)) continue;
    const distanceKm = haversineKm(query.location, { lat: s.latitude, lng: s.longitude });
    if (!isWithinRadius(distanceKm, query.radiusKm)) continue;
    results.push({ ...s, latitude: s.latitude, longitude: s.longitude, distanceKm });
  }
  results.sort(compareByDistance);
  return { results, summary: summarise(results) };
}
