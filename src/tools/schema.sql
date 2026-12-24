-- Government School Finder – SQLite schema (v1)
-- Draft based on the Epic's attribute list (US1 AC2). Revisit once the real Excel
-- dataset has been inspected (extra columns land in `extra_json` until then).

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schools (
  id              INTEGER PRIMARY KEY,
  census_no       TEXT UNIQUE,                       -- MoE census number / school ID when available
  name            TEXT NOT NULL,
  name_key        TEXT NOT NULL,                     -- normalised name for duplicate detection
  school_type     TEXT CHECK (school_type IN ('National', 'Provincial')),
  district        TEXT,
  education_zone  TEXT,
  city            TEXT,
  address         TEXT,
  latitude        REAL,
  longitude       REAL,
  coord_status    TEXT NOT NULL DEFAULT 'missing'
                  CHECK (coord_status IN ('valid', 'missing', 'invalid')),
  coord_source    TEXT CHECK (coord_source IN ('excel', 'geocoded', 'manual', 'reference')),
  medium_sinhala  INTEGER NOT NULL DEFAULT 0 CHECK (medium_sinhala IN (0, 1)),
  medium_tamil    INTEGER NOT NULL DEFAULT 0 CHECK (medium_tamil IN (0, 1)),
  medium_english  INTEGER NOT NULL DEFAULT 0 CHECK (medium_english IN (0, 1)),
  gender          TEXT CHECK (gender IN ('Boys', 'Girls', 'Mixed')),
  grade_from      INTEGER CHECK (grade_from BETWEEN 1 AND 13),   -- lowest grade taught (1 = has Grade 1)
  grade_to        INTEGER CHECK (grade_to BETWEEN 1 AND 13),
  category        TEXT,                              -- Ministry category: 1AB, 1C, Type 2, Type 3
  raw_school_type TEXT,                              -- original spreadsheet values, kept for audit
  raw_medium      TEXT,
  raw_gender      TEXT,
  source_sheet    TEXT,
  source_row      INTEGER,
  extra_json      TEXT,                              -- unmapped spreadsheet columns as JSON
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
  -- coordinates are present exactly when status is 'valid'
  CHECK ((coord_status = 'valid') = (latitude IS NOT NULL AND longitude IS NOT NULL))
);

-- Not unique: different schools can share a name and town (they differ by census number).
CREATE INDEX IF NOT EXISTS ix_schools_identity
  ON schools (name_key, COALESCE(lower(district), ''), COALESCE(lower(city), ''));
CREATE INDEX IF NOT EXISTS ix_schools_geo ON schools (coord_status, latitude, longitude);
CREATE INDEX IF NOT EXISTS ix_schools_district ON schools (district);

-- Coordinates supplied outside the Excel file. Kept separately so they survive a
-- fresh re-import of the spreadsheet. Precedence when importing:
--   manual > reference > coordinates in the Excel file > geocoded
-- ('reference' = matched from a trusted coordinates file and chosen to replace Excel values).
CREATE TABLE IF NOT EXISTS coordinate_overrides (
  match_key   TEXT PRIMARY KEY,                      -- 'census:<no>' or 'name:<name_key>|<district>'
  latitude    REAL NOT NULL,
  longitude   REAL NOT NULL,
  source      TEXT NOT NULL CHECK (source IN ('geocoded', 'manual', 'reference')),
  note        TEXT,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS import_runs (
  id                  INTEGER PRIMARY KEY,
  source_file         TEXT NOT NULL,
  started_at          TEXT NOT NULL,
  finished_at         TEXT,
  total_rows          INTEGER NOT NULL DEFAULT 0,
  imported            INTEGER NOT NULL DEFAULT 0,
  rejected            INTEGER NOT NULL DEFAULT 0,
  warnings            INTEGER NOT NULL DEFAULT 0,
  without_coordinates INTEGER NOT NULL DEFAULT 0,
  column_mapping_json TEXT
);

CREATE TABLE IF NOT EXISTS import_issues (
  id          INTEGER PRIMARY KEY,
  run_id      INTEGER NOT NULL REFERENCES import_runs(id) ON DELETE CASCADE,
  sheet       TEXT,
  row_number  INTEGER,
  severity    TEXT NOT NULL CHECK (severity IN ('rejected', 'warning')),
  field       TEXT,
  message     TEXT NOT NULL,
  school_name TEXT
);
CREATE INDEX IF NOT EXISTS ix_import_issues_run ON import_issues (run_id);
