/**
 * Letters inside words: every ق, every word that ends in ون, every shadda.
 *
 * Unlike the spelling keys this looks at the text as the mushaf writes it, so a
 * count here is a count of what is on the page.
 */

const OWN_MARKS = "\\u064B-\\u065F\\u0670\\u06D6-\\u06ED";
/** With the joining stroke, which can carry a hamza and that hamza's vowel. */
const MARKS = `${OWN_MARKS}\\u0640`;
const M = `[${MARKS}]*`;
const IS_MARK = new RegExp(`[${MARKS}]`);
const KASRA = "\\u0650";

// The Uthmani text leaves the dots off a final ي (فِى, شَىْء), so its ى is two
// letters: a ي when it carries a vowel or follows a kasra, otherwise an alif.
const DOTLESS_YA = `(?:(?<=${KASRA}${M})\\u0649(?!${M}\\u0670)|\\u0649(?=[\\u064B-\\u0652]))`;

/** What each typed letter stands for. A letter not listed stands for itself. */
const STANDS_FOR: Record<string, string> = {
  "\u0627": "[\\u0627\\u0671\\u0623\\u0625]",
  // آ is written ءَا in the mushaf.
  "\u0622": `(?:\\u0622|[\\u0621\\u0623]${M}\\u0627)`,
  // Any hamza, on a letter, on the line or over a joining stroke.
  "\u0621": "[\\u0621\\u0623\\u0625\\u0624\\u0626\\u0654]",
  "\u0648": "[\\u0648\\u0624]",
  "\u064A": `(?:[\\u064A\\u0626]|${DOTLESS_YA})`,
  "\u0649": `(?!${DOTLESS_YA})\\u0649`,
};

/** The narrower letters behind a typed one, each worth asking for by itself. */
export const LETTER_VARIANTS: Record<string, readonly string[]> = {
  "\u0627": ["\u0623", "\u0625", "\u0671", "\u0670"],
  "\u0621": ["\u0623", "\u0625", "\u0624", "\u0626"],
  "\u0648": ["\u0624", "\u06E5"],
  "\u064A": ["\u0626", "\u0649", "\u06E6"],
  "\u0647": ["\u0629"],
};

/** Letters of the board, in dictionary order, then the forms of hamza and the rest. */
export const LETTER_BOARD: readonly string[] = [..."ابتثجحخدذرزسشصضطظعغفقكلمنهوي"];
export const LETTER_BOARD_FORMS: readonly string[] = [..."ءأإؤئةىٱ"];
/** Vowels, doubling, the long marks and the small letters. */
export const LETTER_BOARD_MARKS: readonly string[] = [..."\u064E\u064F\u0650\u0652\u0651\u064B\u064C\u064D\u0670\u0653\u06E5\u06E6"];

export type LetterPlace = "start" | "end";

/** Letters and marks only, as typed: no spaces, stars, digits or Latin. */
export function lettersOf(text: string): string {
  return text.normalize("NFC").replace(new RegExp(`[^${MARKS}\\u0621-\\u063A\\u0641-\\u064A\\u0671]`, "g"), "").replace(/\u0640/g, "");
}

/** How many letters, counting a mark only when it stands alone. */
export function letterCount(text: string): number {
  const typed = [...lettersOf(text)];
  return typed.filter((char) => !IS_MARK.test(char)).length || Math.min(typed.length, 1);
}

/** Finds the typed letters one after another; vowels count only where they were typed. */
export function letterPattern(text: string, place?: LetterPlace): RegExp | null {
  const typed = [...lettersOf(text)];
  if (!typed.length) return null;
  const pieces: { letter: string; marks: string[] }[] = [];
  for (const char of typed) {
    if (IS_MARK.test(char) && pieces.length) pieces[pieces.length - 1].marks.push(char);
    else pieces.push({ letter: char, marks: [] });
  }
  const source = pieces
    .map(({ letter, marks }) => (STANDS_FOR[letter] ?? letter) + marks.map((mark) => `(?=[${OWN_MARKS}]*${mark})`).join(""))
    .join(M);
  return new RegExp(`${place === "start" ? `^${M}` : ""}${source}${place === "end" ? `${M}$` : ""}`, "g");
}

export function countIn(word: string, pattern: RegExp): number {
  return word.match(pattern)?.length ?? 0;
}

/**
 * What to highlight, as [start, end) pairs: whole letters with all their marks,
 * since a mark cut off from its letter is drawn over nothing.
 */
export function letterRanges(word: string, pattern: RegExp): [number, number][] {
  const ranges: [number, number][] = [];
  for (const match of word.matchAll(pattern)) {
    let start = match.index;
    let end = start + match[0].length;
    while (start > 0 && IS_MARK.test(word[start])) start--;
    while (end < word.length && IS_MARK.test(word[end])) end++;
    const last = ranges[ranges.length - 1];
    if (last && start < last[1]) last[1] = Math.max(last[1], end);
    else ranges.push([start, end]);
  }
  return ranges;
}
