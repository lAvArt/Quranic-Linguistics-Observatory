import type * as THREE from "three/webgpu";
import type { Plan } from "../cityplans";
import { Crowd, type Item } from "./crowd";
import type { Bulk, Ground } from "./ground";
import { layered, METRES, REACH, smooth } from "./land";
import { tuft, type Pack } from "./pack";
import { leafStuff, solidStuff, type Above, type Light, type Sheets } from "./stuff";

/**
 * What grows about a town. Green stands together where there is water under the sand: in
 * close groves against the houses and along the rivers, trees over bushes over low growth.
 * The trees of the plan are gathered into them. Between them the land is bare, with a
 * lone bush here and there, stones, dry grass and dead wood.
 */

/** Round bushes of three sizes, a metre, three and five metres wide, each in two shapes and with two kinds of leaves. */
const LEAF = ["olive", "tamarisk"], SMALL = LEAF.flatMap((l) => [`round1-${l}`, `round2-${l}`]), MIDDLE = LEAF.flatMap((l) => [`round3-${l}`, `round4-${l}`]), LARGE = LEAF.flatMap((l) => [`round5-${l}`, `round6-${l}`]);
const TREES = ["acacia", "olive", "tamarisk", "palm"], REEDS = ["reed1", "reed2", "reed3"], GRASS = ["grass1", "grass2", "grass3"], LUMPS = ["rock1", "rock2", "rock3", "rock4", "stone1", "stone2", "stone3", "stone4", "log", "branch1", "branch2"];
/** How large each is at size 1, to its rim. */
const WIDE: Record<string, number> = { round1: 1.4, round2: 1.6, round3: 2.7, round4: 3.1, round5: 4.6, round6: 5.4, acacia: 8, olive: 6, hero: 6, reed1: 0.5, reed2: 0.5, reed3: 0.5, tamarisk: 6, palm: 9, thicket1: 3, thicket2: 2.4, bush1: 2, bush2: 1.4, saltbush1: 1.3, saltbush2: 1, scrub1: 0.8, scrub2: 0.65, rock1: 1.6, rock2: 1.2, rock3: 1.6, rock4: 0.8, log: 1.8, branch1: 0.75, branch2: 0.75 };
const LEAVES: Record<string, string> = { thicket1: "thicket", thicket2: "thicket", bush1: "bush", bush2: "bush", saltbush1: "saltbush", saltbush2: "saltbush", scrub1: "scrub", scrub2: "scrub", acacia: "tamarisk", grass1: "grass", grass2: "grass", grass3: "grass", reed1: "grass", reed2: "grass", reed3: "grass" };
/** The colour the leaves of each lean to, and how much of their own they keep. */
const TINT: Record<string, [number, number, number, number]> = { hero: [0.98, 1.05, 0.9, 0.7], acacia: [1.22, 1.12, 0.74, 0.8], olive: [0.95, 1.0, 0.86, 0.72], tamarisk: [1.06, 1.02, 0.8, 0.8], palm: [0.95, 1.04, 0.8, 0.9], thicket: [0.92, 1, 0.78, 0.85], bush: [1.02, 1.02, 0.82, 0.85], saltbush: [1.05, 1.12, 0.78, 0.25], scrub: [1.15, 1.04, 0.66, 0.45], grass: [1, 1, 1, 1], reed: [0.36, 0.52, 0.28, 1] };

/** `round3-olive` is the shape round3 with leaves of the olive. */
const shapeOf = (kind: string) => kind.split("-")[0], leafOf = (kind: string) => kind.split("-")[1] ?? LEAVES[kind] ?? kind, wideOf = (kind: string) => WIDE[shapeOf(kind)] ?? 0.3;

export interface Stage { x: number; z: number; way: number }

export class Growth {
  readonly where = new Map<string, Item[]>();
  /** Crowns, for the shade on the ground. */
  readonly bulks: Bulk[] = [];
  private seed: number;
  private readonly held = new Map<string, [number, number, number][]>();
  /** The palm leads where the plan plants palms. */
  private readonly lead: string[];
  constructor(private readonly ground: Ground, plan: Plan, seed: number, private readonly green: number, private readonly much: number, private readonly bare = 0) { // `bare`: so far about the middle nothing is put down
    this.seed = seed;
    const { roll } = this, planned = plan.parts.filter((p) => /^(tree\d|palm)$/.test(p.piece)), palms = planned.filter((p) => p.piece === "palm").length > planned.length * 0.4;
    this.lead = palms ? ["palm", "palm", "palm", "tamarisk", "olive"] : ["olive", "tamarisk", "acacia", "olive", "tamarisk"];
    for (const part of planned) {
      const e = part.at.elements, kind = part.piece === "palm" ? "palm" : part.piece === "tree1" ? (roll() < 0.35 ? "acacia" : "olive") : part.piece === "tree2" ? (roll() < 0.6 ? "olive" : "tamarisk") : "tamarisk", size = 0.95 + roll() * 0.5;
      let x = e[12] * METRES + (roll() - 0.5) * 5, z = e[14] * METRES + (roll() - 0.5) * 5;
      if (ground.town(x, z) < 0.2) {
        // It moves to where its neighbours stand.
        let best = this.grove(x, z);
        for (let i = 0, x0 = x, z0 = z; i < 14 && best < 0.75; i++) { const u = x0 + (roll() - 0.5) * 110, v = z0 + (roll() - 0.5) * 110, k = this.grove(u, v); if (k > best) { best = k; x = u; z = v; } }
        if (best < 0.12 && roll() < 0.75) continue;
      }
      if (!this.put(kind, x, z, part.piece === "tree3" ? [size * 0.8, size * 1.3, size * 0.8] : size, 0.5)) continue;
      if (roll() < 0.6) this.put(this.any(SMALL), x + (roll() - 0.5) * 5, z + (roll() - 0.5) * 5, 0.7 + roll() * 0.5, 0.4);
    }
    // The groves themselves, from the tall to the low.
    const step = 3.4 / Math.sqrt(Math.max(0.4, much)), n = Math.floor((REACH * 1.02) / step);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const x = (i + roll() * 0.95) * step, z = (j + roll() * 0.95) * step, thick = this.grove(x, z);
      if (thick < 0.05 || roll() > 0.12 + thick * 1.1) continue;
      const dice = roll(), s = 0.75 + roll() * 0.55;
      if (thick > 0.5) this.put(dice < 0.27 ? this.any(this.lead) : dice < 0.72 ? this.any(LARGE) : this.any(MIDDLE), x, z, dice < 0.27 ? s : [s, s * (0.8 + roll() * 0.4), s], 0.34, undefined, 0.12);
      else this.put(dice < 0.07 ? this.any(this.lead) : dice < 0.2 ? this.any(LARGE) : dice < 0.62 ? this.any(MIDDLE) : this.any(SMALL), x, z, [s * 0.9, s * (0.65 + roll() * 0.4), s * 0.9], 0.36, undefined, 0.08);
      for (let k = 0; k < 2; k++) this.put(roll() < 0.6 ? this.any(SMALL) : this.any(["saltbush1", "saltbush2", "bush2", "thicket2", "scrub1"]), x + (roll() - 0.5) * 7, z + (roll() - 0.5) * 7, 0.7 + roll() * 0.6, 0.4);
      if (roll() < 0.5 * much) this.put(this.any(GRASS), x + (roll() - 0.5) * 8, z + (roll() - 0.5) * 8, 0.8 + roll() * 0.7, 0);
    }
    this.shores();
    // Alone on the open land: one bush or tree with a few low ones about it, and stones.
    for (let i = 0, m = Math.round((26 + 60 * green) * much); i < m; i++) {
      const a = roll() * 6.2832, r = 60 + Math.sqrt(roll()) * (REACH * 1.2 - 60), x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (ground.town(x, z) > 0.08) continue;
      const kind = roll(), s = 0.7 + roll() * 0.5;
      this.put(kind < 0.3 ? this.any(["acacia", "tamarisk", "olive"]) : kind < 0.62 ? this.any(LARGE) : this.any(MIDDLE), x, z, [s, s * 0.9, s], 0.5, undefined, 0.1);
      for (let k = 0; k < 2 + roll() * 6; k++) this.put(roll() < 0.35 ? this.any(MIDDLE) : roll() < 0.6 ? this.any(SMALL) : this.any(["saltbush1", "scrub1", "bush1"]), x + (roll() + roll() - 1) * 11, z + (roll() + roll() - 1) * 11, 0.6 + roll() * 0.5, 0.45, undefined, 0.06);
      if (roll() < 0.6) this.stones(x + (roll() - 0.5) * 14, z + (roll() - 0.5) * 14, 1.2);
    }
    // Where the ground is stony the stones lie close.
    for (let i = 0; i < 1500 * much; i++) { const x = (roll() * 2 - 1) * REACH, z = (roll() * 2 - 1) * REACH, k = ground.stony(x, z); if (roll() < k * 0.55) this.stones(x, z, 0.9); else if (roll() < k * 0.3) this.put(this.any(["scrub1", "scrub2", "saltbush2"]), x, z, 0.7 + roll() * 0.5, 0.4); }
    this.strew(500 * much, 0, 0, REACH, ["scrub1", "scrub2", "scrub2"], 0.6, 1.1, 0.55);
    this.strew(1900 * much, 0, 0, REACH * 0.9, GRASS, 0.7, 1.5, 0.54);
    this.strew(700 * much, 0, 0, REACH * 0.9, ["stone1", "stone2", "stone3", "stone4"], 0.5, 2, 0.55);
    this.strew(90 * much, 0, 0, REACH * 0.8, ["log", "branch1", "branch2"], 0.8, 1.4, 0.4);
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
    by = Math.max(by, shore > -40 ? 0.86 * (1 - smooth(9, 34, -shore)) : 0, 0.12);
    const t = layered(x / 58 + this.start, z / 58 + 31, 2) + (layered(x / 13, z / 13 + this.start, 2) - 0.5) * 0.16, low = 0.86 - by * (0.25 + 0.27 * green);
    return smooth(low, low + 0.11, t) * (1 - smooth(0.12, 0.3, town));
  }
  private get start() { return this.ground.seed; }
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
    const { ground, roll } = this, [sx, sy, sz] = typeof size === "number" ? [size, size, size] : size, wide = wideOf(kind) * sx, tree = TREES.includes(kind), room = wide * clear * (tree ? 0.42 : 0.7);
    if (this.bare && Math.hypot(x, z) < this.bare) return false;
    if (kind.startsWith("reed") ? ground.shore(x, z) > 1.4 : ground.shore(x, z) > -1.6) return false;
    if (!LUMPS.includes(kind) && ground.rock(x, z) > 0.3) return false;
    if (wide > 0.4 && clear > 0 && (ground.trodden(x, z) > 0.4 || (wide > 2 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => ground.trodden(x + a * wide * 0.42, z + b * wide * 0.42) > 0.55)))) return false;
    if (clear > 0 && wide > 0.7) {
      const cell = (a: number, b: number) => `${a},${b}`, i = Math.floor(x / 9), j = Math.floor(z / 9);
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const [u, v, r] of this.held.get(cell(a, b)) ?? []) if (Math.hypot(u - x, v - z) < r + room) return false;
      const list = this.held.get(cell(i, j)) ?? [];
      list.push([x, z, room]); this.held.set(cell(i, j), list);
    }
    const tint = TINT[shapeOf(kind).replace(/\d$/, "")] ?? TINT[leafOf(kind)] ?? [1, 1, 1, 1], light = 0.86 + roll() * 0.26, list = this.where.get(kind) ?? [];
    list.push({ x, y: ground.height(x, z) - low - (tree ? 0.08 : 0.03), z, turn, size: [sx, sy, sz], luck: roll(), tint: [tint[0] * light, tint[1] * light, tint[2] * light, tint[3]] });
    this.where.set(kind, list);
    if (!LUMPS.includes(kind) && wide > 0.9) { ground.shed(x, z, wide * (tree ? 0.5 : 0.75)); this.bulks.push({ x, z, w: wide * 0.3, d: wide * 0.3, turn: 0, top: wide * (kind === "palm" ? 0.5 : 0.7), soft: 0.7 }); }
    return true;
  }
  /** Rocks with their broken pieces about them. */
  stones(x: number, z: number, much: number) {
    const { roll } = this;
    if (this.ground.town(x, z) > 0.1) return;
    for (let i = 0, n = 1 + roll() * 4 * much; i < n; i++) { const a = roll() * 6.2832, d = roll() * 3.6, s = 0.5 + roll() ** 2 * 1.1; this.put(this.any(["rock1", "rock2", "rock3", "rock4"]), x + Math.cos(a) * d, z + Math.sin(a) * d, [s * (0.9 + roll() * 0.4), s * (0.55 + roll() * 0.4), s], 0.5, undefined, s * 0.16); }
    for (let i = 0; i < 12 * much; i++) { const a = roll() * 6.2832, d = 1 + roll() * 5.5; this.put(this.any(["stone1", "stone2", "stone3", "stone4", "rock4"]), x + Math.cos(a) * d, z + Math.sin(a) * d, 0.45 + roll() * 1.1, 0, undefined, 0.02); }
  }
  /** What people plant between their houses: a palm, an olive, a few bushes by a wall, wherever the lanes leave room. */
  gardens(bulks: Bulk[], courts: [number, number, number][]) {
    const { roll, green } = this;
    if (green < 0.05) return;
    // A palm or a small tree in a court, over the walls.
    for (const [x, z, size] of courts) if (roll() < 0.8) { const palm = roll() < 0.55; this.put(palm ? "palm" : this.any(["olive", "olive", "acacia"]), x + (roll() - 0.5), z + (roll() - 0.5), palm ? size * (0.9 + roll() * 0.35) : size * 1.05, 0); if (roll() < 0.6) this.put(this.any(SMALL), x + 1.4, z - 1, 0.5 + roll() * 0.3, 0); }
    const near = new Map<string, Bulk[]>();
    for (const b of bulks) { const r = Math.hypot(b.w, b.d) + 6; for (let i = Math.floor((b.x - r) / 14); i <= Math.floor((b.x + r) / 14); i++) for (let j = Math.floor((b.z - r) / 14); j <= Math.floor((b.z + r) / 14); j++) { const k = `${i},${j}`, list = near.get(k) ?? []; list.push(b); near.set(k, list); } }
    const gap = (x: number, z: number) => { let d = 9; for (const b of near.get(`${Math.floor(x / 14)},${Math.floor(z / 14)}`) ?? []) { const c = Math.cos(b.turn), s = Math.sin(b.turn), dx = x - b.x, dz = z - b.z; d = Math.min(d, Math.max(Math.abs(dx * c - dz * s) - b.w, Math.abs(dx * s + dz * c) - b.d)); } return d; };
    for (let i = 0; i < 9000; i++) {
      const x = (roll() * 2 - 1) * 165, z = (roll() * 2 - 1) * 165;
      if (this.ground.town(x, z) < 0.12) continue;
      const room = gap(x, z);
      if (room < 0.45) continue;
      const thick = layered(x / 34 + 8, z / 34 + 3, 2);
      if (room > 3 && roll() < (thick - 0.36) * 0.9) this.put(this.any(["palm", "olive", "acacia", "palm", "tamarisk"]), x, z, 0.6 + roll() * 0.35, 0.8);
      else if (room < 2.2 && roll() < (thick - 0.36) * 0.75) { const s = 0.6 + roll() * 0.6; this.put(this.any(SMALL), x, z, [s, s * (0.8 + roll() * 0.4), s], 0.5); }
      else if (roll() < 0.05) this.put(this.any(["stone1", "stone2", "stone4", "grass1"]), x, z, 0.4 + roll() * 0.6, 0);
    }
  }
  /** Small things thrown over the land, thick in some places and missing in others. */
  strew(count: number, x0: number, z0: number, reach: number, kinds: string[], from: number, to: number, bare: number) {
    const { roll } = this;
    for (let i = 0; i < count; i++) {
      const x = x0 + (roll() * 2 - 1) * reach, z = z0 + (roll() * 2 - 1) * reach, thick = layered(x / 26 + 5, z / 26 + 11, 3);
      if (roll() > (thick - bare) * 7 || this.ground.town(x, z) > 0.3) continue;
      this.put(this.any(kinds), x, z, from + roll() * (to - from), kinds[0].startsWith("grass") || kinds[0].startsWith("stone") ? 0 : 0.4);
    }
  }
  /** What stands before whoever stands at the edge of the town: a tree to look past, dead wood, stones, grass, and room between them. */
  dress({ x, z, way }: Stage) {
    const { roll } = this, at = (ahead: number, right: number) => [x + Math.cos(way) * ahead - Math.sin(way) * right, z + Math.sin(way) * ahead + Math.cos(way) * right] as const, open = (d: number, side: number) => Math.abs(side) < 1.6 + d * 0.13;
    // Nothing large may stand at one's feet, and no tree in the middle of the view.
    const free = (px: number, pz: number, r: number, more = 0) => { const dx = px - x, dz = pz - z, d = Math.hypot(dx, dz), ahead = dx * Math.cos(way) + dz * Math.sin(way), side = Math.abs(dz * Math.cos(way) - dx * Math.sin(way)); return d > r && !(ahead > 0 && ahead < 70 && side < 3 + more + Math.min(ahead, 34) * 0.16); };
    for (const [kind, list] of this.where) if (TREES.includes(kind) || /^(rock|log|round)/.test(kind)) this.where.set(kind, list.filter((one) => free(one.x, one.z, TREES.includes(kind) ? 10 : 13, TREES.includes(kind) ? 2.6 : 0)));
    for (const [kind, list] of this.where) if (/^(thicket|bush|saltbush|scrub|branch)/.test(kind)) this.where.set(kind, list.filter((one) => { const dx = one.x - x, dz = one.z - z, ahead = dx * Math.cos(way) + dz * Math.sin(way); return Math.hypot(dx, dz) > 4 && (ahead < 0 || ahead > 13 || Math.abs(dz * Math.cos(way) - dx * Math.sin(way)) > 1.5 + ahead * 0.45); }));
    this.bulks.splice(0, this.bulks.length, ...this.bulks.filter((b) => free(b.x, b.z, 10)));
    if (this.green >= 0.05) this.put("hero", ...at(6.4, -4.9), [1.55, 1.45, 1.55], 0, way + 2.2);
    this.put("log", ...at(5.4, 1.5), [0.82, 0.62, 0.8], 0, -way + 1.3, 0.1);
    this.put("log", ...at(8.8, -2.4), [0.62, 0.5, 0.62], 0, -way + 2.0, 0.08);
    if (this.green < 0.05) {
      // A dry valley: thorn trees and saltbush, far between.
      for (const [a, b, k, s] of [[17, -9, "acacia", 0.6], [31, 12, "acacia", 0.7], [9.5, 5.6, "saltbush1", 1], [12, -4.6, "scrub1", 1.1], [15, 6.4, "bush1", 0.7], [7.4, -3.6, "saltbush2", 1], [21, -7, "saltbush1", 1.1], [24, 8, "scrub1", 1.2], [27, -9, "round1-tamarisk", 0.8]] as [number, number, string, number][]) this.put(k, ...at(a, b), s, 0.2, undefined, 0.05);
    } else
    // Low bushes to both sides, larger ones behind them, and trees over these.
    for (const [a, b, k, s] of [[4.7, -3.4, "round1-olive", 0.9], [5.6, -4.2, "bush1", 0.8], [8.4, -5.4, "round3-olive", 0.75], [12.6, -4.6, "round1-tamarisk", 1], [13.6, -6.2, "round3-tamarisk", 0.9], [16, -8.4, "round5-olive", 0.7], [18.6, -5.8, "round2-tamarisk", 1.1], [21, -8.6, "round4-olive", 1], [24, -12, "round6-tamarisk", 0.9], [27.5, -8, "round5-tamarisk", 0.7], [30, -13, "tamarisk", 1.05], [25, -15, "olive", 1.15],
      [9.8, 6.2, "round2-olive", 0.8], [11.8, 4.6, "saltbush1", 1.1], [13.4, 7.6, "round3-olive", 0.8], [16.5, 5.6, "round1-tamarisk", 1.1], [17.5, 9.4, "round5-tamarisk", 0.72], [20.5, 6.6, "round4-tamarisk", 0.8], [22, 11, "olive", 1], [25, 8.6, "round3-tamarisk", 1.1], [28, 12.5, "round6-olive", 0.85], [31, 9, "round5-olive", 0.7], [33, 15, "tamarisk", 1.1],
      [10.4, 3.7, "saltbush2", 1], [14.5, -3.6, "saltbush1", 1], [15.6, 3.3, "bush2", 0.9], [19.5, -3.9, "saltbush2", 1.2], [23, 4.6, "round2-olive", 0.8], [26, -5, "thicket2", 0.9]] as [number, number, string, number][]) this.put(k, ...at(a, b), s, 0.2, undefined, 0.05);
    for (const [a, b, k, s] of [[11, -3, "rock1", 0.9], [12.2, -2.1, "rock4", 1], [9.6, 1.4, "rock3", 0.55], [18, 5.5, "rock2", 1], [17, -7.6, "rock1", 1.3], [5.9, 3.6, "branch1", 1.2], [8.4, 5, "branch2", 1.5], [13.6, 0.8, "rock4", 0.9]] as [number, number, string, number][]) this.put(k, ...at(a, b), [s, s * 0.6, s], 0.2, undefined, s * 0.12);
    for (let i = 0; i < 420; i++) { const d = 2.6 + roll() ** 1.4 * 32, side = (roll() * 2 - 1) * (3 + d * 0.62), [u, v] = at(d, side); if (layered(u / 3.4, v / 3.4, 2) > (open(d, side) ? 0.6 : 0.45)) this.put(this.any(GRASS), u, v, 0.45 + roll() * 0.6, 0); }
    for (let i = 0; i < 160; i++) { const d = 2.4 + roll() ** 1.5 * 24, side = (roll() * 2 - 1) * (3 + d * 0.6); this.put(this.any(["stone1", "stone2", "stone3", "stone4"]), ...at(d, side), 0.12 + roll() ** 3 * 0.9, 0, undefined, 0.01); }
    for (let i = 0; i < (this.green < 0.05 ? 14 : 70); i++) { const d = 9 + roll() * 30, side = (roll() * 2 - 1) * (4 + d * 0.62); if (!open(d, side)) this.put(roll() < 0.55 ? this.any(SMALL) : this.any(["scrub1", "scrub2", "saltbush2", "bush2"]), ...at(d, side), 0.55 + roll() * 0.55, 0.4, undefined, 0.05); }
  }

  private readonly tufts = new Map<string, THREE.BufferGeometry>();
  private grass(kind: string, l: number) {
    const name = kind + l;
    if (!this.tufts.has(name)) { const reed = kind.startsWith("reed"); this.tufts.set(name, tuft((reed ? [90, 34, 12] : [110, 46, 16])[l], (reed ? [0.0036, 0.008, 0.02] : [0.0021, 0.0042, 0.011])[l], +kind.slice(-1) * 7 + 1)); }
    return this.tufts.get(name)!;
  }
  dispose() { for (const shape of this.tufts.values()) shape.dispose(); }

  /** The crowds to draw. Without `near` only the plainer ones are there: they are what comes first. */
  async crowds(light: Light, sheets: Sheets, above: Above, growth: Pack, near: Pack | null): Promise<Crowd[]> {
    const out: Crowd[] = [], leaves = new Map<string, THREE.Material>(), means = sheets.means;
    const [bark, barkN, trunk, trunkN] = await Promise.all([sheets.one("bark"), sheets.one("bark-n", false), sheets.one("trunk"), sheets.one("trunk-n", false)]);
    const wood = solidStuff(light, bark, barkN, means.bark, [0.2, 0.145, 0.1], above, "place", 0.55), stem = solidStuff(light, trunk, trunkN, means.trunk, [0.27, 0.2, 0.135], above, "place", 0.8);
    for (const [kind, items] of this.where) {
      if (LUMPS.includes(kind)) {
        const small = kind.startsWith("stone"), name = small ? "stones" : kind.startsWith("branch") ? "branch" : kind, [map, normals] = await Promise.all([sheets.one(name), sheets.one(`${name}-n`, false)]), base: [number, number, number] = kind === "log" || kind.startsWith("branch") ? [0.21, 0.155, 0.11] : [0.42, 0.29, 0.195];
        const stuff = solidStuff(light, map, normals, means[name], base, above, "uv"), far = growth.get(`${kind}.1`);
        out.push(new Crowd(items, near ? [{ until: small ? 9 : 30, parts: [[near.get(`${kind}.0`), stuff]], most: small ? 400 : 60 }, { until: 1e9, parts: [[far, stuff]] }] : [{ until: 1e9, parts: [[far, stuff]] }], small ? null : [[far, stuff]], wideOf(kind), small ? 130 : 420));
        continue;
      }
      const name = leafOf(kind), shape = shapeOf(kind), tree = TREES.includes(kind), grass = name === "grass", round = shape !== kind, spray = round || (tree && kind !== "palm"), key = spray ? `clump-${name}` : `leaf-${name === "hero" ? "olive" : name}`;
      let leaf = leaves.get(key);
      if (!leaf) leaves.set(key, leaf = leafStuff(light, grass ? null : await sheets.one(key), above, spray ? await sheets.one(`${key}-n`, false) : null));
      const bole = kind === "palm" ? stem : wood, all = (pack: Pack, l: number): [THREE.BufferGeometry, THREE.Material][] => (round ? [[pack.get(`${shape}.${l}.leaves`), leaf!]] : grass ? [[this.grass(kind, l), leaf!]] : [[pack.get(`${kind}.${l}.leaves`), leaf!], [pack.get(`${kind}.${l}.wood`), bole]]), parts = (pack: Pack, l: number) => all(pack, l).filter(([shape]) => shape.index!.count > 0);
      if (kind === "hero") { if (near) out.push(new Crowd(items, [{ until: 1e9, parts: [[near.get("hero.leaves"), leaf], [near.get("hero.wood"), wood]] }], null, 6)); continue; }
      const steps = [{ until: tree ? 150 : round ? 90 : 48, parts: parts(growth, 1), most: tree ? 260 : 420 }, { until: 1e9, parts: parts(growth, 2) }];
      if (near) steps.unshift({ until: tree ? 62 : grass ? 9 : round ? 34 : 15, parts: parts(near, 0), most: tree ? (kind === "palm" ? 24 : 60) : grass ? 500 : round ? 120 : 30 });
      out.push(new Crowd(items, steps, grass ? null : parts(growth, tree ? 1 : 2), wideOf(kind), grass ? (kind.startsWith("reed") ? 520 : 120) : tree || round ? 1700 : 640));
    }
    return out;
  }
}
