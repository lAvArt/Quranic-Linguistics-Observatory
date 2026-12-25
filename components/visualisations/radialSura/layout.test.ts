import { describe, expect, it } from "vitest";
import type { CorpusToken } from "@/lib/schema/types";
import { dragBy, keepInView, nearestTurn, zoomAt } from "./camera";
import { backgroundWeb, buildRing, hitRing, isLeft, lineAngle, rootLinks, wordOffset } from "./layout";

const word = (ayah: number, position: number, root = "") =>
  ({ id: `2:${ayah}:${position}`, sura: 2, ayah, position, text: `w${position}`, root, lemma: "", pos: "N", morphology: {} }) as unknown as CorpusToken;
const surah = (lengths: number[]) => lengths.flatMap((n, a) => Array.from({ length: n }, (_, i) => word(a + 1, i + 1, i === 0 ? "علم" : "")));
const two = () => 2;

describe("buildRing", () => {
  it("places every word once, on a line of its own ayah", () => {
    const ring = buildRing(surah([7, 40, 3, 128]), two)!;
    expect(ring.words).toHaveLength(178);
    expect(ring.ayahs.map((a) => a.to - a.from)).toEqual([7, 40, 3, 128]);
    for (const w of ring.words) expect(ring.lines[w.line].ayah).toBe(w.token.ayah);
    for (const line of ring.lines) expect(line.length).toBeLessThanOrEqual(ring.lineLength + 1e-9);
  });

  it("fills the circle exactly once and gives long ayahs more of it", () => {
    const ring = buildRing(surah([5, 60, 5]), two)!;
    expect(ring.ayahs[0].a0).toBeCloseTo(-Math.PI / 2);
    expect(ring.ayahs.at(-1)!.a1).toBeCloseTo(-2.5 * Math.PI);
    const slice = (i: number) => ring.ayahs[i].a0 - ring.ayahs[i].a1;
    expect(slice(1)).toBeGreaterThan(slice(0));
  });

  it("keeps lines within the width a phone can show", () => {
    expect(buildRing(surah(Array(286).fill(21)), two, 18)!.lineLength).toBeLessThanOrEqual(18);
  });

  it("has nothing to draw without words", () => expect(buildRing([], two)).toBeNull());
});

describe("hitRing", () => {
  it.each([0, 1.1, -2.4])("finds each word where it is drawn, with the ring turned by %s", (turn) => {
    const ring = buildRing(surah([4, 33, 12, 50, 9]), two)!;
    for (const ayah of ring.ayahs) {
      const left = isLeft(ayah, turn);
      for (let i = ayah.from; i < ayah.to; i++) {
        const w = ring.words[i];
        const angle = lineAngle(ring, ayah, ring.lines[w.line].order, left) + turn;
        const hit = hitRing(ring, ring.inner + wordOffset(ring, w, left) + w.width / 2, angle, turn);
        expect(hit?.word?.token.id).toBe(w.token.id);
      }
    }
  });
});

describe("roots", () => {
  it("joins a root's ayahs in order and draws one line per pair", () => {
    const tokens = [word(1, 1, "a"), word(1, 2, "b"), word(3, 1, "a"), word(3, 2, "b"), word(3, 3, "a"), word(9, 1, "a")];
    const { links, ayahsByRoot, countByRoot } = rootLinks(tokens);
    expect(ayahsByRoot.get("a")).toEqual([1, 3, 9]);
    expect(countByRoot.get("a")).toBe(4);
    expect(links).toHaveLength(3);
    expect(backgroundWeb(links, countByRoot, 10).map((l) => `${l.from}-${l.to}`)).toEqual(["1-3", "3-9"]);
  });
});

describe("camera", () => {
  const limits = { fit: { k: 2, x: 500, y: 400, turn: 0 }, read: 18, max: 40, inner: 60, outer: 90, edge: 960 };

  it("levels the line under the pointer by the time it can be read, and undoes it on the way out", () => {
    let camera = { ...limits.fit };
    const px = 480;
    const py = 400 - 70 * 2; // almost straight up, where lines stand on end
    for (let i = 0; i < 40 && camera.k < limits.read; i++) camera = zoomAt(camera, px, py, 1.1, limits);
    const angle = Math.atan2(py - camera.y, px - camera.x);
    expect(Math.abs(Math.sin(angle))).toBeLessThan(0.05);
    for (let i = 0; i < 60; i++) camera = zoomAt(camera, px, py, 0.9, limits);
    expect(camera.turn).toBeCloseTo(0);
    expect({ ...camera, turn: 0 }).toEqual(limits.fit);
  });

  it("sets the next ayah below the one being read", () => {
    const ring = buildRing(surah([9, 9, 9, 9]), two)!;
    const turn = Math.PI - ring.ayahs[1].mid;
    const height = (i: number) => Math.sin(ring.ayahs[i].mid + turn);
    expect(height(2)).toBeGreaterThan(height(1));
    expect(height(0)).toBeLessThan(height(1));
  });

  it.each([[500, 60], [500, 400], [980, 780]])("starts the lines at the free edge when zooming from %s,%s", (px, py) => {
    let camera = { ...limits.fit };
    for (let i = 0; i < 40 && camera.k < limits.read; i++) camera = zoomAt(camera, px, py, 1.1, limits);
    const lineStart = camera.x - limits.inner * camera.k;
    expect(lineStart).toBeLessThan(limits.edge);
    expect(lineStart).toBeGreaterThan(limits.edge - 60);
    // The ring's left side, where lines are level, is at the height of the screen.
    expect(Math.abs(camera.y - py)).toBeLessThan(limits.inner * camera.k * 0.6);
  });

  it("cannot be dragged out of sight", () => {
    const lost = keepInView({ k: 18, x: 90000, y: 400, turn: 0 }, limits);
    expect(Math.hypot(lost.x - 500, lost.y - 400)).toBeLessThanOrEqual(limits.outer * 18 + 1);
  });

  it("turns the ring under a finger at reading size, keeping its centre", () => {
    const camera = { k: 18, x: 1500, y: 400, turn: 0 };
    const next = dragBy(camera, 500, 400, 0, 50, true);
    expect(next.turn).toBeCloseTo(-0.05);
    expect([next.x, next.y]).toEqual([1500, 400]);
  });

  it("takes the short way round", () => expect(nearestTurn(1.9 * Math.PI)).toBeCloseTo(-0.1 * Math.PI));
});
