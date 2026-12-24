/**
 * Add coordinates from a reference schools file (CSV), matched to the imported
 * Ministry list by census number and name.
 *
 *   npm run coords:csv -- <schools.csv> [osm-places.json] [--replace] [--dry-run]
 *
 * The CSV needs columns for the school name, district, latitude and longitude
 * (a census number column is used when present). An optional OpenStreetMap places
 * file helps tell apart schools with the same name in one district.
 *
 * Default: only schools WITHOUT coordinates are filled (stored as 'geocoded').
 * --replace: matched coordinates replace those from the Excel sheets too (stored as
 *            'reference', which outranks Excel values on every future import).
 * Manual corrections are never touched.
 * Every school's outcome is written to data/import-reports/reference-match-*.csv.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../db';
import { matchKeys, parseCsv, saveOverride } from '../import/overrides';
import { normalizeHeader } from '../import/columnMap';
import { checkCoordinates, haversineKm } from '../../shared/geo';
import { parseOsmPlaces } from './osmMatch';
import { matchReference, type OfficialSchool, type ReferenceSchool } from './referenceMatch';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const args = process.argv.slice(2);
const files = args.filter((a) => !a.startsWith('--'));
const replace = args.includes('--replace');
const dryRun = args.includes('--dry-run');

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function readReference(path: string, districts: Set<string>): { refs: ReferenceSchool[]; skipped: number } {
  const [header, ...rows] = parseCsv(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  const norm = header.map(normalizeHeader);
  const find = (...names: string[]) => norm.findIndex((h) => names.includes(h));
  const c = {
    id: find('id', 'school id', 'ref'),
    name: find('name', 'school name', 'school'),
    district: find('district', 'district name'),
    lat: find('latitude', 'lat'),
    lng: find('longitude', 'lng', 'long', 'lon'),
    census: find('censusno', 'census no', 'census number', 'census'),
  };
  const missing = (['name', 'district', 'lat', 'lng'] as const).filter((k) => c[k] < 0);
  if (missing.length) throw new Error(`The CSV needs these columns: ${missing.join(', ')} (found: ${header.join(', ')})`);
  let skipped = 0;
  const refs: ReferenceSchool[] = [];
  rows.forEach((r, i) => {
    const district = (r[c.district] ?? '').trim();
    if (!districts.has(district.toLowerCase())) return; // other provinces
    const chk = checkCoordinates(r[c.lat], r[c.lng]);
    if (chk.status !== 'valid' || !r[c.name]?.trim()) {
      skipped++;
      return;
    }
    const census = c.census >= 0 && r[c.census]?.trim() ? Number(r[c.census]) : null;
    refs.push({
      ref: c.id >= 0 ? r[c.id] : `row ${i + 2}`,
      name: r[c.name].trim(),
      district,
      lat: chk.lat,
      lng: chk.lng,
      census: Number.isFinite(census) ? census : null,
    });
  });
  return { refs, skipped };
}

function main() {
  if (!files[0]) {
    console.error('Usage: npm run coords:csv -- <schools.csv> [osm-places.json] [--replace] [--dry-run]');
    process.exit(1);
  }
  const db = openDatabase();
  type Row = OfficialSchool & { latitude: number | null; longitude: number | null; coord_source: string | null };
  const officials = db
    .prepare('SELECT id, census_no AS censusNo, name, district, city, address, education_zone AS zone, latitude, longitude, coord_source FROM schools')
    .all() as Row[];
  if (!officials.length) {
    console.error('No schools in the database. Run "npm run import:schools" first.');
    process.exit(1);
  }
  const districts = new Set(officials.map((o) => (o.district ?? '').toLowerCase()));
  const { refs, skipped } = readReference(resolve(files[0]), districts);
  const places = files[1] ? parseOsmPlaces(JSON.parse(readFileSync(resolve(files[1]), 'utf8'))) : [];
  console.log(`Reference file: ${refs.length} schools in ${[...districts].filter(Boolean).join(', ')}${skipped ? ` (${skipped} rows without usable coordinates skipped)` : ''}`);

  const manual = new Set(
    (db.prepare(`SELECT match_key FROM coordinate_overrides WHERE source = 'manual'`).all() as { match_key: string }[]).map((r) => r.match_key),
  );
  const results = matchReference(officials, refs, places);
  const update = db.prepare(
    `UPDATE schools SET latitude = ?, longitude = ?, coord_status = 'valid', coord_source = ?, updated_at = datetime('now') WHERE id = ?`,
  );

  const report: string[][] = [];
  const count = { filled: 0, replaced: 0, keptManual: 0, keptExisting: 0, unmatched: 0 };
  const moved: number[] = [];
  db.transaction(() => {
    for (const r of results) {
      const s = r.school as Row;
      const had = s.latitude !== null;
      let action: string;
      if (!r.ref) {
        action = r.farFromZoneKm
          ? `not matched (closest name was ${r.farFromZoneKm.toFixed(0)} km from the school's zone)`
          : r.sameName ? `not matched (${r.sameName} same-named rows in file)` : 'not matched';
        count.unmatched++;
      } else if (matchKeys(s).some((k) => manual.has(k))) {
        action = 'kept your manual correction';
        count.keptManual++;
      } else if (had && !replace) {
        action = 'kept existing (use --replace)';
        count.keptExisting++;
      } else {
        const source = replace ? 'reference' : 'geocoded';
        action = had ? 'replaced' : 'filled';
        if (had) {
          count.replaced++;
          moved.push(haversineKm(r.ref, { lat: s.latitude!, lng: s.longitude! }));
        } else count.filled++;
        if (!dryRun) {
          saveOverride(db, matchKeys(s)[0], {
            latitude: r.ref.lat,
            longitude: r.ref.lng,
            source,
            note: `${r.ref.ref} "${r.ref.name}" (${r.tier}${r.byTown ? ', told apart by town' : ''})`,
          });
          update.run(r.ref.lat, r.ref.lng, source, s.id);
        }
      }
      report.push([
        action, r.tier ?? '', s.censusNo ?? '', s.name, s.district ?? '', s.address ?? '',
        r.ref?.ref ?? '', r.ref?.name ?? '', r.ref?.lat.toFixed(6) ?? '', r.ref?.lng.toFixed(6) ?? '',
        had ? `${s.latitude!.toFixed(6)}, ${s.longitude!.toFixed(6)}` : '',
        had && r.ref ? haversineKm(r.ref, { lat: s.latitude!, lng: s.longitude! }).toFixed(2) : '',
      ]);
    }
  })();

  const dir = resolve(root, 'data/import-reports');
  mkdirSync(dir, { recursive: true });
  const out = resolve(dir, `reference-match-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`);
  writeFileSync(
    out,
    [
      'action,match,census_no,school_name,district,address,reference_id,reference_name,latitude,longitude,previous_coordinates,km_from_previous',
      ...report.map((r) => r.map(csvCell).join(',')),
    ].join('\n') + '\n',
  );

  const matched = results.filter((r) => r.ref).length;
  const tiers = new Map<string, number>();
  results.forEach((r) => r.tier && tiers.set(r.tier, (tiers.get(r.tier) ?? 0) + 1));
  moved.sort((a, b) => a - b);
  console.log(`
${dryRun ? 'DRY RUN – nothing saved\n' : ''}  Matched ............... ${matched} of ${results.length}  (${[...tiers].map(([t, n]) => `${t} ${n}`).join(', ')})
  Filled (had none) ..... ${count.filled}
  Replaced .............. ${count.replaced}${moved.length ? `  (moved by median ${(moved[moved.length >> 1] * 1000).toFixed(0)} m)` : ''}
  Kept existing ......... ${count.keptExisting}${count.keptExisting ? '  (run with --replace to use the file for these too)' : ''}
  Kept manual ........... ${count.keptManual}
  Not matched ........... ${count.unmatched}
${[...districts].filter(Boolean).map((d) => `  ${d.padEnd(22, '.')} ${results.filter((r) => (r.school.district ?? '').toLowerCase() === d && r.ref).length}/${results.filter((r) => (r.school.district ?? '').toLowerCase() === d).length} matched`).join('\n')}

  Review file: ${out}`);
  db.close();
}

main();
