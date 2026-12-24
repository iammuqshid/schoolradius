/**
 * Inspect a school spreadsheet before importing it.
 *
 *   npm run inspect:excel -- <file.xlsx> [--out report.md]
 *
 * Prints, per sheet: the detected header row, every column with fill rate and
 * sample/distinct values, the field mapping the importer would use, coordinate
 * availability and validity, and the issues a dry-run import would raise.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readWorkbook } from '../src/tools/import/readExcel';
import { detectColumns } from '../src/tools/import/columnMap';
import { cleanText } from '../src/tools/import/normalize';
import { importSchools } from '../src/tools/import/importer';
import { openDatabase } from '../src/tools/db';

async function main() {
  const file = process.argv[2];
  if (!file) {
    console.error('Usage: npm run inspect:excel -- <file.xlsx> [--out report.md]');
    process.exit(1);
  }
  const outIdx = process.argv.indexOf('--out');
  const lines: string[] = [];
  const log = (s = '') => lines.push(s);

  const sheets = await readWorkbook(resolve(file));
  log(`# Dataset inspection: ${file}\n`);
  log(`Sheets: ${sheets.map((s) => `"${s.sheetName}" (${s.rows.length} rows)`).join(', ')}\n`);

  for (const s of sheets) {
    log(`## Sheet "${s.sheetName}"`);
    log(`Header row: ${s.headerRowNumber} · data rows: ${s.rows.length}\n`);
    log('| # | Column | Filled | Distinct | Examples / range |');
    log('|---|---|---|---|---|');
    s.headers.forEach((h, i) => {
      const vals = s.rows.map((r) => r.values[i]).filter((v) => cleanText(v) !== null);
      const distinct = new Map<string, number>();
      vals.forEach((v) => distinct.set(String(v).trim(), (distinct.get(String(v).trim()) ?? 0) + 1));
      const nums = vals.map(Number).filter(Number.isFinite);
      let examples: string;
      if (nums.length === vals.length && nums.length > 0 && distinct.size > 12) {
        examples = `numeric ${Math.min(...nums)} … ${Math.max(...nums)}`;
      } else if (distinct.size <= 12) {
        examples = [...distinct.entries()].sort((a, b) => b[1] - a[1]).map(([v, c]) => `${v} (${c})`).join('; ');
      } else {
        examples = [...distinct.keys()].slice(0, 4).join('; ') + ' …';
      }
      const pct = s.rows.length ? Math.round((vals.length / s.rows.length) * 100) : 0;
      log(`| ${i + 1} | ${h || '(blank)'} | ${pct}% | ${distinct.size} | ${examples.replace(/\|/g, '/')} |`);
    });
    const { mapping } = detectColumns(s.headers);
    log('\nHeader-based field mapping:');
    for (const [f, i] of Object.entries(mapping)) log(`- ${f} ← "${s.headers[i as number]}"`);
    log('');
  }

  // Dry-run import against an in-memory DB to surface validation issues.
  const db = openDatabase(':memory:');
  const r = await importSchools(db, resolve(file), { dryRun: true });
  log('## Dry-run import');
  for (const sh of r.sheets) {
    log(`Final mapping for "${sh.name}": ${Object.entries(sh.mapping).map(([f, h]) => `${f}←"${h}"`).join(', ')}`);
    if (sh.unmapped.length) log(`Unmapped (stored as extra): ${sh.unmapped.join(', ')}`);
  }
  log(`
- Rows: ${r.totalRows}
- Would import: ${r.imported}; would reject: ${r.rejected}
- With valid coordinates: ${r.withCoordinates}; without: ${r.withoutCoordinates} (invalid: ${r.invalidCoordinates})
- By type: ${Object.entries(r.byType).map(([k, v]) => `${k} ${v}`).join(', ')}
`);
  const grouped = new Map<string, number>();
  r.issues.forEach((i) => {
    const key = `${i.severity}: ${i.message.replace(/"[^"]*"/g, '"…"').replace(/row \d+/g, 'row N').replace(/\(.*?\)/g, '(…)')}`;
    grouped.set(key, (grouped.get(key) ?? 0) + 1);
  });
  log('### Issue summary');
  [...grouped.entries()].sort((a, b) => b[1] - a[1]).forEach(([k, c]) => log(`- ${c} × ${k}`));
  const text = lines.join('\n');
  console.log(text);
  if (outIdx >= 0) writeFileSync(resolve(process.argv[outIdx + 1]), text + '\n');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
