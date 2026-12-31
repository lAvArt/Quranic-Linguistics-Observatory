/**
 * Build lib/data/homeFeatured.json — the little the home page needs to name
 * today's root, cut from the shipped root-stats index.
 *
 * Without it the landing downloaded the whole index (1.3 MB) to print one line
 * for a visitor who may never search. The server page reads this file and
 * sends three of its 48 entries.
 *
 * Order matters: the root of the day is `featured[epochDay % length]`, and the
 * desktop root-of-the-day widget computes the same index on its own.
 *
 * Run: npm run data:home   (after npm run data:roots)
 */
import fs from "node:fs";
import path from "node:path";
import type { RootStatsIndex } from "../lib/corpus/rootStatsClient";

const SOURCE = path.join(process.cwd(), "public/data/root-stats.json");
const TARGET = path.join(process.cwd(), "lib/data/homeFeatured.json");

const index = JSON.parse(fs.readFileSync(SOURCE, "utf8")) as RootStatsIndex;

const featured = index.featured.map((bare) => {
  const stat = index.roots[bare];
  if (!stat) throw new Error(`Featured root ${bare} is missing from root-stats.json`);
  const { root, translit, gloss, count, surahs, pos } = stat;
  return { bare, root, translit, gloss, count, surahs, pos };
});

// One entry per line, so a data change reads as a list of roots in review.
fs.writeFileSync(TARGET, `[\n${featured.map((f) => `  ${JSON.stringify(f)}`).join(",\n")}\n]\n`);
console.log(`Wrote ${featured.length} featured roots to ${path.relative(process.cwd(), TARGET)}`);
