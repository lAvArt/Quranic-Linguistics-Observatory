import * as THREE from "three";
import shores from "@/lib/rijal/shores.json";

/**
 * A plan of its own for each city whose form is recorded, by place and by year, and a
 * family of plans for the towns of each region. What is recorded, for which years and by
 * whom is in lib/rijal/cities.json; the houses and lanes are a pattern from a seeded dice.
 * In a plan x runs east and z south, and rivers lie where the map beneath has them.
 */

type Spot = [x: number, z: number];
type Free = (x: number, z: number) => boolean;
type Homes = [piece: string, share: number][];
export interface Part { piece: string; at: THREE.Matrix4; tint: string }
/** Heights of real ground about a town, row by row from the north-west, in units of the scene. */
export interface Hills { side: number; z: Float32Array }
/** How far they go to each side. */
export const HILL_REACH = 1.1;
export interface Stream { points: Spot[]; wide: number; ends: boolean }

const UP = new THREE.Vector3(0, 1, 0), TAU = Math.PI * 2;
export const PLASTER = ["#ffffff", "#fcf8f1", "#f7f1e7", "#fffcf6", "#f3eadd", "#efe5d8"];
// Colours of building stuff. All are laid over a pale plaster, so they stay quiet.
const PALE = ["#ffffff", "#fdfcf8", "#f8f6f0", "#fffefb", "#f3f1ea"], MUD = ["#f6ebd9", "#f1e4cf", "#ecdcc4", "#f8efe0", "#e8d8c0"], BUFF = ["#f9ecd6", "#f3e3c8", "#eedbbd", "#fbf1df", "#f0dfc4"];
const LIME = ["#ffffff", "#fefdf9", "#fbf8f0", "#f7f2e7"], CLAY = ["#f3e2cc", "#eed9bf", "#e9d1b4", "#f6e8d5"], ROSE = ["#f6ddcb", "#f0d2bd", "#ecc9b1", "#f8e4d5"], GREY = ["#f1efea", "#e6e4df", "#dcdad4", "#f6f4ef", "#ebe8e1"];

const COURTS: Homes = [["house1", 4], ["house2", 3], ["house3", 3], ["house5", 3], ["house6", 3]];
const STONE: Homes = [["house4", 5], ["house1", 3], ["house2", 3], ["house6", 2]], FLAT: Homes = [["house1", 5], ["house6", 5], ["house3", 4], ["house2", 2]], TALL: Homes = [["house5", 5], ["house2", 4], ["house1", 3], ["house6", 2]];
const DOMED: Homes = [["house4", 3], ["house3", 4], ["house1", 3], ["house6", 3]], WEST: Homes = [["house10", 7], ["house1", 1], ["house3", 2]], MISR: Homes = [["house9", 5], ["house5", 3], ["house1", 2]], SANA: Homes = [["house7", 5], ["house8", 4], ["house1", 1]];

const PALMS = ["palm", "palm", "palm", "tree2"], ORCHARD = ["tree1", "tree2", "tree1", "tree3"], OLIVES = ["tree2"], POPLARS = ["tree3", "tree1", "tree2", "tree3"];

/** How far a place is from a line of points. */
function off(line: Spot[], x: number, z: number, closed = false): number {
  let best = Infinity;
  for (let i = closed ? 0 : 1; i < line.length; i++) {
    const [ax, az] = line[(i + line.length - 1) % line.length], [bx, bz] = line[i], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
function within(ring: Spot[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}
/** Inside a wall and clear of it. */
const inner = (ring: Spot[], clear = 0.045): Free => (x, z) => within(ring, x, z) && off(ring, x, z, true) > clear;
const clear = (x0: number, z0: number, r: number): Free => (x, z) => Math.hypot(x - x0, z - z0) > r;
/** Outside a rectangle that may be turned. */
const beyond = (x0: number, z0: number, w: number, d: number, turn = 0): Free => {
  const c = Math.cos(turn), s = Math.sin(turn);
  return (x, z) => { const u = x - x0, v = z - z0; return Math.abs(u * c - v * s) > w / 2 || Math.abs(u * s + v * c) > d / 2; };
};
const all = (...some: Free[]): Free => (x, z) => some.every((free) => free(x, z));
const box = (x0: number, z0: number, x1: number, z1: number): Spot[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

interface Quarters { size?: number; streets?: number[]; straight?: boolean; turn?: number; reach?: number; green?: number; at?: Spot; homes?: Homes; tones?: string[]; tall?: number; loose?: number; trees?: string[]; y?: number }
interface Wall { high?: number; thick?: number; gates?: Spot[]; every?: number; open?: boolean; tones?: string[]; y?: number; tower?: number }

export class Plan {
  readonly parts: Part[] = [];
  /** Where houses stand, for the soft shade on the ground between them. */
  readonly shade: [x: number, z: number, r: number, built: boolean][] = [];
  readonly streams: Stream[] = [];
  /** A paved court: its middle and how far it goes. */
  court: [x: number, z: number, r: number] | null = null;
  /** The colour of the ground in the lanes. */
  soil = "#efe8da";
  tones = PLASTER;
  homes = COURTS;
  kinds = ORCHARD;
  private readonly phase: number[];
  private readonly water: Spot[][] = [];
  private readonly mask: string | undefined;
  constructor(readonly roll: () => number, place: string, readonly hills?: Hills) {
    this.phase = Array.from({ length: 6 }, () => roll() * TAU);
    this.mask = (shores as Record<string, string>)[place];
  }
  /** The rivers of the map, without the town's own streams. */
  get rivers(): Spot[][] { return this.water.slice(0, this.water.length - this.streams.length); }
  /** Whether the shores about this town were read from the map. */
  get charted() { return this.mask !== undefined; }

  /** The height of the ground. */
  lie(x: number, z: number): number {
    if (!this.hills) return 0;
    const { side, z: high } = this.hills, u = ((x / HILL_REACH + 1) / 2) * (side - 1), v = ((z / HILL_REACH + 1) / 2) * (side - 1), i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= side - 1 || j >= side - 1) return 0;
    const a = u - i, b = v - j, k = j * side + i;
    return (high[k] * (1 - a) + high[k + 1] * a) * (1 - b) + (high[k + side] * (1 - a) + high[k + side + 1] * a) * b;
  }
  /** How far the ground falls across a house. */
  steep(x: number, z: number): number {
    if (!this.hills) return 0;
    const d = 0.03;
    return Math.max(Math.abs(this.lie(x + d, z) - this.lie(x - d, z)), Math.abs(this.lie(x, z + d) - this.lie(x, z - d)));
  }

  put(piece: string, x: number, z: number, size: number | [number, number, number], turn = 0, tint = piece.startsWith("tell") ? this.soil : "#ffffff", y = 0) {
    const [w, h, d] = typeof size === "number" ? [size, size, size] : size;
    this.parts.push({ piece, tint, at: new THREE.Matrix4().compose(new THREE.Vector3(x, y + this.lie(x, z), z), new THREE.Quaternion().setFromAxisAngle(UP, turn), new THREE.Vector3(w, h, d)) });
    if (y < 0.01 && !/tell|porch|bridge|boats/.test(piece)) this.shade.push([x, z, Math.max(w, d) * 0.62, !/tree|palm/.test(piece)]);
  }

  /** The edge of a town that grew: never quite round. */
  edge = (a: number, r: number, uneven: number) => r * (1 + uneven * (0.5 * Math.sin(a * 2 + this.phase[0]) + 0.32 * Math.sin(a * 3 + this.phase[1]) + 0.2 * Math.sin(a * 5 + this.phase[2])));
  ring(x: number, z: number, rx: number, rz = rx, uneven = 0, corners = 28): Spot[] {
    return Array.from({ length: corners }, (_, i) => { const a = (i / corners) * TAU, k = this.edge(a, 1, uneven); return [x + Math.cos(a) * rx * k, z + Math.sin(a) * rz * k]; });
  }

  /** A river of the map: nothing stands on it. */
  river(points: Spot[]) { this.water.push(points); }
  /** Water too small for the map, drawn by the town itself. A single point is a round basin. */
  stream(points: Spot[], wide = 0.026, ends = true) { this.streams.push({ points, wide, ends }); this.water.push(points); }
  /** Water by the map, or by a stream of the town. */
  wet(x: number, z: number, room = 0.045): boolean {
    if (this.mask) for (const [dx, dz] of [[0, 0], [room, 0], [-room, 0], [0, room], [0, -room]]) {
      const i = Math.floor((x + dx) / 0.05 + 22), j = Math.floor((z + dz) / 0.05 + 22);
      if (i >= 0 && j >= 0 && i < 44 && j < 44 && (parseInt(this.mask[j * 11 + (i >> 2)], 16) >> (3 - (i & 3))) & 1) return true;
    }
    return this.water.some((line, i) => off(line, x, z) < room + (i < this.water.length - this.streams.length ? 0.03 : 0.004));
  }

  tree(x: number, z: number, size: number, kinds = this.kinds, y = 0) {
    this.put(kinds[Math.floor(this.roll() * kinds.length)], x, z, size * (0.8 + this.roll() * 0.45), this.roll() * TAU, this.roll() < 0.5 ? "#ffffff" : "#f3eedd", y);
  }

  /** Close quarters: houses wall to wall along lanes that bend, with a few wider streets to the gates. */
  quarters(inside: Free, o: Quarters = {}) {
    const { size = 0.05, streets = [], straight = false, reach = 1.1, green = 0.05, at: [x0, z0] = [0, 0], homes = this.homes, tones = this.tones, tall = 1, loose = 0.04, trees = this.kinds, y = 0 } = o;
    const gap = size * 1.18, [p, q, r, s] = this.phase, cos = Math.cos(o.turn ?? 0), sin = Math.sin(o.turn ?? 0), sum = homes.reduce((n, [, share]) => n + share, 0), n = Math.ceil(reach / gap);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      // Every fourth row is a lane.
      let u = i * gap + Math.floor(i / 4) * gap * 0.42, v = j * gap + Math.floor(j / 3) * gap * 0.42, turn = o.turn ?? 0;
      if (!straight) {
        const du = 0.07 * Math.sin(v * 4.2 + p) + 0.035 * Math.sin(v * 9 + q), dv = 0.07 * Math.sin(u * 3.8 + r) + 0.035 * Math.sin(u * 8 + s);
        turn += Math.atan(0.27 * Math.cos(u * 3.8 + r));
        u += du; v += dv;
      }
      const x = x0 + u * cos + v * sin, z = z0 - u * sin + v * cos;
      if (!inside(x, z) || this.wet(x, z) || this.steep(x, z) > size * 0.42) continue;
      const a = Math.atan2(v, u), far = Math.hypot(u, v);
      if (streets.some((way) => Math.cos(a - way) > 0 && Math.abs(Math.sin(a - way + (straight ? 0 : 0.12 * Math.sin(far * 7 + p)))) * far < size * 0.55)) continue;
      const roll = this.roll();
      if (roll < green) { this.tree(x, z, size * 1.7, trees, y); continue; }
      if (roll < green + loose) continue;
      let k = this.roll() * sum, piece = homes[0][0];
      for (const [name, share] of homes) { piece = name; if ((k -= share) < 0) break; }
      const wide = size * (0.9 + this.roll() * 0.22) * (piece === "house3" ? 1.05 : 1) * (piece === "house10" ? 0.9 : 1);
      this.put(piece, x + (this.roll() - 0.5) * size * 0.12, z + (this.roll() - 0.5) * size * 0.12, [wide, wide * (0.85 + this.roll() * 0.5) * tall, wide], turn + Math.floor(this.roll() * 4) * (Math.PI / 2), tones[Math.floor(this.roll() * tones.length)], y);
    }
  }

  /** A wall along a line of points, with towers and gates. The line runs so that the town is on its right hand. */
  wall(line: Spot[], o: Wall = {}) {
    const { high = 0.055, thick = 0.042, gates = [], every = 0.12, open = false, tones = ["#ffffff"], y = 0, tower = 0.036 } = o, tint = tones[0];
    const near = (x: number, z: number, room: number) => gates.some(([gx, gz]) => Math.hypot(x - gx, z - gz) < room);
    let since = every / 2;
    for (let i = 0; i < line.length - (open ? 1 : 0); i++) {
      const [ax, az] = line[i], [bx, bz] = line[(i + 1) % line.length], long = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.round(long / 0.07)), turn = Math.atan2(bx - ax, bz - az) - Math.PI / 2;
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        if (this.wet(x, z, 0.01) || near(x, z, 0.05)) continue;
        this.put("wall", x, z, [(long / steps) * 1.03, high, thick * 3], turn, tint, y);
      }
      for (let d = every - since; d < long; d += every) { const x = ax + ((bx - ax) * d) / long, z = az + ((bz - az) * d) / long; if (tower && !near(x, z, 0.06) && !this.wet(x, z, 0.01)) this.put("tower", x, z, [tower, high, tower], turn, tint, y); }
      since = (since + long) % every;
    }
    for (const [x, z] of gates) {
      let turn = 0, best = Infinity;
      for (let i = 0; i < line.length - (open ? 1 : 0); i++) { const a = line[i], b = line[(i + 1) % line.length], d = off([a, b], x, z); if (d < best) { best = d; turn = Math.atan2(b[0] - a[0], b[1] - a[1]) - Math.PI / 2; } }
      this.put("gate", x, z, [0.09, high * 1.12, 0.09], turn, tint, y);
    }
  }

  /** Trees where `where` allows, thick in some places and thin in others. */
  trees(count: number, where: Free, reach = 1.05, size = 0.062, kinds?: string[], even = 0.25) {
    for (let i = 0; i < count; i++) {
      const x = (this.roll() * 2 - 1) * reach, z = (this.roll() * 2 - 1) * reach, a = Math.atan2(z, x), clump = 0.5 + 0.5 * Math.sin(a * 5 + this.phase[3] + x * 4) * Math.sin(a * 3 + this.phase[4] - z * 5);
      if (Math.hypot(x, z) > reach || this.roll() > even + clump || !where(x, z) || this.wet(x, z, 0.015) || this.steep(x, z) > 0.022) continue;
      this.tree(x, z, size, kinds);
    }
  }
  /** Gardens outside the walls, thick near them and thinning out. */
  gardens(count: number, from: number, to: number, size = 0.062, kinds?: string[]) {
    for (let i = 0; i < count; i++) {
      const a = this.roll() * TAU, clump = 0.5 + 0.5 * Math.sin(a * 5 + this.phase[3]) * Math.sin(a * 3 + this.phase[4]);
      if (this.roll() > 0.25 + clump) continue;
      const r = from + (to - from) * this.roll() ** 1.6, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (!this.wet(x, z, 0.015) && this.steep(x, z) < 0.022) this.tree(x, z, size, kinds);
    }
  }
  /** Rows of trees along water. */
  rows(line: Spot[], count: number, wide: number, size: number, kinds?: string[]) {
    for (let i = 0; i < count; i++) {
      const t = this.roll() * (line.length - 1), k = Math.min(line.length - 2, Math.floor(t)), [ax, az] = line[k], [bx, bz] = line[k + 1], f = t - k, side = (0.028 + this.roll() ** 1.4 * wide) * (this.roll() < 0.5 ? -1 : 1), long = Math.hypot(bx - ax, bz - az) || 1;
      const x = ax + (bx - ax) * f - ((bz - az) / long) * side, z = az + (bz - az) * f + ((bx - ax) / long) * side;
      if (Math.hypot(x, z) < 1.08 && !this.wet(x, z, 0.012)) this.tree(x, z, size, kinds);
    }
  }
  /** A bridge from bank to bank, of boats or of stone. */
  bridge(a: Spot, b: Spot, kind: "boats" | "stone", wide = 0.05) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(long / (kind === "boats" ? 0.085 : 0.07))), turn = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; this.put(kind === "boats" ? "wallboats" : "wallbridge", a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, [long / n, kind === "boats" ? 0.07 : 0.075, kind === "boats" ? wide * 2.4 : wide * 2], turn); }
  }
}

const near = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const TIGRIS: Spot[] = [[0.1, -1.1], [0.07, -0.85], [0.1, -0.7], [0.06, -0.58], [-0.05, -0.45], [-0.1, -0.3], [-0.07, -0.15], [0, 0], [0.05, 0.1], [0.15, 0.25], [0.3, 0.42], [0.55, 0.6], [0.8, 0.85], [1.05, 1.05]];

function baghdad(p: Plan, phase: number) {
  p.soil = "#efe6d4"; p.kinds = PALMS; p.homes = FLAT; p.tones = MUD;
  p.river(TIGRIS);
  const east: Free = (x, z) => x > lineX(TIGRIS, z);
  if (phase === 0) {
    for (const at of [[-0.24, 0.05], [0.3, -0.12]] as Spot[]) p.quarters((x, z) => Math.hypot(x - at[0], z - at[1]) < p.edge(Math.atan2(z - at[1], x - at[0]), 0.13, 0.3), { green: 0.2, reach: 0.25, at });
    p.rows(TIGRIS, 210, 0.2, 0.062);
    return;
  }
  const cx = -0.52, cz = 0.02, R = 0.4, gates = [0, 1, 2, 3].map((i) => Math.PI / 4 + (i * Math.PI) / 2), at = (a: number, r: number): Spot => [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
  const canal: Spot[] = [[-1.08, 0.5], [-0.85, 0.52], [-0.55, 0.53], [-0.25, 0.44], [-0.02, 0.22], [0.06, 0.12]];
  p.stream(canal, 0.024);
  if (phase === 1) {
    p.wall(p.ring(cx, cz, R + 0.045, R + 0.045, 0, 44), { high: 0.036, every: 9, gates: gates.map((g) => at(g, R + 0.045)), tones: ["#f3e6cf"] });
    p.wall(p.ring(cx, cz, R, R, 0, 44), { high: 0.072, every: 0.085, gates: gates.map((g) => at(g, R)), tones: ["#f6ead6"] });
    for (let ring = 0; ring < 2; ring++) {
      const r = 0.285 + ring * 0.053, count = Math.floor((TAU * r) / 0.047);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU;
        if (Math.min(...gates.map((g) => Math.abs(near(a, g)))) * r < 0.036) continue;
        const size = 0.041 * (0.92 + p.roll() * 0.16), [x, z] = at(a, r);
        p.put(`house${[1, 6, 1, 6, 2][Math.floor(p.roll() * 5)]}`, x, z, [size, size * (0.9 + p.roll() * 0.3), size], -a + (p.roll() < 0.5 ? 1 : -1) * Math.PI / 2, MUD[Math.floor(p.roll() * MUD.length)]);
      }
    }
    p.wall(p.ring(cx, cz, 0.235, 0.235, 0, 30), { high: 0.03, every: 9, gates: [], tones: ["#f3e6cf"] });
    p.put("palace", cx - 0.045, cz - 0.045, 0.145, Math.PI / 4, "#fbf3e4");
    p.put("mosque", cx + 0.07, cz + 0.07, [0.115, 0.14, 0.115], Math.PI / 4, "#fbf3e4");
  } else {
    // Of the round walls only pieces were left, with fields and a mosque between them.
    for (const [a, b] of phase === 2 ? [[2.5, 3.5], [4.2, 5.0], [0.95, 1.5]] : [[2.7, 3.2]]) for (let k = a; k < b; k += 0.17) p.put("wall", ...at(k, R), [0.075, 0.03 + p.roll() * 0.03, 0.12], -k + Math.PI / 2, "#eadcc3");
    p.put("mosque", cx + 0.07, cz + 0.07, [0.13, 0.14, 0.13], Math.PI / 4, "#f7ecd9");
    p.quarters((x, z) => Math.hypot(x - cx, z - cz) < 0.44 && Math.hypot(x - cx - 0.07, z - cz - 0.07) > 0.12 && Math.sin(x * 11 + 1) * Math.sin(z * 9) > (phase === 2 ? -0.1 : 0.25), { green: 0.34, reach: 1.1 });
  }
  const out = Math.hypot;
  p.quarters((x, z) => !east(x, z) && out(x - cx, z - cz) > R + 0.09 && z > -0.62 && z < 0.95 && out(x + 0.3, z - 0.2) < (phase === 3 ? 0.62 : p.edge(Math.atan2(z - 0.2, x + 0.3), 0.8, 0.12)) && (phase !== 3 || Math.sin(x * 8) + Math.cos(z * 7) > -0.2), { green: phase === 3 ? 0.3 : 0.16 });
  // The east bank, at first open, at last inside its half circle of wall.
  if (phase < 3) {
    p.put("mosque", 0.2, -0.38, [0.17, 0.17, 0.17], 0.5, "#fbf3e4");
    p.quarters((x, z) => east(x, z) && Math.hypot(x - 0.2, z + 0.38) > 0.12 && Math.hypot(x - 0.12, (z + 0.2) * 0.75) < p.edge(Math.atan2(z + 0.2, x - 0.12), 0.46, 0.16), { green: 0.1 });
    p.bridge([-0.15, -0.21], [0.03, -0.25], "boats");
  } else {
    const wall: Spot[] = [[0.0, -0.36], [0.16, -0.5], [0.4, -0.55], [0.64, -0.45], [0.82, -0.22], [0.88, 0.06], [0.8, 0.34], [0.62, 0.54], [0.5, 0.58]], ring: Spot[] = [...wall, [0.32, 0.43], [0.16, 0.26], [0, 0]];
    p.wall(wall, { high: 0.07, every: 0.1, open: true, gates: [[0.4, -0.55], [0.86, -0.02], [0.68, 0.48]], tones: ["#f3e4cb"] });
    p.put("mosque", 0.36, -0.12, [0.22, 0.2, 0.22], 0.35, "#fbf3e4");
    p.put("hall", 0.24, 0.14, [0.17, 0.2, 0.17], 0.8, "#fbf3e4");
    p.quarters(all(inner(ring), clear(0.36, -0.12, 0.15), clear(0.24, 0.14, 0.11)), { size: 0.044, tall: 1.12, green: 0.05, streets: [-0.6, 0.5] });
    p.bridge([-0.04, 0.09], [0.14, 0.03], "boats");
  }
  p.rows(TIGRIS, 120, 0.08, 0.058); p.rows(canal, 90, 0.1, 0.058); p.gardens(150, 0.85, 1.08, 0.062);
}
/** Where a river that runs north to south lies at a given z. */
function lineX(line: Spot[], z: number): number {
  for (let i = 1; i < line.length; i++) if (z <= line[i][1]) { const [ax, az] = line[i - 1], [bx, bz] = line[i]; return ax + ((bx - ax) * (z - az)) / (bz - az || 1); }
  return line[line.length - 1][0];
}

/** Where a river that runs west to east lies at a given x. */
const lineZ = (line: Spot[], x: number) => lineX(line.map(([a, b]): Spot => [b, a]), x);

function damascus(p: Plan, phase: number) {
  p.soil = "#ece2cf"; p.tones = MUD; p.homes = TALL;
  const walls = box(-0.6, -0.29, 0.6, 0.31), street = 0.07;
  p.stream([[-1.08, -0.62], [-0.85, -0.47], [-0.62, -0.37], [-0.3, -0.35], [0, -0.36], [0.35, -0.35], [0.65, -0.3], [0.9, -0.16], [1.06, 0.02]], 0.036);
  p.stream([[-1.0, -0.62], [-0.7, -0.56], [-0.3, -0.52], [0.15, -0.54], [0.55, -0.5], [0.95, -0.4]], 0.018);
  p.stream([[-0.86, -0.45], [-0.76, -0.2], [-0.7, 0.1], [-0.68, 0.42], [-0.4, 0.5], [0.1, 0.52], [0.6, 0.5]], 0.016);
  p.wall(walls, { high: 0.055, every: 0.13, gates: [[-0.6, street], [0.6, street], [-0.1, -0.29], [0.25, -0.29], [-0.25, 0.31]], tones: ["#f4ead9"] });
  // The mosque lies north of the long street, its court on its north side.
  const mx = -0.17, mz = -0.105;
  if (phase === 0) p.put("enclosure", mx, mz, [0.33, 0.26, 0.33], 0, "#f8f1e4");
  else p.put("umayyad", mx, mz, [0.36, 0.42, 0.36], 0, "#ffffff");
  if (phase === 2) { p.wall(box(-0.61, -0.3, -0.44, -0.12), { high: 0.095, every: 0.085, tower: 0.05, gates: [[-0.44, -0.2]], tones: ["#f1e8d8"] }); p.put("hall", -0.53, -0.21, [0.08, 0.13, 0.08], 0, "#f8f1e4"); }
  p.quarters(all(inner(walls), beyond(mx, mz, 0.42, 0.29), (_, z) => Math.abs(z - street) > 0.026, (x, z) => phase !== 2 || x > -0.41 || z > -0.09), { size: 0.044, tall: 1.35, green: 0.03 });
  p.quarters((x, z) => (z > 0.36 && z < 0.44 && Math.abs(x + 0.2) < 0.3) || (x < -0.64 && x > -0.8 && z > 0 && z < 0.3), { size: 0.044, green: 0.25 });
  // The Ghuta.
  p.trees(1150, (x, z) => (Math.abs(x) > 0.64 || z < -0.33 || z > 0.35) && z > -0.8, 1.08, 0.066, ["tree1", "tree2", "tree1", "tree1", "tree3"], 0.45);
}

function misr(p: Plan, phase: number) {
  const nile: Spot[] = [[0, -0.95], [-0.03, -0.5], [0, -0.25], [-0.02, 0], [0.02, 0.2], [0.07, 0.5], [0.05, 0.8], [0.05, 1.1]];
  p.soil = "#efe5d1"; p.tones = BUFF; p.homes = MISR; p.kinds = PALMS;
  p.river(nile);
  const late = phase === 3, fustat: Free = (x, z) => x > 0.1 && x < 0.62 - 0.1 * Math.sin(z * 5) && z > (phase >= 1 ? 0.24 : 0.12) && z < 0.93;
  p.put("mosque", 0.31, 0.52, [0.2, 0.19, 0.2], 0.1, "#fffaf0");
  p.quarters(all(fustat, clear(0.31, 0.52, 0.14), (x, z) => !late || (z > 0.34 && Math.hypot(x - 0.24, z - 0.5) < 0.3)), { size: 0.05, tall: late ? 0.95 : 1.35, green: late ? 0.16 : 0.04, loose: late ? 0.2 : 0.03, reach: 1 , at: [0.35, 0.5] });
  if (phase >= 1) { p.put("mosque", 0.5, 0.13, [0.23, 0.17, 0.23], 0.45, "#f6dfc2"); p.quarters((x, z) => Math.hypot(x - 0.5, z - 0.13) > 0.16 && Math.hypot(x - 0.45, z - 0.13) < 0.27 && z > -0.02, { green: 0.12, loose: 0.12, reach: 0.5, at: [0.45, 0.1] }); }
  if (phase >= 2) {
    const ring = box(0.36, -0.62, 0.8, -0.1);
    p.wall(ring, { high: 0.068, every: 0.11, tower: 0.042, gates: [[0.55, -0.1], [0.55, -0.62], [0.68, -0.62], [0.36, -0.38], [0.8, -0.3]], tones: [late ? "#ffffff" : "#f6e6cb"] });
    p.put("mosque", 0.67, -0.225, [0.15, 0.15, 0.15], 0.15, "#ffffff");
    if (late) p.quarters(all(inner(ring), clear(0.67, -0.25, 0.1)), { size: 0.044, tall: 1.2, streets: [Math.PI / 2, -Math.PI / 2], at: [0.55, -0.36], reach: 0.6, green: 0.02 });
    else {
      // At first a palace city: two great palaces and the open ground between them.
      p.put("hall", 0.66, -0.43, [0.2, 0.25, 0.24], Math.PI / 2, "#fffdf6"); p.put("hall", 0.46, -0.42, [0.15, 0.2, 0.17], -Math.PI / 2, "#fffdf6");
      p.quarters(all(inner(ring), clear(0.67, -0.25, 0.1), beyond(0.56, -0.42, 0.36, 0.28)), { size: 0.044, streets: [Math.PI / 2, -Math.PI / 2], at: [0.55, -0.36], reach: 0.6, green: 0.12 });
    }
  }
  if (late) {
    p.put("tell", 0.9, 0.08, [0.44, 0.27, 0.36], 0.5);
    p.wall(p.ring(0.9, 0.08, 0.115, 0.09, 0, 12), { high: 0.075, every: 0.07, tower: 0.045, y: 0.079 }); p.put("hall", 0.9, 0.08, [0.09, 0.13, 0.09], 0.6, "#ffffff", 0.079);
  }
  // Giza over the water.
  p.quarters((x, z) => Math.hypot(x + 0.22, z - 0.5) < 0.12, { green: 0.25, at: [-0.22, 0.5], reach: 0.2 });
  p.bridge([-0.06, 0.42], [0.14, 0.4], "boats");
  p.trees(430, (x, z) => x < -0.05 || (z < -0.05 && x < 0.32), 1.05, 0.066, PALMS); p.rows(nile, 100, 0.06, 0.06);
}

function makka(p: Plan, phase: number) {
  p.court = [0, 0, 0.165];
  p.soil = "#efe6da"; p.tones = LIME; p.homes = TALL;
  // The first porticoes are recorded, their form is not: low and plain. Those of al-Mahdi are deeper and pale.
  if (phase) for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU, r = 0.158; p.put("porch", Math.cos(a) * r, Math.sin(a) * r, phase === 1 ? [0.051, 0.085, 0.055] : [0.051, 0.15, 0.09], -a - Math.PI / 2, phase === 1 ? "#efe2cd" : "#ffffff"); }
  p.quarters((x, z) => { const r = Math.hypot(x, z); return r > 0.2 && Math.hypot(x * 1.25, z * 0.85) < p.edge(Math.atan2(z, x), 0.56, 0.1); }, { streets: [-1.2, 1.9], green: 0, tall: phase === 2 ? 1.2 : 0.95 });
}

function madina(p: Plan, phase: number) {
  p.soil = "#eee4d6"; p.kinds = PALMS; p.homes = FLAT; p.tones = MUD;
  if (phase === 0) p.put("enclosure", 0, 0, [0.13, 0.13, 0.17], Math.PI / 2, "#f3e6cf");
  else if (phase === 1) {
    // Walls and pillars of stone under a flat roof: three rows on the side of prayer, one on the others, no towers.
    for (const x of [-0.05, 0.05]) { for (const z of [0.032, 0.057, 0.082]) p.put("porch", x, z, [0.1, 0.12, 0.12], Math.PI, "#f2ead9"); p.put("porch", x, -0.082, [0.1, 0.12, 0.12], 0, "#f2ead9"); }
    for (const x of [-1, 1]) p.put("porch", x * 0.089, -0.028, [0.09, 0.12, 0.12], x * -Math.PI / 2, "#f2ead9");
  } else {
    p.put("mosque", 0, 0, [0.22, 0.2, 0.24], Math.PI);
    for (const [x, z] of [[-0.115, -0.125], [0.115, -0.125], [-0.115, 0.125], [0.115, 0.125]]) p.put("minaret4", x, z, [0.11, 0.11, 0.11]);
    if (phase === 3) p.put("palace", 0.075, 0.075, [0.03, 0.1, 0.03]);
  }
  p.quarters((x, z) => Math.hypot(x, z) > (phase > 1 ? 0.175 : phase ? 0.145 : 0.12) && Math.hypot(x, z) < p.edge(Math.atan2(z, x), phase > 1 ? 0.44 : 0.36, 0.2), { streets: [0.3, 2, 3.6, 5], green: phase > 1 ? 0.12 : 0.24, loose: phase > 1 ? 0.04 : 0.14 });
  p.gardens(600, 0.5, 1.05, 0.066);
}

function basra(p: Plan) {
  const river: Spot[] = [[-0.4, -1.1], [-0.3, -0.9], [-0.1, -0.8], [0, -0.6], [0.12, -0.5], [0.15, -0.35], [0.4, -0.15], [0.7, -0.1], [0.8, 0.1], [1.08, 0.32]], join: Spot[] = [[0.02, -0.42], [-0.02, -0.1], [0, 0.3], [0.04, 0.52]];
  const north: Spot[] = [[0.13, -0.5], [0.06, -0.47], [0.02, -0.42]], south: Spot[] = [[0.04, 0.52], [0.3, 0.44], [0.58, 0.28], [0.78, 0.1]];
  p.soil = "#efe3cd"; p.kinds = ["palm"]; p.homes = FLAT; p.tones = MUD;
  p.river(river); p.stream([...north, ...join.slice(1), ...south.slice(1)], 0.034, false);
  for (const line of [[[0.02, 0.1], [0.25, 0.08], [0.48, -0.1]], [[0.0, 0.3], [0.3, 0.26], [0.6, 0.0]], [[-0.02, -0.12], [0.2, -0.14], [0.33, -0.2]]] as Spot[][]) p.stream(line, 0.016, false);
  const half: Free = (x, z) => x < -0.06 && Math.hypot(x + 0.05, (z - 0.05) * 0.98) < p.edge(Math.atan2(z - 0.05, x + 0.05), 0.72, 0.06);
  p.put("mosque", -0.3, 0.05, [0.24, 0.22, 0.24], -0.15); p.put("hall", -0.3, 0.215, [0.17, 0.18, 0.15], -0.15, "#fbf3e4");
  p.quarters(all(half, beyond(-0.3, 0.09, 0.3, 0.4, 0.15)), { at: [-0.05, 0.05], streets: [Math.PI, 2.3, 4.0], green: 0.03 });
  p.trees(1000, (x, z) => x > 0.04 && z < 0.75 && z > -0.62 && x < 1, 1.08, 0.075, ["palm"], 0.6);
  p.rows([[-0.3, 0.72], [0, 0.6], [0.3, 0.5]], 60, 0.1, 0.07);
}

function kufa(p: Plan, phase: number) {
  const river: Spot[] = [[-0.25, -1.1], [-0.2, -0.8], [-0.12, -0.5], [-0.05, -0.2], [0.05, 0.05], [0.2, 0.25], [0.2, 0.55], [0.3, 0.85], [0.6, 1.05]];
  p.soil = "#efe5d2"; p.kinds = PALMS; p.homes = FLAT; p.tones = MUD;
  p.river(river);
  p.put("mosque", -0.3, 0, [0.26, 0.24, 0.26]); p.put("hall", -0.3, 0.2, [0.2, 0.2, 0.18], Math.PI, "#fbf3e4");
  const town: Free = (x, z) => x < lineX(river, z) - 0.09 && Math.hypot((x + 0.45) * 1.05, z - 0.03) < p.edge(Math.atan2(z, x + 0.45), 0.6, 0.12);
  p.quarters(all(town, beyond(-0.3, 0.07, 0.31, 0.46), (x, z) => phase === 0 || Math.sin(x * 13) * Math.sin(z * 11 + 1) > 0.15), { straight: true, at: [-0.3, 0], streets: [0, Math.PI / 2, Math.PI, -Math.PI / 2], green: phase ? 0.12 : 0.03, loose: phase ? 0.3 : 0.05, tall: 0.92 });
  p.bridge([-0.12, -0.1], [0.1, -0.16], "boats");
  p.rows(river, 330, 0.24, 0.072, ["palm"]); p.trees(200, (x, z) => !town(x, z) && x < 0, 1.05, 0.068);
}

function nishapur(p: Plan, phase: number) {
  p.soil = "#efe4d0"; p.tones = BUFF; p.homes = DOMED;
  const city = box(-0.3, -0.3, 0.12, 0.1), hill = 0.21;
  p.put("tell", -0.1, -0.5, [0.44, 0.36, 0.36], 0.3);
  p.wall(p.ring(-0.1, -0.5, 0.17, 0.135, 0.04, 16), { high: 0.05, every: 0.09, y: 0.105, tones: ["#f6e6ca"], gates: [] });
  p.quarters((x, z) => Math.hypot((x + 0.1) / 0.13, (z + 0.5) / 0.1) < 1, { size: 0.042, at: [-0.1, -0.5], reach: 0.2, y: 0.105, green: 0 });
  p.wall(city, { high: 0.06, every: 0.1, tones: ["#f6e6ca"], gates: [[-0.1, -0.3], [-0.3, -0.1], [0.12, -0.1], [-0.1, 0.1]] });
  p.quarters(inner(city), { size: 0.044, at: [-0.1, -0.1], reach: 0.4, streets: [0, Math.PI / 2, Math.PI, -Math.PI / 2], green: 0.02 });
  // The suburb: two squares, a street between them and another across it.
  const squares: Spot[] = [[0.42, 0.25], [-0.28, 0.32]];
  if (phase) p.put("mosque", 0.44, 0.02, [0.24, 0.2, 0.24], 0.1, "#f9ead0");
  p.put("hall", -0.28, 0.5, [0.17, 0.2, 0.17], 0, "#f9ead0");
  p.quarters(all((x, z) => Math.hypot(x - 0.06, (z - 0.02) * 1.1) < p.edge(Math.atan2(z, x), 0.74, 0.12), (x, z) => !within(box(-0.36, -0.36, 0.18, 0.16), x, z), (x, z) => Math.hypot((x + 0.1) / (hill + 0.1), (z + 0.5) / (hill + 0.04)) > 1, phase ? beyond(0.44, 0.02, 0.29, 0.3) : clear(0, 0, 0), clear(-0.28, 0.5, 0.11), ...squares.map(([x, z]) => clear(x, z, 0.065)), (x, z) => Math.abs(z - 0.27 - (0.42 - x) * 0.1) > 0.022 || x > 0.42 || x < -0.28, (x, z) => Math.abs(x - 0.3) > 0.022 || z < 0.1), { green: 0.09, loose: 0.05 });
  p.gardens(260, 0.8, 1.06, 0.06);
}

function isfahan(p: Plan, phase: number) {
  p.soil = "#efe5d2"; p.tones = BUFF; p.homes = DOMED;
  const river: Spot[] = [[-1.05, 0.52], [-0.7, 0.6], [-0.3, 0.56], [0.1, 0.64], [0.45, 0.6], [0.75, 0.68], [1.02, 0.62]], ring = p.ring(-0.2, -0.08, 0.5, 0.48, 0.05), jay = p.ring(0.68, 0.26, 0.19, 0.24, 0.02, 20);
  p.stream(river, 0.05);
  const gates: Spot[] = [ring[2], ring[7], ring[12], ring[17], ring[23]];
  if (phase >= 1) p.wall(ring, { high: 0.06, every: 0.13, gates, tones: ["#f5e5ca"] });
  if (phase === 2) p.put("porches", -0.16, -0.1, [0.27, 0.36, 0.27], 0.35, "#ffffff"); else { p.put("mosque", -0.16, -0.1, [0.22, 0.19, 0.22], 0.35, "#f9ead0"); if (phase === 1) p.put("minaretr", -0.1, 0.05, [0.2, 0.17, 0.2]); }
  p.quarters(all(inner(ring), clear(-0.16, -0.1, phase === 2 ? 0.2 : 0.165)), { at: [-0.2, -0.08], streets: [0.4, 1.6, 2.7, 3.8, 5.2], green: 0.05 });
  p.wall(jay, { high: 0.075, every: 0.075, gates: [jay[0], jay[10]], tones: ["#f1dfc0"] });
  p.quarters(inner(jay), { size: 0.046, at: [0.68, 0.26], reach: 0.3, green: 0.06 });
  p.bridge([0.62, 0.55], [0.6, 0.73], "boats");
  p.rows(river, 330, 0.17, 0.064, ["tree1", "tree1", "tree3"]); p.gardens(130, 0.75, 1.05, 0.06);
}

function aleppo(p: Plan, phase: number) {
  p.soil = "#efebe1"; p.tones = PALE; p.homes = STONE; p.kinds = OLIVES;
  const walls: Spot[] = [[-0.5, -0.44], [0.0, -0.5], [0.44, -0.46], [0.52, -0.1], [0.5, 0.4], [0.05, 0.48], [-0.5, 0.42]], cx = 0.28, cz = -0.04, big = phase === 2;
  const river: Spot[] = [[-0.56, -1.05], [-0.66, -0.7], [-0.62, -0.3], [-0.68, 0.1], [-0.62, 0.5], [-0.7, 1]];
  p.stream(river, 0.022);
  p.wall(walls, { high: 0.062, every: 0.11, gates: [[-0.5, 0], [0, -0.5], [0.52, 0.05], [0.05, 0.48], [-0.3, -0.465], [-0.25, 0.45]] });
  // The castle on its hill in the middle of everything.
  p.put(big ? "tellstone" : "tell", cx, cz, [0.46, big ? 0.52 : 0.42, 0.4], 0.4);
  const top = 0.3 * (big ? 0.52 : 0.42);
  p.wall(p.ring(cx, cz, 0.165, 0.14, 0.02, 18), { high: big ? 0.075 : 0.04, every: big ? 0.075 : 0.14, tower: big ? 0.05 : 0.036, y: top - 0.003 });
  p.put("hall", cx + 0.02, cz - 0.03, [0.12, big ? 0.17 : 0.12, 0.12], 0.4, "#ffffff", top - 0.003);
  p.quarters((x, z) => Math.hypot((x - cx) / 0.12, (z - cz) / 0.1) < 1 && Math.hypot(x - cx - 0.02, z - cz + 0.03) > 0.07, { size: 0.036, at: [cx, cz], reach: 0.2, y: top - 0.003, green: 0 });
  if (big) { p.put("gate", cx - 0.2, cz + 0.13, [0.1, 0.09, 0.1], -2.2 + Math.PI, "#ffffff"); p.bridge([cx - 0.2, cz + 0.13], [cx - 0.12, cz + 0.085], "stone", 0.03); p.put("gate", cx - 0.115, cz + 0.08, [0.1, 0.19, 0.09], 1, "#ffffff", 0.09); }
  p.put("mosque", -0.14, -0.02, [0.23, 0.19, 0.2], 0.05, "#ffffff");
  if (phase) p.put("minaret4", -0.25, -0.13, [0.17, 0.2, 0.17], 0.05);
  p.quarters(all(inner(walls), (x, z) => Math.hypot((x - cx) / 0.3, (z - cz) / 0.26) > 1, beyond(-0.14, -0.02, 0.28, 0.27)), { size: 0.046, straight: true, turn: 0.05, streets: [0.05, Math.PI], green: 0.02, at: [-0.14, 0.14] });
  p.rows(river, 150, 0.1, 0.06, ["tree1", "tree2"]); p.gardens(110, 0.68, 1.05, 0.055);
}

function jerusalem(p: Plan, phase: number) {
  p.soil = "#f4f0e6"; p.tones = LIME; p.homes = [["house4", 8], ["house1", 3], ["house6", 2]]; p.kinds = OLIVES;
  const walls: Spot[] = [[-0.5, -0.36], [-0.05, -0.46], [0.42, -0.42], [0.43, 0.36], [0.1, 0.4], [-0.12, 0.5], [-0.48, 0.42], [-0.56, 0.05]], hx = 0.26, hz = 0.06;
  if (phase < 4) p.wall(walls, { high: 0.062, every: 0.15, tower: 0.042, gates: [[-0.53, -0.12], [-0.05, -0.46], [-0.12, 0.5], [0.42, -0.26]] });
  else p.wall([walls[5], walls[6], walls[7]], { high: 0.022, every: 9, open: true });
  p.put("esplanade", hx, hz, [0.5, 0.5, 0.62]);
  // The gilded dome fell in 407; the next writer to see it, in 438, tells of lead.
  if (phase >= 1) p.put(phase >= 3 ? "rock-lead" : "rock", hx - 0.01, hz - 0.037, [0.115, 0.15, 0.115], Math.PI / 8, "#ffffff", 0.018);
  if (phase >= 2) p.put("aqsa", hx - 0.02, hz + 0.255, [0.13, 0.13, 0.12], 0, "#ffffff");
  p.quarters(all(inner(walls), beyond(hx, hz, 0.36, 0.67)), { size: 0.046, streets: [-1.57, 0.05, 1.7], at: [-0.2, 0], green: 0.01, loose: 0.03 });
  p.trees(230, (x, z) => Math.hypot(x, z) > 0.64, 1.05, 0.052, OLIVES, 0.1);
}

function homs(p: Plan) {
  p.soil = "#e9e6de"; p.tones = GREY; p.homes = STONE;
  const ring = p.ring(0.06, -0.08, 0.5, 0.47, 0.04), river: Spot[] = [[-0.8, 1.02], [-0.72, 0.6], [-0.82, 0.2], [-0.7, -0.2], [-0.8, -0.6], [-0.7, -1.02]], cx = -0.12, cz = 0.42;
  p.stream(river, 0.06);
  p.wall(ring, { high: 0.055, every: 0.12, gates: [ring[0], ring[13], ring[21], ring[26]], tones: ["#eae7e0"] });
  p.put("tell", cx, cz, [0.46, 0.44, 0.44], 0);
  p.wall(p.ring(cx, cz, 0.16, 0.15, 0, 16), { high: 0.062, every: 0.08, tower: 0.045, y: 0.13, tones: ["#eae7e0"] }); p.put("hall", cx, cz, [0.13, 0.15, 0.13], 0.4, "#f1eee7", 0.13);
  p.put("mosque", 0.12, -0.12, [0.23, 0.19, 0.2], 0, "#f8f6f0");
  // Streets paved with stone: wider, straight, and pale.
  p.quarters(all(inner(ring), beyond(0.12, -0.12, 0.29, 0.27), (x, z) => Math.hypot(x - cx, z - cz) > 0.29), { size: 0.047, straight: true, streets: [0, Math.PI / 2, Math.PI, -Math.PI / 2], at: [-0.04, 0.06], green: 0.03 });
  p.rows(river, 260, 0.17, 0.064, ["tree1", "tree2", "tree3"]); p.gardens(70, 0.72, 1.05, 0.055);
}

function hama(p: Plan) {
  p.soil = "#efe9dd"; p.tones = PALE; p.homes = STONE;
  const river: Spot[] = [[0.35, 1.05], [0.5, 0.75], [0.36, 0.5], [0.04, 0.38], [-0.04, 0.16], [0.16, 0.0], [0.42, -0.06], [0.48, -0.3], [0.26, -0.5], [-0.05, -0.56], [-0.3, -0.75], [-0.35, -1.05]], cx = -0.17, cz = -0.14;
  p.stream(river, 0.075);
  p.put("tell", cx, cz, [0.44, 0.4, 0.4], 0.2);
  p.wall(p.ring(cx, cz, 0.155, 0.135, 0, 16), { high: 0.06, every: 0.08, y: 0.118, tones: ["#f6f1e6"] }); p.put("hall", cx, cz, [0.12, 0.15, 0.12], 0.6, "#ffffff", 0.118);
  const walls: Spot[] = [[0.0, 0.44], [-0.3, 0.52], [-0.56, 0.34], [-0.62, 0], [-0.52, -0.36], [-0.24, -0.58]];
  p.wall(walls, { high: 0.062, every: 0.12, open: true, gates: [[-0.43, 0.43], [-0.59, -0.1]], tones: ["#f8f4ea"] });
  const town: Spot[] = [...walls, [-0.05, -0.5], [0.24, -0.42], [0.4, -0.28], [0.35, -0.12], [0.1, -0.06], [-0.1, 0.12], [-0.03, 0.4]];
  p.put("mosque", -0.32, 0.22, [0.2, 0.17, 0.18], 0.4, "#ffffff"); p.put("mosque", 0.24, -0.26, [0.13, 0.13, 0.12], 0.1, "#ffffff");
  p.quarters(all(inner(town), (x, z) => Math.hypot(x - cx, z - cz) > 0.27, clear(-0.32, 0.22, 0.14), clear(0.24, -0.26, 0.09)), { size: 0.046, green: 0.03 });
  p.quarters((x, z) => x > 0.12 && Math.hypot(x - 0.42, z - 0.26) < p.edge(Math.atan2(z - 0.26, x - 0.42), 0.28, 0.2), { green: 0.1, at: [0.42, 0.26], reach: 0.5 });
  p.bridge([-0.05, 0.06], [0.14, 0.13], "stone", 0.045);
  // The wheels stand with their rims in the river, along the stream.
  for (const [x, z, turn] of [[0.06, 0.36, -0.35], [0.12, 0.05, 0.6], [0.3, -0.06, 0.15], [0.42, -0.4, 0.75], [0.1, -0.5, 0.1], [0.33, 0.46, -0.6]]) p.put("wheel", x, z, 0.1, turn, "#f0e6d8");
  p.rows(river, 330, 0.16, 0.064); p.gardens(70, 0.75, 1.05, 0.055);
}

function mosul(p: Plan, phase: number) {
  const river: Spot[] = [[-0.68, -0.45], [-0.5, -0.4], [-0.4, -0.32], [-0.2, -0.15], [-0.02, 0], [0.1, 0.15], [0.22, 0.4], [0.28, 0.6], [0.35, 0.8], [0.4, 1.05]];
  p.soil = "#efe9dc"; p.tones = PALE; p.homes = STONE;
  p.river(river);
  // The bank is the string of the bow.
  const bow: Spot[] = [[0.2, 0.62], [0.05, 0.86], [-0.24, 0.92], [-0.54, 0.8], [-0.74, 0.52], [-0.78, 0.16], [-0.66, -0.12], [-0.52, -0.28]], bank: Spot[] = [[-0.44, -0.21], [-0.26, -0.06], [-0.1, 0.09], [0.02, 0.24], [0.13, 0.45]], ring = [...bow, ...bank];
  p.wall(phase === 2 ? ring : bow, { high: 0.062, every: 0.11, open: phase !== 2, gates: [[-0.24, 0.92], [-0.66, 0.65], [-0.77, 0.25]], tones: ["#f8f4ea"] });
  p.put("tell", -0.04, 0.31, [0.3, 0.13, 0.26], -0.8); if (phase) p.put("mosque", -0.07, 0.34, [0.16, 0.16, 0.14], -0.8, "#ffffff", 0.036);
  p.wall(box(-0.58, -0.12, -0.4, 0.05), { high: phase === 2 ? 0.1 : 0.07, every: 0.085, tower: 0.046, gates: [[-0.4, -0.03]], tones: ["#f3eee2"] });
  if (phase === 2) { p.put("mosque", -0.36, 0.42, [0.19, 0.17, 0.17], -0.2, "#ffffff"); p.put("minaretr", -0.47, 0.32, [0.27, 0.23, 0.27]); }
  p.quarters(all(inner(ring), clear(-0.04, 0.31, 0.19), beyond(-0.49, -0.035, 0.24, 0.23), (x, z) => phase !== 2 || (Math.hypot(x + 0.36, z - 0.42) > 0.14 && Math.hypot(x + 0.47, z - 0.32) > 0.05)), { size: 0.046, at: [-0.3, 0.35], streets: [1.5, 2.6, 3.6], green: 0.03 });
  p.bridge([-0.08, 0.13], [0.12, 0.02], "boats");
  p.rows(river, 130, 0.1, 0.062); p.gardens(90, 0.85, 1.06, 0.058);
}

function harran(p: Plan, phase: number) {
  p.soil = "#f0e4cb"; p.tones = CLAY; p.homes = FLAT;
  p.put("tellbare", 0, 0.02, [0.4, 0.17, 0.34], 0.3, "#e9e6df");
  if (!phase) { p.quarters((x, z) => Math.hypot(x, z - 0.02) > 0.24 && Math.hypot(x, z) < p.edge(Math.atan2(z, x), 0.44, 0.15), { green: 0.02 }); return; }
  const ring = p.ring(0, 0, 0.7, 0.52, 0.02, 32);
  p.wall(ring, { high: 0.066, every: 0.11, tower: 0.044, gates: [ring[0], ring[5], ring[11], ring[16], ring[21], ring[27]], tones: ["#fbf3e2"] });
  p.put("mosque", 0.16, -0.28, [0.26, 0.2, 0.2], Math.PI, "#ffffff"); p.put("minaret4", 0.16, -0.39, [0.23, 0.24, 0.23], 0, "#fff6e6");
  p.wall(box(0.42, 0.14, 0.62, 0.32), { high: 0.11, every: 0.09, tower: 0.055, gates: [[0.42, 0.24]], tones: ["#fbf3e2"] }); p.put("hall", 0.52, 0.23, [0.12, 0.2, 0.12], 0.1, "#fbf3e2");
  p.quarters(all(inner(ring), clear(0, 0.02, 0.24), beyond(0.16, -0.28, 0.32, 0.27), beyond(0.52, 0.23, 0.26, 0.24)), { size: 0.048, streets: [0, 1.2, 2.4, 3.3, 4.4], green: 0, tall: 0.85, loose: 0.08 });
  p.gardens(16, 0.8, 1.05, 0.05, OLIVES);
}

function wasit(p: Plan, phase: number) {
  const river: Spot[] = [[-0.85, -0.8], [-0.88, -0.66], [-0.75, -0.5], [-0.7, -0.35], [-0.64, -0.1], [-0.55, 0], [-0.48, 0.15], [-0.6, 0.3], [-0.62, 0.5], [-0.6, 0.65], [-0.45, 0.8], [-0.4, 1.1]];
  p.soil = "#eee4cf"; p.kinds = PALMS; p.homes = FLAT; p.tones = MUD;
  p.river(river);
  const east: Free = (x, z) => x > lineX(river, z) + 0.07 && Math.hypot(x + 0.42, z + 0.02) < p.edge(Math.atan2(z, x + 0.42), 0.52, 0.12), west: Free = (x, z) => x < lineX(river, z) - 0.07 && Math.hypot(x + 0.66, z) < p.edge(Math.atan2(z, x + 0.66), 0.42, 0.1);
  if (phase === 0) p.quarters((x, z) => east(x, z) && Math.hypot(x + 0.35, z) < 0.24, { green: 0.15 });
  else {
    p.put("palace", -0.83, 0.04, [0.15, 0.17, 0.15], 0.1, "#fbf3e4"); p.put("mosque", -0.85, -0.17, [0.17, 0.16, 0.17], 0.1, "#fbf3e4");
    p.quarters(all(west, clear(-0.83, 0.04, 0.115), clear(-0.83, -0.15, 0.125)), { green: 0.04, at: [-0.7, 0] });
    if (phase === 1) { p.put("mosque", -0.27, -0.03, [0.2, 0.18, 0.2], 0.1, "#fbf3e4"); p.quarters(all(east, clear(-0.27, -0.03, 0.145)), { green: 0.05, at: [-0.4, 0] }); p.bridge([-0.7, 0.02], [-0.44, -0.04], "boats"); }
    else p.quarters(all(east, (x, z) => Math.sin(x * 14) * Math.sin(z * 12) > 0.45), { green: 0.5, at: [-0.4, 0] });
  }
  p.rows(river, 330, 0.3, 0.07, ["palm"]); p.trees(560, (x, z) => !east(x, z) && !west(x, z) && x < 0.65, 1.08, 0.07, PALMS, 0.1);
}

function samarra(p: Plan, phase: number) {
  const river: Spot[] = [[-0.4, -1.1], [-0.35, -0.85], [-0.2, -0.65], [-0.2, -0.4], [-0.12, -0.1], [0.02, 0.15], [0.2, 0.32], [0.5, 0.36], [0.8, 0.45], [1, 0.6]];
  p.soil = "#f0e4cc"; p.kinds = PALMS; p.homes = [["house3", 6], ["house1", 3], ["house6", 3]]; p.tones = BUFF;
  p.river(river);
  if (phase === 0) { p.quarters((x, z) => Math.hypot(x - 0.12, z + 0.1) < 0.14, { green: 0.12, at: [0.12, -0.1], reach: 0.3 }); p.rows(river, 90, 0.1, 0.06); return; }
  // One long town between the river and the Great Road: `v` runs along it, `u` across.
  const way = 0.36, c = Math.cos(way), s = Math.sin(way), along = (u: number, v: number): Spot => [0.06 + u * c + v * s, -0.22 - u * s + v * c], back = (x: number, z: number): Spot => { const a = x - 0.06, b = z + 0.22; return [a * c - b * s, a * s + b * c]; };
  const east: Free = (x, z) => x > lineX(river, z) + 0.06 && z < 0.27, kept = phase === 3, road = 0.2;
  const put = (piece: string, u: number, v: number, size: number | [number, number, number], turn = 0, tint = "#fbf0db") => p.put(piece, ...along(u, v), size, way + turn, tint);
  const palaces = [[-0.06, -0.72, 0.2, 0.22], [0.03, -0.3, 0.17, 0.2], [0.04, 0.33, 0.2, 0.2]];
  if (phase >= 2) { put("towered", 0.4, -0.02, [0.34, 0.5, 0.34], -Math.PI / 2, "#ffffff"); put("spiral", 0.4, -0.27, [0.15, 0.22, 0.15], 0, "#ffffff"); }
  if (!kept) {
    for (const [u, v, w, d] of palaces) { p.wall([along(u - w / 2, v - d / 2), along(u + w / 2, v - d / 2), along(u + w / 2, v + d / 2), along(u - w / 2, v + d / 2)], { high: 0.046, every: 0.09, tones: ["#f8ead0"] }); put("palace", u, v - d * 0.18, 0.085, 0, "#fff5e4"); put("hall", u, v + d * 0.24, [0.12, 0.13, 0.1]); }
    p.quarters((x, z) => { const [u, v] = back(x, z); return east(x, z) && v > -0.98 && v < 0.7 && u < 0.3 && Math.abs(u - road) > 0.024 && !palaces.some(([a, b, w, d]) => Math.abs(u - a) < w / 2 + 0.03 && Math.abs(v - b) < d / 2 + 0.03) && (phase === 1 || u < road || Math.abs(v + 0.08) > 0.32); }, { straight: true, turn: way, at: [0.06, -0.22], green: 0.02, tall: 0.8, size: 0.046 });
  } else {
    p.quarters((x, z) => east(x, z) && Math.hypot(x - 0.12, z - 0.02) < 0.2, { green: 0.08, at: [0.12, 0.02], reach: 0.3 });
    for (let i = 0; i < 60; i++) { const [x, z] = along(-0.15 + p.roll() * 0.4, -0.95 + p.roll() * 1.6); if (east(x, z) && Math.hypot(x - 0.12, z - 0.02) > 0.22 && Math.hypot(back(x, z)[0] - 0.4, back(x, z)[1] + 0.08) > 0.32) p.put("wall", x, z, [0.07 + p.roll() * 0.05, 0.018 + p.roll() * 0.022, 0.09], way + (p.roll() < 0.5 ? 0 : Math.PI / 2), "#f0e0c2"); }
  }
  p.trees(300, (x, z) => x < lineX(river, z) - 0.03 && x > lineX(river, z) - 0.34, 1.05, 0.064); 
}

function rayy(p: Plan, phase: number) {
  p.soil = "#eddfc8"; p.tones = CLAY; p.homes = DOMED;
  p.put("tell", 0.02, -0.55, [0.5, 0.42, 0.34], 0.1);
  p.wall(p.ring(0.02, -0.55, 0.165, 0.11, 0.02, 14), { high: 0.06, every: 0.075, tower: 0.044, y: 0.122, tones: ["#efdcbf"] }); p.put("hall", 0.02, -0.55, [0.12, 0.13, 0.09], 0, "#f5e6cd", 0.122);
  const inside: Spot[] = [[-0.28, -0.34], [0.3, -0.34], [0.34, 0.06], [-0.3, 0.08]], outer = p.ring(0.02, 0.18, 0.72, 0.52, 0.06);
  p.stream([[-0.75, -0.95], [-0.62, -0.5], [-0.52, 0], [-0.42, 0.4], [-0.45, 0.95]], 0.02); p.stream([[0.7, -0.95], [0.56, -0.5], [0.5, 0], [0.44, 0.45], [0.5, 1]], 0.02);
  if (phase) { p.stream([[-0.34, -0.36], [-0.37, 0.13], [0.0, 0.14], [0.4, 0.12], [0.37, -0.36]], 0.014, false); p.put("mosque", 0.02, -0.165, [0.22, 0.19, 0.2], 0, "#f8ead3"); }
  p.wall(inside, { high: 0.06, every: 0.11, gates: [[0.02, 0.07], [-0.29, -0.13], [0.32, -0.14]], tones: ["#efdcbf"] });
  p.quarters(all(inner(inside), phase ? beyond(0.02, -0.18, 0.29, 0.27) : clear(0, 0, 0)), { size: 0.046, green: 0.02, streets: [1.57], at: [0.02, -0.14] });
  p.quarters(all((x, z) => within(outer, x, z) && z > -0.36, (x, z) => !within(box(-0.37, -0.5, 0.41, 0.14), x, z)), { streets: [0.2, 1.2, 1.9, 2.9], green: 0.12, at: [0.02, 0.1] });
  p.gardens(170, 0.8, 1.05, 0.06);
}

function hamadan(p: Plan) {
  p.soil = "#eee3d0"; p.tones = CLAY; p.homes = DOMED; p.kinds = POPLARS;
  const ring = box(-0.54, -0.54, 0.54, 0.54);
  p.wall(ring, { high: 0.056, every: 0.15, gates: [[0, -0.54], [0.54, 0], [0, 0.54], [-0.54, 0]], tones: ["#efdcc0"] });
  p.put("tell", 0, 0, [0.36, 0.34, 0.34], 0.2); p.wall(p.ring(0, 0, 0.14, 0.13, 0.02, 14), { high: 0.065, every: 0.08, y: 0.099, tones: ["#ecd6b6"] }); p.put("hall", 0, 0, [0.11, 0.15, 0.11], 0.4, "#f5e6cd", 0.099);
  // Three rows of markets, the mosque in one of them.
  const rows = [-0.3, 0.27, 0.4];
  p.put("mosque", 0.28, 0.27, [0.2, 0.17, 0.17], 0, "#f8ead3");
  for (const z of rows) for (let i = 0; i < 17; i++) { const x = -0.44 + i * 0.055; if (Math.abs(x) > 0.03 && (z !== 0.27 || x < 0.15 || x > 0.42) && (z !== 0.4 || i % 9)) p.put("porch", x, z, [0.055, 0.16, 0.13], 0, "#f3e3c8"); }
  p.quarters(all(inner(ring), clear(0, 0, 0.235), beyond(0.28, 0.27, 0.25, 0.23), (_, z) => rows.every((r) => Math.abs(z - r) > 0.05)), { size: 0.047, streets: [0, Math.PI / 2, Math.PI, -Math.PI / 2], straight: true, green: 0.06 });
  p.gardens(260, 0.72, 1.05, 0.062);
}

function marw(p: Plan, phase: number) {
  p.soil = "#f0e3c8"; p.tones = BUFF; p.homes = DOMED;
  const old = box(0.1, -0.44, 0.8, 0.28), ex = 0.42, ez = -0.34, erk: Spot[] = p.ring(ex, ez, 0.17, 0.14, 0.03, 10), west = box(-0.72, -0.4, -0.04, 0.4), late = phase >= 2, gone = phase === 4;
  p.stream([[0.02, 1.02], [0.03, 0.5], [0.03, 0], [0.02, -0.5], [0.05, -1.0]], 0.024); p.stream([[-0.36, 1.02], [-0.34, 0.6], [-0.36, 0.42], [-0.35, -0.3], [-0.4, -0.6], [-0.36, -1.0]], 0.022);
  p.wall(old, { high: late ? 0.055 : 0.07, every: 0.12, tower: 0.04, gates: [[0.1, 0.06], [0.45, 0.28], [0.8, -0.05]], tones: ["#f3e0bd"] });
  // The citadel was itself the size of a town, and its walls the highest.
  p.put("tell", ex, ez, [0.36, 0.3, 0.3], 0); p.wall(erk, { high: 0.1, every: 0.09, tower: 0.05, y: 0.086, tones: ["#efd9b2"] });
  p.quarters((x, z) => Math.hypot((x - ex) / 0.11, (z - ez) / 0.09) < 1 && !gone, { size: 0.042, at: [ex, ez], reach: 0.2, y: 0.088, green: 0 });
  if (phase === 0) { p.put("mosque", 0.24, 0.06, [0.17, 0.16, 0.17], Math.PI / 2, "#f9ebd2"); }
  p.quarters(all(inner(old), (x, z) => Math.hypot((x - ex) / 0.25, (z - ez) / 0.22) > 1, phase === 0 ? clear(0.24, 0.06, 0.12) : clear(0, 0, 0), (x, z) => !late || Math.sin(x * 14) * Math.sin(z * 13) > (gone ? 2 : 0.5)), { size: 0.047, straight: true, streets: [0, Math.PI / 2, Math.PI], at: [0.45, 0.0], green: 0.03 });
  if (phase === 0) p.quarters((x, z) => x < -0.04 && Math.hypot(x + 0.14, z - 0.05) < 0.22, { green: 0.2, at: [-0.14, 0.05], reach: 0.4 });
  if (phase === 1) {
    p.put("mosque", -0.18, 0.02, [0.22, 0.19, 0.22], Math.PI / 2, "#f9ebd2"); p.put("palace", -0.18, 0.24, [0.13, 0.15, 0.13], 0, "#f6e2bf");
    p.quarters(all((x, z) => x < -0.04 && Math.hypot((x + 0.36) * 0.95, z - 0.03) < p.edge(Math.atan2(z, x + 0.36), 0.5, 0.14), clear(-0.18, 0.02, 0.155), clear(-0.18, 0.24, 0.1)), { green: 0.09, at: [-0.4, 0] });
  }
  if (late) {
    p.wall(west, { high: 0.072, every: 0.1, tower: 0.044, gates: [[-0.38, -0.4], [-0.38, 0.4], [-0.72, 0], [-0.04, 0.06]], tones: ["#f6e4c3"] });
    if (phase >= 3) p.put("tomb", -0.27, 0, [0.15, 0.19, 0.15], 0, "#ffffff");
    p.put("mosque", -0.27, phase >= 3 ? 0.205 : 0.04, [0.2, 0.18, 0.18], Math.PI, gone ? "#ecdcc0" : "#f9ebd2");
    const mid = phase >= 3 ? 0.09 : 0.04;
    p.quarters(all(inner(west), beyond(-0.27, mid, 0.25, phase >= 3 ? 0.36 : 0.24), (x, z) => !gone || Math.sin(x * 12) * Math.sin(z * 10) > 0.5), { straight: true, streets: [0, Math.PI / 2, Math.PI, -Math.PI / 2], at: [-0.42, 0], green: 0.05, loose: gone ? 0.4 : 0.03 });
  }
  if (!gone) p.gardens(190, 0.85, 1.06, 0.058, POPLARS);
}

function herat(p: Plan) {
  const river: Spot[] = [[-1.1, -0.3], [-0.66, -0.15], [-0.45, -0.05], [-0.25, 0.02], [0, 0.07], [0.3, 0.1], [0.7, 0.1], [1.1, 0.12]];
  p.soil = "#eee2cc"; p.tones = BUFF; p.homes = DOMED;
  p.river(river);
  const cx = 0.12, cz = -0.46, h = 0.36, ring = box(cx - h, cz - h, cx + h, cz + h);
  p.wall(ring, { high: 0.072, every: 0.09, tower: 0.044, gates: [[cx, cz - h], [cx + h, cz], [cx, cz + h], [cx - h, cz]], tones: ["#f5e3c4"] });
  // Four markets from the four gates meet at the mosque.
  p.put("mosque", cx + 0.11, cz + 0.11, [0.19, 0.18, 0.19], 0, "#fbeed6");
  p.put("tell", cx - 0.2, cz - 0.24, [0.24, 0.22, 0.17], 0); p.wall(box(cx - 0.29, cz - 0.3, cx - 0.11, cz - 0.18), { high: 0.075, every: 0.09, tower: 0.045, y: 0.063, tones: ["#efd9b6"] });
  for (let i = 1; i < 6; i++) for (const [dx, dz, turn] of [[1, 0, 0], [-1, 0, 0], [0, 1, 1.571], [0, -1, 1.571]]) p.put("porch", cx + dx * i * 0.057 + (turn ? 0.018 : 0), cz + dz * i * 0.057 - (turn ? 0 : 0.018), [0.055, 0.15, 0.1], turn, "#f6e7cc");
  p.quarters(all(inner(ring), (x, z) => Math.abs(x - cx) > 0.042 && Math.abs(z - cz) > 0.042, beyond(cx + 0.11, cz + 0.11, 0.25, 0.25), beyond(cx - 0.2, cz - 0.24, 0.28, 0.21)), { size: 0.044, straight: true, at: [cx, cz], reach: 0.5, green: 0.02 });
  p.quarters((x, z) => [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([a, b]) => Math.hypot(x - cx - a * (h + 0.09), z - cz - b * (h + 0.07)) < 0.085), { green: 0.12, at: [cx, cz] });
  for (const x of [-0.5, -0.1, 0.35, 0.75]) p.stream([[x, lineZ(river, x)], [x + 0.03, 0.35], [x - 0.02, 0.75]], 0.013);
  // The south is all garden, the north bare.
  p.trees(1000, (_, z) => z > 0.02, 1.06, 0.062, ["tree1", "tree2", "tree1", "tree3"], 0.3);
}

function balkh(p: Plan, phase: number) {
  p.soil = "#efe1c8"; p.tones = CLAY; p.homes = DOMED;
  const radii = phase ? [0.5] : [0.7, 0.47, 0.25], stream: Spot[] = [[0.35, 1.05], [0.5, 0.8], [0.76, 0.45], [0.8, 0.1], [0.72, -0.35], [0.5, -0.75], [0.3, -1.05]];
  p.stream(stream, 0.03);
  const rings = radii.map((r, i) => p.ring(0, 0, r, r * 0.96, 0.05 - i * 0.01, 30));
  rings.forEach((ring, i) => p.wall(ring, { high: 0.05 + i * 0.012, every: 0.1, tower: 0.044, gates: (i === 2 ? [3, 18] : [2, 8, 14, 19, 25]).map((k) => ring[k]), tones: [["#efdab8", "#f3e0c0", "#f6e6ca"][i]] }));
  p.put("mosque", 0, 0, [0.21, 0.19, 0.21], 0.3, "#f9ead0");
  p.quarters(all((x, z) => within(rings[0], x, z), ...rings.map((ring): Free => (x, z) => off(ring, x, z, true) > 0.048), clear(0, 0, 0.145)), { streets: [0.42, 1.68, 2.93, 3.98, 5.24], green: phase ? 0.08 : 0.06 });
  if (!phase) p.quarters((x, z) => Math.hypot(x - 0.76, z + 0.42) < 0.13, { green: 0.2, at: [0.76, -0.42], reach: 0.3 });
  p.gardens(520, radii[0] + 0.07, 1.06, 0.064); p.rows(stream, 90, 0.05, 0.06, POPLARS);
}

const SUGHD: Spot[] = [[0.7, -0.78], [0.6, -0.68], [0.45, -0.5], [0.3, -0.4], [-0.05, -0.25], [-0.2, -0.1], [-0.3, 0], [-0.45, 0.15], [-0.65, 0.35], [-0.9, 0.5], [-1.05, 0.7]];
function bukhara(p: Plan, phase: number) {
  p.soil = "#efe2ca"; p.tones = BUFF; p.homes = DOMED;
  p.river(SUGHD);
  const cx = 0.3, cz = 0.32, ring = p.ring(cx, cz, 0.42, 0.42, 0.05), ax = -0.2, az = 0.22;
  p.put("citadel", ax, az, [0.25, 0.27, 0.25], -1.15, "#f9ead0");
  p.wall(ring, { high: 0.06, every: 0.12, gates: [1, 5, 9, 13, 15, 20, 24].map((i) => ring[i]), tones: ["#f5e3c4"] });
  // The sandy square lies open between the fortress and the town.
  p.put("mosque", 0.12, 0.23, [0.2, 0.18, 0.2], 0.1, "#fbeed6");
  if (phase) p.put("minaretr", 0.245, 0.11, [0.29, 0.25, 0.29]);
  p.quarters(all(inner(ring), beyond(0.12, 0.23, 0.26, 0.26), clear(0.245, 0.11, 0.05)), { at: [cx, cz], reach: 0.6, streets: [0.3, 1.3, 2.4, 4.6, 5.6], green: 0.04 });
  p.quarters((x, z) => Math.hypot(x - 0.2, z - 0.3) < p.edge(Math.atan2(z - 0.3, x - 0.2), 0.72, 0.1) && !within(p.ring(cx, cz, 0.48, 0.48, 0.05), x, z) && Math.hypot(x - ax, z - az) > 0.25 && x > -0.6, { green: 0.2, loose: 0.1 });
  p.rows(SUGHD, 170, 0.12, 0.062, POPLARS); p.gardens(200, 0.8, 1.06, 0.062, POPLARS);
}

function samarkand(p: Plan, phase: number) {
  const river: Spot[] = [[-1, -0.85], [-0.7, -0.7], [-0.35, -0.5], [-0.2, -0.3], [0, -0.05], [0.2, 0.1], [0.45, 0.22], [0.75, 0.3], [1.1, 0.36]];
  p.soil = "#eee3cc"; p.tones = BUFF; p.homes = DOMED; p.kinds = ["tree3", "tree3", "tree1", "tree3"];
  p.river(river);
  const cx = -0.4, cz = 0.36;
  if (phase === 1) { p.put("tellbare", cx, cz, [0.8, 0.12, 0.66], 0.4, "#e9e6df"); p.quarters((x, z) => Math.hypot(x + 0.1, z - 0.42) < 0.42 && Math.sin(x * 13) * Math.sin(z * 11) > 0.3, { green: 0.25, loose: 0.25 }); p.gardens(170, 0.3, 1.0, 0.062); return; }
  if (phase === 2) {
    const ring = p.ring(-0.22, 0.42, 0.5, 0.42, 0.05);
    p.wall(ring, { high: 0.06, every: 0.12, gates: [2, 9, 16, 23].map((i) => ring[i]), tones: ["#f1debb"] }); p.put("porches", -0.2, 0.36, [0.28, 0.36, 0.28], 0.5);
    p.quarters(all(inner(ring), clear(-0.2, 0.36, 0.2)), { at: [-0.22, 0.42], streets: [0.4, 2, 3.6, 5.2], green: 0.14 }); p.gardens(420, 0.62, 1.05, 0.066); return;
  }
  // The old city on its height, the suburb below it by the river.
  p.put("tell", cx, cz, [0.96, 0.2, 0.84], 0);
  const top = 0.058, high = p.ring(cx, cz, 0.34, 0.29, 0.03, 24);
  p.wall(high, { high: 0.068, every: 0.1, tower: 0.042, y: top, gates: [3, 9, 15, 21].map((i) => high[i]), tones: ["#f3e0bd"] });
  p.put("tell", cx + 0.02, cz - 0.17, [0.2, 0.2, 0.15], 0, p.soil, top); p.wall(p.ring(cx + 0.02, cz - 0.17, 0.075, 0.055, 0, 10), { high: 0.06, every: 0.07, y: top + 0.058, tones: ["#efd9b2"] });
  p.put("mosque", cx + 0.03, cz + 0.03, [0.17, 0.16, 0.17], 0.2, "#fbeed6", top);
  p.quarters(all((x, z) => Math.hypot((x - cx) / 0.3, (z - cz) / 0.25) < 1, clear(cx + 0.03, cz + 0.03, 0.12), clear(cx + 0.02, cz - 0.17, 0.115)), { size: 0.045, at: [cx, cz], reach: 0.5, y: top, green: 0.22 });
  const low: Spot[] = [[-0.02, 0.0], [0.42, 0.29], [0.4, 0.56], [0.18, 0.8], [-0.12, 0.9]];
  p.wall(low.slice(1), { high: 0.045, every: 0.12, open: true, gates: [[0.29, 0.68]], tones: ["#f5e3c4"] });
  p.quarters(all(inner([...low, [0.0, 0.62], [0.06, 0.4], [-0.02, 0.2]]), (x, z) => Math.hypot((x - cx) / 0.52, (z - cz) / 0.46) > 1), { green: 0.26, at: [0.1, 0.4] });
  p.rows(river, 250, 0.16, 0.066); p.trees(420, (x, z) => Math.hypot((x - cx) / 0.52, (z - cz) / 0.46) > 1 && (x > 0.44 || z > 0.86 || x < -0.7 || z < 0.05), 1.05, 0.068);
}

function jurjan(p: Plan) {
  const river: Spot[] = [[-0.05, -1.1], [-0.3, -0.95], [-0.35, -0.7], [-0.4, -0.5], [-0.46, -0.38], [-0.6, -0.34], [-0.9, -0.3], [-1.1, -0.3]];
  p.soil = "#ece2ca"; p.tones = CLAY; p.homes = DOMED;
  p.river(river);
  const main = p.ring(-0.02, -0.24, 0.36, 0.44, 0.06), small = p.ring(-0.68, -0.62, 0.21, 0.19, 0.05, 20);
  p.stream([[-0.36, -0.55], [-0.1, -0.44], [0.15, -0.3], [0.42, -0.24]], 0.014); p.stream([[-0.4, -0.45], [-0.18, -0.2], [0.05, 0.0], [0.2, 0.3]], 0.014);
  p.wall(main, { high: 0.058, every: 0.12, gates: [1, 5, 9, 13, 17, 22, 26].map((i) => main[i]), tones: ["#efdcbd"] });
  p.put("mosque", 0.02, -0.18, [0.21, 0.18, 0.19], 0.3, "#f8ead3"); p.put("hall", 0.16, -0.42, [0.15, 0.17, 0.14], 0.5, "#f8ead3");
  p.quarters(all(inner(main), clear(0.02, -0.18, 0.145), clear(0.16, -0.42, 0.1)), { at: [-0.02, -0.24], reach: 0.6, green: 0.08 });
  p.put("mosque", -0.68, -0.62, [0.12, 0.13, 0.12], 0.3, "#f8ead3"); p.wall(small, { high: 0.046, every: 0.12, gates: [small[2], small[11]], tones: ["#efdcbd"] });
  p.quarters(all(inner(small, 0.036), clear(-0.68, -0.62, 0.09)), { at: [-0.68, -0.62], reach: 0.3, green: 0.06 });
  p.bridge([-0.5, -0.58], [-0.27, -0.5], "boats");
  p.trees(820, (x, z) => !within(main, x, z) && off(main, x, z, true) > 0.05 && !within(small, x, z) && z < 0.6, 1.05, 0.066, ["tree1", "tree1", "tree2", "tree3"], 0.3);
}

function alexandria(p: Plan, phase: number) {
  p.soil = "#f3eee2"; p.tones = LIME; p.homes = STONE; p.kinds = PALMS;
  // The coast runs from north-east to south-west: `u` goes along it, `v` inland.
  const way = 0.56, c = Math.cos(way), s = Math.sin(way), at = (u: number, v: number): Spot => [0.02 + u * c + v * s, 0.0 - u * s + v * c], back = (x: number, z: number): Spot => { const a = x - 0.02; return [a * c - z * s, a * s + z * c]; };
  const ring: Spot[] = [at(-0.62, 0.1), at(0.5, 0.1), at(0.5, 0.44), at(-0.62, 0.46)];
  p.wall(ring, { high: 0.055, every: 0.12, gates: [at(0.5, 0.27), at(-0.62, 0.28), at(-0.05, 0.45), at(-0.05, 0.1)] });
  p.quarters(all(inner(ring), (x, z) => { const [u, v] = back(x, z); return Math.abs(v - 0.27) > 0.026 && Math.hypot(u + 0.2, v - 0.19) > 0.11 && Math.hypot(u - 0.22, v - 0.37) > 0.09; }), { straight: true, turn: way, at: at(0, 0.27), size: 0.046, green: 0.02 });
  p.put("mosque", ...at(-0.2, 0.19), [0.135, 0.15, 0.12], way, "#ffffff"); p.put("mosque", ...at(0.22, 0.37), [0.11, 0.14, 0.11], way, "#ffffff");
  // The island, the way out to it, and the lighthouse at its end.
  p.put("tellstone", ...at(-0.07, -0.275), [0.66, 0.045, 0.13], way, "#ece6d6"); p.put("tellstone", ...at(-0.24, -0.255), [0.2, 0.045, 0.15], way + 0.4, "#ece6d6");
  for (let i = 0; i < 6; i++) p.put("wallbridge", ...at(-0.1, 0.05 - i * 0.047), [0.05, 0.03, 0.07], way + Math.PI / 2);
  p.quarters((x, z) => { const [u, v] = back(x, z); return Math.abs(v + 0.275) < 0.028 && u > -0.3 && u < 0.1; }, { size: 0.036, at: at(-0.1, -0.27), turn: way, straight: true, reach: 0.3, y: 0.014, green: 0 });
  const [lx, lz] = at(0.23, -0.27);
  if (phase) p.put("enclosure", lx, lz, [0.07, 0.24, 0.1], way, "#fbf6ea", 0.014); else p.put("pharos", lx, lz, [0.3, 0.36, 0.3], way, "#ffffff", 0.013);
  p.trees(330, (x, z) => back(x, z)[1] > 0.52, 1.05, 0.062, PALMS);
}

function kairouan(p: Plan, phase: number) {
  p.soil = "#f3ead6"; p.tones = LIME; p.homes = [["house1", 5], ["house6", 5], ["house3", 4], ["house4", 2]]; p.kinds = OLIVES;
  const ring = p.ring(-0.02, 0.1, 0.5, 0.58, 0.05), mx = 0.15, mz = -0.13;
  p.wall(ring, { high: 0.055, every: 0.12, gates: [2, 8, 15, 20].map((i) => ring[i]), tones: ["#f8ecd4"] });
  if (phase) { p.put("mosque", mx, mz, [0.23, 0.23, 0.36], 0.2, "#fff8ec"); p.put("minaret3", mx - 0.035, mz - 0.19, [0.24, 0.27, 0.24], 0.2, "#fff4e0"); } else p.put("enclosure", mx, mz, [0.2, 0.17, 0.24], 0.2, "#f3e2c4");
  p.quarters(all(inner(ring), beyond(mx, mz - 0.01, 0.3, 0.46, 1.2)), { at: [-0.02, 0.1], streets: [0.5, 1.8, 3.3, 4.6], green: 0.01 });
  if (phase === 2) for (const [x, z, r] of [[-0.3, -0.74, 0.115], [-0.13, -0.86, 0.04]]) p.stream([[x, z]], r, false);
  p.trees(140, (x, z) => Math.hypot(x, z - 0.1) > 0.68 && (phase < 2 || Math.hypot(x + 0.28, z + 0.76) > 0.2), 1.05, 0.05, OLIVES, 0);
}

function cordoba(p: Plan, phase: number) {
  const river: Spot[] = [[-1.1, 0.5], [-0.75, 0.35], [-0.5, 0.22], [-0.1, 0.1], [0.1, 0.02], [0.3, -0.1], [0.6, -0.2], [0.85, -0.3], [1.1, -0.35]];
  p.soil = "#efe6d6"; p.tones = LIME; p.homes = WEST; p.kinds = ["tree1", "tree2", "tree2", "tree3"];
  p.river(river);
  const walls: Spot[] = [[-0.42, -0.72], [0.3, -0.8], [0.4, -0.22], [0.1, -0.06], [-0.1, 0.01], [-0.42, 0.11]];
  p.wall(walls, { high: 0.058, every: 0.12, gates: [[-0.06, -0.76], [-0.42, -0.3], [0.35, -0.5], [-0.03, -0.015]], tones: ["#f8efde"] });
  // The hall grows towards the river, and at last sideways; the court stays where it was.
  const turn = 0.3, long = [0, 0.1, 0.135, 0.19, 0.19][phase], wide = phase === 4 ? 0.27 : 0.17, mx = -0.09, mz = -0.33, c = Math.cos(turn), s = Math.sin(turn), at = (u: number, v: number): Spot => [mx + u * c + v * s, mz - u * s + v * c], shift = phase === 4 ? 0.05 : 0;
  if (phase) {
    p.put("yard", ...at(shift, 0.0), [wide, 0.4, 0.17], turn, "#fbf4e6"); p.put("aisles", ...at(shift, 0.05 + long / 2), [wide, 0.4, long], turn, "#fbf4e6");
    if (phase >= 3) p.put("minaret4", ...at(0, -0.055), [0.2, 0.19, 0.2], turn, "#fff8ea");
  }
  const [hx, hz] = at(shift, 0.0 + long / 2);
  p.quarters(all(inner(walls), phase ? beyond(hx, hz, wide + 0.06, long + 0.17, -turn) : clear(0, 0, 0)), { size: 0.046, at: [-0.05, -0.4], reach: 0.6, green: 0.04 });
  if (phase >= 2) p.quarters((x, z) => Math.hypot(x, z + 0.36) < p.edge(Math.atan2(z + 0.36, x), 0.74, 0.12) && (x < -0.48 || x > 0.42 + z * 0.02) && z < lineZ(river, x) - 0.08 && z > -0.95, { green: 0.16, loose: 0.08 });
  p.bridge([-0.035, 0.0], [0.03, 0.2], "stone", 0.036);
  p.quarters((x, z) => Math.hypot(x - 0.1, z - 0.32) < 0.14, { green: 0.2, at: [0.1, 0.32], reach: 0.3 });
  p.rows(river, 100, 0.08, 0.06); p.gardens(230, 0.75, 1.05, 0.058);
}

function seville(p: Plan, phase: number) {
  const river: Spot[] = [[1.05, -0.65], [0.7, -0.52], [0.3, -0.5], [0.1, -0.38], [-0.05, -0.2], [-0.1, 0], [-0.12, 0.2], [-0.2, 0.4], [-0.3, 0.55], [-0.35, 0.8], [-0.45, 1.05]];
  p.soil = "#efe6d4"; p.tones = LIME; p.homes = WEST; p.kinds = ["tree1", "tree1", "tree2"];
  p.river(river);
  const ring: Spot[] = [[0.18, -0.34], [0.5, -0.4], [0.78, -0.22], [0.86, 0.12], [0.7, 0.44], [0.36, 0.58], [0.04, 0.48], [0.0, 0.2], [0.03, -0.12]], mx = 0.22, mz = 0.26;
  p.wall(ring, { high: 0.056, every: 0.12, gates: [[0.64, -0.31], [0.82, -0.05], [0.53, 0.51], [0.0, 0.2]], tones: ["#f8ecd6"] });
  if (phase) { p.put("mosque", mx, mz, [0.21, 0.2, 0.26], Math.PI, "#fbf0dc"); p.put("minaret4", mx + 0.125, mz + 0.0, [0.32, 0.37, 0.32], 0, "#f6dfbf"); }
  else p.put("mosque", 0.4, 0.05, [0.16, 0.15, 0.15], 0, "#fbf0dc");
  p.quarters(all(inner(ring), phase ? beyond(mx + 0.02, mz - 0.01, 0.3, 0.36) : clear(0.4, 0.05, 0.12)), { size: 0.046, at: [0.42, 0.1], reach: 0.7, green: 0.06 });
  p.quarters((x, z) => x < lineX(river, z) - 0.08 && Math.hypot(x + 0.36, z - 0.05) < 0.17, { green: 0.12, at: [-0.36, 0.05], reach: 0.3 });
  p.rows(river, 90, 0.07, 0.058); p.trees(340, (x, z) => Math.hypot(x - 0.42, z - 0.1) > 0.56 && Math.hypot(x + 0.36, z - 0.05) > 0.2, 1.05, 0.056, undefined, 0.1);
}

function fez(p: Plan, phase: number) {
  const river: Spot[] = [[-0.95, -0.7], [-0.7, -0.6], [-0.4, -0.45], [-0.1, -0.5], [0.12, -0.48], [0.2, -0.3], [0.2, -0.05], [0.35, 0.1], [0.6, 0.2], [0.8, 0.4], [0.85, 0.7], [0.95, 1]];
  p.soil = "#efe7d8"; p.tones = LIME; p.homes = WEST; p.kinds = OLIVES;
  p.river(river);
  if (!phase) { p.trees(220, () => true, 1.0, 0.055, OLIVES, 0); p.quarters((x, z) => Math.hypot(x, z) < 0.09, { reach: 0.15 }); return; }
  const west = p.ring(-0.14, -0.06, 0.3, 0.34, 0.05, 22), east = p.ring(0.58, -0.2, 0.3, 0.3, 0.05, 22), inside: Free[] = [inner(west), inner(east)];
  if (phase === 1) { p.wall(west, { high: 0.055, every: 0.12, gates: [west[21], west[8], west[13]], tones: ["#f6e8d0"] }); p.wall(east, { high: 0.055, every: 0.12, gates: [east[10], east[2], east[17]], tones: ["#f6e8d0"] }); }
  else p.wall([[-0.2, -0.42], [0.1, -0.56], [0.55, -0.56], [0.88, -0.36], [0.94, -0.04], [0.72, 0.14], [0.36, 0.26], [0.1, 0.38], [-0.24, 0.36], [-0.48, 0.12], [-0.46, -0.2]], { high: 0.064, every: 0.12, gates: [[0.32, -0.56], [0.9, -0.2], [-0.07, 0.37], [-0.47, 0]], tones: ["#f3e2c6"] });
  for (const [x, z, k] of [[-0.02, -0.06, 1], [0.5, -0.17, 0.85]]) { p.put("mosque", x, z + 0.0135 * k, [0.17 * k, 0.16 * k, 0.193 * k], Math.PI, "#ffffff"); p.put("minaret4", x - 0.06 * k, z - 0.1 * k, [0.16, 0.14 * k, 0.16], 0, "#ffffff"); }
  const grown: Free = (x, z) => Math.hypot((x - 0.22) / 0.66, (z + 0.1) / 0.4) < 1;
  p.quarters(all((x, z) => inside.some((free) => free(x, z)) || (phase === 2 && grown(x, z) && z < 0.2), beyond(-0.02, -0.06, 0.24, 0.28), beyond(0.5, -0.17, 0.22, 0.25)), { size: 0.045, at: [0.2, -0.1], green: 0.02 });
  p.bridge([0.1, -0.17], [0.31, -0.2], "stone", 0.03);
  p.trees(260, (x, z) => Math.hypot((x - 0.22) / 0.8, (z + 0.1) / 0.6) > 1, 1.05, 0.054, OLIVES, 0.05);
}

function marrakesh(p: Plan, phase: number) {
  p.soil = "#f1dfcb"; p.tones = ROSE; p.homes = FLAT; p.kinds = ["palm"];
  const ring: Spot[] = [[-0.38, -0.5], [0.1, -0.58], [0.5, -0.4], [0.62, 0.02], [0.44, 0.42], [0.02, 0.56], [-0.4, 0.44], [-0.58, 0.04]], mx = -0.24, mz = 0.14;
  if (phase) p.wall(ring, { high: 0.074, every: 0.075, tower: 0.044, gates: [[-0.14, -0.54], [0.56, -0.19], [0.23, 0.49], [-0.49, 0.24], [-0.48, -0.23]], tones: ["#eec3a6"] });
  else p.wall(box(-0.42, -0.02, -0.14, 0.24), { high: 0.07, every: 0.09, gates: [[-0.14, 0.11]], tones: ["#f6e6d8"] });
  if (phase === 2) { p.put("mosque", mx, mz, [0.25, 0.2, 0.237], 0.1 + Math.PI, "#fbe6d6"); p.put("minaret4", mx + 0.145, mz - 0.03, [0.36, 0.42, 0.36], 0.1, "#f6d8c2"); }
  p.put("mosque", 0.14, -0.14, [0.17, 0.16, 0.16], 0.1, "#fbe6d6");
  p.quarters(all(phase ? inner(ring) : (x, z) => Math.hypot(x, z) < p.edge(Math.atan2(z, x), 0.42, 0.2) && !within(box(-0.46, -0.06, -0.1, 0.28), x, z), clear(0.14, -0.14, 0.12), phase === 2 ? beyond(mx + 0.02, mz, 0.36, 0.34, -0.1) : clear(0, 0, 0)), { streets: [0.6, 2.2, 3.5, 5], green: 0.06, tall: 0.95 });
  p.trees(820, (x, z) => z < -0.1 && Math.hypot(x, z) > 0.66, 1.08, 0.07, ["palm"], 0.4); p.gardens(120, 0.7, 1.05, 0.06, ["palm", "tree2"]);
}

function granada(p: Plan, phase: number) {
  p.soil = "#efe5d4"; p.tones = LIME; p.homes = WEST; p.kinds = ["tree1", "tree3", "tree2"];
  // Two hills with the valley of a stream between them: the Alhambra on the southern one, the old castle on the northern.
  const top = 0.066, ax = 0.24, az = 0.14, way = -0.12, turn = (list: Spot[]): Spot[] => list.map(([u, v]) => [ax + u * Math.cos(way) + v * Math.sin(way), az - u * Math.sin(way) + v * Math.cos(way)]);
  p.put("tell", ax + 0.05, az, [0.96, 0.23, 0.42], way); p.put("tell", -0.1, -0.5, [0.68, 0.2, 0.52], 0);
  const red = turn([[-0.2, 0], [-0.14, -0.07], [0.12, -0.08], [0.28, -0.05], [0.3, 0.05], [0.16, 0.1], [-0.02, 0.1], [-0.14, 0.07]]);
  if (phase) {
    p.wall(red, { high: 0.08, every: 0.08, tower: 0.055, tones: ["#eec0a0"], gates: [], y: top });
    const [[a, b], [c, d], [e, f]] = turn([[-0.11, 0], [0.04, 0.02], [0.17, 0]]);
    p.put("hall", a, b, [0.09, 0.24, 0.1], way + Math.PI / 2, "#f1c9ac", top); p.put("yard", c, d, [0.13, 0.4, 0.12], way, "#f8e0cc", top); p.put("yard", e, f, [0.12, 0.4, 0.11], way, "#f8e0cc", top);
  } else p.wall(turn([[-0.2, 0], [-0.13, -0.06], [-0.03, -0.06], [-0.03, 0.07], [-0.13, 0.06]]), { high: 0.05, every: 0.1, tones: ["#f1d3b8"], y: top });
  p.wall(p.ring(-0.1, -0.5, 0.24, 0.17, 0.03, 16), { high: 0.055, every: 0.1, tones: ["#f3dcc2"], y: 0.058 });
  p.quarters(inner(p.ring(-0.1, -0.5, 0.24, 0.17, 0.03, 16), 0.04), { size: 0.044, at: [-0.1, -0.5], reach: 0.3, green: 0.08, y: 0.058 });
  p.put("mosque", -0.44, 0.1, [0.18, 0.16, 0.17], 0.1, "#ffffff");
  p.quarters(all((x, z) => Math.hypot(x + 0.38, z - 0.04) < p.edge(Math.atan2(z, x + 0.38), 0.46, 0.12), clear(-0.44, 0.1, 0.125), (x, z) => !within(red, x, z) && off(red, x, z, true) > 0.13, (x, z) => Math.hypot((x + 0.1) / 0.37, (z + 0.5) / 0.29) > 1), { at: [-0.38, 0.04], green: 0.05 });
  p.trees(520, (x, z) => Math.hypot(x + 0.38, z - 0.04) > 0.5 && !within(red, x, z) && off(red, x, z, true) > 0.13 && Math.hypot((x + 0.1) / 0.38, (z + 0.5) / 0.3) > 1, 1.0, 0.056);
}

function tyre(p: Plan, phase: number) {
  p.soil = "#f3efe3"; p.tones = PALE; p.homes = [["house5", 5], ["house2", 3], ["house4", 2], ["house1", 3]];
  const cx = -0.42, cz = 0.02, ring = p.ring(cx, cz, 0.3, 0.36, 0.04, 26);
  // The rock stands out of the sea, with a neck to the land.
  p.put("tellstone", cx, cz, [0.66, 0.05, 0.78], 0, "#e6e3da"); p.put("tellstone", -0.1, 0.03, [0.44, 0.05, 0.2], 0, "#e6e3da");
  const mask = p.wet; p.wet = (x, z, room) => (Math.hypot((x - cx) / 0.36, (z - cz) / 0.42) < 1 || (x < 0.05 && x > -0.3 && Math.abs(z - 0.03) < 0.09) ? false : mask.call(p, x, z, room));
  if (phase === 0) {
    p.wall(ring, { high: 0.082, every: 0.085, tower: 0.048, gates: [ring[0]], y: 0.013 });
    p.put("mosque", cx - 0.02, cz - 0.02, [0.17, 0.17, 0.15], 0.1, "#ffffff", 0.013);
    p.quarters(all(inner(ring, 0.04), clear(cx - 0.02, cz - 0.02, 0.12)), { size: 0.044, tall: 1.55, at: [cx, cz], reach: 0.5, green: 0, y: 0.013 });
    p.quarters((x, z) => Math.hypot(x - 0.14, z - 0.03) < 0.12, { at: [0.14, 0.03], reach: 0.3, green: 0.2 });
  } else {
    for (let i = 0; i < 26; i += 1) if (p.roll() < 0.5) p.put("wall", ...ring[i], [0.075, 0.025 + p.roll() * 0.04, 0.12], -(i / 26) * TAU + Math.PI / 2, "#f3efe4", 0.013);
    p.quarters(all(inner(ring), (x, z) => Math.sin(x * 15) * Math.sin(z * 14) > 0.55), { size: 0.042, at: [cx, cz], reach: 0.5, y: 0.013, loose: 0.3, green: 0.1 });
  }
  p.trees(420, (x) => x > 0.1, 1.0, 0.058, ["tree2", "tree1", "palm"], 0.1);
}

function ramla(p: Plan, phase: number) {
  p.soil = "#f6ead0"; p.tones = LIME; p.homes = STONE; p.kinds = ["tree2", "tree1", "palm"];
  if (!phase) { p.trees(40, () => true, 0.9, 0.05, OLIVES, 0); p.quarters((x, z) => Math.hypot(x - 0.1, z + 0.1) < 0.13, { at: [0.1, -0.1], reach: 0.4, green: 0.2 }); return; }
  // Laid out at one time: a square of straight streets on sand.
  p.put("mosque", 0, 0, [0.24, 0.2, 0.26], Math.PI, "#ffffff"); if (phase === 2) p.put("minaret4", 0.0, -0.16, [0.22, 0.22, 0.22]);
  p.put("hall", 0.24, 0.06, [0.15, 0.18, 0.14], -Math.PI / 2, "#ffffff");
  p.quarters(all((x, z) => Math.max(Math.abs(x), Math.abs(z)) < 0.54 + 0.03 * Math.sin((x + z) * 9), beyond(0, -0.01, 0.31, 0.4), clear(0.24, 0.06, 0.1)), { straight: true, size: 0.05, streets: [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.785, 2.356, 3.927, 5.498], green: 0.04 });
  p.trees(230, (x, z) => Math.max(Math.abs(x), Math.abs(z)) > 0.62, 1.05, 0.058, undefined, 0.05);
}

function sanaa(p: Plan) {
  p.soil = "#ecdcc8"; p.tones = ["#fbe6d0", "#f6dcc2", "#f3d6ba", "#fdeedd"]; p.homes = SANA; p.kinds = ["tree1", "tree2"];
  const ring = p.ring(0, 0, 0.56, 0.42, 0.05, 28), plots: Spot[] = [[-0.3, 0.1], [0.08, -0.22], [0.34, 0.12], [-0.12, 0.27], [-0.34, -0.14]];
  p.wall(ring, { high: 0.055, every: 0.11, tower: 0.044, gates: [2, 8, 15, 22].map((i) => ring[i]), tones: ["#ecd0b0"] });
  p.put("mosque", 0.05, 0.05, [0.2, 0.15, 0.2], 0.1, "#fdf3e4");
  p.quarters(all(inner(ring, 0.05), clear(0.05, 0.05, 0.135), ...plots.map(([x, z]) => clear(x, z, 0.062))), { size: 0.05, green: 0.01, tall: 1.05, loose: 0.05 });
  // Each quarter had its garden behind the houses.
  for (const [x, z] of plots) for (let i = 0; i < 7; i++) p.tree(x + (p.roll() - 0.5) * 0.08, z + (p.roll() - 0.5) * 0.08, 0.05);
  p.gardens(110, 0.66, 1.0, 0.052);
}

/** What stands in a town of a region, where no plan is known: colour, kind of house, trees, and how close it is built. */
type Family = "sham" | "iraq" | "khurasan" | "misr" | "gharb" | "yaman";
function town(p: Plan, family: Family, size: "town" | "open" | "village") {
  const [soil, tones, homes, kinds] = ({
    sham: ["#f1ece1", PALE, STONE, ["tree2", "tree2", "tree1"]], iraq: ["#efe4ce", MUD, FLAT, PALMS], khurasan: ["#eee1ca", BUFF, DOMED, POPLARS],
    misr: ["#efe5d1", BUFF, [["house9", 2], ["house5", 3], ["house1", 4], ["house6", 3]], PALMS], gharb: ["#efe7d7", LIME, WEST, ["tree2", "tree1", "tree2"]], yaman: ["#eee1d0", MUD, [["house5", 4], ["house2", 3], ["house1", 4]], ["palm", "tree2", "tree2"]],
  } satisfies Record<Family, [string, string[], Homes, string[]]>)[family];
  p.soil = soil; p.tones = tones; p.homes = homes; p.kinds = kinds;
  if (size === "village") { p.quarters((x, z) => Math.hypot(x, z) < p.edge(Math.atan2(z, x), 0.17, 0.3), { green: 0.2, reach: 0.4 }); p.gardens(110, 0.18, 0.44); return; }
  const straight = family === "sham", r = size === "open" ? 0.6 : 0.56, mosque = () => p.put("mosque", 0, 0, [0.23, 0.2, 0.22], 0.2, tones[0]);
  if (size === "town" && family !== "iraq" && family !== "yaman") {
    const ring = family === "khurasan" ? box(-0.5, -0.5, 0.5, 0.5) : family === "sham" ? ([[-0.5, -0.4], [0.12, -0.5], [0.54, -0.34], [0.5, 0.42], [-0.05, 0.5], [-0.54, 0.3]] as Spot[]) : p.ring(0, 0, r, r * 0.9, 0.1);
    const far = ring.length > 12 ? [ring[2], ring[9], ring[16], ring[23]] : ring.map(([x, z], i): Spot => [(x + ring[(i + 1) % ring.length][0]) / 2, (z + ring[(i + 1) % ring.length][1]) / 2]).filter((_, i) => family !== "sham" || i % 3 !== 1);
    p.wall(ring, { high: 0.054, every: family === "khurasan" ? 0.1 : 0.14, gates: far, tones: [tones[0]] }); mosque();
    p.quarters(all(inner(ring), clear(0, 0, 0.155)), { straight, streets: far.map(([x, z]) => Math.atan2(z, x)), green: family === "khurasan" ? 0.09 : 0.04 });
  } else {
    mosque();
    p.quarters((x, z) => Math.hypot(x, z) > 0.155 && Math.hypot(x, z) < p.edge(Math.atan2(z, x), r, 0.18), { straight, streets: [0.5, 2.2, 3.7, 5.4], green: 0.07 });
  }
  p.gardens({ sham: 170, iraq: 420, khurasan: 280, misr: 330, gharb: 210, yaman: 130 }[family], 0.68, 1.05, family === "iraq" || family === "misr" ? 0.068 : 0.06);
}
const FAMILIES: Record<string, Family> = { Sham: "sham", Iraq: "iraq", Khuzistan: "iraq", Aqur: "sham", Egypt: "misr", Barqa: "misr", Maghrib: "gharb", Andalus: "gharb", Sicile: "gharb", Yemen: "yaman", "Jazirat al-Arab": "yaman", "Badiyat al-Arab": "yaman" };

/** The years at which each city changes its form, as in lib/rijal/cities.json, and its plan. */
export const CITIES: Record<string, { from: number[]; plan: (p: Plan, phase: number) => void }> = {
  BAGHDAD_443E333N_S: { from: [1, 145, 329, 488], plan: baghdad }, DIMASHQ_363E335N_S: { from: [1, 96, 616], plan: damascus },
  FUSTAT_312E300N_S: { from: [1, 265, 358, 572], plan: misr }, QAHIRA_312E300N_S: { from: [1, 265, 358, 572], plan: misr }, "region:مصر": { from: [1, 265, 358, 572], plan: misr },
  MAKKA_398E213N_S: { from: [1, 26, 169], plan: makka }, MADINA_396E244N_S: { from: [1, 29, 91, 678], plan: madina },
  BASRA_477E304N_S: { from: [17], plan: basra }, KUFA_443E320N_S: { from: [17, 580], plan: kufa }, NAYSABUR_587E361N_S: { from: [1, 287], plan: nishapur }, ISBAHAN_516E326N_S: { from: [1, 372, 481], plan: isfahan },
  HALAB_371E361N_S: { from: [1, 487, 610], plan: aleppo }, BAYTMAQDIS_352E317N_S: { from: [1, 72, 96, 407, 616], plan: jerusalem }, HIMS_367E347N_S: { from: [1], plan: homs }, HAMA_367E351N_S: { from: [1], plan: hama },
  MAWSIL_431E363N_S: { from: [1, 132, 568], plan: mosul }, HARRAN_390E368N_S: { from: [1, 132], plan: harran }, WASIT_463E321N_S: { from: [1, 84, 650], plan: wasit }, SAMARRA_438E342N_S: { from: [1, 221, 237, 279], plan: samarra },
  RAYY_515E356N_S: { from: [1, 158], plan: rayy }, HAMADHAN_485E347N_S: { from: [1], plan: hamadan }, MARW_621E376N_S: { from: [1, 132, 485, 552, 617], plan: marw }, HARA_621E343N_S: { from: [1], plan: herat }, BALKH_668E367N_S: { from: [1, 550], plan: balkh },
  BUKHARA_644E398N_S: { from: [1, 521], plan: bukhara }, SAMARQAND_670E396N_S: { from: [1, 617, 771], plan: samarkand }, JURJAN_549E373N_R: { from: [1], plan: jurjan },
  ISKANDARIYYA_299E311N_S: { from: [1, 724], plan: alexandria }, QAYRAWAN_101E357N_S: { from: [1, 221, 248], plan: kairouan }, QURTUBA_047W379N_S: { from: [1, 170, 234, 355, 377], plan: cordoba }, ISHBILIYYA_059W374N_S: { from: [1, 594], plan: seville },
  FAS_050W340N_S: { from: [1, 193, 462], plan: fez }, "x:مراكش": { from: [1, 520, 595], plan: marrakesh }, GHARNATA_035W372N_S: { from: [1, 635], plan: granada }, SUR_352E332N_S: { from: [1, 690], plan: tyre }, RAMLA_348E319N_S: { from: [1, 96, 718], plan: ramla }, SANA_442E153N_S: { from: [1], plan: sanaa },
};

/** Which form a city has in a year: a town drawn for one is right for every year of it. */
export const phaseOf = (place: string, year: number) => Math.max(0, (CITIES[place]?.from.filter((from) => from <= year).length ?? 1) - 1);

/** Mosques whose direction was settled by what is told of them, or that stand to the south as asked for: the plan's own turn is right. */
const SETTLED = /^(MAKKA|MADINA|ISHBILIYYA|FAS_|x:مراكش)/;
/** The way to Makka from the middle of a province, for places whose own is not known. In degrees from the north, to the east. */
const FROM: Record<Family, number> = { sham: 165, iraq: 205, khurasan: 235, misr: 136, gharb: 100, yaman: 330 };
/** The way to Makka from a place, by the shortest line over the globe, in radians from the north, to the east. */
export function wayToMakka(place: string, family: Family = "khurasan"): number {
  const RAD = Math.PI / 180, at = /_(\d{3})([EW])(\d{3})([NS])(_|$)/.exec(place === "region:مصر" ? "FUSTAT_312E300N_S" : place);
  if (!at) return FROM[family] * RAD;
  const lat = (Number(at[3]) / 10) * (at[4] === "S" ? -1 : 1) * RAD, east = (39.826 - (Number(at[1]) / 10) * (at[2] === "W" ? -1 : 1)) * RAD, makka = 21.4225 * RAD;
  return Math.atan2(Math.sin(east), Math.cos(lat) * Math.tan(makka) - Math.sin(lat) * Math.cos(east));
}

/** Where the hall of prayer is in each piece, as a bearing while the piece is not turned. An enclosure has none: its gate is away from Makka. */
const HALL: Record<string, number> = { mosque: 0, towered: Math.PI / 2, porches: Math.PI, enclosure: -Math.PI / 2 };
/** Of a piece beside a mosque, the part of its box that must be free of houses, to each side. */
const BESIDE: Record<string, [number, number]> = { hall: [0.48, 0.33], spiral: [0.34, 0.34] };
/** Turns the mosques of a town towards Makka, and with them their towers, and the governor's house where it stood against the hall (Basra, Kufa).
 *  Those whose direction is settled keep to the south. Houses and trees that would then stand in them are taken away. */
function faceMakka(p: Plan, place: string, way: number) {
  const spot = new THREE.Vector3(), quat = new THREE.Quaternion(), size = new THREE.Vector3(), turn = new THREE.Euler(), settled = SETTLED.test(place), gone = new Set<Plan["parts"][number]>();
  const vacate = (at: THREE.Matrix4, fw: number, fd: number, trees: boolean) => {
    at.decompose(spot, quat, size); turn.setFromQuaternion(quat, "YXZ");
    const { x, z } = spot, w = size.x * fw + 0.03, d = size.z * fd + 0.03, c = Math.cos(turn.y), s = Math.sin(turn.y), on = (px: number, pz: number) => Math.abs((px - x) * c - (pz - z) * s) < w && Math.abs((px - x) * s + (pz - z) * c) < d;
    for (const one of p.parts) if ((trees ? /^(house|tree|palm|porch$)/ : /^house/).test(one.piece) && on(one.at.elements[12], one.at.elements[14])) gone.add(one);
  };
  for (const part of p.parts) {
    const own = HALL[part.piece];
    if (own === undefined || (part.piece === "enclosure" && !/^QAYRAWAN/.test(place))) continue;
    part.at.decompose(spot, quat, size); turn.setFromQuaternion(quat, "YXZ");
    // The plans were drawn with the hall to the south. The common mosque has it at the other end of the piece, so some of them stand the wrong way round.
    const { x, z } = spot, w = size.x, d = size.z, was = part.piece === "mosque" && Math.cos(turn.y) > 0 ? turn.y + Math.PI : turn.y, now = settled ? was : own - way, by = now - was, c = Math.cos(by), s = Math.sin(by);
    part.at.compose(spot, quat.setFromAxisAngle(UP, now), size);
    if (settled && was === turn.y) continue;
    for (const one of p.parts) if (/^(minaret|spiral)/.test(one.piece) || (one.piece === "hall" && /^(BASRA|KUFA)/.test(place))) {
      const e = one.at.elements; if (Math.abs(e[12] - x) > w * 0.8 || Math.abs(e[14] - z) > d * 0.8) continue;
      one.at.premultiply(new THREE.Matrix4().makeRotationY(by).setPosition(x - x * c - z * s, 0, z + x * s - z * c));
      vacate(one.at, ...(BESIDE[one.piece] ?? [0.14, 0.14]), false);
    }
    vacate(part.at, part.piece === "towered" ? 0.53 : 0.5, part.piece === "towered" || part.piece === "enclosure" ? 0.35 : 0.5, true);
  }
  if (gone.size) p.parts.splice(0, p.parts.length, ...p.parts.filter((one) => !gone.has(one)));
}

export function planOf(hills: Hills | undefined, roll: () => number, place: string, year: number, size: "town" | "open" | "village", province: string): Plan {
  const p = new Plan(roll, place, hills), city = CITIES[place];
  if (city) city.plan(p, phaseOf(place, year)); else town(p, FAMILIES[province] ?? "khurasan", size);
  faceMakka(p, place, wayToMakka(place, FAMILIES[province]));
  return p;
}
