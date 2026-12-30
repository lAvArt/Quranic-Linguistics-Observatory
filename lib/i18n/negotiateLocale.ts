/**
 * Which language an address without a locale prefix should open in.
 *
 * The reader's own choice comes first (a cookie only the language switcher
 * writes), then what their browser asks for, then Arabic. Where they connect
 * from says nothing about what they read, so it is not consulted.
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
 * Pick a language from an Accept-Language header.
 *
 * Deliberately not a language-distance match: CLDR considers English an
 * acceptable stand-in for Urdu, Bengali or Somali, which sent those readers to
 * English when nothing in their browser had asked for it.
 */
export function negotiateLocale(header: string | null): PublicLocale {
  const wanted = (header ?? "")
    .split(",")
    .map((entry) => {
      const [tag, ...params] = entry.split(";");
      return {
        language: tag.trim().toLowerCase().split("-")[0],
        weight: parseWeight(params),
      };
    })
    .filter((entry) => entry.weight > 0)
    // Array.prototype.sort is stable, so equal weights keep header order.
    .sort((a, b) => b.weight - a.weight);

  for (const { language } of wanted) {
    if (ARABIC_TAGS.has(language)) return "ar";
    if (language === "en") return "en";
  }
  return "ar";
}

/** Case-insensitive, so /AR is corrected to /ar rather than becoming /ar/AR. */
export function hasLocalePrefix(pathname: string): boolean {
  return /^\/(ar|en|pseudo)(\/|$)/i.test(pathname);
}
