/**
 * Fill in missing school coordinates using OpenStreetMap Nominatim.
 *
 *   npm run geocode:missing [-- --limit 50] [--allow-approximate] [--dry-run]
 *
 * Only results that OSM tags as a school are accepted by default, because placing
 * a school at its town centre would make distance results misleading. Use
 * --allow-approximate to also accept town/locality matches (flagged in the note).
 * Results are stored as 'geocoded' overrides, so they survive re-imports, and a
 * manual override always takes precedence. Review the output before relying on it.
 */
import { openDatabase } from '../db';
import { checkCoordinates } from '../../shared/geo';
import { isSchoolPlace, nominatimSearch } from './nominatim';
import { matchKeys, saveOverride } from '../import/overrides';

const argv = process.argv.slice(2);
const limitIdx = argv.indexOf('--limit');
const limit = limitIdx >= 0 ? Number(argv[limitIdx + 1]) : Infinity;
const allowApprox = argv.includes('--allow-approximate');
const dryRun = argv.includes('--dry-run');

interface Row {
  id: number;
  census_no: string | null;
  name: string;
  city: string | null;
  district: string | null;
  address: string | null;
}

async function main() {
  const db = openDatabase();
  const rows = db
    .prepare(
      `SELECT id, census_no, name, city, district, address FROM schools
       WHERE coord_status != 'valid' ORDER BY district, name`,
    )
    .all() as Row[];
  const todo = rows.slice(0, Number.isFinite(limit) ? limit : rows.length);
  console.log(`${rows.length} school(s) without valid coordinates; geocoding ${todo.length}…\n`);

  const update = db.prepare(
    `UPDATE schools SET latitude = ?, longitude = ?, coord_status = 'valid', coord_source = 'geocoded',
       updated_at = datetime('now') WHERE id = ?`,
  );
  let found = 0;
  let approx = 0;

  for (const s of todo) {
    const queries = [
      [s.name, s.city, s.district, 'Sri Lanka'].filter(Boolean).join(', '),
      [s.name, s.district, 'Sri Lanka'].filter(Boolean).join(', '),
    ];
    let chosen: { lat: number; lng: number; note: string } | null = null;
    try {
      for (const q of queries) {
        const places = await nominatimSearch(q, { limit: 5 });
        const school = places.find(isSchoolPlace);
        if (school) {
          chosen = { lat: +school.lat, lng: +school.lon, note: `OSM: ${school.display_name}` };
          break;
        }
      }
      if (!chosen && allowApprox) {
        const q = [s.address ?? s.city, s.district, 'Sri Lanka'].filter(Boolean).join(', ');
        const [place] = await nominatimSearch(q, { limit: 1 });
        if (place) chosen = { lat: +place.lat, lng: +place.lon, note: `APPROXIMATE (locality): ${place.display_name}` };
      }
    } catch (e) {
      console.warn(`  ! ${s.name}: ${(e as Error).message}`);
      continue;
    }

    const check = chosen ? checkCoordinates(chosen.lat, chosen.lng) : null;
    if (!chosen || !check || check.status !== 'valid') {
      console.log(`  – ${s.name} (${s.city ?? s.district ?? '?'}): not found`);
      continue;
    }
    const isApprox = chosen.note.startsWith('APPROXIMATE');
    console.log(`  ${isApprox ? '~' : '✓'} ${s.name}: ${check.lat.toFixed(5)}, ${check.lng.toFixed(5)}  ${chosen.note}`);
    if (isApprox) approx++;
    else found++;
    if (!dryRun) {
      const key = matchKeys({ censusNo: s.census_no, name: s.name, district: s.district })[0];
      db.transaction(() => {
        saveOverride(db, key, { latitude: check.lat, longitude: check.lng, source: 'geocoded', note: chosen!.note });
        update.run(check.lat, check.lng, s.id);
      })();
    }
  }
  console.log(`\nDone: ${found} matched as schools, ${approx} approximate, ${todo.length - found - approx} not found.`);
  if (dryRun) console.log('(dry run – nothing saved)');
  db.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
