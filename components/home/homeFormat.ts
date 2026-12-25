import { useLocale } from "next-intl";
import { SURAH_NAMES } from "@/lib/data/surahData";

// Each root is tinted by its dominant part of speech (V2 POS spectrum).
const POS_COLOR: Record<string, string> = {
  N: "#E8924A",
  V: "#D06A86",
  ADJ: "#DD6A47",
  PRON: "#56A697",
  P: "#E6C24E",
};
export const rootColor = (s: { pos?: [string, number][] }): string =>
  POS_COLOR[s.pos?.[0]?.[0] ?? "N"] ?? "#E8924A";

/**
 * Counts in Western digits whatever the browser's region. The verse references
 * and the digits inside the message copy are Western, and a bare
 * toLocaleString() put ٨٥٤ next to 114 for a reader with an Egyptian browser.
 */
export const formatCount = (n: number): string => n.toLocaleString("en-US");

/** The same words in the full-corpus search. */
export const searchHref = (locale: string, query: string): string =>
  `/${locale}/search?q=${encodeURIComponent(query)}`;

/** Locale-aware sūrah name — Arabic script in `ar`, transliteration otherwise. */
export function useSurahName() {
  const locale = useLocale();
  return (id: number): string => {
    const s = SURAH_NAMES[id];
    if (!s) return `Sūrah ${id}`;
    return locale === "ar" ? s.arabic : s.name;
  };
}
