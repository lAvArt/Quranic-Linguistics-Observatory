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
