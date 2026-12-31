/**
 * Which language an address without a locale prefix should open in.
 *
 * The site is Arabic first. In order:
 *  1. the reader's own choice (a cookie only the language switcher writes);
 *  2. Arabic, if it is anywhere among the languages of their browser;
 *  3. Arabic, if they connect from an Arab country;
 *  4. English, if their browser asks for it;
 *  5. Arabic.
 * Many systems in Arab countries are set up in English, so an English browser
 * there says little about its reader; the switcher is one press away and wins.
 */

/** Written by the language switcher and by nothing else, so its presence
 *  always means a person chose. next-intl's NEXT_LOCALE could not say that: it
 *  was also set by a mere visit and by a location guess. */
export const LOCALE_CHOICE_COOKIE = "qo_locale";
export const LOCALE_CHOICE_MAX_AGE = 60 * 60 * 24 * 365;

export type PublicLocale = "ar" | "en";

/** Arabic and the ISO 639-3 codes browsers and systems use for its varieties. */
const ARABIC_TAGS = new Set([
  "ar", "arb", "arz", "apc", "ary", "acm", "ajp", "afb", "ars", "aeb", "apd",
]);

/** The member states of the Arab League, and Western Sahara (ISO 3166-1). */
const ARAB_COUNTRIES = new Set([
  "AE", "BH", "DJ", "DZ", "EG", "EH", "IQ", "JO", "KM", "KW", "LB", "LY",
  "MA", "MR", "OM", "PS", "QA", "SA", "SD", "SO", "SY", "TN", "YE",
]);

/** Exact match only: anything else in the cookie was not written by us. */
export function parseLocaleChoice(value?: string | null): PublicLocale | null {
  return value === "ar" || value === "en" ? value : null;
}

/** Missing weight is 1; a malformed or out-of-range one is 0 (dropped). */
function parseWeight(params: string[]): number {
  const raw = params.map((p) => p.trim()).find((p) => /^q\s*=/i.test(p));
  if (raw === undefined) return 1;
  const value = raw.slice(raw.indexOf("=") + 1).trim();
  if (!/^(\d+\.?\d*|\.\d+)$/.test(value)) return 0;
  const weight = Number(value);
  return weight <= 1 ? weight : 0;
}

/**
 * Pick a language from an Accept-Language header and the visitor's country, a
 * two-letter code (Vercel sends it as x-vercel-ip-country; null elsewhere).
 *
 * Deliberately not a language-distance match: CLDR considers English an
 * acceptable stand-in for Urdu, Bengali or Somali, which sent those readers to
 * English when nothing in their browser had asked for it.
 */
export function negotiateLocale(header: string | null, country: string | null = null): PublicLocale {
  const wanted = new Set((header ?? "")
    .split(",")
    .map((entry) => {
      const [tag, ...params] = entry.split(";");
      return {
        language: tag.trim().toLowerCase().split("-")[0],
        weight: parseWeight(params),
      };
    })
    .filter((entry) => entry.weight > 0)
    .map((entry) => entry.language));

  if ([...wanted].some((language) => ARABIC_TAGS.has(language))) return "ar";
  if (country && ARAB_COUNTRIES.has(country.trim().toUpperCase())) return "ar";
  return wanted.has("en") ? "en" : "ar";
}

/** Case-insensitive, so /AR is corrected to /ar rather than becoming /ar/AR. */
export function hasLocalePrefix(pathname: string): boolean {
  return /^\/(ar|en|pseudo)(\/|$)/i.test(pathname);
}
