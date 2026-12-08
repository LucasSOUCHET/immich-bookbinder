# R1: year-in-review books ("Rétrospective 2026")

Status: **implemented in the fork** (not upstream yet). How it works today: [selection.md](../selection.md#year-in-review-r1).

Goal: one wizard choice that turns "these people, this period" into a finished book. The
key people are always in it and the secondary people fill it out. Trips become chapters
("Voyage à Lisbonne") and the time at home is grouped by season. Every generated title can be
edited, and an edit survives later re-runs.

Read `CLAUDE.md` first. Prerequisites in the fork:

- the tvonessen locale work (`packages/shared/src/locale.ts`) is merged, with a `fr` locale added;
- the Immich spec is on 3.4.x.

## Existing seams

- **Sources:**
  - `SelectionSource` union in `packages/shared/src/book.ts`; gathering in
    `apps/server/src/immich/gather.ts`;
  - `people` queries once per person (Immich `personIds` means "all of"), and `trip` filters by
    `takenAfter`/`takenBefore`.
- **Trip detection:** `detectTrips` in `apps/server/src/immich/trips.ts`. It is pure and already
  unit-tested:
  - home = the 30 km cluster seen on the most distinct days;
  - a day is "away" when ≥ 60 % of its photos are > 60 km from home;
  - runs of away days with gaps ≤ 2 days form a trip;
  - ≥ 2 days, or ≥ 30 photos for a single day;
  - places are 25 km clusters named by `mostCommon(city) ?? country`.

  `fetchGeoPoints` reads the timeline buckets with coordinates: one call per month, so a year
  costs about 12 requests.

- **Chapters:** `planChapters` in `packages/shared/src/chapters.ts`. It is pure and shared by the
  picker, the paginator and the review page:
  - modes are `auto | places | days | none`;
  - `maxChaptersFor(targetPages)` = one per 8 pages, between 1 and 12;
  - each chapter costs an opener spread.
- **People score:** `peopleScore` in `packages/scoring/src/score.ts`:
  - a featured person gives 0.9, another named person 0.75, unnamed faces 0.6, no face 0.45;
  - then face size, centring and cropping adjust the score;
  - `pick.ts` guarantees every featured person at least one appearance.
- **Wizard:** `apps/web/src/pages/NewBook.tsx` (`SOURCES` list, `sourceFor…` builders around
  line 848). Review: `apps/web/src/pages/Review.tsx`. Openers: the `chapter-photo` and
  `chapter-title` templates; titles can already be typed over in the editor.

## Model

### Source

```ts
z.object({
  kind: z.literal('retrospective'),
  takenAfter: z.iso.datetime(), // wizard default: Jan 1 of the chosen year, local midnight
  takenBefore: z.iso.datetime(), // wizard default: Dec 31, 23:59:59
  keyPersonIds: z.array(Id).min(1),
  secondaryPersonIds: z.array(Id).default([]),
  /** Also take photos with no recognised person, but only on trip days (landscapes, food, signs). */
  tripScenery: z.boolean().default(true),
});
```

### Rules

The rules gain `secondaryPersonIds` as a generic field, usable by any book. A `retrospective`
source copies its key people into `featuredPersonIds` and its secondary people into
`secondaryPersonIds`, the same way a People book features its people today.

`ChapterMode` gains `'retrospective'`.

### Per-book state

New `BookRetrospective` state, persisted with the book:

```ts
{
  home: { lat, lon, label, source: 'auto' | 'user' },
  homeGrouping: 'season' | 'month',          // default 'season'
  trips: Array<{
    id: string,                              // `${start}_${end}`, stable across re-runs
    start: string, end: string,              // YYYY-MM-DD local, inclusive
    places: TripPlaceSuggestion[],
    title: string,                           // generated, localized
    titleSource: 'auto' | 'user',
    subtitle?: string, subtitleSource?: 'auto' | 'user',
    included: boolean,                       // false = folded back into home time
  }>,
  homeTitles: Record<string, string>,        // user titles for home chapters, keyed by chapter id
}
```

Why persist instead of recomputing inside `planChapters`:

- trips have to be known **before** gathering, to decide which person-less photos are trip
  scenery;
- detection needs every geotagged photo of the period, not only the gathered ones;
- the user edits trips: renaming, excluding, adjusting dates.

`planChapters` stays pure: in `retrospective` mode it takes the persisted trips and home as
input.

## Gathering

1. **Trip detection.** `fetchGeoPoints(takenAfter, takenBefore)` → `detectTrips` with the
   default options → `BookRetrospective.trips`. Home is detected the same way unless
   `home.source === 'user'`.
2. **Merge on re-gather.** Merge the new trips with the persisted ones by date overlap. A trip
   whose dates overlap an edited trip keeps the user's `title`, `subtitle` and `included`; the
   dates and places are refreshed.
3. **People.** For each key and each secondary person: `searchMetadataAll({ personIds: [id],
takenAfter, takenBefore })`, then union the results.
4. **Trip scenery** (`tripScenery`):
   - query `searchMetadataAll({ takenAfter, takenBefore })` and keep the photos with **no
     recognised person** whose local day falls inside an included trip;
   - photos that only show other people (not key, not secondary) are left out everywhere.
5. **Warnings.** Shown when:
   - the period has no geotagged photos: no trips are possible, and the book falls back to
     season chapters only;
   - a key person has zero photos in the period.

Immich permissions: nothing new. `timeline.read` and `asset.read` are already required.

## Scoring

`peopleScore` gains a secondary tier:

| Photo shows                                              | Base                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------ |
| a key person (`featuredPersonIds`)                       | 0.9 (unchanged)                                              |
| a secondary person (`secondaryPersonIds`), no key person | **0.82**                                                     |
| other named people only                                  | 0.75 (unchanged; only reachable outside retrospective books) |
| unnamed faces                                            | 0.6                                                          |
| no face (trip scenery)                                   | 0.45                                                         |

- Key people keep the "appears at least once" guarantee; secondary people get no guarantee.
- The `people-first` preset is the default for retrospective books.
- **Scenery quota:** person-less photos get an extra penalty in the picker past **35 %** of a trip
  chapter's picks. A tunable constant, so a hiking trip does not become a landscape book.

## Chapters (`mode: 'retrospective'`)

1. **Trips.** Each included trip is a chapter.
2. **Home time.** Every photo outside included trips is home time. It is split at season
   boundaries:
   - meteorological seasons: Dec–Feb, Mar–May, Jun–Aug, Sep–Nov;
   - inside a calendar year, January–February and December are two separate winter chapters;
   - or by month with `homeGrouping: 'month'`.

   A home chapter is a **maximal chronological run** of home photos in one season, so the book
   stays strictly chronological.

3. **Short home runs.** A home run below `max(3 photos, 3 % of the book)` merges into the
   preceding chapter (the "back home" tail of a trip), or into the following one at the start of
   the book.
4. **Chapter cap:** `maxChaptersFor(targetPages)`. While the plan has more chapters than the cap:
   1. exclude (`included = false`) the trip with the fewest photos. Its photos fold into the home
      run around it, and the review page shows it as "Folded into Spring, not enough pages";
   2. once no trip is left to exclude, merge the two smallest **adjacent** home chapters (spring
      and summer, with no trip between them).
5. **Default size.** The wizard proposes **96 pages**, which allows the cap of 12 chapters.
   48 pages give 6 chapters, which is too few for a year with 4 seasons and several trips.
   Lulu casewrap goes up to 800 pages.

### Titles (`fr` locale; `en` equivalents in parentheses)

| Chapter                         | Title                                                                                                   | Subtitle                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| trip, 1 place                   | `Voyage à {place}` (Trip to {place})                                                                    | date range, plus the country when it is not the home country |
| trip, 2–3 places                | `{A}, {B} et {C}`                                                                                       | same                                                         |
| trip, more places               | `{A}, {B} et {n} autres étapes`                                                                         | same                                                         |
| trip, country-level places only | `{country}`                                                                                             | same, without the country                                    |
| home, season                    | `Printemps`, `Été`, `Automne`, `Hiver`, `Fin d'année` (December)                                        | date range                                                   |
| home, month                     | `Janvier` … `Décembre`                                                                                  | —                                                            |
| book (cover)                    | `Rétrospective {year}` (`{year} in review`); `{start} – {end}` when the period is not one calendar year | names of the key people                                      |

- French prepositions for countries (en/au/aux) are deliberately avoided; the user can edit the
  title.
- Place names come from Immich reverse geocoding (GeoNames) and are shown as Immich returns
  them.

### Editing

- **On the review page, before layout,** a "Chapters" panel lists the planned chapters in order.
  Each row has:
  - the title and subtitle, editable inline (sets `titleSource: 'user'`);
  - a trip toggle (`included`);
  - a date-range nudge for trips (± days);
  - the photo counts (picked / total).

  Changing a trip re-runs the picker from cached analysis, like the existing rule toggles.

- **In the editor,** typing over an opener title writes back to the same state (the trip or
  `homeTitles`), so a later re-layout keeps it.
- **Home:** the panel shows the detected home ("Maison : Springfield, 212 jours"). The user can pick
  another city from the gathered photos' places, which sets `home.source = 'user'` and re-runs
  trip detection.

## Wizard

A new `SOURCES` entry, **"Rétrospective"**:

1. **Period.** A year picker, defaulting to the current year if it is December, otherwise the
   previous year, with "custom range" as an alternative.
2. **Key people.** A face grid (existing people picker), at least one.
3. **Secondary people.** The same grid; people already chosen as key are disabled.
4. **Options:**
   - trip scenery: on;
   - home grouping: season or month;
   - pages: 96;
   - format and theme: the existing steps.
5. **Create.** Creating the book runs gather → analysis → selection, then opens the review page
   with the Chapters panel expanded.

## Judgement calls already made

- Trips and home are persisted, not recomputed inside `planChapters`, so they can be edited and
  scenery gathering can depend on them.
- The book is strictly chronological: home chapters are runs, not season buckets that would
  reorder photos.
- Person-less photos are included only during trips. At home they are mostly noise (screenshots
  are already excluded by type, but documents, receipts and the like remain).
- No AI is required. The optional M7 Claude titles may later propose chapter titles; a user edit
  always wins.

## Events inside home time

Added after the first release: birthdays of key people (Immich person birth dates), Christmas
(December 24–26) and busy days (three times the median home day) get their own chapter from three
photos. Trips win over events, and events fold first under the chapter cap. Details:
[selection.md](../selection.md#year-in-review-r1).

## Out of scope (later)

- Several homes (a holiday house), and moving house mid-year.
- Per-person yearbooks ("Alex 2026") with key people only and no secondary people. This is
  already possible with this model and needs no extra code.

## Acceptance criteria

- **Tests on synthetic data** (pure TypeScript):
  - `planChapters` retrospective mode: trips, season splitting, December/January split, short-run
    merge, cap with trip exclusion then home merge, user titles kept across re-plans;
  - `peopleScore` with the secondary tier;
  - the scenery quota in `pick.ts`;
  - trip merge on re-gather (edited title kept when dates overlap);
  - `gather.ts` retrospective source (fake Immich: key, secondary and scenery filtering).
- **Locale:** the `fr` strings above, with the `en` fallbacks.
- **Docs:** `docs/selection.md` gains a "Retrospective" section; README roadmap gains an R1 row.
- **Real-library check:** "Rétrospective 2025" from the homelab Immich (v3.4.2, read-only key):
  - the trips found match the real ones;
  - there is no chapter under 4 pages;
  - every key person appears;
  - `pnpm check` passes.

## Open questions for review

1. Person-less photos only during trips (default), never, or always?
2. Home time by season (default, ≤ 5 chapters) or by month (≤ 12, needs more pages)?
3. Default size 96 pages: fine, or keep the 48-page default and let the cap exclude more trips?
4. Scenery quota of 35 % per trip chapter: right ballpark?
5. Title for a December home chapter: `Fin d'année` or `Hiver`?
