import { loadCorpusFile } from "@/lib/corpus/corpusStatic";
import { loadNameStats, type NameStatsIndex } from "@/lib/corpus/nameStatsClient";
import { prepareEngine } from "@/lib/search/engine/engine";
import { rootSense } from "@/lib/search/engine/rootSenses";
import { loadPartsFile } from "@/lib/search/parts/partsFile";
import { loadTopicsFile } from "@/lib/search/topics/topicsFile";
import type { SearchEngine } from "@/lib/search/engine/types";

/** Give the page a turn: paint, then input, then the rest of the build. */
function nextTurn(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (scheduler?.yield) return scheduler.yield();
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function loadNames(): Promise<NameStatsIndex> {
  try {
    return await loadNameStats();
  } catch {
    // loadNameStats remembers a failure for good, so Retry could never work
    // through it. Ask directly instead.
    const response = await fetch("/data/name-stats.json");
    if (!response.ok) throw new Error(`Failed to load the name list: ${response.status}`);
    return response.json();
  }
}

/** Downloads the index of word parts and gives it to the engine. */
export async function loadWordParts(engine: SearchEngine): Promise<void> {
  engine.useParts(await loadPartsFile());
}

/** Downloads what each verse is about and gives it to the engine. */
export async function loadTopics(engine: SearchEngine): Promise<void> {
  engine.useTopics(await loadTopicsFile());
}

let ready: SearchEngine | null = null;
let pending: Promise<SearchEngine> | null = null;

/** The engine if some box on this page has already built it. */
export function readySearchEngine(): SearchEngine | null {
  return ready;
}

/** Built once per page. A failure is forgotten, so the next call starts over. */
export function loadSearchEngine(): Promise<SearchEngine> {
  pending ??= Promise.all([loadCorpusFile(), loadNames()])
    .then(([file, names]) => prepareEngine(file, { rootGloss: rootSense, names }, { yield: nextTurn }))
    .then((engine) => (ready = engine))
    .catch((error: unknown) => {
      pending = null;
      throw error;
    });
  return pending;
}
