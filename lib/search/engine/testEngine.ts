import { readFileSync } from "node:fs";
import path from "node:path";
import { CORPUS_FILE } from "@/lib/corpus/corpusAsset";
import type { CorpusFile } from "@/lib/corpus/corpusStatic";
import type { NameStatsIndex } from "@/lib/corpus/nameStatsClient";
import { prepareEngine } from "@/lib/search/engine/engine";
import { rootSense } from "@/lib/search/engine/rootSenses";
import { PARTS_FILE } from "@/lib/search/parts/partsAsset";
import type { PartsFile } from "@/lib/search/parts/partsFile";
import { TOPICS_FILE } from "@/lib/search/topics/topicsAsset";
import type { TopicsFile } from "@/lib/search/topics/topicsFile";

const DATA = path.resolve(process.cwd(), "public", "data");
const read = <T>(name: string) => JSON.parse(readFileSync(path.join(DATA, name), "utf8")) as T;

/** The shipped files, read from disk: for tests and the audit script only. */
export function readEngineInput() {
  return {
    corpus: read<CorpusFile>(CORPUS_FILE),
    meta: { rootGloss: rootSense, names: read<NameStatsIndex>("name-stats.json") },
  };
}

export const readTopicsFile = () => read<TopicsFile>(TOPICS_FILE);
export const readPartsFile = () => read<PartsFile>(PARTS_FILE);

export async function engineFromDisk() {
  const { corpus, meta } = readEngineInput();
  return { corpus, engine: await prepareEngine(corpus, meta) };
}
