import { describe, expect, it } from "vitest";
import { dominantPos, layoutCompanions, type Companion } from "./companions";

const items: Companion[] = Array.from({ length: 30 }, (_, i) => ({
  label: `جذر${i}`,
  pmi: 6 - i * 0.18,
  count: 3 + ((i * 7) % 40),
  pos: i % 3 === 0 ? "V" : "N",
}));

describe("layoutCompanions", () => {
  it("puts stronger ties nearer the middle and larger counts on larger discs", () => {
    const { companions } = layoutCompanions(items, 1000, 640);
    const out = (label: string) => {
      const c = companions.find((d) => d.label === label)!;
      return Math.hypot(c.x / 500, c.y / 320);
    };
    expect(out("جذر0")).toBeLessThan(out("جذر29"));
    const [small, large] = [...companions].sort((a, b) => a.count - b.count).filter((_, i, all) => i === 0 || i === all.length - 1);
    expect(large.r).toBeGreaterThan(small.r);
  });

  it.each([[1000, 640], [374, 520]])("keeps every disc and its name apart and on a %sx%s canvas", (width, height) => {
    const { companions, hubRadius } = layoutCompanions(items.slice(0, width < 500 ? 20 : 30), width, height);
    for (const c of companions) {
      expect(Math.abs(c.x) + c.r).toBeLessThanOrEqual(width / 2);
      expect(Math.abs(c.y) + c.r).toBeLessThanOrEqual(height / 2);
      expect(Math.hypot(c.x, c.y)).toBeGreaterThan(hubRadius);
    }
    for (const a of companions) for (const b of companions) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r - 0.5);
  });

  it("gives the same picture every time, and none without companions", () => {
    expect(layoutCompanions(items, 900, 600)).toEqual(layoutCompanions(items, 900, 600));
    expect(layoutCompanions([], 900, 600).companions).toEqual([]);
  });
});

describe("dominantPos", () => {
  it("names the kind most of a root's words are, for the roots asked about", () => {
    const token = (root: string, pos: Companion["pos"]) => ({ root, lemma: root, pos });
    const kinds = dominantPos([token("علم", "N"), token("علم", "V"), token("علم", "V"), token("خوف", "N")], "root", new Set(["علم"]));
    expect([...kinds]).toEqual([["علم", "V"]]);
  });
});
