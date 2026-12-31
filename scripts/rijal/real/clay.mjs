/**
 * Shapes as a baker of mud brick would make them: solids are run together and cut away in a
 * field of distances, bent a little by noise, and only then given a skin. So every edge is
 * round and uneven, every wall has its thickness, and every opening its depth.
 */
import { MeshoptSimplifier } from "meshoptimizer";

await MeshoptSimplifier.ready;
const { min, max, abs, hypot, sqrt, floor } = Math;

const spin = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Even noise between -1 and 1. */
export function noise(x, y, z) {
  const i = floor(x), j = floor(y), k = floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k), mix = (a, b, t) => a + (b - a) * t;
  const row = (b, c) => mix(spin(i, j + b, k + c), spin(i + 1, j + b, k + c), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w) * 2 - 1;
}

const boxed = (x, y, z, b) => { const qx = abs(x - (b[0] + b[3]) / 2) - (b[3] - b[0]) / 2, qy = abs(y - (b[1] + b[4]) / 2) - (b[4] - b[1]) / 2, qz = abs(z - (b[2] + b[5]) / 2) - (b[5] - b[2]) / 2; return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0); };

/** Shapes are { near: the box they fill, at: how far a place is from them }. */
export const box = (x0, y0, z0, x1, y1, z1, r = 0.07) => { const b = [x0 + r, y0 + r, z0 + r, x1 - r, y1 - r, z1 - r]; return { near: [x0, y0, z0, x1, y1, z1], at: (x, y, z) => boxed(x, y, z, b) - r }; };
/** A round pier that may narrow upwards. */
export const drum = (cx, y0, cz, r0, r1, h, r = 0.07) => { const R = max(r0, r1), k = (r1 - r0) / h; return { near: [cx - R, y0, cz - R, cx + R, y0 + h, cz + R], at: (x, y, z) => { const a = hypot(x - cx, z - cz) - (r0 + k * (y - y0)) + r, b = abs(y - y0 - h / 2) - h / 2 + r; return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - r; } }; };
export const dome = (cx, y0, cz, r, h) => ({ near: [cx - r, y0, cz - r, cx + r, y0 + h, cz + r], at: (x, y, z) => { const a = (x - cx) / r, b = (y - y0) / h, c = (z - cz) / r, l = hypot(a, b, c); return max((l - 1) * min(r, h) * 0.9, y0 - y); } });
/** A pointed or a flat-headed way through, seen along z, or along x where `side` is set. */
export const arch = (c, y0, w, h, a, b, { side = false, flat = false } = {}) => {
  const spring = flat ? h : max(h * 0.3, h - w * 0.62), R = w * 0.72;
  const front = (u, v) => { if (flat) { const p = abs(u) - w / 2, q = abs(v - h / 2) - h / 2; return hypot(max(p, 0), max(q, 0)) + min(max(p, q), 0); } if (v < spring) return max(abs(u) - w / 2, -v); return hypot(abs(u) + R - w / 2, v - spring) - R; };
  const near = side ? [a, y0, c - w / 2, b, y0 + h, c + w / 2] : [c - w / 2, y0, a, c + w / 2, y0 + h, b];
  return { near, at: (x, y, z) => { const u = (side ? z : x) - c, d = side ? x : z, p = front(u, y - y0), q = abs(d - (a + b) / 2) - (b - a) / 2; return hypot(max(p, 0), max(q, 0)) + min(max(p, q), 0); } };
};
/** A round arch: straight from `foot` to `spring`, then half a circle as wide as the way. */
export const bow = (c, foot, spring, w, a, b, { side = false } = {}) => ({ near: side ? [a, foot, c - w / 2, b, spring + w / 2, c + w / 2] : [c - w / 2, foot, a, c + w / 2, spring + w / 2, b], at: (x, y, z) => { const u = (side ? z : x) - c, d = side ? x : z, p = y < spring ? max(abs(u) - w / 2, foot - y) : hypot(u, y - spring) - w / 2, q = abs(d - (a + b) / 2) - (b - a) / 2; return hypot(max(p, 0), max(q, 0)) + min(max(p, q), 0); } });
/** A wall that leans in as it rises. */
export const slope = (x0, z0, x1, z1, y0, y1, lean, r = 0.08) => ({ near: [x0, y0, z0, x1, y1, z1], at: (x, y, z) => { const i = lean * (y - y0); return boxed(x, y, z, [x0 + i + r, y0 - 1, z0 + i + r, x1 - i - r, y1 - r, z1 - i - r]) - r; } });

export class Clay {
  constructor(near, cell, { bend = 0.07, seed = 1, wave = 0.3, still = [] } = {}) {
    const pad = cell * 3; this.cell = cell;
    this.low = near.slice(0, 3).map((v) => v - pad);
    this.n = [0, 1, 2].map((k) => Math.ceil((near[k + 3] + pad - this.low[k]) / cell) + 1);
    const [a, b, c] = this.n; this.d = new Float32Array(a * b * c).fill(0.7); this.w = new Float32Array(a * b * c * 3);
    for (let k = 0, i = 0; k < c; k++) for (let j = 0; j < b; j++) for (let l = 0; l < a; l++, i++) {
      const p = this.spot(l, j, k), q = p.map((v) => v * wave + seed * 7.3), fine = p.map((v) => v * wave * 3.4 + seed * 3.1);
      for (let s = 0; s < 3; s++) this.w[i * 3 + s] = p[s] + (still[s] ? 0 : bend * (0.72 * noise(q[0] + s * 31, q[1], q[2]) + 0.28 * noise(fine[0], fine[1] + s * 17, fine[2])));
    }
  }
  spot(i, j, k) { return [this.low[0] + i * this.cell, this.low[1] + j * this.cell, this.low[2] + k * this.cell]; }
  each(near, does) {
    const reach = 0.7, a = [0, 1, 2].map((s) => max(0, floor((near[s] - reach - this.low[s]) / this.cell))), b = [0, 1, 2].map((s) => min(this.n[s] - 1, Math.ceil((near[s + 3] + reach - this.low[s]) / this.cell)));
    for (let k = a[2]; k <= b[2]; k++) for (let j = a[1]; j <= b[1]; j++) { let i = (k * this.n[1] + j) * this.n[0] + a[0]; for (let l = a[0]; l <= b[0]; l++, i++) does(i, this.w[i * 3], this.w[i * 3 + 1], this.w[i * 3 + 2]); }
    return this;
  }
  /** Laid on, and run into what is there. */
  add(shape, k = 0.1) { return this.each(shape.near, (i, x, y, z) => { const a = this.d[i], b = shape.at(x, y, z), h = max(k - abs(a - b), 0) / k; this.d[i] = min(a, b) - (h * h * k) / 4; }); }
  cut(shape, k = 0.05) { return this.each(shape.near, (i, x, y, z) => { const a = this.d[i], b = -shape.at(x, y, z), h = max(k - abs(a - b), 0) / k; this.d[i] = max(a, b) + (h * h * k) / 4; }); }
  at(x, y, z) {
    const u = (x - this.low[0]) / this.cell, v = (y - this.low[1]) / this.cell, w = (z - this.low[2]) / this.cell, i = floor(u), j = floor(v), k = floor(w), [a, b] = this.n;
    if (i < 0 || j < 0 || k < 0 || i >= a - 1 || j >= b - 1 || k >= this.n[2] - 1) return 0.7;
    const f = u - i, g = v - j, h = w - k, o = (k * b + j) * a + i, d = this.d, mix = (p, q, t) => p + (q - p) * t;
    return mix(mix(mix(d[o], d[o + 1], f), mix(d[o + a], d[o + a + 1], f), g), mix(mix(d[o + a * b], d[o + a * b + 1], f), mix(d[o + a * b + a], d[o + a * b + a + 1], f), g), h);
  }
  /** The skin, one corner for each cell that the surface goes through. */
  skin() {
    const [a, b, c] = this.n, d = this.d, at = new Int32Array(a * b * c).fill(-1), P = [], I = [], o = [0, 1, a, a + 1, a * b, a * b + 1, a * b + a, a * b + a + 1];
    for (let k = 0; k < c - 1; k++) for (let j = 0; j < b - 1; j++) for (let i = 0; i < a - 1; i++) {
      const q = (k * b + j) * a + i; let mask = 0; for (let e = 0; e < 8; e++) if (d[q + o[e]] < 0) mask |= 1 << e;
      if (!mask || mask === 255) continue;
      let x = 0, y = 0, z = 0, n = 0;
      for (let e = 0; e < 8; e++) for (const s of [1, 2, 4]) if (!(e & s) && ((mask >> e) & 1) !== ((mask >> (e | s)) & 1)) { const p = d[q + o[e]], r = d[q + o[e | s]], t = p / (p - r); x += (e & 1) + (s === 1 ? t : 0); y += ((e >> 1) & 1) + (s === 2 ? t : 0); z += ((e >> 2) & 1) + (s === 4 ? t : 0); n++; }
      at[q] = P.length / 3; P.push(...[i + x / n, j + y / n, k + z / n].map((v, s) => this.low[s] + v * this.cell));
    }
    const quad = (p, q, r, s, turn) => (turn ? I.push(p, r, q, q, r, s) : I.push(p, q, r, q, s, r));
    for (let k = 1; k < c - 1; k++) for (let j = 1; j < b - 1; j++) for (let i = 1; i < a - 1; i++) {
      const q = (k * b + j) * a + i, s = d[q] < 0;
      if (s !== d[q + 1] < 0) quad(at[q - a - a * b], at[q - a * b], at[q - a], at[q], !s);
      if (s !== d[q + a] < 0) quad(at[q - 1 - a * b], at[q - 1], at[q - a * b], at[q], !s);
      if (s !== d[q + a * b] < 0) quad(at[q - 1 - a], at[q - a], at[q - 1], at[q], !s);
    }
    return { position: Float32Array.from(P), index: Uint32Array.from(I) };
  }
  way(x, y, z) { const e = this.cell, g = [this.at(x + e, y, z) - this.at(x - e, y, z), this.at(x, y + e, z) - this.at(x, y - e, z), this.at(x, y, z + e) - this.at(x, y, z - e)], l = hypot(...g) || 1; return g.map((v) => v / l); }
}

const WAYS = Array.from({ length: 40 }, (_, i) => { const y = (i + 0.5) / 40, a = i * 2.39996, f = sqrt(1 - y * y); return [Math.cos(a) * f, Math.sin(a) * f, y]; });
/** How open a place on the skin is: 1 under the whole sky, less in corners and openings. */
export function open(clay, p, n, far = clay.far ?? 5) {
  const t = abs(n[1]) < 0.9 ? [n[2], 0, -n[0]] : [1, 0, 0], l = hypot(...t), T = t.map((v) => v / l), B = [n[1] * T[2] - n[2] * T[1], n[2] * T[0] - n[0] * T[2], n[0] * T[1] - n[1] * T[0]];
  let sum = 0, all = 0;
  for (const w of WAYS) {
    const v = [0, 1, 2].map((s) => T[s] * w[0] + B[s] * w[1] + n[s] * w[2]), k = w[2];
    let s = clay.cell * 1.6, hit = 1;
    // What looks at the ground sees pale sand, not the dark.
    if (v[1] < 0) hit = 0.62;
    while (s < far) { const d = clay.at(p[0] + v[0] * s, p[1] + v[1] * s, p[2] + v[2] * s); if (d < clay.cell * 0.2) { hit *= (s / far) ** 1.2 * 0.8; break; } s += max(d, clay.cell); }
    sum += hit * k; all += k;
  }
  return min(1, sum / all);
}

/** Fewer faces. Corners that turn sharply are parted; the rest lean to their larger faces, so flat walls stay flat. */
export function fewer(clay, skin, faces, whole = clay) {
  const n = skin.position.length / 3, P = skin.position, extra = new Float32Array(n * 2);
  if (!skin.extra) { for (let i = 0; i < n; i++) { const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], w = clay.way(...p); extra[i * 2] = open(whole, p, w); let bulge = 0; for (const s of [0.14, 0.3]) bulge += (s + clay.at(...p.map((v, k) => v - w[k] * s))) / s; extra[i * 2 + 1] = min(1, max(0, bulge * 1.1)); } skin.extra = extra; }
  const [index] = MeshoptSimplifier.simplifyWithAttributes(skin.index, P, 3, skin.extra, 2, [0.02, 0.006], null, faces * 3, 1, ["Prune"]);
  const F = index.length / 3, face = new Float32Array(F * 3), about = new Map();
  for (let f = 0; f < F; f++) { const [a, b, c] = [index[f * 3], index[f * 3 + 1], index[f * 3 + 2]], u = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]), v = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]); face.set([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], f * 3); for (const i of [a, b, c]) { if (!about.has(i)) about.set(i, []); about.get(i).push(f); } }
  const out = { position: [], normal: [], shade: [], wear: [], index: [] }, known = new Map();
  for (let f = 0; f < F; f++) for (let e = 0; e < 3; e++) {
    const i = index[f * 3 + e], N = face.subarray(f * 3, f * 3 + 3), L = hypot(...N) || 1; let s = [0, 0, 0];
    for (const g of about.get(i)) { const M = face.subarray(g * 3, g * 3 + 3), K = hypot(...M) || 1; if ((N[0] * M[0] + N[1] * M[1] + N[2] * M[2]) / (L * K) > 0.55) s = s.map((v, k) => v + M[k]); }
    const l = hypot(...s) || 1; s = s.map((v) => v / l);
    const key = `${i}|${s.map((v) => Math.round(v * 24)).join()}`;
    if (!known.has(key)) { known.set(key, out.position.length / 3); out.position.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); out.normal.push(...s); out.shade.push(skin.extra[i * 2]); out.wear.push(skin.extra[i * 2 + 1]); }
    out.index.push(known.get(key));
  }
  return out;
}
