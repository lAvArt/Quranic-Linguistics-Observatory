import type { CorpusToken } from "@/lib/schema/types";

export interface ReaderAyah {
  ayah: number;
  words: CorpusToken[];
  /** The words joined by spaces, exactly as the page shows them. */
  text: string;
  /** Where each word begins in `text`. */
  starts: number[];
}

/** A surah's ayahs in order, ready to be set as running text. */
export function ayahsOfSurah(tokens: readonly CorpusToken[], sura: number): ReaderAyah[] {
  const byAyah = new Map<number, CorpusToken[]>();
  for (const token of tokens) {
    if (token.sura !== sura) continue;
    const words = byAyah.get(token.ayah);
    if (words) words.push(token);
    else byAyah.set(token.ayah, [token]);
  }
  return [...byAyah]
    .sort(([a], [b]) => a - b)
    .map(([ayah, words]) => {
      words.sort((a, b) => a.position - b.position);
      const starts: number[] = [];
      let length = 0;
      for (const word of words) {
        starts.push(length);
        length += word.text.length + 1;
      }
      return { ayah, words, text: words.map((word) => word.text).join(" "), starts };
    });
}

/** Index of the word a text offset falls in; the space after a word belongs to it. */
export function wordIndexAt(ayah: Pick<ReaderAyah, "starts">, offset: number): number {
  let low = 0;
  let high = ayah.starts.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (ayah.starts[middle] <= offset) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** The word before or after this one, across ayah ends but not out of the surah. */
export function neighbourWord(
  ayahs: readonly ReaderAyah[],
  at: { ayah: number; position: number },
  step: 1 | -1
): { ayah: number; position: number } | null {
  const current = ayahs.findIndex((entry) => entry.ayah === at.ayah);
  if (current < 0) return null;
  const position = at.position + step;
  if (position >= 1 && position <= ayahs[current].words.length) return { ayah: at.ayah, position };
  const next = ayahs[current + step];
  return next ? { ayah: next.ayah, position: step === 1 ? 1 : next.words.length } : null;
}

/**
 * The basmala said before a surah: the words of 1:1. Al-Fatihah counts it as
 * its own first ayah and At-Tawbah has none, so neither gets one here.
 */
export function openingBasmala(tokens: readonly CorpusToken[], sura: number): string | null {
  if (sura === 1 || sura === 9) return null;
  const words = tokens.filter((token) => token.sura === 1 && token.ayah === 1);
  return words.length > 0 ? words.sort((a, b) => a.position - b.position).map((word) => word.text).join(" ") : null;
}

export interface ReadingPlace {
  surah: number;
  ayah: number;
}

export const LAST_READ_KEY = "quran-corpus-last-read";

/** Where the reader left off on this device, or null. */
export function readLastRead(): ReadingPlace | null {
  try {
    const { surah, ayah } = JSON.parse(localStorage.getItem(LAST_READ_KEY) ?? "null") ?? {};
    const valid = (value: unknown, max: number) => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= max;
    return valid(surah, 114) && valid(ayah, 286) ? { surah, ayah } : null;
  } catch {
    return null;
  }
}

export function writeLastRead({ surah, ayah }: ReadingPlace): void {
  try {
    localStorage.setItem(LAST_READ_KEY, JSON.stringify({ surah, ayah }));
  } catch {
    // Reading goes on without a remembered place.
  }
}

export const TEXT_SIZES = [22, 25, 28, 32, 37, 43] as const;
const TEXT_SIZE_KEY = "quran-reader-text-size";

/** The chosen step of TEXT_SIZES, or `fallback` when none was chosen here. */
export function readTextSize(fallback: number): number {
  try {
    const stored = localStorage.getItem(TEXT_SIZE_KEY);
    const step = Number(stored);
    return stored !== null && Number.isInteger(step) && step >= 0 && step < TEXT_SIZES.length ? step : fallback;
  } catch {
    return fallback;
  }
}

export function writeTextSize(step: number): void {
  try {
    localStorage.setItem(TEXT_SIZE_KEY, String(step));
  } catch {
    // The size still holds until the page closes.
  }
}

const strip = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u064b-\u0655\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLowerCase()
    .replace(/[^a-z0-9\u0621-\u064a]/g, "");

const latinDigits = (value: string) => value.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660));

/** Surah ids matching a typed number, Arabic name or English name. */
export function findSurahs(
  names: Record<number, { name: string; arabic: string; meaning: string }>,
  query: string
): number[] {
  const ids = Object.keys(names).map(Number);
  const wanted = strip(latinDigits(query));
  if (!wanted) return ids;
  if (/^\d+$/.test(wanted)) return ids.filter((id) => String(id).startsWith(wanted));
  const bare = wanted.replace(/^سوره/, "").replace(/^surah?/, "") || wanted;
  return ids.filter((id) => {
    const { name, arabic, meaning } = names[id];
    return [name, arabic, meaning].some((value) => strip(value).includes(bare));
  });
}
