import { formatRadius } from '../../shared/format';
import type { SearchSummary as Summary } from '../../shared/types';

/** Stacked National / Provincial bar with counts (also the map's colour key). */
export function TypeBreakdown({ summary }: { summary: Summary }) {
  const { total, byType } = summary;
  const pct = (n: number) => (total ? (n / total) * 100 : 0);
  return (
    <div className="breakdown">
      <div className="split" role="img" aria-label={`${byType.National} National and ${byType.Provincial} Provincial schools`}>
        {total > 0 && (
          <>
            <span className="split__bar split__bar--national" style={{ width: `${pct(byType.National)}%` }} />
            <span className="split__bar split__bar--provincial" style={{ width: `${pct(byType.Provincial)}%` }} />
            <span className="split__bar split__bar--unspecified" style={{ width: `${pct(byType.Unspecified)}%` }} />
          </>
        )}
      </div>
      <ul className="split__legend">
        <li>
          <span className="dot dot--national" aria-hidden="true" />
          <strong>{byType.National}</strong> National
        </li>
        <li>
          <span className="dot dot--provincial" aria-hidden="true" />
          <strong>{byType.Provincial}</strong> Provincial
        </li>
        {byType.Unspecified > 0 && (
          <li>
            <span className="dot dot--unspecified" aria-hidden="true" />
            <strong>{byType.Unspecified}</strong> type not recorded
          </li>
        )}
      </ul>
    </div>
  );
}

/**
 * Headline count for the radius search. `summary` comes from the same API
 * response that feeds the map markers and the list.
 */
export function SearchSummary({
  summary,
  radiusKm,
  stale,
  ref,
}: {
  summary: Summary;
  /** Infinity = any distance. */
  radiusKm: number;
  stale: boolean;
  ref?: React.Ref<HTMLElement>;
}) {
  return (
    <section ref={ref} tabIndex={-1} className={stale ? 'summary is-stale' : 'summary'} aria-live="polite" aria-busy={stale}>
      <p className="summary__headline">
        <span className="summary__count">{summary.total}</span>
        <span className="summary__text">
          {summary.total === 1 ? 'school' : 'schools'}{' '}
          {Number.isFinite(radiusKm) ? (
            <>
              within <strong>{formatRadius(radiusKm)}</strong>
            </>
          ) : (
            <>
              in Sri Lanka, <strong>nearest first</strong>
            </>
          )}
        </span>
      </p>
      <TypeBreakdown summary={summary} />
    </section>
  );
}
