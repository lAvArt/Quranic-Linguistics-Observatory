import { EXPECTED_FULL_CORPUS_TOKEN_COUNT } from "@/lib/corpus/corpusExpectations";
import { PARTS_URL } from "@/lib/search/parts/partsAsset";

/**
 * Every part of every word, built by scripts/build-parts.ts. The corpus file
 * describes a word by its main part only; this has its prefixes and endings too.
 */
export interface PartsFile {
  version: 1;
  source: { morphology: string; morphologyUrl: "http://corpus.quran.com"; notice: string };
  codes: string[];
  /** Distinct descriptions of one part, as code numbers. */
  sets: number[][];
  /** Distinct ways a word is put together: letters in the part, then its set, for each part. */
  patterns: number[][];
  /** One pattern per word, in mushaf order. */
  words: number[];
}

export function assertPartsFile(value: unknown): asserts value is PartsFile {
  const file = value as Partial<PartsFile> | null;
  if (file?.version !== 1) throw new Error("Unknown word-parts file version");
  if (file.words?.length !== EXPECTED_FULL_CORPUS_TOKEN_COUNT) {
    throw new Error(`Word-parts file has ${file.words?.length ?? 0} words, expected ${EXPECTED_FULL_CORPUS_TOKEN_COUNT}`);
  }
}

async function fetchPartsFile(cache: RequestCache): Promise<PartsFile> {
  const response = await fetch(PARTS_URL, { cache });
  if (!response.ok) throw new Error(`Failed to load the word parts: ${response.status}`);
  const file: unknown = await response.json();
  assertPartsFile(file);
  return file;
}

let pending: Promise<PartsFile> | null = null;

/** Downloaded once per page, when a search first asks about parts of words. */
export function loadPartsFile(): Promise<PartsFile> {
  pending ??= fetchPartsFile("default")
    .catch(() => fetchPartsFile("reload"))
    .catch((error: unknown) => {
      pending = null;
      throw error;
    });
  return pending;
}
