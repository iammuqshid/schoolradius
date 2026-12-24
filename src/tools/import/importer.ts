import { basename } from 'node:path';
import type { DB } from '../db';
import type { Gender, Medium, SchoolType } from '../../shared/types';
import { SRI_LANKA_DISTRICTS } from '../../shared/constants';
import { checkCoordinates } from '../../shared/geo';
import { detectColumns, type ColumnMapping, type SchoolField } from './columnMap';
import { readWorkbook, type SheetData } from './readExcel';
import {
  cleanText,
  normalizeDistrict,
  normalizeGender,
  normalizeMediums,
  normalizeName,
  normalizeSchoolType,
  normalizeGradeSpan,
  normalizeCategory,
  prettifyName,
  townFromAddress,
} from './normalize';
import { loadOverrides, matchKeys } from './overrides';

export interface ImportIssue {
  sheet: string;
  row: number | null;
  severity: 'rejected' | 'warning';
  field: string | null;
  message: string;
  schoolName: string | null;
}

export interface ImportReport {
  runId: number | null;
  sourceFile: string;
  dryRun: boolean;
  sheets: { name: string; headerRow: number; rows: number; mapping: Record<string, string>; unmapped: string[] }[];
  totalRows: number;
  /** Rows outside the configured districts (e.g. other provinces in a national list). */
  skippedOutOfScope: number;
  imported: number;
  rejected: number;
  warnings: number;
  withCoordinates: number;
  withoutCoordinates: number;
  invalidCoordinates: number;
  byType: Record<string, number>;
  issues: ImportIssue[];
}

export interface ImportOptions {
  /** Explicit header names per field, e.g. { name: 'Name of the School' }. */
  mapping?: Partial<Record<SchoolField, string>>;
  /** Validate and report without writing to the database. */
  dryRun?: boolean;
  /**
   * Only import schools in these districts; rows with another recognised district are
   * skipped (not rejected). Defaults to all of Sri Lanka.
   */
  districts?: readonly string[];
}

interface Candidate {
  censusNo: string | null;
  name: string;
  nameKey: string;
  schoolType: SchoolType | null;
  district: string | null;
  educationZone: string | null;
  city: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  coordStatus: 'valid' | 'missing' | 'invalid';
  coordSource: 'excel' | 'geocoded' | 'manual' | 'reference' | null;
  mediums: Medium[];
  gender: Gender | null;
  gradeFrom: number | null;
  gradeTo: number | null;
  category: string | null;
  rawSchoolType: string | null;
  rawMedium: string | null;
  rawGender: string | null;
  sheet: string;
  row: number;
  extra: Record<string, unknown>;
}

const VALUE_PARSERS: Partial<Record<SchoolField, (v: unknown) => unknown>> = {
  schoolType: normalizeSchoolType,
  gender: normalizeGender,
  medium: (v) => (normalizeMediums(v).length ? true : null),
  gradeSpan: normalizeGradeSpan,
  category: normalizeCategory,
};

/**
 * Check that categorical columns really contain the expected values, and fall
 * back to value-based detection when the header didn't identify them.
 * E.g. a "Type" column holding 1AB/1C/2/3 is NOT the National/Provincial column.
 */
function refineMappingByValues(sheet: SheetData, mapping: ColumnMapping, notes: string[]) {
  const used = new Set(Object.values(mapping));
  const parseRate = (col: number, parse: (v: unknown) => unknown) => {
    const vals = sheet.rows.map((r) => r.values[col]).filter((v) => cleanText(v) !== null);
    if (vals.length === 0) return 0;
    return vals.filter((v) => parse(v) !== null).length / vals.length;
  };
  for (const [field, parse] of Object.entries(VALUE_PARSERS) as [SchoolField, (v: unknown) => unknown][]) {
    const col = mapping[field];
    if (col !== undefined && parseRate(col, parse) < 0.5) {
      notes.push(
        `Column "${sheet.headers[col]}" did not look like ${field} values and was ignored for ${field}`,
      );
      used.delete(col);
      delete mapping[field];
    }
    if (mapping[field] === undefined) {
      for (let i = 0; i < sheet.headers.length; i++) {
        if (used.has(i)) continue;
        if (parseRate(i, parse) >= 0.8) {
          mapping[field] = i;
          used.add(i);
          notes.push(`Detected ${field} from the values in column "${sheet.headers[i]}"`);
          break;
        }
      }
    }
  }
}

const colName = (sheet: SheetData, i: number) =>
  sheet.headers[i] ? `"${sheet.headers[i]}"` : `column ${String.fromCharCode(65 + (i % 26))}${i >= 26 ? '+' : ''} (no header)`;
const isLatValue = (n: number) => n >= 5.8 && n <= 10;
const isLngValue = (n: number) => n >= 79.4 && n <= 82;

/**
 * Coordinates are often added by hand: columns may have no header, or have the
 * Latitude/Longitude headers the wrong way round. Detect both from the values.
 */
function refineCoordinateColumns(sheet: SheetData, mapping: ColumnMapping, notes: string[]) {
  const rate = (col: number, pred: (n: number) => boolean) => {
    const vals = sheet.rows.map((r) => cleanText(r.values[col])).filter((v): v is string => v !== null);
    if (vals.length === 0) return 0;
    return vals.filter((v) => pred(Number(v))).length / vals.length;
  };
  const { latitude: la, longitude: ln } = mapping;
  if (la !== undefined && ln !== undefined && rate(la, isLngValue) >= 0.8 && rate(ln, isLatValue) >= 0.8) {
    mapping.latitude = ln;
    mapping.longitude = la;
    notes.push(`Columns ${colName(sheet, la)} and ${colName(sheet, ln)} hold longitude and latitude respectively (headers swapped); read accordingly`);
    return;
  }
  if (la !== undefined && ln !== undefined) return;
  const used = new Set(Object.values(mapping));
  const free = sheet.headers.map((_, i) => i).filter((i) => !used.has(i));
  const latCol = la ?? free.find((i) => rate(i, isLatValue) >= 0.9);
  const lngCol = ln ?? free.find((i) => i !== latCol && rate(i, isLngValue) >= 0.9);
  if (latCol !== undefined && lngCol !== undefined) {
    mapping.latitude = latCol;
    mapping.longitude = lngCol;
    notes.push(`Detected latitude in ${colName(sheet, latCol)} and longitude in ${colName(sheet, lngCol)} from their values`);
  }
}

function sheetTypeHint(sheetName: string): SchoolType | null {
  const s = sheetName.toLowerCase();
  if (s.includes('national')) return 'National';
  if (s.includes('provincial')) return 'Provincial';
  return null;
}

function splitCoordinates(v: unknown): [unknown, unknown] {
  const s = cleanText(v);
  if (!s) return [null, null];
  const parts = s.split(/[,;\s]+/).filter(Boolean);
  return parts.length === 2 ? [parts[0], parts[1]] : [null, null];
}

const KNOWN = new Set<string>(SRI_LANKA_DISTRICTS);

const ALL_DISTRICTS = SRI_LANKA_DISTRICTS;

/**
 * Parse, validate and (unless dryRun) store the schools from one or more Excel/CSV
 * files (e.g. the Ministry's National list plus the Provincial list). All files
 * are checked for duplicates together and replace the school list in one go.
 */
export async function importSchools(
  db: DB,
  filePaths: string | string[],
  opts: ImportOptions = {},
): Promise<ImportReport> {
  const paths = Array.isArray(filePaths) ? filePaths : [filePaths];
  const sheets: (SheetData & { file: string })[] = [];
  for (const p of paths) {
    for (const sh of await readWorkbook(p)) sheets.push({ ...sh, file: basename(p) });
  }
  const scope = new Set((opts.districts ?? []).map((d) => d.toLowerCase()));
  const knownDistricts = new Set(ALL_DISTRICTS.map((d) => d.toLowerCase()));
  const startedAt = new Date().toISOString();
  const issues: ImportIssue[] = [];
  const accepted: Candidate[] = [];
  const overrides = loadOverrides(db);
  const seenCensus = new Map<string, number>();
  const seenIdentity = new Map<string, number>();
  const report: ImportReport = {
    runId: null,
    sourceFile: paths.map((p) => basename(p)).join(', '),
    dryRun: !!opts.dryRun,
    sheets: [],
    totalRows: 0,
    skippedOutOfScope: 0,
    imported: 0,
    rejected: 0,
    warnings: 0,
    withCoordinates: 0,
    withoutCoordinates: 0,
    invalidCoordinates: 0,
    byType: {},
    issues,
  };

  for (const sheet of sheets) {
    const { mapping } = detectColumns(sheet.headers, opts.mapping);
    const notes: string[] = [];
    refineMappingByValues(sheet, mapping, notes);
    refineCoordinateColumns(sheet, mapping, notes);
    const mappedCols = new Set(Object.values(mapping));
    const extraCols = sheet.headers
      .map((h, i) => ({ h, i }))
      .filter(({ h, i }) => h && !mappedCols.has(i));
    notes.forEach((message) =>
      issues.push({ sheet: sheet.sheetName, row: null, severity: 'warning', field: null, message, schoolName: null }),
    );
    report.sheets.push({
      name: paths.length > 1 ? `${sheet.file} › ${sheet.sheetName}` : sheet.sheetName,
      headerRow: sheet.headerRowNumber,
      rows: sheet.rows.length,
      mapping: Object.fromEntries(
        Object.entries(mapping).map(([f, i]) => [f, sheet.headers[i as number] || colName(sheet, i as number)]),
      ),
      unmapped: extraCols.map((c) => c.h),
    });
    if (mapping.name === undefined) {
      issues.push({
        sheet: sheet.sheetName,
        row: null,
        severity: 'rejected',
        field: 'name',
        message: `No school-name column found (headers: ${sheet.headers.filter(Boolean).join(', ')}); sheet skipped`,
        schoolName: null,
      });
      report.totalRows += sheet.rows.length;
      report.rejected += sheet.rows.length;
      continue;
    }
    const typeHint = sheetTypeHint(sheet.sheetName);
    const get = (vals: unknown[], f: SchoolField) =>
      mapping[f] === undefined ? null : vals[mapping[f] as number];

    for (const { rowNumber, values } of sheet.rows) {
      // Notes and footers ("Data source : School Census 2024") are not school rows.
      const filled = values.filter((v) => cleanText(v) !== null).length;
      // A single filled cell is a note ("*** Located District Batticaloa but …"), even in the name column.
      if (filled === 1 || (filled < 3 && !cleanText(get(values, 'name')))) continue;
      report.totalRows++;
      const issue = (severity: ImportIssue['severity'], field: string | null, message: string, name: string | null) =>
        issues.push({ sheet: sheet.sheetName, row: rowNumber, severity, field, message, schoolName: name });

      const rawName = cleanText(get(values, 'name'));
      const name = rawName ? prettifyName(rawName) : null;
      if (!name) {
        issue('rejected', 'name', 'Missing school name', null);
        report.rejected++;
        continue;
      }

      const rawType = cleanText(get(values, 'schoolType'));
      const rawMedium = cleanText(get(values, 'medium'));
      const rawGender = cleanText(get(values, 'gender'));
      const c: Candidate = {
        censusNo: cleanText(get(values, 'censusNo')),
        name,
        nameKey: normalizeName(name),
        schoolType: normalizeSchoolType(rawType) ?? typeHint,
        district: normalizeDistrict(get(values, 'district')),
        educationZone: cleanText(get(values, 'educationZone')),
        city: cleanText(get(values, 'city')),
        address: cleanText(get(values, 'address')),
        latitude: null,
        longitude: null,
        coordStatus: 'missing',
        coordSource: null,
        mediums: normalizeMediums(rawMedium),
        gender: normalizeGender(rawGender),
        gradeFrom: normalizeGradeSpan(get(values, 'gradeSpan'))?.from ?? null,
        gradeTo: normalizeGradeSpan(get(values, 'gradeSpan'))?.to ?? null,
        category: normalizeCategory(get(values, 'category')),
        rawSchoolType: rawType,
        rawMedium,
        rawGender,
        sheet: sheet.sheetName,
        row: rowNumber,
        extra: Object.fromEntries(
          extraCols.map(({ h, i }) => [h, values[i]] as const).filter(([, v]) => cleanText(v) !== null),
        ),
      };

      if (!c.city && mapping.city === undefined) c.city = townFromAddress(c.address);

      // Scope: skip schools in districts outside the configured area.
      if (scope.size && c.district && knownDistricts.has(c.district.toLowerCase()) && !scope.has(c.district.toLowerCase())) {
        report.totalRows--;
        report.skippedOutOfScope++;
        continue;
      }

      // Duplicates: the census number identifies a school when present; otherwise
      // fall back to name + district + town + address.
      if (c.censusNo) {
        const prev = seenCensus.get(c.censusNo.toLowerCase());
        if (prev !== undefined) {
          issue('rejected', 'censusNo', `Duplicate census number ${c.censusNo} (first seen on row ${prev})`, name);
          report.rejected++;
          continue;
        }
      }
      const identity = [c.nameKey, c.district, c.city, c.address].map((x) => (x ?? '').toLowerCase()).join('|');
      if (!c.censusNo) {
        const prevRow = seenIdentity.get(identity);
        if (prevRow !== undefined) {
          issue('rejected', 'name', `Duplicate school (same name, district, town and address as row ${prevRow})`, name);
          report.rejected++;
          continue;
        }
      }
      if (c.censusNo) seenCensus.set(c.censusNo.toLowerCase(), rowNumber);
      seenIdentity.set(identity, rowNumber);

      // Coordinates from the sheet.
      let [rawLat, rawLng] = [get(values, 'latitude'), get(values, 'longitude')];
      if (rawLat === null && rawLng === null && mapping.coordinates !== undefined) {
        [rawLat, rawLng] = splitCoordinates(get(values, 'coordinates'));
      }
      const coords = checkCoordinates(rawLat, rawLng);
      if (coords.status === 'valid') {
        Object.assign(c, { latitude: coords.lat, longitude: coords.lng, coordStatus: 'valid', coordSource: 'excel' });
        coords.warnings.forEach((w) => issue('warning', 'coordinates', w, name));
      } else if (coords.status === 'invalid') {
        c.coordStatus = 'invalid';
        issue('warning', 'coordinates', `Invalid coordinates: ${coords.reason}`, name);
      }

      // Overrides: manual and reference coordinates replace the sheet's; geocoded values only fill gaps.
      const override = matchKeys(c).map((k) => overrides.get(k)).find(Boolean);
      if (override && (override.source !== 'geocoded' || c.coordStatus !== 'valid')) {
        Object.assign(c, {
          latitude: override.latitude,
          longitude: override.longitude,
          coordStatus: 'valid',
          coordSource: override.source,
        });
      }
      if (c.coordStatus === 'missing') {
        issue('warning', 'coordinates', 'No coordinates; school will not appear in map searches until geocoded or set manually', name);
      }

      if (!c.schoolType) issue('warning', 'schoolType', rawType ? `Unrecognised school type "${rawType}"` : 'Missing school type', name);
      if (!c.gender) issue('warning', 'gender', rawGender ? `Unrecognised gender "${rawGender}"` : 'Missing gender', name);
      if (c.mediums.length === 0) issue('warning', 'medium', rawMedium ? `Unrecognised medium "${rawMedium}"` : 'Missing language medium', name);
      if (!c.district) issue('warning', 'district', 'Missing district', name);
      else if (!KNOWN.has(c.district)) issue('warning', 'district', `District "${c.district}" is not a recognised Sri Lankan district`, name);

      accepted.push(c);
    }
  }

  // Two schools at exactly the same point usually means a copy-paste slip.
  const byPoint = new Map<string, Candidate[]>();
  for (const c of accepted) {
    if (c.coordStatus !== 'valid' || c.coordSource !== 'excel') continue;
    const k = `${c.latitude!.toFixed(5)},${c.longitude!.toFixed(5)}`;
    byPoint.set(k, [...(byPoint.get(k) ?? []), c]);
  }
  for (const [k, group] of byPoint) {
    if (group.length < 2) continue;
    for (const c of group) {
      issues.push({
        sheet: c.sheet, row: c.row, severity: 'warning', field: 'coordinates', schoolName: c.name,
        message: `Same coordinates (${k}) as ${group.filter((g) => g !== c).map((g) => g.name).join(', ')}; check this is the right school`,
      });
    }
  }

  report.imported = accepted.length;
  report.warnings = issues.filter((i) => i.severity === 'warning').length;
  for (const c of accepted) {
    if (c.coordStatus === 'valid') report.withCoordinates++;
    else report.withoutCoordinates++;
    if (c.coordStatus === 'invalid') report.invalidCoordinates++;
    const t = c.schoolType ?? 'Unspecified';
    report.byType[t] = (report.byType[t] ?? 0) + 1;
  }

  if (!opts.dryRun) report.runId = persist(db, accepted, report, startedAt);
  return report;
}

/** Replace the school table with the imported set in a single transaction. */
function persist(db: DB, rows: Candidate[], report: ImportReport, startedAt: string): number {
  const insertSchool = db.prepare(`
    INSERT INTO schools (census_no, name, name_key, school_type, district, education_zone, city,
      address, latitude, longitude, coord_status, coord_source, medium_sinhala, medium_tamil,
      medium_english, gender, grade_from, grade_to, category, raw_school_type, raw_medium, raw_gender,
      source_sheet, source_row, extra_json)
    VALUES (@censusNo, @name, @nameKey, @schoolType, @district, @educationZone, @city, @address,
      @latitude, @longitude, @coordStatus, @coordSource, @ms, @mt, @me, @gender, @gradeFrom, @gradeTo, @category, @rawSchoolType,
      @rawMedium, @rawGender, @sheet, @row, @extraJson)`);
  const insertRun = db.prepare(`
    INSERT INTO import_runs (source_file, started_at, finished_at, total_rows, imported, rejected,
      warnings, without_coordinates, column_mapping_json)
    VALUES (?, ?, datetime('now'), ?, ?, ?, ?, ?, ?)`);
  const insertIssue = db.prepare(`
    INSERT INTO import_issues (run_id, sheet, row_number, severity, field, message, school_name)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);

  return db.transaction(() => {
    db.prepare('DELETE FROM schools').run();
    for (const c of rows) {
      insertSchool.run({
        ...c,
        ms: c.mediums.includes('Sinhala') ? 1 : 0,
        mt: c.mediums.includes('Tamil') ? 1 : 0,
        me: c.mediums.includes('English') ? 1 : 0,
        extraJson: Object.keys(c.extra).length ? JSON.stringify(c.extra) : null,
      });
    }
    const runId = Number(
      insertRun.run(
        report.sourceFile,
        startedAt,
        report.totalRows,
        report.imported,
        report.rejected,
        report.warnings,
        report.withoutCoordinates,
        JSON.stringify(report.sheets.map((s) => ({ sheet: s.name, mapping: s.mapping }))),
      ).lastInsertRowid,
    );
    for (const i of report.issues) {
      insertIssue.run(runId, i.sheet, i.row, i.severity, i.field, i.message, i.schoolName);
    }
    return runId;
  })();
}
