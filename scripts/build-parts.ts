/**
 * Build the index of word parts (prefixes, pronouns, endings, verb forms and
 * the rest) from the bundled Quranic Arabic Corpus morphology file.
 *
 *   npm run data:parts        (after npm run data:corpus)
 *
 * Writes public/data/parts.<hash>.json, lib/search/parts/partsAsset.ts, which
 * names it, and lib/search/parts/partCounts.ts, how many words have each code.
 * Nothing is written unless every check below passes.
 */
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { CORPUS_FILE } from "../lib/corpus/corpusAsset";
import type { CorpusFile } from "../lib/corpus/corpusStatic";
import { buckwalterToUthmani, readSegments } from "../lib/corpus/morphologyLoader";
import { groupOf, PART_GROUPS } from "../lib/search/parts/codes";
import { partCodes } from "../lib/search/parts/extract";
import { assertPartsFile, type PartsFile } from "../lib/search/parts/partsFile";

const DATA_DIR = path.join(process.cwd(), "public", "data");
const LIB_DIR = path.join(process.cwd(), "lib", "search", "parts");
const SRC = path.join(DATA_DIR, "quranic-corpus-morphology-0.4.txt");
const OLD_FILE = /^parts\.[0-9a-f]+\.json$/;

function check(ok: boolean, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

class Table<T> {
  readonly values: T[] = [];
  private readonly ids = new Map<string, number>();
  add(value: T): number {
    const key = JSON.stringify(value);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.values.push(value) - 1));
    return id;
  }
}

/** How many lines of the source hold this, counted without any of the code above. */
const lines = (source: string, pattern: RegExp) => source.match(new RegExp(pattern, "gm"))?.length ?? 0;

async function main() {
  const source = await fs.readFile(SRC, "utf8");
  const corpus = JSON.parse(await fs.readFile(path.join(DATA_DIR, CORPUS_FILE), "utf8")) as CorpusFile;

  const codes = new Table<string>();
  const sets = new Table<number[]>();
  const patterns = new Table<number[]>();
  const words: number[] = [];
  /** Words with the code, and parts with it: لَهُمْ مِنْهُمْ is two of each. */
  const wordCount = new Map<string, number>();
  const partCount = new Map<string, number>();

  for (const [id, segments] of readSegments(source)) {
    const forms = segments.map((s) => buckwalterToUthmani(s.form));
    const entry = corpus.words[words.length];
    check(forms.join("") === corpus.texts[corpus.entries[0][entry]], `Parts of ${id} do not add up to the word`);
    const found = partCodes(segments, id);
    for (const part of found) for (const code of part) partCount.set(code, (partCount.get(code) ?? 0) + 1);
    for (const code of new Set(found.flat())) wordCount.set(code, (wordCount.get(code) ?? 0) + 1);
    words.push(patterns.add(found.flatMap((part, i) => [forms[i].length, sets.add(part.map((code) => codes.add(code)))])));
  }

  const n = (code: string) => partCount.get(code) ?? 0;
  const inGroup = (group: string) => [...partCount].reduce((sum, [code, count]) => sum + (groupOf(code) === group ? count : 0), 0);
  // The same numbers, read straight off the lines of the source.
  const expected: [string, number, number][] = [
    ["prefixes", ["w", "f", "b", "l", "k", "s", "al", "a", "t", "ya", "ha"].reduce((sum, p) => sum + n(`pre.${p}`), 0), lines(source, /\tPREFIX\|/)],
    ["prefix و", n("pre.w"), lines(source, /\tPREFIX\|w:/)],
    ["the article", n("pre.al"), lines(source, /\tPREFIX\|Al\+/)],
    ["pronouns", inGroup("att") + inGroup("sep") + inGroup("subj"), lines(source, /\|PRON:/) + lines(source, /\|POS:PRON\|/)],
    ["verbs", inGroup("aspect"), lines(source, /\|POS:V\|/)],
    ["verb forms", n("form.I") + ["II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"].reduce((sum, f) => sum + n(`form.${f}`), 0), lines(source, /\|POS:V\|/) + lines(source, /\|POS:(?!V\|).*\([IVX]+\)/)],
    ["passive verbs", n("voice.PASS"), lines(source, /\|POS:V\|.*\|PASS(\||\s*$)/)],
    ["active participles", n("derived.act"), lines(source, /\|ACT\|PCPL(\||\s*$)/)],
    ["passive participles", n("derived.pass"), lines(source, /\|PASS\|PCPL(\||\s*$)/)],
    ["verbal nouns", n("derived.vn"), lines(source, /\|VN(\||\s*$)/)],
    ["genitives", n("case.GEN"), lines(source, /\|GEN(\||\s*$)/)],
    ["moods", inGroup("mood"), lines(source, /\|IMPF\|/)],
    ["emphatic ن", n("suf.n"), lines(source, /\+n:EMPH/)],
    ["كان and its sisters", n("fam.kana"), lines(source, /\|SP:kaAn(\||\s*$)/)],
  ];
  for (const [what, got, want] of expected) check(got === want && got > 0, `${what}: ${got} in the index, ${want} in the source`);
  check(inGroup("on") === inGroup("att"), "An attached pronoun without the word it is joined to");
  for (const code of codes.values) check((PART_GROUPS as readonly string[]).includes(groupOf(code)), `Unknown group in ${code}`);

  const file: PartsFile = {
    version: 1,
    source: {
      morphology: corpus.source.morphology,
      morphologyUrl: corpus.source.morphologyUrl,
      notice: corpus.source.notice,
    },
    codes: codes.values,
    sets: sets.values,
    patterns: patterns.values,
    words,
  };
  assertPartsFile(file);

  const json = JSON.stringify(file);
  const name = `parts.${createHash("sha256").update(json).digest("hex").slice(0, 10)}.json`;
  for (const old of await fs.readdir(DATA_DIR)) {
    if (OLD_FILE.test(old) && old !== name) await fs.unlink(path.join(DATA_DIR, old));
  }
  await fs.writeFile(path.join(DATA_DIR, name), json);
  const header = "// Generated by scripts/build-parts.ts (npm run data:parts). Do not edit.\n";
  await fs.writeFile(
    path.join(LIB_DIR, "partsAsset.ts"),
    `${header}export const PARTS_FILE = "${name}";\nexport const PARTS_URL = "/data/${name}";\n`,
  );
  const ordered = [...wordCount].sort((a, b) =>
    PART_GROUPS.indexOf(groupOf(a[0])) - PART_GROUPS.indexOf(groupOf(b[0])) || b[1] - a[1]);
  await fs.writeFile(
    path.join(LIB_DIR, "partCounts.ts"),
    `${header}/** Words that have each code, commonest first within its group. */\n` +
      `export const PART_COUNTS: Readonly<Record<string, number>> = {\n${ordered.map(([code, count]) => `  "${code}": ${count},\n`).join("")}};\n`,
  );

  const kb = (bytes: number) => `${(bytes / 1024).toFixed(0)} KB`;
  console.log(`${name}: ${words.length} words, ${patterns.values.length} patterns, ${sets.values.length} kinds of part, ${codes.values.length} codes`);
  console.log(`${kb(Buffer.byteLength(json))} raw, ${kb(gzipSync(json, { level: 9 }).length)} gzip`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
