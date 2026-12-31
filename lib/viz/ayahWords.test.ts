import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeCorpus, type CorpusFile } from "@/lib/corpus/corpusStatic";
import { posTagKey } from "@/lib/corpus/posLabel";
import { glossesByPosition, positionsWithoutLemma, WORD_PX_MAX, WORD_PX_MIN, wordsOfAyah, wordSizeFor } from "./ayahWords";

const name = readdirSync("public/data").find((file) => /^corpus\.\w+\.json$/.test(file))!;
const file = JSON.parse(readFileSync(`public/data/${name}`, "utf8")) as CorpusFile;
const tokens = decodeCorpus(file);

describe("ayah words", () => {
  it("lists each word of 2:2 once, in order", () => {
    const words = wordsOfAyah(tokens, 2, 2);
    expect(words.map((word) => word.position)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("names the letters of 2:1 and the negation of 2:2 by their own tags", () => {
    expect(posTagKey(wordsOfAyah(tokens, 2, 1)[0])).toBe("PosTag.INL");
    expect(posTagKey(wordsOfAyah(tokens, 2, 2)[2])).toBe("PosTag.NEG");
  });

  it("finds the words whose lemma the source leaves empty", () => {
    expect([...positionsWithoutLemma(file, 2, 1)]).toEqual([1]);
    // Counting over the whole Quran proves the offsets stay in step.
    let missing = 0;
    file.ayahWords.forEach((ayahs, s) => ayahs.forEach((_, a) => (missing += positionsWithoutLemma(file, s + 1, a + 1).size)));
    const expected = file.words.filter((entry) => !file.lemmas[file.analyses[1][file.entries[3][entry]]]).length;
    expect(missing).toBe(expected);
  });

  it("drops every gloss when the two sources split the ayah differently", () => {
    const words = [
      { char_type_name: "word", translation: { text: "one" } },
      { char_type_name: "word", translation: { text: "two" } },
      { char_type_name: "end", translation: { text: "(1)" } },
    ];
    expect([...glossesByPosition(words, 2)]).toEqual([[1, "one"], [2, "two"]]);
    expect(glossesByPosition(words, 3).size).toBe(0);
  });
});

describe("wordSizeFor", () => {
  const text = (sura: number, ayah: number) => wordsOfAyah(tokens, sura, ayah).map((word) => word.text);

  it("sets a short ayah large and a long one as small as can be read", () => {
    const short = wordSizeFor(text(108, 1), 960, 600, 78);
    const middle = wordSizeFor(text(2, 255), 960, 600, 78);
    expect(short).toBeGreaterThan(60);
    expect(short).toBeLessThanOrEqual(WORD_PX_MAX);
    expect(middle).toBeLessThan(short);
    expect(wordSizeFor(text(2, 282), 960, 600, 78)).toBe(WORD_PX_MIN);
  });

  it("never grows as the canvas shrinks", () => {
    const sizes = [1200, 960, 700, 500].map((width) => wordSizeFor(text(18, 10), width, 600, 78));
    expect([...sizes].sort((a, b) => b - a)).toEqual(sizes);
  });
});
