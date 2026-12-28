import { adsenseClient } from '../shared/brand';
/**
 * Site settings from environment variables (.env, see .env.example). All are optional.
 */
const env = import.meta.env;

const geocoderUrl = env.VITE_GEOCODER_URL || 'https://nominatim.openstreetmap.org';

export const CONFIG = {
  /** The school list written by the import. */
  dataUrl: '/data/schools.json',

  geocoder: {
    url: geocoderUrl,
    /** LocationIQ's search lives at /v1/search; Nominatim's at /search. */
    searchPath: /locationiq\.com/i.test(geocoderUrl) ? '/v1/search' : '/search',
    key: env.VITE_GEOCODER_KEY || '',
    /**
     * Address suggestions while typing. Only with LocationIQ (and a key): the public Nominatim
     * server forbids search-as-you-type, so without it addresses are searched on Enter.
     */
    autocompleteUrl: /locationiq\.com/i.test(geocoderUrl) && env.VITE_GEOCODER_KEY ? 'https://api.locationiq.com/v1/autocomplete' : '',
    /** Attribution the provider requires next to the search box. */
    credit: /locationiq\.com/i.test(geocoderUrl)
      ? { text: 'Search by LocationIQ.com', href: 'https://locationiq.com/' }
      : { text: 'Search by OpenStreetMap Nominatim', href: 'https://nominatim.org/' },
  },

  basemap: {
    /**
     * Vector style for the background map. OpenFreeMap is free with no key or usage limit and
     * allows commercial (ad-supported) sites. Set VITE_MAP_STYLE=osm-raster to use the
     * OpenStreetMap raster tiles instead (fine for development; not for a busy public site).
     */
    style: env.VITE_MAP_STYLE || 'https://tiles.openfreemap.org/styles/positron',
    /** Style for dark mode (falls back to VITE_MAP_STYLE if only that is set). */
    darkStyle: env.VITE_MAP_STYLE_DARK || (env.VITE_MAP_STYLE ? env.VITE_MAP_STYLE : 'https://tiles.openfreemap.org/styles/dark'),
    rasterUrl: env.VITE_TILE_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    rasterAttribution:
      env.VITE_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  },

  adsense: {
    /** ca-pub-… from src/shared/brand.ts, or VITE_ADSENSE_CLIENT ("off" = no ad code at all). */
    client: adsenseClient(env.VITE_ADSENSE_CLIENT),
    /** Display ad unit shown once in the results list (create it in AdSense → Ads → By ad unit). */
    listSlot: env.VITE_ADSENSE_SLOT_LIST || '',
  },
} as const;

export const useVectorBasemap = () => CONFIG.basemap.style !== 'osm-raster';
