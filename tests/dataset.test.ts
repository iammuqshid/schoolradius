import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase, type DB } from '../src/tools/db';
import { exportDataset } from '../src/tools/exportData';
import { SchoolIndex, districtPath, packDataset, schoolPath, unpackSchools, type Dataset } from '../src/shared/dataset';
import { slugify } from '../src/shared/slug';
import { HOME, northOf } from './fixtures';

function seed(db: DB) {
  const ins = db.prepare(`INSERT INTO schools (census_no, name, name_key, school_type, district, education_zone, city, latitude, longitude,
      coord_status, coord_source, medium_sinhala, medium_tamil, medium_english, gender, grade_from, grade_to, category)
    VALUES (?, ?, lower(?), ?, ?, 'Colombo', 'Testville', ?, ?, ?, 'excel', ?, ?, ?, ?, ?, ?, ?)`);
  const at = (km: number) => northOf(HOME.lat, km);
  ins.run('1', 'Near National', 'Near National', 'National', 'Colombo', at(0.8), HOME.lng, 'valid', 1, 0, 1, 'Boys', 1, 13, '1AB');
  ins.run('2', 'Mid Provincial', 'Mid Provincial', 'Provincial', 'Colombo', at(1.6), HOME.lng, 'valid', 1, 1, 0, 'Mixed', 6, 13, '1C');
  ins.run('3', 'Far Provincial', 'Far Provincial', 'Provincial', 'Gampaha', at(4.2), HOME.lng, 'valid', 0, 1, 0, 'Girls', 1, 5, 'Type 3');
  ins.run('4', 'Very Far', 'Very Far', 'National', 'Gampaha', at(20), HOME.lng, 'valid', 1, 0, 0, 'Mixed', 1, 13, '1AB');
  db.prepare(`INSERT INTO schools (census_no, name, name_key, school_type, district, coord_status) VALUES ('5', 'Unplaced', 'unplaced', 'National', 'Colombo', 'missing')`).run();
}

describe('dataset export and in-browser search', () => {
  let db: DB;
  let dir: string;
  let idx: SchoolIndex;
  beforeEach(() => {
    db = openDatabase(':memory:');
    seed(db);
    dir = mkdtempSync(join(tmpdir(), 'dataset-'));
    const out = exportDataset(db, join(dir, 'schools.json'));
    idx = SchoolIndex.fromDataset(JSON.parse(readFileSync(out.path, 'utf8')) as Dataset);
  });
  afterEach(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('round-trips every field through the compact file', () => {
    const near = idx.schools.find((s) => s.name === 'Near National')!;
    expect(near).toMatchObject({
      censusNo: '1', schoolType: 'National', district: 'Colombo', educationZone: 'Colombo', city: 'Testville',
      mediums: ['Sinhala', 'English'], gender: 'Boys', gradeFrom: 1, gradeTo: 13, category: '1AB',
    });
    expect(unpackSchools(packDataset(idx.schools, null))).toEqual(idx.schools);
  });

  it('returns schools within the radius, nearest first, with matching counts', () => {
    const r = idx.search({ location: HOME, radiusKm: 5 });
    expect(r.results.map((s) => s.name)).toEqual(['Near National', 'Mid Provincial', 'Far Provincial']);
    expect(r.summary).toEqual({ total: 3, byType: { National: 1, Provincial: 2, Unspecified: 0 } });
    expect(r.results[0].distanceKm).toBeCloseTo(0.8, 2);
  });

  it('applies filters, including mixed schools for boys or girls and the Grade 1 filter', () => {
    expect(idx.search({ location: HOME, radiusKm: 5, gender: 'Boys' }).results.map((s) => s.name)).toEqual(['Near National', 'Mid Provincial']);
    expect(idx.search({ location: HOME, radiusKm: 5, medium: 'Tamil', schoolType: 'Provincial' }).summary.total).toBe(2);
    expect(idx.search({ location: HOME, radiusKm: 5, grade1: true }).results.map((s) => s.name)).toEqual(['Near National', 'Far Provincial']);
    expect(idx.search({ location: HOME, radiusKm: 0.5 }).summary.total).toBe(0);
  });

  it('reports totals, districts and year spans like the old /api/meta', () => {
    expect(idx.meta.totals).toEqual({ schools: 5, searchable: 4, withoutCoordinates: 1 });
    expect(idx.meta.districts).toEqual(['Colombo', 'Gampaha']);
    expect(idx.meta.hasGradeData).toBe(true);
    expect(idx.meta.yearSpans).toEqual([
      { span: '1-5', count: 1 },
      { span: '1-13', count: 2 },
      { span: '6-13', count: 1 },
    ]);
  });

  it('lists schools closer to home than a chosen school, ignoring the search radius', () => {
    const far = idx.schools.find((s) => s.name === 'Far Provincial')!;
    const r = idx.closer(far.id, HOME, {})!;
    expect(r.target.name).toBe('Far Provincial');
    expect(r.results.map((s) => s.name)).toEqual(['Near National', 'Mid Provincial']);
    expect(idx.closer(far.id, HOME, { schoolType: 'National' })!.results.map((s) => s.name)).toEqual(['Near National']);
    const unplaced = idx.schools.find((s) => s.name === 'Unplaced')!;
    expect(idx.closer(unplaced.id, HOME, {})).toBeNull();
    expect(idx.closer(99999, HOME, {})).toBeNull();
  });

  it('gives a compact overview of located schools and nearest neighbours', () => {
    expect(idx.overview().map((p) => [p[3], p[4]])).toEqual([['N', 'Near National'], ['P', 'Mid Provincial'], ['P', 'Far Provincial'], ['N', 'Very Far']]);
    const near = idx.schools.find((s) => s.name === 'Near National')!;
    expect(idx.nearest(near, 2).map((n) => n.school.name)).toEqual(['Mid Provincial', 'Far Provincial']);
  });

  it('limits the overview dots by the filters (not by radius)', () => {
    expect(idx.overview({ district: 'Gampaha' }).map((p) => p[4])).toEqual(['Far Provincial', 'Very Far']);
    expect(idx.overview({ gender: 'Girls' }).map((p) => p[4])).toEqual(['Mid Provincial', 'Far Provincial', 'Very Far']);
    expect(idx.overview({ medium: 'Tamil', schoolType: 'Provincial', yearSpan: '6-13' }).map((p) => p[4])).toEqual(['Mid Provincial']);
    expect(idx.overview({}).length).toBe(4);
  });

  it('makes stable, readable page paths', () => {
    expect(slugify("St. Anthony's B.M.V., Colombo 13")).toBe('st-anthonys-bmv-colombo-13');
    expect(schoolPath({ id: 7, censusNo: '214', name: "St. Anthony's Roman Catholic Boys M.V." })).toBe('/school/214-st-anthonys-roman-catholic-boys-mv/');
    expect(districtPath('Nuwara Eliya')).toBe('/district/nuwara-eliya/');
  });
});
