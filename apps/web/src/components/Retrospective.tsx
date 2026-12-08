import { useState } from 'react';
import {
  renameHomeChapter,
  renameTrip,
  setEventChapters,
  setHome,
  setHomeGrouping,
  setTripDates,
  setTripIncluded,
  type BookRetrospective,
  type ChapterSummary,
  type HomeGrouping,
  type RetroHomeOption,
} from '@bookbinder/shared';
import { Select } from './ui.tsx';
import { retroYears } from '../lib/retrospective.ts';

/* R1: the year-in-review wizard step and the review page's trips/chapters panel. */

function Toggle({ name, checked, onChange }: { name: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" className="visually-hidden" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className={`toggle__track${checked ? ' toggle__track--on' : ''}`} aria-hidden="true">
        <span className="toggle__knob" />
      </span>
      <span>{name}</span>
    </label>
  );
}

const GROUPINGS: Array<{ id: HomeGrouping; name: string }> = [
  { id: 'season', name: 'By season' },
  { id: 'month', name: 'By month' },
];

function GroupingSwitch({ value, onChange }: { value: HomeGrouping; onChange: (g: HomeGrouping) => void }) {
  return (
    <div className="seg" role="radiogroup" aria-label="Home chapters">
      {GROUPINGS.map((g) => (
        <button
          key={g.id}
          type="button"
          role="radio"
          aria-checked={value === g.id}
          className={`seg__btn${value === g.id ? ' seg__btn--on' : ''}`}
          onClick={() => value !== g.id && onChange(g.id)}
        >
          {g.name}
        </button>
      ))}
    </div>
  );
}

/* ---------- Wizard step ---------- */

export interface RetroPickerValue {
  year: number;
  keyIds: string[];
  secondaryIds: string[];
  tripScenery: boolean;
  grouping: HomeGrouping;
}

interface Person {
  id: string;
  name: string;
}

function PersonChecks({
  label,
  people,
  checked,
  disabled,
  onToggle,
}: {
  label: string;
  people: readonly Person[];
  checked: ReadonlySet<string>;
  disabled?: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  return (
    <div className="retro-people" role="group" aria-label={label}>
      {people.map((p) => {
        const off = disabled?.has(p.id) ?? false;
        return (
          <label key={p.id} className={`retro-person${checked.has(p.id) ? ' retro-person--on' : ''}${off ? ' retro-person--off' : ''}`}>
            <input type="checkbox" checked={checked.has(p.id)} disabled={off} onChange={() => onToggle(p.id)} />
            <img src={`/api/immich/people/${encodeURIComponent(p.id)}/thumbnail`} alt="" loading="lazy" />
            <span>{p.name}</span>
          </label>
        );
      })}
    </div>
  );
}

const toggleIn = (list: readonly string[], id: string): string[] => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export function RetroPicker({
  people,
  value,
  onChange,
  now,
}: {
  people: readonly Person[];
  value: RetroPickerValue;
  onChange: (v: RetroPickerValue) => void;
  now?: Date;
}) {
  const named = people.filter((p) => p.name.trim());
  const keys = new Set(value.keyIds);
  const onKey = (id: string) => {
    const keyIds = toggleIn(value.keyIds, id);
    onChange({ ...value, keyIds, secondaryIds: value.secondaryIds.filter((s) => !keyIds.includes(s)) });
  };
  return (
    <div className="stack" style={{ gap: 16 }}>
      <label className="stack" style={{ gap: 6 }}>
        <span className="label">Year</span>
        <Select aria-label="Year" value={String(value.year)} onChange={(e) => onChange({ ...value, year: Number(e.target.value) })}>
          {retroYears(now).map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </Select>
      </label>
      <div className="stack" style={{ gap: 6 }}>
        <span className="label">Key people</span>
        <span className="muted small">The book is about them: every chapter favours their photos.</span>
        <PersonChecks label="Key people" people={named} checked={keys} onToggle={onKey} />
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <span className="label">Also in the book</span>
        <span className="muted small">Family and friends: their photos rank above other people, below the key people.</span>
        <PersonChecks
          label="Also in the book"
          people={named}
          checked={new Set(value.secondaryIds)}
          disabled={keys}
          onToggle={(id) => onChange({ ...value, secondaryIds: toggleIn(value.secondaryIds, id) })}
        />
      </div>
      <Toggle name="Landscapes from trips (photos without people)" checked={value.tripScenery} onChange={(v) => onChange({ ...value, tripScenery: v })} />
      <div className="row" style={{ gap: 12 }}>
        <span className="label">Time at home</span>
        <GroupingSwitch value={value.grouping} onChange={(g) => onChange({ ...value, grouping: g })} />
      </div>
    </div>
  );
}

/* ---------- Review panel ---------- */

const placeName = (h: { label: string; country?: string | undefined }): string =>
  h.country && h.country !== h.label ? `${h.label}, ${h.country}` : h.label;

/** The detected home, or a select among the gathered places once the server listed them. */
function HomePicker({ retrospective, onPick }: { retrospective: BookRetrospective; onPick: (o: RetroHomeOption | undefined) => void }) {
  const home = retrospective.home;
  const same = (o: RetroHomeOption) => home !== undefined && o.lat === home.lat && o.lon === home.lon;
  if (!retrospective.homeOptions?.length) return home ? <div className="muted small">Home: {placeName(home)}</div> : null;
  const options = [...retrospective.homeOptions];
  if (home && !options.some(same)) options.unshift({ lat: home.lat, lon: home.lon, label: home.label, country: home.country, days: home.days });
  return (
    <label className="stack" style={{ gap: 6 }}>
      <span className="label">Home</span>
      <Select
        aria-label="Home"
        value={String(Math.max(0, options.findIndex(same)))}
        onChange={(e) => onPick(e.target.value === 'auto' ? undefined : options[Number(e.target.value)])}
      >
        {options.map((o, i) => (
          <option key={`${o.lat},${o.lon}`} value={i}>
            {placeName(o)} · {o.days} {o.days === 1 ? 'day' : 'days'}
          </option>
        ))}
        {home?.source === 'user' ? <option value="auto">Detect automatically</option> : null}
      </Select>
    </label>
  );
}

const FOLD_REASON = { small: 'too few photos', cap: 'too many chapters for the page count' } as const;

/**
 * Trips and home chapters of a year in review. `onChange(next, refetch)`: `refetch` is true when the
 * edit changes which photos are gathered (dates, inclusion), false for titles and grouping.
 */
export function RetroChapters({
  retrospective,
  chapters,
  onChange,
}: {
  retrospective: BookRetrospective;
  chapters: readonly ChapterSummary[];
  onChange: (next: BookRetrospective, refetch: boolean) => void;
}) {
  const [error, setError] = useState<string | undefined>(undefined);
  const folded = new Map<string, { host: string; reason: 'small' | 'cap' }>();
  for (const ch of chapters) for (const f of ch.folded ?? []) folded.set(f.tripId, { host: ch.title, reason: f.reason });
  const homes = chapters.filter((c) => c.kind === 'home');
  const events = chapters.filter((c) => c.kind === 'event');
  const eventsOn = retrospective.eventChapters !== false;
  const apply = (edit: () => BookRetrospective, refetch: boolean) => {
    try {
      const next = edit();
      setError(undefined);
      onChange(next, refetch);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="stack retro-panel" style={{ gap: 12 }}>
      <HomePicker retrospective={retrospective} onPick={(o) => apply(() => setHome(retrospective, o), true)} />
      {error ? (
        <div className="field__hint field__hint--error" role="alert">
          {error}
        </div>
      ) : null}
      <div className="stack" style={{ gap: 8 }} role="group" aria-label="Trips">
        <div className="label">Trips</div>
        {retrospective.trips.length === 0 ? <div className="muted small">No trip found away from home.</div> : null}
        {retrospective.trips.map((t) => {
          const f = folded.get(t.id);
          return (
            <div key={`${t.id}:${t.title}:${t.start}:${t.end}`} className={`retro-trip${t.included ? '' : ' retro-trip--off'}`}>
              <div className="row" style={{ gap: 8 }}>
                <input
                  type="checkbox"
                  aria-label={`Include ${t.title}`}
                  checked={t.included}
                  onChange={(e) => apply(() => setTripIncluded(retrospective, t.id, e.target.checked), true)}
                />
                <input
                  className="input retro-trip__title"
                  aria-label={`Title of ${t.title}`}
                  defaultValue={t.title}
                  onBlur={(e) => {
                    const v = e.currentTarget.value.trim();
                    if (v && v !== t.title) apply(() => renameTrip(retrospective, t.id, v), false);
                  }}
                />
              </div>
              <div className="retro-trip__dates">
                <input
                  type="date"
                  className="input"
                  aria-label={`Start of ${t.title}`}
                  defaultValue={t.start}
                  onBlur={(e) => {
                    const v = e.currentTarget.value;
                    if (v && v !== t.start) apply(() => setTripDates(retrospective, t.id, v, t.end), true);
                  }}
                />
                <input
                  type="date"
                  className="input"
                  aria-label={`End of ${t.title}`}
                  defaultValue={t.end}
                  onBlur={(e) => {
                    const v = e.currentTarget.value;
                    if (v && v !== t.end) apply(() => setTripDates(retrospective, t.id, t.start, v), true);
                  }}
                />
              </div>
              {t.included && f ? (
                <div className="muted small">
                  In “{f.host}”: {FOLD_REASON[f.reason]}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="stack" style={{ gap: 8 }}>
        <div className="stack" style={{ gap: 6 }}>
          <div className="label">Time at home</div>
          <GroupingSwitch value={retrospective.homeGrouping} onChange={(g) => apply(() => setHomeGrouping(retrospective, g), false)} />
        </div>
        {homes.map((c) => (
          <input
            key={`${c.id}:${c.title}`}
            className="input"
            aria-label={`Title of ${c.title}`}
            defaultValue={c.title}
            onBlur={(e) => {
              const v = e.currentTarget.value.trim();
              if (v !== c.title) apply(() => renameHomeChapter(retrospective, c.id, v), false);
            }}
          />
        ))}
      </div>
      <div className="stack" style={{ gap: 8 }} role="group" aria-label="Events">
        <div className="label">Events at home</div>
        <label className="row" style={{ gap: 8 }}>
          <input type="checkbox" checked={eventsOn} onChange={(e) => apply(() => setEventChapters(retrospective, e.target.checked), false)} />
          <span>Own chapters for birthdays, Christmas and busy days</span>
        </label>
        {eventsOn && events.length === 0 ? <div className="muted small">No birthday, Christmas or busy day found at home.</div> : null}
        {events.map((c) => (
          <input
            key={`${c.id}:${c.title}`}
            className="input"
            aria-label={`Title of ${c.title}`}
            defaultValue={c.title}
            onBlur={(e) => {
              const v = e.currentTarget.value.trim();
              if (v !== c.title) apply(() => renameHomeChapter(retrospective, c.id, v), false);
            }}
          />
        ))}
      </div>
    </div>
  );
}
