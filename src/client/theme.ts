/**
 * Map colours per theme (mirror the CSS custom properties in styles.css). Leaflet draws
 * markers with SVG presentation attributes, which can't read CSS variables, so map colours
 * come from here.
 */
export type ThemeName = 'light' | 'dark';

export interface Palette {
  ink: string;
  national: string;
  provincial: string;
  unspecified: string;
  accent: string;
  /** Outline around markers, so they stand out from the map. */
  outline: string;
  /** Outline of the home pin. */
  pinStroke: string;
}

export const palettes: Record<ThemeName, Palette> = {
  light: {
    ink: '#16181d',
    national: '#b3261e', // deep red
    provincial: '#0f7b5f', // green
    unspecified: '#6b7280',
    accent: '#1a73e8', // search radius, selection
    outline: '#ffffff',
    pinStroke: '#ffffff',
  },
  dark: {
    ink: '#e8eaed',
    national: '#f07167', // brighter on the dark map
    provincial: '#3ccf9c',
    unspecified: '#9aa0a6',
    accent: '#8ab4f8',
    outline: '#16181d',
    pinStroke: '#16181d',
  },
};

/** Light palette, for code outside the theme (e.g. tests). */
export const palette = palettes.light;

/* ------------------------------------------------------------------ theme state */

const KEY = 'theme';
const media = () => window.matchMedia?.('(prefers-color-scheme: dark)');

/** The theme the person chose, if any (kept in this browser). */
export function storedTheme(): ThemeName | null {
  try {
    const t = localStorage.getItem(KEY);
    return t === 'light' || t === 'dark' ? t : null;
  } catch {
    return null;
  }
}

export const systemTheme = (): ThemeName => (media()?.matches ? 'dark' : 'light');

export function applyTheme(t: ThemeName) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#16181d' : '#ffffff');
}

export function saveTheme(t: ThemeName) {
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* private mode: the choice lasts for this visit only */
  }
}

/** Follow the device setting while the person hasn't chosen; returns an unsubscribe function. */
export function onSystemThemeChange(fn: (t: ThemeName) => void): () => void {
  const m = media();
  if (!m) return () => {};
  const h = () => {
    if (!storedTheme()) fn(systemTheme());
  };
  m.addEventListener('change', h);
  return () => m.removeEventListener('change', h);
}
