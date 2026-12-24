import type { Gender, Medium, SchoolType } from '../../shared/types';
import { DISTRICT_ALIASES, SRI_LANKA_DISTRICTS } from '../../shared/constants';

/** Collapse whitespace and trim; empty strings become null. */
export function cleanText(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\s+/g, ' ').trim();
  if (!s || /^(n\/?a|null|none|-+|\.)$/i.test(s)) return null;
  return s;
}

/**
 * Strip a leading numeric code used in Ministry of Education exports,
 * e.g. "11.Colombo" → "Colombo", "1.Boys" → "Boys", "4.S/E" → "S/E".
 * Values that are only a code with letters attached (e.g. "1AB") are left alone.
 */
export function stripCode(v: unknown): string | null {
  const s = cleanText(v);
  if (!s) return null;
  return s.replace(/^\d+\s*\.\s*(?=\S)/, '');
}

/** Key used for duplicate detection: lowercase, punctuation-free, single-spaced. */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function normalizeSchoolType(v: unknown): SchoolType | null {
  const s = stripCode(v)?.toLowerCase();
  if (!s) return null;
  if (/^(n|ns|nat)$/.test(s) || s.includes('national')) return 'National';
  if (/^(p|ps|prov)$/.test(s) || s.includes('provincial')) return 'Provincial';
  return null;
}

export function normalizeGender(v: unknown): Gender | null {
  const s = stripCode(v)?.toLowerCase();
  if (!s) return null;
  if (/^(m|mixed|mix|co-?ed|co-?educational|boys\s*(&|and|\/)\s*girls)$/.test(s)) return 'Mixed';
  if (/^(b|boys?|male)$/.test(s) || s.startsWith('boys')) return 'Boys';
  if (/^(g|girls?|female)$/.test(s) || s.startsWith('girls')) return 'Girls';
  if (s.includes('mixed')) return 'Mixed';
  return null;
}

/**
 * Parse a language-medium value into the set of mediums offered.
 * Handles forms such as "Sinhala", "S", "S/T", "Sinhala & Tamil", "Both", "S/E", "Tri".
 * "Both" in this dataset context means Sinhala + Tamil.
 */
export function normalizeMediums(v: unknown): Medium[] {
  const s = stripCode(v)?.toLowerCase();
  if (!s) return [];
  if (/^(both|bi-?lingual)$/.test(s)) return ['Sinhala', 'Tamil'];
  if (/^tri(-?lingual)?$/.test(s)) return ['Sinhala', 'Tamil', 'English'];

  const out = new Set<Medium>();
  const tokens = s.split(/[\s/,&+|;-]+|\band\b/).filter(Boolean);
  for (const t of tokens) {
    if (t === 's' || t.startsWith('sinh')) out.add('Sinhala');
    else if (t === 't' || t.startsWith('tam')) out.add('Tamil');
    else if (t === 'e' || t.startsWith('eng')) out.add('English');
    else if (t === 'both') {
      out.add('Sinhala');
      out.add('Tamil');
    }
  }
  const order: Medium[] = ['Sinhala', 'Tamil', 'English'];
  return order.filter((m) => out.has(m));
}

/** Map district text (any case, with or without "District") to a canonical name. */
export function normalizeDistrict(v: unknown): string | null {
  const s = stripCode(v);
  if (!s) return null;
  const base = s.replace(/district/i, '').trim().toLowerCase();
  const match = SRI_LANKA_DISTRICTS.find((d) => d.toLowerCase() === base);
  return match ?? DISTRICT_ALIASES[base.replace(/[^a-z]/g, '')] ?? toTitleCase(s.replace(/district/i, '').trim());
}

export function toTitleCase(s: string): string {
  return s.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_, p, c) => p + c.toUpperCase());
}

/**
 * Make an ALL-CAPS official name readable: "MODARA ST. ANTHONY'S B.M.V." →
 * "Modara St. Anthony's B.M.V.". Names already in mixed case are left as they are.
 */
export function prettifyName(name: string): string {
  if (name !== name.toUpperCase()) return name;
  return name
    .toLowerCase()
    .replace(/(^|[\s.(/-])(\p{L})/gu, (_, p, c) => p + c.toUpperCase());
}

/**
 * Best-effort town from an address's last part, for files without a town column:
 * "64, CENTER RD, COLOMBO 15" → "Colombo 15".
 */
export function townFromAddress(address: string | null): string | null {
  if (!address) return null;
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
  const last = parts[parts.length - 1];
  if (!last || /\d{3,}/.test(last) || last.length > 40) return null;
  return toTitleCase(last.replace(/\.$/, '').replace(/-(\d+)$/, ' $1'));
}

/** "4.Grd 1-13" → { from: 1, to: 13 }; "Grades 6 – 11" → { from: 6, to: 11 }. */
export function normalizeGradeSpan(v: unknown): { from: number; to: number } | null {
  const s = stripCode(v);
  if (!s) return null;
  const m = s.match(/(\d{1,2})\s*[-–to]+\s*(\d{1,2})/i);
  if (!m) return null;
  const from = Number(m[1]);
  const to = Number(m[2]);
  return from >= 1 && to <= 13 && from <= to ? { from, to } : null;
}

/** Ministry school category: 1AB, 1C, Type 2, Type 3 ("1.1AB", "3.Type2" …). */
export function normalizeCategory(v: unknown): string | null {
  const s = stripCode(v)?.replace(/\s+/g, '').toUpperCase();
  if (!s) return null;
  if (s === '1AB' || s === '1C') return s;
  const m = s.match(/^TYPE([23])$/);
  return m ? `Type ${m[1]}` : null;
}
