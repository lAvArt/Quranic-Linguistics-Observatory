import type { Plan } from "../cityplans";
import { isle, isleOf } from "./isle";
import { layered, METRES, REACH, smooth } from "./land";

/**
 * Where water lies about a town. The rivers of a plan are lines; here each gets a course:
 * it winds, gives way to whatever was built, is narrow between houses and wide where it is
 * free, and runs on over the land when the plan ends. All is kept as one number for each
 * place: how many metres it is from the shore, more than 0 in the water.
 */

/** Towns far from any sea or lake. On the map, where a day's road is a finger wide, a coast may touch them. */
const INLAND = /^(MAKKA|MADINA|BAYTMAQDIS|GHARNATA|RAMLA|QAYRAWAN|HAMADHAN|DIMASHQ|HIMS|HAMA|HALAB|HARRAN|RAYY|NAYSABUR|MARW|BALKH|ISBAHAN|SANA|region:)/;
/** What stands over water, and what stands in it. */
const OVER = /bridge|boats|wheel/, GROWN = /^(tree\d|palm)$/, GROUND = /^tell/;
/** The part of its box that a piece fills, to each side. */
export const FOOT: Record<string, [number, number]> = { wall: [0.5, 0.12], gate: [0.5, 0.2], porch: [0.5, 0.12], hall: [0.48, 0.33], enclosure: [0.5, 0.34], umayyad: [0.5, 0.33], towered: [0.52, 0.35], mosque: [0.5, 0.5] };

/** Half the side of the wide picture, and its cells. */
export const FAR = 1400, FPX = 512;
const NPX = 512, NONE = -40;
export interface Bank { x: number; z: number; nx: number; nz: number; half: number; small: boolean }
interface Foot { x: number; z: number; w: number; d: number; c: number; s: number; bridge: boolean }
type Spot = [x: number, z: number];
interface Course { at: Spot[]; half: number[]; small: boolean }

export class Water {
  readonly near = new Float32Array(NPX * NPX).fill(NONE);
  readonly far = new Float32Array(FPX * FPX).fill(NONE);
  /** Places along the rivers, for what grows there: their middle and the way across. */
  readonly banks: Bank[] = [];
  readonly any: boolean;
  private readonly feet: Foot[] = [];
  private readonly cells = new Map<number, Foot[]>();
  constructor(plan: Plan, place: string, dry: (x: number, z: number) => boolean, private readonly seed: number) {
    const rock = isleOf(plan, place);
    for (const { piece, at } of plan.parts) {
      if (GROWN.test(piece) || GROUND.test(piece)) continue;
      const e = at.elements;
      // What stands on the rock in the sea needs no land of its own.
      if (rock && isle(...rock.own(e[12] * METRES, e[14] * METRES)) > 0) continue;
      const sx = Math.hypot(e[0], e[1], e[2]) * METRES, sz = Math.hypot(e[8], e[9], e[10]) * METRES * (piece === "wall" ? 0.55 : 1), [w, d] = FOOT[piece] ?? [0.46, 0.46], turn = Math.atan2(-e[2], e[0]);
      const foot = { x: e[12] * METRES, z: e[14] * METRES, w: sx * w, d: sz * d, c: Math.cos(turn), s: Math.sin(turn), bridge: OVER.test(piece) };
      this.feet.push(foot);
      const r = Math.hypot(foot.w, foot.d) + 30;
      for (let i = Math.floor((foot.x - r) / 20); i <= Math.floor((foot.x + r) / 20); i++) for (let j = Math.floor((foot.z - r) / 20); j <= Math.floor((foot.z + r) / 20); j++) { const k = i * 1000 + j, list = this.cells.get(k) ?? []; list.push(foot); this.cells.set(k, list); }
    }
    const sea = !plan.rivers.length && !INLAND.test(place) && this.sea(plan, dry);
    const courses = [...plan.rivers.map((line) => this.course(line, 15, false)), ...plan.streams.filter((s) => s.points.length > 1).map((s) => this.course(s.points, Math.max(1.6, s.wide * METRES * 0.42), true))];
    for (const { points: [[x, z], ...more], wide } of plan.streams) if (!more.length) this.draw([[x * METRES, z * METRES], [x * METRES + 0.1, z * METRES]], [wide * METRES, wide * METRES]);
    for (const one of courses) { this.lead(one, courses); this.draw(one.at, one.half); this.settle(one); }
    this.spare();
    if (rock && sea) { const cell = (2 * REACH) / NPX; for (let j = 0; j < NPX; j++) for (let i = 0; i < NPX; i++) { const k = j * NPX + i; if (this.near[k] > -6) this.near[k] = Math.min(this.near[k], -isle(...rock.own((i + 0.5) * cell - REACH, (j + 0.5) * cell - REACH))); } }
    this.any = !!sea || courses.length > 0 || plan.streams.length > 0;
  }

  /** How far the nearest wall is, up to 30 metres, and the way from it. */
  private clear(x: number, z: number, bridges = false): [far: number, ux: number, uz: number] {
    let best = 30, ux = 0, uz = 0;
    for (const f of this.cells.get(Math.floor(x / 20) * 1000 + Math.floor(z / 20)) ?? []) {
      if (f.bridge !== bridges) continue;
      const dx = x - f.x, dz = z - f.z, u = dx * f.c - dz * f.s, v = dx * f.s + dz * f.c, a = Math.abs(u) - f.w, b = Math.abs(v) - f.d, out = Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0);
      if (out >= best) continue;
      best = out;
      // The way out of the box: straight from its side, or from its corner.
      const p = out > 0 ? Math.max(a, 0) * Math.sign(u) : a > b ? Math.sign(u) : 0, q = out > 0 ? Math.max(b, 0) * Math.sign(v) : a > b ? 0 : Math.sign(v), l = Math.hypot(p, q) || 1;
      ux = (p * f.c + q * f.s) / l; uz = (q * f.c - p * f.s) / l;
    }
    return [best, ux, uz];
  }

  /** Last, no water is left under any wall. */
  private spare() {
    const cell = (2 * REACH) / NPX;
    for (const f of this.feet) {
      if (f.bridge) continue;
      const r = Math.hypot(f.w, f.d) + 4, u = (f.x + REACH) / cell, v = (f.z + REACH) / cell, k = r / cell;
      for (let j = Math.max(0, Math.floor(v - k)); j <= Math.min(NPX - 1, v + k); j++) for (let i = Math.max(0, Math.floor(u - k)); i <= Math.min(NPX - 1, u + k); i++) {
        const at = j * NPX + i, d = this.near[at];
        if (d > -2) this.near[at] = Math.min(d, this.clear((i + 0.5) * cell - REACH, (j + 0.5) * cell - REACH)[0] - 1);
      }
    }
  }

  /** A line of the plan as a course: rounded, winding a little, pushed off the walls. */
  private course(line: Spot[], wide: number, small: boolean): Course {
    const long: number[] = [0], P = line.map(([x, z]): Spot => [x * METRES, z * METRES]);
    for (let i = 1; i < P.length; i++) long.push(long[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const n = Math.max(4, Math.round(long[long.length - 1] / 3)), at: Spot[] = [], from: Spot[] = [], k = this.seed + line[0][0] * 7.7;
    for (let i = 0, s = 0; i <= n; i++) {
      const d = (i / n) * long[long.length - 1];
      while (s < P.length - 2 && d > long[s + 1]) s++;
      const t = (d - long[s]) / (long[s + 1] - long[s] || 1), p = P[Math.max(0, s - 1)], q = P[s], r = P[s + 1], o = P[Math.min(P.length - 1, s + 2)], cut = (c: 0 | 1) => 0.5 * (2 * q[c] + (r[c] - p[c]) * t + (2 * p[c] - 5 * q[c] + 4 * r[c] - o[c]) * t * t + (3 * q[c] - p[c] - 3 * r[c] + o[c]) * t ** 3);
      const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1, side = ((layered(d / (small ? 22 : 62), k, 2) - 0.5) * (small ? 9 : 30)) * Math.min(1, i / 8, (n - i) / 8);
      at.push([cut(0) - ((r[1] - q[1]) / l) * side, cut(1) + ((r[0] - q[0]) / l) * side]);
      from.push([cut(0), cut(1)]);
    }
    const want = at.map((_, i) => wide * (0.72 + 0.56 * layered(i / (small ? 12 : 24), k + 5, 2)) + (small ? 1.2 : 4.5));
    for (let round = 0; round < 80; round++) {
      for (let i = 1; i < n; i++) {
        const [far, ux, uz] = this.clear(...at[i]), over = this.clear(...at[i], true)[0];
        if (far < want[i]) { const d = Math.min(1.4, (want[i] - far) * 0.35); at[i][0] += ux * d; at[i][1] += uz * d; }
        // Under a bridge it stays where the plan has it.
        if (over < 6 && far >= want[i]) { at[i][0] += (from[i][0] - at[i][0]) * 0.3; at[i][1] += (from[i][1] - at[i][1]) * 0.3; }
      }
      for (let i = 1; i < n; i++) for (const c of [0, 1] as const) at[i][c] += ((at[i - 1][c] + at[i + 1][c]) / 2 - at[i][c]) * 0.42;
    }
    const half = at.map((p, i) => {
      const w = want[i] - (small ? 1.2 : 4.5), [far] = this.clear(...p); let bridge = Infinity;
      for (const f of this.feet) if (f.bridge && Math.hypot(f.x - p[0], f.z - p[1]) < f.w + 12) { const all = this.feet.filter((g) => g.bridge && Math.hypot(g.x - p[0], g.z - p[1]) < 60); bridge = Math.max(3, all.reduce((sum, g) => sum + g.w, 0) - 2.5); break; }
      // A stream that meets a wall goes under it.
      return Math.min(small ? Math.max(w, 2.3) : w, small ? (far < 1.2 ? -1 : far - 0.6) : Math.max(1, far - (far < 5 ? 1.2 : 2.6)), bridge);
    });
    for (let round = 0; round < 6; round++) for (let i = 1; i < n; i++) half[i] = Math.min(half[i], (half[i - 1] + half[i] + half[i + 1]) / 3);
    return { at, half, small };
  }

  /** Beyond the plan a river goes on as rivers do in flat land. */
  private lead(one: Course, all: Course[]) {
    for (const end of [0, 1]) {
      const { at, half } = one, n = at.length, tip = at[end ? n - 1 : 0], back = at[end ? n - 9 : 8] ?? at[0], w = Math.max(half[end ? n - 9 : 8] ?? 2, one.small ? 1.5 : 9);
      const inside = Math.max(Math.abs(tip[0]), Math.abs(tip[1])) < 0.86 * METRES;
      // Where it runs into another it ends.
      if (inside && !one.small && all.some((o) => o !== one && !o.small && o.at.some(([x, z], i) => Math.hypot(x - tip[0], z - tip[1]) < o.half[i] + 12))) continue;
      if (inside && one.small) { for (let i = 0; i < 9 && i < n; i++) half[end ? n - 1 - i : i] *= i / 9; continue; }
      let way = Math.atan2(tip[1] - back[1], tip[0] - back[0]), [x, z] = tip;
      const k = this.seed * 1.3 + tip[0], bend = w * 11 + 60, turn = one.small ? 0.7 : 1.05, first = layered(k, 4, 1) < 0.5 ? 1 : -1;
      for (let s = 6; s < 1700; s += 6) {
        const out = Math.atan2(z, x), off = Math.atan2(Math.sin(out - way), Math.cos(out - way));
        way += off * 0.014;
        const a = way + first * turn * Math.sin(s / bend * 2.4) * Math.min(1, s / 220) + (layered(s / 130, k + 3, 2) - 0.5) * 1.3 * Math.min(1, s / 60);
        x += Math.cos(a) * 6; z += Math.sin(a) * 6;
        if (this.near_(x, z) > 9) break;
        const h = Math.min(w * (0.74 + 0.7 * layered(s / 95, k + 9, 2)) * (1 + Math.min(0.35, s / 2600)), Math.max(1.5, this.clear(x, z)[0] - 3));
        if (end) { at.push([x, z]); half.push(h); } else { at.unshift([x, z]); half.unshift(h); }
        if (Math.hypot(x, z) > FAR * 1.02) break;
      }
    }
  }
  private near_ = (x: number, z: number) => (Math.abs(x) < REACH && Math.abs(z) < REACH ? read(this.near, NPX, REACH, x, z) : read(this.far, FPX, FAR, x, z));

  private draw(at: Spot[], half: number[]) {
    for (const [field, px, reach] of [[this.near, NPX, REACH], [this.far, FPX, FAR]] as const) {
      const cell = (2 * reach) / px;
      for (let i = 1; i < at.length; i++) {
        const [ax, az] = at[i - 1], [bx, bz] = at[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-6, r = Math.max(half[i - 1], half[i]) + 22;
        const u0 = Math.max(0, Math.floor((Math.min(ax, bx) - r + reach) / cell)), u1 = Math.min(px - 1, Math.ceil((Math.max(ax, bx) + r + reach) / cell)), v0 = Math.max(0, Math.floor((Math.min(az, bz) - r + reach) / cell)), v1 = Math.min(px - 1, Math.ceil((Math.max(az, bz) + r + reach) / cell));
        for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
          const x = (u + 0.5) * cell - reach, z = (v + 0.5) * cell - reach, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = half[i - 1] + (half[i] - half[i - 1]) * t - Math.hypot(x - ax - dx * t, z - az - dz * t), k = v * px + u;
          if (d > field[k]) field[k] = d;
        }
      }
    }
  }
  private settle({ at, half, small }: Course) {
    for (let i = 1; i < at.length - 1; i++) { const dx = at[i + 1][0] - at[i - 1][0], dz = at[i + 1][1] - at[i - 1][1], l = Math.hypot(dx, dz) || 1; if (Math.hypot(...at[i]) < 640) this.banks.push({ x: at[i][0], z: at[i][1], nx: -dz / l, nz: dx / l, half: half[i], small }); }
  }

  /** A coast. The map has it in steps of thirty metres; here it is smooth, and it goes round what was built. */
  private sea(plan: Plan, dry: (x: number, z: number) => boolean): boolean {
    let much = 0;
    const wet = (x: number, z: number) => {
      const u = x + (layered(x / 60 + 3, z / 60, 2) - 0.5) * 44, v = z + (layered(x / 60, z / 60 + 8, 2) - 0.5) * 44, a = u / METRES, b = v / METRES;
      if (plan.charted) return Math.max(Math.abs(a), Math.abs(b)) < 1.06 ? plan.wet(a, b, 0) : !dry(a, b);
      return Math.hypot(x, z) > 0.6 * METRES && !dry(a, b);
    };
    for (const [field, px, reach] of [[this.near, NPX, REACH], [this.far, FPX, FAR]] as const) {
      const cell = (2 * reach) / px, r = Math.max(1, Math.round((plan.charted && reach === REACH ? 7 : 15) / cell)), f = new Float32Array(px * px);
      let n = 0;
      for (let j = 0; j < px; j += 2) for (let i = 0; i < px; i += 2) if (wet((i + 1) * cell - reach, (j + 1) * cell - reach)) { const k = j * px + i; f[k] = f[k + 1] = f[k + px] = f[k + px + 1] = 1; n += 4; }
      if (reach === FAR) much = n * cell * cell;
      // Once finely for the shore itself, once broadly for how far it is.
      const g = blur(f.slice(), px, r * 3), slope = (2 * r + 1) * cell * 1.1, broad = (6 * r + 1) * cell * 1.1;
      blur(f, px, r);
      for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
        const k = j * px + i; let d = (f[k] - 0.5) * slope; { const e = Math.abs(d); d = Math.sign(d) * (e + (Math.max(e, Math.abs(g[k] - 0.5) * broad) - e) * smooth(0.25, 0.48, Math.abs(f[k] - 0.5))); }
        if (reach === REACH && d > -6) d = Math.min(d, this.clear((i + 0.5) * cell - reach, (j + 0.5) * cell - reach)[0] - 4);
        field[k] = d;
      }
    }
    // A few specks are only the map's own small waters, which it shows larger than they are.
    if (much < 90000) { this.near.fill(NONE); this.far.fill(NONE); return false; }
    return true;
  }
}

export function read(field: Float32Array, px: number, reach: number, x: number, z: number) {
  const u = ((x + reach) / (2 * reach)) * px - 0.5, v = ((z + reach) / (2 * reach)) * px - 0.5, i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= px - 1 || j >= px - 1) return field[Math.max(0, Math.min(px - 1, j)) * px + Math.max(0, Math.min(px - 1, i))];
  const a = u - i, b = v - j, k = j * px + i;
  return (field[k] * (1 - a) + field[k + 1] * a) * (1 - b) + (field[k + px] * (1 - a) + field[k + px + 1] * a) * b;
}
export function blur(field: Float32Array, px: number, r: number) {
  const out = new Float32Array(field.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < px; j++) { let sum = 0; for (let i = -r; i <= r; i++) sum += field[j * px + Math.max(0, Math.min(px - 1, i))]; for (let i = 0; i < px; i++) { out[j * px + i] = sum / (2 * r + 1); sum += field[j * px + Math.min(px - 1, i + r + 1)] - field[j * px + Math.max(0, i - r)]; } }
    for (let i = 0; i < px; i++) { let sum = 0; for (let j = -r; j <= r; j++) sum += out[Math.max(0, Math.min(px - 1, j)) * px + i]; for (let j = 0; j < px; j++) { field[j * px + i] = sum / (2 * r + 1); sum += out[Math.min(px - 1, j + r + 1) * px + i] - out[Math.max(0, j - r) * px + i]; } }
  }
  return field;
}
