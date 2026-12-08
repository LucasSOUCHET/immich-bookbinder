import { RetroTrip, tripTitleIn, type BookAsset, type BookRetrospective, type Locale, type RetroBirthday, type RetroHome, type SelectionSource } from '@bookbinder/shared';
import type { ImmichClient, ImmichMetadataSearch } from './client.js';
import { detectTrips, fetchGeoPoints, homeCandidates, type TripSuggestion } from './trips.js';

/*
 * R1 gathering for year-in-review books. Trips are detected over every geotagged photo of the
 * period (not only the gathered ones), merged with the persisted state so user edits survive, and
 * then decide which person-less photos count as trip scenery.
 */

type RetroSource = Extract<SelectionSource, { kind: 'retrospective' }>;

export interface RetroGather {
  assets: BookAsset[];
  retrospective: BookRetrospective;
  warnings: string[];
}

const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }): boolean => a.start <= b.end && b.start <= a.end;

/** A fresh detection as persisted state, titled in the book's locale. */
export function retroTripFrom(s: TripSuggestion, locale: Locale): RetroTrip {
  const names = [...new Set(s.places.map((p) => p.name))];
  const countryOnly = s.country !== undefined && names.length > 0 && names.every((n) => n === s.country);
  return RetroTrip.parse({
    id: s.id,
    start: s.start,
    end: s.end,
    places: s.places,
    ...(s.country ? { country: s.country } : {}),
    title: tripTitleIn(locale, countryOnly ? [s.country!] : names, countryOnly),
  });
}

/**
 * Merges a fresh detection with the persisted trips by date overlap. A fresh trip that overlaps an
 * edited one keeps the user's title, subtitle, `included` and dates (when nudged); the places and
 * the auto values are refreshed. Persisted trips nobody edited and nothing overlaps are dropped.
 */
export function mergeTrips(previous: readonly RetroTrip[], fresh: readonly RetroTrip[]): RetroTrip[] {
  const edited = (t: RetroTrip): boolean => t.titleSource === 'user' || t.subtitleSource === 'user' || t.includedSource === 'user' || t.datesSource === 'user';
  const used = new Set<string>();
  const out: RetroTrip[] = [];
  for (const f of fresh) {
    const old = previous.find((p) => edited(p) && !used.has(p.id) && overlaps(p, f));
    if (!old) {
      out.push(f);
      continue;
    }
    used.add(old.id);
    out.push({
      ...f,
      ...(old.datesSource === 'user' ? { start: old.start, end: old.end, datesSource: 'user' as const } : {}),
      ...(old.titleSource === 'user' ? { title: old.title, titleSource: 'user' as const } : {}),
      ...(old.subtitleSource === 'user' ? { subtitle: old.subtitle, subtitleSource: 'user' as const } : {}),
      ...(old.includedSource === 'user' ? { included: old.included, includedSource: 'user' as const } : {}),
    });
  }
  // A trip the user nudged or excluded on purpose stays even when detection no longer finds it.
  for (const p of previous) if (edited(p) && !used.has(p.id) && !out.some((o) => overlaps(o, p))) out.push(p);
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

/** Birthdays (month and day) of the key people who have one in Immich; [] when people cannot be listed. */
export async function keyBirthdays(client: ImmichClient, keyPersonIds: readonly string[]): Promise<RetroBirthday[]> {
  if (keyPersonIds.length === 0) return [];
  let people: Awaited<ReturnType<ImmichClient['getPeople']>>['people'];
  try {
    people = (await client.getPeople({ withHidden: true })).people;
  } catch {
    return [];
  }
  const out: RetroBirthday[] = [];
  for (const id of keyPersonIds) {
    const p = people.find((x) => x.id === id);
    const day = p?.birthDate?.slice(5, 10);
    if (p && p.name && day && /^\d{2}-\d{2}$/.test(day)) out.push({ personId: p.id, name: p.name, day });
  }
  return out;
}

/** Local calendar day of a photo, as the chapter planner reads it. */
const dayOf = (a: BookAsset): string | undefined => a.takenAt?.slice(0, 10);

export async function gatherRetrospective(
  client: ImmichClient,
  source: RetroSource,
  base: ImmichMetadataSearch,
  toAsset: (raw: Awaited<ReturnType<ImmichClient['searchMetadataAll']>>[number]) => BookAsset | undefined,
  previous: BookRetrospective | undefined,
  locale: Locale,
): Promise<RetroGather> {
  const warnings: string[] = [];
  const range = { takenAfter: source.takenAfter, takenBefore: source.takenBefore };

  // 1. Trips over every geotagged photo of the period.
  const points = await fetchGeoPoints(client, new Date(source.takenAfter), new Date(source.takenBefore));
  const userHome = previous?.home?.source === 'user' ? previous.home : undefined;
  const homeOptions = homeCandidates(points);
  const detected = homeOptions[0];
  const home: RetroHome | undefined = userHome ?? (detected ? { ...detected, source: 'auto' } : undefined);
  const fresh = points.length > 0 ? detectTrips(points, home ? { home } : {}).map((t) => retroTripFrom(t, locale)) : [];
  const trips = mergeTrips(previous?.trips ?? [], fresh);
  if (points.length === 0) warnings.push('No photo of the period has a GPS position, so no trips could be found; the chapters follow the seasons.');
  const birthdays = await keyBirthdays(client, source.keyPersonIds);
  const retrospective: BookRetrospective = {
    ...(home ? { home } : {}),
    ...(homeOptions.length > 0 ? { homeOptions } : {}),
    homeGrouping: previous?.homeGrouping ?? 'season',
    trips,
    homeTitles: previous?.homeTitles ?? {},
    ...(birthdays.length > 0 ? { birthdays } : {}),
    ...(previous?.eventChapters !== undefined ? { eventChapters: previous.eventChapters } : {}),
  };

  // 2. Key and secondary people, one query each (Immich personIds means "all of").
  const byId = new Map<string, BookAsset>();
  const add = (a: BookAsset | undefined): void => {
    if (a && !byId.has(a.id)) byId.set(a.id, a);
  };
  for (const personId of source.keyPersonIds) {
    const found = await client.searchMetadataAll({ ...base, ...range, personIds: [personId] });
    if (found.length === 0) warnings.push(`A key person (${personId}) has no photos in this period.`);
    for (const raw of found) add(toAsset(raw));
  }
  for (const personId of source.secondaryPersonIds)
    for (const raw of await client.searchMetadataAll({ ...base, ...range, personIds: [personId] })) add(toAsset(raw));

  // 3. Trip scenery: photos with no recognised person, only on the days of an included trip.
  const included = trips.filter((t) => t.included);
  if (source.tripScenery && included.length > 0) {
    for (const raw of await client.searchMetadataAll({ ...base, ...range })) {
      const a = toAsset(raw);
      if (!a || a.people.length > 0 || byId.has(a.id)) continue;
      const day = dayOf(a);
      if (day && included.some((t) => t.start <= day && day <= t.end)) add(a);
    }
  }
  return { assets: [...byId.values()], retrospective, warnings };
}
