/**
 * How many words have a meaning to show in the details panel, and from which
 * level of the fallback (lib/corpus/meaning.ts). Counts the meanings the
 * repository holds: the English gloss Quran.com adds per word in the browser is
 * not part of them.
 *   npx tsx scripts/audit/meaning-coverage.ts
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { nameMeaning, pickMeaning, rootMeanings } from "../../lib/corpus/meaning";
import { decodeCorpus } from "../../lib/corpus/corpusStatic";
import type { NameStatsIndex } from "../../lib/corpus/nameStatsClient";

const data = path.join(process.cwd(), "public", "data");
const read = (file: string) => JSON.parse(readFileSync(path.join(data, file), "utf8"));

const corpusFile = readdirSync(data).find((f) => /^corpus\..*\.json$/.test(f));
if (!corpusFile) throw new Error("No corpus file in public/data");
const tokens = decodeCorpus(read(corpusFile));
const names = read("name-stats.json") as NameStatsIndex;
const nameCache = new Map<string, string | null>();
const nameOf = (lemma: string) => {
  if (!nameCache.has(lemma)) nameCache.set(lemma, nameMeaning(names, lemma));
  return nameCache.get(lemma)!;
};

for (const locale of ["ar", "en"]) {
  const occurrences: Record<string, number> = {};
  const distinct = { forms: new Map<string, string>(), lemmas: new Map<string, string>(), roots: new Map<string, string>() };
  for (const token of tokens) {
    const word = locale === "en" && !token.root && token.tag === "PN" ? nameOf(token.lemma) : null;
    const meaning = pickMeaning(locale, { form: token.morphology.gloss, word, ...rootMeanings(token.root) });
    const got = meaning ? `${meaning.level} (${meaning.lang})` : "none";
    occurrences[got] = (occurrences[got] ?? 0) + 1;
    distinct.forms.set(token.text, got);
    if (token.lemma) distinct.lemmas.set(token.lemma, got);
    if (token.root) distinct.roots.set(token.root, got);
  }
  console.log(`\nLocale ${locale}: ${tokens.length} word occurrences`);
  for (const [level, n] of Object.entries(occurrences).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${level.padEnd(12)} ${n} (${((100 * n) / tokens.length).toFixed(1)}%)`);
  }
  for (const [kind, map] of Object.entries(distinct)) {
    const counts: Record<string, number> = {};
    for (const got of map.values()) counts[got] = (counts[got] ?? 0) + 1;
    console.log(`  distinct ${kind} (${map.size}):`, counts);
  }
}
