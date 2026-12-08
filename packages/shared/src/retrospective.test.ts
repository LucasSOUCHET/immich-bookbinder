import { describe, expect, it } from 'vitest';
import { RetroTrip, type BookRetrospective } from './book.js';
import { planChapters, type ChapterPhoto } from './chapters.js';
import { homeGroupOf, seasonOf } from './retrospective.js';

/** `count` photos on a YYYY-MM-DD day, one every 10 minutes from 10:00 UTC. */
function day(d: string, count: number, prefix = 'h'): ChapterPhoto[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}${d}-${i}`,
    takenAt: `${d}T10:${String(i * 10 % 60).padStart(2, '0')}:00.000Z`,
  }));
}

const pad = (n: number): string => String(n).padStart(2, '0');

/**
 * A 2026 at home (5 photos on the 5th and the 20th of every month) with two trips:
 * Lisbon May 10–14 (20 photos) and Rome Aug 8–12 (30 photos).
 */
function year(): ChapterPhoto[] {
  const out: ChapterPhoto[] = [];
  for (let m = 1; m <= 12; m++) for (const d of [5, 20]) out.push(...day(`2026-${pad(m)}-${pad(d)}`, 5));
  for (let d = 10; d <= 14; d++) out.push(...day(`2026-05-${pad(d)}`, 4, 'lis'));
  for (let d = 8; d <= 12; d++) out.push(...day(`2026-08-${pad(d)}`, 6, 'rom'));
  return out;
}

const trip = (id: string, start: string, end: string, title: string, extra: Partial<RetroTrip> = {}): RetroTrip =>
  RetroTrip.parse({ id, start, end, title, ...extra });

function retro(extra: Partial<BookRetrospective> = {}): BookRetrospective {
  return {
    home: { lat: 46.0, lon: 2.0, label: 'Springfield', country: 'France', days: 200, source: 'auto' },
    homeGrouping: 'season',
    trips: [
      trip('2026-05-10_2026-05-14', '2026-05-10', '2026-05-14', 'Voyage à Lisbonne', { country: 'Portugal' }),
      trip('2026-08-08_2026-08-12', '2026-08-08', '2026-08-12', 'Voyage à Rome', { country: 'Italia' }),
    ],
    homeTitles: {},
    ...extra,
  };
}

const plan = (r: BookRetrospective, targetPages = 96, photos = year()) =>
  planChapters(photos, { mode: 'retrospective', targetPages, locale: 'fr', retrospective: r });

describe('seasons', () => {
  it('splits December from January–February', () => {
    expect(seasonOf('2026-01-15')).toBe('winter');
    expect(seasonOf('2026-02-28')).toBe('winter');
    expect(seasonOf('2026-03-01')).toBe('spring');
    expect(seasonOf('2026-08-31')).toBe('summer');
    expect(seasonOf('2026-11-30')).toBe('autumn');
    expect(seasonOf('2026-12-01')).toBe('yearEnd');
    expect(homeGroupOf('2026-12-24', 'season')).toBe('2026-yearEnd');
    expect(homeGroupOf('2026-12-24', 'month')).toBe('2026-12');
  });
});

describe('planChapters retrospective mode', () => {
  it('makes trips chapters and cuts home time into chronological season runs', () => {
    const chapters = plan(retro());
    expect(chapters.map((c) => c.title)).toEqual(['Hiver', 'Printemps', 'Voyage à Lisbonne', 'Été', 'Voyage à Rome', 'Automne', 'Fin d’année']);
    expect(chapters.map((c) => c.kind)).toEqual(['home', 'home', 'trip', 'home', 'trip', 'home', 'home']);
    expect(chapters[2]!.tripId).toBe('2026-05-10_2026-05-14');
    // Every photo lands in exactly one chapter, in chronological order.
    const ids = chapters.flatMap((c) => c.photoIds);
    expect(new Set(ids).size).toBe(year().length);
  });

  it('merges a short home run into the trip before it (the "back home" tail)', () => {
    const chapters = plan(retro());
    const lisbon = chapters.find((c) => c.tripId === '2026-05-10_2026-05-14')!;
    // 20 trip photos plus the 5 of May 20, too few for a spring chapter of their own.
    expect(lisbon.photoIds).toHaveLength(25);
    expect(lisbon.photoIds.filter((id) => id.startsWith('h2026-05-20'))).toHaveLength(5);
  });

  it('subtitles trips with the date range and a foreign country', () => {
    const chapters = plan(retro());
    expect(chapters[2]!.subtitle).toBe('10–20 mai 2026 · Portugal');
    const home = plan(retro({ trips: [trip('t', '2026-05-10', '2026-05-14', 'Voyage à Lyon', { country: 'France' })] }));
    expect(home.find((c) => c.kind === 'trip')!.subtitle).not.toContain('France');
  });

  it('keeps user titles across re-plans', () => {
    const edited = retro({
      homeTitles: { 'home_2026-spring': 'Le printemps de Léa' },
      trips: [trip('2026-05-10_2026-05-14', '2026-05-10', '2026-05-14', 'Lisbonne avec Mamie', { titleSource: 'user', subtitle: 'Mai', subtitleSource: 'user' })],
    });
    const chapters = plan(edited);
    const spring = chapters.find((c) => c.id === 'home_2026-spring')!;
    expect(spring.title).toBe('Le printemps de Léa');
    expect(spring.titleSource).toBe('user');
    const lisbon = chapters.find((c) => c.kind === 'trip')!;
    expect(lisbon.title).toBe('Lisbonne avec Mamie');
    expect(lisbon.subtitle).toBe('Mai');
    expect(lisbon.titleSource).toBe('user');
  });

  it('leaves excluded trips in home time', () => {
    const r = retro();
    r.trips[0]!.included = false;
    const chapters = plan(r);
    expect(chapters.some((c) => c.tripId === r.trips[0]!.id)).toBe(false);
    const spring = chapters.find((c) => c.id === 'home_2026-spring')!;
    expect(spring.photoIds.filter((id) => id.startsWith('lis'))).toHaveLength(20);
  });

  it('folds a trip with too few photos into home time', () => {
    const photos = [...year(), ...day('2026-10-03', 2, 'tiny')];
    const r = retro({ trips: [...retro().trips, trip('tiny', '2026-10-03', '2026-10-03', 'Voyage à Caen')] });
    const chapters = plan(r, 96, photos);
    expect(chapters.some((c) => c.tripId === 'tiny')).toBe(false);
    const autumn = chapters.find((c) => c.id === 'home_2026-autumn')!;
    expect(autumn.folded).toEqual([{ tripId: 'tiny', title: 'Voyage à Caen', reason: 'small' }]);
  });

  it('over the cap, folds the smallest trip first, then the next', () => {
    // 40 pages: 5 chapters. 7 planned -> Lisbon (fewer photos) folds, then Rome.
    const chapters = plan(retro(), 40);
    expect(chapters.map((c) => c.title)).toEqual(['Hiver', 'Printemps', 'Été', 'Automne', 'Fin d’année']);
    expect(chapters[1]!.folded).toEqual([{ tripId: '2026-05-10_2026-05-14', title: 'Voyage à Lisbonne', reason: 'cap' }]);
    expect(chapters[2]!.folded?.[0]?.tripId).toBe('2026-08-08_2026-08-12');
  });

  it('with no trip left, merges the smallest adjacent home chapters', () => {
    // 24 pages: 3 chapters. Autumn + year end (40 photos), then winter + spring (65).
    const chapters = plan(retro(), 24);
    expect(chapters.map((c) => c.title)).toEqual(['Hiver – Printemps', 'Été', 'Automne – Fin d’année']);
    expect(chapters.flatMap((c) => c.photoIds)).toHaveLength(year().length);
  });

  it('groups by month on request', () => {
    const r = retro({ trips: [], homeGrouping: 'month' });
    const chapters = plan(r, 96);
    expect(chapters.map((c) => c.title)).toEqual(['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']);
    expect(chapters[0]!.subtitle).toBe('');
  });

  it('adds the year to home titles when the period spans two years', () => {
    const photos = [...day('2025-12-05', 10), ...day('2025-12-20', 10), ...day('2026-01-05', 10), ...day('2026-01-20', 10)];
    const chapters = planChapters(photos, { mode: 'retrospective', targetPages: 96, locale: 'en', retrospective: retro({ trips: [] }) });
    expect(chapters.map((c) => c.title)).toEqual(['Year’s end 2025', 'Winter 2026']);
  });

  it('falls back to seasons without any persisted state', () => {
    const chapters = planChapters(year(), { mode: 'retrospective', targetPages: 96, locale: 'en' });
    expect(chapters.map((c) => c.title)).toEqual(['Winter', 'Spring', 'Summer', 'Autumn', 'Year’s end']);
  });
});
