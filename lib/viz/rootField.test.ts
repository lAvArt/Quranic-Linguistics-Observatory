import { describe, expect, it } from "vitest";
import { layoutRootField, sharedAyahs, type FieldRoot } from "./rootField";

const field = (n: number): FieldRoot[] =>
  Array.from({ length: n }, (_, i) => ({
    root: `جذ${i}`,
    count: Math.max(1, Math.round(280 / (i + 1))),
    forms: Array.from({ length: Math.min(3, 1 + (i % 3)) }, (_, j) => ({ lemma: `صيغة${j}`, count: Math.max(1, Math.round(100 / (i + j + 1))) })),
  }));

describe("layoutRootField", () => {
  it("makes a disc's area its count and puts the commonest root in the middle", () => {
    const { roots } = layoutRootField(field(20), 1000, 640);
    expect([roots[0].root, roots[0].x, roots[0].y]).toEqual(["جذ0", 0, 0]);
    expect((roots[1].r / roots[0].r) ** 2).toBeCloseTo(140 / 280, 1);
  });

  it.each([[7, 1000, 640], [30, 1000, 640], [12, 374, 520]])("keeps %s discs apart on a %sx%s canvas", (n, width, height) => {
    const { roots, scale } = layoutRootField(field(n), width, height);
    expect(roots).toHaveLength(n);
    for (const a of roots) {
      expect(Math.abs(a.x) + a.r).toBeLessThanOrEqual((width * scale) / 2 + 1);
      for (const b of roots) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r);
    }
  });

  it("draws equal discs smaller where three would not fit side by side", () => {
    const equal = field(7).map((root) => ({ ...root, count: 1, forms: [{ lemma: "كوثر", count: 1 }] }));
    const [wide, narrow] = [layoutRootField(equal, 1000, 640), layoutRootField(equal, 374, 520)];
    expect(narrow.roots[0].r).toBeLessThan(wide.roots[0].r);
    for (const a of narrow.roots) for (const b of narrow.roots) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r);
  });

  it("moves the chosen root to the middle", () => {
    expect(layoutRootField(field(20), 1000, 640, "جذ7").roots[0]).toMatchObject({ root: "جذ7", x: 0, y: 0 });
  });
});

describe("sharedAyahs", () => {
  it("counts the ayahs two roots share, most first, and drops those that share none", () => {
    const ayahs = new Map([
      ["a", new Set(["2:1", "2:2", "2:3"])],
      ["b", new Set(["2:3"])],
      ["c", new Set(["2:1", "2:2", "2:9"])],
      ["d", new Set(["2:9"])],
    ]);
    expect(sharedAyahs(ayahs, "a", ["a", "b", "c", "d"])).toEqual([
      { root: "c", shared: 2 },
      { root: "b", shared: 1 },
    ]);
  });
});
