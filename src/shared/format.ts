import type { Medium } from './types';

/** Human label for a medium set, matching the Epic's vocabulary (Sinhala / Tamil / Both). */
export function mediumLabel(mediums: Medium[]): string {
  const hasS = mediums.includes('Sinhala');
  const hasT = mediums.includes('Tamil');
  const base = hasS && hasT ? 'Sinhala & Tamil' : hasS ? 'Sinhala' : hasT ? 'Tamil' : '';
  if (mediums.includes('English')) return base ? `${base} + English` : 'English';
  return base || 'Not specified';
}

/** "Grades 1–13", or null when unknown. */
export function gradeLabel(from: number | null, to: number | null): string | null {
  if (from === null || to === null) return null;
  return `Grades ${from}–${to}`;
}

/** "1-13" → "Grades 1–13". */
export function spanLabel(span: string): string {
  return `Grades ${span.replace('-', '–')}`;
}

/** "850 m" under 1 km, otherwise "2.4 km". */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km < 10 ? km.toFixed(1) : km.toFixed(0)} km`;
}

/** "5 km", "2.5 km"; no limit (null or Infinity) → "Any distance". */
export function formatRadius(km: number | null): string {
  if (km === null || !Number.isFinite(km)) return 'Any distance';
  return Number.isInteger(km) ? `${km} km` : `${km.toFixed(1)} km`;
}
