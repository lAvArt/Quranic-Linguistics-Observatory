import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Just enough of IndexedDB to fire the open request's events by hand. */
const open = vi.fn();
type FakeRequest = Record<"onsuccess" | "onblocked" | "onupgradeneeded", (event?: unknown) => void> & { result: unknown };
let request: FakeRequest;

beforeEach(() => {
  vi.resetModules();
  open.mockReset().mockImplementation(() => (request = {} as FakeRequest));
  vi.stubGlobal("indexedDB", { open });
});
afterEach(() => vi.unstubAllGlobals());

const load = async () => (await import("@/lib/cache/corpusCache")).corpusCache;

describe("corpusCache", () => {
  it("rejects instead of waiting when another tab blocks the upgrade", async () => {
    const cache = await load();
    const opening = cache.init();
    request.onblocked();
    await expect(opening).rejects.toThrow(/blocked/);

    // A second open would wait in line behind the blocked one without an event,
    // and its caller with it. So it fails at once and does not open again.
    await expect(cache.init()).rejects.toThrow(/blocked/);
    expect(open).toHaveBeenCalledTimes(1);

    // The other tab closed: the first request goes through after all.
    const db = { close: vi.fn() };
    request.result = db;
    request.onsuccess();
    await expect(cache.init()).resolves.toBe(db);
  });

  it("steps aside for a newer version and reopens on the next use", async () => {
    const cache = await load();
    const opening = cache.init();
    const db = { close: vi.fn(), onversionchange: () => {} };
    request.result = db;
    request.onsuccess();
    await expect(opening).resolves.toBe(db);

    db.onversionchange();
    expect(db.close).toHaveBeenCalled();
    void cache.init();
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("deletes the old token store and keeps the rest", async () => {
    const cache = await load();
    void cache.init();
    expect(open).toHaveBeenCalledWith("quran-corpus-cache", 3);
    const db = {
      objectStoreNames: { contains: () => true },
      deleteObjectStore: vi.fn(),
      createObjectStore: vi.fn(),
    };
    request.onupgradeneeded({ target: { result: db } });
    expect(db.deleteObjectStore.mock.calls).toEqual([["tokens"]]);
    expect(db.createObjectStore).not.toHaveBeenCalled();
  });
});
