/**
 * The meaning shown for a chosen word, from the nearest level that has one:
 * the word as written here, then the dictionary word (lemma), then the root.
 * Nothing is made up: with no recorded meaning at any level there is none.
 */

import type { NameStatsIndex } from "@/lib/corpus/nameStatsClient";
import { ROOT_GLOSSES_AR } from "@/lib/data/rootGlossesAr";
import { normalizeArabicForSearch } from "@/lib/search/arabicNormalize";
import { rootSense } from "@/lib/search/engine/rootSenses";

export type MeaningLevel = "form" | "word" | "root";

export interface Meaning {
  level: MeaningLevel;
  text: string;
  /** Language of `text`, which is not always the reader's. */
  lang: "ar" | "en";
}

export interface MeaningSources {
  /** English gloss of the word as it is written in this ayah. */
  form?: string | null;
  /** English meaning of the dictionary word (lemma). */
  word?: string | null;
  /** Arabic meaning of the root. */
  rootAr?: string | null;
  /** English meaning of the root. */
  rootEn?: string | null;
}

/**
 * An Arabic reader gets an Arabic meaning when any level has one, even a wider
 * one, and otherwise the nearest English one. An English reader never gets the
 * Arabic.
 */
export function pickMeaning(locale: string, sources: MeaningSources): Meaning | null {
  if (locale === "ar" && sources.rootAr) return { level: "root", text: sources.rootAr, lang: "ar" };
  const english: [MeaningLevel, string | null | undefined][] = [
    ["form", sources.form],
    ["word", sources.word],
    ["root", sources.rootEn],
  ];
  for (const [level, text] of english) {
    if (text?.trim()) return { level, text: text.trim(), lang: "en" };
  }
  return null;
}

// Inside a root every alif or hamza letter stands for the hamza: join on that.
const hamzaKey = (root: string) => root.replace(/[اأإآٱئؤ]/g, "ء");
const arabicByKey = new Map(Object.entries(ROOT_GLOSSES_AR).map(([root, text]) => [hamzaKey(root), text]));

/** The recorded meanings of a root, in both languages. */
export function rootMeanings(root: string): { rootAr: string | null; rootEn: string | null } {
  if (!root) return { rootAr: null, rootEn: null };
  return {
    rootAr: ROOT_GLOSSES_AR[root] ?? arabicByKey.get(hamzaKey(root)) ?? null,
    rootEn: rootSense(root),
  };
}

/** The English meaning of a name, which has a dictionary word and no root. */
export function nameMeaning(index: NameStatsIndex, lemma: string): string | null {
  const key = normalizeArabicForSearch(lemma);
  const entry = index.names[key] ?? index.names[index.aliasIndex?.[key] ?? ""];
  if (entry?.kind === "name" && entry.gloss) return entry.gloss;
  const same = Object.values(index.names).find(
    (e) => e.kind === "name" && normalizeArabicForSearch(e.lemma) === key,
  );
  return same?.gloss ?? null;
}
