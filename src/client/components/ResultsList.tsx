import { useEffect, useRef } from 'react';
import type { SchoolResult } from '../../shared/types';
import { formatDistance, gradeLabel, mediumLabel } from '../../shared/format';
import { schoolPath } from '../../shared/dataset';
import { CONFIG } from '../config';
import { AdSlot } from './AdSlot';

/** Medium, gender and year span as tags, so they can be compared at a glance. */
export function SchoolTags({ s }: { s: SchoolResult }) {
  const grades = gradeLabel(s.gradeFrom, s.gradeTo);
  const noG1 = s.gradeFrom !== null && s.gradeFrom !== 1;
  return (
    <span className="tags">
      <span className="tag">{s.mediums.length ? `${mediumLabel(s.mediums)} medium` : 'Medium not recorded'}</span>
      <span className="tag">{s.gender ?? 'Gender not recorded'}</span>
      <span className={noG1 ? 'tag tag--warn' : 'tag'}>
        {grades ?? 'Grades not recorded'}
        {noG1 ? ' (no Grade 1)' : ''}
      </span>
    </span>
  );
}

const ordinal = (n: number) => {
  const v = n % 100;
  return n + (['th', 'st', 'nd', 'rd'][(v - 20) % 10] || ['th', 'st', 'nd', 'rd'][v] || 'th');
};

/** Results sorted nearest-first (order comes from the API), numbered 1, 2, 3 … by distance. */
export function ResultsList({
  results,
  selectedId,
  onSelect,
  scrollToken,
  onShowCloser,
  label = 'Schools, nearest first',
}: {
  results: SchoolResult[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  /** Incremented when the map selects a school, so the list scrolls to it. */
  scrollToken: number;
  onShowCloser?: (id: number) => void;
  label?: string;
}) {
  const itemRefs = useRef(new Map<number, HTMLLIElement>());

  useEffect(() => {
    if (selectedId === null || scrollToken === 0) return;
    itemRefs.current.get(selectedId)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollToken]);

  // One ad after the 3rd result (or after the list if shorter). The list is split so the ad is never
  // numbered or read out as a result, and the ad element stays mounted while results change.
  const AD_AFTER = 3;
  const renderItem = (s: SchoolResult, i: number) => {
    const selected = s.id === selectedId;
    const rank = i + 1; // results arrive sorted nearest-first
        const area = [s.city, s.district].filter(Boolean).join(', ');
        return (
          <li
            key={s.id}
            className={selected ? 'is-selected' : undefined}
            ref={(el) => {
              if (el) itemRefs.current.set(s.id, el);
              else itemRefs.current.delete(s.id);
            }}
          >
            <button type="button" className="result" aria-current={selected ? 'true' : undefined} onClick={() => onSelect(s.id)}>
              <span
                className={`rank rank--${(s.schoolType ?? 'unspecified').toLowerCase()}`}
                aria-label={`${ordinal(rank)} nearest${s.schoolType ? `, ${s.schoolType}` : ''}`}
              >
                {rank}
              </span>
              <span className="result__main">
                <span className="result__name">{s.name}</span>
                <span className="result__desc">
                  {s.schoolType ? `${s.schoolType} school` : 'School'}
                  {area ? ` · ${area}` : ''}
                </span>
                <SchoolTags s={s} />
              </span>
              <span className="result__dist">{formatDistance(s.distanceKm)}</span>
            </button>
            {selected && (
              <span className="result__actions">
                {onShowCloser && (
                  <button type="button" className="result__action" onClick={() => onShowCloser(s.id)}>
                    Show schools closer to home than this
                  </button>
                )}
                <a className="result__action result__action--link" href={schoolPath(s)}>
                  School details
                </a>
              </span>
            )}
          </li>
        );
  };

  return (
    <>
      <ol className="results" aria-label={label}>
        {results.slice(0, AD_AFTER).map(renderItem)}
      </ol>
      <AdSlot slot={CONFIG.adsense.listSlot} />
      {results.length > AD_AFTER && (
        <ol className="results results--continued" start={AD_AFTER + 1} aria-label={`${label} (continued)`}>
          {results.slice(AD_AFTER).map((s, i) => renderItem(s, i + AD_AFTER))}
        </ol>
      )}
    </>
  );
}
