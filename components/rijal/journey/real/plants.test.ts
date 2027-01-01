import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { blades, Growth } from "./growth";
import type { Item } from "./shape";

/** What each file of plants holds, by name, and how much of it: public/rijal/real, made by scripts/rijal/real/plants.mjs. */
const held = (name: string): Record<string, number> => {
  const file = readFileSync(`public/rijal/real/${name}.bin`), rows = JSON.parse(file.subarray(4, 4 + file.readUInt32LE(0)).toString()) as Record<string, { streams: Record<string, number[]> }>;
  return Object.fromEntries(Object.entries(rows).map(([key, { streams }]) => [key, (streams.order ?? streams.cards)[2]]));
};

describe("the plants of the towns", () => {
  const far = held("growth"), near = held("near"), all = { ...near, ...far };

  it("gives every tree its trunk, however far off it is seen", () => {
    const trees = ["acacia", "olive", "orchard", "tamarisk", "palm", "sidr"];
    expect(trees.flatMap((kind) => [0, 1, 2].map((l) => `${kind}.${l}.wood`)).filter((shape) => !(all[shape] > 0))).toEqual([]);
  });

  it("has a shape for every kind that is set down, from far off and close by", () => {
    const kinds = ["dome1", "dome2", "dome3", "low1", "open1", "open2", "open3", "dry1", "dry2", "pillow1", "pillow2", "mat1", "brush1", "gold1", "straw1", "scrub1", "scrub2", "grass1", "reed1", "rock1", "rock4", "stone1", "log", "branch1", "sidr", "palm"];
    const one: Item = { x: 0, y: 0, z: 0, turn: 0, size: [1, 1, 1], luck: 0.5, tint: [1, 1, 1, 1] }, where = new Map(kinds.map((kind) => [kind, [one]]));
    for (const close of [false, true]) {
      const from = close ? all : far, herds = Growth.prototype.herds.call({ where }, (shape) => from[shape] > 0, close);
      expect(herds).toHaveLength(kinds.length);
      for (const { steps } of herds) for (const { parts } of steps) { expect(parts.length).toBeGreaterThan(0); for (const [shape] of parts) expect([shape, !!blades(shape) || from[shape] > 0]).toEqual([shape, true]); }
    }
  });
});
