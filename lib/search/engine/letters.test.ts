import { beforeAll, describe, expect, it } from "vitest";
import type { CorpusFile } from "@/lib/corpus/corpusStatic";
import { countIn, LETTER_BOARD, LETTER_BOARD_FORMS, LETTER_BOARD_MARKS, letterPattern } from "@/lib/search/engine/letters";
import { engineFromDisk } from "@/lib/search/engine/testEngine";
import type { SearchEngine } from "@/lib/search/engine/types";

let engine: SearchEngine;
let corpus: CorpusFile;
/** Every written word of the mushaf, one after another. */
let mushaf: string[];

beforeAll(async () => {
  ({ engine, corpus } = await engineFromDisk());
  mushaf = corpus.words.map((entry) => corpus.texts[corpus.entries[0][entry]]);
});

const letters = (text: string, at?: "start" | "end") => engine.search({ text, mode: "letter", filters: { at } });
const count = (chars: string) => mushaf.reduce((sum, word) => sum + [...word].filter((char) => chars.includes(char)).length, 0);

describe("letters", () => {
  it("counts every written letter once and only once", () => {
    // Letters that stand only for themselves.
    for (const letter of [..."بتثجحخدذرزسشصضطظعغفقكلمنهةأإؤئٱ"]) expect(letters(letter).times, letter).toBe(count(letter));
    for (const mark of LETTER_BOARD_MARKS) expect(engine.letterCounts().get(mark)!.times, mark).toBe(count(mark));
    expect(letters("ا").times).toBe(count("اأإٱ"));
    expect(letters("و").times).toBe(count("وؤ"));
    expect(letters("ء").times).toBe(count("ءأإؤئٔ"));
    // Every ى is read one of two ways, never both and never neither.
    expect(letters("ي").times! + letters("ى").times!).toBe(count("يئى"));
  });

  it("the board covers every letter in the text", () => {
    const board = new Set([...LETTER_BOARD, ...LETTER_BOARD_FORMS]);
    const missing = new Set(mushaf.join("").replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640 ]/g, ""));
    for (const letter of board) missing.delete(letter);
    expect([...missing]).toEqual([]);
  });

  it("reads the undotted final ي by its sound", () => {
    const has = (word: string, letter: string) => countIn(word, letterPattern(letter)!);
    for (const word of ["فِى", "ٱلَّذِىٓ", "شَىْءٍ", "حَىٌّ"]) expect([has(word, "ي"), has(word, "ى")], word).toEqual([1, 0]);
    for (const word of ["عَلَىٰ", "هُدًى", "إِلَى", "مُوسَى"]) expect([has(word, "ي"), has(word, "ى")], word).toEqual([0, 1]);
  });

  it("takes typed vowels at their word", () => {
    const withKasra = letters("بِ").times!;
    expect(withKasra).toBeGreaterThan(0);
    expect(["بَ", "بُ", "بِ", "بْ"].reduce((sum, text) => sum + letters(text).times!, 0)).toBeLessThanOrEqual(letters("ب").times!);
    expect(letters("بِ").times).toBe(mushaf.join(" ").match(/ب[\u064B-\u065F\u0670\u06D6-\u06ED]*?\u0650/g)!.length);
  });

  it("looks where it is told", () => {
    const bare = mushaf.map((word) => word.replace(/[^\u0621-\u064A\u0671]/g, ""));
    expect(letters("ن", "end").total).toBe(bare.filter((word) => word.endsWith("ن")).length);
    expect(letters("ست", "start").total).toBe(bare.filter((word) => word.startsWith("ست")).length);
    expect(letters("مم").total).toBe(bare.filter((word) => word.includes("مم")).length);
  });

  it("one letter in the box is every word that has it, the surah openings first", () => {
    const result = engine.search({ text: "ق" });
    expect(result).toMatchObject({ kind: "letter", total: 7020, times: 7034 });
    expect(engine.page(result, 0, 1)[0]).toMatchObject({ sura: 50, ayah: 1 });
    expect(engine.search({ text: "ق", mode: "word" }).kind).toBe("word");
  });

  it("marks the letters inside the word", () => {
    const [ayah] = engine.page(letters("ق"), 1, 1);
    for (const { position, marks } of ayah.hits) for (const [start] of marks!) expect(ayah.words[position - 1][start]).toBe("ق");
  });

  it("says that Latin letters are not searched", () => {
    expect(letters("abc").miss).toBe("letters-in-arabic");
  });
});
