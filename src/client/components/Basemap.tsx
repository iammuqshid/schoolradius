import { useEffect } from 'react';
import L from 'leaflet';
import { TileLayer, useMap } from 'react-leaflet';
import { CONFIG, useVectorBasemap } from '../config';
import { useTheme } from '../ThemeContext';

const OFM_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> ' +
  '<a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">&copy; OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

/**
 * The background map. By default a vector style from OpenFreeMap drawn with MapLibre (loaded only
 * when the map opens, so the page itself stays light). If WebGL or the style can't load, it falls
 * back to OpenStreetMap raster tiles so there is always a map.
 */
interface MaplibreMapLike {
  once: (event: string, fn: () => void) => void;
  on: (event: string, fn: (ev: { error?: { message?: string } }) => void) => void;
  isStyleLoaded: () => boolean;
}

export function Basemap() {
  return useVectorBasemap() ? <VectorBasemap /> : <RasterBasemap />;
}

function RasterBasemap() {
  return <TileLayer url={CONFIG.basemap.rasterUrl} attribution={CONFIG.basemap.rasterAttribution} maxZoom={19} className="raster-tiles" />;
}

function VectorBasemap() {
  const map = useMap();
  const { theme } = useTheme();
  const style = theme === 'dark' ? CONFIG.basemap.darkStyle : CONFIG.basemap.style;
  useEffect(() => {
    let layer: L.Layer | null = null;
    let fallback: L.TileLayer | null = null;
    let cancelled = false;
    let creditAdded = false;
    const useRaster = (why: string) => {
      if (cancelled || fallback) return;
      console.warn(`Map: using OpenStreetMap raster tiles instead of the vector map (${why}).`);
      if (layer) map.removeLayer(layer);
      if (creditAdded) map.attributionControl?.removeAttribution(OFM_ATTRIBUTION);
      creditAdded = false;
      fallback = L.tileLayer(CONFIG.basemap.rasterUrl, { attribution: CONFIG.basemap.rasterAttribution, maxZoom: 19, className: 'raster-tiles' }).addTo(map);
      fallback.bringToBack();
    };
    (async () => {
      try {
        const canvas = document.createElement('canvas');
        if (!canvas.getContext('webgl2') && !canvas.getContext('webgl')) return useRaster('WebGL is not available');
        await import('maplibre-gl/dist/maplibre-gl.css');
        const mod = await import('maplibre-gl');
        // The leaflet plugin looks for the library on window.
        (window as unknown as { maplibregl: unknown }).maplibregl = (mod as unknown as { default?: unknown }).default ?? mod;
        // Use the plugin's own export: its ES module build does not attach itself to L.
        const { maplibreGL } = (await import('@maplibre/maplibre-gl-leaflet')) as unknown as {
          maplibreGL: (o: object) => L.Layer & { getMaplibreMap: () => MaplibreMapLike };
        };
        if (cancelled) return;
        const gl = maplibreGL({ style, interactive: false });
        layer = gl.addTo(map);
        // If the style or the map's worker can't load (offline, blocked), switch to raster tiles.
        const lib = gl.getMaplibreMap();
        let ready = false;
        lib.once('idle', () => {
          ready = true;
          // OpenFreeMap's style carries its own credit; add ours only if the style didn't.
          const credit = map.attributionControl?.getContainer()?.textContent ?? '';
          if (!cancelled && !/OpenStreetMap/.test(credit)) {
            map.attributionControl?.addAttribution(OFM_ATTRIBUTION);
            creditAdded = true;
          }
        });
        lib.on('error', (ev) => {
          if (!ready) useRaster(String(ev?.error?.message ?? 'the map style could not load'));
        });
        setTimeout(() => {
          if (!ready && !lib.isStyleLoaded()) useRaster('the map style did not load within 10 seconds');
        }, 10000);
      } catch (e) {
        useRaster(String((e as Error)?.message ?? e));
      }
    })();
    return () => {
      cancelled = true;
      if (creditAdded) map.attributionControl?.removeAttribution(OFM_ATTRIBUTION);
      if (layer) map.removeLayer(layer);
      if (fallback) map.removeLayer(fallback);
    };
  }, [map, style]);
  return null;
}
