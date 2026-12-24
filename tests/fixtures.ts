import type { School } from '../src/shared/types';

/** Moves a point due north by `km` (1° latitude ≈ 111.195 km for the mean Earth radius). */
export const northOf = (lat: number, km: number) => lat + km / ((Math.PI * 6371.0088) / 180);

export const HOME = { lat: 6.9, lng: 79.9 };

let nextId = 1;
export function school(p: Partial<School> & { name: string }): School {
  return {
    id: nextId++,
    censusNo: null,
    schoolType: 'Provincial',
    district: 'Colombo',
    educationZone: null,
    city: 'Testville',
    address: null,
    latitude: HOME.lat,
    longitude: HOME.lng,
    mediums: ['Sinhala'],
    gender: 'Mixed',
    gradeFrom: 1,
    gradeTo: 13,
    category: null,
    ...p,
  };
}

/** A small fictional set of schools at known distances north of HOME. */
export function fixtureSchools(): School[] {
  return [
    school({ name: 'A National Sinhala Boys 0.5km', schoolType: 'National', gender: 'Boys', latitude: northOf(HOME.lat, 0.5) }),
    school({ name: 'B Provincial Tamil Girls 1.5km', mediums: ['Tamil'], gender: 'Girls', latitude: northOf(HOME.lat, 1.5) }),
    school({ name: 'C Provincial Both Mixed 2.5km', mediums: ['Sinhala', 'Tamil'], latitude: northOf(HOME.lat, 2.5) }),
    school({ name: 'D National Sinhala+English Mixed 4km', schoolType: 'National', mediums: ['Sinhala', 'English'], latitude: northOf(HOME.lat, 4), district: 'Gampaha' }),
    school({ name: 'E Provincial Sinhala Mixed 12km', latitude: northOf(HOME.lat, 12) }),
    school({ name: 'F No coordinates', latitude: null, longitude: null }),
    school({ name: 'G Type unknown 1km', schoolType: null, latitude: northOf(HOME.lat, 1) }),
  ];
}
