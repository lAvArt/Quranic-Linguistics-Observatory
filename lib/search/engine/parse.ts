import { SURAH_NAMES } from "@/lib/data/surahData";
import { parseSearchQuery } from "@/lib/search/queryParser";
import type { PartOfSpeech } from "@/lib/schema/types";
import { baseKey, hasArabic, latinKeysOfName, latinKeysOfQuery, plainLetters } from "@/lib/search/engine/keys";
import type { SearchMode } from "@/lib/search/engine/types";

export interface VerseRange {
  surah: number;
  /** 1-based, inclusive. Not checked against the surah's length. */
  from: number;
  to: number;
  /** The whole surah was asked for, by name or number. */
  whole: boolean;
}

/** What to look for, and what else each word must satisfy. */
export interface ParsedQuery {
  /** The part that decides how to search; null when only fields were given. */
  main:
    | { kind: "verse"; range: VerseRange }
    | { kind: "word" | "phrase" | "latin" | "root" | "lemma" | "name" | "meaning" | "letter"; text: string; where?: "prefix" | "contains" | "pattern" }
    | { kind: "tag"; pos: PartOfSpeech }
    | null;
  root?: string;
  lemma?: string;
  pos?: PartOfSpeech;
  range?: VerseRange;
}

const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;
const PUNCTUATION = /[\u060C\u061B\u061F\u066A-\u066D\u06D4!?;"\u00AB\u00BB\u201C\u201D(){}[\]\uFD3E\uFD3F]/g;
const QUOTED = /^\s*["\u00AB\u201C](.+)["\u00BB\u201D]\s*$/;
const VERSE = /^(\d{1,3})\s*[:./ ]\s*(\d{1,3})(?:\s*[-\u2013\u2014]\s*(\d{1,3}))?$/;
const NAMED_VERSE = /^(.*?\D)\s*(?:\u0622\u064A\u0629|\u0627\u0644\u0622\u064A\u0629|\bverse|\bayah|\baya|:)?\s*(\d{1,3})(?:\s*[-\u2013\u2014]\s*(\d{1,3}))?$/i;
const SURAH_WORD = /^\s*(?:\u0633\u0648\u0631\u0629|\u0633\u0648\u0631\u0647|surah|surat|sura|chapter)\s+/i;
const NAME_FIELD = /(?:^|\s)(?:name|\u0627\u0633\u0645):(.+)$/i;
// ر ح م, ر-ح-م and ر.ح.م are how roots are written in dictionaries.
const SPELLED_ROOT = /^\s*[\u0621-\u064A](?:[\s\-\u2010-\u2015.\u00B7\u060C\u0640]+[\u0621-\u064A]){1,4}\s*$/;
const SPELLED_ROOT_FIELD = /\b(root|r):\s*([\u0621-\u064A](?:[\s\-\u2010-\u2015.\u00B7\u0640]+[\u0621-\u064A](?![\u0621-\u064A])){1,4})/i;
const NOT_LETTERS = /[^\u0621-\u064A\u0671]/g;

function digits(value: string): string {
  return value.replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) & 0xf));
}

const surahIds = Object.keys(SURAH_NAMES).map(Number);
let surahByArabic: Map<string, number> | null = null;
let surahByLatin: Map<string, number> | null = null;

function surahIndex() {
  if (!surahByArabic || !surahByLatin) {
    surahByArabic = new Map();
    surahByLatin = new Map();
    // Its two letters are as often typed the way they are read out.
    surahByArabic.set("ياسين", 36);
    for (const id of surahIds) {
      const { arabic, name } = SURAH_NAMES[id];
      const key = baseKey(arabic);
      surahByArabic.set(key, id);
      const bare = key.replace(/^\u0627\u0644(?=..)/, "");
      if (!surahByArabic.has(bare)) surahByArabic.set(bare, id);
      for (const k of latinKeysOfName(name.replace(/^Aal-E-/, "Aal "))) if (!surahByLatin.has(k)) surahByLatin.set(k, id);
    }
  }
  return { surahByArabic, surahByLatin };
}

export function wholeSurah(surah: number): VerseRange {
  // A number past 114 keeps a range, so the answer can be "no such verse".
  return { surah, from: 1, to: SURAH_NAMES[surah]?.verses ?? 1, whole: true };
}

/** The surah a string names, in either script, or null. */
export function findSurah(text: string): number | null {
  const name = text.replace(SURAH_WORD, "").trim();
  if (!name) return null;
  const index = surahIndex();
  if (hasArabic(name)) return index.surahByArabic.get(baseKey(name)) ?? null;
  for (const key of latinKeysOfQuery(name).wide) {
    const hit = index.surahByLatin.get(key);
    if (hit) return hit;
  }
  return null;
}

/** Surahs whose name starts with what was typed so far. */
export function surahsStartingWith(text: string): number[] {
  const name = text.replace(SURAH_WORD, "").trim();
  if (!name) return [];
  const { surahByArabic: arabic, surahByLatin: latin } = surahIndex();
  const found = new Set<number>();
  if (hasArabic(name)) {
    const key = baseKey(name);
    if (key.length < 2) return [];
    for (const [k, id] of arabic) if (k.startsWith(key)) found.add(id);
  } else {
    for (const key of latinKeysOfQuery(name).wide) for (const [k, id] of latin) if (k.startsWith(key)) found.add(id);
  }
  return [...found];
}

export function parseVerse(raw: string): VerseRange | null {
  const text = digits(raw).trim();
  const verse = VERSE.exec(text);
  if (verse) return range(Number(verse[1]), Number(verse[2]), verse[3]);
  const asked = SURAH_WORD.test(text);
  const number = /^\d{1,3}$/.exec(text.replace(SURAH_WORD, "").trim());
  if (number) return wholeSurah(Number(number[0]));
  const named = NAMED_VERSE.exec(text);
  if (named) {
    const surah = findSurah(named[1].replace(/[:\s]+$/, ""));
    if (surah) return range(surah, Number(named[2]), named[3]);
  }
  if (asked) {
    const surah = findSurah(text);
    if (surah) return wholeSurah(surah);
  }
  return null;
}

function range(surah: number, first: number, last: string | undefined): VerseRange {
  const second = last ? Number(last) : first;
  return { surah, from: Math.min(first, second), to: Math.max(first, second), whole: false };
}

/** A root spelled out letter by letter, joined, or null. */
export function spelledRoot(text: string): string | null {
  return SPELLED_ROOT.test(text) ? text.replace(/\u0640/g, "").replace(NOT_LETTERS, "") : null;
}

/**
 * QAC writes يَٰٓأَيُّهَا as one word, so a يا standing alone belongs to the word
 * after it.
 */
export function phraseWords(text: string): string[] {
  // A pasted ayah brings its number, dashes and pause signs along.
  const words = text.split(/\s+/).filter((word) => /\p{L}/u.test(word));
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const key = baseKey(words[i]);
    if (/^[\u0648\u0641]?\u064A\u0627$/.test(key) && i + 1 < words.length) {
      out.push(words[i] + words[i + 1]);
      i++;
    } else {
      out.push(words[i]);
    }
  }
  return out;
}

export function parseQuery(raw: string, mode: SearchMode): ParsedQuery {
  const text = plainLetters(raw).trim();
  if (!text) return { main: null };
  if (mode === "letter") return { main: { kind: "letter", text } };
  // The word-parts mode only changes what the page offers beside the box.
  if (mode === "part") mode = "all";

  const quoted = QUOTED.exec(text);
  if (quoted && mode === "all") return { main: textQuery(quoted[1], "phrase") };

  // By number only: "Joseph" there is a subject, not a surah.
  if (mode === "meaning" && /\d/.test(text)) {
    const verse = parseVerse(text);
    if (verse) return { main: { kind: "verse", range: verse } };
  }
  if (mode === "all") {
    const verse = parseVerse(text);
    if (verse) return { main: { kind: "verse", range: verse } };
    const root = spelledRoot(text);
    if (root) return { main: { kind: "root", text: root } };
  }

  const nameField = NAME_FIELD.exec(text);
  if (nameField) return { main: { kind: "name", text: clean(nameField[1]) } };

  const joined = text.replace(SPELLED_ROOT_FIELD, (_, field: string, letters: string) => `${field}:${letters.replace(NOT_LETTERS, "")}`);
  const fields = parseSearchQuery(joined);
  const range = fields.ayah ? parseVerse(fields.ayah) ?? undefined : undefined;
  const parsed: ParsedQuery = { main: null, root: fields.root, lemma: fields.lemma, pos: fields.pos, range };

  const free = clean(fields.text ?? fields.freeText);
  if (free) parsed.main = textQuery(free, mode);
  else if (fields.gloss) parsed.main = { kind: "meaning", text: clean(fields.gloss) };
  // With fields alone, the most telling one leads and the rest narrow it.
  else if (fields.root) {
    parsed.main = { kind: "root", text: fields.root };
    parsed.root = undefined;
  } else if (fields.lemma) {
    parsed.main = { kind: "lemma", text: fields.lemma };
    parsed.lemma = undefined;
  } else if (fields.pos) {
    parsed.main = { kind: "tag", pos: fields.pos };
    parsed.pos = undefined;
  } else if (range) {
    parsed.main = { kind: "verse", range };
    parsed.range = undefined;
  }
  return parsed;
}

function clean(value: string): string {
  return value.replace(PUNCTUATION, " ").replace(/\s+/g, " ").trim();
}

function textQuery(raw: string, mode: SearchMode): ParsedQuery["main"] {
  const text = clean(raw);
  if (!text) return null;
  if (mode === "root") return { kind: "root", text: spelledRoot(text) ?? text };
  if (mode === "name") return { kind: "name", text };
  if (mode === "meaning") return { kind: "meaning", text };
  if (!hasArabic(text)) return { kind: "latin", text };

  const starts = text.startsWith("*");
  const ends = text.endsWith("*");
  const bare = text.replace(/\*/g, "").trim();
  if (!bare) return null;
  if (/^\S*[^\s*]\*+[^\s*]\S*$/.test(text)) return { kind: "word", text, where: "pattern" };
  if (starts || ends) {
    return { kind: "word", text: bare, where: starts ? "contains" : "prefix" };
  }
  const words = phraseWords(bare);
  return { kind: words.length > 1 ? "phrase" : "word", text: words.join(" ") };
}
