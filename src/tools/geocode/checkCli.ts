/**
 * npm run check:coords
 *
 * Runs the coordinate checks (see coordCheck.ts) on the imported schools and writes:
 *   data/import-reports/coordinate-check.csv   one row per issue
 *   data/import-reports/coordinate-check.html  a map to review them: every school coloured by district,
 *                                              flagged schools listed with a link to OpenStreetMap
 * The import runs it automatically.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DB } from '../db';
import { checkCoordinates, type CheckIssue, type CheckKind, type CheckSchool } from './coordCheck';
import land from './sri-lanka-land.json';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

export const KIND_LABEL: Record<CheckKind, string> = {
  sea: 'In the sea or a lagoon',
  shared: 'Same point as schools from other places',
  district: "Among another district's schools",
  zone: 'Far from the rest of its education zone',
};

export interface CheckRun {
  checked: number;
  issues: CheckIssue[];
  csvPath: string;
  htmlPath: string;
}

export function runCoordinateCheck(db: DB, outDir = resolve(root, 'data/import-reports')): CheckRun {
  const schools = db
    .prepare(
      `SELECT id, census_no AS censusNo, name, district, education_zone AS zone, latitude AS lat, longitude AS lng
       FROM schools WHERE coord_status = 'valid' ORDER BY id`,
    )
    .all() as CheckSchool[];
  const issues = checkCoordinates(schools);
  mkdirSync(outDir, { recursive: true });

  const csvPath = resolve(outDir, 'coordinate-check.csv');
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  writeFileSync(
    csvPath,
    [
      'problem,census_no,school,district,zone,latitude,longitude,detail,openstreetmap',
      ...issues.map((i) =>
        [KIND_LABEL[i.kind], i.school.censusNo, i.school.name, i.school.district, i.school.zone, i.school.lat, i.school.lng, i.detail,
          `https://www.openstreetmap.org/?mlat=${i.school.lat}&mlon=${i.school.lng}#map=18/${i.school.lat}/${i.school.lng}`].map(q).join(','),
      ),
    ].join('\n'),
  );

  const htmlPath = resolve(outDir, 'coordinate-check.html');
  writeFileSync(htmlPath, reviewPage(schools, issues));
  return { checked: schools.length, issues, csvPath, htmlPath };
}

export function summarise(run: CheckRun): string {
  const count = (k: CheckKind) => run.issues.filter((i) => i.kind === k).length;
  const lines = (Object.keys(KIND_LABEL) as CheckKind[]).map((k) => `    ${KIND_LABEL[k].padEnd(42, '.')} ${count(k)}`);
  return [`  Coordinate check of ${run.checked} schools`, ...lines, `  Review map: ${run.htmlPath}`].join('\n');
}

/* ------------------------------------------------------------ review page */

/** Give neighbouring districts different colours (greedy colouring of districts that border each other). */
function districtColours(schools: CheckSchool[]): Record<string, string> {
  const palette = ['#1a73e8', '#d93025', '#188038', '#f29900', '#9334e6', '#00838f', '#c2185b', '#5f6368', '#795548', '#7cb342'];
  const adj = new Map<string, Set<string>>();
  const cell = (v: number) => Math.round(v / 0.05);
  const grid = new Map<string, Set<string>>();
  for (const s of schools) {
    if (!s.district) continue;
    const k = `${cell(s.lat)},${cell(s.lng)}`;
    grid.set(k, (grid.get(k) ?? new Set()).add(s.district));
  }
  for (const [k, ds] of grid) {
    const [a, b] = k.split(',').map(Number);
    const around = new Set(ds);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const d of grid.get(`${a + i},${b + j}`) ?? []) around.add(d);
    for (const d of around) for (const e of around) if (d !== e) adj.set(d, (adj.get(d) ?? new Set()).add(e));
  }
  const colours: Record<string, string> = {};
  const districts = [...new Set(schools.map((s) => s.district).filter(Boolean) as string[])].sort(
    (a, b) => (adj.get(b)?.size ?? 0) - (adj.get(a)?.size ?? 0),
  );
  for (const d of districts) {
    const taken = new Set([...(adj.get(d) ?? [])].map((n) => colours[n]));
    colours[d] = palette.find((c) => !taken.has(c)) ?? palette[districts.indexOf(d) % palette.length];
  }
  return colours;
}

/** Leaflet is embedded so the page works offline and from a file. */
const leafletDir = resolve(root, 'node_modules/leaflet/dist');
const leafletJs = () => readFileSync(resolve(leafletDir, 'leaflet.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
const leafletCss = () => readFileSync(resolve(leafletDir, 'leaflet.css'), 'utf8');

function reviewPage(schools: CheckSchool[], issues: CheckIssue[]): string {
  const [leafletJsText, leafletCssText] = [leafletJs(), leafletCss()];
  const colours = districtColours(schools);
  const districts = Object.keys(colours).sort();
  const dIndex = new Map(districts.map((d, i) => [d, i]));
  const points = schools.map((s) => [+s.lat.toFixed(5), +s.lng.toFixed(5), s.district ? dIndex.get(s.district)! : -1, s.name]);
  const flagged = issues.map((i) => ({
    k: i.kind,
    n: i.school.name,
    c: i.school.censusNo,
    d: i.school.district,
    z: i.school.zone,
    lat: i.school.lat,
    lng: i.school.lng,
    t: i.detail,
  }));
  const data = JSON.stringify({ points, districts, colours: districts.map((d) => colours[d]), flagged, kinds: KIND_LABEL, land });
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Coordinate check – School finder</title>
<style>${leafletCssText}</style>
<script>${leafletJsText}</script>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; color: #16181d; display: grid; grid-template-columns: 380px 1fr; height: 100vh; }
  aside { overflow: auto; padding: 18px 18px 40px; border-right: 1px solid #e3e5e8; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  p.lead { margin: 0 0 14px; color: #5f6368; }
  h2 { font-size: 14px; margin: 18px 0 6px; display: flex; gap: 8px; align-items: center; }
  h2 .n { color: #5f6368; font-weight: 400; }
  .dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; flex: none; }
  button.item { all: unset; display: block; width: 100%; padding: 7px 8px; border-radius: 8px; cursor: pointer; }
  button.item:hover, button.item:focus-visible { background: #f1f3f4; outline: none; }
  button.item b { font-weight: 600; }
  button.item span { display: block; color: #5f6368; font-size: 13px; }
  .ok { color: #188038; }
  #map { height: 100vh; }
  .legend { columns: 2; font-size: 12px; margin-top: 8px; }
  .legend div { display: flex; gap: 6px; align-items: center; }
  label.toggle { display: flex; gap: 6px; align-items: center; margin-top: 12px; }
  .leaflet-popup-content a { color: #1a73e8; }
  @media (max-width: 760px) { body { grid-template-columns: 1fr; grid-template-rows: 45vh 55vh; } aside { order: 2; } #map { height: 45vh; } }
</style></head>
<body>
<aside>
  <h1>Coordinate check</h1>
  <p class="lead" id="lead"></p>
  <div id="list"></div>
  <label class="toggle"><input type="checkbox" id="byDistrict" checked> Colour schools by district</label>
  <p class="lead" style="margin-top:6px">A dot whose colour differs from the schools around it may be in the wrong place.</p>
  <div class="legend" id="legend"></div>
</aside>
<div id="map"></div>
<script>
const D = ${data};
const KIND_COLOUR = { sea: '#d93025', shared: '#9334e6', district: '#f29900', zone: '#b06000' };
const map = L.map('map', { preferCanvas: true }).setView([7.85, 80.7], 8);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
L.geoJSON(D.land, { style: { color: '#9aa0a6', weight: 1, fillColor: '#f8f9fa', fillOpacity: 0.35 }, interactive: false }).addTo(map);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const osm = (lat, lng) => 'https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lng + '#map=18/' + lat + '/' + lng;

const dots = D.points.map(([lat, lng, d, name]) =>
  L.circleMarker([lat, lng], { radius: 3, weight: 0, fillOpacity: 0.8, fillColor: D.colours[d] ?? '#5f6368' })
    .bindTooltip(esc(name) + ' – ' + esc(D.districts[d] ?? '')));
const dotLayer = L.layerGroup(dots).addTo(map);
document.getElementById('byDistrict').onchange = (e) => dots.forEach((m, i) =>
  m.setStyle({ fillColor: e.target.checked ? (D.colours[D.points[i][2]] ?? '#5f6368') : '#5f6368' }));

const markers = D.flagged.map((f) => L.circleMarker([f.lat, f.lng], { radius: 8, color: '#fff', weight: 2, fillColor: KIND_COLOUR[f.k], fillOpacity: 1 })
  .bindPopup('<b>' + esc(f.n) + '</b><br>' + esc(f.d) + ' district, ' + esc(f.z) + ' zone · census ' + esc(f.c) +
    '<br><br>' + esc(D.kinds[f.k]) + ': ' + esc(f.t) +
    '<br><br><a href="' + osm(f.lat, f.lng) + '" target="_blank" rel="noopener">Open this point in OpenStreetMap</a>')
  .addTo(map));

const total = D.points.length;
document.getElementById('lead').innerHTML = D.flagged.length
  ? total.toLocaleString() + ' schools checked. <b>' + D.flagged.length + '</b> need a look. Click one to see it on the map, then open it in OpenStreetMap to compare.'
  : '<span class="ok">All ' + total.toLocaleString() + ' schools passed.</span>';
const list = document.getElementById('list');
for (const k of Object.keys(D.kinds)) {
  const items = D.flagged.map((f, i) => [f, i]).filter(([f]) => f.k === k);
  const h = document.createElement('h2');
  h.innerHTML = '<span class="dot" style="background:' + KIND_COLOUR[k] + '"></span>' + esc(D.kinds[k]) + ' <span class="n">' + items.length + '</span>';
  list.append(h);
  for (const [f, i] of items) {
    const b = document.createElement('button');
    b.className = 'item';
    b.innerHTML = '<b>' + esc(f.n) + '</b><span>' + esc(f.d) + ' · ' + esc(f.t) + '</span>';
    b.onclick = () => { map.flyTo([f.lat, f.lng], 14, { duration: 0.6 }); setTimeout(() => markers[i].openPopup(), 650); };
    list.append(b);
  }
}
document.getElementById('legend').innerHTML = D.districts.map((d, i) =>
  '<div><span class="dot" style="background:' + D.colours[i] + '"></span>' + esc(d) + '</div>').join('');
if (D.points.length) map.fitBounds(L.latLngBounds(D.points.map((p) => [p[0], p[1]])), { padding: [20, 20] });
</script>
</body></html>`;
}

/* ------------------------------------------------------------------- CLI */

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { openDatabase } = await import('../db');
  const run = runCoordinateCheck(openDatabase());
  console.log(summarise(run));
  console.log(`  Issue list: ${run.csvPath}`);
}
