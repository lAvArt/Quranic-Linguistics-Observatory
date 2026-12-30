import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CORPUS_FILE, CORPUS_URL } from "@/lib/corpus/corpusAsset";
import { decodeCorpus, type CorpusFile } from "@/lib/corpus/corpusStatic";

const DATA = path.resolve(process.cwd(), "public", "data");
const json = readFileSync(path.join(DATA, CORPUS_FILE), "utf8");
const file = JSON.parse(json) as CorpusFile;
const tokens = decodeCorpus(file);
const byId = new Map(tokens.map((t) => [t.id, t]));

describe("the shipped corpus file", () => {
  it("holds the whole Quran", () => {
    expect(tokens).toHaveLength(77429);
    expect(byId.size).toBe(77429);
    expect(new Set(tokens.map((t) => `${t.sura}:${t.ayah}`)).size).toBe(6236);
    expect(new Set(tokens.map((t) => t.sura)).size).toBe(114);
    expect(tokens.filter((t) => t.root)).toHaveLength(49967);
    expect(new Set(tokens.map((t) => t.root).filter(Boolean)).size).toBe(1642);
  });

  it("agrees with root-stats.json on every root", () => {
    const counts: Record<string, number> = {};
    for (const t of tokens) if (t.root) counts[t.root] = (counts[t.root] ?? 0) + 1;
    const stats = JSON.parse(readFileSync(path.join(DATA, "root-stats.json"), "utf8")) as {
      roots: Record<string, { count: number }>;
    };
    expect(counts).toEqual(Object.fromEntries(Object.entries(stats.roots).map(([root, r]) => [root, r.count])));

    const ilm = tokens.filter((t) => t.root === "علم");
    expect(ilm).toHaveLength(854);
    expect(new Set(ilm.map((t) => t.sura)).size).toBe(85);
  });

  it("carries real Arabic text, not font glyph codes", () => {
    expect(tokens.filter((t) => /[\uFB50-\uFDFF\uFE70-\uFEFF]/.test(t.text))).toHaveLength(0);
    expect(tokens.filter((t) => t.text.includes("\u0654"))).toHaveLength(496);
    // The source writes shadda before the vowel; an editor may store the reverse.
    expect(byId.get("1:1:2")?.text.normalize()).toBe("ٱللَّهِ".normalize());
    expect(byId.get("1:1:2")).toMatchObject({ root: "اله", tag: "PN", pos: "N" });
    expect(byId.get("20:94:2")?.root).toBe("بني");
    expect(byId.get("37:130:3")?.text).toBe("إِلْ يَاسِينَ");
  });

  it("gives every word a lemma and shares morphology between equal words", () => {
    expect(tokens.every((t) => t.lemma && t.morphology.stem === t.lemma)).toBe(true);
    expect(byId.get("2:7:10")?.lemma).toBe("هُمْ");
    expect(byId.get("1:1:3")?.morphology).toBe(byId.get("1:3:1")?.morphology);
  });

  it("carries both upstream copyright notices", () => {
    expect(file.source.notice).toContain("Copyright (C) 2011 Kais Dukes");
    expect(file.source.notice).toContain("Copyright (C) 2008-2009 Tanzil.info");
  });
});

describe("loading it", () => {
  const ok = (body = json) => new Response(body);
  const fetchMock = vi.fn<typeof fetch>();
  const load = () => import("@/lib/corpus/corpusStatic");

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("downloads once for everyone", async () => {
    fetchMock.mockImplementation(async () => ok());
    const { loadCorpusFile, loadStaticCorpus } = await load();
    const [a, b] = await Promise.all([loadStaticCorpus(), loadStaticCorpus(), loadCorpusFile()]);
    expect(a).toBe(b);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(CORPUS_URL, { cache: "default" });
  });

  it("retries once past the caches", async () => {
    fetchMock.mockResolvedValueOnce(ok(json.slice(0, 1000))).mockResolvedValueOnce(ok());
    const { loadStaticCorpus } = await load();
    await expect(loadStaticCorpus()).resolves.toHaveLength(77429);
    expect(fetchMock).toHaveBeenLastCalledWith(CORPUS_URL, { cache: "reload" });
  });

  it("rejects an incomplete file, then lets a later call succeed", async () => {
    const short = JSON.stringify({ ...file, words: file.words.slice(0, 77000) });
    fetchMock.mockImplementation(async () => ok(short));
    const { loadStaticCorpus } = await load();
    await expect(loadStaticCorpus()).rejects.toThrow(/77000/);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockImplementation(async () => ok());
    await expect(loadStaticCorpus()).resolves.toHaveLength(77429);
  });
});
