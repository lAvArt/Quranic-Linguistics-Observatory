import { arch, bow, box, Clay, dome, drum, fewer, open, slope } from "./clay.mjs";
import { Pack, solid } from "./pack.mjs";

/** What the makers of houses and of great buildings share: joinery, doors, windows, arches, and the writing of a piece. */

const only = process.argv.slice(3);
let pack = new Pack();
/** Pieces made from here on go into a new file. */
export const fresh = () => (pack = new Pack());
export const wanted = (name) => !only.length || only.includes(name), some = only.length > 0;
/** What a corner is made of; the stuff of each is in wallStuff, stuff.ts. */
export const MUD = 0, WOOD = 1, MAT = 2, DARK = 3, STONE = 4, CLOTH = 5, CLAYPOT = 6, BRICK = 7, LEAD = 8, GREEN = 9, TILE = 10, MARBLE = 11, GILT = 12;
let seed = 1; export const roll = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const { cos, sin, PI } = Math;

/** Plain parts: planks, beams, mats. */
class Joinery {
  position = []; normal = []; shade = []; stuff = []; index = []; lod = []; now = 0;
  /** What is seen only from near, and what stands for it from afar. */
  near(make) { this.now = 1; make(); this.now = 0; }
  far(make) { this.now = 2; make(); this.now = 0; }
  face(p, stuff, shade) { const u = p[1].map((v, k) => v - p[0][k]), w = p[2].map((v, k) => v - p[0][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1, at = this.position.length / 3; p.forEach((q, i) => { this.position.push(...q); this.normal.push(...n.map((v) => v / l)); this.shade.push(Array.isArray(shade) ? shade[i] : shade); this.stuff.push(stuff); this.lod.push(this.now); }); for (let i = 2; i < p.length; i++) this.index.push(at, at + i - 1, at + i); }
  /** A plank from a to b, `w` across and `h` high. */
  beam(a, b, w, h, stuff = WOOD, shade = 0.85, round = false) {
    const d = b.map((v, k) => v - a[k]), l = Math.hypot(...d), f = d.map((v) => v / l), s = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [f[2], 0, -f[0]].map((v) => v / Math.hypot(f[0], f[2])), u = [f[1] * s[2] - f[2] * s[1], f[2] * s[0] - f[0] * s[2], f[0] * s[1] - f[1] * s[0]].map((v) => -v), n = round ? 7 : 4;
    const ring = (c) => Array.from({ length: n }, (_, i) => { const t = (i / n) * 2 * PI + PI / n, k = round ? 1 : 1.414; return c.map((v, j) => v + s[j] * cos(t) * (w / 2) * k + u[j] * sin(t) * (h / 2) * k); }), A = ring(a), B = ring(b);
    const out_ = (q) => { const m = q[0].map((_, k) => (q[0][k] + q[1][k]) / 2 - (q[2] ? a[k] : 0)), w = q[1].map((v, k) => v - q[0][k]), z = q[2].map((v, k) => v - q[0][k]), c = [w[1] * z[2] - w[2] * z[1], w[2] * z[0] - w[0] * z[2], w[0] * z[1] - w[1] * z[0]]; return c[0] * m[0] + c[1] * m[1] + c[2] * m[2] > 0 ? q : [...q].reverse(); };
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.face(out_([A[i], A[j], B[j], B[i]]), stuff, shade); }
    const cap = (q, way) => { const w = q[1].map((v, k) => v - q[0][k]), z = q[2].map((v, k) => v - q[0][k]); this.face((w[1] * z[2] - w[2] * z[1]) * way[0] + (w[2] * z[0] - w[0] * z[2]) * way[1] + (w[0] * z[1] - w[1] * z[0]) * way[2] > 0 ? q : [...q].reverse(), stuff, shade); };
    cap(B, f); cap(A, f.map((v) => -v));
  }
  /** Turned on a wheel: a column, a dome. `prof` is [radius, height] from the foot up; where `sharp` the edges between its rings are hard. */
  turned(x, y, z, prof, n, stuff, { shade = 1, sharp = false, turn = 0 } = {}) {
    const ways = prof.map(([r, h], k) => { const a = prof[Math.max(0, k - 1)], b = prof[Math.min(prof.length - 1, k + 1)], l = Math.hypot(b[1] - a[1], b[0] - a[0]) || 1; return [(b[1] - a[1]) / l, (a[0] - b[0]) / l, r, h]; });
    if (!sharp) {
      const at = this.position.length / 3;
      prof.forEach(([r, h], m) => { for (let j = 0; j < n; j++) { const a = (j / n) * 2 * PI + turn, w = ways[m]; this.position.push(x + cos(a) * r, y + h, z + sin(a) * r); this.normal.push(cos(a) * w[0], w[1], sin(a) * w[0]); this.shade.push(shade); this.stuff.push(stuff); this.lod.push(this.now); if (m) { const b = at + m * n + j, c = at + m * n + ((j + 1) % n); this.index.push(b - n, b, c, b - n, c, c - n); } } });
      return;
    }
    for (let k = 1; k < prof.length; k++) for (let i = 0; i < n; i++) {
      const q = [[k - 1, i], [k, i], [k, i + 1], [k - 1, i + 1]], at = this.position.length / 3, l = Math.hypot(prof[k][1] - prof[k - 1][1], prof[k][0] - prof[k - 1][0]) || 1, own = [(prof[k][1] - prof[k - 1][1]) / l, (prof[k - 1][0] - prof[k][0]) / l];
      for (const [m, j] of q) { const a = (j / n) * 2 * PI + turn, w = sharp ? own : ways[m]; this.position.push(x + cos(a) * prof[m][0], y + prof[m][1], z + sin(a) * prof[m][0]); this.normal.push(cos(a) * w[0], w[1], sin(a) * w[0]); this.shade.push(shade); this.stuff.push(stuff); this.lod.push(this.now); }
      this.index.push(at, at + 1, at + 2, at, at + 2, at + 3);
    }
  }
  /** A column: a foot, a shaft that narrows, a plain head and the block that takes the arches. */
  column(x, y, z, h, r = 0.26, stuff = STONE) {
    const k = r / 0.26;
    this.near(() => { this.turned(x, y, z, [[0.4 * k, 0], [0.4 * k, 0.12], [0.33 * k, 0.2], [0.28 * k, 0.28], [0.27 * k, h * 0.45], [0.235 * k, h - 0.62], [0.28 * k, h - 0.55], [0.3 * k, h - 0.45], [0.42 * k, h - 0.16]], 10, stuff); this.beam([x, y + h - 0.2, z], [x, y + h + 0.06, z], 0.84 * k, 0.84 * k, stuff, 1); });
    this.far(() => { this.turned(x, y, z, [[0.33 * k, 0], [0.25 * k, h * 0.7], [0.42 * k, h]], 5, stuff); });
  }
  /** A roof of two slopes over x0..x1, z0..z1, its ridge along x or z; lead in sheets, tiles in rows. */
  gable(x0, x1, z0, z1, y, h, along, stuff, { row = stuff === TILE ? 0.42 : 1.1, over = 0.25 } = {}) {
    const flip = along === "z", a0 = flip ? z0 : x0, a1 = flip ? z1 : x1, b0 = (flip ? x0 : z0) - over, b1 = (flip ? x1 : z1) + over, m = (b0 + b1) / 2, eave = y - (h * over * 2) / (b1 - b0), P = (a, v, b) => (flip ? [b, v, a] : [a, v, b]);
    const put = (q, way, shade) => { const u = q[1].map((v, k) => v - q[0][k]), w = q[2].map((v, k) => v - q[0][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; this.face(n[0] * way[0] + n[1] * way[1] + n[2] * way[2] > 0 ? q : [...q].reverse(), stuff, shade); };
    for (const s of [-1, 1]) {
      const e = s < 0 ? b0 : b1, wide = Math.abs(e - m), up = P(0, wide, s * h);
      this.far(() => put([P(a0, eave, e), P(a1, eave, e), P(a1, y + h, m), P(a0, y + h, m)], up, 1));
      this.near(() => {
        const n = Math.max(1, Math.round((a1 - a0) / row)), t = (a1 - a0) / n;
        for (let i = 0; i < n; i++) {
          const a = a0 + i * t, lift = stuff === TILE ? 0.11 : 0.045, d = stuff === TILE ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.05, 0.1, 1], v = stuff === TILE ? [0, 0.8, 1, 0.8, 0] : [0, 1, 0, 0], slip = (hash2(i, s) - 0.5) * (stuff === TILE ? 0.07 : 0.03);
          for (let k = 1; k < d.length; k++) put([P(a + d[k - 1] * t, eave + v[k - 1] * lift + slip, e), P(a + d[k] * t, eave + v[k] * lift + slip, e), P(a + d[k] * t, y + h + v[k] * lift + slip, m), P(a + d[k - 1] * t, y + h + v[k - 1] * lift + slip, m)], up, stuff === TILE ? 0.72 + 0.28 * ((v[k - 1] + v[k]) / 2) : 1);
        }
        put([P(a0, eave - 0.14, e), P(a1, eave - 0.14, e), P(a1, eave + 0.06, e), P(a0, eave + 0.06, e)], P(0, 0, s), 0.8);
        put([P(a0, eave - 0.14, e), P(a1, eave - 0.14, e), P(a1, eave - 0.14, e - s * over), P(a0, eave - 0.14, e - s * over)], [0, -1, 0], 0.4);
      });
    }
  }
  /** A sheet that sags, seen from both sides. */
  sheet(a, b, c, d, stuff, sag = 0.12, parts = 5) {
    const at = (u, v) => [0, 1, 2].map((k) => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v - (k === 1 ? sag * 4 * (u * (1 - u) + v * (1 - v)) * 0.5 : 0));
    for (let i = 0; i < parts; i++) for (let j = 0; j < parts; j++) { const q = [at(i / parts, j / parts), at((i + 1) / parts, j / parts), at((i + 1) / parts, (j + 1) / parts), at(i / parts, (j + 1) / parts)]; this.face(q, stuff, 0.95); this.face([...q].reverse(), stuff, 0.5); }
  }
  jar(x, y, z, h, r) { const prof = [[0.55, 0], [0.95, 0.3], [1, 0.52], [0.72, 0.8], [0.42, 0.9], [0.55, 1]], n = 9; for (let k = 1; k < prof.length; k++) for (let i = 0; i < n; i++) { const p = (j, m) => { const a = (j / n) * 2 * PI; return [x + cos(a) * r * prof[m][0], y + h * prof[m][1], z + sin(a) * r * prof[m][0]]; }; this.face([p(i, k - 1), p(i, k), p(i + 1, k), p(i + 1, k - 1)], CLAYPOT, 0.55 + 0.4 * prof[k][1]); } }
}

const hash2 = (i, s) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
/**
 * Writes one piece at two distances. `make` lays the clay and the joinery; `more(stuff, near)` gives it another clay, of
 * another stuff, for what must not run into the first. In a great building (`whole` shade) what lies deep inside is dark.
 */
export function piece(name, whole, near, make, { cell = 0.075, faces = [4200, 950], bend = 0.075, still, wave, bare = false, stuff = MUD, deep = false } = {}) {
  if (!wanted(name)) return;
  seed = [...name].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
  const made = [{ clay: new Clay(near, cell, { seed: (seed % 97) / 7, bend, still, wave }), stuff, faces }], parts = new Joinery();
  make(made[0].clay, parts, (stuff_, near_, more = {}) => { const m = { clay: new Clay(near_, more.cell ?? cell, { seed: made.length * 3.7, bend: more.bend ?? bend, still, wave }), stuff: stuff_, faces: more.faces ?? [2000, 500] }; made.push(m); return m.clay; });
  const all = { cell, far: deep ? 11 : 5, at: (x, y, z) => { let d = 0.7; for (const m of made) d = Math.min(d, m.clay.at(x, y, z)); return d; } }, about = made.length > 1 || deep ? all : made[0].clay, told = [];
  if (!bare) for (const m of made) m.skin = m.clay.skin();
  if (deep) for (let i = 0; i < parts.shade.length; i++) { const p = parts.position.slice(i * 3, i * 3 + 3), n = parts.normal.slice(i * 3, i * 3 + 3); if (parts.stuff[i] !== DARK) parts.shade[i] *= open(about, p.map((v, k) => v + n[k] * cell * 0.8), n); }
  faces.forEach((_, lod) => {
    const out = { position: [], normal: [], index: [], shade: [], wear: [], stuff: [] };
    if (!bare) for (const m of made) { const mesh = fewer(m.clay, m.skin, m.faces[lod], about), n = out.position.length / 3; for (const k of ["position", "normal", "shade"]) for (const v of mesh[k]) out[k].push(v); for (const v of mesh.wear) { out.wear.push(Math.round(v * 255)); out.stuff.push(m.stuff); } for (const v of mesh.index) out.index.push(v + n); }
    const at = new Map(); parts.lod.forEach((l, i) => { if (l === 0 || l === lod + 1) { at.set(i, out.position.length / 3); for (let k = 0; k < 3; k++) { out.position.push(parts.position[i * 3 + k]); out.normal.push(parts.normal[i * 3 + k]); } out.shade.push(parts.shade[i]); out.wear.push(0); out.stuff.push(parts.stuff[i]); } });
    for (const i of parts.index) if (at.has(i)) out.index.push(at.get(i));
    const position = out.position.map((v, i) => v / whole[i % 3]);
    // The ways must follow the unlike sides of a piece.
    const normal = out.normal.map((v, i) => v * whole[i % 3]); for (let i = 0; i < normal.length; i += 3) { const l = Math.hypot(normal[i], normal[i + 1], normal[i + 2]) || 1; for (let k = 0; k < 3; k++) normal[i + k] /= l; }
    solid(pack, `${name}.${lod}`, { position, normal, index: out.index, shade: out.shade, more: { a: out.stuff, b: out.wear } });
    told.push(`${out.index.length / 3}${lod ? "" : " near"}`);
  });
  console.log(name, made.map((m) => m.clay.n.join("x")).join(" + "), "->", told.join(", "));
}

/** A block with its roof sunk behind the parapet. */
export function block(c, x0, z0, x1, z1, y0, y1, { rim = 0.34, deep = 0.75, lean = 0.012 } = {}) { c.add(slope(x0, z0, x1, z1, y0, y1, lean, 0.1), 0.12); c.cut(box(x0 + rim + 0.06, y1 - deep, z0 + rim + 0.06, x1 - rim - 0.06, y1 + 1, z1 - rim - 0.06, 0.12), 0.08); }
/** Beam ends that come through a wall below the roof. `side` 1: the wall looks to x. */
export function ends(p, from, to, y, wall, side, out_ = 0.34, step = 0.72) { for (let t = from + 0.4; t < to - 0.2; t += step * (0.88 + roll() * 0.24)) { const l = out_ * (0.7 + roll() * 0.6) * Math.sign(wall), h = y + (roll() - 0.5) * 0.06, a = side ? [wall - 0.1 * Math.sign(wall), h, t] : [t, h, wall - 0.1 * Math.sign(wall)], b = side ? [wall + l, h - 0.02, t] : [t, h - 0.02, wall + l]; p.beam(a, b, 0.15, 0.15, WOOD, 0.8, true); } }
/** A door: a deep way in, a frame, and leaves of planks. `s` 1 looks to +z, -1 to -z. */
export function door(c, p, x, wall, w = 1.25, h = 2.25, { s = 1, side = false, flat = false, ajar = false } = {}) {
  const at = (u, y, d) => (side ? [wall + d * s, y, x + u] : [x + u, y, wall + d * s]), cut = [wall - 0.62 * s, wall + 0.3 * s].sort((a, b) => a - b);
  c.cut(arch(x, 0.02, w, h, ...cut, { side, flat }), 0.05);
  c.add(side ? box(...[wall - 0.2 * s, wall + 0.34 * s].sort((a, b) => a - b).flatMap((v, i) => (i ? [v, 0.17, x + w * 0.8] : [v, -0.1, x - w * 0.8]))) : box(x - w * 0.8, -0.1, Math.min(wall - 0.2 * s, wall + 0.34 * s), x + w * 0.8, 0.17, Math.max(wall - 0.2 * s, wall + 0.34 * s)), 0.05);
  const deep = -0.42, top = flat ? h : h - w * 0.36, dark = [at(-w / 2, 0.05, -0.58), at(w / 2, 0.05, -0.58), at(w / 2, h, -0.58), at(-w / 2, h, -0.58)];
  p.face((s > 0) !== side ? dark : dark.reverse(), DARK, 0.2);
  for (let k = 0; k < 5; k++) { if (ajar && k > 2) continue; const u = -w / 2 + (w * (k + 0.5)) / 5; p.beam(at(u, 0.08, deep), at(u, top + (flat ? 0 : 0.3 * (1 - Math.abs(u) / w)), deep), side ? 0.06 : w / 5 - 0.015, side ? w / 5 - 0.015 : 0.06, WOOD, 0.55 + roll() * 0.12); }
  p.beam(at(-w / 2 - 0.22, h + 0.14, 0.03), at(w / 2 + 0.22, h + 0.12, 0.03), 0.16, 0.18, WOOD, 0.8);
}
/** A window: a deep opening with a lintel, dark within, some behind bars of wood. */
export function window_(c, p, x, y, wall, w = 0.62, h = 0.95, { s = 1, side = false, flat = true, bars = roll() < 0.6 } = {}) {
  const at = (u, v, d) => (side ? [wall + d * s, y + v, x + u] : [x + u, y + v, wall + d * s]);
  c.cut(arch(x, y, w, h, ...[wall - 0.5 * s, wall + 0.3 * s].sort((a, b) => a - b), { side, flat }), 0.045);
  const q = [at(-w / 2, 0, -0.42), at(w / 2, 0, -0.42), at(w / 2, h, -0.42), at(-w / 2, h, -0.42)]; p.face((s > 0) !== side ? q : q.reverse(), DARK, 0.15);
  if (flat && w > 0.4) p.beam(at(-w / 2 - 0.16, h + 0.06, 0), at(w / 2 + 0.16, h + 0.07, 0), 0.13, 0.12, WOOD, 0.78);
  if (bars && w > 0.4) { for (let k = 1; k < 4; k++) p.beam(at(-w / 2 + (w * k) / 4, 0.02, -0.16), at(-w / 2 + (w * k) / 4, h, -0.16), 0.045, 0.045, WOOD, 0.6); p.beam(at(-w / 2, h * 0.5, -0.15), at(w / 2, h * 0.5, -0.15), 0.05, 0.05, WOOD, 0.6); }
}
/** Rain goes off the roof by a spout of wood. */
export const spout = (p, x, y, wall, side = false) => { const g = Math.sign(wall); p.beam(side ? [wall - 0.3 * g, y, x] : [x, y, wall - 0.3 * g], side ? [wall + 0.62 * g, y - 0.1, x] : [x, y - 0.1, wall + 0.62 * g], 0.17, 0.12, WOOD, 0.8); };
/** A shelter of palm mats on poles, for the hot hours. */
export function shelter(p, x0, z0, x1, z1, y, h, stuff = MAT) { const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z], i) => [x, y + h + (i < 2 ? 0.12 : -0.1), z]); for (const [x, t, z] of c) p.beam([x, y - 0.1, z], [x + (roll() - 0.5) * 0.12, t + 0.08, z], 0.09, 0.09, WOOD, 0.8, true); p.beam(c[0], c[1], 0.07, 0.07, WOOD, 0.8, true); p.beam(c[3], c[2], 0.07, 0.07, WOOD, 0.8, true); const o = 0.25; p.sheet([x0 - o, c[0][1] + 0.05, z0 - o], [x1 + o, c[1][1] + 0.05, z0 - o], [x1 + o, c[2][1] + 0.05, z1 + o], [x0 - o, c[3][1] + 0.05, z1 + o], stuff, 0.14); }
/** Steps up to a roof. */
export function steps(c, x0, z0, along, w, n, rise, tread = 0.3, y = 0) { for (let k = 0; k < n; k++) { const a = x0 + along * k * tread, b = a + along * (tread + 0.04); c.add(box(Math.min(a, b), y - 0.3, z0, Math.max(a, b), y + rise * (k + 1), z0 + w, 0.03), 0.03); } }
export function ladder(p, a, b, w = 0.42) { const n = Math.floor(Math.hypot(...b.map((v, k) => v - a[k])) / 0.34); for (const s of [-1, 1]) p.beam([a[0] + (s * w) / 2, a[1], a[2]], [b[0] + (s * w) / 2, b[1], b[2]], 0.07, 0.07, WOOD, 0.85, true); for (let k = 1; k < n; k++) { const t = k / n, y = a.map((v, i) => v + (b[i] - v) * t); p.beam([y[0] - w / 2, y[1], y[2]], [y[0] + w / 2, y[1], y[2]], 0.05, 0.05, WOOD, 0.85, true); } }

/** A row of arches along x or z: a wall with ways cut through it. */
export function arcade(c, from, to, at, h, bays, { side = false, thick = 0.62, y = 0, wide = 0.74 } = {}) { const w = (to - from) / bays, a = at - thick / 2, b = at + thick / 2; c.add(side ? box(a, y - 0.4, from, b, y + h, to, 0.05) : box(from, y - 0.4, a, to, y + h, b, 0.05), 0.05); for (let k = 0; k < bays; k++) c.cut(arch(from + (k + 0.5) * w, y, w * wide, h * 0.8, a - 0.3, b + 0.3, { side }), 0.04); }


/** Round arches on columns, along x or z: the wall over them from `spring` up to `h`. `piers` stand in place of columns where a wall is of brick or clay. */
export function colonnade(c, p, from, to, at, { spring = 3, h = 5.2, bays, y = 0.1, side = false, thick = 0.6, r = 0.26, stuff = STONE, piers = 0, both = true, pointed = false } = {}) {
  const w = (to - from) / bays, a = at - thick / 2, b = at + thick / 2;
  c.add(side ? box(a, piers ? y - 0.4 : spring, from, b, h, to, 0.04) : box(from, piers ? y - 0.4 : spring, a, to, h, b, 0.04), 0.04);
  for (let k = 0; k < bays; k++) { const m = from + (k + 0.5) * w, wide = piers ? w - piers : w - r * 2.6; c.cut(pointed ? arch(m, piers ? y : spring - 1, wide, (piers ? spring - y : 1) + wide * 0.75, a - 0.4, b + 0.4, { side }) : bow(m, piers ? y : spring - 0.6, spring, wide, a - 0.4, b + 0.4, { side }), 0.03); }
  if (!piers) for (let k = both ? 0 : 1; k <= bays - (both ? 0 : 1); k++) { const m = from + k * w; p.column(side ? at : m, y, side ? m : at, spring - y, r, stuff); }
}
/** The doorway of a great building: tall, deep, with two leaves of planks; one may stand open. */
export function portal(c, p, x, wall, w, h, { s = 1, side = false, flat = false, step = true, ajar = false } = {}) {
  const at = (u, y, d) => (side ? [wall + d * s, y, x + u] : [x + u, y, wall + d * s]), top = flat ? h : h - w * 0.36;
  c.cut(arch(x, 0.02, w, h, ...[wall - 1.6 * s, wall + 0.6 * s].sort((a, b) => a - b), { side, flat }), 0.04);
  if (step) for (const [d, y] of [[0.75, 0.13], [0.4, 0.26]]) c.add(side ? box(...[wall - 0.5 * s, wall + d * s].sort((a, b) => a - b).flatMap((v, i) => (i ? [v, y, x + w * 0.75] : [v, -0.3, x - w * 0.75]))) : box(x - w * 0.75, -0.3, Math.min(wall - 0.5 * s, wall + d * s), x + w * 0.75, y, Math.max(wall - 0.5 * s, wall + d * s)), 0.03);
  const q = [at(-w / 2, 0.05, -0.85), at(w / 2, 0.05, -0.85), at(w / 2, h, -0.85), at(-w / 2, h, -0.85)]; p.face((s > 0) !== side ? q : q.reverse(), DARK, 0.2);
  for (const k of [-1, 1]) {
    if (ajar && k > 0) { p.beam(at((k * w) / 2 - 0.06, 0.1, -0.7), at((k * w) / 2 - 0.06, top, -0.7), side ? 0.8 : 0.07, side ? 0.07 : 0.8, WOOD, 0.6); continue; }
    const n = 4; for (let i = 0; i < n; i++) { const u = k * (w / 2) * ((i + 0.5) / n), up = flat ? h - 0.04 : top + (h - top) * 0.8 * (1 - (Math.abs(u) / w) * 1.4); p.beam(at(u, 0.1, -0.62), at(u, up, -0.62), side ? 0.08 : w / 2 / n - 0.015, side ? w / 2 / n - 0.015 : 0.08, WOOD, 0.6 + roll() * 0.15); }
    for (const v of [0.18, 0.5, 0.82]) p.beam(at(k * 0.05, v * top, -0.55), at((k * w) / 2, v * top, -0.55), 0.07, 0.16, WOOD, 0.75);
  }
}
export const save = (file) => (pack.write(file) / 1e6).toFixed(2);
