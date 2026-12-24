import { buildPlaceIndex, fold, suggest } from '../src/shared/places';
import type { School } from '../src/shared/types';

let id = 0;
const school = (name: string, address: string, district: string, lat: number, lng: number, city: string | null = null): School => ({
  id: ++id, censusNo: String(id), name, schoolType: 'Provincial', district, educationZone: district, city, address,
  latitude: lat, longitude: lng, mediums: ['Sinhala'], gender: 'Mixed', gradeFrom: 1, gradeTo: 13, category: null,
});

const schools = [
  school('Nugegoda Anula Vidyalaya', 'NUGEGODA', 'Colombo', 6.872, 79.889),
  school('Nugegoda St. Johns College', 'HIGH LEVEL ROAD, NUGEGODA', 'Colombo', 6.874, 79.891),
  school('Nugegoda Tamil M.V.', 'NUGEGODA', 'Colombo', 6.876, 79.887),
  school('Colombo Royal College', 'COLOMBO 07', 'Colombo', 6.904, 79.861),
  school('Thissamaharama M.V.', 'THISSAMAHARAMA', 'Hambantota', 6.28, 81.29),
  school('Kohuliyadda K.V.', 'KOHULIYADDA HAKMANA', 'Matara', 6.08, 80.63, 'Hakmana'),
  school('Unmapped V.', 'NOWHERE', 'Colombo', null as unknown as number, null as unknown as number),
];
const index = buildPlaceIndex(schools);

describe('instant search suggestions', () => {
  it('folds common transliteration variants together', () => {
    expect(fold('Thissamaharama')).toBe(fold('Tissamaharama'));
    expect(fold('Rathnapura')).toBe(fold('Ratnapura'));
    expect(fold('Wellawatta')).toBe(fold('Wellawatte'));
    expect(fold('Colombo 07')).toBe(fold('colombo 7'));
    expect(fold('Galle')).not.toBe(fold('Gal'));
  });

  it('suggests a town placed at the middle of its schools, before its schools', () => {
    const r = suggest(index, 'nuge');
    expect(r[0]).toMatchObject({ kind: 'place', name: 'Nugegoda', count: 3, lat: 6.874, lng: 79.889 });
    expect(r.filter((s) => s.kind === 'school').map((s) => s.name)).toContain('Nugegoda Anula Vidyalaya');
  });

  it('finds schools by any word of their name, and places by alternative spellings', () => {
    expect(suggest(index, 'royal col').map((s) => s.name)).toEqual(['Colombo Royal College']);
    expect(suggest(index, 'tissa')[0]).toMatchObject({ kind: 'place', name: 'Thissamaharama' });
    expect(suggest(index, 'colombo 7')[0]).toMatchObject({ kind: 'place', name: 'Colombo 07' });
  });

  it('uses the town from the import as well as address parts, and skips street names', () => {
    expect(suggest(index, 'hakmana').map((s) => s.name)).toContain('Hakmana');
    expect(suggest(index, 'high level').filter((s) => s.kind !== 'school')).toEqual([]);
  });

  it('offers districts, ignores schools without a location, and needs 2 characters', () => {
    expect(suggest(index, 'matara').map((s) => s.name)).toContain('Matara district');
    expect(suggest(index, 'unmapped')).toEqual([]);
    expect(suggest(index, 'n')).toEqual([]);
  });
});
