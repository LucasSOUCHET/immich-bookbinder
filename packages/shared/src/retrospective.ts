import type { BookRetrospective, Chapter, HomeGrouping, RetroHomeOption, RetroTrip } from './book.js';
import { dateSpan, dayKeyOf, maxChaptersFor, type ChapterOptions, type ChapterPhoto, type ChapterPlan, type FoldedTrip, type RetroEventKind } from './chapters.js';
import { birthdayTitleIn, christmasTitleIn, formatDateRangeIn, monthTitleIn, seasonTitleIn, type Locale, type Season } from './locale.js';

/*
 * R1 chapter planning for year-in-review books. Pure: the trips and the home come from the
 * persisted `BookRetrospective` state, so the picker, the paginator and the review page agree.
 *
 * 1. Each included trip is a chapter.
 * 2. Every other photo is home time, cut into maximal chronological runs of one season (or month).
 * 3. Trips with fewer photos than the minimum run fold into home time; short home runs merge into
 *    the chapter before them (the "back home" tail of a trip), or the next one at the start.
 * 4. Events inside home time (birthdays of key people, Christmas, busy days) are chapters too, from
 *    three photos; trips win over them.
 * 5. Above `maxChaptersFor(targetPages)`: fold the event with the fewest photos, then the trip with
 *    the fewest, again and again; with neither left, merge the two smallest adjacent home chapters.
 */

/** An empty state: no trips, seasons only. */
export const EMPTY_RETROSPECTIVE: BookRetrospective = { homeGrouping: 'season', trips: [], homeTitles: {} };

/** Season of a YYYY-MM-DD day. December is apart from January–February, which share the year. */
export function seasonOf(day: string): Season {
  const m = Number(day.slice(5, 7));
  if (m === 12) return 'yearEnd';
  if (m <= 2) return 'winter';
  if (m <= 5) return 'spring';
  if (m <= 8) return 'summer';
  return 'autumn';
}

/** Group key of a home day: "2026-spring", "2026-yearEnd", or "2026-03" by month. */
export function homeGroupOf(day: string, grouping: HomeGrouping): string {
  return grouping === 'month' ? day.slice(0, 7) : `${day.slice(0, 4)}-${seasonOf(day)}`;
}

function groupTitle(key: string, locale: Locale, withYear: boolean): string {
  const [year, part] = key.split('-') as [string, string];
  const base = /^\d+$/.test(part) ? monthTitleIn(locale, Number(part)) : seasonTitleIn(locale, part as Season);
  return withYear ? `${base} ${year}` : base;
}

/* ---------- Events inside home time ---------- */

/** An event at home: a birthday, Christmas or a run of busy days, as a span of days. */
interface RetroEvent {
  /** `christmas_2026`, `birthday_<personId>_2026`, `busy_2026-03-14`. */
  key: string;
  kind: RetroEventKind;
  start: string;
  end: string;
  /** Birthday people, in order. */
  names: string[];
}

const EVENT_RANK: Record<RetroEventKind, number> = { christmas: 0, birthday: 1, busy: 2 };

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/**
 * Events over the home days (days outside included trips):
 * - busy days: at least three times the median home day, and at least a chapter's worth of photos;
 *   busy days in a row are one event;
 * - Christmas: the photos of Dec 24–26;
 * - birthdays of key people: the day itself, plus busy days within three days (the party).
 * Events that overlap or touch join; the chapter keeps the highest kind (Christmas, birthday, busy).
 */
function detectEvents(sorted: readonly ChapterPhoto[], retro: BookRetrospective, trips: readonly RetroTrip[], minRun: number): RetroEvent[] {
  const counts = new Map<string, number>();
  for (const p of sorted) {
    const day = dayKeyOf(p.takenAt);
    if (!day || trips.some((t) => t.start <= day && day <= t.end)) continue;
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  if (counts.size === 0) return [];
  const threshold = Math.max(3 * median([...counts.values()]), minRun);
  const busy = [...counts.keys()].filter((d) => counts.get(d)! >= threshold).sort();
  const years = [...new Set([...counts.keys()].map((d) => d.slice(0, 4)))].sort();

  const events: RetroEvent[] = [];
  for (const y of years) {
    const xmas = [`${y}-12-24`, `${y}-12-25`, `${y}-12-26`].filter((d) => counts.has(d));
    if (xmas.length > 0) events.push({ key: `christmas_${y}`, kind: 'christmas', start: xmas[0]!, end: xmas[xmas.length - 1]!, names: [] });
    for (const b of retro.birthdays ?? []) {
      const anchor = `${y}-${b.day}`;
      const lo = addDays(anchor, -3);
      const hi = addDays(anchor, 3);
      const days = [...new Set([...(counts.has(anchor) ? [anchor] : []), ...busy.filter((d) => lo <= d && d <= hi)])].sort();
      if (days.length > 0) events.push({ key: `birthday_${b.personId}_${y}`, kind: 'birthday', start: days[0]!, end: days[days.length - 1]!, names: [b.name] });
    }
  }
  for (let i = 0; i < busy.length; ) {
    let j = i;
    while (j + 1 < busy.length && busy[j + 1] === addDays(busy[j]!, 1)) j++;
    events.push({ key: `busy_${busy[i]}`, kind: 'busy', start: busy[i]!, end: busy[j]!, names: [] });
    i = j + 1;
  }

  events.sort((a, b) => a.start.localeCompare(b.start) || EVENT_RANK[a.kind] - EVENT_RANK[b.kind]);
  const out: RetroEvent[] = [];
  for (const e of events) {
    const cur = out[out.length - 1];
    if (!cur || e.start > addDays(cur.end, 1)) {
      out.push({ ...e, names: [...e.names] });
      continue;
    }
    if (e.end > cur.end) cur.end = e.end;
    if (EVENT_RANK[e.kind] < EVENT_RANK[cur.kind]) {
      cur.kind = e.kind;
      cur.key = e.key;
    }
    for (const n of e.names) if (!cur.names.includes(n)) cur.names.push(n);
  }
  return out;
}

interface Segment {
  /** `trip_<id>`, `event_<key>` or `home_<group>`; neighbours with the same key join. */
  key: string;
  trip?: RetroTrip | undefined;
  event?: RetroEvent | undefined;
  /** Home groups covered, in order (several after a cap merge). */
  groups: string[];
  photos: ChapterPhoto[];
}

const tripKey = (t: RetroTrip): string => `trip_${t.id}`;
const eventKey = (e: RetroEvent): string => `event_${e.key}`;
const isHome = (s: Segment): boolean => !s.trip && !s.event;

function segment(sorted: readonly ChapterPhoto[], trips: readonly RetroTrip[], events: readonly RetroEvent[], grouping: HomeGrouping): Segment[] {
  const segs: Segment[] = [];
  let pending: ChapterPhoto[] = [];
  for (const p of sorted) {
    const day = dayKeyOf(p.takenAt);
    const current = segs[segs.length - 1];
    if (!day) {
      // Undated: rides along with the current run, or waits for the first dated one.
      if (current) current.photos.push(p);
      else pending.push(p);
      continue;
    }
    const trip = trips.find((t) => t.start <= day && day <= t.end);
    const event = trip ? undefined : events.find((e) => e.start <= day && day <= e.end);
    const group = trip || event ? undefined : homeGroupOf(day, grouping);
    const key = trip ? tripKey(trip) : event ? eventKey(event) : `home_${group}`;
    if (current && current.key === key) current.photos.push(p);
    else {
      segs.push({ key, trip, event, groups: group ? [group] : [], photos: [...pending, p] });
      pending = [];
    }
  }
  if (pending.length > 0 && segs.length > 0) segs[segs.length - 1]!.photos.push(...pending);
  return segs;
}

/** Joins neighbours with the same key (a home run split by a folded trip). */
function joinSame(segs: Segment[]): void {
  for (let i = segs.length - 1; i > 0; i--) {
    if (segs[i]!.key === segs[i - 1]!.key) {
      segs[i - 1]!.photos.push(...segs[i]!.photos);
      segs.splice(i, 1);
    }
  }
}

/** Short home runs merge into the previous chapter, or the next one at the start of the book. */
function mergeShortHome(segs: Segment[], minRun: number): void {
  for (;;) {
    if (segs.length <= 1) return;
    const i = segs.findIndex((s) => isHome(s) && s.photos.length < minRun);
    if (i < 0) return;
    const victim = segs[i]!;
    if (i > 0) segs[i - 1]!.photos.push(...victim.photos);
    else segs[1]!.photos.unshift(...victim.photos);
    segs.splice(i, 1);
    joinSame(segs);
  }
}

/** Merges the two smallest adjacent home chapters; false when no two home chapters touch. */
function mergeSmallestHomePair(segs: Segment[]): boolean {
  let best = -1;
  let bestSize = Number.POSITIVE_INFINITY;
  for (let i = 0; i + 1 < segs.length; i++) {
    const a = segs[i]!;
    const b = segs[i + 1]!;
    if (!isHome(a) || !isHome(b)) continue;
    const size = a.photos.length + b.photos.length;
    if (size < bestSize) {
      bestSize = size;
      best = i;
    }
  }
  if (best < 0) return false;
  const a = segs[best]!;
  const b = segs[best + 1]!;
  a.photos.push(...b.photos);
  for (const g of b.groups) if (!a.groups.includes(g)) a.groups.push(g);
  a.key = `home_${a.groups.join('+')}`;
  segs.splice(best + 1, 1);
  return true;
}

/** Most frequent city of a run of photos. */
function mainPlace(photos: readonly ChapterPhoto[]): string | undefined {
  const n = new Map<string, number>();
  for (const p of photos) if (p.city) n.set(p.city, (n.get(p.city) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
}

/** Events need this many photos for a chapter, whatever the size of the book. */
const MIN_EVENT_PHOTOS = 3;

/** Chapters of a year-in-review book; [] when fewer than two would result. */
export function planRetrospective(sorted: readonly ChapterPhoto[], retro: BookRetrospective, opts: ChapterOptions): ChapterPlan[] {
  const locale = opts.locale ?? 'en';
  const n = sorted.length;
  const minRun = Math.max(3, Math.ceil((opts.minShare ?? 0.03) * n));
  const cap = maxChaptersFor(opts.targetPages);
  const grouping = retro.homeGrouping;
  const photosOf = (key: string, segs: readonly Segment[]): number => segs.reduce((sum, s) => sum + (s.key === key ? s.photos.length : 0), 0);

  let active = [...retro.trips].filter((t) => t.included).sort((a, b) => a.start.localeCompare(b.start));
  let events = retro.eventChapters === false ? [] : detectEvents(sorted, retro, active, minRun);
  const folded: FoldedTrip[] = [];
  let segs: Segment[];
  for (;;) {
    segs = segment(sorted, active, events, grouping);
    // Trips too small for a chapter of their own fold first, then the cap folds events, then trips.
    const small = active.filter((t) => photosOf(tripKey(t), segs) < minRun);
    if (small.length > 0) {
      for (const t of small) if (photosOf(tripKey(t), segs) > 0) folded.push({ tripId: t.id, title: t.title, reason: 'small' });
      active = active.filter((t) => !small.includes(t));
      continue;
    }
    const tiny = events.filter((e) => photosOf(eventKey(e), segs) < MIN_EVENT_PHOTOS);
    if (tiny.length > 0) {
      events = events.filter((e) => !tiny.includes(e));
      continue;
    }
    mergeShortHome(segs, minRun);
    if (segs.length > cap && events.length > 0) {
      const smallest = [...events].sort((a, b) => photosOf(eventKey(a), segs) - photosOf(eventKey(b), segs) || b.start.localeCompare(a.start))[0]!;
      events = events.filter((e) => e !== smallest);
      continue;
    }
    if (segs.length > cap && active.length > 0) {
      const smallest = [...active].sort((a, b) => photosOf(tripKey(a), segs) - photosOf(tripKey(b), segs) || b.start.localeCompare(a.start))[0]!;
      folded.push({ tripId: smallest.id, title: smallest.title, reason: 'cap' });
      active = active.filter((t) => t !== smallest);
      continue;
    }
    break;
  }
  while (segs.length > cap && mergeSmallestHomePair(segs)) {
    /* merged one pair */
  }
  if (segs.length < 2) return [];

  const years = new Set(segs.flatMap((s) => s.groups.map((g) => g.slice(0, 4))));
  const withYear = years.size > 1;
  const seen = new Map<string, number>();
  const homeCountry = retro.home?.country;
  const uniqueId = (base: string): string => {
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base}_${count}`;
  };

  const plans = segs.map((s): ChapterPlan => {
    const span = dateSpan(s.photos);
    const range = formatDateRangeIn(locale, span.startsAt, span.endsAt);
    const photoIds = s.photos.map((p) => p.id);
    if (s.trip) {
      const t = s.trip;
      const auto = [range, t.country && t.country !== homeCountry ? t.country : undefined].filter(Boolean).join(' · ');
      const userSubtitle = t.subtitleSource === 'user' && t.subtitle !== undefined;
      return {
        id: tripKey(t),
        kind: 'trip',
        tripId: t.id,
        title: t.title,
        titleSource: t.titleSource,
        subtitle: userSubtitle ? t.subtitle! : auto,
        ...(t.places[0] ? { place: t.places[0].name } : {}),
        ...(t.country ? { country: t.country } : {}),
        ...span,
        photoIds,
      };
    }
    if (s.event) {
      const e = s.event;
      const id = uniqueId(eventKey(e));
      const place = e.kind === 'busy' ? mainPlace(s.photos) : undefined;
      const generated = e.kind === 'christmas' ? christmasTitleIn(locale) : e.kind === 'birthday' ? birthdayTitleIn(locale, e.names) : range;
      const user = retro.homeTitles[id];
      return {
        id,
        kind: 'event',
        event: e.kind,
        title: user ?? generated,
        titleSource: user !== undefined ? 'user' : 'auto',
        subtitle: e.kind === 'busy' ? (place ?? '') : range,
        ...(place ? { place } : {}),
        ...span,
        photoIds,
      };
    }
    const id = uniqueId(`home_${s.groups[0] ?? 'undated'}`);
    const first = s.groups[0];
    const last = s.groups[s.groups.length - 1];
    const generated = !first ? '' : first === last ? groupTitle(first, locale, withYear) : `${groupTitle(first, locale, withYear)} – ${groupTitle(last!, locale, withYear)}`;
    const user = retro.homeTitles[id];
    return {
      id,
      kind: 'home',
      title: user ?? generated,
      titleSource: user !== undefined ? 'user' : 'auto',
      subtitle: grouping === 'month' && first === last ? '' : range,
      ...span,
      photoIds,
    };
  });


  // Folded trips are reported on the chapter that now holds their days.
  const dayById = new Map(sorted.map((p) => [p.id, dayKeyOf(p.takenAt)]));
  for (const f of folded) {
    const trip = retro.trips.find((t) => t.id === f.tripId)!;
    const host = plans.find((c) =>
      c.photoIds.some((id) => {
        const day = dayById.get(id);
        return day !== undefined && trip.start <= day && day <= trip.end;
      }),
    );
    if (host) (host.folded ??= []).push(f);
  }
  return plans;
}

/* ---------- Edits (R1 review panel, editor renames) ---------- */

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function editTrip(retro: BookRetrospective, tripId: string, edit: (t: RetroTrip) => RetroTrip): BookRetrospective {
  if (!retro.trips.some((t) => t.id === tripId)) throw new RangeError(`Unknown trip ${tripId}`);
  const trips = retro.trips.map((t) => (t.id === tripId ? edit(t) : t)).sort((a, b) => a.start.localeCompare(b.start));
  return { ...retro, trips };
}

/** The user's title for a trip; an empty one hands the title back to the generator. */
export function renameTrip(retro: BookRetrospective, tripId: string, title: string): BookRetrospective {
  const clean = title.trim();
  return editTrip(retro, tripId, (t) => (clean ? { ...t, title: clean, titleSource: 'user' } : { ...t, titleSource: 'auto' }));
}

export function setTripIncluded(retro: BookRetrospective, tripId: string, included: boolean): BookRetrospective {
  return editTrip(retro, tripId, (t) => ({ ...t, included, includedSource: 'user' }));
}

/** New dates for a trip (YYYY-MM-DD, inclusive). The id stays: chapter ids and edits hang on it. */
export function setTripDates(retro: BookRetrospective, tripId: string, start: string, end: string): BookRetrospective {
  if (!ISO_DAY.test(start) || !ISO_DAY.test(end)) throw new RangeError(`Dates must be YYYY-MM-DD: ${start}, ${end}`);
  if (start > end) throw new RangeError(`The start ${start} must be on or before the end ${end}`);
  return editTrip(retro, tripId, (t) => ({ ...t, start, end, datesSource: 'user' }));
}

/** The user's title for a home chapter (keyed by chapter id); an empty one removes it. */
export function renameHomeChapter(retro: BookRetrospective, chapterId: string, title: string): BookRetrospective {
  const clean = title.trim();
  const homeTitles = { ...retro.homeTitles };
  if (clean) homeTitles[chapterId] = clean;
  else delete homeTitles[chapterId];
  return { ...retro, homeTitles };
}

/** Seasons or months. Home titles are keyed by chapter ids of the old grouping, so they go. */
export function setHomeGrouping(retro: BookRetrospective, grouping: HomeGrouping): BookRetrospective {
  if (retro.homeGrouping === grouping) return retro;
  return { ...retro, homeGrouping: grouping, homeTitles: {} };
}

/**
 * Chapter titles changed in the editor, written back to the state so the next layout keeps them.
 * Only `trip_<id>` chapters of a known trip, `home_…` and `event_…` chapters count; returns `retro` itself
 * when nothing changed.
 */
export function applyChapterRenames(retro: BookRetrospective, before: readonly Chapter[], after: readonly Chapter[]): BookRetrospective {
  const old = new Map(before.map((c) => [c.id, c.title]));
  let out = retro;
  for (const ch of after) {
    const prev = old.get(ch.id);
    if (prev === undefined || prev === ch.title || !ch.title.trim()) continue;
    if (ch.id.startsWith('trip_')) {
      const tripId = ch.id.slice('trip_'.length);
      if (out.trips.some((t) => t.id === tripId)) out = renameTrip(out, tripId, ch.title);
    } else if (ch.id.startsWith('home_') || ch.id.startsWith('event_')) {
      out = renameHomeChapter(out, ch.id, ch.title);
    }
  }
  return out;
}

/** Whether an edit changes which photos are gathered (trip dates or inclusion), not only titles. */
export function needsRefetch(before: BookRetrospective | undefined, after: BookRetrospective): boolean {
  if (!before) return true;
  const key = (r: BookRetrospective): string =>
    (r.home ? `${r.home.lat},${r.home.lon},${r.home.source}#` : '#') +
    r.trips
      .map((t) => `${t.id}:${t.start}:${t.end}:${t.included}`)
      .sort()
      .join('|');
  return key(before) !== key(after);
}

/** Home picked by the user among the options; `undefined` hands it back to detection on the next gather. */
export function setHome(retro: BookRetrospective, option: RetroHomeOption | undefined): BookRetrospective {
  if (option) return { ...retro, home: { ...option, source: 'user' } };
  if (!retro.home) return retro;
  return { ...retro, home: { ...retro.home, source: 'auto' } };
}

/** Turns event chapters (birthdays, Christmas, busy days) on or off; their titles stay. */
export function setEventChapters(retro: BookRetrospective, on: boolean): BookRetrospective {
  return { ...retro, eventChapters: on };
}
