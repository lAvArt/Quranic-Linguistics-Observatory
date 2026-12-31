import type { CorpusFile } from "@/lib/corpus/corpusStatic";
import type { CorpusToken } from "@/lib/schema/types";

/** One ayah's words in reading order. */
export function wordsOfAyah(tokens: readonly CorpusToken[], sura: number, ayah: number): CorpusToken[] {
  return tokens
    .filter((token) => token.sura === sura && token.ayah === ayah)
    .sort((a, b) => a.position - b.position);
}

/**
 * Positions of the words whose lemma the source does not give. Their tokens
 * carry the written stem in its place, which must not be shown as a lemma.
 */
export function positionsWithoutLemma(file: CorpusFile, sura: number, ayah: number): Set<number> {
  const missing = new Set<number>();
  const count = file.ayahWords[sura - 1]?.[ayah - 1];
  if (!count) return missing;

  let start = 0;
  for (let s = 0; s < sura - 1; s++) for (const words of file.ayahWords[s]) start += words;
  for (let a = 0; a < ayah - 1; a++) start += file.ayahWords[sura - 1][a];

  const entryAnalysis = file.entries[3];
  const analysisLemma = file.analyses[1];
  for (let i = 0; i < count; i++) {
    if (!file.lemmas[analysisLemma[entryAnalysis[file.words[start + i]]]]) missing.add(i + 1);
  }
  return missing;
}

/**
 * Word glosses by corpus position, or none at all. Quran.com splits some words
 * differently, and in those ayahs (about 435) a gloss joined by position would
 * sit under the wrong word.
 */
export function glossesByPosition(
  words: readonly { char_type_name: string; translation?: { text: string } | null }[],
  corpusWordCount: number
): Map<number, string> {
  const spoken = words.filter((word) => word.char_type_name === "word");
  if (spoken.length !== corpusWordCount) return new Map();
  return new Map(
    spoken.flatMap((word, index) => (word.translation?.text ? [[index + 1, word.translation.text] as const] : []))
  );
}

/** The word sizes an ayah may be set in, in pixels. */
export const WORD_PX_MIN = 30;
export const WORD_PX_MAX = 92;
/** A letter's width as a share of the type size: Naskh letters are narrow. */
const LETTER_WIDTH = 0.44;
/** The type's name under a word needs this much, however short the word is. */
const WORD_MIN_WIDTH = 76;
const WORD_PADDING = 28;
const LINE_HEIGHT = 1.7;

/**
 * The largest type size at which the whole ayah fits the canvas, or the
 * smallest one still easy to read when it cannot fit and has to scroll.
 *
 * @param footPx height of the details written under each word
 */
export function wordSizeFor(words: readonly string[], width: number, height: number, footPx: number): number {
  const letters = words.map((word) => word.replace(/[\p{M}ـ]/gu, "").length);
  for (let px = WORD_PX_MAX; px > WORD_PX_MIN; px -= 2) {
    let rows = 1;
    let used = 0;
    let fits = true;
    for (const count of letters) {
      const wide = Math.max(count * LETTER_WIDTH * px, WORD_MIN_WIDTH) + WORD_PADDING;
      if (wide > width) fits = false;
      if (used > 0 && used + wide > width) {
        rows += 1;
        used = 0;
      }
      used += wide;
    }
    if (fits && rows * (px * LINE_HEIGHT + footPx) <= height) return px;
  }
  return WORD_PX_MIN;
}
