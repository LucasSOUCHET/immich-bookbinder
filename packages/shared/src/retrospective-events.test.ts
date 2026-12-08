import { describe, expect, it } from 'vitest';
import { RetroTrip, type BookRetrospective } from './book.js';
import { planChapters, type ChapterPhoto } from './chapters.js';
import { applyChapterRenames, setEventChapters } from './retrospective.js';

/*
 * R1 events inside home time: birthdays of key people, Christmas and busy days get a chapter of
 * their own. Trips win over events; under the chapter cap, events fold first.
 */

function day(d: string, count: number, prefix = 'h', extra: Partial<ChapterPhoto> = {}): ChapterPhoto[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}${d}-${i}`,
    takenAt: `${d}T${String(10 + Math.floor(i / 6)).padStart(2, '0')}:${String((i * 10) % 60).padStart(2, '0')}:00.000Z`,
    ...extra,
  }));
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** Home all year (5 photos on the 5th and the 20th of every month), Rome Aug 8–12 (30 photos). */
function year(): ChapterPhoto[] {
  const out: ChapterPhoto[] = [];
  for (let m = 1; m <= 12; m++) for (const d of [5, 20]) out.push(...day(`2026-${pad(m)}-${pad(d)}`, 5));
  for (let d = 8; d <= 12; d++) out.push(...day(`2026-08-${pad(d)}`, 6, 'rom'));
  return out;
}

const trip = (id: string, start: string, end: string, title: string): RetroTrip => RetroTrip.parse({ id, start, end, title });

function retro(extra: Partial<BookRetrospective> = {}): BookRetrospective {
  return {
    home: { lat: 46.0, lon: 2.0, label: 'Springfield', country: 'France', days: 200, source: 'auto' },
    homeGrouping: 'season',
    trips: [trip('2026-08-08_2026-08-12', '2026-08-08', '2026-08-12', 'Voyage à Rome')],
    homeTitles: {},
    birthdays: [{ personId: 'p-alex', name: 'Alex', day: '06-14' }],
    ...extra,
  };
}

const plan = (photos: ChapterPhoto[], r = retro(), targetPages = 96, locale: 'fr' | 'en' | 'de' = 'fr') =>
  planChapters(photos, { mode: 'retrospective', targetPages, locale, retrospective: r });

describe('event chapters', () => {
  it('makes Christmas at home a chapter of its own', () => {
    const chapters = plan([...year(), ...day('2026-12-24', 6, 'x'), ...day('2026-12-25', 8, 'x')]);
    const xmas = chapters.find((c) => c.id === 'event_christmas_2026')!;
    expect(xmas).toMatchObject({ kind: 'event', event: 'christmas', title: 'Noël', titleSource: 'auto' });
    expect(xmas.photoIds).toHaveLength(14);
    expect(chapters.map((c) => c.id).slice(-2)).toEqual(['home_2026-yearEnd', 'event_christmas_2026']);
    expect(plan([...year(), ...day('2026-12-25', 8, 'x')], retro(), 96, 'en').find((c) => c.event === 'christmas')!.title).toBe('Christmas');
    expect(plan([...year(), ...day('2026-12-25', 8, 'x')], retro(), 96, 'de').find((c) => c.event === 'christmas')!.title).toBe('Weihnachten');
  });

  it('makes a key person’s birthday a chapter, with a party within three days', () => {
    // The day itself (4 photos) and a busy Saturday two days later (16): one chapter from the 14th to the 16th.
    const photos = [...year(), ...day('2026-06-14', 4, 'b'), ...day('2026-06-15', 1, 'b'), ...day('2026-06-16', 16, 'b')];
    const chapters = plan(photos);
    const bday = chapters.find((c) => c.event === 'birthday')!;
    expect(bday).toMatchObject({ id: 'event_birthday_p-alex_2026', kind: 'event', title: 'Anniversaire d’Alex' });
    expect(bday.photoIds).toHaveLength(21);
    expect(chapters.filter((c) => c.event === 'busy')).toEqual([]);
    expect(plan(photos, retro(), 96, 'en').find((c) => c.event === 'birthday')!.title).toBe('Alex’s birthday');
    expect(plan(photos, retro({ birthdays: [{ personId: 'p-sam', name: 'Sam', day: '06-14' }] })).find((c) => c.event === 'birthday')!.title).toBe('Anniversaire de Sam');
  });

  it('skips a birthday with no photo around it', () => {
    expect(plan(year()).some((c) => c.kind === 'event')).toBe(false);
  });

  it('joins two birthdays that overlap into one chapter', () => {
    const r = retro({ birthdays: [{ personId: 'p-alex', name: 'Alex', day: '06-14' }, { personId: 'p-sam', name: 'Sam', day: '06-15' }] });
    const chapters = plan([...year(), ...day('2026-06-14', 6, 'b'), ...day('2026-06-15', 6, 'b')], r);
    const events = chapters.filter((c) => c.kind === 'event');
    expect(events).toHaveLength(1);
    expect(events[0]!.title).toBe('Anniversaire d’Alex et de Sam');
  });

  it('makes a busy home day a chapter titled by its date, with the place it happened', () => {
    // Home days hold 5 photos; 20 is far more than usual.
    const chapters = plan([...year(), ...day('2026-03-14', 20, 'busy', { city: 'Shelbyville', country: 'France' })]);
    const busy = chapters.find((c) => c.event === 'busy')!;
    expect(busy).toMatchObject({ id: 'event_busy_2026-03-14', kind: 'event', title: '14 mars 2026', subtitle: 'Shelbyville', place: 'Shelbyville' });
    expect(busy.photoIds).toHaveLength(20);
  });

  it('joins busy days in a row and ignores days only a little busier than usual', () => {
    const chapters = plan([...year(), ...day('2026-03-14', 20, 'busy'), ...day('2026-03-15', 18, 'busy'), ...day('2026-10-10', 12, 'meh')]);
    const busy = chapters.filter((c) => c.event === 'busy');
    expect(busy.map((c) => [c.id, c.photoIds.length])).toEqual([['event_busy_2026-03-14', 38]]);
  });

  it('leaves events that happen during a trip to the trip', () => {
    const r = retro({ trips: [trip('2026-12-22_2026-12-27', '2026-12-22', '2026-12-27', 'Voyage à Rome')] });
    const chapters = plan([...year(), ...day('2026-12-24', 6, 'x'), ...day('2026-12-25', 8, 'x')], r);
    expect(chapters.some((c) => c.kind === 'event')).toBe(false);
    expect(chapters.find((c) => c.tripId === '2026-12-22_2026-12-27')!.photoIds).toHaveLength(14);
  });

  it('needs three photos for an event', () => {
    expect(plan([...year(), ...day('2026-12-25', 2, 'x')]).some((c) => c.kind === 'event')).toBe(false);
  });

  it('folds events before trips over the chapter cap', () => {
    // 64 pages: 8 chapters. Winter, spring, summer, Rome, autumn, year end + busy day + Christmas = 8 fits;
    // 56 pages: 7 chapters, the smaller event (the busy day) folds first and Rome stays.
    const photos = [...year(), ...day('2026-03-14', 20, 'busy'), ...day('2026-12-24', 30, 'x')];
    expect(plan(photos, retro(), 64).filter((c) => c.kind === 'event')).toHaveLength(2);
    const seven = plan(photos, retro(), 56);
    expect(seven.filter((c) => c.kind === 'event').map((c) => c.event)).toEqual(['christmas']);
    expect(seven.some((c) => c.kind === 'trip')).toBe(true);
    expect(seven.flatMap((c) => c.photoIds)).toHaveLength(photos.length);
  });

  it('can be turned off', () => {
    const photos = [...year(), ...day('2026-12-25', 8, 'x')];
    const off = setEventChapters(retro(), false);
    expect(off.eventChapters).toBe(false);
    expect(plan(photos, off).some((c) => c.kind === 'event')).toBe(false);
    expect(plan(photos, setEventChapters(off, true)).some((c) => c.kind === 'event')).toBe(true);
  });

  it('keeps user titles of event chapters, renamed here or in the editor', () => {
    const photos = [...year(), ...day('2026-12-25', 8, 'x')];
    const before = plan(photos);
    const xmas = before.find((c) => c.event === 'christmas')!;
    const after = before.map((c) => (c.id === xmas.id ? { ...c, title: 'Réveillon' } : c));
    const r = applyChapterRenames(retro(), before as never, after as never);
    expect(r.homeTitles).toEqual({ event_christmas_2026: 'Réveillon' });
    expect(plan(photos, r).find((c) => c.event === 'christmas')).toMatchObject({ title: 'Réveillon', titleSource: 'user' });
  });
});
