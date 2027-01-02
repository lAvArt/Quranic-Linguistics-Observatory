import type { Plan } from "../cityplans";
import type { Bulk, Ground } from "./ground";
import { layered, METRES, REACH, smooth } from "./land";
import { type Herd, type Item, packed, type Part } from "./shape";
import { blur, read } from "./water";

/**
 * What grows about a town. Green stands together where there is water under the sand: in
 * close groves against the houses and along the rivers, trees over bushes over low growth.
 * The trees of the plan are gathered into them. Beyond, it follows the land: bushes keep to
 * the dry washes and the hollows, stones lie about the outcrop they broke from and roll
 * downhill, grass stands at the skirts of bushes and roads, dead wood under trees. Between
 * them the sand is bare.
 */

/** Bushes of a metre, of two and of more than three metres. The first of each list are green, the last half dry. */
const SMALL = ["dome1", "dome3", "low1", "dome1", "brush1", "low1", "dry1"], MIDDLE = ["dome2", "pillow1", "dome2", "open1", "pillow1", "dry2"], LARGE = ["open2", "pillow2", "open3"], LOW = ["low1", "mat1", "dome3", "gold1", "scrub1", "mat1", "scrub2"];
const TREES = ["acacia", "olive", "orchard", "tamarisk", "palm", "sidr"], REEDS = ["reed1", "reed2", "reed3"], GRASS = ["grass1", "grass2", "grass3", "straw1"], LUMPS = ["rock1", "rock2", "rock3", "rock4", "stone1", "stone2", "stone3", "stone4", "log", "branch1", "branch2"];
/** Those that were grown from a trunk or a root, with twigs: scripts/rijal/real/grow.mjs. They share one picture. */
const GROWN = /^(hero|dome|low|open|dry|pillow|mat|brush|gold|straw|olive|orchard|tamarisk|acacia|sidr)/;
/** How large each is at size 1, to its rim. */
const WIDE: Record<string, number> = { dome1: 1.3, dome2: 2.2, dome3: 1.2, low1: 2, open1: 2.1, open2: 3.3, open3: 3.6, dry1: 1.4, dry2: 1.8, pillow1: 1.9, pillow2: 3, mat1: 2.8, brush1: 1.5, gold1: 1.2, straw1: 0.5, sidr: 5.4, acacia: 7.6, olive: 5.2, orchard: 5.1, tamarisk: 4.9, hero: 6, reed1: 0.5, reed2: 0.5, reed3: 0.5, palm: 7, scrub1: 0.8, scrub2: 0.65, rock1: 1.6, rock2: 1.2, rock3: 1.6, rock4: 0.8, log: 1.8, branch1: 0.75, branch2: 0.75 };
const LEAVES: Record<string, string> = { scrub1: "scrub", scrub2: "scrub", grass1: "grass", grass2: "grass", grass3: "grass", reed1: "grass", reed2: "grass", reed3: "grass" };
/** The colour the leaves of each lean to, and how much of their own they keep. */
const TINT: Record<string, [number, number, number, number]> = { hero: [0.9, 0.94, 0.8, 0.85], palm: [0.78, 0.86, 0.72, 0.8], scrub: [0.82, 0.78, 0.55, 0.4], grass: [1, 1, 1, 1], reed: [0.36, 0.52, 0.28, 1], dry: [1.08, 0.92, 0.62, 0.9], gold: [1.02, 0.84, 0.5, 0.8], straw: [0.98, 0.83, 0.53, 0.75] };
/** The greens of what was grown: fresh, grey, yellow, deep, and burnt by the sun. */
const GREENS: [number, number, number, number][] = [[0.94, 1.04, 0.84, 0.9], [1.08, 1.07, 0.88, 0.66], [1.18, 1.12, 0.78, 0.85], [0.74, 0.85, 0.8, 0.9], [1.2, 1.04, 0.86, 0.7]];
const leafOf = (kind: string) => (GROWN.test(kind) ? "twigs" : LEAVES[kind] ?? kind), wideOf = (kind: string) => WIDE[kind] ?? 0.3;

/** What a thing touches the ground with at size 1: half its length to each side, in metres. */
const FOOTING: Record<string, [number, number]> = { rock1: [1.35, 0.62], rock2: [0.76, 0.98], rock3: [0.9, 0.9], rock4: [0.66, 0.36], stone1: [0.14, 0.13], stone2: [0.14, 0.1], stone3: [0.14, 0.1], stone4: [0.14, 0.1], log: [1.55, 0.3], branch1: [0.08, 0.62], branch2: [0.08, 0.62] };
/** How far things lean with a slope: stones lie on it, cushions nearly, what has a trunk stands upright. */
const leans = (kind: string) => (LUMPS.includes(kind) ? 1 : TREES.includes(kind) || /^(hero|reed)/.test(kind) ? 0.08 : /^open/.test(kind) ? 0.35 : GRASS.includes(kind) ? 0.6 : 0.85);

export interface Stage { x: number; z: number; way: number }
/** One that was set down, and how deep it sits in the ground. */
interface Laid extends Item { low: number }
/** The net of the land that the plants look at: how many cells to a side, and how far it goes. */
const NET = 180, WIDTH = 360;

export class Growth {
  readonly where = new Map<string, Laid[]>();
  /** Crowns, for the shade on the ground. */
  readonly bulks: Bulk[] = [];
  private seed: number;
  private readonly held = new Map<string, [number, number, number][]>();
  /** The palm leads where the plan plants palms. */
  private readonly lead: string[];
  constructor(private readonly ground: Ground, plan: Plan, seed: number, private readonly green: number, private readonly much: number, private readonly bare = 0, private readonly within: (x: number, z: number) => boolean = () => false) { // `bare`: so far about the middle nothing is put down
    this.seed = seed;
    this.survey();
    const { roll } = this, planned = plan.parts.filter((p) => /^(tree\d|palm)$/.test(p.piece)), palms = planned.filter((p) => p.piece === "palm").length > planned.length * 0.4;
    this.lead = palms ? ["palm", "palm", "palm", "tamarisk", "olive"] : ["olive", "tamarisk", "orchard", "acacia", "olive", "orchard"];
    for (const part of planned) {
      const e = part.at.elements, kind = part.piece === "palm" ? "palm" : part.piece === "tree1" ? (roll() < 0.35 ? "acacia" : "olive") : part.piece === "tree2" ? (roll() < 0.6 ? "orchard" : "tamarisk") : "tamarisk", size = 0.95 + roll() * 0.5;
      let x = e[12] * METRES + (roll() - 0.5) * 5, z = e[14] * METRES + (roll() - 0.5) * 5;
      if (ground.town(x, z) < 0.2) {
        // It moves to where its neighbours stand.
        let best = this.grove(x, z);
        for (let i = 0, x0 = x, z0 = z; i < 14 && best < 0.75; i++) { const u = x0 + (roll() - 0.5) * 110, v = z0 + (roll() - 0.5) * 110, k = this.grove(u, v); if (k > best) { best = k; x = u; z = v; } }
        if (best < 0.12 && roll() < 0.75) continue;
      }
      if (!this.put(kind, x, z, part.piece === "tree3" ? [size * 0.85, size * 1.2, size * 0.85] : size, 0.85)) continue;
      this.skirt(x, z, wideOf(kind) * size);
    }
    // The groves themselves, from the tall to the low.
    const step = 3.4 / Math.sqrt(Math.max(0.4, much)), n = Math.floor((REACH * 1.02) / step);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const x = (i + roll() * 0.95) * step, z = (j + roll() * 0.95) * step, thick = this.grove(x, z);
      if (thick < 0.05 || roll() > 0.12 + thick * 1.1) continue;
      const dice = roll(), s = 0.95 + roll() * 0.6;
      // The crowns stand apart, each its own, with low growth and dry grass between them.
      if (thick > 0.5) this.put(dice < 0.5 ? this.any(this.lead) : dice < 0.8 ? this.any(LARGE) : this.any(MIDDLE), x, z, dice < 0.5 ? s : [s, s * (0.8 + roll() * 0.4), s], 0.82, undefined, 0.04);
      else this.put(dice < 0.12 ? this.any(this.lead) : dice < 0.3 ? this.any(LARGE) : dice < 0.7 ? this.any(MIDDLE) : this.any(SMALL), x, z, [s * 0.95, s * (0.75 + roll() * 0.4), s * 0.95], 0.75, undefined, 0.03);
      // A few of one kind close together make a carpet, where single ones would be dots.
      for (let k = 0, low = roll() < 0.5 ? "low1" : this.any(LOW), u = x + (roll() - 0.5) * 5, v = z + (roll() - 0.5) * 5; k < 4; k++) this.put(roll() < 0.7 ? low : this.any(SMALL), u + (roll() - 0.5) * 3.4, v + (roll() - 0.5) * 3.4, 0.95 + roll() * 0.8, 0.28);
      if (roll() < 0.5 * much) this.put(this.any(GRASS), x + (roll() - 0.5) * 8, z + (roll() - 0.5) * 8, 0.8 + roll() * 0.7, 0);
    }
    this.shores();
    this.open();
  }
  /** 0 to 1: how thick the green stands at a place. */
  private grove(x: number, z: number): number {
    const { ground, green } = this, town = ground.town(x, z);
    if (town > 0.3 || green < 0.02) return 0;
    const shore = ground.shore(x, z);
    if (shore > -3) return 0;
    // Close to the houses, or to the water.
    let by = town > 0.015 ? 1 : 0;
    if (!by) for (const r of [14, 30, 52, 80]) { let near = false; for (let a = 0; a < 8 && !near; a++) near = ground.town(x + Math.cos(a * 0.7854) * r, z + Math.sin(a * 0.7854) * r) > 0.05; if (near) { by = r === 14 ? 0.95 : r === 30 ? 0.8 : r === 52 ? 0.5 : 0.25; break; } }
    by = Math.max(by, shore > -40 ? 0.86 * (1 - smooth(9, 34, -shore)) : 0, 0.12, this.damp(x, z) * 0.62);
    const t = layered(x / 58 + this.start, z / 58 + 31, 2) + (layered(x / 13, z / 13 + this.start, 2) - 0.5) * 0.16, low = 0.86 - by * (0.25 + 0.27 * green);
    return smooth(low, low + 0.11, t) * (1 - smooth(0.12, 0.3, town));
  }
  private get start() { return this.ground.seed; }

  /** How far each place lies under the land about it, and how steep it is. */
  private readonly hollow = new Float32Array(NET * NET);
  private readonly steep = new Float32Array(NET * NET);
  private survey() {
    const n = NET, cell = (2 * WIDTH) / n, high = new Float32Array(n * n), { hollow, steep } = this;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) high[j * n + i] = this.ground.surface((i + 0.5) * cell - WIDTH, (j + 0.5) * cell - WIDTH);
    const broad = blur(high.slice(), n, 6), at = (i: number, j: number) => high[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { hollow[j * n + i] = broad[j * n + i] - high[j * n + i]; steep[j * n + i] = Math.hypot(at(i + 1, j) - at(i - 1, j), at(i, j + 1) - at(i, j - 1)) / (2 * cell); }
  }
  private of(field: Float32Array, x: number, z: number) { return Math.abs(x) >= WIDTH || Math.abs(z) >= WIDTH ? 0 : read(field, NET, WIDTH, x, z); }
  /** 0 to 1: a dry wash, where water runs once a year: a winding band some metres wide. */
  private wash(x: number, z: number) { return (1 - smooth(0.012, 0.045, Math.abs(layered(x / 150 + this.start * 1.7, z / 150 + 3, 2) - 0.5))) * (1 - smooth(0.02, 0.15, this.ground.town(x, z))); }
  /** 0 to 1: how much water the sand keeps: in washes and hollows, not on the backs of dunes. */
  private damp(x: number, z: number) { const hollow = this.of(this.hollow, x, z); return Math.max(0, Math.min(1, this.wash(x, z) * 0.85 + smooth(0.25, 1.6, hollow) * 0.55 - smooth(0.3, 1.5, -hollow) * 0.6)); }
  /** A number about 0, mostly small, now and then large. */
  private spread() { const { roll } = this; return (roll() + roll() + roll() - 1.5) * 1.25; }
  /** The way the ground falls at a place, and how much. */
  private falls(x: number, z: number): [number, number] { const { surface } = this.ground, e = 3; return [(surface(x - e, z) - surface(x + e, z)) / (2 * e), (surface(x, z - e) - surface(x, z + e)) / (2 * e)]; }

  /** The open land: groups of bushes where the sand is damp, outcrops, grass, and much that stays bare. */
  private open() {
    const { roll, ground, green, much } = this, groups: [number, number, number][] = [], lone = (x: number, z: number, r: number) => !groups.some(([u, v, w]) => Math.hypot(u - x, v - z) < r + w), any = (from: number) => { const a = roll() * 6.2832, r = from + Math.sqrt(roll()) * (REACH * 1.2 - from); return [Math.cos(a) * r, Math.sin(a) * r] as const; };
    // Of many places the better ones are taken.
    const pick = (tries: number, from: number, good: (x: number, z: number) => number) => { let best: readonly [number, number] | null = null, most = 0.02; for (let i = 0; i < tries; i++) { const [x, z] = any(from); if (ground.town(x, z) > 0.06) continue; const v = good(x, z) * (0.7 + roll() * 0.6); if (v > most) { most = v; best = [x, z]; } } return best; };
    const keeps = (x: number, z: number) => (0.1 + this.damp(x, z)) * (1 - smooth(0.25, 0.5, this.of(this.steep, x, z))) * (1 - ground.trodden(x, z));
    for (let i = 0, n = Math.round((16 + 46 * green) * (0.5 + 0.5 * much)); i < n; i++) {
      const at = pick(6, 60, keeps); if (!at) continue;
      const big = roll() ** 1.6, r = 3 + big * 9; if (!lone(...at, r + 5)) continue;
      groups.push([...at, r]); this.group(...at, r, big);
    }
    // Rock comes up in few places and is strewn about them.
    const bony = (x: number, z: number) => 0.06 + ground.stony(x, z) * 0.9 + ground.rock(x, z) * 0.7 + this.wash(x, z) * 0.2 + smooth(0.12, 0.4, this.of(this.steep, x, z)) * 0.25;
    for (let i = 0, n = Math.round(74 * much + 8); i < n; i++) { const at = pick(5, 50, bony); if (at && lone(...at, 1)) this.outcrop(...at, roll() ** 1.8); }
    for (let i = 0; i < 700 * much; i++) { const x = (roll() * 2 - 1) * REACH, z = (roll() * 2 - 1) * REACH; if (roll() < Math.max(ground.stony(x, z), ground.rock(x, z) * 0.6) * 0.5) this.rubble(x, z, 2 + roll() * 3, 4 + roll() * 9, 0.9); }
    // The rock in the sea is strewn with what the waves broke from it, most of all along its edge.
    const { reef } = ground;
    if (reef) for (let i = 0; i < 260; i++) { const x = reef.x + (roll() * 2 - 1) * 110, z = reef.z + (roll() * 2 - 1) * 110, e = ground.onReef(x, z); if (e < -1.6 || ground.rock(x, z) < 0.3 || e > 9 || ground.trodden(x, z) > 0.2 || roll() > (e < 3 ? 0.9 : 0.25)) continue; if (roll() < 0.5) this.outcrop(x, z, roll() ** 2 * 0.5); else this.rubble(x, z, 2, 6, 2.2); }
    // Dry grass in drifts: in the washes, on stony ground and along the roads, where nobody treads.
    for (let i = 0; i < 620 * much; i++) {
      const x = (roll() * 2 - 1) * REACH, z = (roll() * 2 - 1) * REACH, path = ground.trodden(x, z), side = smooth(0.02, 0.12, path) * (1 - smooth(0.2, 0.4, path));
      if (ground.town(x, z) > 0.25 || roll() > Math.max(this.wash(x, z) * 0.8, ground.stony(x, z) * 0.45, side * 0.7, this.damp(x, z) * 0.5, 0.05)) continue;
      const r = 1.2 + roll() * 3;
      for (let k = 0, n = 3 + roll() * 9; k < n; k++) this.put(this.any(GRASS), x + this.spread() * r, z + this.spread() * r, 0.6 + roll() ** 1.5 * 0.9, 0);
      // Stones that were thrown off the road lie along it.
      if (side > 0.4 && roll() < 0.7) this.rubble(x, z, 1.4, 3 + roll() * 4, 0.8);
    }
    // What the last flood left in the washes.
    for (let i = 0; i < 260 * much; i++) { const [x, z] = any(40); if (roll() > this.wash(x, z)) continue; if (roll() < 0.3) this.put(roll() < 0.3 ? "log" : this.any(["branch1", "branch2"]), x, z, 0.7 + roll() * 0.5, 0.4, undefined, 0.05); this.rubble(x, z, 2.5, 5 + roll() * 8, 1); if (roll() < 0.35 * green + 0.1) this.put(this.any(LOW), x + this.spread() * 2, z + this.spread() * 2, 0.6 + roll() * 0.6, 0.45, undefined, 0.04); }
  }
  /** What grows in the shade of a tree, close about its foot. */
  private skirt(x: number, z: number, wide: number) {
    const { roll } = this, at = (near: number, far: number) => { const a = roll() * 6.2832, d = wide * (near + roll() * far); return [x + Math.cos(a) * d, z + Math.sin(a) * d] as const; };
    for (let k = 0, n = 1 + roll() * 4; k < n; k++) this.put(roll() < 0.5 ? this.any(SMALL) : this.any(LOW), ...at(0.1, 0.3), 0.55 + roll() * 0.6, 0.35, undefined, 0.04);
    for (let k = 0, n = roll() * 7; k < n; k++) this.put(this.any(GRASS), ...at(0.05, 0.4), 0.6 + roll() * 0.7, 0);
  }
  /** Bushes that grew from one another: the oldest in the middle, the young ones about it, longer down the wind than across. */
  private group(x: number, z: number, r: number, big: number) {
    const { roll, green } = this, tree = big > 0.45 && roll() < 0.35 + green * 0.4, at = (far: number) => { const u = this.spread() * far * 1.35, v = this.spread() * far * 0.75; return [x + u * 0.82 - v * 0.57, z + u * 0.57 + v * 0.82] as const; };
    const s = 0.8 + roll() * 0.5;
    this.put(tree ? this.any(["acacia", "tamarisk", "olive", "orchard", "acacia"]) : big > 0.25 ? this.any(LARGE) : this.any(MIDDLE), x, z, [s, s * (0.85 + roll() * 0.25), s], 0.5, undefined, 0.06);
    if (big > 0.6 && roll() < 0.6) this.put(roll() < 0.4 ? this.any(["tamarisk", "olive"]) : this.any(LARGE), ...at(r * 0.7), s * 0.85, 0.6, undefined, 0.06);
    for (let k = 0, n = 2 + big * 7; k < n; k++) { const q = 0.65 + roll() * 0.5; this.put(this.any(MIDDLE), ...at(r * 0.62), [q, q * (0.8 + roll() * 0.35), q], 0.5, undefined, 0.05); }
    for (let k = 0, n = 5 + big * 22; k < n; k++) this.put(roll() < 0.62 ? this.any(SMALL) : this.any(LOW), ...at(r), 0.45 + roll() ** 1.4 * 0.75, 0.42, undefined, 0.04);
    for (let k = 0, n = 6 + big * 20; k < n; k++) this.put(this.any(GRASS), ...at(r * 1.15), 0.55 + roll() * 0.7, 0);
    if (tree && roll() < 0.6) this.put(this.any(["log", "branch1", "branch2", "branch2"]), ...at(r * 0.6), 0.7 + roll() * 0.4, 0.3, undefined, 0.05);
    if (roll() < 0.4) this.rubble(...at(r * 0.7), 1.5, 5, 1);
  }
  /** Rock that comes out of the ground: the large ones deep in it, their pieces about them, smaller the further they went, most of them downhill. */
  private outcrop(x: number, z: number, big: number) {
    const { roll } = this, [fx, fz] = this.falls(x, z), turn = roll() * 6.2832, n = 1 + Math.floor(big * 3.4 + roll());
    for (let i = 0; i < n; i++) { const d = i ? 1.1 + roll() * 1.8 : 0, a = turn + (i % 2) * Math.PI + this.spread() * 0.6, s = (0.55 + big * 0.95) * (i ? 0.45 + roll() * 0.5 : 1); this.put(this.any(["rock1", "rock2", "rock3"]), x + Math.cos(a) * d * (0.6 + big), z + Math.sin(a) * d * (0.6 + big), [s * (0.9 + roll() * 0.3), s * (0.6 + roll() * 0.35), s * (0.9 + roll() * 0.3)], i ? 0.25 : 0.5, turn + this.spread() * 0.5, s * (0.2 + roll() * 0.16)); }
    for (let i = 0, m = 3 + big * 8; i < m; i++) { const a = roll() * 6.2832, d = (0.9 + roll() ** 1.6 * 4) * (0.7 + big), s = 0.25 + roll() ** 2 * 0.55; this.put(this.any(["rock4", "rock4", "rock2", "rock3"]), x + Math.cos(a) * d + fx * d * 3, z + Math.sin(a) * d + fz * d * 3, [s, s * (0.6 + roll() * 0.4), s], 0.12, undefined, s * 0.15); }
    for (let i = 0, m = 5 + big * 14; i < m; i++) { const s = 1.5 + roll() ** 2 * 2.6; this.put(this.any(["stone1", "stone2", "stone3", "stone4"]), x + fx * 3 + this.spread() * (1.8 + big * 2.6), z + fz * 3 + this.spread() * (1.8 + big * 2.6), [s, s * (0.7 + roll() * 0.4), s], 0, undefined, s * 0.035); }
    this.ground.shed(x, z, 1.6 + big * 3.2);
    this.rubble(x + fx * 4, z + fz * 4, 1.6 + big * 2.4, 12 + big * 26, 1.3);
    // In their shade something grows.
    if (this.green >= 0.05) for (let i = 0; i < 1 + big * 4; i++) { const a = roll() * 6.2832, d = 1.2 + big * 1.6 + roll() * 0.8; this.put(roll() < 0.5 ? this.any(SMALL) : this.any(LOW), x + Math.cos(a) * d, z + Math.sin(a) * d, 0.5 + roll() * 0.5, 0.3, undefined, 0.04); }
    for (let i = 0; i < 3 + big * 6; i++) { const a = roll() * 6.2832, d = 0.9 + big + roll() * 1.4; this.put(this.any(GRASS), x + Math.cos(a) * d, z + Math.sin(a) * d, 0.5 + roll() * 0.6, 0); }
  }
  /** Small stones about a place, thinning out. */
  private rubble(x: number, z: number, r: number, count: number, size: number) {
    const { roll } = this; if (this.ground.town(x, z) > 0.25) return;
    for (let i = 0; i < count; i++) this.put(this.any(["stone1", "stone2", "stone3", "stone4"]), x + this.spread() * r, z + this.spread() * r, size * (0.3 + roll() ** 2.4 * 1.5), 0, undefined, 0.02);
  }
  /** Reeds stand in the shallows, and some way up the bank come bushes and trees that drink from it. */
  private shores() {
    const { roll, ground, green } = this;
    for (const { x, z, nx, nz, half, small } of ground.banks) for (const side of [-1, 1]) {
      const thick = layered(x / 34 + side * 9, z / 34 + 4, 2), at = (d: number) => [x + nx * side * (half + d) + (roll() - 0.5) * 3, z + nz * side * (half + d) + (roll() - 0.5) * 3] as const;
      if (half < 0.5 || ground.town(...at(4)) > 0.25) continue;
      if (thick > 0.4) for (let k = 0; k < (small ? 1.2 : 3.4) * this.much; k++) { const tall = (small ? 2.6 : 4.2) + roll() * 2.4; this.put(this.any(REEDS), ...at(-0.9 + roll() * (small ? 1.2 : 2.4)), [2.6 + roll() * 1.8, tall, 2.6 + roll() * 1.8], 0); }
      if (roll() < (thick - 0.3) * (0.5 + green)) this.put(roll() < 0.55 ? this.any(MIDDLE) : this.any(SMALL), ...at(2.6 + roll() * 5), 0.7 + roll() * 0.6, 0.4);
      if (roll() < (thick - 0.36) * (small ? 0.28 : 0.45) * (0.5 + green)) this.put(this.any(this.lead), ...at(4.5 + roll() * 12), 0.85 + roll() * 0.45, 0.45);
    }
  }
  private roll = () => { this.seed = (this.seed + 0x6d2b79f5) | 0; let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  private any = (of: string[]) => of[Math.floor(this.roll() * of.length)];

  /** Sets one down, unless something is there already. `clear` is how much room it asks of its own width. */
  put(kind: string, x: number, z: number, size: number | [number, number, number], clear = 0.5, turn = this.roll() * 6.2832, low = 0): boolean {
    if (this.within(x, z)) return false;
    const { ground, roll } = this, [sx, sy, sz] = typeof size === "number" ? [size, size, size] : size, wide = wideOf(kind) * sx, tree = TREES.includes(kind), room = wide * clear * (tree ? 0.42 : 0.7);
    if (this.bare && Math.hypot(x, z) < this.bare) return false;
    if (kind.startsWith("reed") ? ground.shore(x, z) > 1.4 : ground.shore(x, z) > (LUMPS.includes(kind) && ground.onReef(x, z) > -2.5 ? 2.2 : -1.6)) return false;
    if (!LUMPS.includes(kind) && (ground.rock(x, z) > 0.3 || this.of(this.steep, x, z) > 0.62)) return false;
    if (wide > 0.4 && clear > 0 && (ground.trodden(x, z) > 0.4 || (wide > 2 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => ground.trodden(x + a * wide * 0.42, z + b * wide * 0.42) > 0.55)))) return false;
    if (clear > 0 && wide > 0.7) {
      const cell = (a: number, b: number) => `${a},${b}`, i = Math.floor(x / 9), j = Math.floor(z / 9);
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const [u, v, r] of this.held.get(cell(a, b)) ?? []) if (Math.hypot(u - x, v - z) < r + room) return false;
      const list = this.held.get(cell(i, j)) ?? [];
      list.push([x, z, room]); this.held.set(cell(i, j), list);
    }
    // Neighbours are often of one green, and now and then one is not.
    const green = GREENS[Math.floor((layered(x / 21, z / 21 + 40, 2) * 1.7 + roll() * 0.9) * GREENS.length) % GREENS.length], tint = TINT[kind.replace(/\d$/, "")] ?? (GROWN.test(kind) ? green : TINT[leafOf(kind)]) ?? [1, 1, 1, 1], light = 0.84 + roll() * 0.3, list = this.where.get(kind) ?? [];
    list.push({ x, y: 0, z, low: low + (tree ? 0.08 : 0.03), turn, size: [sx, sy, sz], luck: roll(), tint: [tint[0] * light, tint[1] * light, tint[2] * light, tint[3]] });
    this.where.set(kind, list);
    if (!LUMPS.includes(kind) && wide > 0.9) { ground.shed(x, z, wide * (tree ? 0.5 : 0.75)); this.bulks.push({ x, z, w: wide * 0.3, d: wide * 0.3, turn: 0, top: wide * (kind === "palm" ? 0.5 : 0.7), soft: 0.7 }); }
    return true;
  }
  /** Lays everything on the ground as it is drawn: each leans with the slope as far as its kind does, and goes down until no part of its foot is in the air. */
  rest() {
    const { surface } = this.ground;
    for (const [kind, items] of this.where) {
      const own = FOOTING[kind], trunk = TREES.includes(kind) || kind === "hero", r = trunk ? 0.34 : wideOf(kind) * 0.3, share = leans(kind);
      for (const one of items) {
        const [sx, , sz] = one.size, a = (own?.[0] ?? r) * sx, b = (own?.[1] ?? r) * sz, c = Math.cos(one.turn), s = Math.sin(one.turn), { x, z } = one, mid = surface(x, z);
        const e = surface(x + a * c, z - a * s), w = surface(x - a * c, z + a * s), f = surface(x + b * s, z + b * c), g = surface(x - b * s, z - b * c);
        // The slope along its own two sides, and how it takes it over.
        let u = ((e - w) / (2 * a)) * share, v = ((f - g) / (2 * b)) * share; const much = Math.hypot(u, v); if (much > 0.8) { u *= 0.8 / much; v *= 0.8 / much; }
        const gx = u * c + v * s, gz = v * c - u * s, l = Math.hypot(gx, 1, gz), low = Math.min(mid, e - u * a, w + u * a, f - v * b, g + v * b);
        one.lie = [-gx / l, -gz / l];
        // A bush has a skirt that hides a little of the slope.
        one.y = (own || trunk ? low : Math.max(low, mid - 0.14 * Math.min(1.6, sx * wideOf(kind)))) - one.low;
      }
    }
  }
  /** What people plant between their houses: a palm, an olive, a few bushes by a wall, wherever the lanes leave room. */
  gardens(bulks: Bulk[], courts: [number, number, number][]) {
    const { roll, green } = this;
    if (green < 0.05) return;
    // A palm or a small tree in a court, over the walls.
    for (const [x, z, size] of courts) if (roll() < 0.8) { const palm = roll() < 0.55; this.put(palm ? "palm" : this.any(["olive", "orchard"]), x + (roll() - 0.5), z + (roll() - 0.5), palm ? size * (0.9 + roll() * 0.35) : size * 1.05, 0); if (roll() < 0.6) this.put(this.any(SMALL), x + 1.4, z - 1, 0.5 + roll() * 0.3, 0); }
    const near = new Map<string, Bulk[]>();
    for (const b of bulks) { const r = Math.hypot(b.w, b.d) + 6; for (let i = Math.floor((b.x - r) / 14); i <= Math.floor((b.x + r) / 14); i++) for (let j = Math.floor((b.z - r) / 14); j <= Math.floor((b.z + r) / 14); j++) { const k = `${i},${j}`, list = near.get(k) ?? []; list.push(b); near.set(k, list); } }
    const gap = (x: number, z: number) => { let d = 9; for (const b of near.get(`${Math.floor(x / 14)},${Math.floor(z / 14)}`) ?? []) { const c = Math.cos(b.turn), s = Math.sin(b.turn), dx = x - b.x, dz = z - b.z; d = Math.min(d, Math.max(Math.abs(dx * c - dz * s) - b.w, Math.abs(dx * s + dz * c) - b.d)); } return d; };
    for (let i = 0; i < 9000; i++) {
      const x = (roll() * 2 - 1) * 165, z = (roll() * 2 - 1) * 165;
      if (this.ground.town(x, z) < 0.12) continue;
      const room = gap(x, z);
      if (room < 0.45) continue;
      const thick = layered(x / 34 + 8, z / 34 + 3, 2);
      if (room > 3 && roll() < (thick - 0.36) * 0.9) this.put(this.any(["palm", "olive", "orchard", "palm", "tamarisk"]), x, z, 0.6 + roll() * 0.35, 0.8);
      else if (room < 2.2 && roll() < (thick - 0.36) * 0.75) { const s = 0.6 + roll() * 0.6; this.put(this.any(SMALL), x, z, [s, s * (0.8 + roll() * 0.4), s], 0.5); }
      else if (roll() < 0.05) this.put(this.any(["stone1", "stone2", "stone4", "grass1"]), x, z, 0.4 + roll() * 0.6, 0);
    }
  }
  /** What stands before whoever stands at the edge of the town: a tree to look past, dead wood, stones, grass, and room between them. */
  dress({ x, z, way }: Stage) {
    const { roll } = this, hand = this.start % 2 ? 1 : -1, at = (ahead: number, side: number) => { const right = side * hand; return [x + Math.cos(way) * ahead - Math.sin(way) * right, z + Math.sin(way) * ahead + Math.cos(way) * right] as const; }, open = (d: number, side: number) => Math.abs(side) < 1.6 + d * 0.13;
    // In a lane between houses there is room for grass and small stones only.
    const inside = this.ground.town(x, z) > 0.1, put = (...one: Parameters<Growth["put"]>) => (inside && wideOf(one[0]) > 0.4 ? false : this.put(...one));
    // Nothing large may stand at one's feet, and no tree in the middle of the view.
    const free = (px: number, pz: number, r: number, more = 0) => { const dx = px - x, dz = pz - z, d = Math.hypot(dx, dz), ahead = dx * Math.cos(way) + dz * Math.sin(way), side = Math.abs(dz * Math.cos(way) - dx * Math.sin(way)); return d > r && !(ahead > 0 && ahead < 70 && side < 3 + more + Math.min(ahead, 34) * 0.16); };
    for (const [kind, list] of this.where) if (TREES.includes(kind) || /^(rock|log|open|pillow|dome2|dry2)/.test(kind)) this.where.set(kind, list.filter((one) => free(one.x, one.z, TREES.includes(kind) ? 10 : 13, TREES.includes(kind) ? 2.6 : 0)));
    for (const [kind, list] of this.where) if (/^(dome|low|dry|mat|brush|gold|scrub|branch)/.test(kind)) this.where.set(kind, list.filter((one) => { const dx = one.x - x, dz = one.z - z, ahead = dx * Math.cos(way) + dz * Math.sin(way); return Math.hypot(dx, dz) > 4 && (ahead < 0 || ahead > 13 || Math.abs(dz * Math.cos(way) - dx * Math.sin(way)) > 1.5 + ahead * 0.45); }));
    this.bulks.splice(0, this.bulks.length, ...this.bulks.filter((b) => free(b.x, b.z, 10)));
    if (this.green >= 0.05) put("hero", ...at(6.4, -4.9), [1.55, 1.45, 1.55], 0, way + 2.2);
    put("log", ...at(5.4, 1.5), [0.82, 0.62, 0.8], 0, -way + 1.3, 0.1);
    put("log", ...at(8.8, -2.4), [0.62, 0.5, 0.62], 0, -way + 2.0, 0.08);
    if (this.green < 0.05) {
      // A dry valley: thorn trees and saltbush, far between.
      for (const [a, b, k, s] of [[17, -9, "acacia", 0.6], [31, 12, "acacia", 0.7], [9.5, 5.6, "low1", 1], [12, -4.6, "scrub1", 1.1], [15, 6.4, "dry2", 0.7], [7.4, -3.6, "low1", 1], [21, -7, "low1", 1.1], [24, 8, "scrub1", 1.2], [27, -9, "dry1", 1]] as [number, number, string, number][]) put(k, ...at(a, b), s, 0.2, undefined, 0.05);
    } else
    // Low bushes to both sides, larger ones behind them, and trees over these.
    for (const [a, b, k, s] of [[4.9, -3.3, "dome1", 0.8], [6.1, -4.4, "dry1", 0.9], [8.6, -5.6, "open1", 0.95], [10.4, -4.2, "low1", 0.9], [12.8, -5.4, "dome2", 0.85], [14.8, -7.6, "open3", 0.8], [18.6, -6, "dry2", 1], [21, -9, "open2", 1], [24, -13, "orchard", 0.95], [27.5, -8.6, "open3", 0.95], [32, -14, "tamarisk", 1.05], [26, -18, "olive", 1.1],
      [8.8, 5.2, "low1", 0.9], [10.6, 6.6, "open1", 1], [12.6, 5, "dome3", 1.1], [14.4, 8.4, "open2", 0.85], [16.8, 6, "dome2", 0.85], [19.5, 10.4, "open3", 0.95], [21.5, 7.2, "dry2", 1], [24, 13.5, "orchard", 1], [27, 9.4, "open1", 1.15], [30, 12.6, "open2", 1.05], [35, 17, "tamarisk", 1.1],
      [10.8, 3.5, "low1", 0.9], [14.5, -3.6, "low1", 0.9], [15.6, 3.3, "dry1", 0.8], [19.5, -4.1, "dome3", 1.1], [23, 4.8, "dome1", 1], [26, -5, "low1", 1]] as [number, number, string, number][]) put(k, ...at(a, b), s, 0.2, undefined, 0.02);
    for (const [a, b, k, s] of [[11, -3, "rock1", 0.9], [12.2, -2.1, "rock4", 1], [9.6, 1.4, "rock3", 0.55], [18, 5.5, "rock2", 1], [17, -7.6, "rock1", 1.3], [5.9, 3.6, "branch1", 1.2], [8.4, 5, "branch2", 1.5], [13.6, 0.8, "rock4", 0.9]] as [number, number, string, number][]) put(k, ...at(a, b), [s, s * 0.6, s], 0.2, undefined, s * 0.12);
    for (let i = 0; i < 420; i++) { const d = 2.6 + roll() ** 1.4 * 32, side = (roll() * 2 - 1) * (3 + d * 0.62), [u, v] = at(d, side); if (layered(u / 3.4, v / 3.4, 2) > (open(d, side) ? 0.6 : 0.45)) put(this.any(GRASS), u, v, 0.45 + roll() * 0.6, 0); }
    for (let i = 0; i < 160; i++) { const d = 2.4 + roll() ** 1.5 * 24, side = (roll() * 2 - 1) * (3 + d * 0.6); put(this.any(["stone1", "stone2", "stone3", "stone4"]), ...at(d, side), 0.12 + roll() ** 3 * 0.9, 0, undefined, 0.01); }
    for (let i = 0; i < (this.green < 0.05 ? 14 : 70); i++) { const d = 9 + roll() * 30, side = (roll() * 2 - 1) * (4 + d * 0.62); if (!open(d, side)) put(roll() < 0.55 ? this.any(SMALL) : this.any(["scrub1", "scrub2", "dome3", "dry1"]), ...at(d, side), 0.55 + roll() * 0.55, 0.4, undefined, 0.05); }
  }

  /** All of it as it is drawn, the tall first. Without `near` only the plainer ones are there: they are what comes first. `full`: whether a shape has anything in it. */
  herds(full: (shape: string) => boolean, near: boolean): Herd[] {
    const out: Herd[] = [], order = (kind: string) => (TREES.includes(kind) ? 0 : LUMPS.includes(kind) ? 2 : leafOf(kind) === "grass" ? 3 : 1);
    for (const [kind, items] of [...this.where].sort(([a], [b]) => order(a) - order(b))) {
      if (!items.length) continue;
      if (LUMPS.includes(kind)) {
        const small = kind.startsWith("stone"), stuff = `lump/${small ? "stones" : kind.startsWith("branch") ? "branch" : kind}`, far: Part[] = [[`${kind}.1`, stuff]];
        out.push({ items: packed(items), steps: near ? [{ until: small ? 9 : 30, parts: [[`${kind}.0`, stuff]], most: small ? 400 : 60 }, { until: 1e9, parts: far }] : [{ until: 1e9, parts: far }], shade: small ? null : far, radius: wideOf(kind), gone: small ? 210 : 420 });
        continue;
      }
      const name = leafOf(kind), tree = TREES.includes(kind), grass = name === "grass", grown = name === "twigs", leaf = `leaf/${grown ? name : grass ? "" : `leaf-${name}`}`, bole = kind === "palm" ? "trunk" : "bark";
      const parts = (l: number): Part[] => (grass ? [[`${kind}.${l}`, leaf]] : ([[`${kind}.${l}.leaves`, leaf], [`${kind}.${l}.wood`, bole]] as Part[]).filter(([shape]) => full(shape)));
      if (kind === "hero") { if (near) out.push({ items: packed(items), steps: [{ until: 1e9, parts: [["hero.leaves", leaf], ["hero.wood", bole]] }], shade: null, radius: 6 }); continue; }
      const steps: Herd["steps"] = [{ until: tree ? 150 : grown ? 80 : 48, parts: parts(1), most: tree ? 260 : 420 }, { until: 1e9, parts: parts(2) }];
      if (near) steps.unshift({ until: tree ? 62 : grass ? 9 : grown ? 44 : 15, parts: parts(0), most: tree ? (kind === "palm" ? 24 : 60) : grass ? 500 : grown ? 130 : 30 });
      out.push({ items: packed(items), steps, shade: grass ? null : tree ? [...parts(1).filter(([shape]) => shape.endsWith("leaves")), ...parts(2).filter(([shape]) => shape.endsWith("wood"))] : parts(2), radius: wideOf(kind), gone: grass ? (kind.startsWith("reed") ? 520 : 120) : tree || grown ? 1700 : 640 });
    }
    return out;
  }
}

/** How many blades a tuft of grass or a reed has, and how thick they are: close by, further off, from afar. */
export function blades(shape: string): [blades: number, thick: number, seed: number] | null {
  const [, kind, seed, l] = /^(grass|reed)(\d)\.(\d)$/.exec(shape) ?? [];
  if (!kind) return null;
  const reed = kind === "reed";
  return [(reed ? [90, 34, 12] : [110, 46, 16])[+l], (reed ? [0.0036, 0.008, 0.02] : [0.0021, 0.0042, 0.011])[+l], +seed * 7 + 1];
}
