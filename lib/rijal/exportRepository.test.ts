// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { chunkOf, createIndex, provOf, type DetailChunk, type ExportDetail, type ExportGraph } from "@/lib/rijal/exportRepository";
import { buildGraph, startState } from "@/lib/rijal/layout";

// Invented people. None of these names or links is real.
const CHUNKS = 4;
const people = [
  { id: "a", name: "تجريبي بن أول", known: "الأول", en: "al-Aw'wal", died: [100, 100] as [number, number], books: 9, students: 3, critics: 2 },
  { id: "b", name: "تجريبي بن ثان", died: [150, 152] as [number, number], books: 5, teachers: 2, students: 1 },
  { id: "c", name: "تجريبي بن ثالث", books: 3, teachers: 1 },
  { id: "d", name: "تجريبي بن ثالث", books: 2, teachers: 1 },
];
const more = [
  { id: "x", name: "تجريبي بن مفرد", known: "المفرد", books: 1, teachers: 2 },
  { id: "y", name: "تجريبي بن ثالث", books: 1, students: 1 },
];
const rel = (id: string, books: number, more: object = {}) => ({ id, in_graph: true, books, dates: null, from: ["kitab-v01-5", "kitab-v01-5"], ...more });
const details: ExportDetail[] = [
  { ...people[0], relations: { students: [rel("d", 9, { dates: false }), rel("b", 4), rel("zz", 6, { in_graph: false }), rel("c", 1, { how: "fame" })] } },
  {
    ...people[1],
    relations: { teachers: [rel("a", 4)], students: [rel("c", 3), rel("x", 1, { in_graph: false })] },
    places: [{ place: "P1", rel: "born", tier: "S", from: [{ entry: "kitab-v02-p7", ev: "ولد بها" }] }],
    verdicts: [{ critic: "ناقد", critic_id: "b", said: [{ words: "قول", quotes: [{ entry: "kitab-v01-9", quote: "قال ناقد: قول" }] }] }],
    life: { card_ar: "نبذة", card_en: "Summary", from: ["kitab-v01-5"] },
  },
  {
    ...people[2],
    born: 130,
    verdicts: [{ critic: "الأول", critic_id: "a", said: [{ words: "قول", quotes: [{ entry: "kitab-v01-9", quote: "قول" }] }] }],
    relations: { teachers: [rel("b", 3)] },
  },
  { ...people[3], relations: { teachers: [rel("a", 9, { dates: false })] } },
  {
    ...more[0],
    relations: { teachers: [rel("b", 1), rel("y", 1, { in_graph: false }), rel("zz", 1, { in_graph: false })] },
    life: { card_ar: "نبذة المفرد", from: ["kitab-v01-5"] },
  },
  { ...more[1], relations: { students: [rel("x", 1, { in_graph: false })] } },
];
const readChunk = vi.fn(async (n: number): Promise<DetailChunk> =>
  Object.fromEntries(details.filter((d) => chunkOf(d.id, CHUNKS) === n).map((d) => [d.id, d])));
const graph: ExportGraph = { people, relations: [[0, 1, 4, null, 0], [1, 2, 3, 1, 0], [0, 3, 9, 0, 0]] };
const index = createIndex({
  graph,
  places: [{ id: "P1", name: "بلدة" }], review: new Set(["b"]), chunkCount: CHUNKS, readChunk,
});
const reader = index("ar");

describe("the pipeline's export", () => {
  it("finds the detail file the way the pipeline wrote it", () => {
    // The pipeline's own example: Python's zlib.crc32 of the same bytes.
    expect(chunkOf("tk-5049", 2048)).toBe(3650660758 % 2048);
  });

  it.each([
    ["siyar-v05-p267", "siyar", "vol. 5, p. 267"],
    ["siyar-v05-313", "siyar", "vol. 5, no. 313"],
    ["siyar-v05-313-2", "siyar", "vol. 5, no. 313"],
    ["kabir-v00-1281", "kabir", "volume unknown, no. 1281"],
    ["lisan-v00-p12-3", "lisan", "volume unknown"],
    ["khalifa-v00-p40", "khalifa", "p. 40"],
    ["tk-5049", "tk", "no. 5049"],
  ])("reads the reference %s", (entry, sourceId, locator) => {
    expect(provOf(entry, "en")).toEqual({ sourceId, locator, recordRef: entry });
  });

  it("orders links by books, puts impossible ones last and says who is left out", async () => {
    const { students } = (await reader.ego("a"))!;
    expect(students!.items.map((i) => [i.card.id, i.link.books, i.link.datesConflict])).toEqual([
      ["b", 4, undefined], ["c", 1, undefined], ["d", 9, true],
    ]);
    expect(students).toMatchObject({ total: 3, unlisted: 1 });
    const edges = buildGraph(startState((await reader.ego("a"))!)).edges;
    expect(edges.filter((e) => e.weak).map((e) => e.studentId)).toEqual(["c", "d"]);
    expect(students!.items[1].link.uncertain).toBe(true);
  });

  it("never leads a path through an impossible link", async () => {
    expect((await reader.path("a", "d"))!.computed).toEqual({ status: "none" });
    const { computed } = (await reader.path("c", "a"))!;
    expect(computed).toMatchObject({ status: "found", links: [{ teacherId: "a", books: 4 }, { teacherId: "b", books: 3 }] });
  });

  it("searches Arabic and English names, the better known first", async () => {
    const ids = async (q: string) => (await reader.search(q)).items.map((c) => c.id);
    expect(await ids("تجريبي")).toEqual(["a", "b", "c", "d"]);
    expect(await ids("awwal")).toEqual(["a"]);
    expect(await ids("تجريبي بن ثالث")).toEqual(["c", "d"]);
    expect((await reader.search("ثالث")).items[0].homonymCount).toBe(1);
    expect((await index("en").search("الأول")).items[0].display).toBe("al-Aw'wal");
  });

  it("keeps the critic's words, the passage and the source, and flags a doubtful record", async () => {
    const { narrator, opinions } = (await reader.narrator("b"))!;
    expect(opinions).toMatchObject([{ critic: "ناقد", text: "قول", ofSelf: true, quotes: ["قال ناقد: قول"], prov: [{ sourceId: "kitab" }] }]);
    expect(narrator).toMatchObject({ needsReview: true, death: [{ raw: "150–152" }], places: [{ raw: "بلدة", rel: "born", quotes: ["ولد بها"] }] });
    expect(narrator.summary?.raw).toBe("نبذة");
    expect((await reader.narrator("c"))!.opinions).toMatchObject([{ tooEarly: true }]);
    expect(await reader.narrator("zz")).toBeNull();
  });
});

describe("people of one book", () => {
  const wide = createIndex({ graph, more, places: [], review: new Set(), chunkCount: CHUNKS, readChunk })("ar");
  const ids = async (q: string, options?: { onMap?: boolean }) => (await wide.search(q, 20, options)).items.map((c) => c.id);

  it("finds them after the people on the map, or not at all when only the map is asked for", async () => {
    expect(await ids("تجريبي")).toEqual(["a", "b", "c", "d", "x", "y"]);
    expect(await ids("المفرد")).toEqual(["x"]);
    expect(await wide.search("تجريبي", 2, { onMap: true })).toMatchObject({ total: 4 });
    expect(await ids("المفرد", { onMap: true })).toEqual([]);
    const [onMap, , offMap] = (await wide.search("تجريبي بن ثالث")).items;
    expect(onMap).not.toHaveProperty("offMap");
    expect(offMap).toMatchObject({ id: "y", offMap: true, homonymCount: 2 });
    expect((await wide.meta()).counts).toMatchObject({ narrators: 4, offMap: 2 });
  });

  it("opens their record and names their people", async () => {
    expect((await wide.narrator("x"))!.narrator.summary?.raw).toBe("نبذة المفرد");
    const { center, teachers } = (await wide.ego("x"))!;
    expect(center.offMap).toBe(true);
    expect(teachers).toMatchObject({ total: 2, unlisted: 1, items: [{ card: { id: "b" } }, { card: { id: "y" } }] });
  });

  it("never puts them on somebody else's map or on a path", async () => {
    expect((await wide.ego("b"))!.students).toMatchObject({ total: 1, unlisted: 1, items: [{ card: { id: "c" } }] });
    expect(await wide.path("b", "x")).toBeNull();
    expect(await wide.path("x", "b")).toBeNull();
  });

  it("does not know them when the export has no such list", async () => {
    expect((await reader.search("المفرد")).total).toBe(0);
    expect(await reader.narrator("x")).toBeNull();
  });
});
