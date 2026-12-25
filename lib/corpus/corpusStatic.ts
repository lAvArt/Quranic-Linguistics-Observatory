import { CORPUS_URL } from "@/lib/corpus/corpusAsset";
import { EXPECTED_FULL_CORPUS_TOKEN_COUNT } from "@/lib/corpus/corpusExpectations";
import { isQacTag, QAC_TAG_POS } from "@/lib/corpus/posLabel";
import type { CorpusToken, Morphology } from "@/lib/schema/types";

/**
 * The whole corpus as one file, built by scripts/build-corpus.ts.
 *
 * Stored as shared tables because the Quran repeats itself: 77,429 words are
 * under 20,000 distinct ones. A word is an entry (text plus where its stem
 * sits), an entry points at an analysis, and an analysis points into the root,
 * lemma, tag and feature lists.
 */
export interface CorpusFile {
  version: 1;
  source: {
    morphology: string;
    morphologyUrl: "http://corpus.quran.com";
    text: "Tanzil Uthmani 1.0.2";
    textUrl: "http://tanzil.info";
    /** Both upstream copyright notices, verbatim, as their terms require. */
    notice: string;
  };
  /** surah (0-based) -> words in each of its ayahs */
  ayahWords: number[][];
  texts: string[];
  /** Includes "" for a word without a root. */
  roots: string[];
  /** Includes "" for a word whose lemma the source does not give. */
  lemmas: string[];
  tags: string[];
  features: Record<string, string>[];
  analyses: [root: number[], lemma: number[], tag: number[], feature: number[]];
  entries: [text: number[], stemStart: number[], stemLen: number[], analysis: number[]];
  /** One entry id per word, in mushaf order. */
  words: number[];
}

export function decodeCorpus(file: CorpusFile): CorpusToken[] {
  const [roots, lemmas, tags, features] = file.analyses;
  const [texts, stemStarts, stemLens, analyses] = file.entries;

  const sharedMorphology: Morphology[] = roots.map((_, a) => ({
    features: file.features[features[a]],
    gloss: null,
    stem: file.lemmas[lemmas[a]] || null,
  }));

  const words = texts.map((textId, e) => {
    const a = analyses[e];
    const text = file.texts[textId];
    const tag = file.tags[tags[a]];
    const listed = file.lemmas[lemmas[a]];
    // With no lemma in the source, the word's own stem stands in for it. That
    // differs between entries of one analysis, so those get their own object.
    const lemma = listed || text.slice(stemStarts[e], stemStarts[e] + stemLens[e]);
    return {
      text,
      root: file.roots[roots[a]],
      lemma,
      pos: isQacTag(tag) ? QAC_TAG_POS[tag] : ("P" as const),
      tag,
      morphology: listed ? sharedMorphology[a] : { ...sharedMorphology[a], stem: lemma },
    };
  });

  const tokens: CorpusToken[] = [];
  let next = 0;
  file.ayahWords.forEach((ayahs, s) => {
    ayahs.forEach((count, a) => {
      for (let position = 1; position <= count; position++) {
        const word = words[file.words[next++]];
        tokens.push({
          id: `${s + 1}:${a + 1}:${position}`,
          sura: s + 1,
          ayah: a + 1,
          position,
          text: word.text,
          root: word.root,
          lemma: word.lemma,
          pos: word.pos,
          tag: word.tag,
          morphology: word.morphology,
        });
      }
    });
  });
  return tokens;
}

/** Throws unless this is a complete corpus, so a cut-off download never passes for one. */
export function assertCorpusFile(value: unknown): asserts value is CorpusFile {
  const file = value as Partial<CorpusFile> | null;
  if (file?.version !== 1) throw new Error("Unknown corpus file version");
  if (file.words?.length !== EXPECTED_FULL_CORPUS_TOKEN_COUNT) {
    throw new Error(`Corpus file has ${file.words?.length ?? 0} words, expected ${EXPECTED_FULL_CORPUS_TOKEN_COUNT}`);
  }
}

async function fetchCorpusFile(cache: RequestCache): Promise<CorpusFile> {
  const response = await fetch(CORPUS_URL, { cache });
  if (!response.ok) throw new Error(`Failed to load the corpus: ${response.status}`);
  const file: unknown = await response.json();
  assertCorpusFile(file);
  return file;
}

let filePromise: Promise<CorpusFile> | null = null;
let tokensPromise: Promise<CorpusToken[]> | null = null;

/**
 * The corpus file, downloaded once per page however many features ask for it.
 * A failed load is retried once, then forgotten, so the next call starts over.
 */
export function loadCorpusFile(): Promise<CorpusFile> {
  filePromise ??= fetchCorpusFile("default")
    // The file is cached as immutable. Only skipping the caches can replace a
    // damaged copy.
    .catch(() => fetchCorpusFile("reload"))
    .catch((error: unknown) => {
      filePromise = null;
      throw error;
    });
  return filePromise;
}

/** Every word of the Quran as tokens. The array is shared: treat it as read-only. */
export function loadStaticCorpus(): Promise<CorpusToken[]> {
  tokensPromise ??= loadCorpusFile()
    .then(decodeCorpus)
    .catch((error: unknown) => {
      tokensPromise = null;
      throw error;
    });
  return tokensPromise;
}
