// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { arrays, dryIn, dryNet, type Load, ROW } from "./shape";
import { Shop } from "./shop";

const names = ({ herds }: Load) => herds.flatMap(({ steps, shade }) => [...steps.flatMap((s) => s.parts), ...(shade ?? [])].map(([shape]) => shape));

describe("the workshop", () => {
  beforeAll(() => { vi.stubGlobal("fetch", async (url: string) => new Response(new Uint8Array(readFileSync(`public${url}`)))); });
  afterAll(() => { vi.unstubAllGlobals(); });

  it("sends every shape that a town is drawn with, and each only once", async () => {
    const shop = new Shop({ x: 0.89, y: 0.286, z: -0.354 }), has = new Set<string>(), take = (load: Load) => {
      for (const name of Object.keys(load.shapes)) { expect(has.has(name), name).toBe(false); has.add(name); }
      expect(names(load).filter((name) => !has.has(name))).toEqual([]);
      for (const { items } of load.herds) { expect(items.length % ROW).toBe(0); expect(items.every(Number.isFinite)).toBe(true); }
    };
    for (const [place, year, province] of [["DIMASHQ_363E335N_S", 150, "شام"], ["MAKKA_398E213N_S", 200, "حجاز"]] as const) {
      const lay = await shop.lay({ place, year, province, look: "town", dry: null }, 0.3, 60);
      expect(lay.sheet.rows.position[0]).toHaveLength(60 * 60 * 3);
      expect(lay.roofs.length).toBeGreaterThan(300);
      take(await shop.houses("air")); take(await shop.plants(false));
      // What is only seen close by comes later.
      take(await shop.houses("fine")); take(await shop.plants(true));
    }
  }, 60_000);

  it("hands a net of the shores over instead of the map", async () => {
    const shore = (x: number, z: number) => x + z * 0.3 < 1.2, there = dryIn(await dryNet(shore));
    for (const [x, z] of [[0, 0], [1.1, 0], [1.3, 0], [-6, 6], [6, 6]]) expect(there(x, z)).toBe(shore(x, z));
    expect(await dryNet(() => true)).toBeNull();
  });

  it("finds each array once", () => {
    const row = new Float32Array(3);
    expect(arrays({ a: row, b: [{ c: row }, new Uint8Array(2)], d: 1, e: null })).toHaveLength(2);
  });
});
