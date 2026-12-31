/** How often a search by topic puts a right verse in the first ten. `npx tsx scripts/eval-topics.ts` */
import { readFileSync } from "node:fs";
import { engineFromDisk, readTopicsFile } from "../lib/search/engine/testEngine";

async function main() {
  const { engine } = await engineFromDisk();
  engine.useTopics(readTopicsFile());
  const rows = readFileSync("tools/topics/questions.tsv", "utf8").split(/\r?\n/).filter((line) => line && !line.startsWith("#"));
  const totals = { all: { hit: 0, first: 0, n: 0 }, meaning: { hit: 0, first: 0, n: 0 } };
  for (const row of rows) {
    const [english, arabic, verses] = row.split("\t");
    const right = new Set(verses.split(" "));
    for (const text of [english, arabic]) {
      for (const mode of ["meaning", "all"] as const) {
        const result = engine.search({ text, mode });
        const top = engine.page(result, 0, 10).map((ayah) => `${ayah.sura}:${ayah.ayah}`);
        const at = top.findIndex((ref) => right.has(ref));
        totals[mode].n++;
        if (at >= 0) totals[mode].hit++;
        if (at === 0) totals[mode].first++;
        if (at < 0) console.log(`${mode.padEnd(8)} missed: ${text}  (${result.kind}, ${result.ayahs} ayahs) got ${top.slice(0, 5).join(" ")}  want ${verses}`);
      }
    }
  }
  for (const [mode, { hit, first, n }] of Object.entries(totals)) console.log(`${mode}: ${hit} of ${n} in the first ten, ${first} first`);
}
void main();
