/**
 * npm run build: builds the whole static website into dist/, ready for any static host
 * (Cloudflare Pages, Netlify, GitHub Pages…). No server is needed.
 *
 *   0. imports the two Excel lists in data/sources/ if data/schools.db is missing or empty
 *      (so a fresh clone, or Cloudflare's build, works with just `npm run build`)
 *   1. writes public/data/schools.json from data/schools.db (the app searches it in the browser)
 *   2. builds the map app with Vite
 *   3. writes a page for every school and district, the about/privacy/contact/terms pages,
 *      sitemap.xml, robots.txt, ads.txt, third-party-licenses.txt and Cloudflare _headers
 *
 * Settings come from .env or the build machine's environment variables (see .env.example):
 * SITE_URL, CONTACT_EMAIL, VITE_ADSENSE_CLIENT, VITE_ADSENSE_SLOT_PAGE.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, loadEnv } from 'vite';
import { DEFAULT_DB_PATH, openDatabase } from '../src/tools/db';
import { exportDataset } from '../src/tools/exportData';
import { BRAND, adsenseClient } from '../src/shared/brand';
import { PROVINCE_DISTRICTS } from '../src/shared/constants';
import { SchoolIndex, districtPath, schoolPath, type Dataset } from '../src/shared/dataset';
import { formatDistance, gradeLabel, mediumLabel } from '../src/shared/format';
import type { School } from '../src/shared/types';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const env = loadEnv('production', root, '');
const SITE = (env.SITE_URL || 'https://schoolradius.lk').replace(/\/$/, '');
const CONTACT = env.CONTACT_EMAIL || BRAND.contact.email;
const AD_CLIENT = adsenseClient(env.VITE_ADSENSE_CLIENT);
const AD_SLOT_PAGE = env.VITE_ADSENSE_SLOT_PAGE || '';
const YEAR = new Date().getFullYear();
/** Date of the current privacy policy and terms; change it whenever their text changes. */
const POLICY_DATE = '28 December 2026';

/* ------------------------------------------------------------------ helpers */

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const num = (n: number) => n.toLocaleString('en-US');
const write = (path: string, html: string) => {
  const file = path.endsWith('/') ? join(dist, path, 'index.html') : join(dist, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
};
const typeWord = (s: School) => (s.schoolType ? s.schoolType : 'Government');
const area = (s: School) => s.city || s.address?.split(',').pop()?.trim() || s.district || '';
const genderWord = (s: School) =>
  s.gender === 'Boys' ? "boys' school" : s.gender === 'Girls' ? "girls' school" : s.gender === 'Mixed' ? 'mixed school' : null;

function adUnit() {
  if (!AD_CLIENT || !AD_SLOT_PAGE) return '';
  return `<aside class="ad" aria-label="Advertisement"><span class="ad__label">Advertisement</span>
<ins class="adsbygoogle" style="display:block" data-ad-client="${esc(AD_CLIENT)}" data-ad-slot="${esc(AD_SLOT_PAGE)}" data-ad-format="auto" data-full-width-responsive="true"></ins>
<script>(adsbygoogle = window.adsbygoogle || []).push({});</script></aside>`;
}

function page(opts: { path: string; title: string; description: string; body: string; jsonLd?: object[]; noindex?: boolean }) {
  const url = `${SITE}${opts.path}`;
  const ld = (opts.jsonLd ?? []).map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(opts.title)}</title>
<meta name="description" content="${esc(opts.description)}">
<meta name="author" content="${esc(BRAND.owner)}">
<link rel="canonical" href="${esc(url)}">
${opts.noindex ? '<meta name="robots" content="noindex">' : ''}
<meta name="theme-color" content="#ffffff">
<script>${THEME_HEAD}</script>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(BRAND.name)}">
<meta property="og:title" content="${esc(opts.title)}">
<meta property="og:description" content="${esc(opts.description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${SITE}/og-image.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/pages.css">
${AD_CLIENT ? `<meta name="google-adsense-account" content="${esc(AD_CLIENT)}">\n<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(AD_CLIENT)}" crossorigin="anonymous"></script>` : ''}
${ld}
</head>
<body>
<header class="top">
  <a class="brand" href="/"><img src="/favicon.svg" width="32" height="32" alt=""><span>${esc(BRAND.name)}</span></a>
  <span class="top__actions">
    <button type="button" class="theme-btn" id="theme-btn" aria-label="Switch to dark mode" title="Switch to dark mode"></button>
    <a class="cta" href="/">Open the map</a>
  </span>
</header>
<main class="wrap">
${opts.body}
</main>
<footer class="foot">
  <nav><a href="/districts/">All districts</a><a href="/about/">About</a><a href="/privacy/">Privacy</a><a href="/terms/">Terms</a><a href="/contact/">Contact</a><a href="${BRAND.repo}" rel="noopener">GitHub</a></nav>
  <p>School list: <a href="https://dmb.moe.gov.lk/">Ministry of Education, Sri Lanka</a> (2024 school census). School locations: <a href="https://giga.global/">Giga</a> (UNICEF &amp; ITU), via <a href="https://github.com/mmsalmanfaris/lanka-schools">lanka-schools</a>. ${esc(BRAND.name)} is an independent site, not affiliated with the Ministry of Education.</p>
  <p>© ${YEAR} ${esc(BRAND.owner)}. ${esc(BRAND.name)}™ is a trademark of ${esc(BRAND.owner)}. <a href="/about/#open-source">Code: MIT licence. School data: ODbL.</a></p>
</footer>
<script>${THEME_TOGGLE}</script>
</body>
</html>
`;
}

/** Same light/dark choice as the map app (localStorage "theme"), applied before the page draws. */
const THEME_HEAD = `(function(){var t=null;try{t=localStorage.getItem('theme')}catch(e){}if(t!=='light'&&t!=='dark')t=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t;if(t==='dark')document.querySelector('meta[name="theme-color"]').setAttribute('content','#16181d')})();`;
const SUN = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>';
const MOON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
const THEME_TOGGLE = `(function(){var b=document.getElementById('theme-btn'),r=document.documentElement;function draw(){var d=r.dataset.theme==='dark',n=d?'light':'dark';b.innerHTML=d?'${SUN}':'${MOON}';b.setAttribute('aria-label','Switch to '+n+' mode');b.title='Switch to '+n+' mode';document.querySelector('meta[name="theme-color"]').setAttribute('content',d?'#16181d':'#ffffff')}b.addEventListener('click',function(){var t=r.dataset.theme==='dark'?'light':'dark';r.dataset.theme=t;try{localStorage.setItem('theme',t)}catch(e){}draw()});draw()})();`;

const breadcrumb = (items: [string, string | null][]) =>
  `<nav class="crumbs" aria-label="Breadcrumb">${items.map(([label, href]) => (href ? `<a href="${href}">${esc(label)}</a>` : `<span aria-current="page">${esc(label)}</span>`)).join(' › ')}</nav>`;
const breadcrumbLd = (items: [string, string][]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE}${path}` })),
});

const mapLink = (s: School, r = 3) =>
  s.latitude === null ? '/' : `/?lat=${s.latitude}&lng=${s.longitude}&place=${encodeURIComponent(s.name)}&r=${r}`;

/* -------------------------------------------------------------------- pages */

/** GitHub issue form for this school, with its name, census number and district filled in. */
function correctionLink(s: School, located: boolean): string {
  const q = new URLSearchParams({
    template: located ? 'school-correction.yml' : 'missing-school.yml',
    title: `${located ? 'Correction' : 'Missing location'}: ${s.name}`,
    school: s.name,
    census: s.censusNo ?? '',
    district: s.district ?? '',
  });
  if (!located) q.set('situation', 'Listed, but not shown on the map');
  return `${BRAND.repo}/issues/new?${q}`;
}

function schoolPage(idx: SchoolIndex, s: School) {
  const district = s.district ?? 'Sri Lanka';
  const where = [area(s), s.district && `${s.district} district`].filter(Boolean).join(', ');
  const grades = gradeLabel(s.gradeFrom, s.gradeTo);
  const medium = s.mediums.length ? `${mediumLabel(s.mediums)} medium` : null;
  const facts: [string, string | null][] = [
    ['Type', s.schoolType ? `${s.schoolType} school` : null],
    ['Category', s.category],
    ['Language medium', s.mediums.length ? mediumLabel(s.mediums) : null],
    ['Students', s.gender ? (s.gender === 'Mixed' ? 'Mixed (boys and girls)' : s.gender) : null],
    ['Grades', grades ? `${grades}${s.gradeFrom !== null && s.gradeFrom !== 1 ? ' (no Grade 1 intake)' : ''}` : null],
    ['Education zone', s.educationZone],
    ['District', s.district],
    ['Address', s.address],
    ['Census number', s.censusNo],
  ];
  const located = s.latitude !== null && s.longitude !== null;
  const near = idx.nearest(s, 8);
  const summary = [medium, genderWord(s), grades && `grades ${grades.replace(/^Grades\s*/i, '')}`].filter(Boolean).join(', ');
  const title = `${s.name}, ${area(s) || district} – ${typeWord(s)} school | ${BRAND.name}`;
  const description = `${s.name} is a ${typeWord(s).toLowerCase()} government school in ${where}, Sri Lanka${summary ? ` (${summary})` : ''}. See it on the map and the schools near it.`;
  const body = `
${breadcrumb([['Home', '/'], [`${district} district`, s.district ? districtPath(s.district) : null], [s.name, null]])}
<h1>${esc(s.name)}</h1>
<p class="lead">${esc(s.schoolType ? `${s.schoolType} school` : 'Government school')} in ${esc(where)}${summary ? ` · ${esc(summary)}` : ''}</p>
<div class="actions">
  ${located ? `<a class="btn btn--primary" href="${esc(mapLink(s))}">See schools near here on the map</a>
  <a class="btn" href="https://www.google.com/maps/dir/?api=1&amp;destination=${s.latitude},${s.longitude}" rel="nofollow noopener" target="_blank">Directions</a>` : '<p class="note">This school is not on the map yet: its location has not been confirmed.</p>'}
</div>
<dl class="facts">${facts.filter(([, v]) => v).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
${adUnit()}
${near.length ? `<h2>Schools near ${esc(s.name)}</h2>
<ol class="list">${near.map(({ school: o, km }) => `<li><a href="${schoolPath(o)}">${esc(o.name)}</a><span>${esc(formatDistance(km))} · ${esc(o.schoolType ?? 'School')}${o.mediums.length ? ` · ${esc(mediumLabel(o.mediums))}` : ''}${o.gender ? ` · ${esc(o.gender)}` : ''}</span></li>`).join('')}</ol>
<p class="note">Straight-line distances.</p>` : ''}
<p class="note">Details from the Ministry of Education 2024 school census. For admissions, contact the school or the ${esc(s.educationZone ?? '')} zonal education office. ${esc(BRAND.name)} does not calculate Grade 1 admission marks.</p>
<p class="note">Something wrong or out of date? <a href="${esc(correctionLink(s, located))}" rel="noopener">Suggest a correction</a> (on GitHub) or <a href="/contact/">contact us</a>.</p>`;
  const ld: object[] = [
    {
      '@context': 'https://schema.org',
      '@type': 'School',
      name: s.name,
      url: `${SITE}${schoolPath(s)}`,
      ...(s.censusNo ? { identifier: s.censusNo } : {}),
      address: { '@type': 'PostalAddress', streetAddress: s.address ?? undefined, addressLocality: s.city ?? undefined, addressRegion: s.district ?? undefined, addressCountry: 'LK' },
      ...(located ? { geo: { '@type': 'GeoCoordinates', latitude: s.latitude, longitude: s.longitude } } : {}),
    },
    breadcrumbLd([['Home', '/'], ...(s.district ? ([[`${s.district} district`, districtPath(s.district)]] as [string, string][]) : []), [s.name, schoolPath(s)]]),
  ];
  write(schoolPath(s), page({ path: schoolPath(s), title, description, body, jsonLd: ld }));
}

function districtPage(district: string, schools: School[]) {
  const byZone = new Map<string, School[]>();
  for (const s of [...schools].sort((a, b) => a.name.localeCompare(b.name))) {
    const z = s.educationZone ?? 'Other';
    byZone.set(z, [...(byZone.get(z) ?? []), s]);
  }
  const national = schools.filter((s) => s.schoolType === 'National').length;
  const located = schools.filter((s) => s.latitude !== null).length;
  const path = districtPath(district);
  const title = `Government schools in ${district} district (${num(schools.length)}) | ${BRAND.name}`;
  const description = `All ${num(schools.length)} government schools in ${district} district, Sri Lanka: ${num(national)} National and ${num(schools.length - national)} Provincial, by education zone, with medium, gender and grades.`;
  const zones = [...byZone.keys()].sort();
  const row = (s: School) =>
    `<tr><td><a href="${schoolPath(s)}">${esc(s.name)}</a></td><td>${esc(s.schoolType ?? '')}</td><td>${esc(s.mediums.length ? mediumLabel(s.mediums) : '')}</td><td>${esc(s.gender ?? '')}</td><td>${esc((gradeLabel(s.gradeFrom, s.gradeTo) ?? '').replace(/^Grades\s*/i, ''))}</td></tr>`;
  const body = `
${breadcrumb([['Home', '/'], ['All districts', '/districts/'], [`${district} district`, null]])}
<h1>Government schools in ${esc(district)} district</h1>
<p class="lead">${num(schools.length)} schools: ${num(national)} National and ${num(schools.length - national)} Provincial, in ${zones.length} education ${zones.length === 1 ? 'zone' : 'zones'}. ${num(located)} are on the map.</p>
<div class="actions"><a class="btn btn--primary" href="/">Find the schools near your home</a></div>
<nav class="zones" aria-label="Education zones">${zones.map((z) => `<a href="#zone-${esc(z.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}">${esc(z)} (${byZone.get(z)!.length})</a>`).join('')}</nav>
${zones
  .map(
    (z, i) => `${i === 1 ? adUnit() : ''}<h2 id="zone-${esc(z.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}">${esc(z)} zone <span class="count">${byZone.get(z)!.length}</span></h2>
<div class="table"><table><thead><tr><th>School</th><th>Type</th><th>Medium</th><th>Students</th><th>Grades</th></tr></thead><tbody>${byZone.get(z)!.map(row).join('')}</tbody></table></div>`,
  )
  .join('\n')}`;
  write(path, page({ path, title, description, body, jsonLd: [breadcrumbLd([['Home', '/'], ['All districts', '/districts/'], [`${district} district`, path]])] }));
}

function districtsIndex(counts: Map<string, number>) {
  const body = `
${breadcrumb([['Home', '/'], ['All districts', null]])}
<h1>Government schools in Sri Lanka by district</h1>
<p class="lead">${num([...counts.values()].reduce((a, b) => a + b, 0))} National and Provincial schools in all 25 districts.</p>
${Object.entries(PROVINCE_DISTRICTS)
  .map(([prov, ds]) => `<h2>${esc(prov)} Province</h2><ul class="grid">${ds.filter((d) => counts.has(d)).map((d) => `<li><a href="${districtPath(d)}">${esc(d)}</a><span>${num(counts.get(d)!)} schools</span></li>`).join('')}</ul>`)
  .join('\n')}`;
  write('/districts/', page({ path: '/districts/', title: `Government schools in Sri Lanka by district | ${BRAND.name}`, description: `Browse all government schools in Sri Lanka by province and district, with a map to find the schools near your home.`, body }));
}

function infoPages(meta: SchoolIndex['meta']) {
  const WA = `${BRAND.contact.whatsappLink}?text=${encodeURIComponent(`Hi, about ${BRAND.name}: `)}`;
  const contactLine = `<a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a> or WhatsApp <a href="${esc(WA)}" rel="noopener">${esc(BRAND.contact.whatsapp)}</a> (messages only)`;
  const updated = meta.lastImport ? new Date(meta.lastImport.finishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const LICENCES = `${BRAND.repo}/blob/HEAD`; // HEAD = the default branch, whatever its name
  const geocoderName = env.VITE_GEOCODER_URL?.includes('locationiq') ? 'LocationIQ' : 'OpenStreetMap Nominatim';
  const geocoderPolicy = env.VITE_GEOCODER_URL?.includes('locationiq') ? 'https://locationiq.com/privacy' : 'https://osmfoundation.org/wiki/Privacy_Policy';
  write('/about/', page({
    path: '/about/',
    title: `About ${BRAND.name}`,
    description: `What ${BRAND.name} is, where its school data comes from, and what it does not do.`,
    body: `${breadcrumb([['Home', '/'], ['About', null]])}
<h1>About ${esc(BRAND.name)}</h1>
<p>${esc(BRAND.name)} helps parents in Sri Lanka find the government schools near their home. Set your home on the map, choose a distance, and see every National and Provincial school inside it, with its language medium, whether it is a boys', girls' or mixed school, and the grades it teaches. You can also see which schools are closer to your home than a school you have in mind.</p>
<h2>Where the information comes from</h2>
<ul>
  <li><strong>School list:</strong> the Ministry of Education's 2024 lists of National and Provincial schools (school census 2024, from <a href="https://dmb.moe.gov.lk/">dmb.moe.gov.lk</a>): ${num(meta.totals.schools)} schools.</li>
  <li><strong>Locations:</strong> ${num(meta.totals.searchable)} schools are on the map. Their locations come from the open school-location data of <a href="https://giga.global/">Giga</a> (a UNICEF and ITU initiative), as compiled in M.M. Salman Faris's <a href="https://github.com/mmsalmanfaris/lanka-schools">lanka-schools</a> project (MIT licence), plus a few locations added by hand. They were matched by name and district and checked automatically, and we changed and corrected some of them. Schools whose location could not be confirmed are listed but not shown on the map.</li>
  <li><strong>Map:</strong> <a href="https://openfreemap.org/">OpenFreeMap</a>, © <a href="https://openmaptiles.org/">OpenMapTiles</a>, data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.</li>
</ul>
${updated ? `<p>Last updated ${esc(updated)}.</p>` : ''}
<h2>What ${esc(BRAND.name)} does not do</h2>
<p>Distances are straight lines, not travel distances. ${esc(BRAND.name)} does not calculate Grade 1 admission marks or predict whether a child will be admitted. For admissions, follow the Ministry of Education circulars and contact the school or zonal education office.</p>
<p>${esc(BRAND.name)} is an independent website, created and run by ${esc(BRAND.owner)}. It is not affiliated with or endorsed by the Ministry of Education, Giga or any school. If you find a mistake, please <a href="/contact/">tell us</a>.</p>
<h2 id="open-source">Open source and open data</h2>
<p>${esc(BRAND.name)} is open source, on <a href="${BRAND.repo}">GitHub</a>:</p>
<ul>
  <li><strong>Code:</strong> <a href="${LICENCES}/LICENSE">MIT licence</a>.</li>
  <li><strong>School data</strong> (the school list with locations): <a href="${LICENCES}/data/LICENSE.md">Open Database Licence (ODbL) 1.0</a>, crediting the sources above.</li>
  <li><strong>Software we use:</strong> React, Leaflet, React Leaflet, MapLibre and others, under their own licences (<a href="/third-party-licenses.txt">full licence texts</a>).</li>
</ul>
<p>Anyone can <a href="${BRAND.repo}/issues/new/choose">report a missing school or a correction</a>; every school page has a <em>Suggest a correction</em> link that fills in the school's details.</p>
<p>${esc(BRAND.name)}™ and the ${esc(BRAND.name)} logo are trademarks of ${esc(BRAND.owner)}. The open-source licences do not cover the name or logo.</p>`,
  }));

  write('/contact/', page({
    path: '/contact/',
    title: `Contact ${BRAND.name}`,
    description: `How to contact ${BRAND.name}, report a wrong school location or ask a question.`,
    body: `${breadcrumb([['Home', '/'], ['Contact', null]])}
<h1>Contact</h1>
<p>${esc(BRAND.name)} is run by ${esc(BRAND.owner)}.</p>
<dl class="contact-list">
  <div><dt>Email</dt><dd><a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a></dd></div>
  <div><dt>WhatsApp (messages only, no calls)</dt><dd><a href="${esc(WA)}" rel="noopener">${esc(BRAND.contact.whatsapp)}</a></dd></div>
</dl>
<div class="actions"><a class="btn btn--primary" href="${esc(WA)}" rel="noopener">Message on WhatsApp</a><a class="btn" href="mailto:${esc(CONTACT)}">Send an email</a></div>
<p class="note">Please contact us by WhatsApp message or email only; calls to this number are not answered.</p>
<h2>Reporting a school</h2>
<p>Please include the school's name and census number (shown on its page) and what is wrong. For a location, the best is your phone's location while standing at the school gate, or the point from <a href="https://www.openstreetmap.org/">OpenStreetMap</a> (right-click the school's entrance and choose <em>Show address</em>; the coordinates appear on the left). Please don't copy locations from Google Maps: its terms don't allow reusing its content in other maps.</p>
<p>If you use GitHub, you can also <a href="${BRAND.repo}/issues/new/choose">report it there</a>; every school page has a <em>Suggest a correction</em> link.</p>
<p>We can't help with admissions to individual schools; please contact the school or the zonal education office.</p>`,
  }));

  write('/privacy/', page({
    path: '/privacy/',
    title: `Privacy policy | ${BRAND.name}`,
    description: `How ${BRAND.name} handles your information, cookies and advertising.`,
    body: `${breadcrumb([['Home', '/'], ['Privacy', null]])}
<h1>Privacy policy</h1>
<p>Last updated ${esc(POLICY_DATE)}.</p>
<p>${esc(BRAND.name)} is run by ${esc(BRAND.owner)} in Sri Lanka, who is responsible for this website and the information described here. You don't need an account to use it, and we don't ask for your name.</p>
<h2>Your home location and searches</h2>
<p>The location you set on the map stays in your browser. Searches run on your own device; we do not receive or store your location. The page address (URL) contains the location and filters so that you can bookmark or share a search; anyone you share that link with can see them.</p>
<p>If you search for an address, the text you type is sent to our address-search provider (${esc(geocoderName)}) to find it on the map. If you use "your location", your browser asks for permission first and the position is used only on your device.</p>
<h2>Information stored in your browser</h2>
<p>We remember your choice of light or dark mode in your browser's local storage. It is not sent to us.</p>
<h2>Cookies and advertising</h2>
<p>${esc(BRAND.name)} is free and paid for by advertising. We use Google AdSense to show ads. Third-party vendors, including Google, use cookies to serve ads based on your previous visits to this and other websites. Google's use of advertising cookies enables it and its partners to serve ads based on your visits to this and/or other sites on the internet. Google and its partners may place and read cookies in your browser, or use web beacons or your IP address, to collect information as a result of showing ads here.</p>
<p>You can opt out of personalised advertising in <a href="https://www.google.com/settings/ads">Google Ads Settings</a>, or opt out of some third-party vendors' use of cookies for personalised advertising at <a href="https://www.aboutads.info/choices/">www.aboutads.info</a>. Learn more about <a href="https://policies.google.com/technologies/partner-sites">how Google uses information from sites that use its services</a>.</p>
<p>Visitors in the European Economic Area, the UK and Switzerland are asked for consent before personalised ads are shown, through Google's consent message.</p>
<h2>Services that receive information when you visit</h2>
<p>Like any website, these services receive your IP address and basic browser details when your browser loads something from them:</p>
<ul>
  <li><strong>Hosting:</strong> Cloudflare, which keeps standard logs for security and performance (<a href="https://www.cloudflare.com/privacypolicy/">privacy policy</a>).</li>
  <li><strong>Map images:</strong> OpenFreeMap (<a href="https://openfreemap.org/privacy/">privacy policy</a>).</li>
  <li><strong>Address search</strong> (only when you search an address): ${esc(geocoderName)} (<a href="${esc(geocoderPolicy)}">privacy policy</a>).</li>
  <li><strong>Advertising:</strong> Google AdSense (<a href="https://policies.google.com/privacy">privacy policy</a>).</li>
</ul>
<h2>When you contact us</h2>
<p>If you email us or send a WhatsApp message, we receive your email address or phone number and what you write. We use it only to reply and to correct the school information, and delete it when it is no longer needed. Reports made on GitHub are public.</p>
<h2>Children</h2>
<p>${esc(BRAND.name)} is meant for parents and guardians. We don't knowingly collect information from children.</p>
<h2>Your choices and rights</h2>
<p>You can ask us what information you have sent us, and ask us to correct or delete it, under Sri Lanka's Personal Data Protection Act. You can also block or delete cookies in your browser settings.</p>
<h2>Changes</h2>
<p>If this policy changes, we will update it on this page and change the date at the top.</p>
<h2>Contact</h2>
<p>Questions about privacy: ${contactLine}</p>`,
  }));

  write('/terms/', page({
    path: '/terms/',
    title: `Terms of use | ${BRAND.name}`,
    description: `Terms of use, disclaimer and licences for ${BRAND.name}.`,
    body: `${breadcrumb([['Home', '/'], ['Terms', null]])}
<h1>Terms of use</h1>
<p>Last updated ${esc(POLICY_DATE)}. By using ${esc(BRAND.name)} you agree to these terms.</p>
<h2>The service</h2>
<p>${esc(BRAND.name)} is a free website, run by ${esc(BRAND.owner)}, that shows government schools in Sri Lanka on a map. It is provided for general information only.</p>
<h2>Accuracy, and no admissions advice</h2>
<ul>
  <li>School details come from the Ministry of Education's lists, and locations from open data (Giga, via lanka-schools) plus a few added by hand. We work to keep them accurate, but they may contain mistakes or be out of date. Please check important details with the school or the zonal education office.</li>
  <li>Distances are straight-line distances. They are not the official measurement used for school admissions.</li>
  <li>Nothing on this site is advice about, or a prediction of, school admissions. Follow the official Ministry of Education circulars.</li>
  <li>${esc(BRAND.name)} is independent: it is not affiliated with or endorsed by the Ministry of Education or any school.</li>
</ul>
<h2>Ads and links</h2>
<p>The site shows ads from Google and links to other websites. We don't control them or endorse what they offer.</p>
<h2>Using the site fairly</h2>
<p>Please don't try to disrupt the site or overload it with automated requests. The school data is published as an open file on <a href="${BRAND.repo}">GitHub</a>; use that instead of copying it from the site.</p>
<h2>Licences and trademark</h2>
<ul>
  <li>The website's code is open source under the <a href="${LICENCES}/LICENSE">MIT licence</a>.</li>
  <li>The school data is available under the <a href="${LICENCES}/data/LICENSE.md">Open Database Licence (ODbL) 1.0</a>. School list: Ministry of Education, Sri Lanka. Locations: Giga (UNICEF &amp; ITU), via lanka-schools © M.M. Salman Faris (MIT licence). Map: © OpenMapTiles, © OpenStreetMap contributors.</li>
  <li>Software from others is used under its own licences (<a href="/third-party-licenses.txt">licence texts</a>).</li>
  <li>${esc(BRAND.name)}™ and the ${esc(BRAND.name)} logo are trademarks of ${esc(BRAND.owner)}. These licences don't include the right to use them. If you publish your own version of the code, please use a different name and logo, and don't suggest that ${esc(BRAND.name)} endorses it.</li>
</ul>
<h2>Liability</h2>
<p>The site and its data are provided "as is", without warranties of any kind. As far as the law allows, ${esc(BRAND.owner)} is not liable for any loss or damage arising from using the site or relying on its information.</p>
<h2>Changes and governing law</h2>
<p>We may change these terms by updating this page. These terms are governed by the laws of Sri Lanka.</p>
<p>Contact: ${contactLine}</p>`,
  }));

  write('/404.html', page({
    path: '/404.html',
    title: `Page not found | ${BRAND.name}`,
    description: 'Page not found.',
    noindex: true,
    body: `<h1>Page not found</h1><p>That page doesn't exist. <a href="/">Open the map</a> or browse <a href="/districts/">schools by district</a>.</p>`,
  }));
}

const PAGES_CSS = `
.contact-list { margin: 20px 0; display: grid; gap: 12px; }
.contact-list div { padding: 14px 16px; border: 1px solid var(--line); border-radius: 12px; }
.contact-list dt { font-size: 13px; color: var(--text-2); }
.contact-list dd { margin: 4px 0 0; font-size: 18px; font-weight: 600; overflow-wrap: anywhere; }
:root{--ink:#16181d;--text-2:#5f6368;--line:#e3e5e8;--accent:#1a73e8;--chip:#f1f3f4;--bg:#fff;--top-bg:rgba(255,255,255,.96);--on-ink:#fff;--on-accent:#fff;--lead:#3c4043;color-scheme:light;--font:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans','Noto Sans Sinhala','Noto Sans Tamil',sans-serif}
*{box-sizing:border-box}body{margin:0;font:16px/1.6 var(--font);color:var(--ink);background:var(--bg)}
:root[data-theme=dark]{--ink:#e8eaed;--text-2:#a8adb3;--line:#3a3d42;--accent:#8ab4f8;--chip:#2b2e33;--bg:#16181d;--top-bg:rgba(22,24,29,.96);--on-ink:#16181d;--on-accent:#16181d;--lead:#c9ccd1;color-scheme:dark}
a{color:var(--accent)}a:focus-visible,.btn:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.top{position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 20px;background:var(--top-bg);border-bottom:1px solid var(--line)}
.top__actions{display:flex;align-items:center;gap:8px}.theme-btn{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border:1px solid var(--line);border-radius:50%;background:transparent;color:var(--ink);cursor:pointer}.theme-btn:hover{background:var(--chip)}.theme-btn:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.brand{display:flex;align-items:center;gap:10px;color:var(--ink);font-weight:700;font-size:18px;text-decoration:none}.brand img{border-radius:8px}
.cta{padding:8px 16px;border-radius:20px;background:var(--ink);color:var(--on-ink);text-decoration:none;font-weight:600;font-size:14px}
.wrap{max-width:880px;margin:0 auto;padding:20px 20px 48px}
.crumbs{font-size:14px;color:var(--text-2)}.crumbs a{color:var(--text-2)}
h1{font-size:clamp(26px,4vw,34px);line-height:1.2;margin:14px 0 8px;letter-spacing:-.01em}
h2{font-size:20px;margin:32px 0 10px}.count{color:var(--text-2);font-weight:400;font-size:16px}
.lead{font-size:18px;color:var(--lead);margin:0 0 16px}
.actions{display:flex;flex-wrap:wrap;gap:10px;margin:16px 0 22px}
.btn{display:inline-flex;align-items:center;min-height:42px;padding:0 18px;border-radius:21px;border:1px solid var(--line);color:var(--ink);text-decoration:none;font-weight:600}
.btn--primary{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:0;margin:0;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--bg)}
.facts div{background:var(--bg);padding:12px 16px;box-shadow:1px 0 0 var(--line),0 1px 0 var(--line)}.facts dt{font-size:13px;color:var(--text-2)}.facts dd{margin:2px 0 0;font-weight:600}
.list{padding-left:22px}.list li{margin:6px 0}.list span{display:block;font-size:14px;color:var(--text-2)}
.note{font-size:14px;color:var(--text-2)}
.zones{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 6px}.zones a{padding:4px 12px;border-radius:16px;background:var(--chip);color:var(--ink);text-decoration:none;font-size:14px}
.table{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:15px}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{font-size:13px;color:var(--text-2);font-weight:600}
.grid{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}.grid li{border:1px solid var(--line);border-radius:12px;padding:12px 14px}.grid a{font-weight:600;text-decoration:none}.grid span{display:block;font-size:14px;color:var(--text-2)}
.ad{margin:26px 0;padding:10px 12px 14px;background:var(--chip);border-radius:12px}.ad__label{display:block;font-size:11px;color:var(--text-2);margin-bottom:6px}
.foot{border-top:1px solid var(--line);padding:22px 20px 40px;font-size:13px;color:var(--text-2)}.foot nav{display:flex;flex-wrap:wrap;gap:16px;margin-bottom:10px}.foot nav a{color:var(--ink)}.foot p{max-width:880px;margin:6px 0}
@media (max-width:600px){.wrap{padding:14px 16px 40px}th:nth-child(4),td:nth-child(4){display:none}}`;

/* --------------------------------------------------------------------- main */

const SOURCES = ['data/sources/Tbl20240101.xlsx', 'data/sources/Tbl20240102.xlsx'];

/** The database isn't in git: on a fresh clone (or Cloudflare's build) import the Excel lists first. */
function schoolCount(): number {
  const path = process.env.DB_PATH ?? DEFAULT_DB_PATH;
  if (!existsSync(path)) return 0;
  const db = openDatabase(path);
  try {
    return (db.prepare('SELECT COUNT(*) AS n FROM schools').get() as { n: number }).n;
  } catch {
    return 0;
  } finally {
    db.close();
  }
}

function importIfEmpty() {
  if (schoolCount() > 0) return;
  console.log('No school database yet: importing data/sources/*.xlsx…');
  execFileSync(process.execPath, [join(root, 'node_modules/tsx/dist/cli.mjs'), 'src/tools/import/cli.ts', ...SOURCES], {
    cwd: root,
    stdio: 'inherit',
  });
  if (schoolCount() === 0) throw new Error('The import found no schools; the site would be empty. Check data/sources/.');
}

/** Libraries bundled into the website. Their licences ask that their notices travel with copies. */
const BUNDLED = ['react', 'react-dom', 'scheduler', 'leaflet', 'react-leaflet', '@react-leaflet/core', 'maplibre-gl', '@maplibre/maplibre-gl-leaflet'];

function writeThirdPartyLicences() {
  const parts = BUNDLED.map((name) => {
    const dir = join(root, 'node_modules', name);
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { version: string; license?: string; homepage?: string };
    const file = readdirSync(dir).find((f) => /^licen[cs]e(\.(md|txt))?$/i.test(f));
    if (!file) throw new Error(`No licence file found for ${name}`);
    const head = `${name} ${pkg.version} (${pkg.license ?? 'see below'})${pkg.homepage ? `\n${pkg.homepage}` : ''}`;
    return `${head}\n${'-'.repeat(72)}\n${readFileSync(join(dir, file), 'utf8').trim()}\n`;
  });
  writeFileSync(
    join(dist, 'third-party-licenses.txt'),
    `${BRAND.name} includes the following open-source software. Their licences and notices follow.\n` +
      `${BRAND.name}'s own code: MIT licence, ${BRAND.repo}/blob/HEAD/LICENSE\n\n${'='.repeat(72)}\n\n` +
      parts.join(`\n${'='.repeat(72)}\n\n`),
  );
}

async function main() {
  if (!env.SITE_URL) console.warn(`! SITE_URL is not set (.env or environment); using ${SITE} for canonical links and the sitemap.`);
  importIfEmpty();

  // 1. data
  const db = openDatabase();
  const out = exportDataset(db);
  db.close();
  console.log(`Data: ${out.schools} schools (${(out.bytes / 1024).toFixed(0)} KB)`);
  const idx = SchoolIndex.fromDataset(JSON.parse(readFileSync(out.path, 'utf8')) as Dataset);

  // 2. app
  await build({ configFile: join(root, 'vite.config.ts'), mode: 'production', logLevel: 'warn' });
  writeThirdPartyLicences();

  // 3. pages
  writeFileSync(join(dist, 'pages.css'), PAGES_CSS);
  const byDistrict = new Map<string, School[]>();
  for (const s of idx.schools) if (s.district) byDistrict.set(s.district, [...(byDistrict.get(s.district) ?? []), s]);

  for (const s of idx.schools) schoolPage(idx, s);
  for (const [d, ss] of byDistrict) districtPage(d, ss);
  districtsIndex(new Map([...byDistrict].map(([d, ss]) => [d, ss.length])));
  infoPages(idx.meta);

  // Home page: crawlable links to every district, replaced by the app once it loads.
  const homeFile = join(dist, 'index.html');
  const links = `<h2>Browse schools by district</h2><ul>${[...byDistrict.keys()].sort().map((d) => `<li><a href="${districtPath(d)}">${esc(d)} (${num(byDistrict.get(d)!.length)})</a></li>`).join('')}</ul><p><a href="/about/">About</a> · <a href="/privacy/">Privacy</a> · <a href="/terms/">Terms</a> · <a href="/contact/">Contact</a></p>`;
  writeFileSync(homeFile, readFileSync(homeFile, 'utf8').replace('<!--SEO_HOME_LINKS-->', links));

  // 4. sitemap, robots, ads.txt, headers
  const lastmod = (idx.meta.lastImport?.finishedAt ?? new Date().toISOString()).slice(0, 10);
  const urls = ['/', '/districts/', '/about/', '/contact/', '/privacy/', '/terms/', ...[...byDistrict.keys()].map(districtPath), ...idx.schools.map(schoolPath)];
  writeFileSync(
    join(dist, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${SITE}${u}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n')}\n</urlset>\n`,
  );
  writeFileSync(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
  if (AD_CLIENT) writeFileSync(join(dist, 'ads.txt'), `google.com, ${AD_CLIENT.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`);
  writeFileSync(
    join(dist, '_headers'),
    `/data/*\n  Cache-Control: public, max-age=0, must-revalidate\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n/icons/*\n  Cache-Control: public, max-age=604800\n/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n`,
  );

  const files = urls.length + 10;
  console.log(`Pages: ${idx.schools.length} schools, ${byDistrict.size} districts, plus about/privacy/terms/contact (${num(files)} files; Cloudflare Pages allows 20,000)`);
  console.log(`Sitemap: ${urls.length} URLs for ${SITE}${AD_CLIENT ? '\nads.txt written for ' + AD_CLIENT : '\nAdSense switched off (VITE_ADSENSE_CLIENT=off): no ad code included'}`);
  console.log(`\nDone. The website is in dist/. Preview it with: npm run preview`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
