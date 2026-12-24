import { useEffect, useState } from 'react';
import type { OverviewPoint } from '../../shared/types';
import type { Filters } from './useSchoolSearch';
import { fetchOverview } from '../api';

/**
 * Schools with a map location for the overview map, limited by the filters (medium, boys/girls,
 * type, year span, Grade 1, district). The radius doesn't apply: no home is set yet.
 */
export function useOverview(filters: Filters) {
  const [data, setData] = useState<{ points: OverviewPoint[]; district: string } | null>(null);
  const [error, setError] = useState(false);
  const { medium, gender, schoolType, district, grade1, yearSpan } = filters;
  const key = JSON.stringify([medium, gender, schoolType, district, grade1, yearSpan]);
  useEffect(() => {
    const ctrl = new AbortController();
    fetchOverview(
      { medium: medium || undefined, gender: gender || undefined, schoolType, district: district || undefined, grade1: grade1 || undefined, yearSpan: yearSpan || undefined },
      ctrl.signal,
    )
      .then((points) => setData({ points, district }))
      .catch((e) => {
        if (e.name !== 'AbortError') setError(true);
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  /** `district`: the district filter these points were made for (to re-frame the map once they arrive). */
  return { points: data?.points ?? null, district: data?.district ?? '', error };
}
