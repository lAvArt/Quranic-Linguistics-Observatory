import type { LetterPlace } from "@/lib/search/engine/letters";
import type { TopicsFile } from "@/lib/search/topics/topicsFile";
import type { PartsFile } from "@/lib/search/parts/partsFile";

/** `letter` looks inside words. `part` answers like `all`; it is where the page offers word parts. */
export type SearchMode = "all" | "word" | "root" | "name" | "meaning" | "phrase" | "letter" | "part";
export type SearchSort = "closest" | "mushaf";
export type RevelationSide = "makkah" | "madinah";

/** How close a word is to what was typed. Lower is closer. */
export type Tier =
  /** Written exactly as typed. */
  | 1
  /** The same word carrying a prefix or an ending. */
  | 2
  /** Another form of the same dictionary word. */
  | 3
  /** Only a loosened spelling matched. */
  | 4;

export interface SearchFilters {
  surah?: number[];
  place?: RevelationSide;
  /** Quranic Arabic Corpus tags (PN, V, ADJ...), not the app's five classes. */
  tag?: string[];
  /** Vocalised lemmas, as the corpus writes them. */
  lemma?: string[];
  tier?: Tier;
  /** Part codes (lib/search/parts/codes.ts). The engine needs `useParts` first. */
  parts?: string[];
  /** Where in the word the letters must be. Only for a letter search. */
  at?: LetterPlace;
}

export interface SearchQuery {
  text: string;
  mode?: SearchMode;
  filters?: SearchFilters;
  sort?: SearchSort;
}

export type InterpretationKind = "surah" | "name" | "root" | "lemma" | "translit" | "meaning" | "letter" | "part";

/** One way of reading the query, offered as a choice. */
export interface Interpretation {
  kind: InterpretationKind;
  /** Arabic for everything but a surah, whose number it is, and a word part, whose code it is. */
  label: string;
  /** What the search box said this reading means, e.g. a root's recorded gloss. */
  detail?: string;
  /** The same in Arabic, where it is known. */
  detailArabic?: string;
  /** Words, or ayahs for a surah. Exactly what `query` returns. */
  count: number;
  query: SearchQuery;
}

/** What the listed results are. Decides the sentence above them. */
export type ResultKind = "empty" | "verse" | "surah" | "word" | "phrase" | "root" | "lemma" | "name" | "translit" | "meaning" | "tag" | "letter" | "part" | "topic";

/** Why there is nothing to list, when that is more specific than "no results". */
export type MissReason = "no-such-verse" | "no-meaning" | "letters-in-arabic" | "unfinished" | "nothing";

/** How the engine had to loosen the query before anything matched. */
export type Loosened = "spelling" | "affix" | "prefix" | "same-ayah" | "some-words";

export interface SearchFacets {
  surah: [surah: number, count: number][];
  place: [makkah: number, madinah: number];
  tag: [tag: string, count: number][];
  lemma: [lemma: string, count: number][];
  /** Empty until the word parts are loaded. */
  parts: [code: string, count: number][];
}

export interface SearchResult {
  kind: ResultKind;
  query: SearchQuery;
  /** Matching words; whole occurrences for a phrase; ayahs for a verse reference. */
  total: number;
  /** For letters: how many times they occur, since a word can hold them twice. */
  times: number | null;
  ayahs: number;
  surahs: number;
  /** Counts per tier. All zero unless the query was a word. */
  tiers: [number, number, number, number];
  interpretations: Interpretation[];
  facets: SearchFacets;
  /** True when nothing matched as typed and `loosened` says what was tried instead. */
  approximate: boolean;
  loosened: Loosened | null;
  miss: MissReason | null;
  /** What the same text finds in every mode, when the chosen mode finds nothing. */
  elsewhere: number;
  /** The roots behind the results, most frequent first, with their full counts. */
  roots: { root: string; count: number; gloss: string | null }[];
  /** Occurrences in reading order: first word index and length (0 = the whole ayah). */
  hits: { start: Int32Array; length: Uint8Array; tier: Uint8Array };
  /** Ayah numbers (0-based over the mushaf) in display order. */
  ayahOrder: Int32Array;
}

export interface HitWord {
  /** 1-based position in the ayah. */
  position: number;
  /** Not every word of a matched phrase is worth describing, so `lead` marks the first. */
  lead: boolean;
  tier: Tier | 0;
  lemma: string;
  root: string;
  tag: string;
  /** The letters of the word that were asked for, as [start, end); absent when it is the whole word. */
  marks?: [start: number, end: number][];
}

export interface ResultAyah {
  sura: number;
  ayah: number;
  words: string[];
  hits: HitWord[];
  /** What the verse is about, for a search by topic. AI-assisted. */
  topics?: { english: string; arabic: string }[];
}

export interface Suggestion {
  kind: InterpretationKind | "verse" | "word";
  label: string;
  detail?: string;
  count: number;
  query: SearchQuery;
}

export interface MeaningCoverage {
  roots: number;
  totalRoots: number;
  /** Words under those roots, as a share of all words (0..1). */
  wordShare: number;
}

export interface SearchEngine {
  search(query: SearchQuery): SearchResult;
  /** The kinds of search that find anything for what was typed: what is worth offering beside the results. */
  kindsWithHits(text: string): SearchMode[];
  page(result: SearchResult, offset: number, limit: number): ResultAyah[];
  suggest(text: string, limit?: number): Suggestion[];
  coverage: MeaningCoverage;
  /** Gives the engine the index of word parts, which is a separate download. */
  useParts(file: PartsFile): void;
  /** Gives the engine what each verse is about, also a separate download. */
  useTopics(file: TopicsFile): void;
  /** Words and times each letter of the boards occurs. Worked out on first use. */
  letterCounts(): ReadonlyMap<string, { words: number; times: number }>;
}
