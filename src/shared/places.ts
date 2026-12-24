/**
 * Instant search suggestions from the app's own data, no network needed:
 *  - places: every village/town/suburb named in a school address (placed at the middle of its
 *    schools), plus districts
 *  - schools: by name
 * Matching tolerates the common spelling variants of Sri Lankan place names
 * (Rathnapura/Ratnapura, Thissamaharama/Tissamaharama, Wellawatta/Wellawatte …).
 */
import type { School } from './types';

export interface Suggestion {
  kind: 'place' | 'district' | 'school';
  /** Display name, e.g. "Nugegoda" or "Royal College". */
  name: string;
  /** Second line, e.g. "Colombo district · 12 schools". */
  detail: string;
  lat: number;
  lng: number;
  /** Schools at this place (1 for a school). */
  count: number;
  /** Set for schools. */
  schoolId?: number;
}

interface Entry extends Suggestion {
  /** Folded tokens of the name, for prefix matching. */
  tokens: string[];
  /** Folded full name, for "starts with" ranking. */
  full: string;
}

export interface PlaceIndex {
  entries: Entry[];
}

/** Lower-case, accents and punctuation removed, Sinhala/Tamil transliteration variants folded. */
export function fold(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/w/g, 'v')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/([bcdfgklmnprstvyz])\1/g, '$1')
    .replace(/(?<=[a-z]{5})[ae](?=\s|$)/g, '') // Wellawatta/Wellawatte (long words only: not Galle → Gal)
    .replace(/\b0+(\d)/g, '$1') // Colombo 07 = Colombo 7
    .replace(/\s+/g, ' ')
    .trim();
}

const STREET = /\b(road|rd|street|st|mawatha|mw|lane|avenue|ave|place|junction|jn|ward|po|p o|post|no|division|colony|estate road)\b/i;
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
const plural = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'school' : 'schools'}`;

/** Place names from a school's address and town, cleaned. */
function placeNames(s: School): string[] {
  const out = new Set<string>();
  const add = (raw: string | null | undefined) => {
    const p = (raw ?? '').replace(/\s+/g, ' ').replace(/[.]+$/, '').trim();
    if (p.length < 3 || /^\d+$/.test(p) || STREET.test(p)) return;
    if (!/[a-z]{3}/i.test(p)) return;
    out.add(titleCase(p));
  };
  for (const part of (s.address ?? '').split(',')) add(part);
  add(s.city);
  return [...out];
}

export function buildPlaceIndex(schools: School[]): PlaceIndex {
  const located = schools.filter((s) => s.latitude !== null && s.longitude !== null);
  const entries: Entry[] = [];
  const make = (e: Suggestion): Entry => ({ ...e, tokens: fold(e.name).split(' ').filter(Boolean), full: fold(e.name) });

  // Places: group schools by (place name, district); place them at the median of their schools.
  const groups = new Map<string, { name: string; district: string | null; pts: School[] }>();
  for (const s of located) {
    for (const name of placeNames(s)) {
      const key = `${fold(name)}|${s.district ?? ''}`;
      const g = groups.get(key) ?? { name, district: s.district, pts: [] };
      g.pts.push(s);
      groups.set(key, g);
    }
  }
  for (const g of groups.values()) {
    entries.push(
      make({
        kind: 'place',
        name: g.name,
        detail: `${g.district ? `${g.district} district · ` : ''}${plural(g.pts.length)}`,
        lat: median(g.pts.map((s) => s.latitude!)),
        lng: median(g.pts.map((s) => s.longitude!)),
        count: g.pts.length,
      }),
    );
  }

  // Districts
  const byDistrict = new Map<string, School[]>();
  for (const s of located) if (s.district) byDistrict.set(s.district, [...(byDistrict.get(s.district) ?? []), s]);
  for (const [d, ss] of byDistrict) {
    entries.push(
      make({
        kind: 'district',
        name: `${d} district`,
        detail: plural(ss.length),
        lat: median(ss.map((s) => s.latitude!)),
        lng: median(ss.map((s) => s.longitude!)),
        count: ss.length,
      }),
    );
  }

  // Schools
  for (const s of located) {
    entries.push(
      make({
        kind: 'school',
        name: s.name,
        detail: [s.schoolType ? `${s.schoolType} school` : 'School', s.city, s.district].filter(Boolean).join(' · '),
        lat: s.latitude!,
        lng: s.longitude!,
        count: 1,
        schoolId: s.id,
      }),
    );
  }
  return { entries };
}

/**
 * Best matches for what the user has typed so far. Every typed word must start a word of the
 * name. Places rank above schools; bigger places and names that start with the query rank higher.
 */
export function suggest(index: PlaceIndex, query: string, limit = 8): Suggestion[] {
  const q = fold(query);
  if (q.length < 2) return [];
  const qt = q.split(' ');
  const scored: { e: Entry; score: number }[] = [];
  for (const e of index.entries) {
    if (!qt.every((t) => e.tokens.some((w) => w.startsWith(t)))) continue;
    let score = e.kind === 'place' ? 30 : e.kind === 'district' ? 26 : 10;
    if (e.full === q) score += 40;
    else if (e.full.startsWith(q)) score += 20;
    else if (e.tokens[0].startsWith(qt[0])) score += 8;
    score += Math.min(12, Math.log2(e.count + 1) * 2.5);
    score -= e.tokens.length * 0.5; // prefer shorter names
    scored.push({ e, score });
  }
  scored.sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name));
  // A mix: up to 5 places/districts, then schools to fill.
  const places = scored.filter((x) => x.e.kind !== 'school').slice(0, 5);
  const schools = scored.filter((x) => x.e.kind === 'school').slice(0, limit - places.length);
  return [...places, ...schools].map(({ e }) => {
    const { tokens: _t, full: _f, ...s } = e;
    return s;
  });
}
