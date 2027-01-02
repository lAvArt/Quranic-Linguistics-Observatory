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
    expect(stopOf(D)).toEqual({ mode: "collocation-network", surahId: 2, ayah: null, root: "رحم", words: false });
    expect(stopOf(C).ayah).toBe(255);
  });

  describe("the reader's text and an ayah's words", () => {
    const text = "viz=dependency-tree&surah=2&ayah=3";
    const words = "viz=dependency-tree&surah=2&ayah=5&view=words";

    it("are two stops, told apart by what the address says", () => {
      expect(stopOf(words).words).toBe(true);
      expect(stopOf(text).words).toBe(false);
      expect(stopOf(`${text}&view=anything`).words).toBe(false);
    });

    it("Back from the words lands on the text, and Forward on the words again", () => {
      const back = arrived(walk(B, text, words), text);
      expect(back.index).toBe(1);
      expect(arrived(back, words).index).toBe(2);
    });

    it("finds the right one of the two when the ayah has moved on since", () => {
      // text, its words, the text again (Escape), then another view.
      const trail = walk(text, words, "viz=dependency-tree&surah=2&ayah=5", B);
      // The words were stepped to ayah 9 before leaving: the entry was rewritten in place.
      const stepped = { ...replaced({ ...trail, index: 1 }, words.replace("ayah=5", "ayah=9")), index: 3 };
      // Back twice in one go (history.go(-2)) from the last stop.
      expect(arrived(stepped, "viz=dependency-tree&surah=2&ayah=9&view=words").index).toBe(1);
      // The text's address with an ayah the trail has not seen is still a text stop, the nearer one.
      expect(arrived(stepped, "viz=dependency-tree&surah=2&ayah=7").index).toBe(2);
      expect(arrived({ ...stepped, index: 1 }, "viz=dependency-tree&surah=2&ayah=7").index).toBe(0);
    });
  });
});
