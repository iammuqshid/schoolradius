import type { DB } from './db';
import type { Medium, MetaResponse, School, SchoolType, Gender } from '../shared/types';

interface SchoolRow {
  id: number;
  census_no: string | null;
  name: string;
  school_type: SchoolType | null;
  district: string | null;
  education_zone: string | null;
  city: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  medium_sinhala: number;
  medium_tamil: number;
  medium_english: number;
  gender: Gender | null;
  grade_from: number | null;
  grade_to: number | null;
  category: string | null;
}

const SCHOOL_COLUMNS = `id, census_no, name, school_type, district, education_zone, city, address,
  latitude, longitude, medium_sinhala, medium_tamil, medium_english, gender, grade_from, grade_to, category`;

function rowToSchool(r: SchoolRow): School {
  const mediums: Medium[] = [];
  if (r.medium_sinhala) mediums.push('Sinhala');
  if (r.medium_tamil) mediums.push('Tamil');
  if (r.medium_english) mediums.push('English');
  return {
    id: r.id,
    censusNo: r.census_no,
    name: r.name,
    schoolType: r.school_type,
    district: r.district,
    educationZone: r.education_zone,
    city: r.city,
    address: r.address,
    latitude: r.latitude,
    longitude: r.longitude,
    mediums,
    gender: r.gender,
    gradeFrom: r.grade_from,
    gradeTo: r.grade_to,
    category: r.category,
  };
}

/** Every school, located or not, in id order. */
export function getAllSchools(db: DB): School[] {
  return (db.prepare(`SELECT ${SCHOOL_COLUMNS} FROM schools ORDER BY id`).all() as SchoolRow[]).map(rowToSchool);
}

export function getMeta(db: DB): MetaResponse {
  const districts = (
    db
      .prepare(
        `SELECT DISTINCT district FROM schools WHERE district IS NOT NULL AND coord_status = 'valid'
         ORDER BY district`,
      )
      .all() as { district: string }[]
  ).map((r) => r.district);

  const t = db
    .prepare(
      `SELECT COUNT(*) AS schools,
              SUM(coord_status = 'valid') AS searchable
       FROM schools`,
    )
    .get() as { schools: number; searchable: number | null };

  const last = db
    .prepare(
      `SELECT finished_at, source_file, imported, rejected FROM import_runs
       WHERE finished_at IS NOT NULL ORDER BY id DESC LIMIT 1`,
    )
    .get() as
    | { finished_at: string; source_file: string; imported: number; rejected: number }
    | undefined;

  const searchable = t.searchable ?? 0;
  const grades = db.prepare('SELECT COUNT(*) AS n FROM schools WHERE grade_from IS NOT NULL').get() as { n: number };
  const yearSpans = db
    .prepare(
      `SELECT grade_from || '-' || grade_to AS span, COUNT(*) AS count FROM schools
       WHERE grade_from IS NOT NULL AND grade_to IS NOT NULL AND coord_status = 'valid'
       GROUP BY grade_from, grade_to ORDER BY grade_from, grade_to`,
    )
    .all() as { span: string; count: number }[];
  return {
    districts,
    hasGradeData: grades.n > 0,
    yearSpans,
    totals: { schools: t.schools, searchable, withoutCoordinates: t.schools - searchable },
    lastImport: last
      ? {
          finishedAt: last.finished_at,
          sourceFile: last.source_file,
          imported: last.imported,
          rejected: last.rejected,
        }
      : null,
  };
}
