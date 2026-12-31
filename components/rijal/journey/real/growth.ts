import type * as THREE from "three/webgpu";
import type { Plan } from "../cityplans";
import { Crowd, type Item } from "./crowd";
import { layered, METRES, REACH, type Bulk, type Ground } from "./ground";
import { tuft, type Pack } from "./pack";
import { leafStuff, solidStuff, type Above, type Light, type Sheets } from "./stuff";

/**
 * What grows about a town. The plan says where its gardens are; about each of its trees
 * stands the small company such a tree keeps, and the open land has its own thickets,
 * dry grass, stones and dead wood, gathered as wind and water gather them.
 */

/** Bushes are the crowns of these trees, let down to the ground. */
const ROUND: Record<string, string> = { round1: "olive", round2: "acacia", round3: "tamarisk" }, BUSH = Object.keys(ROUND);
const TREES = ["acacia", "olive", "tamarisk", "palm"], GRASS = ["grass1", "grass2", "grass3"], LUMPS = ["rock1", "rock2", "rock3", "rock4", "stone1", "stone2", "stone3", "stone4", "log", "branch1", "branch2"];
/** How large each is at size 1, to its rim. */
const WIDE: Record<string, number> = { round1: 8, round2: 9, round3: 6, acacia: 8, olive: 6, tamarisk: 6, palm: 9, thicket1: 3, thicket2: 2.4, bush1: 2, bush2: 1.4, saltbush1: 1.3, saltbush2: 1, scrub1: 0.8, scrub2: 0.65, rock1: 1.6, rock2: 1.2, rock3: 1.6, rock4: 0.8, log: 1.8, branch1: 0.75, branch2: 0.75 };
const LEAVES: Record<string, string> = { round1: "olive", round2: "acacia", round3: "tamarisk", thicket1: "thicket", thicket2: "thicket", bush1: "bush", bush2: "bush", saltbush1: "saltbush", saltbush2: "saltbush", scrub1: "scrub", scrub2: "scrub", grass1: "grass", grass2: "grass", grass3: "grass" };
/** The colour the leaves of each lean to, and how much of their own they keep. */
const TINT: Record<string, [number, number, number, number]> = { round1: [0.86, 0.95, 0.74, 0.6], round2: [0.86, 0.9, 0.66, 0.8], round3: [0.98, 1.02, 0.8, 0.6], acacia: [1.05, 1.02, 0.78, 0.85], olive: [0.98, 1.05, 0.9, 0.7], tamarisk: [1, 1.04, 0.84, 0.8], palm: [0.95, 1.04, 0.8, 0.9], thicket: [0.92, 1, 0.78, 0.85], bush: [1.02, 1.02, 0.82, 0.85], saltbush: [1.05, 1.12, 0.78, 0.25], scrub: [1.15, 1.04, 0.66, 0.45], grass: [1, 1, 1, 1] };

export interface Stage { x: number; z: number; way: number }

export class Growth {
  readonly where = new Map<string, Item[]>();
  /** Crowns, for the shade on the ground. */
  readonly bulks: Bulk[] = [];
  private seed: number;
  private readonly held = new Map<string, [number, number, number][]>();
  constructor(private readonly ground: Ground, plan: Plan, seed: number, green: number, private readonly much: number) {
    this.seed = seed;
    const { roll } = this, planned = plan.parts.filter((p) => /^(tree\d|palm)$/.test(p.piece));
    for (const part of planned) {
      const e = part.at.elements, x = e[12] * METRES + (roll() - 0.5) * 5, z = e[14] * METRES + (roll() - 0.5) * 5, kind = part.piece === "palm" ? "palm" : part.piece === "tree1" ? (roll() < 0.6 ? "acacia" : "olive") : part.piece === "tree2" ? (roll() < 0.65 ? "olive" : "tamarisk") : "tamarisk";
      const town = ground.town(x, z), size = 1 + roll() * 0.5;
      if (!this.put(kind, x, z, part.piece === "tree3" ? [size * 0.8, size * 1.35, size * 0.8] : size, 0.5)) continue;
      if (town > 0.45) { if (roll() < 0.5) this.put(this.any(["bush2", "saltbush1", "scrub1"]), x + (roll() - 0.5) * 5, z + (roll() - 0.5) * 5, 0.8 + roll() * 0.3, 0.8); continue; }
      this.company(x, z, 0.75, kind === "palm");
    }
    // Groves outside the town, long and closed, as they stand where a little water runs under the sand.
    for (let i = 0, n = Math.round((20 + 26 * green) * Math.sqrt(much)); i < n; i++) {
      const a = roll() * 6.2832;
      let r = 40;
      while (r < 210 && ground.town(Math.cos(a) * r, Math.sin(a) * r) > 0.03) r += 4;
      r += 12 + roll() ** 1.5 * 75;
      const x = Math.cos(a) * r, z = Math.sin(a) * r, long = 12 + roll() * 26, thin = 6 + roll() * 7, along = a + Math.PI / 2 + (roll() - 0.5) * 1.2, lead = this.any(["acacia", "olive", "acacia", "tamarisk"]);
      for (let k = 0, m = (long * thin) / 5.5; k < m; k++) {
        const u = (roll() + roll() - 1) * long, v = (roll() + roll() - 1) * thin, px = x + Math.cos(along) * u - Math.sin(along) * v, pz = z + Math.sin(along) * u + Math.cos(along) * v;
        if (ground.town(px, pz) > 0.06) continue;
        this.put(roll() < 0.7 ? lead : this.any(["acacia", "olive", "tamarisk"]), px, pz, 0.8 + roll() * 0.6, 0.42);
        this.company(px, pz, 0.42, false);
      }
      this.stones(x + Math.cos(along) * long * 0.8, z + Math.sin(along) * long * 0.8, 1);
    }
    // Thickets of the open land: few and close together, more where it is green.
    for (let i = 0, n = Math.round((90 + 150 * green) * much); i < n; i++) {
      const a = roll() * 6.2832, r = 70 + Math.sqrt(roll()) * (REACH * 1.25 - 70), x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (ground.town(x, z) > 0.12 || layered(x / 60 + seed, z / 60, 2) < 0.42) continue;
      const big = roll();
      if (big < 0.45 + green * 0.2) { this.put(this.any(["acacia", "tamarisk", "olive", "acacia"]), x, z, 0.75 + roll() * 0.6, 0.5); }
      this.company(x, z, 0.5 + roll() * 0.9, false);
      if (roll() < 0.4) this.stones(x + (roll() - 0.5) * 9, z + (roll() - 0.5) * 9, 1);
    }
    for (let i = 0; i < 95 * much; i++) this.stones((roll() * 2 - 1) * REACH, (roll() * 2 - 1) * REACH, 0.7);
    this.strew(2600 * much, 0, 0, REACH, ["scrub1", "scrub2", "scrub2"], 0.6, 1.1, 0.5);
    this.strew(1500 * much, 0, 0, REACH, BUSH, 0.07, 0.24, 0.5);
    this.strew(3400 * much, 0, 0, REACH * 0.9, GRASS, 0.7, 1.5, 0.52);
    this.strew(1500 * much, 0, 0, REACH * 0.9, ["stone1", "stone2", "stone3", "stone4"], 0.5, 2, 0.55);
    this.strew(90 * much, 0, 0, REACH * 0.8, ["log", "branch1", "branch2"], 0.8, 1.4, 0.4);
  }
  private roll = () => { this.seed = (this.seed + 0x6d2b79f5) | 0; let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  private any = (of: string[]) => of[Math.floor(this.roll() * of.length)];

  /** Sets one down, unless something is there already. `clear` is how much room it asks of its own width. */
  put(kind: string, x: number, z: number, size: number | [number, number, number], clear = 0.5, turn = this.roll() * 6.2832, low = 0): boolean {
    const { ground, roll } = this, [sx, sy, sz] = typeof size === "number" ? [size, size, size] : size, wide = (WIDE[kind] ?? 0.3) * sx, tree = TREES.includes(kind), room = wide * clear * (tree ? 0.42 : 0.7);
    if (ground.wet(x, z) > 0.1 || (ground.trodden(x, z) > 0.4 && wide > 0.4 && clear > 0)) return false;
    if (clear > 0 && wide > 0.7) {
      const cell = (a: number, b: number) => `${a},${b}`, i = Math.floor(x / 9), j = Math.floor(z / 9);
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const [u, v, r] of this.held.get(cell(a, b)) ?? []) if (Math.hypot(u - x, v - z) < r + room) return false;
      const list = this.held.get(cell(i, j)) ?? [];
      list.push([x, z, room]); this.held.set(cell(i, j), list);
    }
    const tint = TINT[kind] ?? TINT[LEAVES[kind] ?? kind] ?? [1, 1, 1, 1], light = 0.86 + roll() * 0.26, list = this.where.get(kind) ?? [];
    list.push({ x, y: ground.height(x, z) - low - (tree ? 0.08 : 0.03), z, turn, size: [sx, sy, sz], luck: roll(), tint: [tint[0] * light, tint[1] * light, tint[2] * light, tint[3]] });
    this.where.set(kind, list);
    if (!LUMPS.includes(kind) && wide > 0.9) { ground.shed(x, z, wide * (tree ? 0.5 : 0.75)); this.bulks.push({ x, z, w: wide * 0.3, d: wide * 0.3, turn: 0, top: wide * (kind === "palm" ? 0.5 : 0.7), soft: 0.7 }); }
    return true;
  }
  /** Shrubs that gather about a place, the large ones inside. */
  company(x: number, z: number, much: number, palms: boolean) {
    const { roll } = this, near = (r: number) => { const a = roll() * 6.2832, d = r * (0.35 + 0.65 * Math.sqrt(roll())); return [x + Math.cos(a) * d, z + Math.sin(a) * d] as const; };
    const bush = (from: number, to: number, flat: number, r: number) => { const s = from + roll() * (to - from); this.put(this.any(BUSH), ...near(r), [s * (0.85 + roll() * 0.3), s * flat, s], 0.42, undefined, 0.1); };
    for (let i = 0; i < (palms ? 2 : 7) * much; i++) bush(0.28, 0.56, 0.9, 7);
    for (let i = 0; i < (palms ? 2 : 9) * much; i++) bush(0.13, 0.28, 0.8, 8.5);
    for (let i = 0; i < 2.4 * much; i++) this.put(this.any(["thicket1", "saltbush1", "bush2"]), ...near(8), 0.75 + roll() * 0.5, 0.6);
    for (let i = 0; i < 9 * much; i++) this.put(this.any(["saltbush2", "scrub1", "scrub2", "saltbush1"]), ...near(9.5), 0.7 + roll() * 0.5, 0.5);
    for (let i = 0; i < 7 * much * this.much; i++) this.put(this.any(GRASS), ...near(10), 0.8 + roll() * 0.7, 0);
  }
  /** Rocks with their broken pieces about them. */
  stones(x: number, z: number, much: number) {
    const { roll } = this;
    if (this.ground.town(x, z) > 0.1) return;
    for (let i = 0, n = 1 + roll() * 4 * much; i < n; i++) { const a = roll() * 6.2832, d = roll() * 3.6, s = 0.5 + roll() ** 2 * 1.1; this.put(this.any(["rock1", "rock2", "rock3", "rock4"]), x + Math.cos(a) * d, z + Math.sin(a) * d, [s * (0.9 + roll() * 0.4), s * (0.55 + roll() * 0.4), s], 0.5, undefined, s * 0.16); }
    for (let i = 0; i < 12 * much; i++) { const a = roll() * 6.2832, d = 1 + roll() * 5.5; this.put(this.any(["stone1", "stone2", "stone3", "stone4", "rock4"]), x + Math.cos(a) * d, z + Math.sin(a) * d, 0.45 + roll() * 1.1, 0, undefined, 0.02); }
  }
  /** What people plant between their houses: a palm, an olive, a few bushes by a wall, wherever the lanes leave room. */
  gardens(bulks: Bulk[]) {
    const { roll } = this, near = new Map<string, Bulk[]>();
    for (const b of bulks) { const r = Math.hypot(b.w, b.d) + 6; for (let i = Math.floor((b.x - r) / 14); i <= Math.floor((b.x + r) / 14); i++) for (let j = Math.floor((b.z - r) / 14); j <= Math.floor((b.z + r) / 14); j++) { const k = `${i},${j}`, list = near.get(k) ?? []; list.push(b); near.set(k, list); } }
    const gap = (x: number, z: number) => { let d = 9; for (const b of near.get(`${Math.floor(x / 14)},${Math.floor(z / 14)}`) ?? []) { const c = Math.cos(b.turn), s = Math.sin(b.turn), dx = x - b.x, dz = z - b.z; d = Math.min(d, Math.max(Math.abs(dx * c - dz * s) - b.w, Math.abs(dx * s + dz * c) - b.d)); } return d; };
    for (let i = 0; i < 9000; i++) {
      const x = (roll() * 2 - 1) * 165, z = (roll() * 2 - 1) * 165;
      if (this.ground.town(x, z) < 0.12) continue;
      const room = gap(x, z);
      if (room < 0.45) continue;
      const thick = layered(x / 34 + 8, z / 34 + 3, 2);
      if (room > 3 && roll() < (thick - 0.36) * 0.9) this.put(this.any(["palm", "olive", "acacia", "palm", "tamarisk"]), x, z, 0.6 + roll() * 0.35, 0.8);
      else if (room < 2.2 && roll() < (thick - 0.36) * 0.75) { const s = 0.1 + roll() * 0.2; this.put(this.any(BUSH), x, z, [s, s * (0.8 + roll() * 0.4), s], 0.5); }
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
    const free = (px: number, pz: number, r: number) => { const dx = px - x, dz = pz - z, d = Math.hypot(dx, dz), ahead = dx * Math.cos(way) + dz * Math.sin(way), side = Math.abs(dz * Math.cos(way) - dx * Math.sin(way)); return d > r && !(ahead > 0 && ahead < 30 && side < 3 + ahead * 0.16); };
    for (const [kind, list] of this.where) if (TREES.includes(kind) || /^(rock|log|round)/.test(kind)) this.where.set(kind, list.filter((one) => free(one.x, one.z, TREES.includes(kind) ? 10 : 13)));
    for (const [kind, list] of this.where) if (/^(thicket|bush|saltbush|scrub|branch)/.test(kind)) this.where.set(kind, list.filter((one) => { const dx = one.x - x, dz = one.z - z, ahead = dx * Math.cos(way) + dz * Math.sin(way); return Math.hypot(dx, dz) > 4 && (ahead < 0 || ahead > 13 || Math.abs(dz * Math.cos(way) - dx * Math.sin(way)) > 1.5 + ahead * 0.45); }));
    this.bulks.splice(0, this.bulks.length, ...this.bulks.filter((b) => free(b.x, b.z, 10)));
    this.put("olive", ...at(6.4, -4.9), [1.55, 1.45, 1.55], 0, way + 2.2);
    this.put("log", ...at(5.4, 1.5), [0.82, 0.62, 0.8], 0, -way + 1.3, 0.1);
    this.put("log", ...at(8.8, -2.4), [0.62, 0.5, 0.62], 0, -way + 2.0, 0.08);
    for (const [a, b, k, s] of [[13, -4.4, "round1", 0.3], [16, -7.5, "round2", 0.36], [19, -5.2, "round1", 0.26], [23, -9, "round3", 0.5], [27, -6, "round1", 0.42], [12.4, 5.6, "round1", 0.24], [15, 7.6, "round3", 0.34], [18.5, 5.4, "round2", 0.24], [22, 8.2, "round1", 0.42], [26, 6.4, "round3", 0.4], [30, 11, "round2", 0.5], [31, -11, "round1", 0.5], [9.8, 6.4, "round3", 0.2], [8.2, -5.6, "round1", 0.2], [4.6, -3.3, "bush2", 0.9], [5.6, -4.1, "bush1", 0.8], [10.5, 5.6, "bush1", 0.9], [12, 4.4, "saltbush1", 1.1], [14.5, 7.4, "thicket2", 0.9], [12.5, -4.6, "saltbush1", 1.2], [15.5, -6.2, "bush2", 1.1], [17, 3.4, "saltbush2", 1.2], [9.4, 3.9, "saltbush2", 1], [19, -3.6, "bush2", 1], [16, -9, "thicket1", 0.9], [21, 9.5, "acacia", 0.85], [24, 6, "thicket1", 1]] as [number, number, string, number][]) this.put(k, ...at(a, b), s, 0.3);
    for (const [a, b, k, s] of [[11, -3, "rock1", 0.9], [12.2, -2.1, "rock4", 1], [9.6, 1.4, "rock3", 0.55], [18, 5.5, "rock2", 1], [17, -7.6, "rock1", 1.3], [5.9, 3.6, "branch1", 1.2], [8.4, 5, "branch2", 1.5], [13.6, 0.8, "rock4", 0.9]] as [number, number, string, number][]) this.put(k, ...at(a, b), [s, s * 0.6, s], 0.2, undefined, s * 0.12);
    for (let i = 0; i < 420; i++) { const d = 2.6 + roll() ** 1.4 * 32, side = (roll() * 2 - 1) * (3 + d * 0.62), [u, v] = at(d, side); if (layered(u / 3.4, v / 3.4, 2) > (open(d, side) ? 0.6 : 0.45)) this.put(this.any(GRASS), u, v, 0.45 + roll() * 0.6, 0); }
    for (let i = 0; i < 160; i++) { const d = 2.4 + roll() ** 1.5 * 24, side = (roll() * 2 - 1) * (3 + d * 0.6); this.put(this.any(["stone1", "stone2", "stone3", "stone4"]), ...at(d, side), 0.12 + roll() ** 3 * 0.9, 0, undefined, 0.01); }
    for (let i = 0; i < 90; i++) { const d = 7 + roll() * 30, side = (roll() * 2 - 1) * (4 + d * 0.62); if (!open(d, side)) { const s = 0.09 + roll() ** 2 * 0.26; if (roll() < 0.6) this.put(this.any(BUSH), ...at(d, side), [s, s * 0.85, s], 0.4, undefined, 0.05); else this.put(this.any(["scrub1", "scrub2", "saltbush2", "bush2"]), ...at(d, side), 0.7 + roll() * 0.5, 0.4); } }
  }

  private readonly tufts = new Map<string, THREE.BufferGeometry>();
  private grass(kind: string, l: number) {
    const name = kind + l;
    if (!this.tufts.has(name)) this.tufts.set(name, tuft([110, 46, 16][l], [0.0021, 0.0042, 0.011][l], +kind.slice(-1) * 7 + 1));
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
        out.push(new Crowd(items, near ? [{ until: small ? 9 : 30, parts: [[near.get(`${kind}.0`), stuff]], most: small ? 400 : 60 }, { until: 1e9, parts: [[far, stuff]] }] : [{ until: 1e9, parts: [[far, stuff]] }], small ? null : [[far, stuff]], WIDE[kind] ?? 0.3, small ? 130 : 420));
        continue;
      }
      const name = LEAVES[kind] ?? kind, tree = TREES.includes(kind), grass = name === "grass";
      let leaf = leaves.get(name);
      if (!leaf) leaves.set(name, leaf = leafStuff(light, grass ? null : await sheets.one(`leaf-${name}`), above));
      const bole = kind === "palm" ? stem : wood, round = ROUND[kind], parts = (pack: Pack, l: number): [THREE.BufferGeometry, THREE.Material][] => round ? [[pack.bush(round, l), leaf!]] : grass ? [[this.grass(kind, l), leaf!]] : [[pack.get(`${kind}.${l}.leaves`), leaf!], [pack.get(`${kind}.${l}.wood`), bole]];
      const steps = [{ until: tree ? 95 : 48, parts: parts(growth, 1), most: tree ? 160 : 260 }, { until: 1e9, parts: parts(growth, 2) }];
      if (near) steps.unshift({ until: tree ? 55 : grass ? 9 : 15, parts: parts(near, 0), most: tree ? 24 : grass ? 500 : 30 });
      out.push(new Crowd(items, steps, grass ? null : parts(growth, tree ? 1 : 2), WIDE[kind] ?? 0.6, grass ? 120 : tree ? 900 : 480));
    }
    return out;
  }
}
