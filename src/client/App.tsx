import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LatLng, MetaResponse } from '../shared/types';
import { formatRadius, mediumLabel, spanLabel } from '../shared/format';
import { fetchMeta, loadIndex } from './api';
import { haversineKm, isInSriLanka } from '../shared/geo';
import { PICK_RADIUS_KM } from '../shared/constants';
import { DEFAULT_FILTERS, isValidRadius, useSchoolSearch, type Filters } from './hooks/useSchoolSearch';
import { useCloserSchools } from './hooks/useCloserSchools';
import { useMediaQuery, useViewportHeight } from './hooks/useMedia';
import { useOverview } from './hooks/useOverview';
import { buildUrlSearch, parseUrlState } from './urlState';
import { MapErrorBoundary } from './components/MapErrorBoundary';
import { ThemeToggle } from './components/ThemeToggle';
import { MapView, type MapCircle, type MapPadding } from './components/MapView';
import { SearchBar, type HomeLocation, type SearchControls } from './components/SearchBar';
import { LocateIcon, SearchIcon } from './components/icons';
import { FilterChips, hasActiveFilters } from './components/FilterChips';
import { ResultsPanel, type SheetSnap } from './components/ResultsPanel';

/** The non-radius filters in words, or null when none are set. */
function filterText(f: Filters): string | null {
  const parts: string[] = [];
  if (f.medium) parts.push(f.medium === 'Both' ? 'Sinhala & Tamil' : `${mediumLabel([f.medium])} medium`);
  if (f.gender) parts.push(f.gender === 'Mixed' ? 'mixed only' : `for ${f.gender.toLowerCase()} (incl. mixed)`);
  if (f.schoolType !== 'Both') parts.push(f.schoolType);
  if (f.district) parts.push(f.district);
  if (f.grade1) parts.push('has Grade 1');
  if (f.yearSpan) parts.push(spanLabel(f.yearSpan));
  return parts.length ? parts.join(', ') : null;
}

const LIST_PAGE = 100;
const DESKTOP_PANEL_RIGHT = 16 + 400; // left offset + width of the floating results card

export default function App() {
  // Restore the view from the page address (refresh, bookmark or shared link).
  const [initial] = useState(() => parseUrlState(window.location.search));
  const [home, setHome] = useState<HomeLocation | null>(initial.home);
  const [filters, setFilters] = useState<Filters>({ ...DEFAULT_FILTERS, ...initial.filters });
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [metaError, setMetaError] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [focusToken, setFocusToken] = useState(0); // list → map
  const [scrollToken, setScrollToken] = useState(0); // map → list
  const [closerTargetId, setCloserTargetId] = useState<number | null>(initial.home ? initial.closerId : null);
  const [fitNonce, setFitNonce] = useState(0);
  const isMobile = useMediaQuery('(max-width: 760px)');
  const vh = useViewportHeight();
  const [snap, setSnap] = useState<SheetSnap>(initial.home ? 'half' : 'peek');

  const location: LatLng | null = useMemo(() => (home ? { lat: home.lat, lng: home.lng } : null), [home]);
  const search = useSchoolSearch(location, filters);
  const closer = useCloserSchools(closerTargetId, location, filters);
  const overview = useOverview(filters);
  const inCloser = closerTargetId !== null;
  const closerData = inCloser ? closer.data : null;

  const summaryRef = useRef<HTMLElement>(null);
  const searchControls = useRef<SearchControls>(null);
  const closerHeadingRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchMeta(ctrl.signal)
      .then(setMeta)
      .catch((e) => {
        if (e.name !== 'AbortError') setMetaError(true);
      });
    return () => ctrl.abort();
  }, []);

  // Lift the splash screen once the school map has data (or failed to load: the app shows the error).
  useEffect(() => {
    if (overview.points || overview.error || metaError) (window as unknown as { hideSplash?: () => void }).hideSplash?.();
  }, [overview.points, overview.error, metaError]);

  // Keep the page address in step with what is on screen (no extra history entries).
  useEffect(() => {
    const s = buildUrlSearch({ home, filters, closerId: closerTargetId, searched: !!home });
    if (s !== window.location.search) window.history.replaceState(null, '', `${window.location.pathname}${s}`);
  }, [home, filters, closerTargetId]);

  // Results list paging: long lists (e.g. "Any distance", the whole island) show 100 at a time.
  const [listLimit, setListLimit] = useState(LIST_PAGE);
  useEffect(() => setListLimit(LIST_PAGE), [search.data]);
  const anyDistance = filters.radiusKm === null;
  // A distance picked before a home: clear the map and ask for the location first.
  const needsHome = !home && !anyDistance;

  // What the map shows: the radius results, or the schools closer than the compared one. With no
  // distance limit, every matching school is a dot (overview layer) and the listed ones get markers.
  const mapSchools = inCloser && closerData ? closerData.results : (search.data?.results ?? []).slice(0, anyDistance ? listLimit : undefined);
  const target = inCloser ? (closerData?.target ?? null) : null;

  // Drop a selection that is no longer shown.
  useEffect(() => {
    if (selectedId === null) return;
    if (!mapSchools.some((r) => r.id === selectedId) && target?.id !== selectedId) setSelectedId(null);
  }, [mapSchools, target, selectedId]);

  // ---------------------------------------------------------------- actions
  const changeHome = useCallback(
    (h: HomeLocation) => {
      setHome(h);
      setFitNonce((n) => n + 1);
      if (isMobile) setSnap((s) => (s === 'peek' ? 'half' : s));
    },
    [isMobile],
  );
  // Picking home by a map tap or "Use my current location" with no distance chosen starts at 5 km;
  // a distance the user already chose is kept. Search results keep "Any distance".
  const startAtPickRadius = useCallback(() => setFilters((f) => (f.radiusKm === null ? { ...f, radiusKm: PICK_RADIUS_KM } : f)), []);
  const chooseFromSearchBar = useCallback(
    (h: HomeLocation, how: 'search' | 'locate') => {
      if (how === 'locate') startAtPickRadius();
      changeHome(h);
    },
    [changeHome, startAtPickRadius],
  );
  // A tap/drag on the map must land in Sri Lanka, near where schools are (not out at sea).
  const [mapNotice, setMapNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!mapNotice) return;
    const t = setTimeout(() => setMapNotice(null), 4000);
    return () => clearTimeout(t);
  }, [mapNotice]);
  const pickOnMap = useCallback(
    async (p: LatLng, how: 'tap' | 'drag') => {
      let onLand = isInSriLanka(p.lat, p.lng);
      if (onLand) {
        try {
          onLand = (await loadIndex()).near(p, 25).some((s) => haversineKm(p, { lat: s.latitude!, lng: s.longitude! }) <= 25);
        } catch {
          /* school list unavailable: accept the spot */
        }
      }
      if (!onLand) {
        setMapNotice('That spot is outside Sri Lanka or out at sea. Tap where you live on the island.');
        return false;
      }
      setMapNotice(null);
      // A tap on the map with no distance chosen starts at 5 km (a chosen distance is kept).
      if (how === 'tap') startAtPickRadius();
      changeHome({ ...p, label: null });
      return true;
    },
    [changeHome, startAtPickRadius],
  );

  const changeFilters = useCallback((f: Filters, opts?: { refit?: boolean }) => {
    setFilters(f);
    if (opts?.refit) setFitNonce((n) => n + 1);
  }, []);
  // Dragging the circle: live radius, no re-framing (the map must not move under the finger).
  const dragRadius = useCallback((km: number) => setFilters((f) => (f.radiusKm === km ? f : { ...f, radiusKm: km })), []);

  const selectFromMap = useCallback(
    (id: number) => {
      setSelectedId(id);
      setScrollToken((t) => t + 1);
      if (isMobile) setSnap((s) => (s === 'peek' ? 'half' : s));
    },
    [isMobile],
  );
  const selectFromList = useCallback(
    (id: number) => {
      setSelectedId(id);
      setFocusToken((t) => t + 1);
      if (isMobile) setSnap('half');
    },
    [isMobile],
  );
  const deselect = useCallback((id: number) => setSelectedId((cur) => (cur === id ? null : cur)), []);

  const showCloser = useCallback(
    (id: number) => {
      setCloserTargetId(id);
      setSelectedId(null);
      if (isMobile) setSnap('half');
    },
    [isMobile],
  );
  const leaveCloser = () => {
    const id = closerTargetId;
    setCloserTargetId(null);
    setSelectedId(id);
    setFitNonce((n) => n + 1);
    requestAnimationFrame(() => summaryRef.current?.focus({ preventScroll: true }));
  };

  // Comparison loaded: move keyboard focus to its headline (the map re-frames via fitKey).
  const closerShownFor = closerData?.target.id;
  useEffect(() => {
    if (closerShownFor === undefined) return;
    requestAnimationFrame(() => closerHeadingRef.current?.focus({ preventScroll: true }));
  }, [closerShownFor]);

  // ------------------------------------------------------------- map setup
  const circle: MapCircle | null = useMemo(() => {
    if (!location) return null;
    if (inCloser && closerData) return { center: location, radiusKm: closerData.query.radiusKm, mode: 'closer' };
    if (filters.radiusKm === null || !isValidRadius(filters.radiusKm)) return null;
    return { center: location, radiusKm: filters.radiusKm, mode: 'search' };
  }, [location, inCloser, closerData, filters.radiusKm]);

  const sheetHeights = useMemo(() => ({ peek: 132, half: Math.round(vh * 0.48), full: Math.max(300, vh - 138) }), [vh]);
  const padding: MapPadding = isMobile
    ? { topLeft: [16, 132], bottomRight: [16, sheetHeights[snap] + 16] }
    : { topLeft: [DESKTOP_PANEL_RIGHT + 24, 84], bottomRight: [64, 32] };

  // With no distance limit there is no circle to frame, so frame home and its 10 nearest schools
  // (once the results for this home are in).
  const nearFrameKm = useMemo(() => {
    if (!location || circle) return null;
    const d = search.data;
    if (!d || d.query.location.lat !== location.lat || d.query.location.lng !== location.lng) return null;
    const r = d.results;
    return r.length ? Math.max(1, r[Math.min(9, r.length - 1)].distanceKm * 1.1) : 5;
  }, [location, circle, search.data]);
  const frame: MapCircle | null = circle ?? (location && nearFrameKm ? { center: location, radiusKm: nearFrameKm, mode: 'search' } : null);

  const fitKey = location ? `${location.lat},${location.lng}|${fitNonce}|${closerShownFor ?? ''}|${isMobile ? snap : 'd'}|${frame ? 'f' : 'w'}` : '';
  const loading = search.status === 'loading' || (inCloser && closer.status === 'loading');
  const districts = meta?.districts ?? [];

  return (
    <div
      className={`app${isMobile ? ' is-mobile' : ''}`}
      style={isMobile ? ({ '--sheet-h': `${sheetHeights[snap]}px` } as React.CSSProperties) : undefined}
    >
      <header className="topbar">
        <SearchBar onChoose={chooseFromSearchBar} controls={searchControls} />
        <FilterChips filters={filters} onChange={changeFilters} districts={districts} yearSpans={meta?.yearSpans.map((y) => y.span) ?? []} />
        <ThemeToggle />
      </header>

      <ResultsPanel
        home={home}
        meta={meta}
        metaError={metaError}
        search={{ data: search.data, status: search.status, error: search.error, retry: search.retry, radiusValid: isValidRadius(filters.radiusKm) }}
        closer={{ active: inCloser, data: closerData, status: closer.status, error: closer.error, onBack: leaveCloser, headingRef: closerHeadingRef }}
        filterText={filterText(filters)}
        needsHomeKm={needsHome ? filters.radiusKm : null}
        overviewCount={overview.points?.length ?? null}
        hasFilters={hasActiveFilters(filters)}
        onWiden={(km) => changeFilters({ ...filters, radiusKm: km }, { refit: true })}
        onClearFilters={() => changeFilters({ ...DEFAULT_FILTERS, radiusKm: null })}
        listLimit={listLimit}
        onShowMore={() => setListLimit((n) => n + LIST_PAGE)}
        selectedId={selectedId}
        onSelect={selectFromList}
        onShowCloser={showCloser}
        scrollToken={scrollToken}
        summaryRef={summaryRef}
        isMobile={isMobile}
        snap={snap}
        onSnap={setSnap}
        sheetHeights={sheetHeights}
      />

      <main className="map-area" aria-label="Map">
        <MapErrorBoundary>
          <MapView
            home={location}
            onPickHome={pickOnMap}
            circle={circle}
            onRadiusDrag={dragRadius}
            schools={mapSchools}
            target={target}
            selectedId={selectedId}
            onSelect={selectFromMap}
            onDeselect={deselect}
            onShowCloser={showCloser}
            focusToken={focusToken}
            fitKey={fitKey}
            padding={padding}
            layoutToken={`${isMobile}|${snap}`}
            overview={needsHome ? null : !home || (anyDistance && !inCloser) ? overview.points : null}
            overviewFitKey={overview.district}
            overviewFit={!home || !!filters.district}
            frame={frame}
          />
        </MapErrorBoundary>
        {loading && <div className="map-progress" role="progressbar" aria-label="Updating results" />}
        {needsHome && (
          <div className="map-ask" role="status">
            <p className="map-ask__title">Set your location to see schools within {formatRadius(filters.radiusKm)}</p>
            <p className="map-ask__text">Tap the map where you live, or:</p>
            <div className="map-ask__actions">
              <button type="button" className="btn btn--dark" onClick={() => searchControls.current?.locate()}>
                <LocateIcon size={18} />
                Use my current location
              </button>
              <button type="button" className="btn" onClick={() => searchControls.current?.focus()}>
                <SearchIcon size={18} />
                Search an address
              </button>
            </div>
          </div>
        )}
        {mapNotice ? (
          <p className="map-hint map-hint--warn" role="alert">
            {mapNotice}
          </p>
        ) : (
          !home && !needsHome && <p className="map-hint">Tap the map where you live</p>
        )}
        {circle?.mode === 'search' && !isMobile && (
          <p className="map-badge">
            <strong>{formatRadius(circle.radiusKm)}</strong> radius · drag the circle's edge to resize
          </p>
        )}
      </main>
    </div>
  );
}
