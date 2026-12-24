import {
  cleanText,
  normalizeDistrict,
  normalizeGender,
  normalizeMediums,
  normalizeName,
  normalizeSchoolType,
  prettifyName,
  townFromAddress,
} from '../src/tools/import/normalize';
import { detectColumns } from '../src/tools/import/columnMap';
import { mediumLabel, formatDistance } from '../src/shared/format';

describe('value normalisation', () => {
  it.each([
    ['Sinhala', ['Sinhala']],
    ['S', ['Sinhala']],
    ['tamil', ['Tamil']],
    ['S/T', ['Sinhala', 'Tamil']],
    ['Sinhala & Tamil', ['Sinhala', 'Tamil']],
    ['Sinhala and Tamil', ['Sinhala', 'Tamil']],
    ['Both', ['Sinhala', 'Tamil']],
    ['S/E', ['Sinhala', 'English']],
    ['Tri', ['Sinhala', 'Tamil', 'English']],
    ['', []],
    ['Arabic', []],
  ])('medium %j → %j', (input, expected) => {
    expect(normalizeMediums(input)).toEqual(expected);
  });

  it.each([
    ['Boys', 'Boys'],
    ['B', 'Boys'],
    ['girls', 'Girls'],
    ['Mixed', 'Mixed'],
    ['Co-ed', 'Mixed'],
    ['M', 'Mixed'],
    ['?', null],
  ])('gender %j → %j', (input, expected) => {
    expect(normalizeGender(input)).toBe(expected);
  });

  it.each([
    ['National', 'National'],
    ['National School', 'National'],
    ['NS', 'National'],
    ['Provincial', 'Provincial'],
    ['P', 'Provincial'],
    ['1AB', null],
  ])('school type %j → %j', (input, expected) => {
    expect(normalizeSchoolType(input)).toBe(expected);
  });

  it('canonicalises district names', () => {
    expect(normalizeDistrict('COLOMBO DISTRICT')).toBe('Colombo');
    expect(normalizeDistrict(' gampaha ')).toBe('Gampaha');
    expect(normalizeDistrict('Kandy')).toBe('Kandy');
    expect(normalizeDistrict('23.Nuwara Eliya')).toBe('Nuwara Eliya');
    expect(normalizeDistrict('NUWARAELIYA')).toBe('Nuwara Eliya');
    expect(normalizeDistrict('Monaragala')).toBe('Moneragala');
  });

  it('treats N/A, dashes and blanks as empty', () => {
    expect(cleanText('N/A')).toBeNull();
    expect(cleanText(' - ')).toBeNull();
    expect(cleanText('  Royal   College ')).toBe('Royal College');
  });

  it('normalises names for duplicate detection', () => {
    expect(normalizeName('St. Peter’s  College')).toBe(normalizeName('st peter s college'));
  });
});

describe('detectColumns', () => {
  it('maps common header spellings', () => {
    const { mapping } = detectColumns([
      'Census No', 'Name of the School', 'National/Provincial', 'District', 'Town', 'Lat', 'Long', 'Medium', 'Gender', 'Remarks',
    ]);
    expect(mapping).toMatchObject({
      censusNo: 0, name: 1, schoolType: 2, district: 3, city: 4, latitude: 5, longitude: 6, medium: 7, gender: 8,
    });
  });

  it('does not map "School Type" as the school name', () => {
    const { mapping } = detectColumns(['School Type', 'School Name']);
    expect(mapping.name).toBe(1);
    expect(mapping.schoolType).toBe(0);
  });

  it('honours explicit overrides', () => {
    const { mapping } = detectColumns(['Institution', 'Kind'], { name: 'Institution', schoolType: 'Kind' });
    expect(mapping).toMatchObject({ name: 0, schoolType: 1 });
  });
});

describe('display formatting', () => {
  it('labels medium sets in the Epic vocabulary', () => {
    expect(mediumLabel(['Sinhala', 'Tamil'])).toBe('Sinhala & Tamil');
    expect(mediumLabel(['Tamil', 'English'])).toBe('Tamil + English');
    expect(mediumLabel([])).toBe('Not specified');
  });
  it('formats distances', () => {
    expect(formatDistance(0.4567)).toBe('457 m');
    expect(formatDistance(2.345)).toBe('2.3 km');
    expect(formatDistance(12.4)).toBe('12 km');
  });
});

describe('Ministry export codes', () => {
  it('strips numeric code prefixes', () => {
    expect(normalizeDistrict('11.Colombo')).toBe('Colombo');
    expect(normalizeGender('1.Boys')).toBe('Boys');
    expect(normalizeGender('2.Girls')).toBe('Girls');
    expect(normalizeMediums('6.S/T/E')).toEqual(['Sinhala', 'Tamil', 'English']);
    expect(normalizeMediums('5.T/E')).toEqual(['Tamil', 'English']);
    expect(normalizeSchoolType('1.1AB')).toBeNull();
  });
  it('makes ALL-CAPS names readable and derives a town from the address', () => {
    expect(prettifyName("MODARA ST. ANTHONY'S B.M.V.")).toBe("Modara St. Anthony's B.M.V.");
    expect(prettifyName('Royal College')).toBe('Royal College');
    expect(townFromAddress('64, CENTER RD, COLOMBO 15')).toBe('Colombo 15');
    expect(townFromAddress('COLOMBO-09')).toBe('Colombo 09');
    expect(townFromAddress(null)).toBeNull();
  });
});

describe('grades and category', () => {
  it('reads grade spans from Ministry codes and plain text', async () => {
    const { normalizeGradeSpan, normalizeCategory } = await import('../src/tools/import/normalize');
    expect(normalizeGradeSpan('4.Grd 1-13')).toEqual({ from: 1, to: 13 });
    expect(normalizeGradeSpan('6.Grd 6-13')).toEqual({ from: 6, to: 13 });
    expect(normalizeGradeSpan('Grades 1 – 5')).toEqual({ from: 1, to: 5 });
    expect(normalizeGradeSpan('n/a')).toBeNull();
    expect(normalizeGradeSpan('Grd 14-20')).toBeNull();
    expect(normalizeCategory('1.1AB')).toBe('1AB');
    expect(normalizeCategory('2.1C')).toBe('1C');
    expect(normalizeCategory('3.Type2')).toBe('Type 2');
    expect(normalizeCategory('Type 3')).toBe('Type 3');
    expect(normalizeCategory('Mixed')).toBeNull();
  });
});
