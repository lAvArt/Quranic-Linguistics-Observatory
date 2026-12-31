import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CorpusToken } from "@/lib/schema/types";

const h = vi.hoisted(() => ({
  loadStaticCorpus: vi.fn(),
  getVerse: vi.fn(),
  cache: {
    ensureCachePolicyVersion: vi.fn(),
    getVerse: vi.fn(),
    storeVerses: vi.fn(),
    clearAll: vi.fn(),
  },
}));

vi.mock("@/lib/corpus/corpusStatic", () => ({ loadStaticCorpus: h.loadStaticCorpus }));
vi.mock("@/lib/cache/corpusCache", () => ({ corpusCache: h.cache }));
vi.mock("@/lib/api/quranApi", () => ({ quranApi: { getVerse: h.getVerse } }));

import { getAyah, loadFullCorpus, loadSurahContext, loadSurahs } from "@/lib/corpus/corpusLoader";

const word = (sura: number, position: number): CorpusToken => ({
  id: `${sura}:1:${position}`,
  sura,
  ayah: 1,
  position,
  text: "كلمة",
  root: "كلم",
  lemma: "كلمة",
  pos: "N",
  tag: "N",
  morphology: { features: {}, gloss: null, stem: null },
});
const corpus = [word(1, 1), word(1, 2), word(2, 1), word(3, 1)];

beforeEach(() => {
  vi.resetAllMocks();
  h.loadStaticCorpus.mockResolvedValue(corpus);
  h.cache.ensureCachePolicyVersion.mockResolvedValue(false);
  h.cache.storeVerses.mockResolvedValue(undefined);
});

describe("loadFullCorpus", () => {
  it("returns the static corpus and reports it as one finished batch", async () => {
    const onProgress = vi.fn();
    const onBatch = vi.fn();
    await expect(loadFullCorpus(onProgress, onBatch)).resolves.toBe(corpus);
    expect(onProgress.mock.calls.map(([p]) => p.status)).toEqual(["loading", "complete"]);
    expect(onBatch).toHaveBeenCalledTimes(1);
    expect(onBatch.mock.calls[0][1]).toMatchObject({ done: true });
    expect(onBatch.mock.calls[0][1].completedSurahs).toHaveLength(114);
  });

  it("rejects when the file cannot be loaded", async () => {
    h.loadStaticCorpus.mockRejectedValue(new Error("offline"));
    const onProgress = vi.fn();
    await expect(loadFullCorpus(onProgress)).rejects.toThrow("offline");
    expect(onProgress).toHaveBeenLastCalledWith(expect.objectContaining({ status: "error", message: "offline" }));
  });
});

describe("loading single surahs", () => {
  it("returns only the words asked for", async () => {
    await expect(loadSurahContext(1)).resolves.toHaveLength(2);
    expect((await loadSurahs([3, 1])).map((t) => t.id)).toEqual(["3:1:1", "1:1:1", "1:1:2"]);
  });

  it("gives an empty context, not an error, when the corpus is missing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    h.loadStaticCorpus.mockRejectedValue(new Error("offline"));
    await expect(loadSurahContext(1)).resolves.toEqual([]);
    await expect(loadSurahs([1])).rejects.toThrow("offline");
  });
});

describe("getAyah", () => {
  it("goes to the network when IndexedDB is unavailable", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    h.cache.ensureCachePolicyVersion.mockRejectedValue(new Error("blocked"));
    h.cache.storeVerses.mockRejectedValue(new Error("blocked"));
    h.getVerse.mockResolvedValue({ text_uthmani: "نص", words: [{ char_type_name: "word", position: 1 }] });
    await expect(getAyah(2, 5)).resolves.toMatchObject({ id: "2:5", textUthmani: "نص", tokenIds: ["2:5:1"] });
  });

  it("uses a stored ayah without asking the network", async () => {
    h.cache.getVerse.mockResolvedValue({ id: "2:5", textUthmani: "نص" });
    await expect(getAyah(2, 5)).resolves.toMatchObject({ textUthmani: "نص" });
    expect(h.getVerse).not.toHaveBeenCalled();
  });
});
