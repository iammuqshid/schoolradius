import { buildUrlSearch, parseUrlState } from '../src/client/urlState';
import { DEFAULT_FILTERS } from '../src/client/hooks/useSchoolSearch';

describe('page address state', () => {
  it('round-trips home, filters and the compared school', () => {
    const search = buildUrlSearch({
      home: { lat: 6.896434, lng: 79.859619, label: 'Bambalapitiya' },
      filters: { ...DEFAULT_FILTERS, radiusKm: 2.5, medium: 'Sinhala', gender: 'Girls', schoolType: 'National', district: 'Colombo', grade1: true, yearSpan: '1-13' },
      closerId: 8,
      searched: true,
    });
    expect(search).toBe('?lat=6.89643&lng=79.85962&place=Bambalapitiya&r=2.5&medium=Sinhala&for=Girls&type=National&district=Colombo&g1=1&span=1-13&closer=8');
    expect(parseUrlState(search)).toEqual({
      home: { lat: 6.89643, lng: 79.85962, label: 'Bambalapitiya' },
      filters: { radiusKm: 2.5, medium: 'Sinhala', gender: 'Girls', schoolType: 'National', district: 'Colombo', grade1: true, yearSpan: '1-13' },
      closerId: 8,
    });
  });

  it('leaves defaults out of the address', () => {
    expect(buildUrlSearch({ home: null, filters: DEFAULT_FILTERS, closerId: null, searched: false })).toBe('');
  });

  it('treats a missing distance as "Any distance" (the default)', () => {
    const search = buildUrlSearch({ home: null, filters: { ...DEFAULT_FILTERS, district: 'Galle' }, closerId: null, searched: false });
    expect(search).toBe('?district=Galle');
    expect(parseUrlState(search).filters).toEqual({ district: 'Galle' });
    expect(DEFAULT_FILTERS.radiusKm).toBeNull();
    // older links that spelled it out still work, and a chosen distance is kept
    expect(parseUrlState('?r=any').filters).toEqual({ radiusKm: null });
    expect(buildUrlSearch({ home: null, filters: { ...DEFAULT_FILTERS, radiusKm: 3 }, closerId: null, searched: false })).toBe('?r=3');
  });

  it('ignores invalid or out-of-range values', () => {
    expect(parseUrlState('?lat=51.5&lng=-0.1&r=500&medium=French&for=x&closer=-2')).toEqual({ home: null, filters: {}, closerId: null });
    expect(parseUrlState('?lat=abc&lng=79.8').home).toBeNull();
    expect(parseUrlState('?span=grade-one').filters.yearSpan).toBeUndefined();
  });
});
