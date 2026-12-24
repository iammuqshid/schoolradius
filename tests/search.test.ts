import { matchesFilters, schoolsCloserThan, searchSchools, summarise } from '../src/shared/search';
import { HOME, fixtureSchools, northOf, school } from './fixtures';

const names = (r: { name: string }[]) => r.map((s) => s.name[0]).join('');

describe('searchSchools – radius', () => {
  const all = fixtureSchools();

  it('returns only schools within the radius, nearest first', () => {
    const { results } = searchSchools(all, { location: HOME, radiusKm: 3 });
    expect(names(results)).toBe('AGBC');
    const d = results.map((r) => r.distanceKm);
    expect(d).toEqual([...d].sort((a, b) => a - b));
  });

  it('includes a school exactly on the radius boundary', () => {
    const { results } = searchSchools(all, { location: HOME, radiusKm: 2.5 });
    expect(names(results)).toContain('C');
  });

  it('never returns schools without coordinates', () => {
    const { results } = searchSchools(all, { location: HOME, radiusKm: 50 });
    expect(results.find((r) => r.name.startsWith('F'))).toBeUndefined();
    expect(results).toHaveLength(6);
  });

  it('breaks distance ties by name', () => {
    const tie = [
      school({ name: 'Zeta', latitude: northOf(HOME.lat, 1) }),
      school({ name: 'Alpha', latitude: northOf(HOME.lat, 1) }),
    ];
    expect(searchSchools(tie, { location: HOME, radiusKm: 2 }).results.map((r) => r.name)).toEqual(['Alpha', 'Zeta']);
  });

  it('returns an empty result with zero counts when nothing is in range', () => {
    const r = searchSchools(all, { location: { lat: 6.3, lng: 80.2 }, radiusKm: 1 });
    expect(r.results).toEqual([]);
    expect(r.summary).toEqual({ total: 0, byType: { National: 0, Provincial: 0, Unspecified: 0 } });
  });
});

describe('matchesFilters', () => {
  const [a, b, c, d] = fixtureSchools();

  it('medium Sinhala includes Sinhala-only, bilingual and Sinhala+English schools', () => {
    expect([a, b, c, d].filter((s) => matchesFilters(s, { medium: 'Sinhala' })).map((s) => s.name[0])).toEqual(['A', 'C', 'D']);
  });
  it('medium Tamil includes Tamil-only and bilingual schools', () => {
    expect([a, b, c, d].filter((s) => matchesFilters(s, { medium: 'Tamil' })).map((s) => s.name[0])).toEqual(['B', 'C']);
  });
  it('medium Both requires Sinhala and Tamil', () => {
    expect([a, b, c, d].filter((s) => matchesFilters(s, { medium: 'Both' })).map((s) => s.name[0])).toEqual(['C']);
  });
  it('filters by gender, with mixed schools counting for boys and for girls', () => {
    expect(matchesFilters(a, { gender: 'Boys' })).toBe(true); // boys' school
    expect(matchesFilters(a, { gender: 'Girls' })).toBe(false);
    expect(matchesFilters(a, { gender: 'Mixed' })).toBe(false);
    expect(matchesFilters(b, { gender: 'Girls' })).toBe(true); // girls' school
    expect(matchesFilters(b, { gender: 'Boys' })).toBe(false);
    expect(matchesFilters(c, { gender: 'Boys' })).toBe(true); // mixed school
    expect(matchesFilters(c, { gender: 'Girls' })).toBe(true);
    expect(matchesFilters(c, { gender: 'Mixed' })).toBe(true);
  });
  it('school type Both means no restriction', () => {
    expect(matchesFilters(a, { schoolType: 'Both' })).toBe(true);
    expect(matchesFilters(a, { schoolType: 'Provincial' })).toBe(false);
  });
  it('filters by district, case-insensitively', () => {
    expect(matchesFilters(d, { district: 'gampaha' })).toBe(true);
    expect(matchesFilters(a, { district: 'Gampaha' })).toBe(false);
  });
  it('"only schools with Grade 1" hides schools that start later or have no grade data', () => {
    const g6 = school({ name: 'Senior only', gradeFrom: 6, gradeTo: 13 });
    const unknown = school({ name: 'Unknown span', gradeFrom: null, gradeTo: null });
    expect(matchesFilters(a, { grade1: true })).toBe(true);
    expect(matchesFilters(g6, { grade1: true })).toBe(false);
    expect(matchesFilters(unknown, { grade1: true })).toBe(false);
    expect(matchesFilters(g6, {})).toBe(true);
  });

  it('filters by exact year span', () => {
    const g6 = school({ name: 'Senior only', gradeFrom: 6, gradeTo: 13 });
    const primary = school({ name: 'Primary', gradeFrom: 1, gradeTo: 5 });
    expect(matchesFilters(g6, { yearSpan: '6-13' })).toBe(true);
    expect(matchesFilters(a, { yearSpan: '6-13' })).toBe(false); // a is 1-13
    expect(matchesFilters(primary, { yearSpan: '1-5' })).toBe(true);
    expect(matchesFilters(primary, { yearSpan: '1-13' })).toBe(false);
  });

  it('applies every selected filter together', () => {
    const all = fixtureSchools();
    const { results } = searchSchools(all, {
      location: HOME,
      radiusKm: 5,
      medium: 'Sinhala',
      schoolType: 'National',
      gender: 'Mixed',
    });
    expect(names(results)).toBe('D');
  });
});

describe('summary counts', () => {
  it('counts totals and the National / Provincial breakdown from the same results', () => {
    const { results, summary } = searchSchools(fixtureSchools(), { location: HOME, radiusKm: 5 });
    expect(summary.total).toBe(results.length);
    expect(summary.byType).toEqual({ National: 2, Provincial: 2, Unspecified: 1 });
    expect(summary.byType.National + summary.byType.Provincial + summary.byType.Unspecified).toBe(summary.total);
  });

  it('updates when the filters change', () => {
    const all = fixtureSchools();
    const wide = searchSchools(all, { location: HOME, radiusKm: 5 }).summary;
    const nat = searchSchools(all, { location: HOME, radiusKm: 5, schoolType: 'National' }).summary;
    expect(wide.total).toBe(5);
    expect(nat).toEqual({ total: 2, byType: { National: 2, Provincial: 0, Unspecified: 0 } });
  });

  it('summarise() of an empty list is all zeros', () => {
    expect(summarise([])).toEqual({ total: 0, byType: { National: 0, Provincial: 0, Unspecified: 0 } });
  });
});

describe('schoolsCloserThan', () => {
  const all = fixtureSchools(); // A 0.5, G 1, B 1.5, C 2.5, D 4, E 12 km; F has no coordinates
  const byName = (l: string) => all.find((s) => s.name.startsWith(l))!;

  it('returns the schools strictly closer to home than the chosen one, nearest first', () => {
    const r = schoolsCloserThan(all, HOME, byName('D'), {})!;
    expect(r.target.distanceKm).toBeCloseTo(4, 6);
    expect(names(r.results)).toBe('AGBC');
    expect(r.summary).toEqual({ total: 4, byType: { National: 1, Provincial: 2, Unspecified: 1 } });
  });

  it('applies the filters but not the chosen school\'s own type', () => {
    const r = schoolsCloserThan(all, HOME, byName('D'), { schoolType: 'Provincial', gender: 'Girls' })!;
    expect(names(r.results)).toBe('BC'); // girls' + mixed Provincial schools
  });

  it('is empty for the nearest school, and excludes a school at exactly the same distance', () => {
    expect(schoolsCloserThan(all, HOME, byName('A'), {})!.results).toEqual([]);
    const twin = school({ name: 'Twin of C', latitude: byName('C').latitude });
    expect(schoolsCloserThan([...all, twin], HOME, byName('C'), {})!.results.map((r) => r.name)).not.toContain('Twin of C');
  });

  it('returns null for a school without coordinates', () => {
    expect(schoolsCloserThan(all, HOME, byName('F'), {})).toBeNull();
  });
});
