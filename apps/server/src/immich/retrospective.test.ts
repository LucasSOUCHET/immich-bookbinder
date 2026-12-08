import { RetroTrip, SelectionRules } from '@bookbinder/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createImmichClient } from './client.js';
import { gatherAssets } from './gather.js';
import { mergeTrips, retroTripFrom } from './retrospective.js';
import { startFakeImmich, type FakeImmich } from '../test/fake-immich.js';

const trip = (start: string, end: string, extra: Partial<RetroTrip> = {}): RetroTrip =>
  RetroTrip.parse({ id: `${start}_${end}`, start, end, title: `Trip ${start}`, ...extra });

describe('retroTripFrom', () => {
  const box: [number, number, number, number] = [0, 0, 1, 1];
  const suggestion = (names: string[], country?: string) => ({
    id: '2026-05-10_2026-05-14',
    title: 'ignored',
    start: '2026-05-10',
    end: '2026-05-14',
    days: 5,
    photoCount: 40,
    places: names.map((name, i) => ({ name, bbox: box, count: 10 - i })),
    ...(country ? { country } : {}),
  });

  it('titles the trip in the book locale, with auto sources and included', () => {
    const t = retroTripFrom(suggestion(['Lisboa', 'Sintra'], 'Portugal'), 'fr');
    expect(t).toMatchObject({ id: '2026-05-10_2026-05-14', start: '2026-05-10', end: '2026-05-14', country: 'Portugal', title: 'Lisboa et Sintra', titleSource: 'auto', included: true, includedSource: 'auto', datesSource: 'auto' });
    expect(t.places.map((p) => [p.name, p.count])).toEqual([['Lisboa', 10], ['Sintra', 9]]);
    expect(retroTripFrom(suggestion(['Lisboa']), 'en').title).toBe('Trip to Lisboa');
  });

  it('uses the country alone when only country-level places are known', () => {
    expect(retroTripFrom(suggestion(['Portugal', 'Portugal'], 'Portugal'), 'fr').title).toBe('Portugal');
    expect(retroTripFrom(suggestion([]), 'fr').title).toBe('Voyage');
  });
});

describe('mergeTrips', () => {
  it('keeps user edits of an overlapping trip and refreshes the rest', () => {
    const previous = [
      trip('2026-05-10', '2026-05-14', { title: 'Lisbonne avec Mamie', titleSource: 'user', included: false, includedSource: 'user' }),
      trip('2026-08-01', '2026-08-03'),
    ];
    const fresh = [trip('2026-05-11', '2026-05-15', { places: [{ name: 'Lisbon', bbox: [-9.3, 38.6, -9, 38.85], count: 12 }] }), trip('2026-08-01', '2026-08-04')];
    const merged = mergeTrips(previous, fresh);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ id: '2026-05-11_2026-05-15', start: '2026-05-11', end: '2026-05-15', title: 'Lisbonne avec Mamie', titleSource: 'user', included: false });
    expect(merged[0]!.places[0]!.name).toBe('Lisbon');
    // Nobody edited the August trip: the fresh detection replaces it.
    expect(merged[1]).toMatchObject({ id: '2026-08-01_2026-08-04', title: 'Trip 2026-08-01', titleSource: 'auto' });
  });

  it('keeps nudged dates, and edited trips detection no longer finds', () => {
    const nudged = trip('2026-05-09', '2026-05-14', { datesSource: 'user' });
    const kept = trip('2026-10-01', '2026-10-02', { included: false, includedSource: 'user' });
    const merged = mergeTrips([nudged, kept, trip('2026-11-01', '2026-11-02')], [trip('2026-05-10', '2026-05-14')]);
    expect(merged.map((t) => [t.start, t.end])).toEqual([
      ['2026-05-09', '2026-05-14'],
      ['2026-10-01', '2026-10-02'],
    ]);
  });
});

describe('gatherAssets retrospective source (R1)', () => {
  let immich: FakeImmich;
  beforeAll(async () => {
    // Austin at home from January, a New Orleans weekend in March, Portugal in May.
    immich = await startFakeImmich({ photos: 36, homePhotos: 24 });
  });
  afterAll(async () => {
    await immich.close();
  });
  const range = { takenAfter: '2026-01-01T00:00:00.000Z', takenBefore: '2026-12-31T23:59:59.000Z' };
  const rules = (source: Record<string, unknown>): SelectionRules => SelectionRules.parse({ sources: [{ kind: 'retrospective', ...range, ...source }], chapters: 'retrospective' });

  it('gathers key and secondary people plus person-less photos on trip days only', async () => {
    const client = createImmichClient({ url: immich.url, apiKey: 'test-api-key-1234' });
    const res = await gatherAssets(client, rules({ keyPersonIds: ['person-kevin'], secondaryPersonIds: ['person-sam'] }), { locale: 'fr' });
    const retro = res.retrospective!;
    expect(retro.home).toMatchObject({ label: 'Austin', source: 'auto' });
    // The places the user can pick as home instead, the detected one first.
    expect(retro.homeOptions?.[0]).toMatchObject({ label: 'Austin', lat: retro.home!.lat, lon: retro.home!.lon });
    expect(retro.homeOptions?.some((o) => o.country === 'Portugal')).toBe(true);
    expect(retro.trips.map((t) => [t.start, t.end])).toEqual([
      ['2026-03-14', '2026-03-15'],
      ['2026-05-12', '2026-05-14'],
    ]);
    expect(retro.trips[0]!.title).toBe('Voyage à New Orleans');

    const onTrip = (day: string) => retro.trips.some((t) => t.start <= day && day <= t.end);
    const expected = immich.assets.filter((a) => {
      const withPeople = a.people?.some((p) => p.id === 'person-kevin' || p.id === 'person-sam');
      return withPeople || (!a.people?.length && onTrip(a.takenAt.slice(0, 10)));
    });
    // Burst frames other than the stack primary are skipped by toBookAsset like everywhere else.
    const ids = new Set(res.assets.map((a) => a.id));
    expect(res.assets.length).toBeGreaterThan(0);
    for (const a of res.assets) expect(expected.some((e) => e.id === a.id)).toBe(true);
    // Home photos with nobody in them stay out.
    const homeScenery = immich.assets.filter((a) => a.city === 'Austin' && !a.people?.length);
    expect(homeScenery.length).toBeGreaterThan(0);
    expect(homeScenery.some((a) => ids.has(a.id))).toBe(false);
    // Trip photos with nobody in them are in.
    expect(res.assets.some((a) => a.people.length === 0 && a.city === 'Lisbon')).toBe(true);
  });

  it('skips scenery when asked, keeps user trip edits, and warns about a key person without photos', async () => {
    const client = createImmichClient({ url: immich.url, apiKey: 'test-api-key-1234' });
    const first = await gatherAssets(client, rules({ keyPersonIds: ['person-kevin'] }), { locale: 'fr' });
    const edited = {
      ...first.retrospective!,
      trips: first.retrospective!.trips.map((t) => (t.start === '2026-05-12' ? { ...t, title: 'Portugal en famille', titleSource: 'user' as const } : t)),
    };
    const again = await gatherAssets(client, rules({ keyPersonIds: ['person-kevin', 'person-nobody'], tripScenery: false }), { retrospective: edited, locale: 'fr' });
    expect(again.retrospective!.trips.find((t) => t.start === '2026-05-12')!.title).toBe('Portugal en famille');
    expect(again.assets.every((a) => a.people.some((p) => p.id === 'person-kevin'))).toBe(true);
    expect(again.warnings.some((w) => w.includes('person-nobody'))).toBe(true);
  });

  it('keeps a home the user picked and finds the trips around it', async () => {
    const client = createImmichClient({ url: immich.url, apiKey: 'test-api-key-1234' });
    const first = await gatherAssets(client, rules({ keyPersonIds: ['person-kevin'] }), { locale: 'fr' });
    // Lisbon and Sintra are one 30 km cluster.
    const lisbon = first.retrospective!.homeOptions!.find((o) => o.country === 'Portugal')!;
    const picked = { ...first.retrospective!, home: { ...lisbon, source: 'user' as const } };
    const again = await gatherAssets(client, rules({ keyPersonIds: ['person-kevin'] }), { retrospective: picked, locale: 'fr' });
    expect(again.retrospective!.home).toMatchObject({ label: lisbon.label, source: 'user' });
    // Lisbon is home now, so May is no longer a trip; the options still offer Austin back.
    expect(again.retrospective!.trips.some((t) => t.start === '2026-05-12')).toBe(false);
    expect(again.retrospective!.homeOptions?.[0]?.label).toBe('Austin');
  });

  it('keeps the birthdays of key people for birthday chapters, and the events switch', async () => {
    const client = createImmichClient({ url: immich.url, apiKey: 'test-api-key-1234' });
    // Sam is secondary here: no birthday chapter for them.
    const secondary = await gatherAssets(client, rules({ keyPersonIds: ['person-kevin'], secondaryPersonIds: ['person-sam'] }), { locale: 'fr' });
    expect(secondary.retrospective!.birthdays).toBeUndefined();
    const key = await gatherAssets(client, rules({ keyPersonIds: ['person-kevin', 'person-sam'] }), { retrospective: { ...secondary.retrospective!, eventChapters: false }, locale: 'fr' });
    expect(key.retrospective!.birthdays).toEqual([{ personId: 'person-sam', name: 'Sam', day: '01-11' }]);
    expect(key.retrospective!.eventChapters).toBe(false);
  });
});
