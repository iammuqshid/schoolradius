import { useRef } from 'react';
import { BRAND } from '../../shared/brand';
import type { CloserResponse, MetaResponse, SearchResponse } from '../../shared/types';
import { formatRadius } from '../../shared/format';
import type { HomeLocation } from './SearchBar';
import { SearchSummary } from './SearchSummary';
import { CloserSummary } from './CloserSummary';
import { ResultsList } from './ResultsList';
import { AlertIcon, CirclesIcon, FilterIcon, HomeIcon, LocateIcon } from './icons';

export type SheetSnap = 'peek' | 'half' | 'full';

interface Props {
  home: HomeLocation | null;
  meta: MetaResponse | null;
  metaError: boolean;
  search: { data: SearchResponse | null; status: string; error: string | null; retry: () => void; radiusValid: boolean };
  closer: {
    active: boolean;
    data: CloserResponse | null;
    status: string;
    error: string | null;
    onBack: () => void;
    headingRef: React.Ref<HTMLElement>;
  };
  filterText: string | null;
  /** Distance picked before a home was set (asks for the location); null otherwise. */
  needsHomeKm: number | null;
  /** How many results to list (long lists are paged). */
  listLimit: number;
  onShowMore: () => void;
  /** Schools shown on the overview map (with the filters), or null while loading. */
  overviewCount: number | null;
  hasFilters: boolean;
  onWiden: (km: number) => void;
  onClearFilters: () => void;
  selectedId: number | null;
  onSelect: (id: number) => void;
  onShowCloser: (id: number) => void;
  scrollToken: number;
  summaryRef: React.Ref<HTMLElement>;
  /** Mobile bottom sheet. */
  isMobile: boolean;
  snap: SheetSnap;
  onSnap: (s: SheetSnap) => void;
  sheetHeights: Record<SheetSnap, number>;
}

/**
 * The results card (desktop) / bottom sheet (mobile): home, headline count,
 * breakdown and the list, or the "closer to home" comparison.
 */
export function ResultsPanel(p: Props) {
  const { search, closer, home } = p;
  const bodyRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null);
  const sheetRef = useRef<HTMLElement>(null);

  // ----- mobile sheet dragging (snap to peek / half / full)
  const onGripDown = (e: React.PointerEvent) => {
    if (!p.isMobile) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, h: p.sheetHeights[p.snap], moved: false };
  };
  const onGripMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !sheetRef.current) return;
    const h = Math.max(p.sheetHeights.peek - 20, Math.min(p.sheetHeights.full + 20, d.h + (d.y - e.clientY)));
    if (Math.abs(d.y - e.clientY) > 4) d.moved = true;
    sheetRef.current.style.height = `${h}px`;
    sheetRef.current.classList.add('is-dragging');
  };
  const onGripUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !sheetRef.current) return;
    sheetRef.current.classList.remove('is-dragging');
    sheetRef.current.style.height = '';
    if (!d.moved) {
      p.onSnap(p.snap === 'peek' ? 'half' : p.snap === 'half' ? 'full' : 'peek');
      return;
    }
    const h = d.h + (d.y - e.clientY);
    const order: SheetSnap[] = ['peek', 'half', 'full'];
    const nearest = order.reduce((best, s) => (Math.abs(p.sheetHeights[s] - h) < Math.abs(p.sheetHeights[best] - h) ? s : best), 'peek');
    p.onSnap(nearest);
  };

  const shownSummary = closer.active ? closer.data?.summary : search.data?.summary;
  const stale = closer.active ? closer.status === 'loading' : search.status === 'loading';

  return (
    <section
      ref={sheetRef}
      className={`panel${p.isMobile ? ` sheet sheet--${p.snap}` : ''}`}
      aria-label="Results"
      style={p.isMobile ? { height: p.sheetHeights[p.snap] } : undefined}
    >
      {p.isMobile && (
        <div className="sheet__grip" onPointerDown={onGripDown} onPointerMove={onGripMove} onPointerUp={onGripUp} onPointerCancel={onGripUp}>
          <button
            type="button"
            className="sheet__handle"
            aria-label={p.snap === 'full' ? 'Show more map' : 'Show more results'}
            onClick={(e) => e.preventDefault()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), p.onSnap(p.snap === 'full' ? 'peek' : 'full'))}
          />
          {shownSummary && p.snap === 'peek' && (
            <p className="sheet__peek" aria-hidden="true">
              {closer.active && closer.data
                ? `${closer.data.summary.total} closer than ${closer.data.target.name}`
                : search.data
                  ? `${search.data.summary.total} ${search.data.summary.total === 1 ? 'school' : 'schools'} ${Number.isFinite(search.data.query.radiusKm) ? `within ${formatRadius(search.data.query.radiusKm)}` : 'in Sri Lanka'}`
                  : ''}
            </p>
          )}
        </div>
      )}

      <div className="panel__body" ref={bodyRef}>
        <h1 className="visually-hidden">{BRAND.name}: {BRAND.tagline.toLowerCase()}</h1>

        {!home && (
          <Onboarding total={p.meta?.totals.searchable ?? null} shown={p.overviewCount} filterText={p.filterText} onClearFilters={p.onClearFilters} needsHome={p.needsHomeKm} />
        )}

        {home && (
          <div className="home-row">
            <span className="home-row__icon" aria-hidden="true">
              <HomeIcon size={18} />
            </span>
            <span className="home-row__text">
              <strong>{capitalise(home.label ?? 'Pinned home')}</strong>
              <span className="muted">Drag the pin or tap the map to move it</span>
            </span>
          </div>
        )}

        {home && !search.radiusValid && (
          <p className="notice notice--warn" role="alert">
            Choose a distance between 0.1 and 50 km.
          </p>
        )}

        {/* ------- errors */}
        {!closer.active && search.status === 'error' && search.error && (
          <div className="notice notice--error" role="alert">
            <AlertIcon size={18} />
            <p>{search.error}</p>
            <button type="button" className="btn btn--small" onClick={search.retry}>
              Try again
            </button>
          </div>
        )}
        {closer.active && closer.status === 'error' && closer.error && (
          <div className="notice notice--error" role="alert">
            <AlertIcon size={18} />
            <p>{closer.error}</p>
            <button type="button" className="btn btn--small" onClick={closer.onBack}>
              Back to all results
            </button>
          </div>
        )}

        {/* ------- first load */}
        {home && !closer.active && !search.data && search.status === 'loading' && <SkeletonList />}
        {closer.active && !closer.data && closer.status === 'loading' && <SkeletonList />}

        {/* ------- closer view */}
        {closer.active && closer.data && (
          <>
            <CloserSummary data={closer.data} filterText={p.filterText} stale={stale} onBack={closer.onBack} headingRef={closer.headingRef} />
            {closer.data.results.length === 0 ? (
              <div className="notice">
                <p>
                  No {p.filterText ? 'schools matching your filters are' : 'other schools are'} closer to your home than {closer.data.target.name}.
                </p>
              </div>
            ) : (
              <ResultsList
                results={closer.data.results}
                selectedId={p.selectedId}
                onSelect={p.onSelect}
                scrollToken={p.scrollToken}
                onShowCloser={p.onShowCloser}
                label={`Schools closer to home than ${closer.data.target.name}, nearest first`}
              />
            )}
          </>
        )}

        {/* ------- radius results */}
        {!closer.active && search.data && (
          <>
            <SearchSummary
              ref={p.summaryRef}
              summary={search.data.summary}
              radiusKm={search.data.query.radiusKm}
              stale={stale}
            />
            {search.data.results.length === 0 ? (
              <EmptyState radiusKm={search.data.query.radiusKm} hasFilters={p.hasFilters} onWiden={p.onWiden} onClear={p.onClearFilters} />
            ) : (
              <>
                <ResultsList
                  results={search.data.results.slice(0, p.listLimit)}
                  selectedId={p.selectedId}
                  onSelect={p.onSelect}
                  scrollToken={p.scrollToken}
                  onShowCloser={p.onShowCloser}
                />
                {search.data.results.length > p.listLimit && (
                  <div className="show-more">
                    <p className="muted">
                      Showing the nearest {p.listLimit.toLocaleString()} of {search.data.results.length.toLocaleString()}.
                    </p>
                    <button type="button" className="btn" onClick={p.onShowMore}>
                      Show {Math.min(100, search.data.results.length - p.listLimit)} more
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}

        <footer className="footnote">
          <p>Distances are straight-line, not travel distance. This tool does not calculate Grade 1 admission marks.</p>
          {p.meta && p.meta.totals.withoutCoordinates > 0 && (
            <p>
              {p.meta.totals.searchable.toLocaleString('en-US')} of {p.meta.totals.schools.toLocaleString('en-US')} schools have a map location; the
              other {p.meta.totals.withoutCoordinates.toLocaleString('en-US')} can't appear in results yet.
            </p>
          )}
          {p.meta && p.meta.totals.schools === 0 && <p>The school list isn't available right now. Please try again later.</p>}
          {p.metaError && <p>School data details couldn't be loaded. Search still works.</p>}
          <nav className="site-links" aria-label="Site">
            <a href="/districts/">All districts</a>
            <a href="/about/">About</a>
            <a href="/privacy/">Privacy</a>
            <a href="/terms/">Terms</a>
            <a href="/contact/">Contact</a>
            <a href={BRAND.repo} rel="noopener">
              GitHub
            </a>
          </nav>
          <p className="site-credits">
            School list: <a href="https://dmb.moe.gov.lk/">Ministry of Education, Sri Lanka</a>. School locations:{' '}
            <a href="https://giga.global/">Giga</a> (UNICEF &amp; ITU), via{' '}
            <a href="https://github.com/mmsalmanfaris/lanka-schools">lanka-schools</a>. Not affiliated with the Ministry of Education.
          </p>
          <p className="site-owner">
            © {new Date().getFullYear()} {BRAND.owner}. {BRAND.name}™ is a trademark of {BRAND.owner}.{' '}
            <a href="/about/#open-source">Code: MIT licence. School data: ODbL.</a>
          </p>
        </footer>
      </div>
    </section>
  );
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Onboarding({
  total,
  shown,
  filterText,
  onClearFilters,
  needsHome,
}: {
  total: number | null;
  shown: number | null;
  filterText: string | null;
  onClearFilters: () => void;
  /** A distance was picked before a home was set: its km, else null. */
  needsHome: number | null;
}) {
  return (
    <div className="onboarding">
      <p className="onboarding__title">Find government schools near your home</p>
      {needsHome && (
        <div className="onboarding__count onboarding__count--filtered" role="status">
          <p>
            <strong>Distance: {formatRadius(needsHome)}.</strong> Set your location to see the schools within it.
          </p>
          <button type="button" className="link-btn" onClick={onClearFilters}>
            Show all schools instead
          </button>
        </div>
      )}
      {!needsHome && !filterText && total !== null && total > 0 && (
        <p className="onboarding__count">
          The map shows all <strong>{total.toLocaleString()}</strong> schools with a known location in Sri Lanka.
        </p>
      )}
      {!needsHome && filterText && shown !== null && (
        <div className="onboarding__count onboarding__count--filtered" role="status">
          {shown > 0 ? (
            <p>
              The map shows <strong>{shown.toLocaleString()}</strong> {shown === 1 ? 'school' : 'schools'}: {filterText}.
            </p>
          ) : (
            <p>
              No schools match these filters: {filterText}.
            </p>
          )}
          <button type="button" className="link-btn" onClick={onClearFilters}>
            Clear filters
          </button>
        </div>
      )}
      <ol className="onboarding__steps">
        <li>
          <span className="onboarding__icon" aria-hidden="true">
            <LocateIcon size={18} />
          </span>
          Search your address, use your location, or tap the map where you live.
        </li>
        <li>
          <span className="onboarding__icon" aria-hidden="true">
            <CirclesIcon size={18} />
          </span>
          Drag any point on the circle's edge to change the distance. Results update as you go.
        </li>
        <li>
          <span className="onboarding__icon" aria-hidden="true">
            <FilterIcon size={18} />
          </span>
          Narrow down with the filters: medium, boys/girls, type and year span.
        </li>
      </ol>
      <a className="onboarding__browse" href="/districts/">
        Browse all schools by district
      </a>
    </div>
  );
}

function EmptyState({ radiusKm, hasFilters, onWiden, onClear }: { radiusKm: number; hasFilters: boolean; onWiden: (km: number) => void; onClear: () => void }) {
  const next = Number.isFinite(radiusKm) ? [1, 2, 3, 5, 10, 15, 25].find((r) => r > radiusKm) : undefined;
  return (
    <div className="notice notice--empty">
      <p>
        <strong>{Number.isFinite(radiusKm) ? `No schools match within ${formatRadius(radiusKm)}.` : 'No schools match these filters.'}</strong>{' '}
        {next ? 'Try a wider distance' : 'Try removing some filters'}
        {next && hasFilters ? ' or fewer filters.' : '.'}
      </p>
      <div className="notice__actions">
        {next && (
          <button type="button" className="btn btn--dark btn--small" onClick={() => onWiden(next)}>
            Search within {next} km
          </button>
        )}
        {hasFilters && (
          <button type="button" className="btn btn--small" onClick={onClear}>
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}

function SkeletonList() {
  return (
    <div className="skeleton" aria-label="Loading schools" role="status">
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton__row">
          <span className="skeleton__dot" />
          <span className="skeleton__lines">
            <span />
            <span />
          </span>
        </div>
      ))}
    </div>
  );
}
