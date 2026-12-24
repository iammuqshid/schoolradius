import { boundingBox, checkCoordinates, haversineKm, isWithinRadius } from '../src/shared/geo';
import { HOME, northOf } from './fixtures';

describe('haversineKm (straight-line distance)', () => {
  it('is zero for the same point', () => {
    expect(haversineKm(HOME, HOME)).toBe(0);
  });

  it('gives ~111.195 km for one degree of latitude', () => {
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBeCloseTo(111.195, 2);
  });

  it('gives ~111.195 km for one degree of longitude on the equator', () => {
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111.195, 2);
  });

  it('shrinks east-west distances by cos(latitude)', () => {
    const d = haversineKm({ lat: 6.9, lng: 79.8 }, { lat: 6.9, lng: 79.9 });
    expect(d).toBeCloseTo(11.1195 * Math.cos((6.9 * Math.PI) / 180), 2);
  });

  it('is symmetric', () => {
    const a = { lat: 6.9344, lng: 79.8428 };
    const b = { lat: 7.0917, lng: 79.9999 };
    expect(haversineKm(a, b)).toBeCloseTo(haversineKm(b, a), 10);
  });

  it('agrees with a flat-earth approximation over short distances (< 0.1%)', () => {
    const a = { lat: 6.85, lng: 79.9 };
    const b = { lat: 6.87, lng: 79.93 };
    const kmPerDeg = (Math.PI * 6371.0088) / 180;
    const dx = (b.lng - a.lng) * kmPerDeg * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
    const dy = (b.lat - a.lat) * kmPerDeg;
    const flat = Math.hypot(dx, dy);
    expect(Math.abs(haversineKm(a, b) - flat) / flat).toBeLessThan(0.001);
  });

  it('measures a point moved 3 km north as 3 km', () => {
    expect(haversineKm(HOME, { lat: northOf(HOME.lat, 3), lng: HOME.lng })).toBeCloseTo(3, 6);
  });
});

describe('isWithinRadius', () => {
  it('includes a school exactly on the boundary (inclusive radius)', () => {
    const d = haversineKm(HOME, { lat: northOf(HOME.lat, 2), lng: HOME.lng });
    expect(isWithinRadius(d, 2)).toBe(true);
  });
  it('excludes a school just outside the radius', () => {
    expect(isWithinRadius(2.001, 2)).toBe(false);
  });
});

describe('boundingBox', () => {
  it('contains every point at the radius in each direction', () => {
    const b = boundingBox(HOME, 5);
    expect(northOf(HOME.lat, 5)).toBeLessThanOrEqual(b.maxLat + 1e-9);
    const east = { lat: HOME.lat, lng: b.maxLng };
    expect(haversineKm(HOME, east)).toBeGreaterThanOrEqual(5 - 1e-6);
  });
});

describe('checkCoordinates', () => {
  it('accepts valid Western Province coordinates', () => {
    expect(checkCoordinates(6.9, 79.86)).toEqual({ status: 'valid', lat: 6.9, lng: 79.86, warnings: [] });
  });
  it('parses numeric strings', () => {
    expect(checkCoordinates(' 6.9 ', '79.86')).toMatchObject({ status: 'valid', lat: 6.9, lng: 79.86 });
  });
  it('reports missing coordinates', () => {
    expect(checkCoordinates(null, '')).toEqual({ status: 'missing' });
  });
  it('flags a half-filled pair as invalid', () => {
    expect(checkCoordinates(6.9, null).status).toBe('invalid');
  });
  it('flags 0,0 and points outside Sri Lanka as invalid', () => {
    expect(checkCoordinates(0, 0).status).toBe('invalid');
    expect(checkCoordinates(51.5, -0.12).status).toBe('invalid');
  });
  it('corrects swapped latitude/longitude with a warning', () => {
    const r = checkCoordinates(79.86, 6.9);
    expect(r).toMatchObject({ status: 'valid', lat: 6.9, lng: 79.86 });
    expect(r.status === 'valid' && r.warnings[0]).toMatch(/swapped/);
  });
  it('accepts points anywhere in Sri Lanka without a warning', () => {
    expect(checkCoordinates(7.29, 80.63)).toEqual({ status: 'valid', lat: 7.29, lng: 80.63, warnings: [] }); // Kandy
    expect(checkCoordinates(9.66, 80.02)).toMatchObject({ status: 'valid', warnings: [] }); // Jaffna
  });
});
