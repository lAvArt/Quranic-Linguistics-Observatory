/**
 * Build the one corpus file the app reads (search, charts and the two corpus
 * API routes), from the bundled Quranic Arabic Corpus morphology file.
 *
 *   npm run data:corpus
 *
 * Writes public/data/corpus.<hash>.json and lib/corpus/corpusAsset.ts, which
 * names it. The hash is of the content, so browsers may keep the file forever.
 * Nothing is written unless every check below passes.
 */
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { EXPECTED_FULL_CORPUS_TOKEN_COUNT } from "../lib/corpus/corpusExpectations";
import { decodeCorpus, type CorpusFile } from "../lib/corpus/corpusStatic";
import { parseMorphologyText } from "../lib/corpus/morphologyLoader";
import { SURAH_NAMES } from "../lib/data/surahData";

const ROOT_DIR = process.cwd();
const DATA_DIR = path.join(ROOT_DIR, "public", "data");
const SRC = path.join(DATA_DIR, "quranic-corpus-morphology-0.4.txt");
const ROOT_STATS = path.join(DATA_DIR, "root-stats.json");
const ASSET = path.join(ROOT_DIR, "lib", "corpus", "corpusAsset.ts");
const OLD_FILE = /^corpus\.[0-9a-f]+\.json$/;

function check(ok: boolean, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

/** Gives each distinct value a number, in order of first appearance. */
class Table<T> {
  readonly values: T[] = [];
  private readonly ids = new Map<string, number>();

  add(value: T): number {
    const key = JSON.stringify(value);
    let id = this.ids.get(key);
    if (id === undefined) {
      id = this.values.push(value) - 1;
      this.ids.set(key, id);
    }
    return id;
  }
}

type Row = [number, number, number, number];
const columns = (rows: Row[]) =>
  [0, 1, 2, 3].map((c) => rows.map((row) => row[c])) as [number[], number[], number[], number[]];

/** Both copyright blocks at the top of the source, word for word. */
function readNotice(source: string): string {
  const notice = source.slice(0, source.indexOf("LOCATION\t")).trim();
  check(notice.includes("Kais Dukes") && notice.includes("Tanzil.info"), "Copyright notice not found in the source file");
  return notice;
}

async function main() {
  const source = await fs.readFile(SRC, "utf8");
  const parsed = parseMorphologyText(source, { strict: true });

  const texts = new Table<string>();
  const roots = new Table<string>();
  const lemmas = new Table<string>();
  const tags = new Table<string>();
  const features = new Table<Record<string, string>>();
  const analyses = new Table<Row>();
  const entries = new Table<Row>();
  const words: number[] = [];
  const ayahWords: number[][] = [];

  for (const [id, word] of parsed) {
    const [sura, ayah, position] = id.split(":").map(Number);
    if (ayah === 1 && position === 1) ayahWords.push([]);
    if (position === 1) ayahWords[ayahWords.length - 1].push(0);
    const surah = ayahWords[ayahWords.length - 1];
    surah[surah.length - 1]++;
    // Ids are not stored: they are rebuilt by counting, so any gap would
    // silently shift every later word.
    check(
      sura === ayahWords.length && ayah === surah.length && position === surah[surah.length - 1],
      `Word ${id} is out of order`,
    );

    const analysis = analyses.add([
      roots.add(word.root),
      lemmas.add(word.hasLemma ? word.lemma : ""),
      tags.add(word.tag),
      features.add(word.features),
    ]);
    words.push(entries.add([texts.add(word.text), word.stemStart, word.stemLen, analysis]));
  }

  const file: CorpusFile = {
    version: 1,
    source: {
      morphology: "Quranic Arabic Corpus, morphology 0.4",
      morphologyUrl: "http://corpus.quran.com",
      text: "Tanzil Uthmani 1.0.2",
      textUrl: "http://tanzil.info",
      notice: readNotice(source),
    },
    ayahWords,
    texts: texts.values,
    roots: roots.values,
    lemmas: lemmas.values,
    tags: tags.values,
    features: features.values,
    analyses: columns(analyses.values),
    entries: columns(entries.values),
    words,
  };

  check(words.length === EXPECTED_FULL_CORPUS_TOKEN_COUNT, `${words.length} words`);
  ayahWords.forEach((ayahs, i) => {
    check(ayahs.length === SURAH_NAMES[i + 1]?.verses, `Surah ${i + 1} has ${ayahs.length} ayahs`);
  });
  check(ayahWords.length === 114, `${ayahWords.length} surahs`);
  check(!texts.values.some((t) => /[\uFB50-\uFDFF\uFE70-\uFEFF]/.test(t)), "Presentation-form letters in the text");

  // What the app will decode must be what the parser read.
  const json = JSON.stringify(file);
  const tokens = decodeCorpus(JSON.parse(json) as CorpusFile);
  const rootCounts = new Map<string, number>();
  for (const token of tokens) {
    const word = parsed.get(token.id);
    check(
      word !== undefined &&
        token.text === word.text &&
        token.root === word.root &&
        token.lemma === word.lemma &&
        token.pos === word.pos &&
        token.tag === word.tag &&
        token.morphology.stem === word.stem &&
        JSON.stringify(token.morphology.features) === JSON.stringify(word.features),
      `Decoded word ${token.id} differs from the source`,
    );
    if (token.root) rootCounts.set(token.root, (rootCounts.get(token.root) ?? 0) + 1);
  }

  // The home page and the root list quote root-stats.json, so both must agree.
  const stats = JSON.parse(await fs.readFile(ROOT_STATS, "utf8")) as { roots: Record<string, { count: number }> };
  check(Object.keys(stats.roots).length === rootCounts.size, "Number of roots differs from root-stats.json");
  for (const [root, count] of rootCounts) {
    check(stats.roots[root]?.count === count, `Count of ${root} differs from root-stats.json`);
  }

  const name = `corpus.${createHash("sha256").update(json).digest("hex").slice(0, 10)}.json`;
  for (const old of await fs.readdir(DATA_DIR)) {
    if (OLD_FILE.test(old) && old !== name) await fs.unlink(path.join(DATA_DIR, old));
  }
  await fs.writeFile(path.join(DATA_DIR, name), json);
  await fs.writeFile(
    ASSET,
    `// Generated by scripts/build-corpus.ts (npm run data:corpus). Do not edit.\n` +
      `export const CORPUS_FILE = "${name}";\n` +
      `export const CORPUS_URL = "/data/${name}";\n`,
  );

  const kb = (bytes: number) => `${(bytes / 1024).toFixed(0)} KB`;
  console.log(`${name}: ${words.length} words, ${texts.values.length} texts, ${entries.values.length} entries, ${analyses.values.length} analyses, ${rootCounts.size} roots`);
  console.log(`${kb(Buffer.byteLength(json))} raw, ${kb(gzipSync(json, { level: 9 }).length)} gzip`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
