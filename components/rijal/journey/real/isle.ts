import type { Plan } from "../cityplans";

/**
 * Rock in the sea before two towns. The island of the lighthouse of Alexandria and the way out to it, as plain measures. The land (ground.ts), the water and
 * what is built there all take them from here.
 *
 * Recorded: "a small island amidst water", the sea beating on the foot of the lighthouse, and a way laid over the sea to
 * the shore, 600 cubits long and more, 20 wide and 3 over the water, which high water covers (Ibn al-Shaykh, who measured
 * it about 561). The outline of the rock is not recorded: it is a low broken shelf, as that coast has. Like the town
 * itself, the way is shorter here than it was.
 *
 * `p` runs along the island towards the lighthouse, `q` towards the town, in metres from its middle.
 */

/** Where the water stands in every town, in metres. */
export const LEVEL = -0.62;
/** The lighthouse: where on the rock it stands, and how high over the water its foot is. */
const TOWER: readonly [p: number, q: number, high: number] = [52, -1, 2.5];
/** The way over the sea: its middle line, and its 3 cubits. */
const WAY = { p: -16, high: 1.5 } as const;

const { abs, max, min, hypot, sin } = Math;
/** Two runs into one, and one cut away from another, with a round inner edge. */
const join = (a: number, b: number, k: number) => { const h = max(k - abs(a - b), 0) / k; return max(a, b) + (h * h * k) / 4; };
const less = (a: number, b: number, k: number) => -join(-a, -b, k);
/** A long back that is `r` wide at one end and `s` at the other. */
const back = (p: number, q: number, a: number, b: number, c: number, d: number, r: number, s: number) => { const x = c - a, z = d - b, t = max(0, min(1, ((p - a) * x + (q - b) * z) / (x * x + z * z))); return r + (s - r) * t - hypot(p - a - x * t, q - b - z * t); };
/** Rocks that stand alone in the sea: where, and how wide. */
const ALONE: [p: number, q: number, r: number][] = [[-91, -7, 6.5], [-83, -19, 3.4], [-99, 2, 2.6], [95, -20, 5.6], [89, -29, 3], [101, -9, 2.4], [28, -41, 4.2], [20, -37, 2.2], [-46, -27, 3.6], [-53, -31, 2], [70, 41, 3.4], [63, 44, 2]];

/** How far a place lies within the shore of the rock, in metres; less than 0 in the sea. */
function isle(p: number, q: number): number {
  const u = p + 3.1 * sin(q * 0.11 + 1.3) + 1.3 * sin(q * 0.29 + p * 0.07), v = q + 2.9 * sin(p * 0.093 + 0.6) + 1.5 * sin(p * 0.23 - q * 0.05 + 2);
  let e = join(back(u, v, -66, 4, -12, 1, 11, 15), back(u, v, -12, 1, 42, -3, 15, 19), 8);
  e = join(e, 35 - ((p - TOWER[0]) ** 4 + (q - TOWER[1]) ** 4) ** 0.25, 7);
  e = join(e, 9 - hypot(p - WAY.p, q - 11), 6);
  for (const [a, b, r] of [[9, 25, 11], [-38, -19, 9], [8, -26, 9], [-52, 24, 8]]) e = less(e, hypot(u - a, v - b) - r, 5);
  for (const [a, b, r] of ALONE) e = max(e, r - hypot(u - a, (v - b) * 1.25));
  return e + 0.9 * sin(p * 0.41 + q * 0.23) * sin(q * 0.37 - p * 0.19 + 1) + 0.5 * sin(p * 0.83 - q * 0.5) * sin(q * 0.9 + 2);
}

/** Rock in the sea that belongs to a town: where it lies, how far it goes, and what of it is level. */
export interface Isle {
  x: number; z: number;
  /** How far a place lies within its shore, in metres; less than 0 in the sea. */
  edge(x: number, z: number): number;
  /** 0 to 1: how much of a place was made level, and how high that is over the water. */
  level(x: number, z: number, edge: number): [much: number, high: number];
  /** 0 to 1: how bare it is, so far from its shore. */
  bare(edge: number): number;
}
const ramp = (a: number, b: number, v: number) => { const t = max(0, min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The rock that Tyre stands on, all of it within the wall, with a neck to the land: as the plan has it (tyre, in cityplans.ts). Its broken edge is ours. */
function tyre(x0: number, z0: number): Isle {
  const edge = (x: number, z: number) => {
    const u = x - x0, v = z - z0, a = Math.atan2(v / 86, u / 74), r = hypot(u / 74, v / 86), torn = 3.4 * sin(a * 5 + 1) + 2.2 * sin(a * 11 + 2.4) + 1.3 * sin(a * 23);
    let e = (1 - r) * 78 + torn * ramp(0.7, 0.95, r);
    e = join(e, min(23 + 2.5 * sin(u * 0.11) - abs(v - 2), 112 - u, u), 9);
    for (const [p, q, w] of [[-87, -24, 5], [-92, -12, 2.6], [-84, 34, 4], [-70, 62, 4.6], [-79, 58, 2.2], [-34, -96, 5], [-22, -101, 2.4], [18, 97, 3.6]]) e = max(e, w - hypot(u - p, (v - q) * 1.2));
    return e + 0.9 * sin(u * 0.43 + v * 0.21) * sin(v * 0.39 - u * 0.17 + 1);
  };
  return { x: x0, z: z0, edge, level: (x, z, e) => [max(1 - ramp(0.9, 0.97, hypot((x - x0) / 70, (z - z0) / 82)), ramp(3, 8, e) * ramp(40, 62, x - x0)), 2.4], bare: (e) => ramp(-3, 0.5, e) * (1 - ramp(9, 13, e)) };
}

export function isleOf(plan: Plan, place: string): Isle | null {
  const rock = plan.parts.find((part) => part.piece === "tellstone"), e = rock?.at.elements;
  if (!e) return null;
  const x = e[12] * 200, z = e[14] * 200;
  if (/^SUR_/.test(place)) return tyre(x, z);
  if (!/^ISKANDARIYYA/.test(place)) return null;
  const turn = Math.atan2(-e[2], e[0]), c = Math.cos(turn), s = Math.sin(turn), own = (a: number, b: number): [number, number] => [(a - x) * c - (b - z) * s, (a - x) * s + (b - z) * c];
  return {
    x, z, edge: (a, b) => isle(...own(a, b)), bare: (e) => ramp(-3, 0.5, e),
    // Level where the lighthouse stands, and where people walk to it.
    level: (a, b, edge) => {
      const [p, q] = own(a, b), [tp, tq, high] = TOWER, base = 1 - ramp(25, 31, max(abs(p - tp), abs(q - tq))), walk = 1 - ramp(2.6, 6.5, hypot(p - max(WAY.p, min(tp, p)), q - max(1, min(p < WAY.p + 5 ? 26 : 1, q))));
      return [max(base, walk * 0.9 * ramp(0, 4, edge)), base > walk ? high : WAY.high + (high - WAY.high) * ramp(WAY.p + 6, tp - 28, p)];
    },
  };
}
