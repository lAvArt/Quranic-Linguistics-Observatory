import { readFile } from "node:fs/promises";
import path from "node:path";
import { CORPUS_FILE } from "@/lib/corpus/corpusAsset";
import { assertCorpusFile, decodeCorpus } from "@/lib/corpus/corpusStatic";
import type { CorpusToken } from "@/lib/schema/types";

/**
 * Root and lemma lookups for the API routes, from the same corpus file the
 * browser reads. It needs no database, and word numbers and ayah text come from
 * one source, so a position always points at the word it means.
 */
export interface ServerCorpus {
  /** Words of a root, in mushaf order. */
  byRoot(term: string): readonly CorpusToken[];
  /** Words of a lemma, in mushaf order. */
  byLemma(term: string): readonly CorpusToken[];
  /** Uthmani text, words separated by single spaces; "" when there is no such ayah. */
  ayahText(sura: number, ayah: number): string;
}

/** Drops vowel marks and tatweel and folds the alef variants. ى and ة stay as they are. */
export function normalizeTerm(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .trim();
}

const fullAlef = (value: string) => value.replace(/\u0670/g, "ا");

function group(tokens: CorpusToken[], keyOf: (token: CorpusToken) => string): Map<string, CorpusToken[]> {
  const groups = new Map<string, CorpusToken[]>();
  for (const token of tokens) {
    const key = keyOf(token);
    if (!key) continue;
    const list = groups.get(key);
    if (list) list.push(token);
    else groups.set(key, [token]);
  }
  return groups;
}

export function createServerCorpus(tokens: CorpusToken[]): ServerCorpus {
  const roots = group(tokens, (t) => normalizeTerm(t.root));
  // Many words are written with a small alef (كِتَٰب) where people type a full one
  // (كتاب). Reading it as a letter comes first, because dropping it makes كِتَٰب
  // the same as كَتَبَ. Dropping it is the second try, for terms typed without it.
  const lemmas = group(tokens, (t) => normalizeTerm(fullAlef(t.lemma)));
  const lemmasWithoutSmallAlef = group(tokens, (t) => normalizeTerm(t.lemma));

  const words = new Map<string, string[]>();
  for (const token of tokens) {
    const key = `${token.sura}:${token.ayah}`;
    const list = words.get(key);
    if (list) list.push(token.text);
    else words.set(key, [token.text]);
  }

  return {
    byRoot: (term) => roots.get(normalizeTerm(term)) ?? [],
    byLemma: (term) =>
      lemmas.get(normalizeTerm(fullAlef(term))) ?? lemmasWithoutSmallAlef.get(normalizeTerm(term)) ?? [],
    ayahText: (sura, ayah) => words.get(`${sura}:${ayah}`)?.join(" ") ?? "",
  };
}

let corpus: Promise<ServerCorpus> | null = null;

/** Read and indexed once per server process. */
export function getServerCorpus(): Promise<ServerCorpus> {
  // next.config.ts names the file for the deployment. Left to find it alone, the
  // bundler ships all of public/data with each route.
  corpus ??= readFile(path.join(/* turbopackIgnore: true */ process.cwd(), "public", "data", CORPUS_FILE), "utf8")
    .then((json) => {
      const file: unknown = JSON.parse(json);
      assertCorpusFile(file);
      return createServerCorpus(decodeCorpus(file));
    })
    .catch((error: unknown) => {
      corpus = null;
      throw error;
    });
  return corpus;
}
