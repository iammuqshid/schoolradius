/** Geographic and search constants (all of Sri Lanka). */

/** The 25 districts, by province (spellings as used by the Ministry of Education). */
export const PROVINCE_DISTRICTS: Record<string, string[]> = {
  Western: ['Colombo', 'Gampaha', 'Kalutara'],
  Central: ['Kandy', 'Matale', 'Nuwara Eliya'],
  Southern: ['Galle', 'Matara', 'Hambantota'],
  Northern: ['Jaffna', 'Kilinochchi', 'Mannar', 'Vavuniya', 'Mullaitivu'],
  Eastern: ['Batticaloa', 'Ampara', 'Trincomalee'],
  'North Western': ['Kurunegala', 'Puttalam'],
  'North Central': ['Anuradhapura', 'Polonnaruwa'],
  Uva: ['Badulla', 'Moneragala'],
  Sabaragamuwa: ['Ratnapura', 'Kegalle'],
};
export const SRI_LANKA_DISTRICTS = Object.values(PROVINCE_DISTRICTS).flat();

/** Other spellings seen in source data → the canonical district name. */
export const DISTRICT_ALIASES: Record<string, string> = {
  nuwaraeliya: 'Nuwara Eliya',
  monaragala: 'Moneragala',
  rathnapura: 'Ratnapura',
  mulaitivu: 'Mullaitivu',
  mullativu: 'Mullaitivu',
  trincomale: 'Trincomalee',
  kegalla: 'Kegalle',
  anuradapura: 'Anuradhapura',
};

/** Bounding box around Sri Lanka (coordinates outside are rejected as invalid). */
export const SRI_LANKA_BOUNDS = {
  minLat: 5.85,
  maxLat: 9.9,
  minLng: 79.5,
  maxLng: 81.95,
};

/** Initial map view: the whole island. */
export const DEFAULT_MAP_CENTER = { lat: 7.85, lng: 80.7 };
export const DEFAULT_MAP_ZOOM = 8;

export const RADIUS_PRESETS_KM = [1, 2, 3, 5, 10, 15] as const;
/** Distance applied when home is picked by tapping the map or "Use my current location" while the distance is "Any distance". */
export const PICK_RADIUS_KM = 5;
export const MIN_RADIUS_KM = 0.1;
export const MAX_RADIUS_KM = 50;

export const MEDIUM_FILTERS = ['Sinhala', 'Tamil', 'Both'] as const;
export const GENDERS = ['Boys', 'Girls', 'Mixed'] as const;
export const SCHOOL_TYPE_FILTERS = ['National', 'Provincial', 'Both'] as const;
