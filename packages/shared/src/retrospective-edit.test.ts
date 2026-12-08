import { describe, expect, it } from 'vitest';
import { RetroTrip, type BookRetrospective, type Chapter } from './book.js';
import {
  applyChapterRenames,
  needsRefetch,
  renameHomeChapter,
  renameTrip,
  setHome,
  setHomeGrouping,
  setTripDates,
  setTripIncluded,
} from './retrospective.js';

const LIS = '2026-05-10_2026-05-14';
const ROM = '2026-08-08_2026-08-12';

function retro(extra: Partial<BookRetrospective> = {}): BookRetrospective {
  return {
    home: { lat: 46.0, lon: 2.0, label: 'Springfield', country: 'France', days: 200, source: 'auto' },
    homeGrouping: 'season',
    trips: [
      RetroTrip.parse({ id: LIS, start: '2026-05-10', end: '2026-05-14', title: 'Voyage à Lisbonne', country: 'Portugal' }),
      RetroTrip.parse({ id: ROM, start: '2026-08-08', end: '2026-08-12', title: 'Voyage à Rome', country: 'Italia' }),
    ],
    homeTitles: {},
    ...extra,
  };
}

const tripOf = (r: BookRetrospective, id: string) => r.trips.find((t) => t.id === id)!;

describe('retrospective edits (R1 UI)', () => {
  it('renames a trip and marks the title as the user’s, without touching the input', () => {
    const before = retro();
    const after = renameTrip(before, LIS, '  Portugal en famille ');
    expect(tripOf(after, LIS)).toMatchObject({ title: 'Portugal en famille', titleSource: 'user' });
    expect(tripOf(after, ROM).titleSource).toBe('auto');
    expect(tripOf(before, LIS).title).toBe('Voyage à Lisbonne');
  });

  it('an empty title hands the trip title back to the generator', () => {
    const edited = renameTrip(retro(), LIS, 'Portugal');
    const cleared = renameTrip(edited, LIS, '   ');
    expect(tripOf(cleared, LIS)).toMatchObject({ title: 'Portugal', titleSource: 'auto' });
  });

  it('includes and excludes a trip as a user choice', () => {
    const out = setTripIncluded(retro(), ROM, false);
    expect(tripOf(out, ROM)).toMatchObject({ included: false, includedSource: 'user' });
    expect(tripOf(setTripIncluded(out, ROM, true), ROM)).toMatchObject({ included: true, includedSource: 'user' });
  });

  it('moves trip dates, keeps the id and the order by start', () => {
    const out = setTripDates(retro(), ROM, '2026-04-01', '2026-04-03');
    expect(tripOf(out, ROM)).toMatchObject({ start: '2026-04-01', end: '2026-04-03', datesSource: 'user' });
    expect(out.trips.map((t) => t.id)).toEqual([ROM, LIS]);
  });

  it('refuses dates that are malformed or reversed', () => {
    expect(() => setTripDates(retro(), LIS, '2026-05-14', '2026-05-10')).toThrow(RangeError);
    expect(() => setTripDates(retro(), LIS, '2026-5-10', '2026-05-14')).toThrow(RangeError);
  });

  it('an unknown trip id is an error', () => {
    expect(() => renameTrip(retro(), 'nope', 'x')).toThrow(RangeError);
    expect(() => setTripIncluded(retro(), 'nope', false)).toThrow(RangeError);
  });

  it('renames a home chapter and an empty title removes the override', () => {
    const named = renameHomeChapter(retro(), 'home_2026-summer', ' Été à Springfield ');
    expect(named.homeTitles).toEqual({ 'home_2026-summer': 'Été à Springfield' });
    expect(renameHomeChapter(named, 'home_2026-summer', '').homeTitles).toEqual({});
  });

  it('a new grouping drops the home titles (their chapter ids no longer exist)', () => {
    const named = renameHomeChapter(retro(), 'home_2026-summer', 'Été');
    expect(setHomeGrouping(named, 'month')).toMatchObject({ homeGrouping: 'month', homeTitles: {} });
    expect(setHomeGrouping(named, 'season')).toBe(named);
  });

  it('chapter renames from the editor flow back into the state', () => {
    const ch = (id: string, title: string): Chapter => ({ id, title, startsAtPage: 0 });
    const before = [ch(`trip_${LIS}`, 'Voyage à Lisbonne'), ch('home_2026-summer', 'Été'), ch(`trip_${ROM}`, 'Voyage à Rome')];
    const after = [ch(`trip_${LIS}`, 'Lisbonne !'), ch('home_2026-summer', 'Été à Springfield'), ch(`trip_${ROM}`, 'Voyage à Rome')];
    const out = applyChapterRenames(retro(), before, after);
    expect(tripOf(out, LIS)).toMatchObject({ title: 'Lisbonne !', titleSource: 'user' });
    expect(tripOf(out, ROM).titleSource).toBe('auto');
    expect(out.homeTitles).toEqual({ 'home_2026-summer': 'Été à Springfield' });
  });

  it('no rename, or a chapter that is not R1, leaves the state as it is', () => {
    const r = retro();
    const ch = (id: string, title: string): Chapter => ({ id, title, startsAtPage: 0 });
    expect(applyChapterRenames(r, [ch('home_2026-summer', 'Été')], [ch('home_2026-summer', 'Été')])).toBe(r);
    expect(applyChapterRenames(r, [ch('lisbon', 'A')], [ch('lisbon', 'B')])).toBe(r);
    expect(applyChapterRenames(r, [ch('trip_gone', 'A')], [ch('trip_gone', 'B')])).toBe(r);
  });

  it('only dates and inclusion need the photos fetched again', () => {
    const r = retro();
    expect(needsRefetch(r, renameTrip(r, LIS, 'x'))).toBe(false);
    expect(needsRefetch(r, renameHomeChapter(r, 'home_2026-summer', 'x'))).toBe(false);
    expect(needsRefetch(r, setHomeGrouping(r, 'month'))).toBe(false);
    expect(needsRefetch(r, setTripIncluded(r, LIS, false))).toBe(true);
    expect(needsRefetch(r, setTripDates(r, LIS, '2026-05-09', '2026-05-14'))).toBe(true);
    expect(needsRefetch(undefined, r)).toBe(true);
    expect(needsRefetch(r, setHome(r, { lat: 38.72, lon: -9.14, label: 'Lisbon', country: 'Portugal', days: 5 }))).toBe(true);
  });

  it('picks a home from the options as the user’s, and hands it back to detection', () => {
    const lisbon = { lat: 38.72, lon: -9.14, label: 'Lisbon', country: 'Portugal', days: 5 };
    const before = retro();
    const picked = setHome(before, lisbon);
    expect(picked.home).toEqual({ ...lisbon, source: 'user' });
    expect(before.home?.label).toBe('Springfield');
    // Back to automatic: the next gather detects home again.
    expect(setHome(picked, undefined).home).toMatchObject({ label: 'Lisbon', source: 'auto' });
    expect(setHome(retro({ home: undefined }), undefined).home).toBeUndefined();
  });
});
