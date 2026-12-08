import type { BookRetrospective, Chapter, HomeGrouping, RetroHomeOption, RetroTrip } from './book.js';
import { dateSpan, dayKeyOf, maxChaptersFor, type ChapterOptions, type ChapterPhoto, type ChapterPlan, type FoldedTrip } from './chapters.js';
import { formatDateRangeIn, monthTitleIn, seasonTitleIn, type Locale, type Season } from './locale.js';

/*
 * R1 chapter planning for year-in-review books. Pure: the trips and the home come from the
 * persisted `BookRetrospective` state, so the picker, the paginator and the review page agree.
 *
 * 1. Each included trip is a chapter.
 * 2. Every other photo is home time, cut into maximal chronological runs of one season (or month).
 * 3. Trips with fewer photos than the minimum run fold into home time; short home runs merge into
 *    the chapter before them (the "back home" tail of a trip), or the next one at the start.
 * 4. Above `maxChaptersFor(targetPages)`: fold the trip with the fewest photos, again and again;
 *    with no trip left, merge the two smallest adjacent home chapters.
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

interface Segment {
  /** `trip_<id>` or `home_<group>`; neighbours with the same key join. */
  key: string;
  trip?: RetroTrip | undefined;
  /** Home groups covered, in order (several after a cap merge). */
  groups: string[];
  photos: ChapterPhoto[];
}

const tripKey = (t: RetroTrip): string => `trip_${t.id}`;

function segment(sorted: readonly ChapterPhoto[], trips: readonly RetroTrip[], grouping: HomeGrouping): Segment[] {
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
    const group = trip ? undefined : homeGroupOf(day, grouping);
    const key = trip ? tripKey(trip) : `home_${group}`;
    if (current && current.key === key) current.photos.push(p);
    else {
      segs.push({ key, trip, groups: group ? [group] : [], photos: [...pending, p] });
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
    const i = segs.findIndex((s) => !s.trip && s.photos.length < minRun);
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
    if (a.trip || b.trip) continue;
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

/** Chapters of a year-in-review book; [] when fewer than two would result. */
export function planRetrospective(sorted: readonly ChapterPhoto[], retro: BookRetrospective, opts: ChapterOptions): ChapterPlan[] {
  const locale = opts.locale ?? 'en';
  const n = sorted.length;
  const minRun = Math.max(3, Math.ceil((opts.minShare ?? 0.03) * n));
  const cap = maxChaptersFor(opts.targetPages);
  const grouping = retro.homeGrouping;
  const photosOf = (t: RetroTrip, segs: readonly Segment[]): number => segs.find((s) => s.trip?.id === t.id)?.photos.length ?? 0;

  let active = [...retro.trips].filter((t) => t.included).sort((a, b) => a.start.localeCompare(b.start));
  const folded: FoldedTrip[] = [];
  let segs: Segment[];
  for (;;) {
    segs = segment(sorted, active, grouping);
    // Trips too small for a chapter of their own fold first, then the cap folds the smallest ones.
    const small = active.filter((t) => photosOf(t, segs) < minRun);
    if (small.length > 0) {
      for (const t of small) if (photosOf(t, segs) > 0) folded.push({ tripId: t.id, title: t.title, reason: 'small' });
      active = active.filter((t) => !small.includes(t));
      continue;
    }
    mergeShortHome(segs, minRun);
    if (segs.length > cap && active.length > 0) {
      const smallest = [...active].sort((a, b) => photosOf(a, segs) - photosOf(b, segs) || b.start.localeCompare(a.start))[0]!;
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
    const base = `home_${s.groups[0] ?? 'undated'}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    const id = count === 1 ? base : `${base}_${count}`;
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
 * Only `trip_<id>` chapters of a known trip and `home_…` chapters count; returns `retro` itself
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
    } else if (ch.id.startsWith('home_')) {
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
