import type { Plan } from "../cityplans";

/**
 * The island of the lighthouse of Alexandria and the way out to it, as plain measures. The land (ground.ts), the water and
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
export const TOWER: readonly [p: number, q: number, high: number] = [52, -1, 2.5];
/** The way over the sea: its middle line, half of its 20 cubits, its 3 cubits, and where it ends on the rock. */
export const WAY = { p: -16, half: 4.9, high: 1.5, from: 3 } as const;

const { abs, max, min, hypot, sin } = Math;
/** Two runs into one, and one cut away from another, with a round inner edge. */
const join = (a: number, b: number, k: number) => { const h = max(k - abs(a - b), 0) / k; return max(a, b) + (h * h * k) / 4; };
const less = (a: number, b: number, k: number) => -join(-a, -b, k);
/** A long back that is `r` wide at one end and `s` at the other. */
const back = (p: number, q: number, a: number, b: number, c: number, d: number, r: number, s: number) => { const x = c - a, z = d - b, t = max(0, min(1, ((p - a) * x + (q - b) * z) / (x * x + z * z))); return r + (s - r) * t - hypot(p - a - x * t, q - b - z * t); };
/** Rocks that stand alone in the sea: where, and how wide. */
const ALONE: [p: number, q: number, r: number][] = [[-91, -7, 6.5], [-83, -19, 3.4], [-99, 2, 2.6], [95, -20, 5.6], [89, -29, 3], [101, -9, 2.4], [28, -41, 4.2], [20, -37, 2.2], [-46, -27, 3.6], [-53, -31, 2], [70, 41, 3.4], [63, 44, 2]];

/** How far a place lies within the shore of the rock, in metres; less than 0 in the sea. */
export function isle(p: number, q: number): number {
  const u = p + 3.1 * sin(q * 0.11 + 1.3) + 1.3 * sin(q * 0.29 + p * 0.07), v = q + 2.9 * sin(p * 0.093 + 0.6) + 1.5 * sin(p * 0.23 - q * 0.05 + 2);
  let e = join(back(u, v, -66, 4, -12, 1, 11, 15), back(u, v, -12, 1, 42, -3, 15, 19), 8);
  e = join(e, 35 - ((p - TOWER[0]) ** 4 + (q - TOWER[1]) ** 4) ** 0.25, 7);
  e = join(e, 9 - hypot(p - WAY.p, q - 11), 6);
  for (const [a, b, r] of [[9, 25, 11], [-38, -19, 9], [8, -26, 9], [-52, 24, 8]]) e = less(e, hypot(u - a, v - b) - r, 5);
  for (const [a, b, r] of ALONE) e = max(e, r - hypot(u - a, (v - b) * 1.25));
  return e + 0.9 * sin(p * 0.41 + q * 0.23) * sin(q * 0.37 - p * 0.19 + 1) + 0.5 * sin(p * 0.83 - q * 0.5) * sin(q * 0.9 + 2);
}

/** Where the island lies in a town that has it: its middle in metres and its turn. */
export interface Isle { x: number; z: number; turn: number; /** From a place in the town to one on the island. */ own(x: number, z: number): [p: number, q: number] }
export function isleOf(plan: Plan, place: string): Isle | null {
  if (!/^ISKANDARIYYA/.test(place)) return null;
  const rock = plan.parts.find((part) => part.piece === "tellstone");
  if (!rock) return null;
  const e = rock.at.elements, x = e[12] * 200, z = e[14] * 200, turn = Math.atan2(-e[2], e[0]), c = Math.cos(turn), s = Math.sin(turn);
  return { x, z, turn, own: (a, b) => [(a - x) * c - (b - z) * s, (a - x) * s + (b - z) * c] };
}
