// @vitest-environment node
import { describe, expect, it } from "vitest";
import { dice } from "../atmosphere";
import { CITIES, planOf } from "../cityplans";
import { METRES, REACH } from "./land";
import { FOOT, read, Water } from "./water";

/** What belongs in or over water, or is itself the rock in the sea. */
const AT_WATER = /bridge|boats|wheel|tell|tree|palm/;
/** Land everywhere, water everywhere on the painted map, and a coast through the town. */
const MAPS: Record<string, (x: number, z: number) => boolean> = { land: () => true, water: () => false, coast: (x) => x < 0.35 };

describe("water about the towns", () => {
  for (const [name, dry] of Object.entries(MAPS)) it(`runs round whatever is built (${name})`, () => {
    const wet: string[] = [];
    for (const [id, { from }] of Object.entries(CITIES)) for (const year of from) {
      const plan = planOf(undefined, dice(id), id, year, "town", ""), water = new Water(plan, id, dry, Math.floor(dice(id)() * 1e6) % 97);
      if (!water.any) continue;
      for (const { piece, at } of plan.parts) {
        if (AT_WATER.test(piece)) continue;
        const e = at.elements, turn = Math.atan2(-e[2], e[0]), [w, d] = FOOT[piece] ?? [0.46, 0.46], sx = Math.hypot(e[0], e[1], e[2]) * METRES * w, sz = Math.hypot(e[8], e[9], e[10]) * METRES * d * (piece === "wall" ? 0.55 : 1);
        for (const [u, v] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          const x = e[12] * METRES + u * sx * Math.cos(turn) + v * sz * Math.sin(turn), z = e[14] * METRES + v * sz * Math.cos(turn) - u * sx * Math.sin(turn);
          if (read(water.near, 512, REACH, x, z) > 0) { wet.push(`${id} ${year} ${piece} ${Math.round(x)},${Math.round(z)}`); break; }
        }
      }
    }
    expect(wet).toEqual([]);
  }, 60_000);

  it("gives Baghdad its river, with banks for reeds", () => {
    const id = "BAGHDAD_443E333N_S", water = new Water(planOf(undefined, dice(id), id, 200, "town", ""), id, () => true, 5);
    expect(water.any).toBe(true);
    expect(water.banks.filter((b) => !b.small && b.half > 4).length).toBeGreaterThan(40);
  });
});
