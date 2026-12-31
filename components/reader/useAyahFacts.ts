"use client";

import { useEffect, useState } from "react";
import { quranApi } from "@/lib/api/quranApi";
import { loadCorpusFile } from "@/lib/corpus/corpusStatic";
import { glossesByPosition, positionsWithoutLemma } from "@/lib/viz/ayahWords";

export interface AyahFacts {
  /** The word's short English gloss, where Quran.com splits the ayah as the corpus does. */
  glossAt: (position: number) => string | undefined;
  /** False when the corpus gives no lemma and the token carries a stand-in. */
  hasLemma: (position: number) => boolean;
}

/** What the corpus tokens leave out about one ayah's words. */
export function useAyahFacts(surahId: number, ayah: number | null, wordCount: number, locale: string): AyahFacts {
  const key = `${surahId}:${ayah}`;
  const [glosses, setGlosses] = useState<{ key: string; byPosition: Map<number, string> } | null>(null);
  const [withoutLemma, setWithoutLemma] = useState<{ key: string; positions: Set<number> } | null>(null);

  useEffect(() => {
    if (locale !== "en" || ayah === null || wordCount === 0) return;
    let cancelled = false;
    quranApi
      .getVerse(key, { words: true, wordFields: ["text_uthmani"] })
      .then((verse) => {
        if (!cancelled) setGlosses({ key, byPosition: glossesByPosition(verse.words ?? [], wordCount) });
      })
      .catch(() => {
        // The gloss is an extra from another service; the words stand without it.
      });
    return () => {
      cancelled = true;
    };
  }, [key, ayah, locale, wordCount]);

  useEffect(() => {
    if (ayah === null) return;
    let cancelled = false;
    loadCorpusFile()
      .then((file) => {
        if (!cancelled) setWithoutLemma({ key, positions: positionsWithoutLemma(file, surahId, ayah) });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [key, ayah, surahId]);

  return {
    glossAt: (position) => (glosses?.key === key ? glosses.byPosition.get(position) : undefined),
    hasLemma: (position) => withoutLemma?.key !== key || !withoutLemma.positions.has(position),
  };
}
