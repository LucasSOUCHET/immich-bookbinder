import { describe, expect, it } from 'vitest';
import { defaultRetroYear, retroYears, retrospectiveInput, RETRO_TARGET_PAGES } from './retrospective.ts';

describe('year-in-review wizard helpers (R1)', () => {
  it('suggests this year from December on, last year before', () => {
    expect(defaultRetroYear(new Date('2026-12-08T10:00:00Z'))).toBe(2026);
    expect(defaultRetroYear(new Date('2026-11-30T10:00:00Z'))).toBe(2025);
    expect(defaultRetroYear(new Date('2027-01-03T10:00:00Z'))).toBe(2026);
  });

  it('offers the last ten years, newest first', () => {
    const years = retroYears(new Date('2026-12-08T10:00:00Z'));
    expect(years).toHaveLength(10);
    expect(years[0]).toBe(2026);
    expect(years[9]).toBe(2017);
  });

  it('builds the book input: source, rules, title and grouping', () => {
    const input = retrospectiveInput({
      year: 2025,
      keyIds: ['k1', 'k2'],
      secondaryIds: ['k2', 's1'],
      tripScenery: true,
      grouping: 'month',
      locale: 'fr',
    });
    expect(input.rules.sources).toEqual([
      {
        kind: 'retrospective',
        takenAfter: '2025-01-01T00:00:00.000Z',
        takenBefore: '2025-12-31T23:59:59.999Z',
        keyPersonIds: ['k1', 'k2'],
        secondaryPersonIds: ['s1'],
        tripScenery: true,
      },
    ]);
    expect(input.rules).toMatchObject({
      chapters: 'retrospective',
      targetPages: RETRO_TARGET_PAGES,
      featuredPersonIds: ['k1', 'k2'],
      secondaryPersonIds: ['s1'],
    });
    expect(RETRO_TARGET_PAGES).toBe(96);
    expect(input.retrospective).toEqual({ homeGrouping: 'month', trips: [], homeTitles: {} });
    expect(input.title).toBe('Rétrospective 2025');
  });

  it('titles the book in its own language', () => {
    const base = { year: 2026, keyIds: ['k'], secondaryIds: [], tripScenery: false, grouping: 'season' as const };
    expect(retrospectiveInput({ ...base, locale: 'en' }).title).toBe('2026 in review');
    expect(retrospectiveInput({ ...base, locale: 'de' }).title).toBe('Rückblick 2026');
  });
});
