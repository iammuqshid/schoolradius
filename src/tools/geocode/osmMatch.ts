/**
 * Match official school records (Ministry of Education lists, no coordinates) to
 * schools mapped in OpenStreetMap, to obtain real coordinates.
 *
 * Strategy
 *  1. Normalise names: expand the Ministry's abbreviations (M.V. → Maha Vidyalaya,
 *     B.M.V. → Balika Maha Vidyalaya …), fold spelling variants (Watthala/Wattala,
 *     Vidyalayam/Vidyalaya) and drop generic words, leaving the distinctive "core"
 *     of the name ("Sri Rahula M.V." → {rahula}).
 *  2. Locate the school's town using OSM place names taken from its address
 *     ("…, MT. LAVINIA" → Mount Lavinia; "COLOMBO 03" → Kollupitiya).
 *  3. Score each OSM school: all distinctive words must be present; nearby to the
 *     town scores higher; far away, or outside the district, rules it out.
 *  4. Accept only confident, unambiguous matches, one OSM school per official school.
 *
 * Everything else is reported for manual review rather than guessed.
 */
import type { LatLng } from '../../shared/types';

export interface OfficialSchool {
  id: number;
  censusNo: string | null;
  name: string;
  district: string | null;
  city: string | null;
  address: string | null;
}

export interface OsmPlace {
  name: string;
  key: string;
  lat: number;
  lng: number;
  kind: string;
}

/* ------------------------------------------------------------------ parsing */

interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

function elementPoint(e: OverpassElement): LatLng | null {
  if (typeof e.lat === 'number' && typeof e.lon === 'number') return { lat: e.lat, lng: e.lon };
  if (e.center) return { lat: e.center.lat, lng: e.center.lon };
  return null;
}

export function parseOsmPlaces(json: { elements: OverpassElement[] }): OsmPlace[] {
  const out: OsmPlace[] = [];
  for (const e of json.elements ?? []) {
    const p = elementPoint(e);
    const tags = e.tags ?? {};
    if (!p) continue;
    const names = ['name:en', 'name', 'alt_name', 'old_name'].flatMap((t) => (tags[t] ? tags[t].split(';') : []));
    for (const n of names) {
      if (!/[a-z]/i.test(n)) continue;
      out.push({ name: n.trim(), key: placeKey(n), lat: p.lat, lng: p.lng, kind: tags.place ?? '' });
    }
  }
  return out;
}

/* ------------------------------------------------------ name normalisation */

const ABBREVIATIONS: [RegExp, string][] = [
  [/\bg\.?\s?m\.?\s?m\.?\s?s\b\.?/g, ' government muslim mixed school '],
  [/\bg\.?\s?t\.?\s?m\.?\s?s\b\.?/g, ' government tamil mixed school '],
  [/\bm\.?\s?m\.?\s?v\b\.?/g, ' madhya maha vidyalaya '],
  [/\bb\.?\s?m\.?\s?v\b\.?/g, ' balika maha vidyalaya '],
  [/\bt\.?\s?m\.?\s?v\b\.?/g, ' tamil maha vidyalaya '],
  [/\bm\.?\s?b\.?\s?v\b\.?/g, ' maha balika vidyalaya '],
  [/\bg\.?\s?t\.?\s?v\b\.?/g, ' government tamil vidyalaya '],
  [/\bs\.?\s?m\.?\s?v\b\.?/g, ' sinhala maha vidyalaya '],
  [/\bmus\b\.?/g, ' muslim '], // "HAMZA MUS.V.", "FATHIMA MUS.B.V."
  [/\bmix\b\.?/g, ' mixed '], // "ST.MARY'S SINHALA MIX.V."
  [/\bgovt?\b\.?/g, ' government '],
  [/\bt\.?\s?k\.?\s?v\b\.?/g, ' tamil kanishta vidyalaya '],
  [/\bmu\.?\s?k\.?\s?v\b\.?/g, ' muslim kanishta vidyalaya '],
  [/\bmu\.?\s?m\.?\s?v\b\.?/g, ' muslim maha vidyalaya '],
  [/\bmu\.?\s?v\b\.?/g, ' muslim vidyalaya '],
  // The reference file also writes these with a space and no dots ("T V", "S V", "M V").
  [/\bm(?:\.\s?|\s)v\b\.?|\bmv\b/g, ' maha vidyalaya '],
  [/\bb(?:\.\s?|\s)v\b\.?|\bbv\b/g, ' balika vidyalaya '],
  [/\bk(?:\.\s?|\s)v\b\.?|\bkv\b/g, ' kanishta vidyalaya '],
  [/\bp(?:\.\s?|\s)v\b\.?|\bpv\b/g, ' prathamika vidyalaya '],
  [/(?<!\b[a-z](?:\.\s?|\s))\bt(?:\.\s?|\s)v\b\.?|\btv\b/g, ' tamil vidyalaya '],
  [/(?<!\b[a-z](?:\.\s?|\s))\bs(?:\.\s?|\s)v\b\.?|\bsv\b/g, ' sinhala vidyalaya '],
  [/\bsinala\b/g, ' sinhala '], // typo in the Ministry list
  [/\bp\.\s?s\b\.?/g, ' primary school '],
  [/\bjr\b\.?/g, ' junior '],
  [/\bsch\b\.?/g, ' school '],
  [/\bcoll\b\.?/g, ' college '],
  [/\bv\.(?=\s|,|$)/g, ' vidyalaya '],
  [/\bst\b\.?\s*/g, ' saint '], // "St. Mary's", "ST.MARY'S", "St Mary's"
  [/\bmt\b\.?/g, ' mount '],
  [/\bmw\b\.?/g, ' mawatha '],
  [/\brd\b\.?/g, ' road '],
  [/&/g, ' and '],
  // English and Sinhala forms of the same school name.
  [/\bcentral college\b/g, ' madhya maha vidyalaya '],
  [/\bgirls?'? (high )?school\b/g, ' balika vidyalaya '],
];

/** Words that say what kind of school it is, not which one. */
const GENERIC = new Set(
  [
    'maha', 'madhya', 'vidyalaya', 'vidyalayam', 'vidiyalayam', 'vidyalayaya', 'balika', 'kanishta', 'kanishtha',
    'prathamika', 'college', 'school', 'national', 'primary', 'junior', 'secondary', 'senior', 'model', 'navodya',
    'navodaya', 'central', 'the', 'of', 'and', 'sri', 'shri', 'mixed', 'government', 'boys', 'girls', 'mahavidyalaya',
    'vidyalayam', 'vid', 'vidyala', 'pirivena', 'english', 'medium', 'ns', 'nps', 'ladies', 'boy', 'girl',
  ].map(phonetic),
);

/** Fold common transliteration variants so "Watthala" ≈ "Wattala", "Vidyalayam" ≈ "Vidyalaya". */
export function phonetic(token: string): string {
  return token
    .toLowerCase()
    .replace(/(?<=[bcdgkpt])h/g, '')
    .replace(/w/g, 'v')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/y(?=a)/g, '')
    .replace(/(.)\1+/g, '$1')
    .replace(/m$/, '')
    .replace(/a$/, '')
    .replace(/(?<=\w{4})s$/, ''); // plural / possessive: "Presidents" ≈ "President"
}

export function nameTokens(name: string): string[] {
  let s = ` ${name.toLowerCase()} `.replace(/[’`]/g, "'").replace(/'s\b/g, 's').replace(/'/g, '');
  for (const [re, rep] of ABBREVIATIONS) s = s.replace(re, rep);
  return s
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 1)
    .map(phonetic);
}

/** True for girls' schools: Balika, Girls', Ladies', Convent, Kumari. */
export function isGirls(name: string): boolean {
  return /\b(balika|girls?|ladies|convent|kumari|b\.\s?m\.?\s?v|b\.\s?v)\b/i.test(name);
}

const tokensOf = (name: string) => new Set(nameTokens(name));
const JUNIOR = ['kanishta', 'kanista', 'prathamika', 'primary', 'junior'].map(phonetic);
/** Junior / primary schools (K.V., P.V., Primary, Junior). */
export const isJunior = (name: string) => JUNIOR.some((t) => tokensOf(name).has(t));

export function coreTokens(name: string): Set<string> {
  return new Set(nameTokens(name).filter((t) => !GENERIC.has(t) && !/^\d+$/.test(t)));
}

/** Key for a place name: "Mt. Lavinia" and "Mount Lavinia" → same key. */
export function placeKey(s: string): string {
  return nameTokens(s).join(' ');
}

/* ----------------------------------------------------------- town location */

/** Colombo city postal areas, mapped to their best-known suburb names in OSM. */
const COLOMBO_POSTAL: Record<string, string[]> = {
  '1': ['Fort', 'Colombo Fort'],
  '2': ['Slave Island', 'Kompannavidiya', 'Union Place'],
  '3': ['Kollupitiya', 'Kollupitiya'],
  '4': ['Bambalapitiya'],
  '5': ['Havelock Town', 'Kirulapone', 'Narahenpita', 'Thimbirigasyaya'],
  '6': ['Wellawatte', 'Wellawatta', 'Pamankada'],
  '7': ['Cinnamon Gardens', 'Kurunduwatta'],
  '8': ['Borella'],
  '9': ['Dematagoda'],
  '10': ['Maradana', 'Panchikawatte'],
  '11': ['Pettah'],
  '12': ['Hulftsdorp', 'Aluthkade'],
  '13': ['Kotahena', 'Kochchikade'],
  '14': ['Grandpass'],
  '15': ['Mattakkuliya', 'Modara', 'Mutwal', 'Mattakkuliya'],
};

/** Rough district extents (generous), used to rule out matches in the wrong district. */
export const DISTRICT_BOUNDS: Record<string, { minLat: number; maxLat: number; minLng: number; maxLng: number }> = {
  Colombo: { minLat: 6.68, maxLat: 7.02, minLng: 79.80, maxLng: 80.26 },
  Gampaha: { minLat: 6.93, maxLat: 7.36, minLng: 79.78, maxLng: 80.24 },
  Kalutara: { minLat: 6.22, maxLat: 6.82, minLng: 79.86, maxLng: 80.36 },
};

const inDistrict = (p: LatLng, d: string | null) => {
  const b = d ? DISTRICT_BOUNDS[d] : undefined;
  return !b || (p.lat >= b.minLat && p.lat <= b.maxLat && p.lng >= b.minLng && p.lng <= b.maxLng);
};

/** Candidate town names for a school, most specific first. */
export function townCandidates(s: OfficialSchool): string[] {
  const parts = (s.address ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  const out: string[] = [];
  for (const raw of [...parts].reverse()) {
    const m = raw.match(/^colombo[\s-]*0?(\d{1,2})$/i);
    if (m) out.push(...(COLOMBO_POSTAL[String(Number(m[1]))] ?? []));
    else if (!/\d/.test(raw) && !/\b(mw|mawatha|road|rd|street|lane|place|avenue)\b\.?/i.test(raw)) out.push(raw);
  }
  if (s.city) out.push(s.city);
  return [...new Set(out)];
}

export class PlaceIndex {
  private byKey = new Map<string, OsmPlace[]>();
  constructor(places: OsmPlace[]) {
    for (const p of places) {
      if (!p.key) continue;
      const list = this.byKey.get(p.key) ?? [];
      list.push(p);
      this.byKey.set(p.key, list);
    }
  }
  /** Places matching a town name, restricted to the school's district when possible. */
  find(town: string, district: string | null): OsmPlace[] {
    const key = placeKey(town);
    let hits = this.byKey.get(key) ?? [];
    if (hits.length === 0) {
      // "Malapalla Pannipitiya" → try each word-run, longest first.
      const words = key.split(' ');
      for (let len = words.length - 1; len >= 1 && hits.length === 0; len--) {
        for (let i = 0; i + len <= words.length && hits.length === 0; i++) {
          const k = words.slice(i, i + len).join(' ');
          if (k.length >= 4) hits = this.byKey.get(k) ?? [];
        }
      }
    }
    const local = hits.filter((h) => inDistrict(h, district));
    return local.length ? local : [];
  }
}
