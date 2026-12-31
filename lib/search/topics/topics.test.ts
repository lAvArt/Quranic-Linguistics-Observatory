import { beforeAll, describe, expect, it } from "vitest";
import { engineFromDisk } from "@/lib/search/engine/testEngine";
import type { SearchEngine } from "@/lib/search/engine/types";
import { prepareTopics } from "@/lib/search/topics/prepare";
import { stems } from "@/lib/search/topics/stem";
import type { TopicsFile } from "@/lib/search/topics/topicsFile";

/** Four verses with topics and the rest without, so the tests do not move with the real file. */
function sample(): TopicsFile {
  const file: TopicsFile = {
    version: 1,
    origin: "ai",
    topics: [["Kindness to parents", "بر الوالدين"], ["Backbiting", "الغيبة"], ["Patience in hardship", "الصبر على البلاء"], ["Parents of Moses", "والدا موسى"]],
    terms: ["gossip", "نميمة", "mother"],
    ayahTopics: Array.from({ length: 6236 }, () => []),
    ayahTerms: Array.from({ length: 6236 }, () => []),
    roots: [["صبر", "patience; to endure", "تحمل; ثبات على الشدة"], ["حمل", "to carry", "رفع; تحمل"]],
  };
  file.ayahTopics[0] = [2]; // 1:1
  file.ayahTopics[1] = [2, 0]; // 1:2
  file.ayahTopics[2] = [0]; // 1:3
  file.ayahTopics[10] = [1]; // 2:4
  file.ayahTopics[11] = [3];
  file.ayahTerms[10] = [0, 1];
  return file;
}

describe("the topics of verses", () => {
  const topics = prepareTopics(sample());
  const best = (text: string) => {
    const { score } = topics.search(text);
    return [...score].map((value, ayah) => ({ value, ayah })).filter(({ value }) => value).sort((a, b) => b.value - a.value).map(({ ayah }) => ayah);
  };

  it("puts the verse whose main topic it is first", () => {
    expect(best("kindness to parents")).toEqual([2, 1]);
    expect(best("بر الوالدين")).toEqual([2, 1]);
  });

  it("finds other words for the topic, and a word still being typed", () => {
    expect(best("gossip")).toEqual([10]);
    expect(best("نميمة")).toEqual([10]);
    expect(best("backbit")).toEqual([10]);
  });

  it("does not let a word that says little decide", () => {
    expect(topics.search("backbiting other people")).toMatchObject({ found: 1, partial: false });
    expect(topics.search("others").found).toBe(0);
  });

  it("reads forgiving others as pardoning people, before forgiveness of any other kind", () => {
    const file = sample();
    file.topics.push(["Asking forgiveness", "الاستغفار"], ["Pardoning people", "العفو عن الناس"]);
    file.ayahTopics[20] = [4];
    file.ayahTopics[21] = [5];
    const { score, partial } = prepareTopics(file).search("forgiving others");
    expect(partial).toBe(false);
    expect(score[21]).toBeGreaterThan(score[20]);
    expect(score[20]).toBeGreaterThan(0);
  });

  it("keeps verses with only part of the words when none has all, and says so", () => {
    expect(topics.search("patience")).toMatchObject({ found: 2, partial: false });
    expect(topics.search("patience submarine")).toMatchObject({ found: 2, partial: true });
    expect(topics.search("submarine").found).toBe(0);
    expect(topics.search("the").found).toBe(0);
  });

  it("knows roots by their sense in both languages", () => {
    expect(topics.rootsMeaning("enduring").map(({ root }) => root)).toEqual(["صبر"]);
    expect(topics.rootsMeaning("التحمل").map(({ root }) => root)).toEqual(["صبر", "حمل"]);
    expect(topics.rootsMeaning("to")).toEqual([]);
  });

  it.each([["forgiven", "forgive"], ["gratitude", "grateful"], ["hypocrisy", "hypocrites"], ["orphans", "orphan"]])("%s is %s", (a, b) => {
    expect(stems(a)).toEqual(stems(b));
  });
});

describe("search by topic", () => {
  let engine: SearchEngine;
  beforeAll(async () => {
    engine = (await engineFromDisk()).engine;
    engine.useTopics(sample());
  });

  it("lists whole verses, best first, with their topics", () => {
    const result = engine.search({ text: "kindness to parents", mode: "meaning" });
    expect(result).toMatchObject({ kind: "topic", ayahs: 2, total: 2, surahs: 1 });
    expect(engine.page(result, 0, 1)[0]).toMatchObject({ sura: 1, ayah: 3, topics: [{ english: "Kindness to parents", arabic: "بر الوالدين" }] });
    expect(engine.page(engine.search({ text: "kindness to parents", mode: "meaning", sort: "mushaf" }), 0, 1)[0].ayah).toBe(2);
  });

  it("shows the topics of verses asked for by number", () => {
    const [verse] = engine.page(engine.search({ text: "1:1", mode: "meaning" }), 0, 1);
    expect(verse.topics).toEqual([{ english: "Patience in hardship", arabic: "الصبر على البلاء" }]);
    expect(engine.page(engine.search({ text: "1:1" }), 0, 1)[0].topics).toBeUndefined();
  });

  it("narrows by surah and by what any word of the verse is", () => {
    const ask = (filters: object) => engine.search({ text: "patience", mode: "meaning", filters }).ayahs;
    expect(ask({ surah: [2] })).toBe(0);
    expect(ask({ tag: ["PN"] })).toBe(2);
    expect(ask({ tag: ["V"] })).toBe(0);
  });

  it("answers when the words themselves do not, and never instead of them", () => {
    expect(engine.search({ text: "backbiting" })).toMatchObject({ kind: "topic", ayahs: 1 });
    expect(engine.search({ text: "patience", mode: "meaning" }).interpretations).toContainEqual(expect.objectContaining({ label: "صبر", detailArabic: "تحمل; ثبات على الشدة" }));
    expect(engine.search({ text: "رحمة" })).toMatchObject({ kind: "word", total: 115 });
    expect(engine.search({ text: "submarine" }).total).toBe(0);
  });
});
