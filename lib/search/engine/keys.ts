import { normalizeArabicForSearch } from "@/lib/search/arabicNormalize";

/**
 * Spelling keys: what two strings must share to count as the same word.
 *
 * The corpus is in Uthmani spelling and people type modern spelling. The
 * Uthmani text marks the letters it leaves out (a dagger alif over the و of
 * صَلَوٰة), so modern spelling can be derived from it without a second text.
 * Every key therefore wants VOCALISED corpus text; stripping marks first loses
 * exactly the information it needs.
 *
 * All patterns are compiled once here. Building them per call was most of the
 * cost of the first prototype.
 */

/** Everything that sits on a letter rather than being one, dagger alif included. */
const MARK = "[\\u064B-\\u065F\\u0670\\u06D6-\\u06ED]";
/** The same without the dagger alif, for rules that must see it. */
const PLAIN_MARK = "[\\u064B-\\u065F\\u06D6-\\u06ED]";

const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

// The article's lam written once with a shadda where modern spelling has two:
// اليل for الليل, التي for اللاتي (but not الذي and التي, which keep one).
const ASSIMILATED_ARTICLE = new RegExp(`\u0671\u0644(?=${PLAIN_MARK}*(?:\u064A|\u0670))`, "g");
const DAGGER_WAW = /\u0648\u0670/g;
const DAGGER_ALIF_MAQSURA_MEDIAL = new RegExp(`\u0649${PLAIN_MARK}*\u0670(?=${MARK}*[\u0621-\u064A])`, "g");
const DAGGER_ALIF_MAQSURA_FINAL = /\u0649\u0670/g;
const DAGGER = /\u0670/g;
const HAMZA_BEFORE_ALIF = new RegExp(`\u0621(${PLAIN_MARK}*)\u0627`, "g");
const DOUBLE_ALIF = new RegExp(`[\u0627\u0623]${PLAIN_MARK}*(?=[\u0627\u0622\u0623\u0625\u0671])`, "g");

// A hamza without a seat. Uthmani spelling hangs it on a tatweel (شَيْـًٔا,
// يَسْـَٔلُ) or writes it on the line (مُسْتَهْزِءُون); modern spelling gives it
// a letter to sit on, chosen by its vowel.
const TATWEEL_HAMZA = new RegExp(`\u0640(${MARK}*\u0654${MARK}*)`, "g");
const LINE_HAMZA = new RegExp(`\u0621(${MARK}+)(?=[\u0628-\u064A])`, "g");

const ANY_MARK_OR_TATWEEL = /\u0640|[\u064B-\u065F\u0670\u06D6-\u06ED]/g;

const HAS_ARABIC = /[\u0621-\u064A\u0671-\u06D3\uFB50-\uFDFF\uFE70-\uFEFC]/;
const HAS_VOWEL = /[\u064B-\u0651\u0670]/;

// Persian and Urdu keyboards send their own code for letters that look the same.
const KEYBOARD_LETTERS: Record<string, string> = {
  "\u06A9": "\u0643", "\u06CC": "\u064A", "\u06C1": "\u0647", "\u06BE": "\u0647", "\u06C3": "\u0629", "\u06D2": "\u064A",
};

/** Typed Arabic as Arabic keyboards write it: no ligatures, no look-alike letters. */
export function plainLetters(value: string): string {
  return value
    .replace(/[\uFB50-\uFDFF\uFE70-\uFEFC]+/g, (ligature) => ligature.normalize("NFKC"))
    .replace(/[\u06A9\u06CC\u06C1\u06BE\u06C3\u06D2]/g, (letter) => KEYBOARD_LETTERS[letter]);
}

export function hasArabic(value: string): boolean {
  return HAS_ARABIC.test(value);
}

/** The spelling as written, marks and letter variants folded. */
export function baseKey(value: string): string {
  return normalizeArabicForSearch(value.replace(INVISIBLE, ""));
}

/** The seat modern spelling gives a hamza, for the marks it carries. */
function seatFor(marks: string, before: string, offset: number, whole: string): string {
  if (marks.includes("\u064F") || marks.includes("\u064C")) return "\u0624";
  if (marks.includes("\u0650") || marks.includes("\u064D")) return "\u0626";
  // After a ي the hamza rides a ئ (شيئا، سيئات), unless that ي carries a dagger
  // alif and so really ends in one (يَٰٓـَٔادَم).
  const previous = precedingLetter(whole, offset);
  if (previous === "\u064A") return "\u0626";
  return before;
}

function precedingLetter(value: string, offset: number): string {
  for (let i = offset - 1; i >= 0; i--) {
    const char = value[i];
    if (char === "\u0670") return "\u0627";
    if (char.search(ANY_MARK_OR_TATWEEL) === 0) continue;
    return char;
  }
  return "";
}

function modernise(value: string): string {
  return value
    .replace(ASSIMILATED_ARTICLE, "\u0671\u0644\u0644")
    .replace(DAGGER_WAW, "\u0627")
    .replace(DAGGER_ALIF_MAQSURA_MEDIAL, "\u0627")
    .replace(DAGGER_ALIF_MAQSURA_FINAL, "\u0649")
    .replace(DAGGER, "\u0627")
    .replace(HAMZA_BEFORE_ALIF, "$1\u0627")
    .replace(DOUBLE_ALIF, "");
}

/** The spelling a modern reader would type for vocalised Uthmani text. */
export function imlaKey(value: string): string {
  return baseKey(modernise(value.replace(INVISIBLE, "")));
}

/** As imlaKey, with every seatless hamza given the letter modern spelling uses. */
export function seatedKey(value: string): string {
  const seated = value
    .replace(INVISIBLE, "")
    .replace(TATWEEL_HAMZA, (_, marks: string, offset: number, whole: string) => {
      const seat = seatFor(marks, "\u0623", offset, whole);
      // The dagger alif is a letter of its own (خَطِيٓـَٰٔت is خطيئات).
      return marks.includes("\u0670") ? `${seat}\u0627` : seat;
    })
    .replace(LINE_HAMZA, (_, marks: string, offset: number, whole: string) =>
      seatFor(marks, "\u0621", offset, whole) + marks,
    );
  return baseKey(modernise(seated));
}

// Many still write السموات, which keeps the last long a and leaves out the first.
const EARLIER_DAGGERS = /\u0670(?=.*\u0670)/g;

const MEMO_LIMIT = 60_000;
const keysMemo = new Map<string, readonly string[]>();

/** Every spelling key of a string, without repeats. */
export function spellingKeys(value: string): readonly string[] {
  const hit = keysMemo.get(value);
  if (hit) return hit;
  const keys = [...new Set([
    baseKey(value), imlaKey(value), seatedKey(value), imlaKey(value.replace(EARLIER_DAGGERS, "")),
  ])].filter(Boolean);
  if (keysMemo.size >= MEMO_LIMIT) keysMemo.clear();
  keysMemo.set(value, keys);
  return keys;
}

/**
 * A key that forgives the letters people most often leave out or add. It runs
 * together words that have nothing to do with each other, so use it only when
 * nothing else matched, and say so.
 */
export function looseKey(key: string): string {
  return (key[0] ?? "") + key.slice(1).replace(/\u0627/g, "")
    .replace(/\u0621/g, "")
    .replace(/\u064A{2,}/g, "\u064A")
    .replace(/\u0648{2,}/g, "\u0648");
}

/** Whether the typed letters say more than the key keeps: a ة, أ or إ, or any vowel. */
export function isSpecific(query: string): boolean {
  return /[\u0623\u0625\u0629]/.test(query) || HAS_VOWEL.test(query);
}

/** Where a first alif carries its hamza, which is all that tells أن from إن. */
const firstHamza = (value: string) => /[\u0623\u0625]/.exec(value)?.[0];

const TRAILING_VOWELS = /[\u064B-\u0650\u0652]+$/;
const NOT_A_VOWEL_MARK = /\u0640|[\u0652\u0653\u06D6-\u06ED]/g;
const ORDERED_MARKS = /[\u064B-\u0651\u0670]{2,}/g;

/**
 * The string with its vowels, minus what varies without changing the word: the
 * case ending, sukun, pause signs and the order marks were typed in.
 */
function vowelledKey(value: string): string {
  return value
    .replace(INVISIBLE, "")
    .replace(NOT_A_VOWEL_MARK, "")
    .replace(/[\u0623\u0625\u0671]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(ORDERED_MARKS, (marks) => [...marks].sort().join(""))
    .replace(TRAILING_VOWELS, "");
}

const letterKey = (value: string) =>
  baseKey(modernise(value).replace(/\u0629/g, "@")).replace(/@/g, "\u0629");

/** Whether a corpus string also agrees with the query's ة and vowels. */
export function agreesInDetail(query: string, target: string): boolean {
  if (query.includes("\u0629") && letterKey(query) !== letterKey(target)) return false;
  const [typed, written] = [firstHamza(query), firstHamza(target)];
  if (typed && written && typed !== written) return false;
  return !HAS_VOWEL.test(query) || vowelledKey(query) === vowelledKey(target);
}

// ---------------------------------------------------------------------------
// Latin letters
// ---------------------------------------------------------------------------

const LATIN: Record<string, string> = {
  "\u0628": "b", "\u062A": "t", "\u062B": "th", "\u062C": "j", "\u062D": "h", "\u062E": "kh",
  "\u062F": "d", "\u0630": "dh", "\u0631": "r", "\u0632": "z", "\u0633": "s", "\u0634": "sh",
  "\u0635": "s", "\u0636": "d", "\u0637": "t", "\u0638": "z", "\u063A": "gh", "\u0641": "f",
  "\u0642": "q", "\u0643": "k", "\u0644": "l", "\u0645": "m", "\u0646": "n", "\u0647": "h",
};
/** Hamza and ʿayn, which most people write as an apostrophe or not at all. */
const GLOTTAL = new Set(["\u0621", "\u0623", "\u0625", "\u0624", "\u0626", "\u0654", "\u0639"]);
const FATHA = "\u064E";
const DAMMA = "\u064F";
const KASRA = "\u0650";

/** A vocalised lemma in Latin letters, with ' for hamza and ʿayn, long vowels short. */
export function romanise(lemma: string): string {
  const chars = [...lemma].filter((c) => c !== "\u0640" && c !== "\u0652" && c !== "\u0653");
  let out = "";
  let vowel = "";
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    const next = chars[i + 1];
    if (char === FATHA || char === DAMMA || char === KASRA) {
      vowel = char;
      out += char === FATHA ? "a" : char === DAMMA ? "u" : "i";
      continue;
    }
    if (char === "\u0651") continue; // doubled letters are folded anyway
    if (char === "\u0670") {
      if (!out.endsWith("a")) out += "a";
      vowel = "";
      continue;
    }
    if (char === "\u0671") {
      out += "a";
      continue;
    }
    if (char === "\u0627" || char === "\u0622") {
      if (!out.endsWith("a")) out += "a";
      vowel = "";
      continue;
    }
    if (char === "\u0648" || char === "\u064A" || char === "\u0649") {
      const lengthens = char === "\u0648" ? vowel === DAMMA : vowel === KASRA;
      const followedByVowel = next === FATHA || next === DAMMA || next === KASRA || next === "\u0651";
      const silent = next === "\u0670" || (char === "\u0649" && vowel === FATHA);
      vowel = "";
      if (silent || (lengthens && !followedByVowel)) continue;
      out += char === "\u0648" ? "w" : "y";
      continue;
    }
    vowel = "";
    if (GLOTTAL.has(char)) {
      if (out) out += "'";
      continue;
    }
    if (char === "\u0629") continue; // the vowel before it already says -a
    out += LATIN[char] ?? "";
  }
  return out;
}

/** Fold spelling habits both sides may have: accents, long vowels, doubled letters. */
function foldLatin(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u02BF\u02BE\u2018\u2019\u02BC`]/g, "'")
    .replace(/[\u0300-\u036F]/g, "")
    .toLowerCase()
    .replace(/[^a-z']/g, "")
    .replace(/ee|ii/g, "i")
    .replace(/oo|uu|ou/g, "u")
    .replace(/aa/g, "a")
    .replace(/au/g, "aw")
    .replace(/ai/g, "ay")
    .replace(/e/g, "i")
    .replace(/o/g, "u")
    .replace(/(.)\1+/g, "$1")
    .replace(/^'|'$/g, "");
}

// Vowels a dropped hamza brings together read as one sound: isra'il, israil.
const withoutGlottals = (key: string) =>
  key.replace(/'/g, "").replace(/ai/g, "ay").replace(/au/g, "aw").replace(/(.)\1+/g, "$1");

export interface LatinKeys {
  /** Agree on where a hamza or ʿayn falls and how the word ends. */
  close: readonly string[];
  /** Agree only on the consonants and vowels that everyone writes. */
  wide: string;
}

/** Keys of a corpus lemma. */
export function latinKeysOfLemma(lemma: string): LatinKeys {
  const key = foldLatin(romanise(lemma));
  // ة is heard as -a, -ah or -at depending on what follows, and typed as all three.
  const close = lemma.includes("\u0629") ? [key, `${key}h`, `${key}t`] : [key];
  return { close, wide: withoutGlottals(key) };
}

export interface LatinQueryKeys {
  /** As typed, with and without a leading al-. */
  close: readonly string[];
  /** The same without hamza and ʿayn marks. */
  wide: readonly string[];
  /** `wide` without a final h or t, which may only be how ة was written down. */
  clipped: readonly string[];
}

/** Keys of something typed in Latin letters. */
export function latinKeysOfQuery(query: string): LatinQueryKeys {
  const whole = foldLatin(query);
  const close = [whole];
  const article = /^\s*(?:a[ldnrstz]|ash|adh|ath)[-\s]+(.+)$/i.exec(query);
  if (article) close.push(foldLatin(article[1]));
  else if (/^al[^aeiou'l]/.test(whole) && whole.length > 4) close.push(whole.slice(2));
  const wide = close.map(withoutGlottals);
  const longEnough = (keys: string[]) => [...new Set(keys)].filter((key) => key.length >= 3);
  return {
    close: longEnough(close),
    wide: longEnough(wide),
    clipped: longEnough(wide.filter((key) => /a[ht]$/.test(key)).map((key) => key.slice(0, -1))),
  };
}

/** Keys a name written in Latin letters answers to: Makkah and Makka alike. */
export function latinKeysOfName(name: string): readonly string[] {
  const { wide } = latinKeysOfQuery(name);
  return [...new Set([...wide, ...wide.filter((key) => key.endsWith("ah")).map((key) => key.slice(0, -1))])];
}

/** The consonants of a root in Latin letters, for people who type r-h-m. */
export function rootSkeleton(root: string): string {
  return [...root].map((c) => LATIN[c] ?? (c === "\u0648" ? "w" : c === "\u064A" ? "y" : c === "\u0639" ? "'" : "a")).join("");
}
