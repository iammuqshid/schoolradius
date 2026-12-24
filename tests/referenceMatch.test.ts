import { matchReference, type OfficialSchool, type ReferenceSchool } from '../src/tools/geocode/referenceMatch';

// Fictional records shaped like the Ministry list and a national schools CSV.
const off = (id: number, name: string, address: string, censusNo: string | null = null, district = 'Colombo'): OfficialSchool => ({
  id, censusNo, name, district, city: null, address,
});
const ref = (id: string, name: string, census: number | null = null, district = 'Colombo', lat = 6.9, lng = 79.86): ReferenceSchool => ({
  ref: id, name, district, lat, lng, census,
});

describe('matchReference', () => {
  it('matches census numbers only when unique in the file and the names agree', () => {
    const res = matchReference(
      [off(1, 'Colombo Royal College', 'COLOMBO 07', '45'), off(2, 'Kotahena M.M.V.', 'COLOMBO 13', '23')],
      [ref('a', 'COLOMBO ROYAL COLLEGE', 45), ref('b', 'COLOMBO CENTRAL HINDU M.V.', 23), ref('c', 'KOTAHENA M.M.V.', 23)],
    );
    expect(res.map((r) => [r.school.id, r.tier, r.ref?.ref])).toEqual([
      [1, 'census', 'a'],
      [2, 'name', 'c'], // duplicate census 23 ignored; matched by name instead
    ]);
  });

  it('matches names written without the town prefix or with different punctuation', () => {
    const res = matchReference(
      [
        off(1, 'Narahenpita Sujatha B.V.', 'NARAHENPITA, COLOMBO 05'),
        off(2, "Dematagoda St. Mathews College", 'DEMATAGODA, COLOMBO 09'),
        off(3, "All Saints' B.M.V.", 'COLOMBO 10'),
        off(4, "Kotahena President's College", 'KOTAHENA, COLOMBO 13'),
      ],
      [ref('a', 'SUJATHA B.V.'), ref('b', 'ST.MATHEWS COLLEGE'), ref('c', "ALLSAINTS' B.M.V."), ref('d', 'KOTAHENA PRESIDENT COLLEGE')],
    );
    expect(res.map((r) => r.ref?.ref)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('does not guess between same-named schools without town evidence', () => {
    const res = matchReference(
      [off(1, 'Sri Rahula M.V.', 'MT. LAVINIA'), off(2, 'Sri Rahula M.V.', 'MADIWELA, KOTTE')],
      [ref('a', 'SRI RAHULA M.V.'), ref('b', 'SRI RAHULA M.V.')],
    );
    expect(res.every((r) => r.ref === null)).toBe(true);
    expect(res[0].sameName).toBe(2);
  });

  it('pairs same-named schools by the town in their address when places are known', () => {
    const places = [
      { name: 'Mount Lavinia', key: 'mount lavini', lat: 6.838, lng: 79.865, kind: 'suburb' },
      { name: 'Madiwela', key: 'madivel', lat: 6.885, lng: 79.906, kind: 'suburb' },
    ];
    const res = matchReference(
      [off(1, 'Sri Rahula M.V.', 'MT. LAVINIA'), off(2, 'Sri Rahula M.V.', 'MADIWELA, KOTTE')],
      [ref('far', 'SRI RAHULA M.V.', null, 'Colombo', 6.886, 79.905), ref('near', 'SRI RAHULA M.V.', null, 'Colombo', 6.839, 79.866)],
      places,
    );
    expect(res.map((r) => [r.ref?.ref, r.byTown])).toEqual([
      ['near', true],
      ['far', true],
    ]);
  });

  it("keeps girls' and junior schools apart and never matches across districts", () => {
    const res = matchReference(
      [off(1, 'Kelaniya Mahinda B.V.', 'KELANIYA', null, 'Gampaha'), off(2, 'Heiyanthuduwa Mahinda M.V.', 'HEIYANTHUDUWA', null, 'Gampaha')],
      [ref('a', 'MAHINDA M.V.', null, 'Gampaha'), ref('b', 'MAHINDA B.V.', null, 'Kalutara')],
    );
    expect(res.map((r) => r.ref?.ref ?? null)).toEqual([null, 'a']);
  });

  it('reads the reference file\'s spaced and dotless abbreviations (T V, S.V, T.K.V, Mu.V) and a Ministry typo', () => {
    const res = matchReference(
      [
        off(1, 'Holbrook Tamil V.', 'AGARAPATHANA', null, 'Nuwara Eliya'),
        off(2, 'Pathana Sinala V.', 'PATHANA', null, 'Nuwara Eliya'),
        off(3, 'Aliyawaththa Tamil K.V.', 'ALIYAWATHTHA', null, 'Nuwara Eliya'),
        off(4, 'Kalawewa Muslim V.', 'KALAWEWA', null, 'Nuwara Eliya'),
      ],
      [ref('a', 'HOLBROOK T V', null, 'Nuwara Eliya'), ref('b', 'PATHANA S V', null, 'Nuwara Eliya'),
       ref('c', 'ALIYAWATHTHA T.K.V.', null, 'Nuwara Eliya'), ref('d', 'KALAWEWA MU.V', null, 'Nuwara Eliya')],
    );
    expect(res.map((r) => r.ref?.ref)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('does not read J.S.V. or J S V as Sinhala Vidyalaya', () => {
    const res = matchReference(
      [off(1, 'Kudapaduwa Sinhala Mixed V.', 'KUDAPADUWA', null, 'Gampaha')],
      [ref('a', 'BATAGAMA NORTH J S V', null, 'Gampaha')],
    );
    expect(res[0].ref).toBeNull();
  });

  it('does not pair schools that share only a language word but name different places', () => {
    const res = matchReference(
      [
        off(1, 'Ambewela Sinhala V.', 'AMBEWELA, NUWARA ELIYA', null, 'Nuwara Eliya'),
        off(2, 'Mutwal Hindu College', 'MUTWAL, COLOMBO 15'),
        off(3, 'Dharmaraja M.V., Norwood', 'NORWOOD', null, 'Nuwara Eliya'), // makes Norwood a known place
      ],
      [ref('a', 'NORWOOD S.M.V.', null, 'Nuwara Eliya'), ref('b', 'HINDU COLLEGE - COLOMBO 15')],
    );
    expect(res.map((r) => r.ref?.ref ?? null)).toEqual([null, 'b', null]);
  });

  it('rejects a loose match whose point is far from the school\'s education zone', () => {
    const z = (id: number, name: string, zone: string) => ({ ...off(id, name, 'X', null, 'Ratnapura'), zone });
    const r = (id: string, name: string, lat: number, lng: number) => ref(id, name, null, 'Ratnapura', lat, lng);
    const res = matchReference(
      [z(1, 'Eheliyagoda Central College', 'Ratnapura'), z(2, 'Dehiowita M.V.', 'Ratnapura'), z(3, 'Kuruwita M.V.', 'Ratnapura'),
       z(4, 'Sri Rahula V.', 'Ratnapura')],
      [r('a', 'EHELIYAGODA CENTRAL COLLEGE', 6.85, 80.27), r('b', 'DEHIOWITA M.V.', 6.86, 80.28), r('c', 'KURUWITA M.V.', 6.84, 80.29),
       r('d', 'RAHULA PRIMARY SCHOOL', 6.65, 80.7)], // ~50 km away, near Balangoda
    );
    expect(res.map((m) => m.ref?.ref ?? null)).toEqual(['a', 'b', 'c', null]);
    expect(res[3].farFromZoneKm).toBeGreaterThan(40);
  });
});
