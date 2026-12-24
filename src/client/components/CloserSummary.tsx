import type { CloserResponse } from '../../shared/types';
import { formatDistance, gradeLabel, mediumLabel } from '../../shared/format';
import { TypeBreakdown } from './SearchSummary';
import { BackIcon } from './icons';

/**
 * Header for the "closer to home" view: the compared school, its distance, and
 * how many schools (matching the filters) are nearer to home.
 */
export function CloserSummary({
  data,
  filterText,
  stale,
  onBack,
  headingRef,
}: {
  data: CloserResponse;
  filterText: string | null;
  stale: boolean;
  onBack: () => void;
  headingRef?: React.Ref<HTMLElement>;
}) {
  const { target, summary } = data;
  const facts = [
    target.schoolType ? `${target.schoolType}` : null,
    target.mediums.length ? `${mediumLabel(target.mediums)} medium` : null,
    target.gender,
    gradeLabel(target.gradeFrom, target.gradeTo),
  ].filter(Boolean);

  return (
    <section className={stale ? 'summary closer is-stale' : 'summary closer'} aria-live="polite" aria-busy={stale}>
      <button type="button" className="back-btn" onClick={onBack}>
        <BackIcon size={18} />
        Back to all results
      </button>
      <div className="closer__target">
        <span className="closer__label">Comparing with</span>
        <strong className="closer__name">{target.name}</strong>
        <span className="closer__facts">
          {facts.map((f, i) => (
            <span key={f} className="closer__fact">
              {i > 0 && ' · '}
              {f}
            </span>
          ))}
        </span>
        <span className="closer__dist">{formatDistance(target.distanceKm)} from your home</span>
      </div>
      <p className="summary__headline" ref={headingRef as React.Ref<HTMLParagraphElement>} tabIndex={-1}>
        <span className="summary__count">{summary.total}</span>
        <span className="summary__text">
          {summary.total === 1 ? 'school is' : 'schools are'} <strong>closer to your home</strong>
          <span className="summary__sub">{filterText ? `Matching: ${filterText}` : 'Any medium, type, gender and year span'}</span>
        </span>
      </p>
      <TypeBreakdown summary={summary} />
    </section>
  );
}
