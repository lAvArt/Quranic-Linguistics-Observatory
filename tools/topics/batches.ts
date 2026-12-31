/** Writes the verses to read, about 120 to a file, never splitting a short surah. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CORPUS_FILE } from "../../lib/corpus/corpusAsset";
import type { CorpusFile } from "../../lib/corpus/corpusStatic";

const OUT = ".lexicon-cache/topics/in";
const SIZE = 120;
const file = JSON.parse(readFileSync(`public/data/${CORPUS_FILE}`, "utf8")) as CorpusFile;

const batches: string[][] = [[]];
let word = 0;
file.ayahWords.forEach((counts, s) => {
  const lines = counts.map((count, a) => {
    const text = file.words.slice(word, (word += count)).map((entry) => file.texts[file.entries[0][entry]]).join(" ");
    return `${s + 1}:${a + 1}\t${text}`;
  });
  // A long surah is cut into equal pieces; a short one stays whole.
  const pieces = Math.max(1, Math.round(lines.length / SIZE));
  const size = Math.ceil(lines.length / pieces);
  for (let i = 0; i < lines.length; i += size) {
    const piece = lines.slice(i, i + size);
    if (batches[batches.length - 1].length + piece.length > SIZE * 1.2) batches.push([]);
    batches[batches.length - 1].push(...piece);
  }
});
mkdirSync(OUT, { recursive: true });
batches.filter((b) => b.length).forEach((lines, i) => {
  const name = `b${String(i + 1).padStart(2, "0")}`;
  writeFileSync(`${OUT}/${name}.tsv`, lines.join("\n") + "\n");
  console.log(name, lines.length, lines[0].split("\t")[0], "-", lines[lines.length - 1].split("\t")[0]);
});
