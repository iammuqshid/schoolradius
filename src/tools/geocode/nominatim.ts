/**
 * Thin client for the OpenStreetMap Nominatim geocoder, limited to Sri Lanka and
 * across the whole island. Respects the public usage policy: identifying
 * User-Agent, ≤ 1 request per second, results cached in memory.
 * Set GEOCODER_URL to point at a self-hosted Nominatim for heavier use.
 */
import { SRI_LANKA_BOUNDS as B } from '../../shared/constants';

const BASE = process.env.GEOCODER_URL ?? 'https://nominatim.openstreetmap.org';
const USER_AGENT =
  process.env.GEOCODER_USER_AGENT ?? 'WP-School-Finder/1.0 (set GEOCODER_USER_AGENT to your contact email)';

export interface NominatimPlace {
  display_name: string;
  lat: string;
  lon: string;
  category?: string;
  class?: string;
  type?: string;
  name?: string;
}

let lastRequest = 0;
const cache = new Map<string, NominatimPlace[]>();

async function throttle() {
  const wait = lastRequest + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequest = Date.now();
}

export async function nominatimSearch(
  q: string,
  { bounded = false, limit = 5 }: { bounded?: boolean; limit?: number } = {},
): Promise<NominatimPlace[]> {
  const key = `${bounded}|${limit}|${q.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const url = new URL('/search', BASE);
  url.search = new URLSearchParams({
    q,
    format: 'jsonv2',
    countrycodes: 'lk',
    limit: String(limit),
    viewbox: `${B.minLng},${B.maxLat},${B.maxLng},${B.minLat}`,
    bounded: bounded ? '1' : '0',
    'accept-language': 'en',
  }).toString();

  await throttle();
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Geocoder responded with HTTP ${res.status}`);
  const data = (await res.json()) as NominatimPlace[];
  if (cache.size > 500) cache.clear();
  cache.set(key, data);
  return data;
}

export const isSchoolPlace = (p: NominatimPlace) =>
  (p.category ?? p.class) === 'amenity' && ['school', 'college'].includes(p.type ?? '');
