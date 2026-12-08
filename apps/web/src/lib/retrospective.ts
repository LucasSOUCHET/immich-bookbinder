import { retrospectiveTitleIn, type HomeGrouping, type Locale } from '@bookbinder/shared';
import type { CreateBookInput, SourceInput } from './queries.ts';

/** R1: a year in review is a thicker book than the 48-page default. */
export const RETRO_TARGET_PAGES = 96;

/** From December on the year is nearly done: suggest it; before, suggest last year. */
export function defaultRetroYear(now: Date = new Date()): number {
  const y = now.getUTCFullYear();
  return now.getUTCMonth() === 11 ? y : y - 1;
}

/** The ten calendar years up to now, newest first. */
export function retroYears(now: Date = new Date()): number[] {
  const y = now.getUTCFullYear();
  return Array.from({ length: 10 }, (_, i) => y - i);
}

export interface RetroForm {
  year: number;
  keyIds: string[];
  secondaryIds: string[];
  tripScenery: boolean;
  grouping: HomeGrouping;
  locale: Locale;
}

type RetroInput = Pick<CreateBookInput, 'title' | 'retrospective'> & {
  rules: NonNullable<CreateBookInput['rules']>;
};

/** The create-book fields of a year in review: one retrospective source, key people featured. */
export function retrospectiveInput(form: RetroForm): RetroInput {
  const secondary = form.secondaryIds.filter((id) => !form.keyIds.includes(id));
  const source: SourceInput = {
    kind: 'retrospective',
    takenAfter: `${form.year}-01-01T00:00:00.000Z`,
    takenBefore: `${form.year}-12-31T23:59:59.999Z`,
    keyPersonIds: form.keyIds,
    secondaryPersonIds: secondary,
    tripScenery: form.tripScenery,
  };
  return {
    title: retrospectiveTitleIn(form.locale, form.year),
    rules: {
      sources: [source],
      chapters: 'retrospective',
      targetPages: RETRO_TARGET_PAGES,
      featuredPersonIds: form.keyIds,
      secondaryPersonIds: secondary,
    },
    retrospective: { homeGrouping: form.grouping, trips: [], homeTitles: {} },
  };
}
