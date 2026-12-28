/**
 * Name and wording used across the app, the splash screen, the SEO pages and the share previews.
 * Change the name here (and the icons in public/) to rebrand.
 */
export const BRAND = {
  name: 'SchoolRadius',
  tagline: 'Find government schools near your home',
  /** One-line description for search results and share previews (keep under ~160 characters). */
  description:
    'Free map of every government school in Sri Lanka. Set your home, pick a distance, and see the National and Provincial schools within reach.',
  country: 'Sri Lanka',
  /** Accent colour (matches the app's theme). */
  colour: '#1a73e8',
  /** Splash / browser bar background. */
  background: '#ffffff',
  /** Owner of the site and of the SchoolRadius name (shown in the footer, About and Terms). */
  owner: 'Muqshid Mohamed',
  /** Google AdSense publisher ID (public, not a secret). VITE_ADSENSE_CLIENT overrides it; set that to "off" to remove ads. */
  adsenseClient: 'ca-pub-9903814950499875',
  /** Open-source code and the place to report school corrections. */
  repo: 'https://github.com/iammuqshid/schoolradius',
  contact: {
    email: 'muqshidm@gmail.com',
    /** WhatsApp messages only (no calls). */
    whatsapp: '+94 71 781 7445',
    whatsappLink: 'https://wa.me/94717817445',
  },
} as const;

/** The AdSense publisher ID to use: the environment's value, else the brand default; "off" disables ads. */
export function adsenseClient(envValue: string | undefined): string {
  const v = (envValue ?? '').trim();
  if (v.toLowerCase() === 'off') return '';
  return v || BRAND.adsenseClient;
}
