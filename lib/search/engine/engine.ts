import type { CorpusFile } from "@/lib/corpus/corpusStatic";
import type { NameStat, NameStatsIndex } from "@/lib/corpus/nameStatsClient";
import { isQacTag, QAC_TAG_POS } from "@/lib/corpus/posLabel";
import { SURAH_NAMES } from "@/lib/data/surahData";
import { normalizeRootFamily } from "@/lib/search/arabicNormalize";
import {
  agreesInDetail,
  baseKey,
  hasArabic,
  isSpecific,
  latinKeysOfLemma,
  latinKeysOfName,
  latinKeysOfQuery,
  looseKey,
  rootSkeleton,
  spellingKeys,
  type LatinKeys,
} from "@/lib/search/engine/keys";
import { countIn, LETTER_BOARD, LETTER_BOARD_FORMS, LETTER_BOARD_MARKS, letterCount, letterPattern, letterRanges, lettersOf, LETTER_VARIANTS } from "@/lib/search/engine/letters";
import { findSurah, parseQuery, phraseWords, surahsStartingWith, wholeSurah, type ParsedQuery, type VerseRange } from "@/lib/search/engine/parse";
import type {
  Interpretation,
  Loosened,
  MissReason,
  ResultAyah,
  ResultKind,
  SearchEngine,
  SearchFacets,
  SearchFilters,
  SearchQuery,
  SearchResult,
  SearchMode,
  Suggestion,
  Tier,
} from "@/lib/search/engine/types";
import { prepareTopics, type PreparedTopics } from "@/lib/search/topics/prepare";
import type { TopicsFile } from "@/lib/search/topics/topicsFile";
import type { PartsFile } from "@/lib/search/parts/partsFile";
import { prepareParts, type PreparedParts } from "@/lib/search/parts/prepare";
import { countOfPart, partsCalled, partsWritten } from "@/lib/search/parts/words";

export interface EngineMeta {
  /** English sense of a root by its corpus spelling, or null where none is recorded. */
  rootGloss: (root: string) => string | null;
  names: NameStatsIndex;
}

export interface PrepareOptions {
  /** Called between slices of the build so the page can paint and take input. */
  yield?: () => Promise<void>;
  sliceMs?: number;
}

interface Match {
  /** Tier per entry, 0 where the entry does not match. */
  tier: Uint8Array;
  /** Display rank per entry: tier, then agreement with typed vowels and ة. */
  rank: Uint8Array;
}

interface Hits {
  start: number[];
  length: number[];
  tier: number[];
  rank: number[];
}

/** What answering one query produced, before filters. */
interface Answer {
  kind: ResultKind;
  hits: Hits;
  loosened?: Loosened;
  miss?: MissReason;
  /** Readings that are not simply the lemmas of the hits. */
  readings?: Interpretation[];
  /** Per text: how often the letters asked for occur in it. */
  times?: Uint8Array;
  /** Per ayah: how well it answers, where that is finer than a rank. */
  score?: Float32Array;
}

type KeyTable = Map<string, number[]>;

function enter(table: KeyTable, id: number, keys: readonly string[]) {
  for (const key of keys) {
    const ids = table.get(key);
    if (ids) ids.push(id);
    else table.set(key, [id]);
  }
}

/** Which of `size` places have any of these keys. */
function lookUp(table: KeyTable, wanted: Iterable<string>, size: number): Uint8Array {
  const found = new Uint8Array(size);
  for (const key of wanted) for (const id of table.get(key) ?? []) found[id] = 1;
  return found;
}

const NO_HITS: Hits = { start: [], length: [], tier: [], rank: [] };
const MAX_READINGS = 8;
const LETTERS_FOR_PREFIX = 3;

// Too common in the glosses to say anything about which root was meant.
const GLOSS_STOPWORDS = new Set(["a", "an", "and", "be", "by", "for", "in", "of", "on", "or", "the", "to", "up", "with"]);
const latinWords = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036F\u02BF\u02BE\u2018\u2019']/g, "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);

const rootHamzaKey = (root: string) => baseKey(root).replace(/[\u0621\u0627]/g, "\u0621");

function bump<K>(map: Map<K, number>, key: K, by = 1) {
  map.set(key, (map.get(key) ?? 0) + by);
}

/** The ids that were counted at all, with their counts. */
function counted(counts: Uint32Array): [number, number][] {
  const out: [number, number][] = [];
  counts.forEach((n, id) => { if (n) out.push([id, n]); });
  return out;
}

const mostFirst = (counts: Uint32Array) => counted(counts).sort((a, b) => b[1] - a[1]);

/** Too little typed to say that it is not in the Quran: "2:", "r", "و". */
function isUnfinished(text: string, main: ParsedQuery["main"]): boolean {
  if (!main) return true;
  if (main.kind === "verse" || main.kind === "letter") return false;
  return baseKey(text).replace(/[^\p{L}]/gu, "").length < (hasArabic(text) ? 2 : 3);
}

const byCount = <K>(map: Map<K, number>): [K, number][] => [...map].sort((a, b) => b[1] - a[1]);

/**
 * Build the search engine from the corpus file.
 *
 * Everything runs on the main thread: with patterns compiled once and keys
 * memoised, a query takes a few milliseconds. Only building the keys is long
 * enough to notice, so that is cut into slices.
 */
export async function prepareEngine(file: CorpusFile, meta: EngineMeta, options: PrepareOptions = {}): Promise<SearchEngine> {
  const { sliceMs = 8 } = options;
  let sliceStart = performance.now();
  async function eachSliced(count: number, step: (index: number) => void) {
    for (let i = 0; i < count; i++) {
      step(i);
      if (options.yield && (i & 31) === 31 && performance.now() - sliceStart > sliceMs) {
        await options.yield();
        sliceStart = performance.now();
      }
    }
  }

  const { texts, lemmas, roots, tags, words } = file;
  const [aRoot, aLemma, aTag] = file.analyses;
  const [eText, eStemStart, eStemLen, eAnalysis] = file.entries;
  const entryCount = eText.length;

  const lemmaOf = (entry: number) => aLemma[eAnalysis[entry]];
  const rootOf = (entry: number) => aRoot[eAnalysis[entry]];
  const tagOf = (entry: number) => aTag[eAnalysis[entry]];
  const stemOf = (entry: number) => texts[eText[entry]].slice(eStemStart[entry], eStemStart[entry] + eStemLen[entry]);

  // --- where each word sits -------------------------------------------------
  const ayahSurah: number[] = [];
  const ayahNumber: number[] = [];
  const ayahStart: number[] = [];
  const surahFirstAyah: number[] = [];
  let at = 0;
  file.ayahWords.forEach((counts, s) => {
    surahFirstAyah.push(ayahStart.length);
    counts.forEach((count, a) => {
      ayahSurah.push(s + 1);
      ayahNumber.push(a + 1);
      ayahStart.push(at);
      at += count;
    });
  });
  ayahStart.push(at);
  const wordAyah = new Uint16Array(words.length);
  await eachSliced(ayahSurah.length, (a) => wordAyah.fill(a, ayahStart[a], ayahStart[a + 1]));

  // --- spelling keys --------------------------------------------------------
  // Each list also gets a table from key to the places that have it, so a query
  // looks its words up instead of comparing them with twenty thousand entries.
  const textKeys: (readonly string[])[] = new Array(texts.length);
  const textsByKey: KeyTable = new Map();
  await eachSliced(texts.length, (i) => enter(textsByKey, i, (textKeys[i] = spellingKeys(texts[i]))));
  const stemKeys: (readonly string[])[] = new Array(entryCount);
  const stemsByKey: KeyTable = new Map();
  await eachSliced(entryCount, (e) => enter(stemsByKey, e, (stemKeys[e] = spellingKeys(stemOf(e)))));
  // What follows the prefix, endings included. وَأَقِيمُوا۟ is أقيموا with a و, but
  // its stem is only أَقِيمُ, so neither the text nor the stem would match it.
  const baresByKey: KeyTable = new Map();
  await eachSliced(entryCount, (e) => {
    if (eStemStart[e]) enter(baresByKey, e, spellingKeys(texts[eText[e]].slice(eStemStart[e])));
  });
  const lemmaKeys: (readonly string[])[] = new Array(lemmas.length);
  const lemmasByKey: KeyTable = new Map();
  const lemmaLatin: (LatinKeys | null)[] = new Array(lemmas.length);
  await eachSliced(lemmas.length, (l) => {
    enter(lemmasByKey, l, (lemmaKeys[l] = lemmas[l] ? spellingKeys(lemmas[l]) : []));
    lemmaLatin[l] = lemmas[l] ? latinKeysOfLemma(lemmas[l]) : null;
  });

  const looseTexts: KeyTable = new Map();
  await eachSliced(texts.length, (i) => enter(looseTexts, i, textKeys[i].map(looseKey)));
  const looseStems: KeyTable = new Map();
  await eachSliced(entryCount, (e) => enter(looseStems, e, stemKeys[e].map(looseKey)));
  const looseLemmas: KeyTable = new Map();
  await eachSliced(lemmas.length, (l) => enter(looseLemmas, l, lemmaKeys[l].map(looseKey)));

  // --- counts ---------------------------------------------------------------
  const lemmaCount = new Uint32Array(lemmas.length);
  const rootCount = new Uint32Array(roots.length);
  const entryUses = new Uint32Array(entryCount);
  const lemmaTag = new Int32Array(lemmas.length).fill(-1);
  const lemmaRoot = new Int32Array(lemmas.length);
  await eachSliced(words.length, (w) => {
    const entry = words[w];
    entryUses[entry]++;
    lemmaCount[lemmaOf(entry)]++;
    rootCount[rootOf(entry)]++;
    if (lemmaTag[lemmaOf(entry)] < 0) {
      lemmaTag[lemmaOf(entry)] = tagOf(entry);
      lemmaRoot[lemmaOf(entry)] = rootOf(entry);
    }
  });
  // A copied link may have its vowel marks put in another order on the way.
  const lemmaIds = new Map(lemmas.map((lemma, l) => [lemma.normalize(), l]));
  const lemmaId = (lemma: string) => (lemma ? lemmaIds.get(lemma.normalize()) ?? -1 : -1);
  const isParticleLemma = (l: number) => {
    const tag = tags[lemmaTag[l]];
    return !isQacTag(tag) || QAC_TAG_POS[tag] === "P" || QAC_TAG_POS[tag] === "PRON";
  };

  const rootGlosses = roots.map((root) => (root ? meta.rootGloss(root) : null));
  const rootGlossWords = rootGlosses.map((gloss) => new Set(gloss ? latinWords(gloss) : []));
  let glossedWords = 0;
  rootGlosses.forEach((gloss, r) => { if (gloss) glossedWords += rootCount[r]; });
  const coverage = {
    roots: rootGlosses.filter(Boolean).length,
    totalRoots: roots.filter(Boolean).length,
    wordShare: glossedWords / words.length,
  };
  const properNounTag = tags.indexOf("PN");

  // --- names ----------------------------------------------------------------
  interface NameEntry {
    stat: NameStat;
    arabic: Set<string>;
    latin: Set<string>;
    /** Every word of the English gloss. */
    english: Set<string>;
    /** The words that name it outright, without what follows in brackets. */
    called: Set<string>;
    /** Word index and length of every occurrence. */
    at: [number, number][];
  }
  const names: NameEntry[] = [];
  const lemmasByBaseKey = new Map<string, number[]>();
  lemmas.forEach((lemma, l) => {
    if (!lemma) return;
    const key = baseKey(lemma);
    const list = lemmasByBaseKey.get(key);
    if (list) list.push(l);
    else lemmasByBaseKey.set(key, [l]);
  });
  const nameByLemma = new Map<number, NameEntry>();
  /** Names of more than one word (بني إسرائيل), which no single lemma stands for. */
  const compounds: NameEntry[] = [];
  for (const stat of Object.values(meta.names.names)) {
    if (stat.kind !== "name") continue;
    const entry: NameEntry = {
      stat,
      arabic: new Set([stat.key, baseKey(stat.root), ...spellingKeys(stat.lemma)]),
      latin: new Set(),
      english: new Set(latinWords(stat.gloss ?? "")),
      called: new Set(latinWords((stat.gloss ?? "").replace(/\(.*?\)/g, ""))),
      at: [],
    };
    for (const spelling of [stat.translit, ...(stat.latinAliases ?? [])]) {
      for (const key of latinKeysOfName(spelling)) entry.latin.add(key);
    }
    const own = lemmasByBaseKey.get(stat.key) ?? [];
    if (own.length) for (const l of own) nameByLemma.set(l, entry);
    else compounds.push(entry);
    names.push(entry);
  }
  for (const [alias, key] of Object.entries(meta.names.aliasIndex ?? {})) {
    names.find((name) => name.stat.key === key)?.arabic.add(alias);
  }
  await eachSliced(words.length, (w) => {
    nameByLemma.get(lemmaOf(words[w]))?.at.push([w, 1]);
  });
  // A name the corpus files under a root (الله، محمد) is missing from that index.
  const rootedNames = lemmas
    .map((_, l) => l)
    .filter((l) => lemmas[l] && lemmaTag[l] === properNounTag && !nameByLemma.has(l));

  // --- matching -------------------------------------------------------------
  const anyOf = (keys: readonly string[], wanted: ReadonlySet<string>) => {
    for (const key of keys) if (wanted.has(key)) return true;
    return false;
  };

  function queryKeys(text: string): Set<string> {
    const keys = new Set(spellingKeys(text));
    for (const key of [...keys]) {
      const canonical = meta.names.aliasIndex?.[key];
      if (canonical) keys.add(canonical);
    }
    // شئ is how many write شيء.
    if (text.endsWith("\u0626")) keys.add(baseKey(`${text.slice(0, -1)}\u064A\u0621`));
    // The Uthmani text ends a few words in ا that are written with ى today
    // (ٱلْأَقْصَا). Only for those: otherwise إلى would also find أَلَا.
    if (text.endsWith("\u0649") && !isWritten(keys)) keys.add(baseKey(`${text.slice(0, -1)}\u0627`));
    return keys;
  }

  const isWritten = (keys: Iterable<string>) => {
    for (const key of keys) if ([textsByKey, stemsByKey, baresByKey, lemmasByKey].some((table) => table.has(key))) return true;
    return false;
  };

  function matchWord(text: string): Match {
    const wanted = queryKeys(text);
    const specific = isSpecific(text);
    const lemmaHit = lookUp(lemmasByKey, wanted, lemmas.length);
    const textHit = lookUp(textsByKey, wanted, texts.length);
    const stemHit = lookUp(stemsByKey, wanted, entryCount);
    const bareHit = lookUp(baresByKey, wanted, entryCount);
    const tier = new Uint8Array(entryCount);
    const rank = new Uint8Array(entryCount);
    for (let e = 0; e < entryCount; e++) {
      const found = textHit[eText[e]] ? 1 : stemHit[e] || bareHit[e] ? 2 : lemmaHit[lemmaOf(e)] ? 3 : 0;
      if (!found) continue;
      tier[e] = found;
      const agrees = !specific ||
        agreesInDetail(text, texts[eText[e]]) || agreesInDetail(text, stemOf(e)) || agreesInDetail(text, lemmas[lemmaOf(e)]);
      rank[e] = found + (agrees ? 0 : 4);
    }
    return { tier, rank };
  }

  function matchEntries(test: (entry: number) => boolean, tier: Tier | 0): Match {
    const hit = new Uint8Array(entryCount);
    const rank = new Uint8Array(entryCount);
    for (let e = 0; e < entryCount; e++) {
      if (!test(e)) continue;
      hit[e] = tier || 1;
      rank[e] = 1;
    }
    return { tier: hit, rank };
  }

  function collect(match: Match, showTier = true): Hits {
    const hits: Hits = { start: [], length: [], tier: [], rank: [] };
    for (let w = 0; w < words.length; w++) {
      const entry = words[w];
      if (!match.tier[entry]) continue;
      hits.start.push(w);
      hits.length.push(1);
      hits.tier.push(showTier ? match.tier[entry] : 0);
      hits.rank.push(match.rank[entry]);
    }
    return hits;
  }

  const wordsOfRoots = (ids: ReadonlySet<number>) => collect(matchEntries((e) => ids.has(rootOf(e)), 0), false);
  const wordsOfLemmas = (ids: ReadonlySet<number>) => collect(matchEntries((e) => ids.has(lemmaOf(e)), 0), false);

  // Each step is tried only when the one before found nothing.
  function rootsFor(text: string): number[] {
    const ids = roots.map((_, r) => r).filter((r) => roots[r]);
    if (!hasArabic(text)) {
      const typed = text.toLowerCase().replace(/[^a-z']/g, "");
      if (!typed) return [];
      const exact = ids.filter((r) => rootSkeleton(roots[r]) === typed);
      return exact.length ? exact : ids.filter((r) => rootGlossWords[r].has(typed));
    }
    const key = baseKey(text).replace(/\s+/g, "");
    const hamza = rootHamzaKey(key);
    const family = normalizeRootFamily(key);
    const attempts: ((r: number) => boolean)[] = [
      (r) => roots[r] === key || baseKey(roots[r]) === key,
      (r) => rootHamzaKey(roots[r]) === hamza,
      (r) => normalizeRootFamily(roots[r]) === family,
      // A doubled root is often typed with its letter once: رب for ربب.
      (r) => key.length === 2 && baseKey(roots[r]) === key + key[1],
    ];
    for (const attempt of attempts) {
      const found = ids.filter(attempt);
      if (found.length) return found.sort((a, b) => rootCount[b] - rootCount[a]);
    }
    return [];
  }

  // --- readings -------------------------------------------------------------
  const rootReading = (r: number, kind: "root" | "meaning"): Interpretation => ({
    kind,
    label: roots[r],
    detail: rootGlosses[r] ?? undefined,
    count: rootCount[r],
    query: { text: `root:${roots[r]}` },
  });
  const lemmaReading = (l: number, kind: "lemma" | "translit"): Interpretation => ({
    kind,
    label: lemmas[l],
    detail: roots[lemmaRoot[l]] || undefined,
    count: lemmaCount[l],
    query: { text: `lemma:${lemmas[l]}` },
  });
  const nameReading = (name: NameEntry): Interpretation => ({
    kind: "name",
    // The vocalised lemma: the plain form keeps Uthmani gaps (هرون, تورىة).
    label: name.stat.lemma,
    detail: name.stat.gloss ?? undefined,
    count: name.at.length,
    query: { text: `name:${name.stat.lemma}` },
  });
  const surahReading = (surah: number): Interpretation => ({
    kind: "surah",
    label: String(surah),
    count: SURAH_NAMES[surah].verses,
    query: { text: `${surah}:1-${SURAH_NAMES[surah].verses}` },
  });
  function nameHits(found: NameEntry[]): Hits {
    const spots = new Map<number, number>();
    for (const name of found) for (const [w, length] of name.at) spots.set(w, Math.max(length, spots.get(w) ?? 0));
    // إسرائيل inside بني إسرائيل is one mention, not two.
    let covered = 0;
    const ordered = [...spots].sort((a, b) => a[0] - b[0]).filter(([w, length]) => {
      const inside = w < covered;
      covered = Math.max(covered, w + length);
      return !inside;
    });
    return {
      start: ordered.map(([w]) => w),
      length: ordered.map(([, length]) => length),
      tier: ordered.map(() => 0),
      rank: ordered.map(() => 1),
    };
  }

  /**
   * Names called this, in either script. `sure` ones are spelled or translated
   * exactly so; the rest only mention a typed word (Laẓā is "Blazing Fire").
   */
  function findNames(text: string): { sure: NameEntry[]; other: NameEntry[] } {
    const common = (a: NameEntry, b: NameEntry) => b.at.length - a.at.length;
    if (hasArabic(text)) {
      const wanted = queryKeys(text);
      return { sure: names.filter((name) => anyOf([...name.arabic], wanted)).sort(common), other: [] };
    }
    const wide = latinKeysOfName(text);
    const typed = latinWords(text).filter((word) => !GLOSS_STOPWORDS.has(word));
    const sure = names.filter((name) =>
      wide.some((key) => name.latin.has(key)) ||
      (typed.length > 0 && typed.every((word) => name.called.has(word))),
    );
    const other = names.filter((name) =>
      !sure.includes(name) && typed.length > 0 && typed.every((word) => word.length > 2 && name.english.has(word)),
    );
    return { sure: sure.sort(common), other: other.sort(common) };
  }

  /** Lemmas that sound like this, split by how closely. */
  function findByEar(text: string): { close: number[]; wide: number[] } {
    const typed = latinKeysOfQuery(text);
    const close: number[] = [];
    const wide: number[] = [];
    // A final h is a letter of its own in "allah" but only an ending in
    // "salah", so it is dropped just when nothing is spelled with it.
    const spelled = lemmaLatin.some((keys) => keys?.close.some((key) => typed.close.includes(key)));
    const wanted = spelled && /h$/i.test(text.trim()) ? typed.wide : [...typed.wide, ...typed.clipped];
    lemmaLatin.forEach((keys, l) => {
      if (!keys) return;
      if (keys.close.some((key) => typed.close.includes(key))) close.push(l);
      else if (wanted.includes(keys.wide)) wide.push(l);
    });
    const common = (a: number, b: number) => lemmaCount[b] - lemmaCount[a];
    return { close: close.sort(common), wide: wide.sort(common) };
  }

  function findByMeaning(text: string): { ids: number[]; partial: boolean } {
    const typed = latinWords(text).filter((word) => !GLOSS_STOPWORDS.has(word));
    if (!typed.length) return { ids: [], partial: false };
    const says = (r: number, word: string) =>
      rootGlossWords[r].has(word) || (word.length > 3 && word.endsWith("s") && rootGlossWords[r].has(word.slice(0, -1)));
    const score = rootGlossWords.map((_, r) => typed.filter((word) => says(r, word)).length);
    const best = Math.max(...score);
    if (!best) return { ids: [], partial: false };
    const ids = score.flatMap((n, r) => (n === best ? [r] : [])).sort((a, b) => rootCount[b] - rootCount[a]);
    return { ids, partial: best < typed.length };
  }

  for (const name of compounds) {
    const spots = new Map<number, number>();
    const spelled = consecutive(phraseWords(name.stat.root));
    spelled.start.forEach((w, i) => spots.set(w, spelled.length[i]));
    // The name list also knows the case forms (ذِى ٱلْقَرْنَيْن), but stops at eleven places.
    for (const [s, a, w, length] of name.stat.occ ?? []) spots.set(ayahStart[surahFirstAyah[s - 1] + a - 1] + w - 1, length);
    name.at = [...spots].sort((a, b) => a[0] - b[0]);
  }

  // --- letters and word parts -----------------------------------------------
  let parts: PreparedParts | null = null;
  const allWords = () => collect(matchEntries(() => true, 0), false);

  const partReading = (code: string): Interpretation => ({
    kind: "part",
    label: code,
    count: countOfPart(code),
    query: { text: "", mode: "part", filters: { parts: [code] } },
  });

  /** Times per text, and the words they are in. */
  function countLetters(pattern: RegExp): { times: Uint8Array; words: number; total: number } {
    const times = Uint8Array.from(texts, (text) => countIn(text, pattern));
    let inWords = 0;
    let total = 0;
    entryUses.forEach((uses, e) => {
      const n = times[eText[e]];
      if (n) inWords += uses;
      total += n * uses;
    });
    return { times, words: inWords, total };
  }

  let board: Map<string, { words: number; times: number }> | null = null;
  function letterCounts() {
    board ??= new Map([...LETTER_BOARD, ...LETTER_BOARD_FORMS, ...LETTER_BOARD_MARKS].map((letter) => {
      const { words: inWords, total } = countLetters(letterPattern(letter)!);
      return [letter, { words: inWords, times: total }];
    }));
    return board;
  }

  function answerLetter(text: string, at: SearchFilters["at"]): Answer {
    const pattern = letterPattern(text, at);
    if (!pattern) return { kind: "letter", hits: NO_HITS, miss: "letters-in-arabic" };
    const { times } = countLetters(pattern);
    const hits = collect(matchEntries((e) => times[eText[e]] > 0, 0), false);
    // The letters that open a surah stand alone, and so come first.
    const alone = texts.map((word) => baseKey(word) === baseKey(text));
    hits.rank = hits.start.map((w) => (alone[eText[words[w]]] ? 1 : 2));
    const typed = lettersOf(text);
    const variants = (LETTER_VARIANTS[typed] ?? []).map((letter): Interpretation => ({
      kind: "letter",
      label: letter,
      count: letterCounts().get(letter)?.words ?? 0,
      query: { text: letter, mode: "letter" },
    }));
    return { kind: "letter", hits, times, readings: [...partsWritten(text).map(partReading), ...variants] };
  }

  // --- topics ---------------------------------------------------------------
  let topics: PreparedTopics | null = null;

  /** The verses about something, best first. */
  function answerTopic(text: string, atLeast = 0): Answer | null {
    const match = topics?.search(text);
    if (!match?.found || match.share <= atLeast) return null;
    const hits: Hits = { start: [], length: [], tier: [], rank: [] };
    match.score.forEach((score, ayah) => {
      if (!score) return;
      hits.start.push(ayahStart[ayah]);
      hits.length.push(0);
      hits.tier.push(0);
      hits.rank.push(1);
    });
    return { kind: "topic", hits, score: match.score, loosened: match.partial ? "some-words" : undefined };
  }

  const rootsMeaning = (text: string): Interpretation[] =>
    (topics?.rootsMeaning(text) ?? []).flatMap(({ root, english, arabic }) => {
      const r = roots.indexOf(root);
      return r < 0 ? [] : [{ ...rootReading(r, "meaning"), detail: english, detailArabic: arabic }];
    });

  // --- answering ------------------------------------------------------------
  const isEmpty = (hits: Hits) => hits.start.length === 0;

  function answerVerse({ surah, from, to, whole }: VerseRange): Answer {
    const verses = file.ayahWords[surah - 1]?.length ?? 0;
    if (from < 1 || from > verses) return { kind: "empty", hits: NO_HITS, miss: "no-such-verse" };
    const hits: Hits = { start: [], length: [], tier: [], rank: [] };
    for (let a = from; a <= Math.min(to, verses); a++) {
      hits.start.push(ayahStart[surahFirstAyah[surah - 1] + a - 1]);
      hits.length.push(0);
      hits.tier.push(0);
      hits.rank.push(1);
    }
    return { kind: whole ? "surah" : "verse", hits };
  }

  function answerRoot(text: string): Answer {
    let ids = rootsFor(text);
    let loosened: Loosened | undefined;
    if (!ids.length && hasArabic(text)) {
      // A whole word was typed where a root was asked for: use the word's root.
      const behind = new Map<number, number>();
      const match = matchWord(text);
      for (const entry of words) if (match.tier[entry] && roots[rootOf(entry)]) bump(behind, rootOf(entry));
      ids = byCount(behind).slice(0, 1).map(([r]) => r);
      if (ids.length) loosened = "affix";
    }
    return {
      kind: "root",
      hits: wordsOfRoots(new Set(ids)),
      loosened,
      readings: ids.map((r) => rootReading(r, "root")),
    };
  }

  function answerLemma(text: string): Answer {
    const exact = lemmaId(text);
    const wanted = queryKeys(text);
    const ids = exact >= 0
      ? [exact]
      : lemmaKeys.flatMap((keys, l) => (anyOf(keys, wanted) ? [l] : []));
    return { kind: "lemma", hits: wordsOfLemmas(new Set(ids)) };
  }

  function answerWord(text: string, where?: "prefix" | "contains" | "pattern"): Answer {
    if (where) return { kind: "word", hits: wordsLike(text, where) };
    const hits = collect(matchWord(text));
    const surah = findSurah(text);
    const readings = [...partsWritten(text), ...partsCalled(text)].map(partReading);
    if (surah) readings.push(surahReading(surah));
    if (!isEmpty(hits)) return { kind: "word", hits, readings };

    const root = rootsFor(text);
    if (root.length) return { ...answerRoot(text), readings: [...root.slice(1).map((r) => rootReading(r, "root")), ...readings] };

    const loose = looseKey(baseKey(text));
    if (loose.length > 1) {
      const text4 = lookUp(looseTexts, [loose], texts.length);
      const stem4 = lookUp(looseStems, [loose], entryCount);
      const lemma4 = lookUp(looseLemmas, [loose], lemmas.length);
      const near = collect(matchEntries((e) => Boolean(text4[eText[e]] || stem4[e] || lemma4[lemmaOf(e)]), 4));
      if (!isEmpty(near)) return { kind: "word", hits: near, loosened: "spelling", readings };
    }
    const apart = splitApart(text);
    if (!isEmpty(apart)) return { kind: "phrase", hits: apart, loosened: "spelling", readings };
    const stripped = withoutPrefix(text);
    if (stripped) {
      const without = collect(matchWord(stripped));
      if (!isEmpty(without)) return { kind: "word", hits: without, loosened: "affix", readings };
    }
    if (baseKey(text).length >= LETTERS_FOR_PREFIX) {
      const started = wordsLike(text, "prefix");
      if (!isEmpty(started)) return { kind: "word", hits: started, loosened: "prefix", readings };
    }
    if (surah) return { ...answerVerse(wholeSurah(surah)) };
    return { kind: "word", hits: NO_HITS };
  }

  /** و, ف, ب, ك, ل and the article, typed onto a word the Quran never joins them to. */
  function withoutPrefix(text: string): string | null {
    const key = baseKey(text);
    const stripped = key.replace(/^[\u0648\u0641]?(?:[\u0628\u0643\u0644]?\u0627\u0644|\u0644\u0644|[\u0628\u0643\u0644])?/, "");
    return stripped.length > 1 && stripped !== key ? stripped : null;
  }

  /** Two words typed without the space between them: الحمدلله، عبدالله. */
  function splitApart(text: string): Hits {
    const letters = baseKey(text);
    for (let i = letters.length - 2; i >= 2; i--) {
      const parts = [letters.slice(0, i), letters.slice(i)];
      if (!parts.every((part) => isWritten([part]))) continue;
      const hits = consecutive(parts);
      if (!isEmpty(hits)) return hits;
    }
    return NO_HITS;
  }

  function wordsLike(text: string, where: "prefix" | "contains" | "pattern"): Hits {
    const wanted = [...queryKeys(text)];
    // ك*ب: the pieces in this order, the first and last at the word's edges.
    const pattern = where === "pattern"
      ? new RegExp(`^${text.split(/\*+/).map((piece) => baseKey(piece).replace(/[^\u0621-\u064A]/g, "")).join(".*")}$`)
      : null;
    const like = (keys: readonly string[]) => keys.some((key) => (pattern
      ? pattern.test(key)
      : wanted.some((want) => (where === "prefix" ? key.startsWith(want) : key.includes(want)))));
    const textLike = textKeys.map(like);
    const lemmaLike = lemmaKeys.map(like);
    const match = matchEntries(() => true, 0);
    for (let e = 0; e < entryCount; e++) {
      match.tier[e] = textLike[eText[e]] ? 1 : like(stemKeys[e]) ? 2 : lemmaLike[lemmaOf(e)] ? 3 : 0;
      match.rank[e] = match.tier[e];
    }
    return collect(match);
  }

  /** Every place these words follow one another inside one ayah. */
  function consecutive(parts: string[]): Hits {
    const matches = parts.map((part) => {
      const wanted = queryKeys(part);
      const textHit = lookUp(textsByKey, wanted, texts.length);
      const bareHit = lookUp(baresByKey, wanted, entryCount);
      const stemHit = lookUp(stemsByKey, wanted, entryCount);
      return bareHit.map((bare, e) => (textHit[eText[e]] ? 1 : bare || stemHit[e] ? 2 : 0));
    });
    const hits: Hits = { start: [], length: [], tier: [], rank: [] };
    for (let w = 0; w + parts.length <= words.length; w++) {
      if (!matches[0][words[w]] || wordAyah[w] !== wordAyah[w + parts.length - 1]) continue;
      let exact = true;
      let found = true;
      for (let i = 0; i < parts.length && found; i++) {
        const tier = matches[i][words[w + i]];
        found = tier > 0;
        exact &&= tier === 1;
      }
      if (!found) continue;
      hits.start.push(w);
      hits.length.push(parts.length);
      hits.tier.push(0);
      hits.rank.push(exact ? 1 : 2);
    }
    return hits;
  }

  function answerPhrase(text: string): Answer {
    // One word of the mushaf is written with a space in it (إِلْ يَاسِينَ, 37:130).
    const whole = queryKeys(text);
    if ([...whole].some((key) => textsByKey.has(key))) return answerWord(text);

    const parts = phraseWords(text);
    const hits = consecutive(parts);
    const named = findNames(text).sure;
    // A compound name found as this very phrase is not a second reading of it.
    const readings = named.filter((name) => name.at.length !== hits.start.length).map(nameReading);
    readings.unshift(...partsCalled(text).map(partReading));
    const surah = findSurah(text);
    if (surah) readings.push(surahReading(surah));
    if (!isEmpty(hits)) return { kind: "phrase", hits, readings };
    if (named.length) return { kind: "name", hits: nameHits(named) };
    if (surah) return answerVerse(wholeSurah(surah));
    const scattered = answerScattered(parts);
    return { ...scattered, readings: [...partsCalled(text).map(partReading), ...(scattered.readings ?? [])] };
  }

  /** The words of a phrase that never occurs, wherever one ayah holds them all. */
  function answerScattered(parts: string[]): Answer {
    const matches = parts.map((part) => {
      const match = matchWord(part).tier;
      const stripped = match.some(Boolean) ? null : withoutPrefix(part);
      return stripped ? matchWord(stripped).tier : match;
    });
    let present = matches.filter((match) => match.some(Boolean));
    if (!present.length) return { kind: "phrase", hits: NO_HITS };

    /** How many of the words each ayah holds. */
    const holding = () => {
      const held = new Uint8Array(ayahSurah.length);
      for (const match of present) {
        let seen = -1;
        for (let w = 0; w < words.length; w++) {
          if (!match[words[w]] || wordAyah[w] === seen) continue;
          seen = wordAyah[w];
          held[seen]++;
        }
      }
      return held;
    };
    let held = holding();
    let enough = present.length;
    if (!held.some((n) => n >= enough)) {
      // أبو لهب is أبي لهب where it stands, and القرآن الكريم is قرآن كريم.
      present = present.map((match) => {
        const ids = new Set<number>();
        match.forEach((tier, e) => { if (tier && lemmas[lemmaOf(e)]) ids.add(lemmaOf(e)); });
        return match.map((tier, e) => (tier || ids.has(lemmaOf(e)) ? 1 : 0));
      });
      held = holding();
    }
    // One mistyped word should not lose a verse the others give away.
    if (!held.some((n) => n >= enough) && parts.length > 2) {
      enough = Math.max(Math.ceil(parts.length / 2), 2, held.reduce((most, n) => Math.max(most, n), 0));
    }

    const readings = parts.flatMap((part, i): Interpretation[] => {
      let count = 0;
      matches[i].forEach((tier, e) => { if (tier) count += entryUses[e]; });
      return count ? [{ kind: "lemma", label: part, count, query: { text: part } }] : [];
    });
    const hits: Hits = { start: [], length: [], tier: [], rank: [] };
    words.forEach((entry, w) => {
      if (held[wordAyah[w]] < enough || !present.some((match) => match[entry])) return;
      hits.start.push(w);
      hits.length.push(1);
      hits.tier.push(0);
      hits.rank.push(1);
    });
    if (isEmpty(hits)) return { kind: "phrase", hits, readings };
    return { kind: "word", hits, loosened: enough < parts.length ? "some-words" : "same-ayah", readings };
  }

  function answerName(text: string): Answer {
    const { sure, other } = findNames(text);
    const found = sure.length ? sure : other;
    if (found.length) return { kind: "name", hits: nameHits(found), readings: [...sure, ...other].map(nameReading) };
    const rooted = hasArabic(text)
      ? rootedNames.filter((l) => anyOf(lemmaKeys[l], queryKeys(text)))
      : rootedNames.filter((l) => latinKeysOfQuery(text).wide.includes(lemmaLatin[l]!.wide));
    if (rooted.length) return { kind: "name", hits: wordsOfLemmas(new Set(rooted)) };
    // Partial typing: the names that start this way.
    const key = hasArabic(text) ? baseKey(text) : latinKeysOfQuery(text).wide[0] ?? "";
    if (key.length < 2) return { kind: "name", hits: NO_HITS };
    const started = names.filter((name) => [...(hasArabic(text) ? name.arabic : name.latin)].some((k) => k.startsWith(key)));
    return {
      kind: "name",
      hits: nameHits(started),
      loosened: started.length ? "prefix" : undefined,
      readings: started.sort((a, b) => b.at.length - a.at.length).map(nameReading),
    };
  }

  function answerMeaning(text: string): Answer {
    const { ids, partial } = findByMeaning(text);
    const { sure, other } = findNames(text);
    const named = [...sure, ...other];
    const readings = [...ids.map((r) => rootReading(r, "meaning")), ...named.map(nameReading)];
    if (ids.length) return { kind: "meaning", hits: wordsOfRoots(new Set(ids)), loosened: partial ? "some-words" : undefined, readings };
    if (named.length) return { kind: "meaning", hits: nameHits(named), readings };
    return { kind: "meaning", hits: NO_HITS, miss: "no-meaning" };
  }

  /**
   * Latin letters may spell a name, sound out an Arabic word or be English. One
   * reading is listed, the rest are offered beside it: merging them would bury
   * صَلَوٰة under every verb that happens to sound like "salat".
   */
  function answerLatin(text: string, mode: SearchQuery["mode"]): Answer {
    const english = mode !== "word";
    const surah = findSurah(text);
    const { sure, other: mentioned } = findNames(text);
    const ear = findByEar(text);
    const meaning = findByMeaning(text);
    // Nearly every short English word sounds like some particle ("men" is مِن),
    // so particles count only when nothing else does.
    const isContent = (l: number) => !isParticleLemma(l);
    const close = ear.close.filter(isContent);
    const wide = ear.wide.filter(isContent);
    const heard = close.length ? close : wide.length ? wide : [...ear.close, ...ear.wide];
    const alsoHeard = close.length ? wide : [];
    const meant = english && !meaning.partial ? meaning.ids : [];

    const total = (counts: Uint32Array, ids: number[]) => ids.reduce((sum, id) => sum + counts[id], 0);
    // An English word can also sound like a rare Arabic one: "man" is meant as
    // man far more often than as مَنّ. Go by how much of the Quran each explains.
    const soundsRight = heard.length > 0 && total(lemmaCount, heard) * 2 >= total(rootCount, meant);

    const named = english ? sure : [];
    const nameLemmas = new Set([...nameByLemma].filter(([, name]) => named.includes(name)).map(([l]) => l));
    const bySound = [...heard, ...alsoHeard].filter((l) => !nameLemmas.has(l)).map((l) => lemmaReading(l, "translit"));
    const bySense = meant.map((r) => rootReading(r, "meaning"));
    const readings: Interpretation[] = [
      ...(english ? partsCalled(text).map(partReading) : []),
      ...named.map(nameReading),
      ...(soundsRight ? [...bySound, ...bySense] : [...bySense, ...bySound]),
      ...(english ? mentioned.map(nameReading) : []),
      ...(surah ? [surahReading(surah)] : []),
    ];

    if (named.length) return { kind: "name", hits: nameHits(named), readings };
    if (soundsRight) return { kind: "translit", hits: wordsOfLemmas(new Set(heard)), readings };
    if (meant.length) return { kind: "meaning", hits: wordsOfRoots(new Set(meant)), readings };
    // Not called that, only described with the word: a matter of meaning.
    if (english && mentioned.length) return { kind: "meaning", hits: nameHits(mentioned), readings };
    if (surah && english) return { ...answerVerse(wholeSurah(surah)), readings };
    // r-h-m, the way roots are written in Latin letters.
    if (/^\s*[a-z']{1,2}(?:[\s\-.\u00B7][a-z']{1,2}){1,3}\s*$/i.test(text)) {
      const byLetters = answerRoot(text);
      if (!isEmpty(byLetters.hits)) return byLetters;
    }
    if (meaning.ids.length && english) return answerMeaning(text);
    // Several words that mean nothing together may still be known one by one.
    const parts = text.split(/\s+/).filter((part) => part.length > 2);
    const each = parts.length > 1 ? parts.flatMap((part) => (answerLatin(part, mode).readings ?? []).slice(0, 1)) : [];
    return { kind: english ? "meaning" : "translit", readings: [...readings, ...each], hits: NO_HITS, miss: english ? "no-meaning" : "nothing" };
  }

  function answer(query: SearchQuery): Answer & { parsed: ReturnType<typeof parseQuery> } {
    const mode = query.mode === "part" ? "all" : query.mode ?? "all";
    const byParts = Boolean(query.filters?.parts?.length);
    const parsed = parseQuery(query.text, mode);
    const main = parsed.main;
    if (!main) return byParts && !query.text.trim() ? { kind: "part", hits: allWords(), parsed } : { kind: "empty", hits: NO_HITS, parsed };
    // With parts chosen, a verse or a surah says where to look for them.
    if (byParts && main.kind === "verse") return { kind: "part", hits: allWords(), parsed: { ...parsed, main: null, range: main.range } };
    const result = ((): Answer => {
      switch (main.kind) {
        case "verse": return answerVerse(main.range);
        case "root": return answerRoot(main.text);
        case "lemma": return answerLemma(main.text);
        case "name": return answerName(main.text);
        case "meaning": {
          const sense = hasArabic(main.text) ? null : answerMeaning(main.text);
          const about = answerTopic(main.text);
          if (about) {
            const byRoot = rootsMeaning(main.text);
            const known = (sense?.loosened ? [] : sense?.readings ?? []).map((reading) => ({ ...byRoot.find(({ label }) => label === reading.label), ...reading }));
            return { ...about, readings: [...known, ...byRoot.filter(({ label }) => !known.some((reading) => reading.label === label))] };
          }
          return sense ?? { kind: "meaning", hits: NO_HITS, miss: "no-meaning" };
        }
        case "phrase": return answerPhrase(main.text);
        case "latin": return answerLatin(main.text, mode);
        case "letter": return answerLetter(main.text, query.filters?.at);
        // One letter is no word: it is every word that holds it.
        case "word": return mode === "all" && !main.where && letterCount(main.text) === 1
          ? answerLetter(main.text, query.filters?.at)
          : answerWord(main.text, main.where);
        case "tag": return { kind: "tag", hits: collect(matchEntries((e) => classOf(tagOf(e)) === main.pos, 0), false) };
      }
    })();
    if (mode === "all" && topics && (main.kind === "phrase" || main.kind === "word" || main.kind === "latin") && !("where" in main && main.where)) {
      // Nothing is written like this, or only scattered: then the verses about it.
      const about = isEmpty(result.hits) || result.loosened === "some-words" || result.loosened === "same-ayah" ? answerTopic(main.text, isEmpty(result.hits) ? 0 : 0.5)
        // Gambling is not a misspelt moon.
        : result.loosened === "spelling" ? answerTopic(main.text, 0.99) : null;
      if (about) return { ...about, readings: result.readings, parsed };
    }
    // ا ل م spelled out is a root too, but so are the letters that open a surah.
    if (main.kind === "root" && isEmpty(result.hits) && mode === "all") return { ...answerWord(main.text), parsed };
    return { ...result, parsed };
  }

  const classOf = (tag: number) => {
    const name = tags[tag];
    return isQacTag(name) ? QAC_TAG_POS[name] : "P";
  };

  // --- filters and facets ---------------------------------------------------
  // One keystroke asks the same thing twice: for the results and for the
  // suggestions beside them.
  let last: { key: string; result: SearchResult } | null = null;
  function search(query: SearchQuery): SearchResult {
    const { text, mode = "all", sort = "closest", filters = {} } = query;
    const key = JSON.stringify([text.trim(), mode, sort, filters]);
    if (last?.key !== key) last = { key, result: find(query) };
    return last.result;
  }

  function find(query: SearchQuery): SearchResult {
    const { hits, parsed, ...found } = answer(query);
    const filters: SearchFilters = query.filters ?? {};

    const fixed: ((w: number, entry: number) => boolean)[] = [];
    if (parsed.root) {
      const ids = new Set(rootsFor(parsed.root));
      fixed.push((_, entry) => ids.has(rootOf(entry)));
    }
    if (parsed.lemma) {
      const wanted = queryKeys(parsed.lemma);
      const exact = lemmaId(parsed.lemma);
      fixed.push((_, entry) => (exact >= 0 ? lemmaOf(entry) === exact : anyOf(lemmaKeys[lemmaOf(entry)], wanted)));
    }
    if (parsed.pos) fixed.push((_, entry) => classOf(tagOf(entry)) === parsed.pos);
    if (parsed.range) {
      const { surah, from, to } = parsed.range;
      fixed.push((w) => {
        const ayah = wordAyah[w];
        return ayahSurah[ayah] === surah && ayahNumber[ayah] >= from && ayahNumber[ayah] <= to;
      });
    }

    const wantSurah = filters.surah?.length ? new Set(filters.surah) : null;
    const wantPlace = filters.place ?? null;
    const wantTag = filters.tag?.length ? new Set(filters.tag.map((tag) => tags.indexOf(tag))) : null;
    const wantLemma = filters.lemma?.length ? new Set(filters.lemma.map(lemmaId)) : null;
    const wantTier = filters.tier ?? null;
    if (filters.parts?.length && !parts) throw new Error("The word parts are not loaded");
    const wantParts = filters.parts?.length ? parts!.filter(filters.parts) : null;

    // Arrays rather than maps: pos:N alone asks this of thirty thousand words.
    const surahFacet = new Uint32Array(115);
    const tagFacet = new Uint32Array(tags.length);
    const lemmaFacet = new Uint32Array(lemmas.length);
    const rootFacet = new Uint32Array(roots.length);
    const patternUses = new Uint32Array(parts?.patternCount ?? 0);
    let times = 0;
    const place: [number, number] = [0, 0];
    const tiers: [number, number, number, number] = [0, 0, 0, 0];
    const start: number[] = [];
    const length: number[] = [];
    const tier: number[] = [];
    const ayahRank = new Uint8Array(ayahSurah.length);
    const surahs = new Uint8Array(115);
    // Word classes and lemmas describe single words, not verses or phrases.
    const perWord = found.kind !== "verse" && found.kind !== "surah" && found.kind !== "phrase" && found.kind !== "topic";

    // A verse found by its topic passes when any of its words does.
    const holds = (w: number, test: (w: number, entry: number) => boolean) => {
      if (found.kind !== "topic") return test(w, words[w]);
      for (let at = w; at < ayahStart[wordAyah[w] + 1]; at++) if (test(at, words[at])) return true;
      return false;
    };

    for (let i = 0; i < hits.start.length; i++) {
      const w = hits.start[i];
      const entry = words[w];
      if (fixed.length && !fixed.every((test) => holds(w, test))) continue;
      const surah = ayahSurah[wordAyah[w]];
      const makki = SURAH_NAMES[surah].revelationPlace === "makkah";
      const fails =
        (wantSurah && !wantSurah.has(surah) ? 1 : 0) |
        (wantPlace && (wantPlace === "makkah") !== makki ? 2 : 0) |
        (wantTag && !holds(w, (_, e) => wantTag.has(tagOf(e))) ? 4 : 0) |
        (wantLemma && !holds(w, (_, e) => wantLemma.has(lemmaOf(e))) ? 8 : 0) |
        (wantTier && hits.tier[i] !== wantTier ? 16 : 0) |
        (wantParts && !holds(w, (at) => !wantParts.verdict[parts!.patternOf[at]]) ? 32 : 0);
      // A facet counts what its own filter hides, and nothing the others hide:
      // that is what makes every number equal what choosing it will list.
      if (!(fails & ~1)) surahFacet[surah]++;
      if (!(fails & ~2)) place[makki ? 0 : 1]++;
      if (perWord && !(fails & ~4)) tagFacet[tagOf(entry)]++;
      if (perWord && !(fails & ~8) && lemmas[lemmaOf(entry)]) lemmaFacet[lemmaOf(entry)]++;
      if (hits.tier[i] && !(fails & ~16)) tiers[hits.tier[i] - 1]++;
      if (parts && perWord && !(fails & ~32)) patternUses[parts.patternOf[w]]++;
      if (fails) continue;
      if (found.times) times += found.times[eText[entry]];
      start.push(w);
      length.push(hits.length[i]);
      tier.push(hits.tier[i]);
      surahs[surah] = 1;
      if (perWord && roots[rootOf(entry)]) rootFacet[rootOf(entry)]++;
      const ayah = wordAyah[w];
      ayahRank[ayah] = Math.min(hits.rank[i], ayahRank[ayah] || 9);
    }

    const order: number[] = [];
    ayahRank.forEach((rank, ayah) => { if (rank) order.push(ayah); });
    // Mushaf order so far, and the sort is stable.
    const { score } = found;
    if ((query.sort ?? "closest") === "closest") order.sort((a, b) => (score ? score[b] - score[a] : ayahRank[a] - ayahRank[b]));

    const facets: SearchFacets = {
      surah: counted(surahFacet),
      place,
      tag: mostFirst(tagFacet).map(([t, n]) => [tags[t], n]),
      lemma: mostFirst(lemmaFacet).map(([l, n]) => [lemmas[l], n]),
      parts: parts?.countCodes(patternUses, wantParts) ?? [],
    };

    const mode = query.mode ?? "all";
    return {
      kind: found.kind,
      query,
      total: start.length,
      times: found.times ? times : null,
      ayahs: order.length,
      surahs: surahs.reduce((sum, n) => sum + n, 0),
      tiers,
      interpretations: interpret(query, found, hits, facets).slice(0, MAX_READINGS),
      facets,
      approximate: Boolean(found.loosened),
      loosened: found.loosened ?? null,
      miss: hits.start.length ? null : found.readings?.length || !isUnfinished(query.text, parsed.main) ? found.miss ?? "nothing" : "unfinished",
      elsewhere: mode === "all" || mode === "part" || hits.start.length ? 0 : find({ text: query.text }).total,
      roots: mostFirst(rootFacet).slice(0, 5).map(([r]) => ({ root: roots[r], count: rootCount[r], gloss: rootGlosses[r] })),
      hits: { start: new Int32Array(start), length: new Uint8Array(length), tier: new Uint8Array(tier) },
      ayahOrder: new Int32Array(order),
    };
  }

  /** The ways to read the query: other senses, then the dictionary words it covers. */
  function interpret(query: SearchQuery, found: Omit<Answer, "hits">, hits: Hits, facets: SearchFacets): Interpretation[] {
    const readings = found.readings ?? [];
    if (found.kind !== "word" || found.loosened === "same-ayah" || found.loosened === "some-words") return readings;
    if (facets.lemma.length < 2) return readings;
    // By most of its words, not any: أَئِنَّ alone would make إِنّ agree with أن.
    const agreeing = new Int32Array(lemmas.length);
    hits.start.forEach((w, i) => { agreeing[lemmaOf(words[w])] += hits.rank[i] > 4 ? -1 : 1; });
    // Agreement with the typed vowels and ة outranks frequency; tiers do not,
    // or a rare word would lead only because it takes no prefix.
    const disagrees = (lemma: string) => (agreeing[lemmaId(lemma)] < 0 ? 1 : 0);
    const choices = facets.lemma
      .map(([lemma, count]): Interpretation => ({
        kind: "lemma",
        label: lemma,
        detail: roots[lemmaRoot[lemmaId(lemma)]] || undefined,
        count,
        query: { ...query, filters: { ...query.filters, lemma: [lemma] } },
      }))
      .sort((a, b) => disagrees(a.label) - disagrees(b.label));
    return [...choices.slice(0, MAX_READINGS - Math.min(readings.length, 1)), ...readings];
  }

  // --- reading results ------------------------------------------------------
  function page(result: SearchResult, offset: number, limit: number): ResultAyah[] {
    const { start, length, tier } = result.hits;
    const { filters = {}, text } = result.query;
    const pattern = result.kind === "letter" ? letterPattern(text, filters.at) : null;
    const chosen = filters.parts?.length ? filters.parts : null;
    const marksOf = (w: number) => {
      const marks = pattern ? letterRanges(texts[eText[words[w]]], pattern) : chosen && parts ? parts.ranges(w, chosen) : [];
      return marks.length ? { marks } : {};
    };
    return [...result.ayahOrder.slice(offset, offset + limit)].map((ayah) => {
      const first = ayahStart[ayah];
      const end = ayahStart[ayah + 1];
      const hits: ResultAyah["hits"] = [];
      for (let i = lowerBound(start, first); i < start.length && start[i] < end; i++) {
        for (let k = 0; k < length[i]; k++) {
          const entry = words[start[i] + k];
          hits.push({
            position: start[i] + k - first + 1,
            lead: k === 0,
            tier: tier[i] as Tier | 0,
            lemma: lemmas[lemmaOf(entry)],
            root: roots[rootOf(entry)],
            tag: tags[tagOf(entry)],
            ...marksOf(start[i] + k),
          });
        }
      }
      return {
        sura: ayahSurah[ayah],
        ayah: ayahNumber[ayah],
        words: words.slice(first, end).map((entry) => texts[eText[entry]]),
        hits,
        // Asked for by number in this mode, a verse shows what it was said to be about.
        ...((result.kind === "topic" || result.query.mode === "meaning") && topics ? { topics: topics.of(ayah) } : {}),
      };
    });
  }

  // --- suggestions ----------------------------------------------------------
  function suggest(raw: string, limit = 7): Suggestion[] {
    const text = raw.trim();
    // A wildcard already says how the word goes on.
    if (!text || text.includes("*")) return [];
    const result = search({ text });
    const out: Suggestion[] = [];
    const seen = new Set<string>();
    const add = (item: Suggestion) => {
      const key = `${item.kind === "translit" ? "lemma" : item.kind}:${item.label}`;
      if (item.count > 0 && !seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    };

    if (result.kind === "verse" || result.kind === "surah") {
      const [first] = page(result, 0, 1);
      if (first) {
        add(result.kind === "surah"
          ? surahReading(first.sura)
          : { kind: "verse", label: `${first.sura}:${first.ayah}`, detail: String(first.sura), count: result.total, query: { text } });
      }
      return out;
    }

    const arabic = hasArabic(text);
    if (result.total && arabic && !result.approximate && (result.kind === "word" || result.kind === "phrase")) {
      add({ kind: "word", label: text, count: result.total, query: { text } });
    }
    if (!result.approximate) for (const reading of result.interpretations) if (reading.kind !== "lemma") add(reading);
    for (const code of partsCalled(text, true).slice(0, 2)) add(partReading(code));
    const single = arabic && !/\s/.test(text);
    if ((single && result.kind !== "letter") || result.kind === "root") {
      const letters = result.kind === "root" ? result.roots[0]?.root ?? text : text;
      for (const r of rootsFor(letters).slice(0, 2)) add(rootReading(r, "root"));
      if (result.roots[0]) add(rootReading(roots.indexOf(result.roots[0].root), "root"));
    }

    // Then what the typing could still become, commonest first.
    const wanted = arabic ? [...queryKeys(text)] : latinKeysOfQuery(text).wide;
    if (single ? wanted[0]?.length > 1 : !arabic) {
      const starts = (keys: readonly string[]) => keys.some((key) => wanted.some((want) => key.startsWith(want)));
      const named = names.filter((name) => starts([...(arabic ? name.arabic : name.latin)])).sort((a, b) => b.at.length - a.at.length);
      for (const name of named.slice(0, 3)) add(nameReading(name));
      lemmas
        .map((_, l) => l)
        .filter((l) => lemmas[l] && !nameByLemma.has(l) && starts(arabic ? lemmaKeys[l] : [lemmaLatin[l]!.wide]))
        .sort((a, b) => lemmaCount[b] - lemmaCount[a])
        .slice(0, limit)
        .forEach((l) => add(lemmaReading(l, arabic ? "lemma" : "translit")));
      const surahs = surahsStartingWith(text).slice(0, 2);
      if (surahs.length) out.splice(Math.max(0, Math.min(out.length, limit - surahs.length)), 0, ...surahs.map(surahReading).filter((s) => !seen.has(`surah:${s.label}`)));
    }
    return out.slice(0, limit);
  }

  function kindsWithHits(text: string): SearchMode[] {
    return (Object.keys(KINDS) as (keyof typeof KINDS)[]).filter((mode) => {
      const { hits, parsed } = answer({ text, mode, filters: {} });
      // A verse number or a root:… field is the same search in every mode, and is none of these.
      return hits.start.length > 0 && parsed.main !== null && KINDS[mode].includes(parsed.main.kind);
    });
  }

  function useParts(file: PartsFile) {
    parts = prepareParts(file);
    last = null;
  }

  function useTopics(file: TopicsFile) {
    topics = prepareTopics(file);
    last = null;
  }

  return { search, kindsWithHits, page, suggest, coverage, useParts, useTopics, letterCounts };
}

/** Each kind of search a reader can switch to, and the parsed kinds that are really that kind. */
const KINDS = {
  word: ["word", "latin"],
  root: ["root"],
  name: ["name"],
  meaning: ["meaning"],
  phrase: ["phrase"],
  letter: ["letter"],
} satisfies Partial<Record<SearchMode, string[]>>;

function lowerBound(sorted: Int32Array, value: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (sorted[mid] < value) low = mid + 1;
    else high = mid;
  }
  return low;
}
