import { existsSync, readFileSync } from 'node:fs';
import type { DB } from '../db';
import { checkCoordinates } from '../../shared/geo';
import { cleanText, normalizeDistrict, normalizeName } from './normalize';
import { readWorkbook } from './readExcel';

/** Keys used to attach an override to a school, most specific first. */
export function matchKeys(s: { censusNo: string | null; name: string; district: string | null }) {
  const keys: string[] = [];
  if (s.censusNo) keys.push(`census:${s.censusNo.trim().toLowerCase()}`);
  keys.push(`name:${normalizeName(s.name)}|${(s.district ?? '').toLowerCase()}`);
  return keys;
}

export interface CoordinateOverride {
  latitude: number;
  longitude: number;
  source: 'geocoded' | 'manual' | 'reference';
  note: string | null;
}

export function loadOverrides(db: DB): Map<string, CoordinateOverride> {
  const rows = db
    .prepare('SELECT match_key, latitude, longitude, source, note FROM coordinate_overrides')
    .all() as ({ match_key: string } & CoordinateOverride)[];
  return new Map(rows.map((r) => [r.match_key, r]));
}

export function saveOverride(db: DB, key: string, o: CoordinateOverride) {
  db.prepare(
    `INSERT INTO coordinate_overrides (match_key, latitude, longitude, source, note, updated_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(match_key) DO UPDATE SET latitude = excluded.latitude,
       longitude = excluded.longitude, source = excluded.source, note = excluded.note,
       updated_at = excluded.updated_at`,
  ).run(key, o.latitude, o.longitude, o.source, o.note);
}

/** Minimal RFC-4180 CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

/**
 * Load manual coordinate corrections from a CSV or Excel file. Recognised columns
 * (any case/spacing): census_no, school_name, district, latitude, longitude,
 * coordinates ("6.9123, 79.8612" as copied from Google Maps), note.
 * Rows are identified by census number, or by school name + district.
 * Rows with no coordinates yet are skipped silently, so a partly filled
 * template can be loaded at any time.
 */
export async function importManualOverrides(
  db: DB,
  path: string,
): Promise<{ applied: number; skippedEmpty: number; errors: string[] }> {
  if (!existsSync(path)) return { applied: 0, skippedEmpty: 0, errors: [] };
  let table: string[][];
  if (/\.xlsx$/i.test(path)) {
    const [sheet] = await readWorkbook(path);
    table = sheet ? [sheet.headers, ...sheet.rows.map((r) => r.values.map((v) => (v === null ? '' : String(v))))] : [];
  } else {
    table = parseCsv(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  }
  return applyOverrideRows(db, table);
}

/** Synchronous CSV-only variant (kept for callers and tests). */
export function importManualOverridesCsv(db: DB, path: string) {
  if (!existsSync(path)) return { applied: 0, skippedEmpty: 0, errors: [] as string[] };
  return applyOverrideRows(db, parseCsv(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')));
}

function applyOverrideRows(db: DB, table: string[][]) {
  const [header, ...rows] = table;
  const errors: string[] = [];
  let applied = 0;
  let skippedEmpty = 0;
  if (!header) return { applied, skippedEmpty, errors };
  const norm = header.map((h) => String(h ?? '').toLowerCase().replace(/[^a-z]+/g, ' ').trim());
  const col = (...names: string[]) => norm.findIndex((h) => names.includes(h));
  const iCensus = col('census no', 'census number', 'census');
  const iName = col('school name', 'name');
  const iDistrict = col('district');
  const iLat = col('latitude', 'lat');
  const iLng = col('longitude', 'lng', 'long', 'lon');
  const iCoords = col('coordinates', 'coordinates lat lng', 'lat lng', 'google maps coordinates');
  const iNote = col('note', 'notes');

  rows.forEach((r, idx) => {
    const line = idx + 2;
    let rawLat: unknown = iLat >= 0 ? r[iLat] : null;
    let rawLng: unknown = iLng >= 0 ? r[iLng] : null;
    if (!cleanText(rawLat) && !cleanText(rawLng) && iCoords >= 0) {
      const parts = (cleanText(r[iCoords]) ?? '').split(/[,;\s]+/).filter(Boolean);
      if (parts.length === 2) [rawLat, rawLng] = parts;
      else if (parts.length) {
        errors.push(`line ${line}: could not read coordinates "${r[iCoords]}" (expected "lat, lng")`);
        return;
      }
    }
    if (!cleanText(rawLat) && !cleanText(rawLng)) {
      skippedEmpty++;
      return;
    }
    const censusNo = iCensus >= 0 ? cleanText(r[iCensus]) : null;
    const name = iName >= 0 ? cleanText(r[iName]) : null;
    if (!censusNo && !name) {
      errors.push(`line ${line}: needs a census number or school name`);
      return;
    }
    const check = checkCoordinates(rawLat, rawLng);
    if (check.status !== 'valid') {
      errors.push(
        `line ${line} (${name ?? censusNo}): ${check.status === 'invalid' ? check.reason : `could not read coordinates "${rawLat} ${rawLng}"`}`,
      );
      return;
    }
    const district = iDistrict >= 0 ? normalizeDistrict(r[iDistrict]) : null;
    const key = matchKeys({ censusNo, name: name ?? '', district })[0];
    saveOverride(db, key, {
      latitude: check.lat,
      longitude: check.lng,
      source: 'manual',
      note: iNote >= 0 ? cleanText(r[iNote]) : null,
    });
    applied++;
  });
  return { applied, skippedEmpty, errors };
}
