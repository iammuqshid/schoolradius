/**
 * Match official school records (Ministry list) to a reference coordinates file,
 * e.g. a national schools dataset with name, district, latitude and longitude.
 *
 * Names in such files are usually the same official names, but written differently:
 * without the town prefix ("SUJATHA B.V." vs "Narahenpita Sujatha B.V."), with
 * different punctuation ("ST.MARY'S", "ALLSAINTS'") or spelling. Tiers, safest first:
 *
 *   census     same census number, used only when unique in the file AND the names agree
 *   name       same full name (abbreviations expanded, spelling folded)
 *   core-name  same distinctive words (generic words like "Maha Vidyalaya" ignored)
 *   no-place   same distinctive words once place names (towns, areas, roads from the
 *              Ministry addresses) are removed; girls'/junior schools must agree
 *   glued      the same, ignoring spaces ("ALLSAINTS" = "All Saints")
 *
 * A name tier only matches when exactly one school on each side of the district has
 * that key; repeated names are paired by the town in the address when a place index
 * is available. Everything else is reported, never guessed.
 */
import { haversineKm } from '../../shared/geo';
import { SRI_LANKA_DISTRICTS } from '../../shared/constants';
import { coreTokens, isGirls, isJunior, nameTokens, PlaceIndex, townCandidates, type OsmPlace } from './osmMatch';

export interface ReferenceSchool {
  ref: string;
  name: string;
  district: string;
  lat: number;
  lng: number;
  census: number | null;
}

export interface OfficialSchool {
  id: number;
  censusNo: string | null;
  name: string;
  district: string | null;
  city: string | null;
  address: string | null;
  /** Education zone, used to sanity-check matches from the looser steps. */
  zone?: string | null;
}

export type MatchTier = 'census' | 'name' | 'core-name' | 'no-place' | 'glued';

export interface ReferenceMatch {
  school: OfficialSchool;
  ref: ReferenceSchool | null;
  tier: MatchTier | null;
  /** True when the town in the address was used to pick between same-named schools. */
  byTown?: boolean;
  /** For unmatched schools: reference rows that share the name, if any. */
  sameName?: number;
  /** For unmatched schools: a looser match was found but its point was this far (km) from the school's zone. */
  farFromZoneKm?: number;
}

/** A match from the looser steps must land within this distance of a firmly matched school of the same zone. */
export const ZONE_CHECK_KM = 10;
const WEAK_TIERS = new Set<MatchTier>(['core-name', 'no-place', 'glued']);

const placeTokensOf = (texts: (string | null)[]) =>
  new Set(texts.flatMap((t) => (t ?? '').split(',').flatMap((part) => nameTokens(part))));

export function matchReference(
  officials: OfficialSchool[],
  refs: ReferenceSchool[],
  places: OsmPlace[] = [],
): ReferenceMatch[] {
  const placeIdx = new PlaceIndex(places);
  const out = new Map<number, ReferenceMatch>();
  const used = new Set<string>();
  const take = (s: OfficialSchool, r: ReferenceSchool, tier: MatchTier, byTown = false) => {
    out.set(s.id, { school: s, ref: r, tier, byTown });
    used.add(r.ref);
  };
  const sameDistrict = (s: OfficialSchool, r: ReferenceSchool) => (s.district ?? '').toLowerCase() === r.district.toLowerCase();

  // ---- census: only numbers that occur once in the file, and only if the names agree
  const censusCount = new Map<number, number>();
  for (const r of refs) if (r.census !== null) censusCount.set(r.census, (censusCount.get(r.census) ?? 0) + 1);
  const byCensus = new Map(refs.filter((r) => r.census !== null && censusCount.get(r.census) === 1).map((r) => [r.census!, r]));
  for (const s of officials) {
    const r = s.censusNo ? byCensus.get(Number(s.censusNo)) : undefined;
    if (!r || !sameDistrict(s, r)) continue;
    const a = coreTokens(s.name);
    if ([...coreTokens(r.name)].some((t) => a.has(t))) take(s, r, 'census');
  }

  // ---- place vocabulary per district: words from the Ministry addresses, district names, OSM places
  const vocab = new Map<string, Set<string>>();
  for (const s of officials) {
    const d = (s.district ?? '').toLowerCase();
    const v = vocab.get(d) ?? new Set<string>(nameTokens(SRI_LANKA_DISTRICTS.join(' ')));
    for (const t of placeTokensOf([s.address, s.city])) v.add(t);
    vocab.set(d, v);
  }
  for (const p of places) for (const v of vocab.values()) for (const t of nameTokens(p.name)) v.add(t);

  const kind = (n: string) => `${isGirls(n) ? 'G' : ''}${isJunior(n) ? 'J' : ''}`;
  // Once place names are dropped, "Tamil" or "Sinhala" alone doesn't identify a school:
  // "Ambewela Sinhala V." and "NORWOOD S.M.V." both reduce to "sinhala". Accept such a pair
  // only if the names don't point to different places.
  const LANGUAGE = new Set(nameTokens('tamil sinhala muslim hindu'));
  const DISTRICT_WORDS = new Set(nameTokens(SRI_LANKA_DISTRICTS.join(' ')));
  const placesAgree = (a: string, b: string, d: string) => {
    const v = vocab.get(d) ?? new Set<string>();
    const left = [...coreTokens(a)].filter((t) => !v.has(t));
    if (left.some((t) => !LANGUAGE.has(t))) return true; // something more specific than a language matched
    const placesOf = (n: string) => [...coreTokens(n)].filter((t) => v.has(t) && !DISTRICT_WORDS.has(t));
    const pa = placesOf(a), pb = new Set(placesOf(b));
    return !pa.length || !pb.size || pa.some((t) => pb.has(t));
  };
  const keys: [MatchTier, (n: string, d: string) => string][] = [
    ['name', (n) => nameTokens(n).join(' ')],
    ['core-name', (n) => [...coreTokens(n)].sort().join(' ')],
    ['no-place', (n, d) => {
      const v = vocab.get(d) ?? new Set();
      const k = [...coreTokens(n)].filter((t) => !v.has(t)).sort().join(' ');
      return k ? `${k}|${kind(n)}` : '';
    }],
    ['glued', (n, d) => {
      const v = vocab.get(d) ?? new Set();
      const core = coreTokens(n);
      const k = nameTokens(n).filter((t) => core.has(t) && !v.has(t)).join('');
      return k.length >= 5 ? `${k}|${kind(n)}` : '';
    }],
  ];

  for (const [tier, key] of keys) {
    const groupS = new Map<string, OfficialSchool[]>();
    const groupR = new Map<string, ReferenceSchool[]>();
    for (const s of officials) {
      if (out.has(s.id) || !s.district) continue;
      const d = s.district.toLowerCase();
      const k = key(s.name, d);
      if (k) groupS.set(`${d}|${k}`, [...(groupS.get(`${d}|${k}`) ?? []), s]);
    }
    for (const r of refs) {
      if (used.has(r.ref)) continue;
      const d = r.district.toLowerCase();
      const k = key(r.name, d);
      if (k) groupR.set(`${d}|${k}`, [...(groupR.get(`${d}|${k}`) ?? []), r]);
    }
    for (const [k, ss] of groupS) {
      const rs = groupR.get(k) ?? [];
      if (!rs.length) continue;
      if (ss.length === 1 && rs.length === 1) {
        if ((tier === 'no-place' || tier === 'glued') && !placesAgree(ss[0].name, rs[0].name, ss[0].district!.toLowerCase())) continue;
        take(ss[0], rs[0], tier);
        continue;
      }
      // Several schools share this name: pair each with the row nearest its town, if clear-cut.
      for (const s of ss) {
        const free = rs.filter((r) => !used.has(r.ref));
        const pts = townCandidates({ ...s, district: s.district }).flatMap((t) => placeIdx.find(t, s.district));
        if (!pts.length || !free.length) continue;
        const scored = free
          .map((r) => ({ r, d: Math.min(...pts.map((p) => haversineKm(p, r))) }))
          .sort((a, b) => a.d - b.d);
        if (scored[0].d <= 3 && (!scored[1] || scored[1].d - scored[0].d > 1)) take(s, scored[0].r, tier, true);
      }
    }
  }

  // ---- geographic sanity check for the looser steps: the point must be near other schools of the
  //      same education zone ("Sri Rahula V." in Eheliyagoda is not "RAHULA PRIMARY SCHOOL" near Balangoda).
  const firm = new Map<string, ReferenceSchool[]>();
  const zoneOf = (s: OfficialSchool) => (s.zone && s.district ? `${s.district}|${s.zone}`.toLowerCase() : null);
  for (const m of out.values()) {
    const z = zoneOf(m.school);
    if (z && m.ref && !WEAK_TIERS.has(m.tier!)) firm.set(z, [...(firm.get(z) ?? []), m.ref]);
  }
  const farFromZone = new Map<number, number>();
  for (const [id, m] of out) {
    const z = zoneOf(m.school);
    const pts = z ? firm.get(z) ?? [] : [];
    if (!m.ref || !WEAK_TIERS.has(m.tier!) || pts.length < 3) continue;
    const km = Math.min(...pts.map((p) => haversineKm(p, m.ref!)));
    if (km > ZONE_CHECK_KM) {
      out.delete(id);
      used.delete(m.ref.ref);
      farFromZone.set(id, km);
    }
  }

  // ---- report unmatched, noting same-name rows that could not be told apart
  const coreCount = new Map<string, number>();
  for (const r of refs) {
    if (used.has(r.ref)) continue;
    const k = `${r.district.toLowerCase()}|${[...coreTokens(r.name)].sort().join(' ')}`;
    coreCount.set(k, (coreCount.get(k) ?? 0) + 1);
  }
  return officials.map(
    (s) =>
      out.get(s.id) ?? {
        school: s,
        ref: null,
        tier: null,
        sameName: coreCount.get(`${(s.district ?? '').toLowerCase()}|${[...coreTokens(s.name)].sort().join(' ')}`) ?? 0,
        ...(farFromZone.has(s.id) ? { farFromZoneKm: farFromZone.get(s.id) } : {}),
      },
  );
}
