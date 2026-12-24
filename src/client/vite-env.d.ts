/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_TILE_URL?: string;
  readonly VITE_TILE_ATTRIBUTION?: string;
  readonly VITE_MAP_STYLE?: string;
  readonly VITE_GEOCODER_URL?: string;
  readonly VITE_GEOCODER_KEY?: string;
  readonly VITE_ADSENSE_CLIENT?: string;
  readonly VITE_ADSENSE_SLOT_LIST?: string;
  readonly VITE_SITE_URL?: string;
}

interface Window {
  adsbygoogle?: unknown[];
}
