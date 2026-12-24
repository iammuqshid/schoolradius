/** URL-safe lower-case slug: "St. Anthony's B.M.V., Colombo 13" → "st-anthonys-bmv-colombo-13". */
export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’.]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'school';
}
