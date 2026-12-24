import Database from 'better-sqlite3';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type DB = Database.Database;

const here = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DB_PATH = resolve(here, '../../data/schools.db');

/** Open (and create if needed) the SQLite database and apply the schema. */
export function openDatabase(path = process.env.DB_PATH ?? DEFAULT_DB_PATH): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(readFileSync(resolve(here, 'schema.sql'), 'utf8'));
  migrate(db);
  return db;
}

/** Add columns introduced after a database was first created (CREATE IF NOT EXISTS won't). */
function migrate(db: DB) {
  const cols = new Set((db.prepare('PRAGMA table_info(schools)').all() as { name: string }[]).map((c) => c.name));
  const add: [string, string][] = [
    ['grade_from', 'INTEGER'],
    ['grade_to', 'INTEGER'],
    ['category', 'TEXT'],
  ];
  for (const [name, type] of add) if (!cols.has(name)) db.exec(`ALTER TABLE schools ADD COLUMN ${name} ${type}`);

  // v4: the name/town index must not be unique (same-named schools in one town exist).
  db.exec('DROP INDEX IF EXISTS ux_schools_identity');

  // v3: allow the 'reference' coordinate source. SQLite can't alter a CHECK
  // constraint, so rebuild the two tables (copying their rows) when needed.
  const sqlOf = (t: string) =>
    (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(t) as { sql: string } | undefined)?.sql ?? '';
  if (!sqlOf('coordinate_overrides').includes("'reference'") || !sqlOf('schools').includes("'reference'")) {
    const schema = readFileSync(resolve(here, 'schema.sql'), 'utf8');
    const createOf = (t: string) => {
      const m = schema.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${t} \\([\\s\\S]*?\\n\\);`));
      if (!m) throw new Error(`schema for ${t} not found`);
      return m[0].replace(`IF NOT EXISTS ${t}`, `${t}__new`);
    };
    db.pragma('foreign_keys = OFF');
    db.transaction(() => {
      for (const t of ['coordinate_overrides', 'schools']) {
        if (sqlOf(t).includes("'reference'")) continue;
        const keep = (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name).join(', ');
        db.exec(createOf(t));
        db.exec(`INSERT INTO ${t}__new (${keep}) SELECT ${keep} FROM ${t}`);
        db.exec(`DROP TABLE ${t}`);
        db.exec(`ALTER TABLE ${t}__new RENAME TO ${t}`);
      }
    })();
    db.pragma('foreign_keys = ON');
    db.exec(schema); // recreate indexes
  }
}
