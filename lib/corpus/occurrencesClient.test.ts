import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchOccurrences, fetchOccurrencesByRefs } from "./occurrencesClient";

const reply = (body: unknown, status = 200) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("fetchOccurrences", () => {
  it("tells no ayahs apart from no answer", async () => {
    reply({ ayahs: [] });
    expect(await fetchOccurrences("root", "رحم")).toEqual([]);
    reply({ error: "Lookup failed" }, 500);
    expect(await fetchOccurrences("root", "رحم")).toBeNull();
    reply({});
    expect(await fetchOccurrencesByRefs([[1, 1, 1, 1]])).toBeNull();
  });

  it("gives up after eight seconds", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal!.addEventListener("abort", () => reject(new Error("aborted")));
      }));
    let settled: unknown = "pending";
    void fetchOccurrences("root", "رحم").then((value) => { settled = value; });
    await vi.advanceTimersByTimeAsync(7_900);
    expect(settled).toBe("pending");
    await vi.advanceTimersByTimeAsync(200);
    expect(settled).toBeNull();
  });
});
