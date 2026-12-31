import { TOPICS_URL } from "@/lib/search/topics/topicsAsset";

/** What each verse is about, built by scripts/build-topics.ts. AI-assisted: the page says so. */
export interface TopicsFile {
  version: 1;
  origin: "ai";
  /** The same topic in both languages. */
  topics: [english: string, arabic: string][];
  /** Other words a reader might type, in either language. */
  terms: string[];
  /** Per verse in mushaf order: its topics, most central first. */
  ayahTopics: number[][];
  ayahTerms: number[][];
  /** The general sense of each root. */
  roots: [root: string, english: string, arabic: string][];
}

const AYAHS = 6236;

export function assertTopicsFile(value: unknown): asserts value is TopicsFile {
  const file = value as Partial<TopicsFile> | null;
  if (file?.version !== 1 || !file.roots) throw new Error("Unknown topics file version");
  if (file.ayahTopics?.length !== AYAHS || file.ayahTerms?.length !== AYAHS) {
    throw new Error(`Topics file has ${file.ayahTopics?.length ?? 0} verses, expected ${AYAHS}`);
  }
}

async function fetchTopicsFile(cache: RequestCache): Promise<TopicsFile> {
  const response = await fetch(TOPICS_URL, { cache });
  if (!response.ok) throw new Error(`Failed to load the topics: ${response.status}`);
  const file: unknown = await response.json();
  assertTopicsFile(file);
  return file;
}

let pending: Promise<TopicsFile> | null = null;

/** Downloaded once per page, when a search first asks about meaning. */
export function loadTopicsFile(): Promise<TopicsFile> {
  pending ??= fetchTopicsFile("default")
    .catch(() => fetchTopicsFile("reload"))
    .catch((error: unknown) => {
      pending = null;
      throw error;
    });
  return pending;
}
