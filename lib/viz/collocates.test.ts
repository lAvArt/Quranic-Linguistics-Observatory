import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeCorpus, type CorpusFile } from "@/lib/corpus/corpusStatic";
import { calculateRootFrequencies, getCollocations, type CollocationOptions } from "@/lib/search/collocation";
import { corpusFrequencies, findCollocates } from "./collocates";

const name = readdirSync("public/data").find((file) => /^corpus\.\w+\.json$/.test(file))!;
const corpus = decodeCorpus(JSON.parse(readFileSync(`public/data/${name}`, "utf8")) as CorpusFile);

describe("corpusFrequencies", () => {
  const slow = calculateRootFrequencies(corpus);

  it("counts the whole corpus exactly as the search code does", () => {
    expect(corpusFrequencies(corpus)).toEqual(slow);
  });

  it("falls back when the words are not in reading order", () => {
    const shuffled = [...corpus.slice(500, 900), ...corpus.slice(0, 500)];
    expect(corpusFrequencies(shuffled)).toEqual(calculateRootFrequencies(shuffled));
  });

  const asked: Array<[string, CollocationOptions]> = [
    ["shared ayahs", { windowType: "ayah", minFrequency: 2 }],
    ["shared ayahs, by word", { windowType: "ayah", minFrequency: 2, groupBy: "lemma" }],
    ["shared ayahs, verbs only", { windowType: "ayah", filter: { pos: ["V"] } }],
    ["words nearby", { windowType: "distance", distance: 3, minFrequency: 2 }],
  ];
  it.each(asked)("finds the same companions, in the same order: %s", (_what, options) => {
    for (const root of ["رحم", "علم", "خوف", "هدي", "هدى", "قسور"]) {
      const term = { kind: "root", value: root } as const;
      expect(findCollocates(term, corpus, slow, options)).toEqual(getCollocations(term, corpus, slow, options));
    }
  });
});
