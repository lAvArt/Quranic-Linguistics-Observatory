/** Writes the roots to describe, commonest words and a verse for each, in four files. */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CORPUS_FILE } from "../../lib/corpus/corpusAsset";
import { decodeCorpus, type CorpusFile } from "../../lib/corpus/corpusStatic";

const OUT = ".lexicon-cache/topics/in";
const PARTS = 4;
const roots = new Map<string, { count: number; lemmas: Map<string, { count: number; at: string }> }>();
for (const { root, lemma, sura, ayah } of decodeCorpus(JSON.parse(readFileSync(`public/data/${CORPUS_FILE}`, "utf8")) as CorpusFile)) {
  if (!root) continue;
  if (!roots.has(root)) roots.set(root, { count: 0, lemmas: new Map() });
  const entry = roots.get(root)!;
  entry.count++;
  const word = entry.lemmas.get(lemma) ?? { count: 0, at: `${sura}:${ayah}` };
  word.count++;
  entry.lemmas.set(lemma, word);
}
const lines = [...roots].map(([root, { count, lemmas }]) =>
  [root, count, [...lemmas].sort((a, b) => b[1].count - a[1].count).slice(0, 6).map(([lemma, { at }]) => `${lemma} (${at})`).join("، ")].join("\t"));
mkdirSync(OUT, { recursive: true });
const size = Math.ceil(lines.length / PARTS);
for (let i = 0; i < PARTS; i++) writeFileSync(`${OUT}/r${i + 1}.tsv`, `${lines.slice(i * size, (i + 1) * size).join("\n")}\n`);
console.log(`${lines.length} roots in ${PARTS} files`);
