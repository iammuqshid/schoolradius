import ExcelJS from 'exceljs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase, type DB } from '../src/tools/db';
import { importSchools } from '../src/tools/import/importer';
import { importManualOverrides, importManualOverridesCsv } from '../src/tools/import/overrides';
import { getMeta } from '../src/tools/repository';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'school-import-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function writeXlsx(rows: unknown[][], sheetName = 'Sheet1'): Promise<string> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  rows.forEach((r) => ws.addRow(r));
  const path = join(dir, 'schools.xlsx');
  await wb.xlsx.writeFile(path);
  return path;
}

const HEADER = ['Census No', 'School Name', 'National/Provincial', 'District', 'Town', 'Medium', 'Gender', 'Latitude', 'Longitude'];

describe('importSchools', () => {
  let db: DB;
  beforeEach(() => {
    db = openDatabase(':memory:');
  });
  afterEach(() => db.close());

  it('imports valid rows and summarises the result', async () => {
    const file = await writeXlsx([
      ['Fictional title row'],
      HEADER,
      ['C1', 'Test School One', 'National', 'Colombo', 'Nugegoda', 'Sinhala', 'Boys', 6.86, 79.9],
      ['C2', 'Test School Two', 'Provincial', 'Gampaha', 'Ja-Ela', 'S/T', 'Mixed', 7.07, 79.89],
    ]);
    const r = await importSchools(db, file);
    expect(r).toMatchObject({ totalRows: 2, imported: 2, rejected: 0, withCoordinates: 2, withoutCoordinates: 0 });
    expect(r.byType).toEqual({ National: 1, Provincial: 1 });
    expect(r.sheets[0].headerRow).toBe(2);
    const row = db.prepare('SELECT * FROM schools WHERE census_no = ?').get('C2') as Record<string, unknown>;
    expect(row).toMatchObject({ medium_sinhala: 1, medium_tamil: 1, gender: 'Mixed', coord_status: 'valid', coord_source: 'excel' });
  });

  it('rejects duplicates and rows without a name, and flags bad coordinates', async () => {
    const file = await writeXlsx([
      HEADER,
      ['C1', 'Test School One', 'National', 'Colombo', 'Nugegoda', 'Sinhala', 'Boys', 6.86, 79.9],
      ['C1', 'Test School One Copy', 'National', 'Colombo', 'Nugegoda', 'Sinhala', 'Boys', 6.86, 79.9],
      ['', 'test school one', 'National', 'colombo', 'nugegoda', 'Sinhala', 'Boys', 6.86, 79.9],
      ['C3', '', 'Provincial', 'Colombo', '', 'Sinhala', 'Mixed', 6.9, 79.9],
      ['C4', 'No Coords School', 'Provincial', 'Colombo', 'Borella', 'Tamil', 'Girls', null, null],
      ['C5', 'Abroad School', 'Provincial', 'Colombo', 'Borella', 'Tamil', 'Girls', 51.5, -0.1],
      ['C6', 'Swapped School', 'Provincial', 'Kalutara', 'Horana', 'Sinhala', 'Mixed', 80.06, 6.72],
    ]);
    const r = await importSchools(db, file);
    expect(r).toMatchObject({ totalRows: 7, imported: 4, rejected: 3, withCoordinates: 2, withoutCoordinates: 2, invalidCoordinates: 1 });
    const rejected = r.issues.filter((i) => i.severity === 'rejected').map((i) => i.message);
    expect(rejected).toEqual([
      expect.stringMatching(/Duplicate census number C1/),
      expect.stringMatching(/Duplicate school/),
      'Missing school name',
    ]);
    expect(r.issues.some((i) => /outside Sri Lanka/.test(i.message))).toBe(true);
    expect(r.issues.some((i) => /swapped/.test(i.message))).toBe(true);
    // Schools without valid coordinates are stored but not searchable.
    expect(getMeta(db).totals).toEqual({ schools: 4, searchable: 2, withoutCoordinates: 2 });
  });

  it('records the run and its issues in the database', async () => {
    const file = await writeXlsx([HEADER, ['C1', '', 'National', 'Colombo', '', 'Sinhala', 'Boys', 6.86, 79.9]]);
    const r = await importSchools(db, file);
    const run = db.prepare('SELECT * FROM import_runs WHERE id = ?').get(r.runId) as Record<string, number>;
    expect(run).toMatchObject({ total_rows: 1, imported: 0, rejected: 1 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM import_issues WHERE run_id = ?').get(r.runId)).toEqual({ n: 1 });
  });

  it('dry run validates without writing', async () => {
    const file = await writeXlsx([HEADER, ['C1', 'A', 'National', 'Colombo', 'X', 'Sinhala', 'Boys', 6.86, 79.9]]);
    const r = await importSchools(db, file, { dryRun: true });
    expect(r.imported).toBe(1);
    expect(getMeta(db).totals.schools).toBe(0);
  });

  it('ignores a "Type" column holding grade categories and infers type from the sheet name', async () => {
    const file = await writeXlsx(
      [
        ['School Name', 'Type', 'District', 'Medium', 'Gender', 'Latitude', 'Longitude'],
        ['Test A', '1AB', 'Colombo', 'Sinhala', 'Mixed', 6.86, 79.9],
        ['Test B', '1C', 'Colombo', 'Sinhala', 'Mixed', 6.87, 79.9],
      ],
      'National Schools',
    );
    const r = await importSchools(db, file);
    expect(r.sheets[0].mapping.schoolType).toBeUndefined();
    expect(r.sheets[0].mapping.category).toBe('Type'); // 1AB / 1C are school categories
    expect(r.byType).toEqual({ National: 2 });
  });

  it('keeps unmapped columns as extra data', async () => {
    const file = await writeXlsx([[...HEADER, 'Remarks', 'Grade Span'], ['C1', 'A', 'National', 'Colombo', 'X', 'Sinhala', 'Boys', 6.86, 79.9, 'Near the temple', '1-13']]);
    await importSchools(db, file);
    const row = db.prepare('SELECT extra_json, grade_from, grade_to FROM schools').get() as { extra_json: string; grade_from: number; grade_to: number };
    expect(JSON.parse(row.extra_json)).toEqual({ Remarks: 'Near the temple' });
    expect([row.grade_from, row.grade_to]).toEqual([1, 13]);
  });

  it('applies manual coordinate overrides, which survive re-import', async () => {
    const file = await writeXlsx([
      HEADER,
      ['C9', 'Missing Coords School', 'Provincial', 'Gampaha', 'Gampaha', 'Sinhala', 'Mixed', null, null],
    ]);
    const csv = join(dir, 'overrides.csv');
    writeFileSync(csv, 'census_no,school_name,district,latitude,longitude,note\nC9,,,7.09,80.0,checked on site\n');
    expect(importManualOverridesCsv(db, csv)).toEqual({ applied: 1, skippedEmpty: 0, errors: [] });

    for (let i = 0; i < 2; i++) {
      const r = await importSchools(db, file);
      expect(r.withCoordinates).toBe(1);
    }
    expect(db.prepare('SELECT latitude, coord_source FROM schools').get()).toEqual({ latitude: 7.09, coord_source: 'manual' });
  });
});

describe('persistence', () => {
  it('keeps imported schools after the database is reopened', async () => {
    const dbPath = join(dir, 'schools.db');
    const file = await writeXlsx([HEADER, ['C1', 'A', 'National', 'Colombo', 'X', 'Sinhala', 'Boys', 6.86, 79.9]]);
    const db1 = openDatabase(dbPath);
    await importSchools(db1, file);
    db1.close();
    const db2 = openDatabase(dbPath);
    expect(getMeta(db2).totals.schools).toBe(1);
    db2.close();
  });
});

describe('Ministry of Education list format', () => {
  let db: DB;
  beforeEach(() => {
    db = openDatabase(':memory:');
  });
  afterEach(() => db.close());

  it('reads coded values, skips districts outside the chosen scope and footers, and keeps same-named schools', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('National School - 2024');
    ws.addRow(['1.1 List of National School -2024']);
    ws.addRow(['Seq.No', 'Census No', 'School Name', 'School Address', 'Province', 'District', 'Zone', 'Education Division', 'Type ', 'Year Span ', 'Gender', 'Medium ']);
    ws.addRow([1, 23, 'KOTAHENA M.M.V.', 'MAHA VIDYALA MW, COLOMBO 13', '1.Western', '11.Colombo', 'Colombo', 'Colombo Central', '1.1AB', '6.Grd 6-13', '3.Mixed', '4.S/E']);
    ws.addRow([2, 41, "ST. ANTHONY'S B.M.V.", "ST. ANTHONY'S MW, COLOMBO 03", '1.Western', '11.Colombo', 'Colombo', 'Colombo South', '1.1AB', '4.Grd 1-13', '2.Girls', '6.S/T/E']);
    ws.addRow([3, 173, 'SRI RAHULA M.V.', 'MT. LAVINIA', '1.Western', '11.Colombo', 'Piliyandala', 'Dehiwala', '2.1C', '4.Grd 1-13', '1.Boys', '1.S']);
    ws.addRow([4, 401, 'SRI RAHULA M.V.', 'MADIWELA, KOTTE', '1.Western', '11.Colombo', 'Sri Jayawardenapura', 'Kotte', '3.Type2', '3.Grd 1-11', '3.Mixed', '1.S']);
    ws.addRow([5, 9001, 'KANDY TEST COLLEGE', 'KANDY', '2.Central', '21.Kandy', 'Kandy', 'Kandy', '1.1AB', '4.Grd 1-13', '1.Boys', '1.S']);
    ws.addRow([]);
    ws.addRow(['Data source : 2024 Census Data']);
    const file = join(dir, 'moe.xlsx');
    await wb.xlsx.writeFile(file);

    const r = await importSchools(db, file, { districts: ['Colombo', 'Gampaha', 'Kalutara'] });
    expect(r).toMatchObject({ totalRows: 4, imported: 4, rejected: 0, skippedOutOfScope: 1 });

    // By default every district is imported (all-island).
    const all = await importSchools(openDatabase(':memory:'), file);
    expect(all).toMatchObject({ imported: 5, skippedOutOfScope: 0 });
    expect(r.sheets[0].mapping).toMatchObject({ gradeSpan: 'Year Span', category: 'Type' });
    expect(db.prepare("SELECT grade_from, grade_to, category FROM schools WHERE census_no = '23'").get()).toEqual({ grade_from: 6, grade_to: 13, category: '1AB' });
    expect(db.prepare("SELECT grade_from, category FROM schools WHERE census_no = '401'").get()).toEqual({ grade_from: 1, category: 'Type 2' });
    expect(r.byType).toEqual({ National: 4 });
    expect(r.sheets[0].mapping.schoolType).toBeUndefined(); // "1.1AB" is a grade category, not National/Provincial
    const rows = db.prepare('SELECT census_no, name, city, district, gender, medium_sinhala s, medium_tamil t, medium_english e FROM schools ORDER BY census_no + 0').all();
    expect(rows).toEqual([
      { census_no: '23', name: 'Kotahena M.M.V.', city: 'Colombo 13', district: 'Colombo', gender: 'Mixed', s: 1, t: 0, e: 1 },
      { census_no: '41', name: "St. Anthony's B.M.V.", city: 'Colombo 03', district: 'Colombo', gender: 'Girls', s: 1, t: 1, e: 1 },
      { census_no: '173', name: 'Sri Rahula M.V.', city: 'Mt. Lavinia', district: 'Colombo', gender: 'Boys', s: 1, t: 0, e: 0 },
      { census_no: '401', name: 'Sri Rahula M.V.', city: 'Kotte', district: 'Colombo', gender: 'Mixed', s: 1, t: 0, e: 0 },
    ]);
  });

  it('imports the National and Provincial lists together', async () => {
    const make = async (sheet: string, file: string, rows: unknown[][]) => {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet(sheet);
      ws.addRow(['Census No', 'School Name', 'School Address', 'District', 'Gender', 'Medium']);
      rows.forEach((x) => ws.addRow(x));
      const p = join(dir, file);
      await wb.xlsx.writeFile(p);
      return p;
    };
    const nat = await make('National School - 2024', 'n.xlsx', [[1, 'A COLLEGE', 'COLOMBO 07', '11.Colombo', '1.Boys', '1.S']]);
    const prov = await make('WP-Provincial School List', 'p.xlsx', [[2, 'B M.V.', 'NUGEGODA', '11.Colombo', '3.Mixed', '2.T'], [1, 'A COLLEGE COPY', 'COLOMBO 07', '11.Colombo', '1.Boys', '1.S']]);
    const r = await importSchools(db, [nat, prov]);
    expect(r).toMatchObject({ imported: 2, rejected: 1, byType: { National: 1, Provincial: 1 } });
    expect(r.sourceFile).toBe('n.xlsx, p.xlsx');
  });
});

describe('manual coordinates from an Excel template', () => {
  it('reads "lat, lng" pasted from Google Maps and skips blank rows', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Colombo schools');
    ws.addRow(['Census No', 'School Name', 'Address', 'Coordinates', 'Note']);
    ws.addRow(['C1', 'Test A', 'COLOMBO 07', '6.91234, 79.86123', '']);
    ws.addRow(['C2', 'Test B', 'NUGEGODA', '', '']);
    ws.addRow(['C3', 'Test C', 'NUGEGODA', 'not sure', '']);
    wb.addWorksheet('How to fill in').getCell('A3').value = 'instructions';
    const file = join(dir, 'template.xlsx');
    await wb.xlsx.writeFile(file);

    const db = openDatabase(':memory:');
    const o = await importManualOverrides(db, file);
    expect(o).toMatchObject({ applied: 1, skippedEmpty: 1 });
    expect(o.errors[0]).toMatch(/Test C.*could not read/);
    expect(db.prepare('SELECT match_key, latitude, longitude, source FROM coordinate_overrides').all()).toEqual([
      { match_key: 'census:c1', latitude: 6.91234, longitude: 79.86123, source: 'manual' },
    ]);
    db.close();
  });
});

describe('hand-added coordinate columns', () => {
  let db: DB;
  beforeEach(() => {
    db = openDatabase(':memory:');
  });
  afterEach(() => db.close());

  const write = async (header: unknown[], rows: unknown[][]) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Schools');
    ws.addRow(header);
    rows.forEach((r) => ws.addRow(r));
    const p = join(dir, 'coords.xlsx');
    await wb.xlsx.writeFile(p);
    return p;
  };

  it('finds coordinates in columns without a header', async () => {
    const file = await write(['Census No', 'School Name', 'District'], [
      [1, 'A', 'Colombo', '6.91', '79.86'],
      [2, 'B', 'Colombo'],
    ]);
    const r = await importSchools(db, file);
    expect(r.withCoordinates).toBe(1);
    expect(r.sheets[0].mapping).toMatchObject({ latitude: 'column D (no header)', longitude: 'column E (no header)' });
  });

  it('corrects Latitude/Longitude headers that are the wrong way round', async () => {
    const file = await write(['Census No', 'School Name', 'District', 'Longitude', 'Latitude'], [
      [1, 'A', 'Colombo', 6.91, 79.86],
      [2, 'B', 'Colombo', '6.95', '79.87'],
    ]);
    const r = await importSchools(db, file);
    expect(r.withCoordinates).toBe(2);
    expect(r.issues.some((i) => /headers swapped/.test(i.message))).toBe(true);
    expect(r.issues.some((i) => /appeared swapped/.test(i.message))).toBe(false); // fixed per column, not per row
    expect(db.prepare('SELECT latitude, longitude FROM schools WHERE census_no = ?').get('1')).toEqual({ latitude: 6.91, longitude: 79.86 });
  });

  it('warns when two schools share exactly the same point', async () => {
    const file = await write(['Census No', 'School Name', 'District', 'Latitude', 'Longitude'], [
      [1, 'A', 'Colombo', 6.9079798, 79.8522669],
      [2, 'B', 'Colombo', 6.9079798, 79.8522669],
    ]);
    const r = await importSchools(db, file);
    expect(r.issues.filter((i) => /Same coordinates/.test(i.message))).toHaveLength(2);
  });
});

describe('database migration', () => {
  it('adds new columns to a database created by an older version', async () => {
    const Database = (await import('better-sqlite3')).default;
    const path = join(dir, 'old.db');
    const old = new Database(path);
    old.exec(`CREATE TABLE schools (id INTEGER PRIMARY KEY, census_no TEXT UNIQUE, name TEXT NOT NULL, name_key TEXT NOT NULL,
      school_type TEXT, district TEXT, education_zone TEXT, city TEXT, address TEXT, latitude REAL, longitude REAL,
      coord_status TEXT NOT NULL DEFAULT 'missing', coord_source TEXT, medium_sinhala INTEGER NOT NULL DEFAULT 0,
      medium_tamil INTEGER NOT NULL DEFAULT 0, medium_english INTEGER NOT NULL DEFAULT 0, gender TEXT, raw_school_type TEXT,
      raw_medium TEXT, raw_gender TEXT, source_sheet TEXT, source_row INTEGER, extra_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      INSERT INTO schools (name, name_key) VALUES ('Old School', 'old school');`);
    old.close();
    const db = openDatabase(path);
    const cols = (db.prepare('PRAGMA table_info(schools)').all() as { name: string }[]).map((c) => c.name);
    expect(cols).toEqual(expect.arrayContaining(['grade_from', 'grade_to', 'category']));
    expect(getMeta(db).totals.schools).toBe(1);
    db.close();
  });
});

describe('coordinate precedence', () => {
  it('reference coordinates replace sheet values; geocoded only fill gaps; manual wins over both', async () => {
    const db = openDatabase(':memory:');
    const file = await writeXlsx([
      HEADER,
      ['R1', 'Ref School', 'Provincial', 'Colombo', 'X', 'Sinhala', 'Mixed', 6.9, 79.85],
      ['G1', 'Geo School', 'Provincial', 'Colombo', 'X', 'Sinhala', 'Mixed', 6.91, 79.85],
      ['M1', 'Man School', 'Provincial', 'Colombo', 'X', 'Sinhala', 'Mixed', 6.92, 79.85],
    ]);
    const { saveOverride } = await import('../src/tools/import/overrides');
    saveOverride(db, 'census:r1', { latitude: 6.95, longitude: 79.9, source: 'reference', note: null });
    saveOverride(db, 'census:g1', { latitude: 6.95, longitude: 79.9, source: 'geocoded', note: null });
    saveOverride(db, 'census:m1', { latitude: 6.97, longitude: 79.9, source: 'manual', note: null });
    await importSchools(db, file);
    expect(db.prepare('SELECT census_no, latitude, coord_source FROM schools ORDER BY census_no').all()).toEqual([
      { census_no: 'G1', latitude: 6.91, coord_source: 'excel' },
      { census_no: 'M1', latitude: 6.97, coord_source: 'manual' },
      { census_no: 'R1', latitude: 6.95, coord_source: 'reference' },
    ]);
    db.close();
  });
});

describe('same-named schools in the same town', () => {
  it('imports both when their census numbers differ (no crash)', async () => {
    const db = openDatabase(':memory:');
    const file = await writeXlsx([
      ['Census No', 'School Name', 'School Address', 'District'],
      [101, 'SRI RAHULA M.V.', 'TEMPLE RD, COLOMBO 13', '11.Colombo'],
      [102, 'SRI RAHULA M.V.', 'CHURCH ST, COLOMBO 13', '11.Colombo'],
    ]);
    const r = await importSchools(db, file);
    expect(r).toMatchObject({ imported: 2, rejected: 0 });
    db.close();
  });
});

describe('footers in merged cells', () => {
  it('does not read a footer merged across columns as a school', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Provincial - Northern');
    ws.addRow(['Seq No.', 'Census No', 'School Name', 'School Address', 'District']);
    ws.addRow(['1', 9001, 'DELFT MAHA VIDYALAYAM', 'WARD NO-10, DELFT', '41.Jaffna']);
    ws.addRow([]);
    ws.addRow(['Data source : 2024 Census Data']);
    ws.mergeCells('A4:C4');
    const file = join(tmpdir(), `merged-footer-${process.pid}.xlsx`);
    await wb.xlsx.writeFile(file);
    const db = openDatabase(':memory:');
    const r = await importSchools(db, file);
    expect(r).toMatchObject({ imported: 1, rejected: 0 });
    db.close();
  });
});
