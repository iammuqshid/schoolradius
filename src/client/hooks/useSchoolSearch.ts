import { useCallback, useEffect, useRef, useState } from 'react';
import type { Gender, LatLng, MediumFilter, SchoolTypeFilter, SearchResponse } from '../../shared/types';
import { MAX_RADIUS_KM, MIN_RADIUS_KM } from '../../shared/constants';
import { ApiRequestError, searchSchools } from '../api';

export interface Filters {
  medium: MediumFilter | '';
  gender: Gender | '';
  schoolType: SchoolTypeFilter;
  district: string;
  /** Search distance in km; null = any distance (the whole island, nearest first). */
  radiusKm: number | null;
  /** Only schools that teach Grade 1. */
  grade1: boolean;
  /** Exact year span ("1-13"), or '' for any. */
  yearSpan: string;
}

export const DEFAULT_FILTERS: Filters = {
  medium: '',
  gender: '',
  schoolType: 'Both',
  district: '',
  radiusKm: null, // any distance until the user picks one
  grade1: false,
  yearSpan: '',
};

export type SearchStatus = 'idle' | 'loading' | 'success' | 'error';

export const isValidRadius = (km: number | null) => km === null || (Number.isFinite(km) && km >= MIN_RADIUS_KM && km <= MAX_RADIUS_KM);

/** Minimum time between requests while something changes continuously (e.g. dragging the radius). */
const THROTTLE_MS = 150;

/**
 * Real-time search: runs whenever there is a home location and a valid radius,
 * and again on every change to the location or filters. Continuous changes are
 * throttled (at most one request per 150 ms, always including the latest values)
 * and older requests are cancelled, so the newest answer always wins.
 * Markers, list and counts are all drawn from `data`, the latest response.
 */
export function useSchoolSearch(location: LatLng | null, filters: Filters) {
  const [data, setData] = useState<SearchResponse | null>(null);
  const [status, setStatus] = useState<SearchStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastRunRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ location, filters });
  latest.current = { location, filters };

  const run = useCallback(async () => {
    const { location: loc, filters: f } = latest.current;
    if (!loc || !isValidRadius(f.radiusKm)) return;
    lastRunRef.current = Date.now();
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStatus('loading');
    setError(null);
    try {
      const res = await searchSchools(
        {
          location: loc,
          radiusKm: f.radiusKm ?? Infinity,
          medium: f.medium || undefined,
          gender: f.gender || undefined,
          schoolType: f.schoolType,
          district: f.district || undefined,
          grade1: f.grade1 || undefined,
          yearSpan: f.yearSpan || undefined,
        },
        ctrl.signal,
      );
      if (ctrl.signal.aborted) return;
      setData(res);
      setStatus('success');
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      setError(
        e instanceof ApiRequestError ? [e.message, ...e.details].join(' ') : 'The search failed unexpectedly. Try again.',
      );
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    if (!location || !isValidRadius(filters.radiusKm)) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    const wait = Math.max(0, lastRunRef.current + THROTTLE_MS - Date.now());
    timerRef.current = setTimeout(run, wait);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [location, filters, run]);

  useEffect(() => () => abortRef.current?.abort(), []);

  return { data, status, error, retry: run };
}
