/**
 * Maps spreadsheet column headers to internal school fields.
 *
 * Headers are matched case-insensitively after removing punctuation, so
 * "School Name", "school_name" and "SCHOOL NAME." all match `name`.
 * Once the real dataset has been inspected, add its exact headers here (or pass
 * an explicit mapping file to the importer with --mapping).
 */
export type SchoolField =
  | 'censusNo'
  | 'name'
  | 'schoolType'
  | 'district'
  | 'educationZone'
  | 'city'
  | 'address'
  | 'latitude'
  | 'longitude'
  | 'coordinates'
  | 'medium'
  | 'gender'
  | 'gradeSpan'
  | 'category';

export const COLUMN_ALIASES: Record<SchoolField, string[]> = {
  censusNo: ['census no', 'censusno', 'census number', 'census', 'school id', 'school code', 'school no', 'code', 'id'],
  name: ['school name', 'name of school', 'name of the school', 'name', 'school'],
  schoolType: [
    'school type',
    'national provincial',
    'national or provincial',
    'administration',
    'management',
    'category',
    'type',
  ],
  district: ['district', 'district name', 'revenue district', 'administrative district'],
  educationZone: ['education zone', 'zone', 'zonal education office', 'edu zone'],
  city: ['city', 'town', 'city town', 'city or town', 'location', 'area', 'village', 'gn division'],
  address: ['address', 'school address', 'postal address', 'full address'],
  latitude: ['latitude', 'lat', 'y', 'gps latitude', 'gps lat'],
  longitude: ['longitude', 'long', 'lng', 'lon', 'x', 'gps longitude', 'gps long', 'gps lng'],
  coordinates: ['coordinates', 'gps', 'gps coordinates', 'lat long', 'lat lng', 'location coordinates'],
  medium: ['medium', 'language medium', 'language', 'medium of instruction', 'mediums'],
  gender: ['gender', 'gender type', 'sex', 'boys girls mixed', 'student gender', 'gender eligibility'],
  gradeSpan: ['year span', 'grade span', 'grades', 'grade range', 'classes', 'grade'],
  // Usually found by its values (1AB / 1C / Type 2 / Type 3), often in a column called "Type".
  category: ['school category', 'school grade category'],
};

export function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export type ColumnMapping = Partial<Record<SchoolField, number>>;

/**
 * Build a column mapping from a header row. Exact alias matches win over partial
 * ("contains") matches, and each column is assigned to at most one field.
 */
export function detectColumns(
  headers: unknown[],
  overrides: Partial<Record<SchoolField, string>> = {},
): { mapping: ColumnMapping; unmapped: string[] } {
  const norm = Array.from(headers, normalizeHeader);
  const mapping: ColumnMapping = {};
  const used = new Set<number>();

  // 1. Explicit overrides (from a mapping file) take precedence.
  for (const [field, header] of Object.entries(overrides) as [SchoolField, string][]) {
    const idx = norm.indexOf(normalizeHeader(header));
    if (idx >= 0) {
      mapping[field] = idx;
      used.add(idx);
    }
  }

  const fields = Object.keys(COLUMN_ALIASES) as SchoolField[];
  // 2. Exact alias matches, in alias priority order.
  for (const field of fields) {
    if (mapping[field] !== undefined) continue;
    for (const alias of COLUMN_ALIASES[field]) {
      const idx = norm.findIndex((h, i) => h === alias && !used.has(i));
      if (idx >= 0) {
        mapping[field] = idx;
        used.add(idx);
        break;
      }
    }
  }
  // 3. Partial matches for longer, specific aliases only
  //    (avoid "id" matching "provincial" or "school" matching "school type").
  const tooGeneric = new Set(['school', 'location', 'category', 'management', 'language', 'census']);
  for (const field of fields) {
    if (mapping[field] !== undefined) continue;
    for (const alias of COLUMN_ALIASES[field].filter((a) => a.length >= 5 && !tooGeneric.has(a))) {
      const idx = norm.findIndex((h, i) => !used.has(i) && h.includes(alias));
      if (idx >= 0) {
        mapping[field] = idx;
        used.add(idx);
        break;
      }
    }
  }

  const unmapped = headers
    .map((h, i) => ({ h: String(h ?? '').trim(), i }))
    .filter(({ h, i }) => h && !used.has(i))
    .map(({ h }) => h);
  return { mapping, unmapped };
}

/** Score a candidate header row: how many fields it would map. */
export function headerScore(row: unknown[]): number {
  const { mapping } = detectColumns(row);
  const n = Object.keys(mapping).length;
  return mapping.name !== undefined ? n + 2 : n;
}
