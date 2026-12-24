import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Gender, MediumFilter, SchoolTypeFilter } from '../../shared/types';
import { MAX_RADIUS_KM, MIN_RADIUS_KM, RADIUS_PRESETS_KM } from '../../shared/constants';
import { formatRadius, spanLabel } from '../../shared/format';
import { DEFAULT_FILTERS, isValidRadius, type Filters } from '../hooks/useSchoolSearch';
import { ChevronDown, CirclesIcon, CloseIcon } from './icons';

interface Props {
  filters: Filters;
  onChange: (f: Filters, opts?: { refit?: boolean }) => void;
  districts: string[];
  yearSpans: string[];
}

const GENDER_LABEL: Record<Gender, string> = { Boys: 'For boys', Girls: 'For girls', Mixed: 'Mixed only' };

/** Anything other than the defaults, a chosen distance included ("Any distance" is the default). */
export const hasActiveFilters = (f: Filters) =>
  f.radiusKm !== null ||
  f.medium !== '' || f.gender !== '' || f.schoolType !== 'Both' || f.district !== '' || f.grade1 || f.yearSpan !== '';

/** Google-Maps-style filter chips; each opens a small menu. */
export function FilterChips({ filters, onChange, districts, yearSpans }: Props) {
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => onChange({ ...filters, [k]: v });
  const spanValue = filters.grade1 ? 'from1' : filters.yearSpan;
  const row = useRef<HTMLDivElement>(null);
  useScrollFades(row);

  return (
    <div ref={row} className="chips" role="toolbar" aria-label="Filters">
      <ChipMenu label={formatRadius(filters.radiusKm)} icon={<CirclesIcon size={16} />} active title="Distance from home">
        {() => <RadiusMenu value={filters.radiusKm} onChange={(km, refit) => onChange({ ...filters, radiusKm: km }, { refit })} />}
      </ChipMenu>

      <ChipMenu label={filters.medium ? (filters.medium === 'Both' ? 'Sinhala & Tamil' : filters.medium) : 'Medium'} active={!!filters.medium} title="Language medium">
        {(close) => (
          <OptionList<MediumFilter | ''>
            value={filters.medium}
            onPick={(v) => (set('medium', v), close())}
            options={[
              { value: '', label: 'Any medium' },
              { value: 'Sinhala', label: 'Sinhala', hint: 'Includes bilingual schools' },
              { value: 'Tamil', label: 'Tamil', hint: 'Includes bilingual schools' },
              { value: 'Both', label: 'Sinhala and Tamil', hint: 'Schools teaching in both' },
            ]}
          />
        )}
      </ChipMenu>

      <ChipMenu label={filters.gender ? GENDER_LABEL[filters.gender] : 'Boys / girls'} active={!!filters.gender} title="School for">
        {(close) => (
          <OptionList<Gender | ''>
            value={filters.gender}
            onPick={(v) => (set('gender', v), close())}
            options={[
              { value: '', label: 'Any school' },
              { value: 'Boys', label: 'For boys', hint: "Boys' and mixed schools" },
              { value: 'Girls', label: 'For girls', hint: "Girls' and mixed schools" },
              { value: 'Mixed', label: 'Mixed only' },
            ]}
          />
        )}
      </ChipMenu>

      <ChipMenu label={filters.schoolType !== 'Both' ? filters.schoolType : 'Type'} active={filters.schoolType !== 'Both'} title="School type">
        {(close) => (
          <OptionList<SchoolTypeFilter>
            value={filters.schoolType}
            onPick={(v) => (set('schoolType', v), close())}
            options={[
              { value: 'Both', label: 'National and Provincial' },
              { value: 'National', label: 'National' },
              { value: 'Provincial', label: 'Provincial' },
            ]}
          />
        )}
      </ChipMenu>

      {yearSpans.length > 0 && (
        <ChipMenu
          label={filters.grade1 ? 'Has Grade 1' : filters.yearSpan ? spanLabel(filters.yearSpan) : 'Year span'}
          active={!!spanValue}
          title="Year span"
        >
          {(close) => (
            <OptionList<string>
              value={spanValue}
              onPick={(v) => (onChange({ ...filters, grade1: v === 'from1', yearSpan: v === 'from1' ? '' : v }), close())}
              options={[
                { value: '', label: 'Any year span' },
                ...(yearSpans.some((s) => s.startsWith('1-')) ? [{ value: 'from1', label: 'Has Grade 1', hint: 'Any span starting at Grade 1' }] : []),
                ...yearSpans.map((s) => ({ value: s, label: spanLabel(s), hint: s.startsWith('1-') ? undefined : 'No Grade 1 intake' })),
              ]}
            />
          )}
        </ChipMenu>
      )}

      {districts.length > 1 && (
        <ChipMenu label={filters.district || 'District'} active={!!filters.district} title="District">
          {(close) => (
            <OptionList<string>
              value={filters.district}
              onPick={(v) => (set('district', v), close())}
              options={[{ value: '', label: 'All districts' }, ...districts.map((d) => ({ value: d, label: d }))]}
            />
          )}
        </ChipMenu>
      )}

      {hasActiveFilters(filters) && (
        <button type="button" className="chip chip--clear" onClick={() => onChange({ ...DEFAULT_FILTERS, radiusKm: null })}>
          <CloseIcon size={16} />
          Clear filters
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ menus */

function ChipMenu({
  label,
  title,
  active,
  icon,
  children,
}: {
  label: string;
  title: string;
  active: boolean;
  icon?: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  const close = () => {
    setOpen(false);
    btn.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const w = menu.current?.offsetWidth ?? 280;
    setPos({ top: r.bottom + 8, left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) });
    menu.current?.querySelector<HTMLElement>('input:checked, input, button')?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    const onResize = () => setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`chip${active ? ' is-active' : ''}${open ? ' is-open' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${title}: ${label}`}
        onClick={() => setOpen((o) => !o)}
      >
        {icon}
        <span>{label}</span>
        <ChevronDown size={16} />
      </button>
      {open &&
        createPortal(
          <div ref={menu} id={id} role="dialog" aria-label={title} className="menu" style={{ top: pos.top, left: pos.left }}>
            <p className="menu__title">{title}</p>
            {children(close)}
          </div>,
          document.body,
        )}
    </>
  );
}

function OptionList<T extends string>({
  options,
  value,
  onPick,
}: {
  options: { value: T; label: string; hint?: string }[];
  value: T;
  onPick: (v: T) => void;
}) {
  const name = useId();
  return (
    <div className="options" role="radiogroup">
      {options.map((o) => (
        <label key={o.value || 'any'} className={`option${o.value === value ? ' is-checked' : ''}`}>
          <input
            type="radio"
            name={name}
            checked={o.value === value}
            onChange={() => onPick(o.value)}
            onClick={() => o.value === value && onPick(o.value)}
          />
          <span className="option__text">
            {o.label}
            {o.hint && <span className="option__hint">{o.hint}</span>}
          </span>
          <span className="option__check" aria-hidden="true" />
        </label>
      ))}
    </div>
  );
}

/** Presets, a slider and a custom value. Changes apply immediately. */
function RadiusMenu({ value, onChange }: { value: number | null; onChange: (km: number | null, refit: boolean) => void }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  useEffect(() => setText(value === null ? '' : String(value)), [value]);

  return (
    <div className="radius-menu">
      <div className="radius-menu__presets">
        {RADIUS_PRESETS_KM.map((km) => (
          <button key={km} type="button" className={`pill${value === km ? ' is-active' : ''}`} aria-pressed={value === km} onClick={() => onChange(km, true)}>
            {km} km
          </button>
        ))}
        <button type="button" className={`pill${value === null ? ' is-active' : ''}`} aria-pressed={value === null} onClick={() => onChange(null, true)}>
          Any distance
        </button>
      </div>
      <label className="radius-menu__slider">
        <span className="visually-hidden">Distance in kilometres</span>
        <input
          type="range"
          min={0.5}
          max={25}
          step={0.1}
          value={Math.min(25, value ?? 25)}
          onChange={(e) => onChange(Number(e.target.value), false)}
          onPointerUp={() => onChange(value, true)}
          onKeyUp={() => onChange(value, true)}
        />
      </label>
      <div className="radius-menu__custom">
        <label htmlFor={`${id}-km`}>Exact distance</label>
        <input
          id={`${id}-km`}
          type="number"
          inputMode="decimal"
          min={MIN_RADIUS_KM}
          max={MAX_RADIUS_KM}
          step={0.1}
          value={text}
          aria-invalid={!!error}
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value);
            if (e.target.value !== '' && isValidRadius(n)) {
              setError(null);
              onChange(n, true);
            } else setError(`Enter ${MIN_RADIUS_KM}–${MAX_RADIUS_KM} km`);
          }}
        />
        <span>km</span>
      </div>
      {error && (
        <p className="menu__error" role="alert">
          {error}
        </p>
      )}
      <p className="menu__tip">Tip: drag any point on the circle's edge to resize it on the map.</p>
    </div>
  );
}

/** Fade the ends of a sideways-scrolling row when more chips are hidden that way. */
function useScrollFades(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      el.classList.toggle('more-left', el.scrollLeft > 2);
      el.classList.toggle('more-right', el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    for (const c of el.children) ro.observe(c);
    const mo = new MutationObserver(() => {
      for (const c of el.children) ro.observe(c);
      update();
    });
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    return () => {
      el.removeEventListener('scroll', update);
      ro.disconnect();
      mo.disconnect();
    };
  }, [ref]);
}
