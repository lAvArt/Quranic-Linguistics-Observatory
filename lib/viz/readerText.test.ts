import { beforeEach, describe, expect, it } from "vitest";
import { SURAH_NAMES } from "@/lib/data/surahData";
import type { CorpusToken } from "@/lib/schema/types";
import {
  ayahsOfSurah,
  findSurahs,
  LAST_READ_KEY,
  neighbourWord,
  openingBasmala,
  readLastRead,
  readTextSize,
  wordIndexAt,
  writeLastRead,
  writeTextSize,
} from "./readerText";

const token = (sura: number, ayah: number, position: number, text: string): CorpusToken => ({
  id: `${sura}:${ayah}:${position}`, sura, ayah, position, text, root: "", lemma: "", pos: "N",
  morphology: { features: {}, gloss: null, stem: null },
});

const tokens = [
  token(1, 1, 1, "بسم"), token(1, 1, 2, "الله"),
  token(2, 2, 2, "الكتاب"), token(2, 2, 1, "ذلك"),
  token(2, 1, 1, "الم"),
];

describe("reader text", () => {
  it("sets a surah's ayahs in order, words by position", () => {
    const ayahs = ayahsOfSurah(tokens, 2);
    expect(ayahs.map((a) => a.text)).toEqual(["الم", "ذلك الكتاب"]);
    expect(ayahs[1].starts).toEqual([0, 4]);
  });

  it("finds the word under an offset, its edges included", () => {
    const [, ayah] = ayahsOfSurah(tokens, 2);
    expect([0, 3, 4, 9, 10].map((offset) => wordIndexAt(ayah, offset))).toEqual([0, 0, 1, 1, 1]);
  });

  it("steps across ayah ends and stops at the surah's", () => {
    const ayahs = ayahsOfSurah(tokens, 2);
    expect(neighbourWord(ayahs, { ayah: 1, position: 1 }, 1)).toEqual({ ayah: 2, position: 1 });
    expect(neighbourWord(ayahs, { ayah: 2, position: 1 }, -1)).toEqual({ ayah: 1, position: 1 });
    expect(neighbourWord(ayahs, { ayah: 2, position: 2 }, 1)).toBeNull();
    expect(neighbourWord(ayahs, { ayah: 1, position: 1 }, -1)).toBeNull();
  });

  it("opens surahs with the words of 1:1, except the first and the ninth", () => {
    expect(openingBasmala(tokens, 2)).toBe("بسم الله");
    expect(openingBasmala(tokens, 1)).toBeNull();
    expect(openingBasmala(tokens, 9)).toBeNull();
    expect(openingBasmala([], 2)).toBeNull();
  });
});

describe("what the device remembers", () => {
  beforeEach(() => localStorage.clear());

  it("keeps the last place read, and ignores a damaged one", () => {
    expect(readLastRead()).toBeNull();
    writeLastRead({ surah: 18, ayah: 10 });
    expect(JSON.parse(localStorage.getItem(LAST_READ_KEY)!)).toEqual({ surah: 18, ayah: 10 });
    expect(readLastRead()).toEqual({ surah: 18, ayah: 10 });
    for (const bad of ["{", "{}", '{"surah":115,"ayah":1}', '{"surah":2,"ayah":"5"}', "[]"]) {
      localStorage.setItem(LAST_READ_KEY, bad);
      expect(readLastRead()).toBeNull();
    }
  });

  it("keeps the text size", () => {
    expect(readTextSize(2)).toBe(2);
    writeTextSize(0);
    expect(readTextSize(2)).toBe(0);
    localStorage.setItem("quran-reader-text-size", "99");
    expect(readTextSize(2)).toBe(2);
  });
});

describe("finding a surah", () => {
  const find = (query: string) => findSurahs(SURAH_NAMES, query);
  it("takes Arabic, English and numbers in either script", () => {
    expect(find("")).toHaveLength(114);
    expect(find("البقره")).toEqual([2]);
    expect(find("سورة الكهف")).toEqual([18]);
    expect(find("baqarah")).toEqual([2]);
    expect(find("al anam")).toEqual([6]);
    expect(find("the cow")).toEqual([2]);
    expect(find("114")).toEqual([114]);
    expect(find("١١٤")).toEqual([114]);
    expect(find("zzz")).toEqual([]);
  });
});
