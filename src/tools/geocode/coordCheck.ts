/**
 * Automatic checks on school coordinates.
 *
 *   sea       the point is off the coast of Sri Lanka (GSHHG full-resolution shoreline; lakes and lagoons count as land)
 *   district  the point is far away from every other school of its district, among another district's schools
 *   zone      the point is far from the rest of its education zone
 *   shared    schools from different places have exactly the same point (a placeholder in the source)
 *
 * None of these prove a point is right; they find the ones that are very likely wrong.
 */
import land from './sri-lanka-land.json';
import { haversineKm } from '../../shared/geo';
import { coreTokens, phonetic } from './osmMatch';

export interface CheckSchool {
  id: number;
  censusNo: string | null;
  name: string;
  district: string | null;
  zone: string | null;
  lat: number;
  lng: number;
}

export type CheckKind = 'sea' | 'district' | 'zone' | 'shared';

export interface CheckIssue {
  school: CheckSchool;
  kind: CheckKind;
  /** Plain-language explanation for the report. */
  detail: string;
  /** Distance that triggered the issue, in km (sea: distance from the coast). */
  km: number;
}

type Ring = [number, number][];
const POLYGONS = (land as unknown as { geometry: { coordinates: Ring[][] } }).geometry.coordinates;

/* -------------------------------------------------------------- land / sea */

function inRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** True if the point is on land (inside an outer ring and not in a hole). */
export function isOnLand(lat: number, lng: number): boolean {
  return POLYGONS.some(([outer, ...holes]) => inRing(lng, lat, outer) && !holes.some((h) => inRing(lng, lat, h)));
}

/** Distance in km from the point to the nearest coastline (equirectangular, fine at this scale). */
export function kmToCoast(lat: number, lng: number): number {
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180);
  const ky = 110.57;
  let best = Infinity;
  for (const poly of POLYGONS)
    for (const ring of poly)
      for (let i = 1; i < ring.length; i++) {
        const ax = (ring[i - 1][0] - lng) * kx, ay = (ring[i - 1][1] - lat) * ky;
        const bx = (ring[i][0] - lng) * kx, by = (ring[i][1] - lat) * ky;
        const dx = bx - ax, dy = by - ay;
        const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
        best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
      }
  return best;
}

/* ------------------------------------------------------------------ checks */

/** Points less than this far outside the shoreline are on the beach or a lagoon shore (the shoreline data
 *  treats open lagoons as sea and is accurate to a couple of hundred metres). */
export const SHORE_KM = 0.3;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

/** Neighbours within ~25 km, nearest first, using a 0.25° grid. */
function neighbourFinder(schools: CheckSchool[]) {
  const cell = (v: number) => Math.floor(v / 0.25);
  const grid = new Map<string, CheckSchool[]>();
  for (const s of schools) {
    const k = `${cell(s.lat)},${cell(s.lng)}`;
    grid.set(k, [...(grid.get(k) ?? []), s]);
  }
  return (s: CheckSchool) => {
    const out: { o: CheckSchool; km: number }[] = [];
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const o of grid.get(`${cell(s.lat) + i},${cell(s.lng) + j}`) ?? [])
          if (o !== s) out.push({ o, km: haversineKm(s, o) });
    return out.sort((a, b) => a.km - b.km);
  };
}

/** Words for a school's language or community ("G.T.M.S." expands to "tamil"): not a sign of one campus. */
const COMMUNITY_WORDS = new Set(['tamil', 'sinhala', 'muslim'].map(phonetic));

export function checkCoordinates(schools: CheckSchool[]): CheckIssue[] {
  const issues: CheckIssue[] = [];
  const near = neighbourFinder(schools);
  const neighbours = new Map(schools.map((s) => [s, near(s)]));

  // 1. In the sea
  for (const s of schools) {
    if (isOnLand(s.lat, s.lng)) continue;
    const km = kmToCoast(s.lat, s.lng);
    if (km > SHORE_KM) issues.push({ school: s, kind: 'sea', km, detail: `${km.toFixed(1)} km off the coast` });
  }

  // 2. Among another district's schools: none of its 6 nearest schools are in its district,
  //    and the nearest school of its own district is more than 5 km away.
  for (const s of schools) {
    if (!s.district) continue;
    const ns = neighbours.get(s)!;
    const top = ns.slice(0, 6);
    if (!top.length || top.some((n) => n.o.district === s.district)) continue;
    const same = ns.find((n) => n.o.district === s.district);
    if (same && same.km <= 5) continue;
    const others = [...new Set(top.map((n) => n.o.district))].join(', ');
    issues.push({
      school: s,
      kind: 'district',
      km: same?.km ?? 25,
      detail: `among ${others} schools; nearest ${s.district} school is ${same ? `${same.km.toFixed(1)} km` : 'over 25 km'} away`,
    });
  }

  // 3. Isolated from its education zone: its nearest school of the same zone is over 10 km away
  //    and over 5× the zone's usual spacing. (Zones aren't compact, so distance from the zone's
  //    centre isn't used: Akkaraipattu zone, for example, includes Pottuvil 40 km away.)
  const zoneKey = (s: CheckSchool) => (s.zone && s.district ? `${s.district}|${s.zone}` : null);
  const nnSameZone = new Map<CheckSchool, number>();
  for (const s of schools) {
    const z = zoneKey(s);
    if (!z) continue;
    const n = neighbours.get(s)!.find((x) => zoneKey(x.o) === z);
    nnSameZone.set(s, n ? n.km : Infinity);
  }
  const spacing = new Map<string, number>();
  for (const z of new Set([...nnSameZone.keys()].map(zoneKey)))
    spacing.set(z!, median([...nnSameZone].filter(([s, d]) => zoneKey(s) === z && d < Infinity).map(([, d]) => d)));
  const zoneSize = new Map<string, number>();
  for (const s of nnSameZone.keys()) zoneSize.set(zoneKey(s)!, (zoneSize.get(zoneKey(s)!) ?? 0) + 1);
  for (const [s, d] of nnSameZone) {
    if ((zoneSize.get(zoneKey(s)!) ?? 0) < 3) continue; // too few located schools to judge
    const usual = spacing.get(zoneKey(s)!) ?? 0;
    if (d > 10 && d > 5 * usual && !issues.some((i) => i.school === s && i.kind === 'district')) {
      issues.push({
        school: s,
        kind: 'zone',
        km: d,
        detail: `nearest other ${s.zone} zone school is ${d === Infinity ? 'over 25 km' : `${d.toFixed(1)} km`} away (usually ${usual.toFixed(1)} km)`,
      });
    }
  }

  // 4. Same exact point as another school
  const byPoint = new Map<string, CheckSchool[]>();
  for (const s of schools) {
    const k = `${s.lat.toFixed(5)},${s.lng.toFixed(5)}`;
    byPoint.set(k, [...(byPoint.get(k) ?? []), s]);
  }
  for (const [, ss] of byPoint) {
    if (ss.length < 2) continue;
    // Schools on one campus share a name ("Rambuka M.V." and "Rambuka Primary School"): fine.
    // Schools from different places at one exact point mean the source used a placeholder.
    const words = ss.map((s) => new Set([...coreTokens(s.name)].filter((t) => !COMMUNITY_WORDS.has(t))));
    const common = [...words[0]].some((w) => words.every((ws) => ws.has(w)));
    if (common) continue;
    for (const s of ss) {
      const others = ss.filter((o) => o !== s).map((o) => o.name);
      issues.push({ school: s, kind: 'shared', km: 0, detail: `same exact point as ${others.join(', ')}` });
    }
  }

  return issues;
}
