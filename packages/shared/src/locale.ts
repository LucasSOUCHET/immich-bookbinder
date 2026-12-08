import { z } from 'zod';

/**
 * Locales the app speaks (M8). `en` is the historical default; `de` localises the UI and the
 * photo book (chapter titles, date ranges, captions, colophon). Place names come from Immich's
 * reverse geocoding and are shown as Immich returns them; dates and numbers go through Intl
 * with the locale's BCP-47 tag.
 */
export const Locale = z.enum(['en', 'de', 'fr']);
export type Locale = z.infer<typeof Locale>;

export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALES: readonly Locale[] = ['en', 'de', 'fr'];

export const LOCALE_LABELS: Record<Locale, string> = { en: 'English', de: 'Deutsch', fr: 'Français' };

/** Normalises anything stored or sent to a supported locale. */
export function normalizeLocale(value: string | null | undefined): Locale {
  const lang = (value ?? '').toLowerCase().split(/[-_]/)[0];
  if (lang === 'de') return 'de';
  if (lang === 'fr') return 'fr';
  return 'en';
}

/** The BCP-47 tag Intl expects: de -> de-DE, fr -> fr-FR, en -> en-US. Dates in books are read in UTC. */
export function bcp47(locale: Locale): string {
  return locale === 'de' ? 'de-DE' : locale === 'fr' ? 'fr-FR' : 'en-US';
}

const dateCache = new Map<string, Intl.DateTimeFormat>();
function fmt(locale: Locale, options: Intl.DateTimeFormatOptions, utc: boolean): Intl.DateTimeFormat {
  const key = `${bcp47(locale)}|${JSON.stringify(options)}|${utc}`;
  let f = dateCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(bcp47(locale), utc ? { ...options, timeZone: 'UTC' } : options);
    dateCache.set(key, f);
  }
  return f;
}

function parseIso(iso: string | undefined): Date | undefined {
  if (!iso) return undefined;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** "May 12, 2026" / "12. Mai 2026"; empty when unknown. Read in UTC (book dates are UTC). */
export function formatDateIn(locale: Locale, iso: string | undefined): string {
  const d = parseIso(iso);
  return d ? fmt(locale, { year: 'numeric', month: 'long', day: 'numeric' }, true).format(d) : '';
}

/** Short numeric date for the UI: "5/12/2026" (en) / "12.05.2026" (de). */
export function formatShortDateIn(locale: Locale, iso: string | null | undefined): string {
  const d = parseIso(iso ?? undefined);
  return d ? fmt(locale, { year: 'numeric', month: '2-digit', day: '2-digit' }, false).format(d) : '—';
}

/** Date + time for the UI: "May 12, 2:04 PM" / "12. Mai, 14:04". */
export function formatDateTimeIn(locale: Locale, iso: string | null | undefined): string {
  const d = parseIso(iso ?? undefined);
  return d ? fmt(locale, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }, false).format(d) : '—';
}

/**
 * Locale-aware range, e.g. "May 12 – 21, 2026" (en) or "12.–21. Mai 2026" (de); a single date when
 * both ends are the same day or one end is missing. Dates are read in UTC. Intl's narrow-space
 * dashes are replaced by plain spaces so every font renders them.
 */
export function formatDateRangeIn(locale: Locale, lo: string | undefined, hi: string | undefined): string {
  const a = parseIso(lo);
  const b = parseIso(hi);
  if (!a && !b) return '';
  if (!a || !b) return fmt(locale, { year: 'numeric', month: 'long', day: 'numeric' }, true).format((a ?? b)!);
  const [s, e] = a <= b ? [a, b] : [b, a];
  if (s.toISOString().slice(0, 10) === e.toISOString().slice(0, 10)) {
    return fmt(locale, { year: 'numeric', month: 'long', day: 'numeric' }, true).format(s);
  }
  const range = fmt(locale, { year: 'numeric', month: 'long', day: 'numeric' }, true).formatRange(s, e);
  if (locale === 'de' || locale === 'fr') {
    // de-DE yields "12.–21. Mai 2026", fr-FR "12–21 mai 2026" already; just normalise the dashes/spaces.
    return range.replace(/[  ]/g, ' ');
  }
  if (s.getUTCFullYear() === e.getUTCFullYear() && s.getUTCMonth() === e.getUTCMonth()) {
    const month = fmt(locale, { month: 'long', timeZone: 'UTC' } as Intl.DateTimeFormatOptions, true).format(s);
    return `${month} ${s.getUTCDate()} – ${e.getUTCDate()}, ${s.getUTCFullYear()}`;
  }
  return range.replace(/[  ]/g, ' ');
}

/** Grouped number: "1,234" (en) / "1.234" (de). */
export function formatNumberIn(locale: Locale, n: number): string {
  return new Intl.NumberFormat(bcp47(locale)).format(n);
}

/** Money with the currency code visible: "12.34 USD" / "12,34 USD". */
export function formatMoneyIn(locale: Locale, amount: string | number | undefined, currency: string | undefined): string {
  if (amount === undefined || amount === null || amount === '') return '—';
  const n = Number(amount);
  if (!Number.isFinite(n)) return String(amount);
  try {
    return new Intl.NumberFormat(bcp47(locale), { style: 'currency', currency: currency ?? 'USD', currencyDisplay: 'code' }).format(n);
  } catch {
    return `${n.toFixed(2)} ${currency ?? ''}`.trim();
  }
}

/** n of one thing: "1 photograph" / "1 Fotografie", "3 photographs" / "3 Fotografien". */
export function pluralIn(locale: Locale, n: number, one: string, many?: string): string {
  const word = n === 1 ? one : (many ?? `${one}s`);
  return `${formatNumberIn(locale, n)} ${word}`;
}

/** "1 photograph" / "182 photographs" localized, for the colophon. */
export function photographsLabelIn(locale: Locale, n: number): string {
  if (locale === 'de') return pluralIn(locale, n, 'Fotografie', 'Fotografien');
  if (locale === 'fr') return pluralIn(locale, n, 'photographie', 'photographies');
  return pluralIn(locale, n, 'photograph', 'photographs');
}

/** Chapter titles for day chapters: "Day 3" / "Tag 3", "Days 3–4" / "Tage 3–4", "Undated" / "Ohne Datum". */
export function dayChapterTitleIn(locale: Locale, first: number, last: number | undefined): string {
  if (locale === 'de') {
    if (last === undefined || last === first) return `Tag ${first}`;
    return `Tage ${first}–${last}`;
  }
  if (locale === 'fr') {
    if (last === undefined || last === first) return `Jour ${first}`;
    return `Jours ${first}–${last}`;
  }
  if (last === undefined || last === first) return `Day ${first}`;
  return `Days ${first}–${last}`;
}

export const UNDATED_LABELS: Record<Locale, string> = { en: 'Undated', de: 'Ohne Datum', fr: 'Sans date' };

/** R1 home-time groups: meteorological seasons, with December apart from January–February. */
export type Season = 'winter' | 'spring' | 'summer' | 'autumn' | 'yearEnd';

const SEASON_LABELS: Record<Locale, Record<Season, string>> = {
  en: { winter: 'Winter', spring: 'Spring', summer: 'Summer', autumn: 'Autumn', yearEnd: 'Year’s end' },
  de: { winter: 'Winter', spring: 'Frühling', summer: 'Sommer', autumn: 'Herbst', yearEnd: 'Jahresende' },
  fr: { winter: 'Hiver', spring: 'Printemps', summer: 'Été', autumn: 'Automne', yearEnd: 'Fin d’année' },
};

/** "Printemps" / "Spring" / "Frühling"; December reads "Fin d’année". */
export function seasonTitleIn(locale: Locale, season: Season): string {
  return SEASON_LABELS[locale][season];
}

/** "Janvier" / "January" / "Januar" for month 1–12, capitalised. */
export function monthTitleIn(locale: Locale, month: number): string {
  const name = fmt(locale, { month: 'long' }, true).format(new Date(Date.UTC(2000, month - 1, 15)));
  return name.charAt(0).toLocaleUpperCase(bcp47(locale)) + name.slice(1);
}

/** "A, B et C" / "A, B & C" / "A, B und C". */
export function joinNamesIn(locale: Locale, names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  const and = locale === 'fr' ? ' et ' : locale === 'de' ? ' und ' : ' & ';
  return `${names.slice(0, -1).join(', ')}${and}${names[names.length - 1]}`;
}

/**
 * R1 trip chapter title: "Voyage à Lisbonne" for one place, "A, B et C" for two or three,
 * "A, B et 3 autres étapes" beyond, the country alone when only country-level places are known.
 * French country prepositions (en/au/aux) are deliberately avoided; the user can edit the title.
 */
export function tripTitleIn(locale: Locale, places: readonly string[], countryOnly = false): string {
  if (places.length === 0) return locale === 'fr' ? 'Voyage' : locale === 'de' ? 'Reise' : 'Trip';
  if (countryOnly) return joinNamesIn(locale, places.slice(0, 3));
  if (places.length === 1) return locale === 'fr' ? `Voyage à ${places[0]}` : locale === 'de' ? `Reise nach ${places[0]}` : `Trip to ${places[0]}`;
  if (places.length <= 3) return joinNamesIn(locale, places);
  const more = places.length - 2;
  const tail = locale === 'fr' ? `${more} autres étapes` : locale === 'de' ? `${more} weitere Orte` : `${more} more places`;
  return joinNamesIn(locale, [places[0]!, places[1]!, tail]);
}

/** R1 Christmas chapter title. */
export function christmasTitleIn(locale: Locale): string {
  return locale === 'fr' ? 'Noël' : locale === 'de' ? 'Weihnachten' : 'Christmas';
}

/** R1 birthday chapter title: "Anniversaire d’Alex et de Sam" / "Alex & Sam’s birthday" / "Geburtstag von Alex und Sam". */
export function birthdayTitleIn(locale: Locale, names: readonly string[]): string {
  if (locale === 'fr') {
    const parts = names.map((n) => (/^[aeiouyhàâäéèêëîïôöûüœ]/i.test(n) ? `d’${n}` : `de ${n}`));
    const joined = parts.length <= 1 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}`;
    return `Anniversaire ${joined}`;
  }
  if (locale === 'de') return `Geburtstag von ${joinNamesIn(locale, names)}`;
  return `${joinNamesIn(locale, names)}’s birthday`;
}

/** Cover title of a year-in-review book: "Rétrospective 2026" / "2026 in review" / "Rückblick 2026". */
export function retrospectiveTitleIn(locale: Locale, year: number): string {
  return locale === 'fr' ? `Rétrospective ${year}` : locale === 'de' ? `Rückblick ${year}` : `${year} in review`;
}
