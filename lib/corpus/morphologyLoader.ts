import { isQacTag, QAC_TAG_POS } from "@/lib/corpus/posLabel";
import type { PartOfSpeech } from "@/lib/schema/types";

export interface MorphologyEntry {
  /** The whole written word, every mark kept. */
  text: string;
  /** Where the content segment sits inside `text`: the word minus its prefixes and endings. */
  stemStart: number;
  stemLen: number;
  root: string;
  /** Dictionary form, or the content segment as written when the source names none. */
  lemma: string;
  /** False when `lemma` is only the written segment (pronoun endings, الٓمٓ). */
  hasLemma: boolean;
  /** Raw tag from the source, e.g. ACC. `pos` is the class it belongs to. */
  tag: string;
  pos: PartOfSpeech;
  features: Record<string, string>;
  stem: string | null;
}

const BUCKWALTER_TO_ARABIC: Record<string, string> = {
  "'": "ء",
  "|": "آ",
  ">": "أ",
  "<": "إ",
  "&": "ؤ",
  "}": "ئ",
  "A": "ا",
  "b": "ب",
  "p": "ة",
  "t": "ت",
  "v": "ث",
  "j": "ج",
  "H": "ح",
  "x": "خ",
  "d": "د",
  "*": "ذ",
  "r": "ر",
  "z": "ز",
  "s": "س",
  "$": "ش",
  "S": "ص",
  "D": "ض",
  "T": "ط",
  "Z": "ظ",
  "E": "ع",
  "g": "غ",
  "f": "ف",
  "q": "ق",
  "k": "ك",
  "l": "ل",
  "m": "م",
  "n": "ن",
  "h": "ه",
  "w": "و",
  "Y": "ى",
  "y": "ي",
  "F": "ً",
  "N": "ٌ",
  "K": "ٍ",
  "a": "َ",
  "u": "ُ",
  "i": "ِ",
  "~": "ّ",
  "o": "ْ",
  "`": "ٰ",
  "{": "ٱ",
};

/** The marks of the written text that the letter table above leaves out. */
const BUCKWALTER_MARKS: Record<string, string> = {
  _: "\u0640",
  "^": "\u0653",
  "#": "\u0654",
  ":": "\u06DC",
  "@": "\u06DF",
  '"': "\u06E0",
  "[": "\u06E2",
  ";": "\u06E3",
  ",": "\u06E5",
  ".": "\u06E6",
  "!": "\u06E8",
  "-": "\u06EA",
  "+": "\u06EB",
  "%": "\u06EC",
  "]": "\u06ED",
  // إِلْ يَاسِينَ (37:130:3) is one word of the source written with a space.
  " ": " ",
};

/**
 * A written form exactly as the source has it. Throws on a character it does
 * not know: this is Quran text, so a dropped mark must stop the build rather
 * than reach a reader.
 */
export function buckwalterToUthmani(form: string): string {
  let output = "";
  for (const ch of form) {
    const mapped = BUCKWALTER_TO_ARABIC[ch] ?? BUCKWALTER_MARKS[ch];
    if (mapped === undefined) throw new Error(`Unmapped character "${ch}" in "${form}"`);
    output += mapped;
  }
  return output;
}

const BUCKWALTER_STRIP = new Set(["^", "@", "_", ".", ",", "2", "[", "]"]);
const ARABIC_HAMZA_ON_YA = "ئ";
const ARABIC_HAMZA_ON_WAW = "ؤ";
const ARABIC_HAMZA_ABOVE = "أ";
const ARABIC_HAMZA = "ء";
const ARABIC_YA = "ي";
const ARABIC_ALIF_MAQSURA = "ى";
const ARABIC_WAW = "و";
const LAST_HARAKA_KASRA = "i";
const LAST_HARAKA_DAMMA = "u";

/**
 * Reading spelling for roots and lemmas: pause and spelling marks go, and a
 * floating hamza gets a seat. The precomputed indexes under public/data key on
 * these strings, so changing them means rebuilding every one. Written words go
 * through buckwalterToUthmani instead.
 */
function buckwalterToArabic(input: string): string {
  let output = "";
  let lastHaraka: string | null = null;
  let lastBaseArabic: string | null = null;

  for (let idx = 0; idx < input.length; idx++) {
    const ch = input[idx];
    if (BUCKWALTER_STRIP.has(ch)) continue;

    if (ch === "#") {
      const next = input[idx + 1] ?? "";
      let hamza = ARABIC_HAMZA;

      // Quranic corpus uses "_#" sequences where "#" is a contextual hamza placeholder.
      // Pick a readable seat based on nearby vocalization/base letters.
      if (lastHaraka === LAST_HARAKA_KASRA || lastBaseArabic === ARABIC_YA || lastBaseArabic === ARABIC_ALIF_MAQSURA) {
        hamza = ARABIC_HAMZA_ON_YA;
      } else if (lastHaraka === LAST_HARAKA_DAMMA || lastBaseArabic === ARABIC_WAW) {
        hamza = ARABIC_HAMZA_ON_WAW;
      } else if (next === "a" || next === "A") {
        hamza = ARABIC_HAMZA_ABOVE;
      }

      output += hamza;
      lastHaraka = null;
      lastBaseArabic = hamza;
      continue;
    }

    if (ch === "a" || ch === "u" || ch === "i" || ch === "o" || ch === "~" || ch === "F" || ch === "N" || ch === "K" || ch === "`") {
      lastHaraka = ch;
    } else {
      lastHaraka = null;
    }

    output += BUCKWALTER_TO_ARABIC[ch] ?? ch;
    if (ch !== "a" && ch !== "u" && ch !== "i" && ch !== "o" && ch !== "~" && ch !== "F" && ch !== "N" && ch !== "K" && ch !== "`") {
      lastBaseArabic = BUCKWALTER_TO_ARABIC[ch] ?? ch;
    }
  }
  return output;
}

function extractFeature(features: string[], key: string): string | null {
  const prefix = `${key}:`;
  const token = features.find((feature) => feature.startsWith(prefix));
  if (!token) return null;
  return token.slice(prefix.length);
}

function buildFeatureMap(features: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const token of features) {
    if (!token || token.startsWith("ROOT:") || token.startsWith("LEM:") || token.startsWith("POS:")) {
      continue;
    }
    if (token.includes(":")) {
      const [key, value] = token.split(":", 2);
      if (key && value) map[key] = value;
    } else {
      map[token] = "true";
    }
  }
  return map;
}

/** One part of a word as the source lists it, its form still in Buckwalter letters. */
export interface Segment {
  form: string;
  tag: string;
  features: string[];
}

export interface ParseOptions {
  /** Throw on a tag the tagset does not list. Without it such a word counts as a particle. */
  strict?: boolean;
}

/** Every part of every word, in file order. */
export function readSegments(text: string): Map<string, Segment[]> {
  const words = new Map<string, Segment[]>();

  for (const line of text.split(/\r?\n/)) {
    if (!line || line.startsWith("#")) continue;
    const parts = line.split("\t");
    if (parts.length < 4) continue;
    const match = parts[0].match(/\((\d+:\d+:\d+):\d+\)/);
    if (!match) continue;

    const features = parts[3].trim().split("|").filter(Boolean);
    const segment: Segment = {
      form: parts[1],
      tag: extractFeature(features, "POS") ?? parts[2].trim(),
      features,
    };
    const segments = words.get(match[1]);
    if (segments) segments.push(segment);
    else words.set(match[1], [segment]);
  }
  return words;
}

/**
 * Parse the morphology file into one entry per word, in file order.
 *
 * A word is several segments: وَلَهُمْ is وَ + لَ + هُمْ. Its root, lemma, tag and
 * features all come from ONE of them, the content segment, so they can never
 * describe different parts of the word.
 */
export function parseMorphologyText(
  text: string,
  { strict = false }: ParseOptions = {},
): Map<string, MorphologyEntry> {
  const entries = new Map<string, MorphologyEntry>();
  for (const [id, segments] of readSegments(text)) entries.set(id, readWord(id, segments, strict));
  return entries;
}

/**
 * The segment that carries the word's meaning. The first ROOT wins: only
 * 20:94:2 يَبْنَؤُمَّ has two (بني then امم), and scripts/build-root-stats.ts counts
 * it under بني. A rootless word is described by its stem, never by a prefix, or
 * وَمُوسَىٰ would be filed under وَ.
 */
function contentIndex(segments: Segment[]): number {
  const rooted = segments.findIndex((s) => extractFeature(s.features, "ROOT"));
  if (rooted >= 0) return rooted;
  return Math.max(0, segments.findIndex((s) => s.features.includes("STEM")));
}

function readWord(id: string, segments: Segment[], strict: boolean): MorphologyEntry {
  const content = contentIndex(segments);
  const forms = segments.map((s) => buckwalterToUthmani(s.form));
  const stemStart = forms.slice(0, content).join("").length;
  const surface = forms[content];

  const { tag, features } = segments[content];
  if (strict) {
    const unknown = segments.find((s) => !isQacTag(s.tag));
    if (unknown) throw new Error(`Unknown part-of-speech tag "${unknown.tag}" at ${id}`);
  }

  const root = extractFeature(features, "ROOT");
  const lem = extractFeature(features, "LEM");
  const lemma = lem ? buckwalterToArabic(lem) : surface;

  return {
    text: forms.join(""),
    stemStart,
    stemLen: surface.length,
    root: root ? buckwalterToArabic(root) : "",
    lemma,
    hasLemma: Boolean(lem),
    tag,
    pos: isQacTag(tag) ? QAC_TAG_POS[tag] : "P",
    features: buildFeatureMap(features),
    stem: lemma || null,
  };
}
