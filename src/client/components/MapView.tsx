import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Circle, CircleMarker, MapContainer, Marker, Polyline, Popup, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { Basemap } from './Basemap';
import type { LatLng, OverviewPoint, School, SchoolResult } from '../../shared/types';
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM, SRI_LANKA_BOUNDS as SL } from '../../shared/constants';
import { formatDistance, formatRadius, gradeLabel, mediumLabel } from '../../shared/format';
import { haversineKm } from '../../shared/geo';
import { SchoolFacts } from './SchoolFacts';
import { fetchSchool } from '../api';
import { schoolPath } from '../../shared/dataset';
import { usePalette } from '../ThemeContext';
import type { Palette } from '../theme';

/** Keep panning roughly within Sri Lanka (with some slack). */
const MAX_BOUNDS = L.latLngBounds([SL.minLat - 1, SL.minLng - 1.2], [SL.maxLat + 1, SL.maxLng + 1.2]);

/** Radius limits when dragging the circle's handle. */
export const DRAG_MIN_KM = 0.3;
export const DRAG_MAX_KM = 25;

const homeIcon = (pal: Palette) =>
  L.divIcon({
    className: 'home-pin',
    html: `<svg viewBox="0 0 40 52" width="40" height="52" aria-hidden="true">
      <path d="M20 50s16-16.5 16-29A16 16 0 0 0 4 21c0 12.5 16 29 16 29z" fill="${pal.ink}" stroke="${pal.pinStroke}" stroke-width="2.5"/>
      <path d="M12.5 22 20 15.5l7.5 6.5v7.5h-5v-5h-5v5h-5z" fill="${pal.pinStroke}"/>
    </svg>`,
    iconSize: [40, 52],
    iconAnchor: [20, 50],
  });

const dragLabelIcon = L.divIcon({
  className: 'radius-handle',
  html: '<span class="radius-handle__label"></span>',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const typeColor = (pal: Palette, t: string | null) => (t === 'National' ? pal.national : t === 'Provincial' ? pal.provincial : pal.unspecified);

export interface MapCircle {
  center: LatLng;
  radiusKm: number;
  /** "search": the draggable search radius. "closer": the circle through the compared school. */
  mode: 'search' | 'closer';
}

export interface MapPadding {
  topLeft: [number, number];
  bottomRight: [number, number];
}

interface Props {
  home: LatLng | null;
  /** Returns false (or a promise of false) when the spot is refused. */
  onPickHome: (p: LatLng, how: 'tap' | 'drag') => void | boolean | Promise<boolean>;
  circle: MapCircle | null;
  onRadiusDrag?: (km: number) => void;
  schools: SchoolResult[];
  target: SchoolResult | null;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onDeselect: (id: number) => void;
  onShowCloser?: (id: number) => void;
  /** Incremented when the list asks the map to show the selected school. */
  focusToken: number;
  /** When this changes, the map re-frames the circle (not on every radius drag). */
  fitKey: string;
  /** Space covered by floating panels, so the circle is framed in the visible part. */
  padding: MapPadding;
  layoutToken: unknown;
  /** Schools with a location matching the filters, shown as small dots while no home is set. */
  overview?: OverviewPoint[] | null;
  /** The map re-frames the dots when this changes (the district filter). */
  overviewFitKey?: string;
  /** Zoom to the dots when the filters change (off once a home is set, unless a district is chosen). */
  overviewFit?: boolean;
  /** Area to frame on home changes: the circle, or home + nearest schools with no distance limit. */
  frame?: MapCircle | null;
}

export function MapView(props: Props) {
  const { home, onPickHome, circle, onRadiusDrag, schools, target, selectedId, onSelect, onDeselect, onShowCloser } = props;
  const markerRefs = useRef(new Map<number, L.CircleMarker>());
  const palette = usePalette();
  const homePin = useMemo(() => homeIcon(palette), [palette]);
  const markers = target ? [...schools.filter((s) => s.id !== target.id), target] : schools;

  return (
    <MapContainer
      className="map"
      center={[DEFAULT_MAP_CENTER.lat, DEFAULT_MAP_CENTER.lng]}
      zoom={DEFAULT_MAP_ZOOM}
      minZoom={7}
      maxBounds={MAX_BOUNDS}
      zoomControl={false}
      attributionControl
    >
      <Basemap />
      <ZoomControl />
      <ClickToPick onPick={onPickHome} />
      <Resize token={props.layoutToken} />
      <FitView fitKey={props.fitKey} circle={props.frame ?? circle} padding={props.padding} />
      <OverviewLayer points={props.overview ?? null} padding={props.padding} fitKey={props.overviewFitKey ?? ''} fit={props.overviewFit ?? true} />

      {circle && (
        <Circle
          center={[circle.center.lat, circle.center.lng]}
          radius={circle.radiusKm * 1000}
          // className / interactive are creation-time options: react-leaflet only setStyle()s pathOptions later.
          className="radius-circle"
          interactive={false}
          pathOptions={
            circle.mode === 'closer'
              ? { color: palette.ink, weight: 1.5, dashArray: '3 6', fillColor: palette.ink, fillOpacity: 0.05 }
              : { color: palette.accent, weight: 2, fillColor: palette.accent, fillOpacity: 0.08 }
          }
        />
      )}

      {circle?.mode === 'search' && onRadiusDrag && <RadiusEditor center={circle.center} radiusKm={circle.radiusKm} onDrag={onRadiusDrag} />}

      {home && target && (
        <Polyline
          positions={[
            [home.lat, home.lng],
            [target.latitude, target.longitude],
          ]}
          interactive={false}
          pathOptions={{ color: palette.ink, weight: 3, dashArray: '1 8', lineCap: 'round' }}
        >
          <Tooltip permanent direction="center" className="distance-label">
            {formatDistance(target.distanceKm)}
          </Tooltip>
        </Polyline>
      )}

      {markers.map((s) => (
        <SchoolMarker
          key={s.id}
          school={s}
          selected={s.id === selectedId}
          isTarget={s.id === target?.id}
          onSelect={onSelect}
          onDeselect={onDeselect}
          onShowCloser={onShowCloser}
          autoPanTopLeft={props.padding.topLeft}
          register={(m) => {
            if (m) markerRefs.current.set(s.id, m);
            else markerRefs.current.delete(s.id);
          }}
        />
      ))}

      {home && (
        <Marker
          position={[home.lat, home.lng]}
          icon={homePin}
          draggable
          keyboard={false}
          zIndexOffset={1000}
          title="Your home (drag to move)"
          eventHandlers={{
            dragend: (e) => {
              const m = e.target as L.Marker;
              const p = m.getLatLng();
              // If the spot is refused (sea, outside Sri Lanka), the pin goes back to the old home.
              void Promise.resolve(onPickHome({ lat: p.lat, lng: p.lng }, 'drag')).then((ok) => {
                if (ok === false) m.setLatLng([home.lat, home.lng]);
              });
            },
          }}
        />
      )}

      <FocusSelected selectedId={selectedId} token={props.focusToken} markers={markerRefs} padding={props.padding} />
    </MapContainer>
  );
}

/* ------------------------------------------------------------ radius handle */

const KM_PER_DEG = 111.195;
function destination(c: LatLng, bearingDeg: number, km: number): [number, number] {
  const b = (bearingDeg * Math.PI) / 180;
  return [c.lat + (km / KM_PER_DEG) * Math.cos(b), c.lng + (km / (KM_PER_DEG * Math.cos((c.lat * Math.PI) / 180))) * Math.sin(b)];
}
function bearingOf(c: LatLng, p: LatLng): number {
  const dy = p.lat - c.lat;
  const dx = (p.lng - c.lng) * Math.cos((c.lat * Math.PI) / 180);
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

/**
 * A knob on the circle's edge. Dragging it in any direction sets the radius to the
 * knob's distance from home; the label shows the distance live.
 */
const clampKm = (km: number) => Math.min(DRAG_MAX_KM, Math.max(DRAG_MIN_KM, Math.round(km * 10) / 10));

/** The search circle's resize control: drag from anywhere on its edge (no handle). */
function RadiusEditor({ center, radiusKm, onDrag }: { center: LatLng; radiusKm: number; onDrag: (km: number) => void }) {
  const [bearing, setBearing] = useState(90);
  const [edgeDragging, setEdgeDragging] = useState(false);
  return (
    <>
      <EdgeDrag center={center} radiusKm={radiusKm} onDrag={onDrag} onBearing={setBearing} onDragging={setEdgeDragging} />
      {edgeDragging && <DragLabel center={center} radiusKm={radiusKm} bearing={bearing} />}
    </>
  );
}

/**
 * Press anywhere near the circle's edge (not only on the handle) and drag to resize it. Listens on
 * the map container in the capture phase so the press doesn't start a map pan; a distance label
 * follows the pointer round the circle while dragging.
 */
function EdgeDrag({
  center,
  radiusKm,
  onDrag,
  onBearing,
  onDragging,
}: {
  center: LatLng;
  radiusKm: number;
  onDrag: (km: number) => void;
  onBearing: (deg: number) => void;
  onDragging: (on: boolean) => void;
}) {
  const map = useMap();
  const latest = useRef({ center, radiusKm, onDrag, onBearing, onDragging });
  latest.current = { center, radiusKm, onDrag, onBearing, onDragging };

  useEffect(() => {
    const el = map.getContainer();
    const skip = '.leaflet-marker-icon, .leaflet-popup, .leaflet-control';
    let drag: { id: number; x: number; y: number; moved: boolean } | null = null;

    const point = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return L.point(e.clientX - r.left, e.clientY - r.top);
    };
    /** Pixels between the pointer and the circle's edge. */
    const offEdge = (p: L.Point) => {
      const { center: c, radiusKm: km } = latest.current;
      const cp = map.latLngToContainerPoint([c.lat, c.lng]);
      const ep = map.latLngToContainerPoint(destination(c, 90, km));
      return Math.abs(p.distanceTo(cp) - cp.distanceTo(ep));
    };
    const nearEdge = (e: PointerEvent | MouseEvent | Touch, touch: boolean) => offEdge(point(e)) <= (touch ? 22 : 12);
    const onSkip = (e: Event) => (e.composedPath() as EventTarget[]).some((n) => n instanceof Element && n.matches(skip));

    const update = (e: PointerEvent) => {
      const ll = map.containerPointToLatLng(point(e));
      const { center: c } = latest.current;
      latest.current.onBearing(bearingOf(c, { lat: ll.lat, lng: ll.lng }));
      latest.current.onDrag(clampKm(haversineKm(c, { lat: ll.lat, lng: ll.lng })));
    };

    const down = (e: PointerEvent) => {
      if (drag || e.button > 0 || onSkip(e) || !nearEdge(e, e.pointerType !== 'mouse')) return;
      e.preventDefault();
      e.stopPropagation();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      el.classList.add('is-radius-dragging');
      latest.current.onDragging(true);
    };
    // Leaflet starts a map pan on mousedown/touchstart: swallow those when the press is on the edge.
    const blockMouse = (e: MouseEvent) => {
      if (drag || (e.button === 0 && !onSkip(e) && nearEdge(e, false))) e.stopPropagation();
    };
    const blockTouch = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (drag || (!onSkip(e) && nearEdge(e.touches[0], true))) {
        e.stopPropagation();
        e.preventDefault();
      }
    };
    const move = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.id) {
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 3) return;
        drag.moved = true;
        update(e);
        return;
      }
      // Hover feedback: a grab cursor and a bolder ring near the edge.
      if (e.pointerType === 'mouse' && !e.buttons) el.classList.toggle('is-radius-edge', !onSkip(e) && nearEdge(e, false));
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (drag.moved) {
        update(e);
        // A finished drag is not a click: don't let it move home or open a popup.
        const stop = (ev: Event) => ev.stopPropagation();
        window.addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 400);
      }
      drag = null;
      el.classList.remove('is-radius-dragging');
      latest.current.onDragging(false);
    };

    el.addEventListener('pointerdown', down, { capture: true });
    el.addEventListener('mousedown', blockMouse, { capture: true });
    el.addEventListener('touchstart', blockTouch, { capture: true, passive: false });
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      el.removeEventListener('pointerdown', down, { capture: true });
      el.removeEventListener('mousedown', blockMouse, { capture: true });
      el.removeEventListener('touchstart', blockTouch, { capture: true });
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      el.classList.remove('is-radius-edge', 'is-radius-dragging');
    };
  }, [map]);
  return null;
}

/** While the edge is dragged: the live distance, shown on the edge next to the pointer. */
function DragLabel({ center, radiusKm, bearing }: { center: LatLng; radiusKm: number; bearing: number }) {
  const ref = useRef<L.Marker | null>(null);
  useEffect(() => {
    const el = ref.current?.getElement()?.querySelector('.radius-handle__label');
    if (el) el.textContent = formatRadius(radiusKm);
  });
  return (
    <Marker
      ref={ref}
      position={destination(center, bearing, radiusKm)}
      icon={dragLabelIcon}
      interactive={false}
      keyboard={false}
      zIndexOffset={2000}
    />
  );
}

/* ----------------------------------------------------------------- markers */

function SchoolMarker({
  school,
  selected,
  isTarget,
  onSelect,
  onDeselect,
  onShowCloser,
  autoPanTopLeft,
  register,
}: {
  school: SchoolResult;
  selected: boolean;
  isTarget: boolean;
  onSelect: (id: number) => void;
  onDeselect: (id: number) => void;
  onShowCloser?: (id: number) => void;
  autoPanTopLeft: [number, number];
  register: (m: L.CircleMarker | null) => void;
}) {
  const palette = usePalette();
  const color = typeColor(palette, school.schoolType);
  const ref = useRef<L.CircleMarker | null>(null);
  useEffect(() => {
    if (selected || isTarget) ref.current?.bringToFront();
  }, [selected, isTarget]);

  return (
    <CircleMarker
      ref={(m) => {
        ref.current = m;
        register(m);
      }}
      center={[school.latitude, school.longitude]}
      radius={isTarget ? 11 : selected ? 10 : 7}
      pathOptions={{
        color: isTarget ? palette.ink : selected ? palette.accent : palette.outline,
        weight: isTarget ? 4 : selected ? 4 : 2,
        fillColor: color,
        fillOpacity: 1,
      }}
      className="school-dot"
      bubblingMouseEvents={false}
      eventHandlers={{
        click: () => onSelect(school.id),
        popupclose: () => onDeselect(school.id),
      }}
    >
      <Tooltip direction="top" offset={[0, -8]} className="school-tip">
        {school.name}
      </Tooltip>
      <Popup autoPanPaddingTopLeft={autoPanTopLeft} autoPanPaddingBottomRight={[24, 24]} closeButton maxWidth={320}>
        <div className="popup">
          <p className="popup__kicker">
            <span className={`dot dot--${(school.schoolType ?? 'unspecified').toLowerCase()}`} aria-hidden="true" />
            {school.schoolType ? `${school.schoolType} school` : 'School'}
            <span className="popup__dist">{formatDistance(school.distanceKm)}</span>
          </p>
          <h3>{school.name}</h3>
          <SchoolFacts school={school} />
          {onShowCloser &&
            (isTarget ? (
              <p className="popup__note">Schools closer to your home than this one are shown on the map.</p>
            ) : (
              <button type="button" className="btn btn--dark btn--block popup__action" onClick={() => onShowCloser(school.id)}>
                Show schools closer to home
              </button>
            ))}
          <a className="popup__link" href={schoolPath(school)}>
            School details
          </a>
        </div>
      </Popup>
    </CircleMarker>
  );
}

/* --------------------------------------------------------------- behaviour */

function ZoomControl() {
  const map = useMap();
  useEffect(() => {
    const c = L.control.zoom({ position: 'bottomright' }).addTo(map);
    return () => {
      c.remove();
    };
  }, [map]);
  return null;
}

function ClickToPick({ onPick }: { onPick: (p: LatLng, how: 'tap') => void }) {
  useMapEvents({
    click: (e) => {
      // Clicks inside a popup, on a marker, the radius handle or a control are not "this is my home".
      // Use the event's original path: a popup button may already have been removed by React.
      const ev = e.originalEvent;
      const path = (ev?.composedPath?.() ?? [ev?.target]) as (EventTarget | null)[];
      const ignore = '.leaflet-popup, .leaflet-marker-icon, .leaflet-interactive, .leaflet-control';
      if (path.some((n) => n instanceof Element && n.matches(ignore))) return;
      const target = ev?.target as Node | null;
      if (target && !target.isConnected) return;
      onPick({ lat: e.latlng.lat, lng: e.latlng.lng }, 'tap');
    },
  });
  return null;
}

function Resize({ token }: { token: unknown }) {
  const map = useMap();
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize({ pan: false }), 260);
    return () => clearTimeout(t);
  }, [map, token]);
  useEffect(() => {
    const ro = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map]);
  return null;
}

/**
 * Panel padding that still leaves at least half of the map visible. Leaflet's fit calculation
 * breaks (NaN zoom → crash) if the padding is larger than the map, e.g. in a short window.
 */
export function safePadding(size: L.Point, p: MapPadding): { paddingTopLeft: L.Point; paddingBottomRight: L.Point } {
  const tl = L.point(p.topLeft), br = L.point(p.bottomRight);
  const fx = Math.min(1, (size.x * 0.5) / Math.max(1, tl.x + br.x));
  const fy = Math.min(1, (size.y * 0.5) / Math.max(1, tl.y + br.y));
  return {
    paddingTopLeft: L.point(Math.floor(tl.x * fx), Math.floor(tl.y * fy)),
    paddingBottomRight: L.point(Math.floor(br.x * fx), Math.floor(br.y * fy)),
  };
}

/**
 * Run `fn` once the map has a real size. A map laid out at 0×0 (a background tab, a pane still
 * opening) can't fit bounds; wait for its first resize instead of failing.
 */
function whenSized(map: L.Map, fn: () => void): () => void {
  map.invalidateSize({ pan: false });
  const ok = () => {
    const s = map.getSize();
    return s.x >= 40 && s.y >= 40;
  };
  if (ok()) {
    fn();
    return () => {};
  }
  const onResize = () => {
    if (!ok()) return;
    map.off('resize', onResize);
    fn();
  };
  map.on('resize', onResize);
  return () => map.off('resize', onResize);
}

/** Frame the circle in the part of the map not covered by panels, when `fitKey` changes. */
function FitView({ fitKey, circle, padding }: { fitKey: string; circle: MapCircle | null; padding: MapPadding }) {
  const map = useMap();
  const latest = useRef({ circle, padding });
  latest.current = { circle, padding };
  useEffect(() => {
    const { circle: c, padding: p } = latest.current;
    if (!c || !fitKey) return;
    let stop = () => {};
    const t = setTimeout(() => {
      stop = whenSized(map, () =>
        map.flyToBounds(L.latLng(c.center.lat, c.center.lng).toBounds(c.radiusKm * 2000), {
          ...safePadding(map.getSize(), p),
          maxZoom: 16,
          duration: 0.5,
        }),
      );
    }, 60);
    return () => {
      clearTimeout(t);
      stop();
    };
  }, [fitKey, map]);
  return null;
}

/** When a school is chosen in the list, bring it into the visible area and open its popup. */
function FocusSelected({
  selectedId,
  token,
  markers,
  padding,
}: {
  selectedId: number | null;
  token: number;
  markers: React.RefObject<Map<number, L.CircleMarker>>;
  padding: MapPadding;
}) {
  const map = useMap();
  useEffect(() => {
    if (selectedId === null || token === 0) return;
    const m = markers.current?.get(selectedId);
    if (!m) return;
    map.panInside(m.getLatLng(), safePadding(map.getSize(), padding));
    m.openPopup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  return null;
}

/* ----------------------------------------------------------- overview dots */

/** Dot size: small when thousands of schools share the island, larger when a filter leaves few. */
const dotRadius = (zoom: number, count: number) => {
  const byZoom = zoom <= 8 ? 2.2 : zoom <= 10 ? 3.2 : zoom <= 12 ? 4.5 : 6;
  const minimum = count <= 100 ? 6 : count <= 600 ? 4.5 : count <= 2000 ? 3.2 : 0;
  return Math.max(byZoom, minimum);
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function overviewPopupHtml(s: School): string {
  const area = [s.city, s.district].filter(Boolean).join(', ');
  const grades = gradeLabel(s.gradeFrom, s.gradeTo);
  const rows: [string, string][] = [
    ['Area', area || 'Not recorded'],
    ['Medium', mediumLabel(s.mediums)],
    ['Students', s.gender ?? 'Not specified'],
  ];
  if (grades) rows.push(['Grades', `${grades.replace('Grades ', '')}${s.gradeFrom === 1 ? '' : ' (no Grade 1)'}`]);
  if (s.category) rows.push(['Category', s.category]);
  if (s.address) rows.push(['Address', s.address]);
  const type = (s.schoolType ?? 'unspecified').toLowerCase();
  return `<div class="popup">
    <p class="popup__kicker"><span class="dot dot--${type}"></span>${esc(s.schoolType ? `${s.schoolType} school` : 'School')}</p>
    <h3>${esc(s.name)}</h3>
    <dl class="facts">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    <p class="popup__note">Set your home (search, locate or tap the map) to see distances and nearby schools.</p>
    <a class="popup__link" href="${esc(schoolPath(s))}">School details</a>
  </div>`;
}

/**
 * All schools as small canvas-drawn dots (fast for 10,000+ points). Hover shows the
 * name; a click loads the details. Frames the island's schools the first time.
 */
/** Below this zoom a tap on a school dot picks home instead of opening the school. */
const DOT_TAP_ZOOM = 12;

function OverviewLayer({ points, padding, fitKey, fit }: { points: OverviewPoint[] | null; padding: MapPadding; fitKey: string; fit: boolean }) {
  const map = useMap();
  const renderer = useMemo(() => L.canvas({ padding: 0.5, tolerance: 6 }), []);
  const palette = usePalette();
  /** The fitKey the dots were last framed for (null: never framed). */
  const framedFor = useRef<string | null>(null);
  const latestPadding = useRef(padding);
  latestPadding.current = padding;

  useEffect(() => {
    if (!points?.length) return;
    const group = L.featureGroup();
    const r = dotRadius(map.getZoom(), points.length);
    for (const [id, lat, lng, t, name] of points) {
      const m = L.circleMarker([lat, lng], {
        renderer,
        radius: r,
        weight: 1,
        color: palette.outline,
        fillColor: t === 'N' ? palette.national : t === 'P' ? palette.provincial : palette.unspecified,
        fillOpacity: 0.9,
        bubblingMouseEvents: false,
      });
      m.bindTooltip(name, { direction: 'top', offset: [0, -4], className: 'school-tip' });
      m.on('click', (e: L.LeafletMouseEvent) => {
        // Zoomed out, the dots cover the island: a tap means "I live here", not "open this school".
        if (map.getZoom() < DOT_TAP_ZOOM) {
          map.fire('click', { latlng: e.latlng });
          return;
        }
        const popup = L.popup({ maxWidth: 320, autoPanPaddingTopLeft: latestPadding.current.topLeft, autoPanPaddingBottomRight: [24, 24] })
          .setLatLng([lat, lng])
          .setContent('<div class="popup"><p class="popup__note">Loading…</p></div>')
          .openOn(map);
        fetchSchool(id)
          .then((s) => popup.setContent(overviewPopupHtml(s)))
          .catch(() => popup.setContent('<div class="popup"><p class="popup__note">Could not load this school. Try again.</p></div>'));
      });
      group.addLayer(m);
    }
    group.addTo(map);
    let stopFit = () => {};
    // Frame the dots the first time, and when the district filter changes (not on other filters).
    if (fit && framedFor.current !== fitKey && points.length) {
      framedFor.current = fitKey;
      const bounds = group.getBounds();
      stopFit = whenSized(map, () => map.fitBounds(bounds, { ...safePadding(map.getSize(), latestPadding.current), animate: false }));
    }
    const onZoom = () => {
      const rr = dotRadius(map.getZoom(), points.length);
      group.eachLayer((l) => (l as L.CircleMarker).setRadius(rr));
    };
    map.on('zoomend', onZoom);
    return () => {
      stopFit();
      map.off('zoomend', onZoom);
      map.closePopup();
      group.remove();
    };
  }, [points, map, renderer, palette, fitKey, fit]);

  return null;
}
