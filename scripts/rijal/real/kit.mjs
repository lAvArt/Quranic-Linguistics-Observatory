/**
 * Models the pieces of the towns for the view of a real place: public/rijal/real/walls.bin.
 *
 * usage: node scripts/rijal/real/kit.mjs <out folder> [piece ...]
 *
 * All is in metres, x to the right, y up, the front to +z. Names and outlines are those of
 * scripts/rijal/town_kit.py, so the plans of cityplans.ts set them out unchanged; `whole` is
 * the size a piece has there. What is recorded of a building is in lib/rijal/cities.json, and
 * nothing here adds to it: beams, spouts and mats are the common furniture of such houses.
 */
import path from "node:path";
import { arch, box, Clay, dome, drum, fewer, slope } from "./clay.mjs";
import { Pack, solid } from "./pack.mjs";

const [, , out, ...only] = process.argv, pack = new Pack();
/** What a corner is made of. */
const MUD = 0, WOOD = 1, MAT = 2, DARK = 3, CLOTH = 5, CLAYPOT = 6;
let seed = 1; const roll = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const { cos, sin, PI } = Math;

/** Plain parts: planks, beams, mats. */
class Joinery {
  position = []; normal = []; shade = []; stuff = []; index = [];
  face(p, stuff, shade) { const u = p[1].map((v, k) => v - p[0][k]), w = p[2].map((v, k) => v - p[0][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1, at = this.position.length / 3; p.forEach((q, i) => { this.position.push(...q); this.normal.push(...n.map((v) => v / l)); this.shade.push(Array.isArray(shade) ? shade[i] : shade); this.stuff.push(stuff); }); for (let i = 2; i < p.length; i++) this.index.push(at, at + i - 1, at + i); }
  /** A plank from a to b, `w` across and `h` high. */
  beam(a, b, w, h, stuff = WOOD, shade = 0.85, round = false) {
    const d = b.map((v, k) => v - a[k]), l = Math.hypot(...d), f = d.map((v) => v / l), s = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [f[2], 0, -f[0]].map((v) => v / Math.hypot(f[0], f[2])), u = [f[1] * s[2] - f[2] * s[1], f[2] * s[0] - f[0] * s[2], f[0] * s[1] - f[1] * s[0]].map((v) => -v), n = round ? 7 : 4;
    const ring = (c) => Array.from({ length: n }, (_, i) => { const t = (i / n) * 2 * PI + PI / n, k = round ? 1 : 1.414; return c.map((v, j) => v + s[j] * cos(t) * (w / 2) * k + u[j] * sin(t) * (h / 2) * k); }), A = ring(a), B = ring(b);
    const out_ = (q) => { const m = q[0].map((_, k) => (q[0][k] + q[1][k]) / 2 - (q[2] ? a[k] : 0)), w = q[1].map((v, k) => v - q[0][k]), z = q[2].map((v, k) => v - q[0][k]), c = [w[1] * z[2] - w[2] * z[1], w[2] * z[0] - w[0] * z[2], w[0] * z[1] - w[1] * z[0]]; return c[0] * m[0] + c[1] * m[1] + c[2] * m[2] > 0 ? q : [...q].reverse(); };
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.face(out_([A[i], A[j], B[j], B[i]]), stuff, shade); }
    const cap = (q, way) => { const w = q[1].map((v, k) => v - q[0][k]), z = q[2].map((v, k) => v - q[0][k]); this.face((w[1] * z[2] - w[2] * z[1]) * way[0] + (w[2] * z[0] - w[0] * z[2]) * way[1] + (w[0] * z[1] - w[1] * z[0]) * way[2] > 0 ? q : [...q].reverse(), stuff, shade); };
    cap(B, f); cap(A, f.map((v) => -v));
  }
  /** A sheet that sags, seen from both sides. */
  sheet(a, b, c, d, stuff, sag = 0.12, parts = 5) {
    const at = (u, v) => [0, 1, 2].map((k) => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v - (k === 1 ? sag * 4 * (u * (1 - u) + v * (1 - v)) * 0.5 : 0));
    for (let i = 0; i < parts; i++) for (let j = 0; j < parts; j++) { const q = [at(i / parts, j / parts), at((i + 1) / parts, j / parts), at((i + 1) / parts, (j + 1) / parts), at(i / parts, (j + 1) / parts)]; this.face(q, stuff, 0.95); this.face([...q].reverse(), stuff, 0.5); }
  }
  jar(x, y, z, h, r) { const prof = [[0.55, 0], [0.95, 0.3], [1, 0.52], [0.72, 0.8], [0.42, 0.9], [0.55, 1]], n = 9; for (let k = 1; k < prof.length; k++) for (let i = 0; i < n; i++) { const p = (j, m) => { const a = (j / n) * 2 * PI; return [x + cos(a) * r * prof[m][0], y + h * prof[m][1], z + sin(a) * r * prof[m][0]]; }; this.face([p(i, k - 1), p(i, k), p(i + 1, k), p(i + 1, k - 1)], CLAYPOT, 0.55 + 0.4 * prof[k][1]); } }
}

/** Writes one piece at two distances. `make` lays the clay and the joinery. */
function piece(name, whole, near, make, { cell = 0.075, faces = [4200, 950], bend = 0.075, still, wave, bare = false } = {}) {
  if (only.length && !only.includes(name)) return;
  seed = [...name].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
  const clay = new Clay(near, cell, { seed: (seed % 97) / 7, bend, still, wave }), parts = new Joinery();
  make(clay, parts);
  const none = { position: [], normal: [], index: [], shade: [], wear: [] }, skin = bare ? none : clay.skin(), told = [];
  faces.forEach((count, lod) => {
    const mesh = bare ? none : fewer(clay, skin, count), n = mesh.position.length / 3, coarse = lod > 0;
    const position = [...mesh.position, ...parts.position].map((v, i) => v / whole[i % 3]), index = [...mesh.index, ...parts.index.map((v) => v + n)];
    // The ways must follow the unlike sides of a piece.
    const normal = [...mesh.normal, ...parts.normal].map((v, i) => v * whole[i % 3]); for (let i = 0; i < normal.length; i += 3) { const l = Math.hypot(normal[i], normal[i + 1], normal[i + 2]) || 1; for (let k = 0; k < 3; k++) normal[i + k] /= l; }
    const stuff = [...new Array(n).fill(MUD), ...parts.stuff], wear = [...mesh.wear.map((v) => Math.round(v * 255)), ...parts.stuff.map(() => 0)];
    solid(pack, `${name}.${lod}`, { position, normal, index, shade: [...mesh.shade, ...parts.shade], more: { a: stuff, b: wear } });
    told.push(`${index.length / 3}${coarse ? "" : " near"}`);
  });
  console.log(name, clay.n.join("x"), "faces", skin.index.length / 3, "->", told.join(", "));
}

/** A block with its roof sunk behind the parapet. */
function block(c, x0, z0, x1, z1, y0, y1, { rim = 0.34, deep = 0.75, lean = 0.012 } = {}) { c.add(slope(x0, z0, x1, z1, y0, y1, lean, 0.1), 0.12); c.cut(box(x0 + rim + 0.06, y1 - deep, z0 + rim + 0.06, x1 - rim - 0.06, y1 + 1, z1 - rim - 0.06, 0.12), 0.08); }
/** Beam ends that come through a wall below the roof. `side` 1: the wall looks to x. */
function ends(p, from, to, y, wall, side, out_ = 0.34, step = 0.72) { for (let t = from + 0.4; t < to - 0.2; t += step * (0.88 + roll() * 0.24)) { const l = out_ * (0.7 + roll() * 0.6) * Math.sign(wall), h = y + (roll() - 0.5) * 0.06, a = side ? [wall - 0.1 * Math.sign(wall), h, t] : [t, h, wall - 0.1 * Math.sign(wall)], b = side ? [wall + l, h - 0.02, t] : [t, h - 0.02, wall + l]; p.beam(a, b, 0.15, 0.15, WOOD, 0.8, true); } }
/** A door: a deep way in, a frame, and leaves of planks. `s` 1 looks to +z, -1 to -z. */
function door(c, p, x, wall, w = 1.25, h = 2.25, { s = 1, side = false, flat = false, ajar = false } = {}) {
  const at = (u, y, d) => (side ? [wall + d * s, y, x + u] : [x + u, y, wall + d * s]), cut = [wall - 0.62 * s, wall + 0.3 * s].sort((a, b) => a - b);
  c.cut(arch(x, 0.02, w, h, ...cut, { side, flat }), 0.05);
  c.add(side ? box(...[wall - 0.2 * s, wall + 0.34 * s].sort((a, b) => a - b).flatMap((v, i) => (i ? [v, 0.17, x + w * 0.8] : [v, -0.1, x - w * 0.8]))) : box(x - w * 0.8, -0.1, Math.min(wall - 0.2 * s, wall + 0.34 * s), x + w * 0.8, 0.17, Math.max(wall - 0.2 * s, wall + 0.34 * s)), 0.05);
  const deep = -0.42, top = flat ? h : h - w * 0.36, dark = [at(-w / 2, 0.05, -0.58), at(w / 2, 0.05, -0.58), at(w / 2, h, -0.58), at(-w / 2, h, -0.58)];
  p.face((s > 0) !== side ? dark : dark.reverse(), DARK, 0.2);
  for (let k = 0; k < 5; k++) { if (ajar && k > 2) continue; const u = -w / 2 + (w * (k + 0.5)) / 5; p.beam(at(u, 0.08, deep), at(u, top + (flat ? 0 : 0.3 * (1 - Math.abs(u) / w)), deep), side ? 0.06 : w / 5 - 0.015, side ? w / 5 - 0.015 : 0.06, WOOD, 0.55 + roll() * 0.12); }
  p.beam(at(-w / 2 - 0.22, h + 0.14, 0.03), at(w / 2 + 0.22, h + 0.12, 0.03), 0.16, 0.18, WOOD, 0.8);
}
/** A window: a deep opening with a lintel, dark within, some behind bars of wood. */
function window_(c, p, x, y, wall, w = 0.62, h = 0.95, { s = 1, side = false, flat = true, bars = roll() < 0.6 } = {}) {
  const at = (u, v, d) => (side ? [wall + d * s, y + v, x + u] : [x + u, y + v, wall + d * s]);
  c.cut(arch(x, y, w, h, ...[wall - 0.5 * s, wall + 0.3 * s].sort((a, b) => a - b), { side, flat }), 0.045);
  const q = [at(-w / 2, 0, -0.42), at(w / 2, 0, -0.42), at(w / 2, h, -0.42), at(-w / 2, h, -0.42)]; p.face((s > 0) !== side ? q : q.reverse(), DARK, 0.15);
  if (flat && w > 0.4) p.beam(at(-w / 2 - 0.16, h + 0.06, 0), at(w / 2 + 0.16, h + 0.07, 0), 0.13, 0.12, WOOD, 0.78);
  if (bars && w > 0.4) { for (let k = 1; k < 4; k++) p.beam(at(-w / 2 + (w * k) / 4, 0.02, -0.16), at(-w / 2 + (w * k) / 4, h, -0.16), 0.045, 0.045, WOOD, 0.6); p.beam(at(-w / 2, h * 0.5, -0.15), at(w / 2, h * 0.5, -0.15), 0.05, 0.05, WOOD, 0.6); }
}
/** Rain goes off the roof by a spout of wood. */
const spout = (p, x, y, wall, side = false) => { const g = Math.sign(wall); p.beam(side ? [wall - 0.3 * g, y, x] : [x, y, wall - 0.3 * g], side ? [wall + 0.62 * g, y - 0.1, x] : [x, y - 0.1, wall + 0.62 * g], 0.17, 0.12, WOOD, 0.8); };
/** A shelter of palm mats on poles, for the hot hours. */
function shelter(p, x0, z0, x1, z1, y, h, stuff = MAT) { const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z], i) => [x, y + h + (i < 2 ? 0.12 : -0.1), z]); for (const [x, t, z] of c) p.beam([x, y - 0.1, z], [x + (roll() - 0.5) * 0.12, t + 0.08, z], 0.09, 0.09, WOOD, 0.8, true); p.beam(c[0], c[1], 0.07, 0.07, WOOD, 0.8, true); p.beam(c[3], c[2], 0.07, 0.07, WOOD, 0.8, true); const o = 0.25; p.sheet([x0 - o, c[0][1] + 0.05, z0 - o], [x1 + o, c[1][1] + 0.05, z0 - o], [x1 + o, c[2][1] + 0.05, z1 + o], [x0 - o, c[3][1] + 0.05, z1 + o], stuff, 0.14); }
/** Steps up to a roof. */
function steps(c, x0, z0, along, w, n, rise, tread = 0.3, y = 0) { for (let k = 0; k < n; k++) { const a = x0 + along * k * tread, b = a + along * (tread + 0.04); c.add(box(Math.min(a, b), y - 0.3, z0, Math.max(a, b), y + rise * (k + 1), z0 + w, 0.03), 0.03); } }
function ladder(p, a, b, w = 0.42) { const n = Math.floor(Math.hypot(...b.map((v, k) => v - a[k])) / 0.34); for (const s of [-1, 1]) p.beam([a[0] + (s * w) / 2, a[1], a[2]], [b[0] + (s * w) / 2, b[1], b[2]], 0.07, 0.07, WOOD, 0.85, true); for (let k = 1; k < n; k++) { const t = k / n, y = a.map((v, i) => v + (b[i] - v) * t); p.beam([y[0] - w / 2, y[1], y[2]], [y[0] + w / 2, y[1], y[2]], 0.05, 0.05, WOOD, 0.85, true); } }

const HOUSE = [10, 10, 10];

piece("house1", HOUSE, [-5.4, -0.3, -4.4, 5.7, 8.8, 4.7], (c, p) => {
  block(c, -5, -4, 5, 4, -0.6, 6.2); block(c, 0.6, -3.6, 4.4, -0.4, 5.2, 8.1, { rim: 0.26, deep: 0.45 });
  door(c, p, -1.8, 4, 1.3, 2.3); for (const x of [0.9, 2.6, 3.9]) window_(c, p, x, 3.6, 4, 0.55, 0.9); window_(c, p, -3.9, 1.6, 4, 0.3, 0.5, { bars: false });
  for (const z of [-2.4, 0.2, 2.2]) window_(c, p, z, 3.7, 5, 0.55, 0.9, { side: true }); for (const z of [-2, 1.4]) window_(c, p, z, 3.8, -5, 0.45, 0.75, { side: true, s: -1 });
  door(c, p, 2.4, -0.4, 0.9, 1.0, {}); window_(c, p, -2, 3.8, -4, 0.5, 0.8, { s: -1 }); window_(c, p, 2, 3.8, -4, 0.5, 0.8, { s: -1 });
  ends(p, -4.6, 4.6, 5.25, 4, false); ends(p, -3.6, 3.6, 5.3, 5, true); spout(p, -3.6, 5.52, 4); spout(p, 3.3, 5.5, -4); shelter(p, -4.2, -3.2, -1.2, 0, 5.4, 1.9);
  p.jar(-3.1, 0, 4.7, 0.75, 0.28); p.jar(-3.65, 0, 4.55, 0.55, 0.22);
});

piece("house2", HOUSE, [-5.4, -0.3, -4.9, 5.4, 9.2, 5], (c, p) => {
  block(c, -5, -4.5, 1, 4.5, -0.6, 8.4); block(c, 0.8, -4.5, 5, 2.5, -0.6, 4.9);
  door(c, p, -2, 4.5, 1.35, 2.4); for (const x of [-3.8, -2, -0.3]) window_(c, p, x, 5.2, 4.5, 0.62, 1.15, { flat: false }); window_(c, p, -3.9, 2, 4.5, 0.3, 0.55, { bars: false });
  door(c, p, 3.6, 2.5, 1.1, 2.1, { flat: true }); for (const z of [-3, -0.6, 2]) window_(c, p, z, 5.4, -5, 0.5, 0.9, { side: true, s: -1 }); for (const z of [-3, -0.8]) window_(c, p, z, 2.7, 5, 0.5, 0.8, { side: true }); window_(c, p, -2, 5.4, -4.5, 0.5, 0.9, { s: -1 }); window_(c, p, 3, 2.6, -4.5, 0.5, 0.8, { s: -1 });
  door(c, p, 1.6, 1, 0.01, 0.01); steps(c, 1.1, 2.6, 1, 1.05, 12, 0.36, 0.3); 
  ends(p, -4.6, 0.7, 7.45, 4.5, false); ends(p, -4.2, 2.2, 4.0, 5, true); ends(p, 1.3, 4.7, 4.05, 2.5, false, 0.3); spout(p, -4.4, 7.7, 4.5); spout(p, 1.5, 4.2, 5, true); shelter(p, 1.9, -3.9, 4.4, -1.4, 4.15, 1.8);
}, {});

piece("house3", HOUSE, [-6.8, -0.3, -6.5, 6.8, 8.4, 6.5], (c, p) => {
  // About a court.
  block(c, -6.5, -6.1, 6.5, -2.4, -0.6, 7.6); block(c, -6.5, 3.1, 6.5, 6.1, -0.6, 5.4); block(c, -6.5, -3, -3.5, 3.6, -0.6, 5.9); block(c, 3.5, -3, 6.5, 3.6, -0.6, 6.3);
  c.add(box(-3.6, -0.5, -2.6, 3.6, 0.08, 3.2, 0.03), 0.03);
  door(c, p, -1, 6.1, 1.5, 2.6); for (const x of [2.2, 4.3, -4.4]) window_(c, p, x, 2.9, 6.1, 0.5, 0.8);
  for (const x of [-2.2, 0, 2.2]) c.cut(arch(x, 0.1, 1.5, 3, -4.6, -2.0), 0.06); p.face([[-3.2, 0.1, -4.55], [3.2, 0.1, -4.55], [3.2, 3.1, -4.55], [-3.2, 3.1, -4.55]], DARK, 0.25);
  for (const x of [-2.2, 0, 2.2]) window_(c, p, x, 4.6, -2.4, 0.6, 1.05);
  for (const z of [-4.2, -1.5, 1.4]) { window_(c, p, z, 3.6, 6.5, 0.5, 0.85, { side: true }); window_(c, p, z, 3.4, -6.5, 0.5, 0.85, { side: true, s: -1 }); } window_(c, p, -3, 5, -6.1, 0.5, 0.9, { s: -1 }); window_(c, p, 3, 5, -6.1, 0.5, 0.9, { s: -1 });
  door(c, p, 0.4, 3.5, 1, 2, { side: true, s: -1, flat: true }); door(c, p, 0.8, -3.5, 1, 2, { side: true, flat: true });
  ends(p, -6.1, 6.1, 4.45, 6.1, false); ends(p, -3.2, 3.2, 6.7, -2.4 + 4.8, false, 0.001, 9); ends(p, -5.7, 3, 5.4, 6.5, true); spout(p, 5.2, 4.65, 6.1); spout(p, -4.9, 5.2, -6.5, true); shelter(p, -5.9, -1.6, -4.1, 1.6, 5.1, 1.8); p.jar(2.6, 0.08, -1.6, 0.8, 0.3); p.jar(2.9, 0.08, -1, 0.6, 0.24);
});

piece("house4", HOUSE, [-4.5, -0.3, -4.5, 4.5, 8, 4.7], (c, p) => {
  // One room under a dome.
  c.add(slope(-4.1, -4.1, 4.1, 4.1, -0.6, 4.7, 0.014, 0.12), 0.1); c.cut(box(-3.6, 4.35, -3.6, 3.6, 6, 3.6, 0.1), 0.06); c.add(drum(-0.2, 4.1, -0.2, 3.1, 2.95, 0.7, 0.12), 0.12); c.add(dome(-0.2, 4.6, -0.2, 2.85, 2.7), 0.1);
  door(c, p, 0, 4.1, 1.35, 2.35); window_(c, p, -1, 2.6, 4.1, 0.45, 0.75, { side: true }); window_(c, p, 1.6, 2.6, 4.1, 0.45, 0.75, { side: true }); window_(c, p, 0, 2.6, -4.1, 0.45, 0.75, { side: true, s: -1 }); window_(c, p, -2.6, 2.7, 4.1, 0.4, 0.6); window_(c, p, 1, 2.6, -4.1, 0.45, 0.75, { s: -1 });
  spout(p, 2.9, 4.42, 4.1); spout(p, -2.4, 4.42, -4.1, true); p.jar(-1.4, 0, 4.7, 0.7, 0.27);
});

piece("house5", HOUSE, [-5.6, -0.3, -5.3, 5.6, 10.6, 5.4], (c, p) => {
  block(c, -5.25, -4.2, 5.25, 1.8, -0.6, 9.7); block(c, -5.1, 1.4, 1.1, 5, -0.6, 5);
  door(c, p, -2, 5, 1.25, 2.3); for (const x of [-4, -2.4, 1.2, 2.8, 4.3]) window_(c, p, x, 6.5, 1.8, 0.6, 1.15); for (const x of [2, 3.8]) window_(c, p, x, 3.2, 1.8, 0.5, 0.85); window_(c, p, -4, 2.8, 5, 0.45, 0.75); window_(c, p, -0.2, 2.8, 5, 0.45, 0.75);
  for (const z of [-3, -0.8]) { window_(c, p, z, 6.4, 5.25, 0.5, 0.95, { side: true }); window_(c, p, z, 6.4, -5.25, 0.5, 0.95, { side: true, s: -1 }); window_(c, p, z, 3.2, 5.25, 0.4, 0.7, { side: true }); } for (const x of [-3, 0, 3]) window_(c, p, x, 6.4, -4.2, 0.5, 0.95, { s: -1 });
  ends(p, -4.9, 4.9, 8.75, 1.8, false); ends(p, -3.9, 1.6, 8.8, 5.25, true); ends(p, -4.8, 0.8, 4.05, 5, false, 0.3); spout(p, 4.6, 9, 1.8); spout(p, -4.7, 4.25, 5); door(c, p, 4.2, 1.8, 1.1, 2.1, { flat: true });
  shelter(p, 1.6, 2.2, 4.8, 4.6, 0, 2.7, CLOTH); ladder(p, [0.1, 4.3, 3.9], [0.1, 9.9, 1.75]); p.jar(1.6, 0, 2.6, 0.85, 0.32);
});

piece("house6", HOUSE, [-3.9, -0.3, -5.6, 4.2, 8.8, 5.6], (c, p) => {
  block(c, -3.5, -5.25, 3.5, 5.25, -0.6, 5.6); block(c, -3.5, -5.25, 3.5, -0.75, 4.6, 8);
  door(c, p, 0, 5.25, 1.35, 2.35); for (const x of [-2.3, 2.3]) window_(c, p, x, 3.2, 5.25, 0.5, 0.85); for (const z of [-3.6, 0, 3]) window_(c, p, z, 3.1, 3.5, 0.55, 0.9, { side: true }); for (const z of [-2.6, 1.8]) window_(c, p, z, 3.1, -3.5, 0.5, 0.8, { side: true, s: -1 });
  for (const x of [-1.8, 0.6]) window_(c, p, x, 5.9, -0.75, 0.6, 1.05, { flat: false }); door(c, p, 2.3, -0.75, 0.01, 0.01); for (const z of [-3.8, -2]) window_(c, p, z, 5.9, 3.5, 0.5, 0.9, { side: true }); window_(c, p, 0, 5.8, -5.25, 0.5, 0.9, { s: -1 });
  ends(p, -3.2, 3.2, 4.7, 5.25, false); ends(p, -0.4, 4.9, 4.75, 3.5, true); ends(p, -3.1, 3.1, 7.1, -0.75 * -1 - 1.5, false, 0.3); spout(p, 2.8, 4.9, 5.25); spout(p, 1.6, 4.9, -3.5, true); shelter(p, -2.8, 0.6, 0, 3.4, 4.85, 1.9); ladder(p, [2.3, 4.8, 0.6], [2.3, 8.2, -0.7]);
});

piece("house9", HOUSE, [-5.1, -0.3, -4.6, 5.1, 17.4, 4.9], (c, p) => {
  // The tall blocks of Misr: many storeys on one plot.
  block(c, -4.75, -4.25, 4.75, 4.25, -0.6, 14.4, { lean: 0.006 }); block(c, 0, -3.2, 4, 0.8, 13.4, 16.8, { rim: 0.28, deep: 0.5 }); door(c, p, -1, 4.25, 1.5, 2.6);
  for (let k = 0; k < 4; k++) { const y = 3.7 + k * 2.75; for (const u of k % 2 ? [-3, 0, 3] : [-2.6, 1, 3.2]) { window_(c, p, u, y, 4.25, 0.6, 1.2, { flat: k % 2 === 0 }); window_(c, p, u, y, -4.25, 0.55, 1.1, { s: -1 }); } for (const u of k % 2 ? [-2.4, 0, 2.4] : [-1.6, 1.6]) { window_(c, p, u, y, 4.75, 0.55, 1.1, { side: true }); window_(c, p, u, y, -4.75, 0.55, 1.1, { side: true, s: -1 }); } }
  ends(p, -4.4, 4.4, 13.5, 4.25, false); spout(p, 3.8, 13.7, 4.25); shelter(p, -4, -3, -0.8, 0.8, 13.7, 1.9);
}, { faces: [6500, 1500], cell: 0.085 });

piece("house10", HOUSE, [-6.4, -0.3, -6.4, 6.4, 7.2, 6.4], (c, p) => {
  // Four wings with tiled roofs that fall into the court.
  for (const [x0, z0, x1, z1] of [[-5.5, -5.5, 5.5, -2.7], [-5.5, 2.7, 5.5, 5.5], [-5.5, -5.5, -2.7, 5.5], [2.7, -5.5, 5.5, 5.5]]) c.add(slope(x0, z0, x1, z1, -0.6, 5, 0.004, 0.1), 0.05);
  c.add({ near: [-5.9, 3.8, -5.9, 5.9, 6.6, 5.9], at: (x, y, z) => { const r = Math.max(Math.abs(x), Math.abs(z)), top = 4.3 + (r - 2.4) * 0.55 + 0.05 * Math.abs(Math.sin((Math.abs(x) > Math.abs(z) ? z : x) * 7)); return Math.max((y - top) * 0.86, top - 0.45 - y, r - 5.85, 2.3 - r); } }, 0.03);
  door(c, p, -1, 5.5, 1.5, 2.6); window_(c, p, 2.8, 3, 5.5, 0.6, 1); window_(c, p, -3.8, 3, 5.5, 0.6, 1); for (const z of [-3, 0.4, 3]) { window_(c, p, z, 3, 5.5, 0.55, 0.9, { side: true }); window_(c, p, z, 3, -5.5, 0.55, 0.9, { side: true, s: -1 }); }
});

// What stands on the roofs, each its own small piece in metres: no two roofs of a town are then alike.
const ONE = [1, 1, 1], little = { cell: 0.07, faces: [900, 240] };
piece("roof-room", ONE, [-1.7, -0.3, -1.5, 1.7, 2.8, 1.5], (c, p) => { block(c, -1.4, -1.15, 1.4, 1.15, -0.2, 2.35, { rim: 0.2, deep: 0.3 }); door(c, p, -0.3, 1.15, 0.85, 1.75, { flat: true }); window_(c, p, 0, 1.1, 1.4, 0.4, 0.5, { side: true, bars: false }); ends(p, -1.2, 1.2, 1.9, 1.15, false, 0.22, 0.5); }, little);
piece("roof-upper", ONE, [-2.8, -0.3, -2.3, 2.8, 3.9, 2.3], (c, p) => { block(c, -2.4, -1.9, 2.4, 1.9, -0.2, 3.3, { rim: 0.26, deep: 0.45 }); door(c, p, 1.2, 1.9, 0.95, 1.95); for (const x of [-1.5, -0.3]) window_(c, p, x, 1, 1.9, 0.5, 0.95, { flat: false }); for (const s of [-1, 1]) window_(c, p, 0, 1, s * 2.4, 0.5, 0.9, { side: true, s }); ends(p, -2.1, 2.1, 2.75, 1.9, false, 0.28); spout(p, -1.9, 2.95, 1.9); }, { cell: 0.075, faces: [1800, 420] });
piece("roof-low", ONE, [-1.6, -0.2, -1.1, 1.6, 0.7, 1.1], (c) => { c.add(slope(-1.4, -0.9, 1.4, 0.9, -0.2, 0.42, 0.05, 0.1), 0.05); c.cut(box(-1.15, 0.2, -0.65, 1.15, 0.8, 0.65, 0.08), 0.05); c.add(dome(0.3, 0.05, 0, 0.7, 0.3), 0.1); }, little);
/** Joinery alone, without clay. */
const wares = (name, make) => piece(name, ONE, [-0.3, -0.3, -0.3, 0.3, 0.3, 0.3], (c, p) => make(p), { bare: true });
wares("roof-mats", (p) => { for (const [x, z, w, d, s] of [[-0.9, -0.4, 0.8, 1.2, MAT], [0.85, 0.3, 0.75, 1, MAT], [0.1, 1.2, 0.6, 0.45, CLOTH]]) p.beam([x - w, 0.04, z], [x + w, 0.045, z], d, 0.03, s, 0.95); for (const [x, z, r] of [[-1.1, -0.5, 0.42], [0.9, 0.2, 0.36]]) for (let i = 0; i < 9; i++) { const a = (i / 9) * 2 * PI, b = ((i + 1) / 9) * 2 * PI; p.face([[x + cos(a) * r, 0.05, z + sin(a) * r], [x, 0.05 + r * 0.5, z], [x + cos(b) * r, 0.05, z + sin(b) * r]], CLAYPOT, 0.9); } });
wares("roof-jars", (p) => { for (const [x, z, h, r] of [[0, 0, 0.8, 0.3], [0.6, 0.15, 0.6, 0.24], [0.25, 0.6, 0.5, 0.2], [-0.5, 0.35, 0.7, 0.26], [-0.45, -0.3, 0.42, 0.2]]) p.jar(x, 0, z, h, r); p.beam([-0.9, 0.04, -0.7], [0.3, 0.05, -0.7], 0.5, 0.05, MAT, 0.9); });
wares("roof-wood", (p) => { for (let i = 0; i < 16; i++) { const y = 0.05 + Math.floor(i / 6) * 0.1, z = -0.35 + (i % 6) * 0.13 + roll() * 0.05, l = 0.8 + roll() * 0.6; p.beam([-l, y, z + (roll() - 0.5) * 0.2], [l, y + 0.03, z + (roll() - 0.5) * 0.2], 0.08 + roll() * 0.05, 0.08, WOOD, 0.7 + roll() * 0.2, true); } });
wares("roof-shade", (p) => { shelter(p, -1.5, -1.1, 1.5, 1.1, 0, 1.9); p.beam([-0.9, 0.04, 0], [0.9, 0.05, 0], 1.3, 0.03, MAT, 0.7); p.jar(1.1, 0, 0.7, 0.55, 0.2); });
wares("roof-cloth", (p) => { shelter(p, -1.2, -1, 1.2, 1, 0, 1.75, CLOTH); });
wares("roof-line", (p) => { for (const x of [-1.6, 1.6]) p.beam([x, -0.1, 0], [x, 1.7, 0], 0.07, 0.07, WOOD, 0.8, true); p.beam([-1.6, 1.62, 0], [1.6, 1.62, 0], 0.025, 0.025, WOOD, 0.7); for (const [x, w, h] of [[-0.9, 0.42, 0.8], [0.05, 0.36, 1.05], [0.95, 0.4, 0.7]]) { const q = [[x - w, 1.62 - h, 0.05], [x + w, 1.62 - h, -0.04], [x + w, 1.62, 0], [x - w, 1.62, 0]]; p.face(q, CLOTH, 0.95); p.face([...q].reverse(), CLOTH, 0.8); } });
// A yard of low walls that leans on a house; a tree may stand in it.
piece("yard", ONE, [-3.6, -0.6, -3.1, 3.6, 2.5, 3.1], (c, p) => { for (const [a, b, d, e] of [[-3.3, 2.45, 3.3, 2.8], [-3.3, -2.8, -2.95, 2.8], [2.95, -2.8, 3.3, 2.8]]) c.add(slope(a, b, d, e, -0.5, 1.95, 0.012, 0.1), 0.08); door(c, p, 1.4, 2.8, 1, 1.7, { flat: true }); p.jar(-2.5, 0, 2, 0.7, 0.27); p.jar(-2, 0, 2.15, 0.5, 0.2); }, { cell: 0.09, faces: [1500, 380], bend: 0.09 });

// A length of town wall: mud brick that leans in, a walk behind the merlons.
piece("wall", [14, 11, 25.2], [-7.05, -0.3, -4.3, 7.05, 13.4, 4.3], (c, p) => {
  c.add({ near: [-7.6, -0.6, -4.1, 7.6, 11, 4.1], at: (x, y, z) => { const i = 0.075 * Math.max(0, y); return Math.max(Math.abs(z) - 4 + i - 0.12 * Math.sin((x / 14) * 2 * PI + 1) * (1 - y / 14), y - 10.9 - 0.1 * Math.sin((x / 7) * 2 * PI)) - 0.04; } }, 0.06);
  for (let k = 0; k < 6; k++) { const x = -7 + (k + 0.5) * (14 / 6); c.add(box(x - 0.78, 10.4, 2.35, x + 0.78, 12.55 + roll() * 0.25, 3.12, 0.16), 0.14); } c.add(box(-7.6, 10.4, 2.4, 7.6, 11.6, 3.08, 0.12), 0.1); c.add(box(-7.6, 10.4, -3.15, 7.6, 11.35, -2.7, 0.12), 0.1);
  // Worn places at the foot, and the holes of the old scaffolding.
  for (let k = 0; k < 6; k++) c.cut(dome(-6 + k * 2.3 + roll(), -0.4 + roll() * 0.6, 4.15, 0.9 + roll() * 0.6, 0.7 + roll() * 0.5), 0.3); for (const y of [3.4, 6.2, 8.8]) for (let k = 0; k < 5; k++) { const x = -5.6 + k * 2.8, z = 4 - 0.075 * y; p.face([[x - 0.09, y - 0.09, z + 0.06], [x + 0.09, y - 0.09, z + 0.06], [x + 0.09, y + 0.09, z + 0.05], [x - 0.09, y + 0.09, z + 0.05]], DARK, 0.3); }
}, { cell: 0.11, faces: [2600, 620], bend: 0.12, still: [1, 0, 0] });
piece("tower", [7.2, 11, 7.2], [-4.4, -0.3, -4.4, 4.4, 14.8, 4.4], (c, p) => {
  c.add(drum(0, -0.6, 0, 3.75, 2.85, 13.2, 0.12), 0.1); c.cut(drum(0, 11.5, 0, 2.3, 2.3, 3, 0.05), 0.06);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 2 * PI + 0.2, r = 2.62; c.add({ near: [cos(a) * r - 0.8, 12, sin(a) * r - 0.8, cos(a) * r + 0.8, 13.9, sin(a) * r + 0.8], at: (x, y, z) => { const u = x * cos(a) + z * sin(a) - r, v = -x * sin(a) + z * cos(a), qx = Math.abs(u) - 0.18, qz = Math.abs(v) - 0.5, qy = Math.abs(y - 13) - 0.62 - roll() * 0; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - 0.13; } }, 0.14); }
  for (const y of [4, 7.5, 10]) for (let i = 0; i < 7; i++) { const a = (i / 7) * 2 * PI + y, r = 3.75 - (y + 0.6) * 0.068 + 0.03, t = [-sin(a), 0, cos(a)], o = [cos(a) * r, y, sin(a) * r], q = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([u, v]) => [o[0] + t[0] * u * 0.09, o[1] + v * (y > 9 ? 0.4 : 0.09), o[2] + t[2] * u * 0.09]); p.face(q, DARK, 0.3); }
}, { cell: 0.1, faces: [2600, 620], bend: 0.12 });
piece("gate", [18, 12.3, 18], [-9.2, -0.3, -4.9, 9.2, 17.4, 4.9], (c, p) => {
  for (const s of [-1, 1]) { c.add(slope(Math.min(s * 3.6, s * 9), -4.5, Math.max(s * 3.6, s * 9), 4.5, -0.6, 15.4, 0.02, 0.15), 0.12); c.cut(box(Math.min(s * 4.2, s * 8.4), 14.2, -3.9, Math.max(s * 4.2, s * 8.4), 17, 3.9, 0.1), 0.08); for (let k = 0; k < 4; k++) for (const z of [-4, 4]) c.add(box(s * 6.3 - 2.2 + k * 1.47 - 0.42, 14.9, z - 0.3 - Math.sign(z) * 0.1, s * 6.3 - 2.2 + k * 1.47 + 0.42, 16.7, z + 0.3 - Math.sign(z) * 0.1, 0.13), 0.12); for (const z of [-2.2, 0, 2.2]) c.add(box(s * 8.55 - 0.3, 14.9, z - 0.42, s * 8.55 + 0.3, 16.7, z + 0.42, 0.13), 0.12); }
  c.add(box(-4, -0.6, -3.2, 4, 13.6, 3.2, 0.12), 0.1); c.cut(box(-3.6, 12.6, -2.7, 3.6, 15, 2.7, 0.1), 0.06); for (let k = 0; k < 4; k++) c.add(box(-3.1 + k * 1.75, 13, 2.75, -2.1 + k * 1.75, 14.9, 3.2, 0.13), 0.12);
  c.cut(arch(0, 0, 5.6, 9.2, 2.5, 4)); c.cut(arch(0, 0, 4.4, 7.4, -4, 4)); for (const s of [-1, 1]) for (const y of [6, 10.5]) window_(c, p, s * 6.3, y, 4.35 - y * 0.02, 0.3, 1.2, { bars: false });
  for (const s of [-1, 1]) { p.beam([s * 2.12, 0.05, 1.9], [s * 2.12, 5.6, 1.9], 0.1, 0.1); for (let k = 0; k < 6; k++) p.beam([s * 2.1, 0.12, 1.75 - k * 0.34], [s * 2.1, 5.3 + k * 0.12, 1.75 - k * 0.34], 0.09, 0.32, WOOD, 0.5); } ends(p, -3, 3, 11.2, 3.2, false, 0.5);
}, { cell: 0.13, faces: [5200, 1300], bend: 0.12 });

/** A row of arches along x or z: a wall with ways cut through it. */
function arcade(c, from, to, at, h, bays, { side = false, thick = 0.62, y = 0, wide = 0.74 } = {}) { const w = (to - from) / bays, a = at - thick / 2, b = at + thick / 2; c.add(side ? box(a, y - 0.4, from, b, y + h, to, 0.05) : box(from, y - 0.4, a, to, y + h, b, 0.05), 0.05); for (let k = 0; k < bays; k++) c.cut(arch(from + (k + 0.5) * w, y, w * wide, h * 0.8, a - 0.3, b + 0.3, { side }), 0.04); }

// The congregational mosque of the time: a walled court with arcades, and a deep hall whose middle aisle and small dome lead to the wall of prayer (-z).
piece("mosque", [46, 40, 44], [-23.6, -0.3, -22.8, 23.6, 11.6, 22.8], (c, p) => {
  for (const [a, b, d, e] of [[-23, -22, 23, -21], [-23, 21, 23, 22], [-23, -22, -22, 22], [22, -22, 23, 22]]) c.add(slope(a, b, d, e, -0.6, 7.3, 0.006, 0.12), 0.1);
  c.add(box(-22.4, -0.5, -21.6, 22.4, 0.12, 21.6, 0.03), 0.02);
  for (let k = 0; k < 5; k++) { const z = -17.6 + k * 4.1; arcade(c, -22.4, 22.4, z, 5.7, 14, { thick: 0.6 }); }
  c.add(box(-22.4, 5.3, -21.6, 22.4, 6.1, -0.9, 0.08), 0.08); for (let k = 0; k < 5; k++) c.add({ near: [-22.4, 5.8, -21.6 + k * 4.1, 22.4, 6.9, -17.4 + k * 4.1], at: (x, y, z) => { const u = Math.abs(z + 19.5 - k * 4.1); return Math.max((y - 6.75 + u * 0.32) * 0.95, Math.abs(x) - 22.2, 5.8 - y); } }, 0.12);
  c.add(box(-2.4, 5.4, -21, 2.4, 7.9, -0.9, 0.12), 0.1); c.add(drum(0, 6.8, -18.8, 2.7, 2.6, 1.8, 0.12), 0.12); c.add(dome(0, 8.4, -18.8, 2.5, 2.4), 0.1);
  arcade(c, -18.6, 18.6, 18, 5.2, 12); c.add(box(-22.4, 5, 17.7, 22.4, 5.8, 21.4, 0.08), 0.08);
  for (const s of [-1, 1]) { arcade(c, -1.2, 18.2, s * 18.4, 5.2, 6, { side: true }); c.add(box(Math.min(s * 18.1, s * 22.4), 5, -1.2, Math.max(s * 18.1, s * 22.4), 5.8, 21.4, 0.08), 0.08); }
  c.add(box(-1.4, 0, 7.6, 1.4, 0.8, 10.4, 0.06), 0.05); door(c, p, 0, 22, 2.6, 4.2); door(c, p, 9, 23, 2, 3.5, { side: true }); door(c, p, 9, -23, 2, 3.5, { side: true, s: -1 });
  for (let k = 0; k < 13; k++) { const u = -20 + k * 3.33; window_(c, p, u, 4.5, -22, 0.7, 1.3, { s: -1, flat: false }); if (Math.abs(u) > 2.6) window_(c, p, u, 4.6, 22, 0.6, 1.1, { flat: false }); } for (let k = 0; k < 6; k++) for (const s of [-1, 1]) window_(c, p, -19.5 + k * 3.8, 4.5, s * 23, 0.7, 1.3, { side: true, s, flat: false });
}, { cell: 0.15, faces: [26000, 8500], bend: 0.1 });

piece("hall", [34, 36, 34], [-17.4, -0.3, -10.6, 17.4, 18.4, 12], (c, p) => {
  block(c, -17, -10.2, 17, 10.2, -0.6, 12.4, { rim: 0.6, deep: 0.9, lean: 0.006 }); block(c, -6.8, -8.8, 6.8, 3.4, 11, 17.4, { rim: 0.5, deep: 0.8, lean: 0.006 });
  c.add(box(-14.2, -0.4, 9.8, 14.2, 10.2, 11.3, 0.1), 0.1); for (let k = 0; k < 7; k++) { const x = -12 + k * 4; c.cut(arch(x, 0.1, 2.9, 7.6, 8.2, 12), 0.05); p.face([[x - 1.5, 0.1, 8.35], [x + 1.5, 0.1, 8.35], [x + 1.5, 7.8, 8.35], [x - 1.5, 7.8, 8.35]], DARK, 0.3); }
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) window_(c, p, -7.6 + k * 3.7, 6.4, s * 17, 0.8, 1.7, { side: true, s, flat: false }); for (let k = 0; k < 8; k++) window_(c, p, -14 + k * 4, 6.4, -10.2, 0.8, 1.7, { s: -1, flat: false }); for (const x of [-4, 0, 4]) window_(c, p, x, 13.2, 3.4, 0.9, 1.9, { flat: false }); ends(p, -16.4, 16.4, 11.1, 10.2, false, 0.45, 1);
}, { cell: 0.14, faces: [11000, 3200], bend: 0.09 });
piece("enclosure", [60, 52, 60], [-31.8, -0.3, -20, 33.6, 8.4, 20], (c, p) => {
  for (const [a, b, d, e] of [[-30.5, -19.7, 30.5, -18.7], [-30.5, 18.7, 30.5, 19.7], [-30.5, -19.7, -29.5, 19.7], [29.5, -19.7, 30.5, 19.7]]) c.add(slope(a, b, d, e, -0.6, 5.3, 0.01, 0.15), 0.1);
  for (const x of [-28.8, 28.8]) for (const z of [-18, 18]) block(c, x - 2.1, z - 2.1, x + 2.1, z + 2.1, -0.6, 7.8); block(c, 28.5, -3.9, 31.6, 3.9, -0.6, 7.8); c.add(box(-30, -0.5, -19, 30, 0.1, 19, 0.03), 0.02); door(c, p, 0, 31.6, 3, 5, { side: true });
}, { cell: 0.16, faces: [5200, 1600], bend: 0.12 });
piece("porch", [10, 24, 10], [-5.15, -0.3, -1.6, 5.15, 5.6, 1.6], (c) => { arcade(c, -5.4, 5.4, 0.8, 4.6, 5, { thick: 0.5 }); c.add(box(-5.4, 4.2, -1.2, 5.4, 5.05, 1.05, 0.06), 0.06); c.add(box(-5.4, -0.5, -1.3, 5.4, 4.6, -0.95, 0.05), 0.05); }, { cell: 0.08, faces: [2600, 800], bend: 0.05, still: [1, 0, 0] });

console.log(((pack.write(path.join(out, only.length ? "walls-test.bin" : "walls.bin"))) / 1e6).toFixed(2), "MB");
