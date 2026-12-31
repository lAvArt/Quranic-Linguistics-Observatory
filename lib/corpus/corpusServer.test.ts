import { beforeAll, describe, expect, it } from "vitest";
import { getServerCorpus, type ServerCorpus } from "@/lib/corpus/corpusServer";
import { GET as cooccurrence } from "@/app/api/corpus/cooccurrence/route";
import { GET as occurrences } from "@/app/api/corpus/occurrences/route";
import { NextRequest } from "next/server";

let corpus: ServerCorpus;
beforeAll(async () => {
  corpus = await getServerCorpus();
});

const call = async (route: (request: NextRequest) => Promise<Response>, params: Record<string, string>) => {
  const response = await route(new NextRequest(`http://test/api?${new URLSearchParams(params)}`));
  return { status: response.status, body: await response.json() };
};

describe("server corpus", () => {
  it("finds a root and a lemma in either spelling", () => {
    expect(corpus.byRoot("رحم")).toHaveLength(339);
    expect(corpus.byLemma("إِبْرَٰهِيم")).toHaveLength(69);
    expect(corpus.byLemma("ابراهيم")).toHaveLength(69);
    expect(corpus.byLemma("كِتَٰب")).toHaveLength(260);
    expect(corpus.byLemma("كتاب")).toHaveLength(260);
    expect(corpus.byLemma("كتب").every((t) => t.pos === "V")).toBe(true);
    expect(corpus.byLemma("رحمن").length).toBeGreaterThan(0);
    expect(corpus.byLemma("")).toHaveLength(0);
  });
});

describe("/api/corpus/occurrences", () => {
  it("returns the first ayahs with positions that point at the word", async () => {
    const { status, body } = await call(occurrences, { kind: "root", term: "رحم", limit: "3" });
    expect(status).toBe(200);
    expect(body.ayahs.map((a: { sura: number; ayah: number }) => [a.sura, a.ayah])).toEqual([[1, 1], [1, 3], [2, 37]]);
    expect(body.ayahs[0].positions).toEqual([3, 4]);
    expect(body.ayahs[0].text.split(" ")[2].normalize()).toBe("ٱلرَّحْمَٰنِ".normalize());
  });

  it("answers explicit refs", async () => {
    const { body } = await call(occurrences, { refs: "2:255:1:2,bad" });
    expect(body.ayahs).toHaveLength(1);
    expect(body.ayahs[0]).toMatchObject({ sura: 2, ayah: 255, positions: [1, 2] });
    expect(body.ayahs[0].text.normalize()).toMatch(new RegExp("^" + "ٱللَّهُ لَآ".normalize()));
  });

  it("asks for a term, and finds nothing for an unknown one", async () => {
    expect((await call(occurrences, {})).status).toBe(400);
    expect((await call(occurrences, { kind: "root", term: "زقزق" })).body).toEqual({ ayahs: [] });
  });
});

describe("/api/corpus/cooccurrence", () => {
  it("pairs two words and widens with the window", async () => {
    const pair = { xkind: "root", x: "رحم", y: "غفر" };
    const { body: same } = await call(cooccurrence, pair);
    expect(Object.keys(same).sort()).toEqual(["ayahs", "count", "first", "hist", "surahs", "top", "xOccurrences"]);
    expect(same.hist).toHaveLength(114);
    expect(same.hist.reduce((a: number, b: number) => a + b, 0)).toBe(same.count);
    expect(same.ayahs).toHaveLength(10);

    const { body: near } = await call(cooccurrence, { ...pair, window: "w5" });
    const { body: wide } = await call(cooccurrence, { ...pair, window: "adjacent", span: "2" });
    expect(near.count).toBeLessThanOrEqual(same.count);
    expect(wide.count).toBeGreaterThan(same.count);
  });

  it("needs both words", async () => {
    expect((await call(cooccurrence, { x: "رحم" })).status).toBe(400);
  });
});
