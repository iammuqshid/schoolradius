/**
 * Writes the school list for the browser: public/data/schools.json (see src/shared/dataset.ts).
 * The import runs this automatically; `npm run export:data` runs it on its own.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DB } from './db';
import { getAllSchools, getMeta } from './repository';
import { packDataset } from '../shared/dataset';

export const DATASET_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../../public/data/schools.json');

export function exportDataset(db: DB, out = DATASET_PATH) {
  const schools = getAllSchools(db);
  const data = packDataset(schools, getMeta(db).lastImport);
  mkdirSync(dirname(out), { recursive: true });
  const json = JSON.stringify(data);
  writeFileSync(out, json);
  return { path: out, schools: schools.length, bytes: Buffer.byteLength(json) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { openDatabase } = await import('./db');
  const r = exportDataset(openDatabase());
  console.log(`Wrote ${r.schools} schools (${(r.bytes / 1024).toFixed(0)} KB) to ${r.path}`);
}
