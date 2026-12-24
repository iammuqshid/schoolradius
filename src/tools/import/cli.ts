/**
 * Import schools from one or more Excel (.xlsx) or CSV files into the SQLite database.
 *
 *   npm run import:schools -- <file.xlsx> [more.xlsx …] [--dry-run] [--mapping mapping.json]
 *                                         [--overrides data/coordinate-overrides.csv]
 *
 * The import replaces the current school list. Coordinates added through
 * geocoding or manual overrides are kept and re-applied.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { runCoordinateCheck, summarise } from '../geocode/checkCli';
import { exportDataset } from '../exportData';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../db';
import { importSchools, type ImportReport } from './importer';
import { importManualOverrides } from './overrides';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function csvEscape(v: unknown) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function writeIssuesCsv(report: ImportReport): string {
  const dir = resolve(root, 'data/import-reports');
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const path = resolve(dir, `import-${stamp}.csv`);
  const lines = [
    'severity,sheet,row,field,school_name,message',
    ...report.issues.map((i) =>
      [i.severity, i.sheet, i.row, i.field, i.schoolName, i.message].map(csvEscape).join(','),
    ),
  ];
  writeFileSync(path, lines.join('\n') + '\n');
  return path;
}

async function main() {
  const args = process.argv.slice(2);
  const valueFlags = new Set(['--mapping', '--overrides']);
  const files = args.filter((a, i) => !a.startsWith('--') && !valueFlags.has(args[i - 1]));
  if (files.length === 0) {
    console.error('Usage: npm run import:schools -- <file.xlsx> [more.xlsx …] [--dry-run] [--mapping mapping.json] [--overrides overrides.csv]');
    process.exit(1);
  }
  const paths = files.map((f) => resolve(f));
  for (const path of paths) {
    if (!existsSync(path)) {
      console.error(`File not found: ${path}`);
      process.exit(1);
    }
  }
  const db = openDatabase();
  const dryRun = process.argv.includes('--dry-run');
  const mappingPath = arg('--mapping');
  const mapping = mappingPath ? JSON.parse(readFileSync(resolve(mappingPath), 'utf8')) : undefined;

  // Manual coordinates: data/coordinate-overrides.csv always, plus any --overrides file(s) (CSV or Excel).
  const overrideFiles = [resolve(root, 'data/coordinate-overrides.csv')];
  args.forEach((a, i) => {
    if (args[i - 1] === '--overrides') overrideFiles.push(resolve(a));
  });
  if (!dryRun) {
    for (const f of overrideFiles) {
      const o = await importManualOverrides(db, f);
      if (o.applied || o.errors.length) console.log(`Manual coordinates from ${f}: ${o.applied} loaded${o.skippedEmpty ? `, ${o.skippedEmpty} rows not filled in yet` : ''}`);
      o.errors.forEach((e) => console.warn(`  ! ${e}`));
    }
  }

  const report = await importSchools(db, paths, { mapping, dryRun });

  console.log(`\n${dryRun ? 'DRY RUN – nothing was written\n' : ''}Import of ${report.sourceFile}`);
  for (const s of report.sheets) {
    console.log(`\n  Sheet "${s.name}" (header on row ${s.headerRow}, ${s.rows} data rows)`);
    for (const [field, header] of Object.entries(s.mapping)) console.log(`    ${field.padEnd(14)} ← "${header}"`);
    if (s.unmapped.length) console.log(`    (kept as extra data: ${s.unmapped.join(', ')})`);
  }
  console.log(`
  Rows read ............ ${report.totalRows}${report.skippedOutOfScope ? `  (+${report.skippedOutOfScope} outside the selected districts, skipped)` : ''}
  Imported ............. ${report.imported}
  Rejected ............. ${report.rejected}
  With coordinates ..... ${report.withCoordinates}  (searchable)
  Without coordinates .. ${report.withoutCoordinates}  (${report.invalidCoordinates} invalid)
  By type .............. ${Object.entries(report.byType).map(([k, v]) => `${k}: ${v}`).join(', ') || '–'}
  Warnings ............. ${report.warnings}`);

  const rejected = report.issues.filter((i) => i.severity === 'rejected');
  if (rejected.length) {
    console.log('\n  Rejected rows:');
    rejected.slice(0, 20).forEach((i) => console.log(`    [${i.sheet} row ${i.row ?? '-'}] ${i.message}`));
    if (rejected.length > 20) console.log(`    … and ${rejected.length - 20} more`);
  }
  if (report.issues.length) console.log(`\n  Full issue list: ${writeIssuesCsv(report)}`);
  if (report.withoutCoordinates && !dryRun) {
    console.log('\n  Tip: add Latitude and Longitude for these schools in the Excel file and import again.');
  }
  if (!dryRun && report.imported) {
    console.log('');
    console.log(summarise(runCoordinateCheck(db)));
    const out = exportDataset(db);
    console.log(`\n  Website data: ${out.path} (${(out.bytes / 1024).toFixed(0)} KB)`);
  }
  db.close();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
