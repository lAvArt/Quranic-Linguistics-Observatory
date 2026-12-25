import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isNameHit, rankHomeHits, type HomeIndexes } from "./rankHomeHits";

/** The shipped files, not fixtures: what a reader gets is these plus the ranking. */
const load = (name: string) =>
  JSON.parse(fs.readFileSync(path.join(process.cwd(), "public/data", `${name}.json`), "utf8"));

const shipped: HomeIndexes = {
  roots: load("root-stats"),
  names: load("name-stats"),
  forms: load("form-index"),
  drill: load("lemma-form-stats"),
};

// The lemma file is the largest and lands last, so the first answer on screen
// is always computed without it.
describe.each([
  ["all indexes", shipped],
  ["before the lemma file arrives", { ...shipped, drill: null }],
])("rankHomeHits, %s", (_label, indexes) => {
  it.each([
    ["علم", "علم", 854, false],
    ["موسى", "موسى", 136, true],
    ["mercy", "رحم", 339, false],
    ["patience", "صبر", 103, false],
    ["الجنة", "جنن", undefined, false],
    ["رحم", "رحم", 339, false],
    ["moses", "موسى", 136, true],
  ])("%s -> %s", (query, bare, count, isName) => {
    const [first] = rankHomeHits(query, indexes);
    expect(first.bare).toBe(bare);
    expect(isNameHit(first)).toBe(isName);
    if (count !== undefined) expect(first.count).toBe(count);
  });

  it("offers a choice when a prefix is shared", () => {
    const hits = rankHomeHits("رح", indexes);
    expect(hits.length).toBeGreaterThan(1);
    expect(hits[0].bare).toBe("رحم");
  });

  it.each(["زقزقزق", "2:255", "", "   "])("%j finds nothing", (query) => {
    expect(rankHomeHits(query, indexes)).toEqual([]);
  });
});

it("resolves a dictionary form the text never writes bare, once lemmas load", () => {
  expect(rankHomeHits("يصف", shipped).map((h) => h.bare)).toContain("وصف");
});
