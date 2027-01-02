import { describe, expect, it } from "vitest";
import { arrived, MAX_STOPS, pushed, replaced, startTrail, stopOf } from "./trail";

const A = "viz=surah-distribution&surah=1";
const B = "viz=radial-sura&surah=2";
const C = "viz=dependency-tree&surah=2&ayah=255";
const D = "viz=collocation-network&surah=2&root=%D8%B1%D8%AD%D9%85";

const walk = (...queries: string[]) => queries.slice(1).reduce(pushed, startTrail(queries[0]));

describe("trail", () => {
  it("adds a stop for each step and stands on the last", () => {
    expect(walk(`?${A}`, B, C)).toEqual({ stops: [A, B, C], index: 2 });
  });

  it("goes back with Back and forward with Forward", () => {
    const back = arrived(walk(A, B, C), B);
    expect(back.index).toBe(1);
    expect(arrived(back, C).index).toBe(2);
  });

  it("lands on the stop a walk along the trail asked for", () => {
    expect(arrived(walk(A, B, C, D), A, 0).index).toBe(0);
  });

  it("drops what lay ahead when a new step is taken from an earlier stop", () => {
    const back = arrived(walk(A, B, C), A, 0);
    expect(pushed(back, D)).toEqual({ stops: [A, D], index: 1 });
  });

  it("rewrites the stop on screen in place, and still finds it by its view, surah and root", () => {
    const trail = replaced(walk(A, C), `${C}&lemma=x`);
    expect(trail.stops[1]).toBe(`${C}&lemma=x`);
    expect(arrived({ ...trail, index: 0 }, C).index).toBe(1);
  });

  it("prefers the nearer of two equal stops", () => {
    const trail = { stops: [A, B, A, C], index: 3 };
    expect(arrived(trail, A).index).toBe(2);
  });

  it("starts again at an entry it does not know", () => {
    expect(arrived(walk(A, B), D)).toEqual({ stops: [D], index: 0 });
  });

  it("keeps a bounded number of stops", () => {
    let trail = startTrail(A);
    for (let i = 0; i < MAX_STOPS + 5; i++) trail = pushed(trail, `viz=radial-sura&surah=${i + 1}`);
    expect(trail.stops).toHaveLength(MAX_STOPS);
    expect(trail.index).toBe(MAX_STOPS - 1);
  });

  it("reads what a stop is about", () => {
    expect(stopOf(D)).toEqual({ mode: "collocation-network", surahId: 2, ayah: null, root: "رحم" });
    expect(stopOf(C).ayah).toBe(255);
  });
});
