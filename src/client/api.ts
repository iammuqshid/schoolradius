/**
 * Data access for the app. There is no server: the whole school list is loaded once from
 * /data/schools.json and searched in the browser (src/shared/dataset.ts). Address search goes
 * straight to a Nominatim-compatible geocoder (see config.ts).
 */
import { SchoolIndex, type Dataset } from '../shared/dataset';
import { SRI_LANKA_BOUNDS as B } from '../shared/constants';
import type { CloserResponse, GeocodeResult, LatLng, MetaResponse, OverviewPoint, School, SearchFilters, SearchQuery, SearchResponse } from '../shared/types';
import { CONFIG } from './config';

export class ApiRequestError extends Error {
  constructor(
    message: string,
    public status: number,
    public details: string[] = [],
  ) {
    super(message);
  }
}

let indexPromise: Promise<SchoolIndex> | null = null;

/** Loads the school list once; a failed load is retried on the next call. */
export function loadIndex(): Promise<SchoolIndex> {
  indexPromise ??= (async () => {
    let res: Response;
    try {
      res = await fetch(CONFIG.dataUrl, { headers: { Accept: 'application/json' } });
    } catch {
      throw new ApiRequestError('Could not load the school list. Check your connection and try again.', 0);
    }
    if (!res.ok) {
      throw new ApiRequestError(
        res.status === 404
          ? 'The school list is missing. Run the import (npm run import:schools) and reload.'
          : `Could not load the school list (HTTP ${res.status}). Try again.`,
        res.status,
      );
    }
    return SchoolIndex.fromDataset((await res.json()) as Dataset);
  })().catch((e) => {
    indexPromise = null;
    throw e;
  });
  return indexPromise;
}

const checkAbort = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
};

export async function fetchMeta(signal?: AbortSignal): Promise<MetaResponse> {
  const idx = await loadIndex();
  checkAbort(signal);
  return idx.meta;
}

export async function searchSchools(q: SearchQuery, signal?: AbortSignal): Promise<SearchResponse> {
  const idx = await loadIndex();
  checkAbort(signal);
  return idx.search(q);
}

/** Schools closer to home than school `id`, with the same filters (no radius). */
export async function fetchCloser(id: number, location: LatLng, f: SearchFilters, signal?: AbortSignal): Promise<CloserResponse> {
  const idx = await loadIndex();
  checkAbort(signal);
  const school = idx.get(id);
  if (!school) throw new ApiRequestError('School not found.', 404);
  const out = idx.closer(id, location, f);
  if (!out) throw new ApiRequestError('This school has no map location yet.', 422);
  return out;
}

export async function fetchOverview(filters?: SearchFilters, signal?: AbortSignal): Promise<OverviewPoint[]> {
  const idx = await loadIndex();
  checkAbort(signal);
  return idx.overview(filters);
}

export async function fetchSchool(id: number, signal?: AbortSignal): Promise<School> {
  const idx = await loadIndex();
  checkAbort(signal);
  const s = idx.get(id);
  if (!s) throw new ApiRequestError('School not found.', 404);
  return s;
}

/* ----------------------------------------------------------- address search */

interface NominatimPlace {
  display_name: string;
  lat: string;
  lon: string;
}

const geocodeCache = new Map<string, GeocodeResult[]>();
let lastGeocode = 0;

/**
 * Address / place search, limited to Sri Lanka. Runs only when the user submits (never as they
 * type), at most once a second, with results cached: the public Nominatim usage policy forbids
 * autocomplete and heavy use. For a busy site set VITE_GEOCODER_URL / VITE_GEOCODER_KEY
 * (e.g. LocationIQ, which uses the same API).
 */
export async function geocode(q: string, signal?: AbortSignal): Promise<GeocodeResult[]> {
  const text = q.trim();
  if (text.length < 3) throw new ApiRequestError('Type at least 3 characters to search.', 400);
  if (text.length > 200) throw new ApiRequestError('Search text is too long.', 400);
  const key = text.toLowerCase();
  const hit = geocodeCache.get(key);
  if (hit) return hit;

  const wait = lastGeocode + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  checkAbort(signal);
  lastGeocode = Date.now();

  const url = new URL(CONFIG.geocoder.searchPath, CONFIG.geocoder.url);
  url.search = new URLSearchParams({
    q: text,
    format: 'json',
    countrycodes: 'lk',
    limit: '6',
    viewbox: `${B.minLng},${B.maxLat},${B.maxLng},${B.minLat}`,
    bounded: '0',
    'accept-language': 'en',
    ...(CONFIG.geocoder.key ? { key: CONFIG.geocoder.key } : {}),
  }).toString();

  let res: Response;
  try {
    res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiRequestError('Address search is unavailable right now. Tap the map to set your location instead.', 0);
  }
  if (res.status === 404) return []; // LocationIQ answers "no results" with 404
  if (!res.ok) throw new ApiRequestError('Address search is unavailable right now. Tap the map to set your location instead.', res.status);
  const places = (await res.json()) as NominatimPlace[];
  const results = places.map((p) => ({ label: p.display_name.replace(/, Sri Lanka$/, ''), lat: Number(p.lat), lng: Number(p.lon) }));
  if (geocodeCache.size > 200) geocodeCache.clear();
  geocodeCache.set(key, results);
  return results;
}

/* ------------------------------------------------- address suggestions while typing */

interface LocationIqSuggestion {
  display_place?: string;
  display_address?: string;
  display_name: string;
  lat: string;
  lon: string;
}

const suggestCache = new Map<string, GeocodeResult[]>();
let suggestTimes: number[] = [];

/**
 * Address suggestions as the user types (LocationIQ only; returns [] when not configured).
 * Callers debounce; this also keeps under the free plan's 2 requests/second and caches results.
 */
export async function suggestAddresses(q: string, signal?: AbortSignal): Promise<GeocodeResult[]> {
  const url = CONFIG.geocoder.autocompleteUrl;
  const text = q.trim();
  if (!url || text.length < 3) return [];
  const key = text.toLowerCase();
  const hit = suggestCache.get(key);
  if (hit) return hit;
  const now = Date.now();
  suggestTimes = suggestTimes.filter((t) => now - t < 1000);
  if (suggestTimes.length >= 2) return []; // over the per-second limit: skip this keystroke
  suggestTimes.push(now);
  const u = new URL(url);
  u.search = new URLSearchParams({ key: CONFIG.geocoder.key, q: text, countrycodes: 'lk', limit: '5', dedupe: '1', 'accept-language': 'en' }).toString();
  try {
    const res = await fetch(u, { signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    const rows = (await res.json()) as LocationIqSuggestion[];
    const out = rows.map((r) => ({
      label: [r.display_place, r.display_address].filter(Boolean).join(', ') || r.display_name.replace(/, Sri Lanka$/, ''),
      lat: Number(r.lat),
      lng: Number(r.lon),
    }));
    if (suggestCache.size > 300) suggestCache.clear();
    suggestCache.set(key, out);
    return out;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    return [];
  }
}
