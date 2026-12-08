import { describe, expect, it } from 'vitest';
import {
  dayChapterTitleIn,
  formatDateRangeIn,
  formatDateTimeIn,
  formatMoneyIn,
  formatNumberIn,
  formatShortDateIn,
  normalizeLocale,
  joinNamesIn,
  monthTitleIn,
  photographsLabelIn,
  retrospectiveTitleIn,
  seasonTitleIn,
  tripTitleIn,
} from './locale.js';

describe('locale', () => {
  it('normalises BCP-47 tags to the supported locales', () => {
    expect(normalizeLocale('de')).toBe('de');
    expect(normalizeLocale('de-DE')).toBe('de');
    expect(normalizeLocale('de-AT')).toBe('de');
    expect(normalizeLocale('en-US')).toBe('en');
    expect(normalizeLocale('fr-FR')).toBe('fr');
    expect(normalizeLocale('fr')).toBe('fr');
    expect(normalizeLocale('es-ES')).toBe('en');
    expect(normalizeLocale(undefined)).toBe('en');
  });

  it('formats single dates per locale (UTC for book dates)', () => {
    expect(formatDateRangeIn('en', '2026-05-12T10:00:00Z', '2026-05-12T18:00:00Z')).toBe('May 12, 2026');
    expect(formatDateRangeIn('de', '2026-05-12T10:00:00Z', '2026-05-12T18:00:00Z')).toBe('12. Mai 2026');
  });

  it('formats ranges per locale', () => {
    const en = formatDateRangeIn('en', '2026-05-12T00:00:00Z', '2026-05-21T00:00:00Z');
    expect(en).toBe('May 12 – 21, 2026');
    const de = formatDateRangeIn('de', '2026-05-12T00:00:00Z', '2026-05-21T00:00:00Z');
    expect(de).toBe('12.–21. Mai 2026');
    const crossYear = formatDateRangeIn('de', '2026-12-30T00:00:00Z', '2027-01-02T00:00:00Z');
    expect(crossYear).toContain('2026');
    expect(crossYear).toContain('2027');
    expect(formatDateRangeIn('en', undefined, undefined)).toBe('');
  });

  it('formats numbers and money per locale', () => {
    expect(formatNumberIn('en', 1234567)).toBe('1,234,567');
    expect(formatNumberIn('de', 1234567)).toBe('1.234.567');
    expect(formatMoneyIn('en', '12.34', 'USD')).toBe('USD 12.34');
    expect(formatMoneyIn('de', '12.34', 'EUR')).toBe('12,34 EUR');
  });

  it('formats UI date-times per locale', () => {
    expect(formatDateTimeIn('en', '2026-05-12T14:04:00Z')).toMatch(/May 12, 2026/);
    expect(formatShortDateIn('de', '2026-05-12T14:04:00Z')).toBe('12.05.2026');
    expect(formatShortDateIn('en', '2026-05-12T14:04:00Z')).toBe('05/12/2026');
  });

  it('labels day chapters and photo counts per locale', () => {
    expect(dayChapterTitleIn('en', 3, undefined)).toBe('Day 3');
    expect(dayChapterTitleIn('en', 3, 4)).toBe('Days 3–4');
    expect(dayChapterTitleIn('de', 3, undefined)).toBe('Tag 3');
    expect(dayChapterTitleIn('de', 3, 4)).toBe('Tage 3–4');
    expect(photographsLabelIn('en', 182)).toBe('182 photographs');
    expect(photographsLabelIn('de', 182)).toBe('182 Fotografien');
    expect(photographsLabelIn('de', 1)).toBe('1 Fotografie');
  });

  it('speaks French (fr)', () => {
    expect(formatDateRangeIn('fr', '2026-05-12T10:00:00Z', '2026-05-12T18:00:00Z')).toBe('12 mai 2026');
    expect(formatDateRangeIn('fr', '2026-05-12T00:00:00Z', '2026-05-21T00:00:00Z')).toBe('12–21 mai 2026');
    expect(dayChapterTitleIn('fr', 3, undefined)).toBe('Jour 3');
    expect(dayChapterTitleIn('fr', 3, 4)).toBe('Jours 3–4');
    expect(photographsLabelIn('fr', 1)).toBe('1 photographie');
    expect(photographsLabelIn('fr', 182)).toBe('182 photographies');
  });
});

describe('year-in-review strings (R1)', () => {
  it('names seasons, with December as the year end', () => {
    expect(seasonTitleIn('fr', 'spring')).toBe('Printemps');
    expect(seasonTitleIn('fr', 'summer')).toBe('Été');
    expect(seasonTitleIn('fr', 'yearEnd')).toBe('Fin d’année');
    expect(seasonTitleIn('en', 'autumn')).toBe('Autumn');
    expect(seasonTitleIn('de', 'winter')).toBe('Winter');
  });

  it('names months, capitalised', () => {
    expect(monthTitleIn('fr', 1)).toBe('Janvier');
    expect(monthTitleIn('fr', 8)).toBe('Août');
    expect(monthTitleIn('en', 12)).toBe('December');
    expect(monthTitleIn('de', 3)).toBe('März');
  });

  it('joins names with the locale conjunction', () => {
    expect(joinNamesIn('fr', [])).toBe('');
    expect(joinNamesIn('fr', ['A'])).toBe('A');
    expect(joinNamesIn('fr', ['A', 'B', 'C'])).toBe('A, B et C');
    expect(joinNamesIn('en', ['A', 'B'])).toBe('A & B');
    expect(joinNamesIn('de', ['A', 'B'])).toBe('A und B');
  });

  it('titles trips by their places', () => {
    expect(tripTitleIn('fr', [])).toBe('Voyage');
    expect(tripTitleIn('fr', ['Lisbonne'])).toBe('Voyage à Lisbonne');
    expect(tripTitleIn('en', ['Lisbon'])).toBe('Trip to Lisbon');
    expect(tripTitleIn('de', ['Lissabon'])).toBe('Reise nach Lissabon');
    expect(tripTitleIn('fr', ['Lisbonne', 'Sintra'])).toBe('Lisbonne et Sintra');
    expect(tripTitleIn('fr', ['Lisbonne', 'Sintra', 'Porto'])).toBe('Lisbonne, Sintra et Porto');
    expect(tripTitleIn('fr', ['A', 'B', 'C', 'D', 'E'])).toBe('A, B et 3 autres étapes');
    expect(tripTitleIn('en', ['A', 'B', 'C', 'D'])).toBe('A, B & 2 more places');
    expect(tripTitleIn('fr', ['Portugal'], true)).toBe('Portugal');
    expect(tripTitleIn('fr', ['Espagne', 'Portugal'], true)).toBe('Espagne et Portugal');
  });

  it('titles the book', () => {
    expect(retrospectiveTitleIn('fr', 2026)).toBe('Rétrospective 2026');
    expect(retrospectiveTitleIn('en', 2026)).toBe('2026 in review');
    expect(retrospectiveTitleIn('de', 2026)).toBe('Rückblick 2026');
  });
});
