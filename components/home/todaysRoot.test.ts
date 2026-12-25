import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import featured from "@/lib/data/homeFeatured.json";
import { rootOfTheDay, type RootStatsIndex } from "@/lib/corpus/rootStatsClient";
import { todaysRootCandidates } from "./todaysRoot";

const index = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "public/data/root-stats.json"), "utf8"),
) as RootStatsIndex;

describe("homeFeatured.json", () => {
  it("is the featured list of root-stats.json, in order and unchanged", () => {
    expect(featured).toHaveLength(48);
    expect(featured.map((f) => f.bare)).toEqual(index.featured);
    for (const { bare, root, translit, gloss, count, surahs, pos } of featured) {
      expect(index.roots[bare]).toMatchObject({ bare, root, translit, gloss, count, surahs, pos });
      expect(gloss).toBeTruthy();
    }
  });
});

describe("todaysRootCandidates", () => {
  it("covers the day before and after, with the same pick as rootOfTheDay", () => {
    const now = Date.UTC(2026, 11, 25, 23, 30);
    const days = todaysRootCandidates(now);
    const utcDay = Math.floor(now / 86_400_000);
    expect(days.map((d) => d.epochDay)).toEqual([utcDay - 1, utcDay, utcDay + 1]);
    for (const day of days) expect(day.bare).toBe(rootOfTheDay(index, day.epochDay)?.bare);
  });
});
