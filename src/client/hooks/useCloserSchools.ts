import { useEffect, useState } from 'react';
import type { CloserResponse, LatLng } from '../../shared/types';
import { ApiRequestError, fetchCloser } from '../api';
import type { Filters } from './useSchoolSearch';

export type CloserStatus = 'idle' | 'loading' | 'success' | 'error';

/**
 * "Schools closer to home than the chosen school". Re-runs whenever the chosen
 * school, the home location or a filter changes (the search radius is ignored).
 */
export function useCloserSchools(targetId: number | null, location: LatLng | null, filters: Filters) {
  const [data, setData] = useState<CloserResponse | null>(null);
  const [status, setStatus] = useState<CloserStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const { medium, gender, schoolType, district, grade1, yearSpan } = filters;

  useEffect(() => {
    if (targetId === null || !location) {
      setData(null);
      setStatus('idle');
      setError(null);
      return;
    }
    const ctrl = new AbortController();
    setStatus('loading');
    setError(null);
    const t = setTimeout(() => {
      fetchCloser(
        targetId,
        location,
        { medium: medium || undefined, gender: gender || undefined, schoolType, district: district || undefined, grade1: grade1 || undefined, yearSpan: yearSpan || undefined },
        ctrl.signal,
      )
        .then((res) => {
          setData(res);
          setStatus('success');
        })
        .catch((e) => {
          if ((e as Error).name === 'AbortError') return;
          setError(e instanceof ApiRequestError ? e.message : 'Could not load the schools closer to home. Try again.');
          setStatus('error');
        });
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [targetId, location, medium, gender, schoolType, district, grade1, yearSpan]);

  return { data, status, error };
}
