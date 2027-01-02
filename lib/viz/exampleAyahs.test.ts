import { describe, expect, it } from "vitest";
import type { CorpusToken } from "@/lib/schema/types";
import { ayahIndex, pickExampleAyahs } from "./exampleAyahs";

/** An ayah of `length` words whose second word has the sought root. */
function ayah(sura: number, number: number, length: number): CorpusToken[] {
  return Array.from({ length }, (_, i) => ({
    id: `${sura}:${number}:${i + 1}`,
    sura,
    ayah: number,
    position: i + 1,
    root: i === 1 ? "صبر" : "",
  })) as CorpusToken[];
}

const tokens = [...ayah(2, 1, 8), ...ayah(2, 2, 9), ...ayah(2, 3, 60), ...ayah(3, 1, 10), ...ayah(4, 1, 25)];
const matching = tokens.filter((t) => t.root === "صبر");
const refs = (own: { sura: number; ayah: number }) =>
  pickExampleAyahs(matching, ayahIndex(tokens), own).map((e) => `${e.sura}:${e.ayah}`);

describe("pickExampleAyahs", () => {
  it("shows the chosen word's ayah first, then short ones from other surahs", () => {
    expect(refs({ sura: 4, ayah: 1 })).toEqual(["4:1", "2:1", "3:1"]);
  });

  it("leaves a very long ayah out, chosen or not", () => {
    expect(refs({ sura: 2, ayah: 3 })).toEqual(["2:1", "3:1", "2:2"]);
  });

  it("marks the first sought word and keeps the words in order", () => {
    const [first] = pickExampleAyahs(matching, ayahIndex(tokens), { sura: 2, ayah: 1 });
    expect(first.tokenId).toBe("2:1:2");
    expect(first.words.map((w) => w.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});
