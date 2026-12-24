import { coreTokens, isGirls, isJunior, parseOsmPlaces, PlaceIndex, townCandidates, type OfficialSchool } from '../src/tools/geocode/osmMatch';

// Fictional OSM place extract: positions are arbitrary test points.
const placesJson = {
  elements: [
    { type: 'node', id: 10, lat: 6.838, lon: 79.865, tags: { place: 'suburb', name: 'Mount Lavinia' } },
    { type: 'way', id: 11, center: { lat: 6.885, lon: 79.906 }, tags: { place: 'suburb', name: 'Madiwela' } },
    { type: 'node', id: 12, lat: 6.907, lon: 79.864, tags: { place: 'suburb', name: 'Cinnamon Gardens' } },
    { type: 'node', id: 13, lat: 6.9, lon: 79.9, tags: { place: 'suburb', 'name:si': 'පාසල' } }, // no Latin name
  ],
};
const places = parseOsmPlaces(placesJson as unknown as Parameters<typeof parseOsmPlaces>[0]);
const school = (id: number, name: string, address: string, district = 'Colombo'): OfficialSchool => ({
  id, censusNo: String(id), name, district, city: null, address,
});

describe('school name and town helpers', () => {
  it('parses OSM places (nodes and ways), skipping ones without a Latin-script name', () => {
    expect(places.map((p) => p.name)).toEqual(['Mount Lavinia', 'Madiwela', 'Cinnamon Gardens']);
    expect(places[1]).toMatchObject({ lat: 6.885, lng: 79.906 });
  });

  it('expands Ministry abbreviations and ignores generic words', () => {
    expect([...coreTokens('Sri Rahula M.V.')]).toEqual([...coreTokens('Sri Rahula Maha Vidyalaya')]);
    expect(coreTokens('Kotahena M.M.V.')).toEqual(coreTokens('Kotahena Madhya Maha Vidyalaya'));
  });

  it('maps Colombo postal areas to suburb names', () => {
    expect(townCandidates(school(1, 'X', 'COLOMBO 07'))).toContain('Cinnamon Gardens');
  });

  it("recognises girls' and junior school names", () => {
    expect(isGirls('Musaeus B.M.V.')).toBe(true);
    expect(isGirls('Royal College')).toBe(false);
    expect(isJunior('Thurstan K.V.')).toBe(true);
    expect(isJunior('Thurstan College')).toBe(false);
  });

  it('finds a town by name, including spelling variants', () => {
    const idx = new PlaceIndex(places);
    expect(idx.find('Mt. Lavinia', null)[0]?.lat).toBeCloseTo(6.838);
  });
});
