import { checkCoordinates, isOnLand, kmToCoast, type CheckSchool } from '../src/tools/geocode/coordCheck';

let id = 0;
const school = (name: string, lat: number, lng: number, district = 'Colombo', zone = 'Colombo'): CheckSchool => ({
  id: ++id, censusNo: String(id), name, district, zone, lat, lng,
});

describe('land and sea', () => {
  it('knows Colombo, Kandy and Jaffna are on land', () => {
    expect(isOnLand(6.9271, 79.8612)).toBe(true); // Colombo Fort
    expect(isOnLand(7.2906, 80.6337)).toBe(true); // Kandy
    expect(isOnLand(9.6615, 80.0255)).toBe(true); // Jaffna
  });

  it('puts the two hand-entered points that were off Colombo in the sea', () => {
    expect(isOnLand(6.9639125, 79.5860517)).toBe(false);
    expect(kmToCoast(6.9639125, 79.5860517)).toBeGreaterThan(20);
    expect(isOnLand(6.8743224, 79.7859058)).toBe(false);
    expect(kmToCoast(6.8743224, 79.7859058)).toBeGreaterThan(5);
  });

  it('flags a point in Colombo harbour 0.5 km offshore (St. Anthony\'s, as first entered)', () => {
    const issues = checkCoordinates([school("St. Anthony's Roman Catholic Boys M.V.", 6.9646517, 79.8545942)]);
    expect(issues.map((i) => i.kind)).toEqual(['sea']);
    expect(isOnLand(6.944474, 79.857521)).toBe(true); // its corrected point, Vivekananda Hill
  });

  it('flags a school in the sea but not one on the beach', () => {
    const issues = checkCoordinates([school('Offshore V.', 6.9639, 79.586), school('Colombo V.', 6.9271, 79.8612)]);
    expect(issues.filter((i) => i.kind === 'sea').map((i) => i.school.name)).toEqual(['Offshore V.']);
  });
});

describe('district and zone', () => {
  const cluster = (district: string, zone: string, lat: number, lng: number, n = 8) =>
    Array.from({ length: n }, (_, i) => school(`${district} School ${i}`, lat + i * 0.004, lng + (i % 3) * 0.004, district, zone));

  it('flags a school sitting among another district\'s schools', () => {
    const kandy = cluster('Kandy', 'Kandy', 7.29, 80.63);
    const colombo = cluster('Colombo', 'Colombo', 6.9, 79.86);
    const stray = school('Misplaced V.', 7.3, 80.635, 'Colombo', 'Colombo');
    const issues = checkCoordinates([...kandy, ...colombo, stray]);
    expect(issues.map((i) => [i.kind, i.school.name])).toEqual([['district', 'Misplaced V.']]);
  });

  it('flags a school far from every other school of its zone', () => {
    const zone = cluster('Kandy', 'Katugastota', 7.33, 80.62);
    const far = school('Lonely K.V.', 7.33, 80.82, 'Kandy', 'Katugastota'); // 22 km east
    const issues = checkCoordinates([...zone, ...cluster('Kandy', 'Kandy', 7.33, 80.84), far]);
    expect(issues.filter((i) => i.kind === 'zone').map((i) => i.school.name)).toEqual(['Lonely K.V.']);
  });
});

describe('shared points', () => {
  it('flags schools from different places at one exact point, but not schools on one campus', () => {
    const issues = checkCoordinates([
      school('Koduwamadu Shakthi Vidyalaya', 7.6, 81.6, 'Batticaloa', 'Paddiruppu'),
      school('Irunooruvil G.T.M.S.', 7.6, 81.6, 'Batticaloa', 'Paddiruppu'),
      school('Rambuka Maha Vidyalaya', 7.1, 80.3, 'Kegalle', 'Kegalle'),
      school('Rambuka Primary School', 7.1, 80.3, 'Kegalle', 'Kegalle'),
    ]);
    expect(issues.filter((i) => i.kind === 'shared').map((i) => i.school.name).sort()).toEqual([
      'Irunooruvil G.T.M.S.',
      'Koduwamadu Shakthi Vidyalaya',
    ]);
  });

  const shared = (...names: string[]) =>
    checkCoordinates(names.map((n) => school(n, 7.6, 81.6))).filter((i) => i.kind === 'shared').map((i) => i.school.name);

  it.each([
    ['Asikulam G.T.M.S.', 'Kothandar Nochchikkulam G.T.M.S.'],
    ['Eralakulam G.T.M.S.', 'Mandur 16 G.T.M.S.'],
    ['Alpha Sinhala Vidyalaya', 'Beta S.V.'],
    ['Alpha Muslim Vidyalaya', 'Beta Mu.V.'],
  ])('flags %s and %s, which have only the language or community word in common', (a, b) => {
    expect(shared(a, b)).toEqual([a, b]);
  });

  it('still accepts one campus when the names share a place as well as the language word', () => {
    expect(shared('Mandur Tamil Maha Vidyalaya', 'Mandur G.T.M.S.')).toEqual([]);
  });
});
