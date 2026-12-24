import type { SchoolResult } from '../../shared/types';
import { formatDistance, gradeLabel, mediumLabel } from '../../shared/format';

/** The facts shown for a school in both the map popup and the results list. */
export function SchoolFacts({ school, compact = false }: { school: SchoolResult; compact?: boolean }) {
  const place = [school.city, school.district].filter(Boolean).join(', ') || 'Location not recorded';
  const rows: [string, string][] = [
    ['Type', school.schoolType ? `${school.schoolType} school` : 'Not specified'],
    ['Area', place],
    ['Medium', mediumLabel(school.mediums)],
    ['Students', school.gender ?? 'Not specified'],
  ];
  const grades = gradeLabel(school.gradeFrom, school.gradeTo);
  if (grades) rows.push(['Grades', `${grades.replace('Grades ', '')}${school.gradeFrom === 1 ? '' : ' (no Grade 1)'}`]);
  if (school.category) rows.push(['Category', school.category]);
  if (school.address) rows.push(['Address', school.address]);
  if (!compact) rows.push(['Distance', `${formatDistance(school.distanceKm)} from home (straight line)`]);
  return (
    <dl className={compact ? 'facts facts--compact' : 'facts'}>
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
