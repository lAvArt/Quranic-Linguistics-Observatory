import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CORPUS_FILE } from "@/lib/corpus/corpusAsset";
import type { CorpusFile } from "@/lib/corpus/corpusStatic";
import { SUPABASE } from "@/lib/corrections/testDb";
import { readPartsFile, readTopicsFile } from "@/lib/search/engine/testEngine";
import { databaseRows, topicRows } from "@/lib/search/parts/rows";
import { stems } from "@/lib/search/topics/stem";

const read = (...at: string[]) => readFileSync(path.join(process.cwd(), ...at), "utf8");

describe("migration 009, on a Postgres in memory", () => {
  let pg: PGlite;
  const all = async <T>(sql: string, args: unknown[] = []) => (await pg.query<T>(sql, args)).rows;
  /** As the site's API asks: with the public role. */
  const anon = async <T>(sql: string, args: unknown[] = []) =>
    pg.transaction(async (tx) => {
      await tx.exec("SET LOCAL ROLE anon");
      return (await tx.query<T>(sql, args)).rows;
    });
  const insert = async (table: string, rows: object[]) => {
    for (let i = 0; i < rows.length; i += 2000) {
      await pg.query(`INSERT INTO ${table} (${Object.keys(rows[0]).join(", ")}) SELECT ${Object.keys(rows[0]).join(", ")} FROM jsonb_populate_recordset(NULL::${table}, $1)`, [JSON.stringify(rows.slice(i, i + 2000))]);
    }
  };

  beforeAll(async () => {
    pg = await PGlite.create({ extensions: { pg_trgm } });
    await pg.exec(`${SUPABASE} CREATE EXTENSION pg_trgm;`);
    await pg.exec(read("supabase", "migrations", "002_corpus.sql").split("-- 3. root_embeddings")[0]);
    const migration = read("supabase", "migrations", "009_search_index.sql");
    await pg.exec(migration);
    await pg.exec(migration); // running it twice changes nothing
    const { tokens, parts } = databaseRows(JSON.parse(read("public", "data", CORPUS_FILE)) as CorpusFile, readPartsFile());
    const early = tokens.filter((token) => token.sura <= 2);
    const ids = new Set(early.map((token) => token.id));
    const ayahs = [...new Set(early.map((token) => `${token.sura}:${token.ayah}`))];
    await insert("ayahs", ayahs.map((id) => ({ id, sura_id: Number(id.split(":")[0]), ayah_number: Number(id.split(":")[1]), text_uthmani: "" })));
    // A generated column has to be left to the table.
    await insert("corpus_tokens", early);
    await insert("corpus_parts", parts.filter((part) => ids.has(part.token_id)));
    await insert("ayah_topics", topicRows(readTopicsFile()).filter((row) => Number(row.ayah_id.split(":")[0]) <= 2));
  }, 120_000);
  afterAll(() => pg.close());

  it("puts every word together from its parts", async () => {
    const [{ wrong }] = await all<{ wrong: number }>(`
      SELECT count(*)::int AS wrong FROM corpus_tokens t
      WHERE text <> (SELECT string_agg(p.text, '' ORDER BY part) FROM corpus_parts p WHERE p.token_id = t.id)`);
    expect(wrong).toBe(0);
  });

  it("finds the words that have all the parts asked for", async () => {
    const found = await anon<{ id: string; text: string }>("SELECT id, text FROM search_corpus_parts($1, 200)", [["pre.b", "att.3MP"]]);
    expect(found.length).toBeGreaterThan(5);
    expect(found[0].id).toMatch(/^2:\d+:\d+$/);
    expect(await anon("SELECT * FROM search_corpus_parts('{}')")).toEqual([]);
  });

  it("finds verses by what they are about", async () => {
    for (const text of ["fasting", "الصيام"]) {
      const found = await anon<{ ayah_id: string; origin: string }>("SELECT * FROM search_ayah_topics($1, 5)", [stems(text).join(" ")]);
      expect(found.map((row) => row.ayah_id)).toContain("2:183");
      expect(found[0].origin).toBe("ai");
    }
  });

  it("lets the public read and not write", async () => {
    for (const table of ["corpus_parts", "ayah_topics", "root_senses"]) {
      await expect(anon(`SELECT 1 FROM ${table} LIMIT 1`)).resolves.toBeDefined();
      await expect(anon(`DELETE FROM ${table}`)).rejects.toThrow(/permission denied/);
    }
  });
});
