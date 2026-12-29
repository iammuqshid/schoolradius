import { BRAND } from '../../shared/brand';
import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { GeocodeResult, LatLng } from '../../shared/types';
import { isInSriLanka } from '../../shared/geo';
import { buildPlaceIndex, suggest, type PlaceIndex, type Suggestion } from '../../shared/places';
import { ApiRequestError, geocode, loadIndex, suggestAddresses } from '../api';
import { CONFIG } from '../config';
import { useMediaQuery } from '../hooks/useMedia';
import { CloseIcon, LocateIcon, MapAreaIcon, PinIcon, SchoolIcon, SearchIcon } from './icons';

export interface HomeLocation extends LatLng {
  label: string | null;
}

/** One row in the suggestion list. */
interface Option {
  key: string;
  kind: Suggestion['kind'] | 'address' | 'search';
  title: string;
  detail: string;
  lat?: number;
  lng?: number;
}

let placeIndex: Promise<PlaceIndex> | null = null;
const getPlaceIndex = () => (placeIndex ??= loadIndex().then((idx) => buildPlaceIndex(idx.schools)));

const splitLabel = (label: string) => {
  const [first, ...rest] = label.split(',');
  return { title: first.trim(), detail: rest.join(',').trim() };
};

/**
 * Floating search box. As you type it suggests places (towns, villages, districts) and schools
 * from the app's own data instantly, plus street addresses when an autocomplete provider is
 * configured. Enter searches all addresses. You can also use the device's location.
 */
/** Lets other parts of the app start a search or ask for the device location. */
export interface SearchControls {
  focus: () => void;
  locate: () => void;
}

export function SearchBar({
  onChoose,
  controls,
}: {
  /** how: 'locate' when the home came from the device's location, else 'search'. */
  onChoose: (home: HomeLocation, how: 'search' | 'locate') => void;
  controls?: React.Ref<SearchControls>;
}) {
  // Phones: shorter hint so it fits beside the logo and the light/dark switch.
  const narrow = useMediaQuery('(max-width: 760px)');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [places, setPlaces] = useState<PlaceIndex | null>(null);
  const [addresses, setAddresses] = useState<GeocodeResult[]>([]);
  const [searched, setSearched] = useState<GeocodeResult[] | null>(null);
  const [busy, setBusy] = useState<'search' | 'gps' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const suggestAbort = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const listId = `${id}-list`;

  useEffect(
    () => () => {
      abort.current?.abort();
      suggestAbort.current?.abort();
    },
    [],
  );

  // Build the place list the first time the box is used (the school data is already loading).
  const warm = () => {
    if (!places) getPlaceIndex().then(setPlaces, () => {});
  };

  const local = useMemo(() => (places ? suggest(places, q, 8) : []), [places, q]);

  // Address suggestions from the provider (only if configured), after a short pause in typing.
  useEffect(() => {
    setAddresses([]);
    if (!CONFIG.geocoder.autocompleteUrl || q.trim().length < 3) return;
    const t = setTimeout(() => {
      suggestAbort.current?.abort();
      suggestAbort.current = new AbortController();
      suggestAddresses(q, suggestAbort.current.signal).then(setAddresses, () => {});
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const options: Option[] = useMemo(() => {
    if (searched) {
      return searched.map((r, i) => ({ key: `g${i}`, kind: 'address' as const, ...splitLabel(r.label), lat: r.lat, lng: r.lng }));
    }
    const out: Option[] = local.map((s) => ({
      key: `${s.kind}${s.schoolId ?? ''}${s.name}${s.lat}`,
      kind: s.kind,
      title: s.name,
      detail: s.detail,
      lat: s.lat,
      lng: s.lng,
    }));
    for (const [i, r] of addresses.entries()) out.push({ key: `a${i}`, kind: 'address', ...splitLabel(r.label), lat: r.lat, lng: r.lng });
    if (q.trim().length >= 3) out.push({ key: 'search', kind: 'search', title: `Search all addresses for “${q.trim()}”`, detail: 'Press Enter' });
    return out;
  }, [searched, local, addresses, q]);

  useEffect(() => setActive(-1), [options.length, q]);

  async function runSearch() {
    const text = q.trim();
    if (text.length < 3) {
      setMessage('Type at least 3 characters, e.g. "Nugegoda" or a street name.');
      setOpen(true);
      return;
    }
    abort.current?.abort();
    abort.current = new AbortController();
    setBusy('search');
    setMessage(null);
    setSearched(null);
    setOpen(true);
    try {
      const r = await geocode(text, abort.current.signal);
      setSearched(r);
      if (r.length === 0) setMessage(`No addresses found for "${text}". Try a town or village name, or tap the map.`);
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      setMessage(err instanceof ApiRequestError ? err.message : 'Address search failed. Tap the map instead.');
    } finally {
      setBusy(null);
    }
  }

  function choose(o: Option) {
    if (o.kind === 'search') {
      void runSearch();
      return;
    }
    onChoose({ lat: o.lat!, lng: o.lng!, label: o.title }, 'search');
    setQ('');
    setSearched(null);
    setMessage(null);
    setOpen(false);
    input.current?.blur();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!options.length) return;
      e.preventDefault();
      setOpen(true);
      setActive((a) => (e.key === 'ArrowDown' ? (a + 1) % options.length : a <= 0 ? options.length - 1 : a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && active >= 0 && options[active]) choose(options[active]);
      else void runSearch();
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    }
  }

  function useMyLocation() {
    if (!('geolocation' in navigator)) {
      setMessage('This browser cannot share your location. Search or tap the map instead.');
      setOpen(true);
      return;
    }
    setBusy('gps');
    setMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusy(null);
        const { latitude: lat, longitude: lng } = pos.coords;
        if (!isInSriLanka(lat, lng)) {
          setMessage('Your current location is outside Sri Lanka. Search or tap the map instead.');
          setOpen(true);
          return;
        }
        onChoose({ lat, lng, label: 'your current location' }, 'locate');
      },
      (err) => {
        setBusy(null);
        setMessage(
          err.code === err.PERMISSION_DENIED
            ? 'Location access is off. Search for your address or tap the map instead.'
            : 'Could not get your location. Search for your address or tap the map instead.',
        );
        setOpen(true);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  const showList = open && (options.length > 0 || !!message);
  const optId = (i: number) => `${id}-opt-${i}`;
  const heading = (i: number): string | null => {
    const k = options[i].kind;
    const prev = i > 0 ? options[i - 1].kind : null;
    const group = (x: Option['kind'] | null) => (x === 'place' || x === 'district' ? 'Places' : x === 'school' ? 'Schools' : x === 'address' ? 'Addresses' : x);
    return group(k) !== group(prev) && k !== 'search' ? group(k) : null;
  };
  const icon = (k: Option['kind']) =>
    k === 'school' ? <SchoolIcon size={18} /> : k === 'district' ? <MapAreaIcon size={18} /> : k === 'search' ? <SearchIcon size={18} /> : <PinIcon size={18} />;
  const showsAddresses = !!searched || addresses.length > 0;

  useImperativeHandle(controls, () => ({ focus: () => input.current?.focus(), locate: () => useMyLocation() }));

  return (
    <div className="searchbar">
      <form
        className="searchbar__box"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch();
        }}
      >
        <a className="searchbar__logo" href="/" title={`${BRAND.name} home`} aria-label={`${BRAND.name} home`}>
          <img src="/favicon.svg" alt="" width={32} height={32} />
        </a>
        <span className="searchbar__divider searchbar__divider--logo" aria-hidden="true" />
        <span className="searchbar__icon" aria-hidden="true">
          {busy === 'search' ? <span className="spinner" /> : <SearchIcon />}
        </span>
        <label className="visually-hidden" htmlFor={`${id}-q`}>
          Search for your home: a town, village, school or address
        </label>
        <input
          ref={input}
          id={`${id}-q`}
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={showList && active >= 0 ? optId(active) : undefined}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSearched(null);
            setMessage(null);
            setOpen(true);
            warm();
          }}
          onFocus={() => {
            warm();
            setOpen(true);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
          placeholder={narrow ? 'Town, school or address' : 'Search a town, school or address'}
          autoComplete="off"
          enterKeyHint="search"
        />
        {q && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Clear search"
            onClick={() => {
              setQ('');
              setSearched(null);
              setMessage(null);
              input.current?.focus();
            }}
          >
            <CloseIcon size={18} />
          </button>
        )}
        <span className="searchbar__divider" aria-hidden="true" />
        <button
          type="button"
          className="icon-btn icon-btn--accent"
          onClick={useMyLocation}
          disabled={busy !== null}
          aria-label="Use my current location"
          title="Use my current location"
        >
          {busy === 'gps' ? <span className="spinner" /> : <LocateIcon />}
        </button>
      </form>

      {showList && (
        <div className="searchbar__drop">
          {options.length > 0 && (
            <ul id={listId} role="listbox" aria-label="Suggestions">
              {options.map((o, i) => (
                <li key={o.key} role="presentation">
                  {heading(i) && (
                    <span className="searchbar__group" aria-hidden="true">
                      {heading(i)}
                    </span>
                  )}
                  <div
                    id={optId(i)}
                    role="option"
                    aria-selected={i === active}
                    className={`searchbar__opt${i === active ? ' is-active' : ''}${o.kind === 'search' ? ' searchbar__opt--search' : ''}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(o)}
                    onMouseMove={() => i !== active && setActive(i)}
                  >
                    {icon(o.kind)}
                    <span>
                      <strong>{o.title}</strong>
                      {o.detail && <span className="muted">{o.detail}</span>}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {message && (
            <p className="searchbar__msg" role="status">
              {message}
            </p>
          )}
          {showsAddresses && (
            <p className="searchbar__credit">
              <a href={CONFIG.geocoder.credit.href} target="_blank" rel="noopener">
                {CONFIG.geocoder.credit.text}
              </a>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
