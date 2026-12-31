/**
 * Write the search index to the database: words, their parts, topics, root senses.
 *
 *   npm run db:search-index              compare only, nothing is written
 *   npm run db:search-index -- --apply   write what differs
 *   … --only=ayah_topics,root_senses     these tables, the others are left out
 *
 * Reads the files the site itself uses (public/data) and data/root-senses.tsv, so
 * the database and the page cannot disagree. Migration 009 has to be there first.
 * The database is shared with other apps: this touches only corpus_tokens,
 * corpus_parts, ayah_topics and root_senses, deletes nothing, and leaves topics
 * and senses that a person has reviewed as they are.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { CORPUS_FILE } from "../lib/corpus/corpusAsset";
import { assertCorpusFile } from "../lib/corpus/corpusStatic";
import { PARTS_FILE } from "../lib/search/parts/partsAsset";
import { assertPartsFile } from "../lib/search/parts/partsFile";
import { databaseRows, topicRows } from "../lib/search/parts/rows";
import { TOPICS_FILE } from "../lib/search/topics/topicsAsset";
import { assertTopicsFile } from "../lib/search/topics/topicsFile";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed");
const db = createClient(url, key, { auth: { persistSession: false } });
const apply = process.argv.includes("--apply");

const only = process.argv.find((arg) => arg.startsWith("--only="))?.slice("--only=".length).split(",");

const PAGE = 1000;
const WRITE = 500;
const AT_ONCE = 4;

type Row = Record<string, unknown>;
const NOT_THERE = "not there";

async function inTurns<T>(items: T[], work: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
  }));
}

async function readAll(table: string, columns: string, order: string[]): Promise<Row[] | typeof NOT_THERE> {
  // Asked of the columns, so a missing one shows here and not half way through.
  const { count, error } = await db.from(table).select(columns, { count: "exact" }).limit(1);
  if (error?.code === "42P01" || error?.code === "42703" || error?.code === "PGRST205" || error?.code === "PGRST204") return NOT_THERE;
  if (error) throw new Error(`${table}: ${error.message}`);
  const rows: Row[] = [];
  await inTurns(Array.from({ length: Math.ceil((count ?? 0) / PAGE) }, (_, i) => i), async (page) => {
    let query = db.from(table).select(columns);
    for (const column of order) query = query.order(column);
    const { data, error: failed } = await query.range(page * PAGE, (page + 1) * PAGE - 1);
    if (failed) throw new Error(`${table}: ${failed.message}`);
    rows.push(...(data as unknown as Row[]));
  });
  if (rows.length !== count) throw new Error(`${table}: read ${rows.length} rows of ${count}`);
  return rows;
}

/** The database orders the keys of an object its own way. */
const plain = (value: unknown): string => JSON.stringify(value, (_, v) =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);

interface Table {
  name: string;
  keys: string[];
  rows: object[];
  /** Before migration 009 the table is there without these. */
  added?: string[];
  reviewable?: boolean;
}

async function sync({ name, keys, rows: wantedRows, added = [], reviewable }: Table): Promise<boolean> {
  const wanted = wantedRows as Row[];
  if (!wanted.length) {
    console.log(`${name}: nothing to load yet`);
    return true;
  }
  const columns = Object.keys(wanted[0]);
  let live = await readAll(name, [...columns, ...(reviewable ? ["origin"] : [])].join(","), keys);
  let ready = true;
  if (live === NOT_THERE) {
    ready = false;
    live = added.length ? await readAll(name, columns.filter((column) => !added.includes(column)).join(","), keys) : [];
    if (live === NOT_THERE) throw new Error(`${name} is missing`);
  }
  const idOf = (row: Row) => keys.map((column) => row[column]).join("|");
  const byId = new Map(live.map((row) => [idOf(row), row]));
  const differs: Record<string, number> = {};
  let fresh = 0;
  let reviewed = 0;
  const write = wanted.filter((row) => {
    const old = byId.get(idOf(row));
    byId.delete(idOf(row));
    if (!old) return Boolean(++fresh);
    const changed = columns.filter((column) => plain(old[column] ?? null) !== plain(row[column] ?? null));
    if (changed.length && old.origin === "reviewed") {
      reviewed++;
      return false;
    }
    for (const column of changed) differs[column] = (differs[column] ?? 0) + 1;
    return changed.length > 0;
  });
  const what = Object.entries(differs).map(([column, n]) => `${column} ${n}`).join(", ");
  console.log(`${name}: ${live.length} rows there, ${fresh} new, ${write.length - fresh} to change${what ? ` (${what})` : ""}` +
    `${reviewed ? `, ${reviewed} reviewed left alone` : ""}${byId.size ? `, ${byId.size} not in the files (kept)` : ""}${ready ? "" : "; migration 009 is not applied"}`);
  if (!apply) return ready;
  if (!ready) throw new Error("Apply migration 009 first; nothing was written to this table");

  const chunks = Array.from({ length: Math.ceil(write.length / WRITE) }, (_, i) => write.slice(i * WRITE, (i + 1) * WRITE));
  let done = 0;
  await inTurns(chunks, async (chunk) => {
    const { error } = await db.from(name).upsert(chunk, { onConflict: keys.join(",") });
    if (error) throw new Error(`${name}: ${error.message}; run again to finish`);
    done += chunk.length;
  });
  console.log(`${name}: wrote ${done}`);
  return true;
}

function readSenses(): Row[] {
  const file = path.join(process.cwd(), "data", "root-senses.tsv");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((line) => {
    const [root, sense_en, sense_ar] = line.split("\t");
    if (!root || !sense_en || !sense_ar) throw new Error(`data/root-senses.tsv: ${line}`);
    return { root, sense_en, sense_ar };
  });
}

async function main() {
  const read = (name: string): unknown => JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", name), "utf8"));
  const corpus = read(CORPUS_FILE);
  const parts = read(PARTS_FILE);
  const topics = read(TOPICS_FILE);
  assertCorpusFile(corpus);
  assertPartsFile(parts);
  assertTopicsFile(topics);
  const rows = databaseRows(corpus, parts);

  console.log(apply ? `Writing to ${new URL(url!).host}` : `Comparing with ${new URL(url!).host}; nothing is written`);
  // In this order: parts belong to words that must exist.
  const tables: Table[] = [
    { name: "corpus_tokens", keys: ["id"], rows: rows.tokens, added: ["tag", "part_codes"] },
    { name: "corpus_parts", keys: ["token_id", "part"], rows: rows.parts },
    { name: "ayah_topics", keys: ["ayah_id"], rows: topicRows(topics), reviewable: true },
    { name: "root_senses", keys: ["root"], rows: readSenses(), reviewable: true },
  ];
  const unknown = only?.filter((name) => !tables.some((table) => table.name === name));
  if (unknown?.length) throw new Error(`No such table here: ${unknown.join(", ")}`);
  for (const table of tables) if (!only || only.includes(table.name)) await sync(table);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
