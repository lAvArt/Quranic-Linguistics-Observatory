import type { Vector3 } from "three";
import { dice } from "../atmosphere";
import { type Plan, planOf } from "../cityplans";
import type { Kit } from "../towns";
import { Built } from "./built";
import { standing } from "./eye";
import { Ground } from "./ground";
import { Growth, type Stage } from "./growth";

/** Works out a town before anything of it is drawn: its land, what is built, what grows, and where one stands to look at it. */

export interface Where { place: string; year: number; province?: string; look: "town" | "open" | "village"; dry: (x: number, z: number) => boolean }
/** How green the land of a region is, and how much of it is dunes. */
const LANDS: [RegExp, green: number, dunes: number, soil: [number, number, number], rocky?: boolean][] = [
  // Makka lies in a dry valley between bare dark hills, al-Madina on a plain with such hills about it.
  [/^MAKKA/, 0.01, 0.1, [0.4, 0.3, 0.215], true], [/^MADINA/, 0.35, 0.15, [0.43, 0.3, 0.2], true],
  [/مصر|FUSTAT|QAHIRA/, 0.35, 0.9, [0.52, 0.375, 0.225]], [/شام|الجزيرة|DIMASHQ/, 0.75, 0.35, [0.49, 0.32, 0.19]], [/عراق|BAGHDAD|BASRA|KUFA/, 0.6, 0.35, [0.49, 0.36, 0.235]],
  [/خراسان|ما وراء|طبرستان|جرجان/, 0.7, 0.45, [0.5, 0.32, 0.185]], [/حجاز|MAKKA|MADINA/, 0.2, 0.6, [0.5, 0.305, 0.175]],
];

export interface Town { plan: Plan; ground: Ground; sheet: ReturnType<Ground["sheet"]>; built: Built; growth: Growth; stage: Stage; rocky: boolean; soil: [number, number, number] }

export function layOut({ place, year, province, look, dry }: Where, kit: Kit, much: number, sun: Vector3, side = 300): Town {
  const misr = /^(FUSTAT|QAHIRA|region:مصر)/.test(place), plan = planOf(kit.hills(place), dice(misr ? "misr" : place), place, year, look, province ?? ""), seed = Math.floor(dice(place)() * 1e6);
  const [, green, dunes, soil, rocky = false] = LANDS.find(([name]) => name.test(`${place} ${province ?? ""}`)) ?? [null, 0.5, 0.6, [0.51, 0.325, 0.185] as [number, number, number], false] as const;
  const ground = new Ground(plan, place, seed % 97, dry, { dunes, rocky });
  // First the sheet that is drawn: all that follows is set on it.
  const sheet = ground.sheet(side);
  const built = new Built(plan, ground, place, year), growth = new Growth(ground, plan, seed, green, much, /^MAKKA/.test(place) ? 46 : 0, (x, z) => built.covers(x, z)), stage = standing(ground, sun, built.bulks, growth.bulks, built.where.get("gate"), !!plan.court);
  growth.gardens(built.bulks, built.courts);
  growth.dress(stage);
  growth.rest();
  return { plan, ground, sheet, built, growth, stage, rocky, soil };
}
