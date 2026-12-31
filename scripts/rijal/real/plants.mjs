/**
 * Makes the plants, rocks and dead wood of the towns from the CC0 models of Poly Haven, and a date palm of our own:
 * public/rijal/real/growth.bin (all that is seen from afar) and near.bin (the same, close by).
 *
 * usage: node scripts/rijal/real/plants.mjs <folder with models and leaves> <out folder>
 *
 * A tree of two million faces is brought down by keeping some of its leaves and making those
 * larger, so that the crown stays as full as it was. A leaf is kept as sixteen numbers and
 * drawn as a card; only wood and stone are kept as faces. The crowns of the large trees and
 * the round bushes are made of sprays instead: see clumps.mjs. Run textures.mjs before this.
 */
import path from "node:path";
import { MeshoptSimplifier } from "meshoptimizer";
import { apart, clumps } from "./clumps.mjs";
import { groups, readGltf } from "./gltf.mjs";
import { Pack, solid } from "./pack.mjs";

const [, , sources, out] = process.argv, models = path.join(sources, "models");
await MeshoptSimplifier.ready;

let seed = 7;
const roll = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const { hypot, sqrt, min, max, round, abs } = Math;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = hypot(...a) || 1; return a.map((v) => v / l); };

/** The turned rectangle about some points of a picture: its middle and its two half sides, the longer second. */
function frameOf(uv, some) {
  let mu = 0, mv = 0, uu = 0, uv_ = 0, vv = 0;
  for (const i of some) { mu += uv[i * 2]; mv += uv[i * 2 + 1]; }
  mu /= some.length; mv /= some.length;
  for (const i of some) { const a = uv[i * 2] - mu, b = uv[i * 2 + 1] - mv; uu += a * a; uv_ += a * b; vv += b * b; }
  const t = 0.5 * Math.atan2(2 * uv_, uu - vv), long = [Math.cos(t), Math.sin(t)], wide = [-long[1], long[0]];
  let l0 = Infinity, l1 = -Infinity, w0 = Infinity, w1 = -Infinity;
  for (const i of some) { const a = uv[i * 2] - mu, b = uv[i * 2 + 1] - mv, l = a * long[0] + b * long[1], w = a * wide[0] + b * wide[1]; l0 = min(l0, l); l1 = max(l1, l); w0 = min(w0, w); w1 = max(w1, w); }
  const l = (l0 + l1) / 2, w = (w0 + w1) / 2, hl = (l1 - l0) / 2, hw = (w1 - w0) / 2;
  return { mid: [mu + long[0] * l + wide[0] * w, mv + long[1] * l + wide[1] * w], long: long.map((v) => v * hl), wide: wide.map((v) => v * hw) };
}

/** Solves for the flat piece of space that a flat piece of picture lies on. */
function lay(position, uv, some, frame) {
  const L = dotted(frame.long), W = dotted(frame.wide);
  let ss = 0, st = 0, tt = 0, s1 = 0, t1 = 0; const sx = [0, 0, 0], tx = [0, 0, 0], x1 = [0, 0, 0], n = some.length;
  const st_ = some.map((i) => { const a = uv[i * 2] - frame.mid[0], b = uv[i * 2 + 1] - frame.mid[1]; return [(a * frame.wide[0] + b * frame.wide[1]) / W, (a * frame.long[0] + b * frame.long[1]) / L]; });
  some.forEach((i, k) => { const [s, t] = st_[k]; ss += s * s; st += s * t; tt += t * t; s1 += s; t1 += t; for (let c = 0; c < 3; c++) { const x = position[i * 3 + c]; sx[c] += s * x; tx[c] += t * x; x1[c] += x; } });
  // Three equations for each of x, y and z.
  const A = [[ss, st, s1], [st, tt, t1], [s1, t1, n]], det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]), D = det(A);
  if (abs(D) < 1e-9) return null;
  const side = [], up = [], mid = [];
  for (let c = 0; c < 3; c++) { const b = [sx[c], tx[c], x1[c]], solve = (col) => det(A.map((row, r) => row.map((v, k) => (k === col ? b[r] : v)))) / D; side[c] = solve(0); up[c] = solve(1); mid[c] = solve(2); }
  const n_ = unit(cross(side, up));
  let bend = 0, q = 0;
  some.forEach((i, k) => { const t = st_[k][1], f = t * t - 1 / 3; bend += f * dot([0, 1, 2].map((c) => position[i * 3 + c] - mid[c] - side[c] * st_[k][0] - up[c] * t), n_); q += f * f; });
  return { side, up, mid, bend: q ? bend / q : 0 };
}
const dotted = ([a, b]) => a * a + b * b || 1e-9;

/** How much of the sky each place in a crown still sees, from how thick the leaves are about it. */
class Shade {
  constructor(points, weight, cells = 30) {
    const low = [0, 1, 2].map((c) => Math.min(...sample(points).map((p) => p[c]))), high = [0, 1, 2].map((c) => Math.max(...sample(points).map((p) => p[c]))), size = max(...high.map((v, c) => v - low[c])) / cells;
    Object.assign(this, { low, size, n: high.map((v, c) => Math.ceil((v - low[c]) / size) + 1) });
    this.grid = new Float32Array(this.n[0] * this.n[1] * this.n[2]);
    points.forEach((p, i) => { this.grid[this.cell(p)] += weight[i]; });
    for (let i = 0; i < this.grid.length; i++) this.grid[i] /= size * size;
    this.ways = [];
    for (let i = 0; i < 18; i++) { const y = (i + 0.5) / 18, a = i * 2.39996, f = sqrt(1 - y * y); this.ways.push([Math.cos(a) * f, y, Math.sin(a) * f]); }
  }
  cell(p) { const k = p.map((v, c) => max(0, min(this.n[c] - 1, Math.floor((v - this.low[c]) / this.size)))); return (k[1] * this.n[2] + k[2]) * this.n[0] + k[0]; }
  at(p) {
    let sum = 0, all = 0;
    for (const w of this.ways) {
      let deep = 0;
      for (let s = 1; s < 60; s++) { const q = p.map((v, c) => v + w[c] * s * this.size); if (q.some((v, c) => v < this.low[c] || v > this.low[c] + this.n[c] * this.size)) break; deep += this.grid[this.cell(q)]; }
      sum += Math.exp(-deep * 0.33) * (0.4 + w[1]); all += 0.4 + w[1];
    }
    return sum / all;
  }
}
const sample = (points) => (points.length > 60000 ? points.filter((_, i) => i % 3 === 0) : points);

/** Draws `count` of the groups, the large ones first where `large` is asked. */
const some = (list, count) => { const all = [...list]; for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; } return all.slice(0, count); };

function weld(position, index) {
  const at = new Map(), of = new Uint32Array(position.length / 3), kept = [];
  for (let i = 0; i < of.length; i++) { const k = `${round(position[i * 3] * 2000)},${round(position[i * 3 + 1] * 2000)},${round(position[i * 3 + 2] * 2000)}`; if (!at.has(k)) { at.set(k, kept.length / 3); kept.push(position[i * 3], position[i * 3 + 1], position[i * 3 + 2]); } of[i] = at.get(k); }
  const order = []; for (let i = 0; i < index.length; i += 3) { const [a, b, c] = [of[index[i]], of[index[i + 1]], of[index[i + 2]]]; if (a !== b && b !== c && a !== c) order.push(a, b, c); }
  return { position: Float32Array.from(kept), index: Uint32Array.from(order) };
}
function tidy(position, index, uv) {
  const at = new Map(), P = [], U = [], order = new Uint32Array(index.length);
  index.forEach((v, i) => { if (!at.has(v)) { at.set(v, P.length / 3); P.push(position[v * 3], position[v * 3 + 1], position[v * 3 + 2]); if (uv) U.push(uv[v * 2], uv[v * 2 + 1]); } order[i] = at.get(v); });
  return { position: Float32Array.from(P), index: order, uv: uv && Float32Array.from(U) };
}
function ways(position, index) {
  const n = new Float32Array(position.length), p = (i) => [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]];
  for (let i = 0; i < index.length; i += 3) { const [a, b, c] = [index[i], index[i + 1], index[i + 2]], A = p(a), w = cross(p(b).map((v, k) => v - A[k]), p(c).map((v, k) => v - A[k])); for (const v of [a, b, c]) for (let k = 0; k < 3; k++) n[v * 3 + k] += w[k]; }
  for (let i = 0; i < n.length; i += 3) n.set(unit([n[i], n[i + 1], n[i + 2]]), i);
  return n;
}
/**
 * Thin twigs for a tree seen from close by: every loose limb, and every leaf that is not at the wood, is tied
 * to the nearest of what is tied already. So no leaf hangs in the air.
 */
function tie(bark, mids, touch = 0.035) {
  const size = 0.12, cells = new Map(), at = (p) => p.map((v) => Math.floor(v / size)), P = [...bark.position], I = [...bark.index], point = (i) => [bark.position[i * 3], bark.position[i * 3 + 1], bark.position[i * 3 + 2]];
  const add = (p) => { const k = at(p).join(), list = cells.get(k); if (list) list.push(p); else cells.set(k, [p]); };
  const nearest = (p) => { const c = at(p); let best = null, far = Infinity; for (let r = 0; r < 14 && (r - 1) * size < far; r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) { if (max(abs(i), abs(j), abs(k)) !== r) continue; for (const q of cells.get([c[0] + i, c[1] + j, c[2] + k].join()) ?? []) { const d = hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); if (d < far) { far = d; best = q; } } } return [best, far]; };
  const strand = (from, to, wide) => { const d = unit(to.map((v, k) => v - from[k])), a = unit(cross(d, abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(d, a), n = P.length / 3; for (const t of [0, 2.094, 4.189]) P.push(...from.map((v, k) => v + (a[k] * Math.cos(t) + b[k] * Math.sin(t)) * wide)); P.push(...to); I.push(n, n + 1, n + 3, n + 1, n + 2, n + 3, n + 2, n, n + 3); };
  // The limbs, from the trunk on, each as points along its edges.
  const g = groups(bark.index, bark.position.length / 3), limbs = Array.from({ length: g.count }, () => []);
  for (let i = 0; i < bark.index.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const p = point(bark.index[i + a]), q = point(bark.index[i + b]), n = Math.ceil(hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / 0.03) || 1; for (let k = 0; k < n; k++) limbs[g.of[bark.index[i]]].push(p.map((v, c) => v + ((q[c] - v) * k) / n)); }
  const long = (list) => { const s = [0, 1, 2].map((k) => { let a = Infinity, b = -Infinity; for (const p of list) { a = min(a, p[k]); b = max(b, p[k]); } return b - a; }); return hypot(...s); };
  const left = limbs.filter((l) => l.length).map((l) => [long(l), l]).sort((a, b) => b[0] - a[0]).map(([, l]) => l);
  let tied = 0;
  left.shift().forEach(add);
  for (const limb of left) { let from = null, to = null, far = Infinity; for (let i = 0; i < limb.length; i += max(1, Math.floor(limb.length / 24))) { const [q, d] = nearest(limb[i]); if (d < far) { far = d; from = q; to = limb[i]; } } if (far > 0.015 && from) { strand(from, to, min(0.016, 0.008 + far * 0.02)); tied++; } limb.forEach(add); }
  const order = mids.map((p) => [nearest(p)[1], p]).sort((a, b) => a[0] - b[0]);
  for (const [, p] of order) { const [q, d] = nearest(p); if (d > touch && q) { strand(q, p, min(0.012, 0.0065 + d * 0.02)); tied++; for (let k = 1; k < 4; k++) add(p.map((v, c) => q[c] + ((v - q[c]) * k) / 4)); } add(p); }
  return { position: Float32Array.from(P), index: Uint32Array.from(I), tied };
}
/** Fewer faces, and first of all fewer twigs. */
function thin(mesh, faces, twigs) {
  const g = groups(mesh.index, mesh.position.length / 3), box = Array.from({ length: g.count }, () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
  for (let i = 0; i < g.of.length; i++) for (let k = 0; k < 3; k++) { const b = box[g.of[i]], v = mesh.position[i * 3 + k]; b[k] = min(b[k], v); b[k + 3] = max(b[k + 3], v); }
  const long = box.map((b) => hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2])), keep = new Set(long.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, twigs).map(([, i]) => i));
  const index = mesh.index.filter((v, i) => keep.has(g.of[mesh.index[i - (i % 3)]]));
  const [less] = MeshoptSimplifier.simplify(index, mesh.position, 3, min(index.length, faces * 3), 1, ["Prune"]);
  return tidy(mesh.position, less);
}

const far = new Pack(), near = new Pack();
const joined = (prims) => { const P = [], I = []; for (const p of prims) { const from = P.length / 3; for (const v of p.position) P.push(v); for (const v of p.index) I.push(v + from); } return { position: Float32Array.from(P), index: Uint32Array.from(I) }; };

/** Twenty bytes a leaf: where, which way, how large, which picture, how dark, how bent. */
function leaves_(pack, name, all, frames, dark) {
  const reach = max(...all.map((c) => max(hypot(...c.side), hypot(...c.up)) * c.grow)), low = [0, 1, 2].map((c) => min(...all.map((a) => a.mid[c]))), high = [0, 1, 2].map((c) => max(...all.map((a) => a.mid[c])));
  const data = new ArrayBuffer(all.length * 20), view = new DataView(data);
  all.forEach((c, i) => {
    const at = i * 20, side = unit(c.side), up = unit(c.up);
    for (let j = 0; j < 3; j++) { view.setUint16(at + j * 2, round(((c.mid[j] - low[j]) / (high[j] - low[j] || 1)) * 65535), true); view.setInt8(at + 6 + j, round(side[j] * 127)); view.setInt8(at + 10 + j, round(up[j] * 127)); }
    view.setUint8(at + 9, max(1, round((hypot(...c.side) * c.grow / reach) * 255))); view.setUint8(at + 13, max(1, round((hypot(...c.up) * c.grow / reach) * 255)));
    view.setUint8(at + 14, c.frame); view.setUint8(at + 15, round(dark(c) * 255)); view.setInt8(at + 16, max(-127, min(127, round((c.bend * c.grow / reach) * 127))));
    if (c.way) for (let j = 0; j < 3; j++) view.setInt8(at + 17 + j, round(c.way[j] * 127));
  });
  pack.add(`${name}.leaves`, { kind: "leaves", ...(all[0].way && { spray: 1 }), low, high, reach, frames: frames.map((f) => [...f.mid, ...f.wide, ...f.long].map((v) => +v.toFixed(4))) }, { cards: { data: new Uint8Array(data), count: all.length, stride: 20 } });
}

/** The four sprays of a picture. */
const SPRAYS = [0, 1, 2, 3].map((i) => ({ mid: [0.25 + (i % 2) * 0.5, 0.25 + Math.floor(i / 2) * 0.5], wide: [0.246, 0], long: [0, -0.246] }));
const turned = (v, axis, a) => { const c = Math.cos(a), k = Math.sin(a), d = dot(v, axis) * (1 - c), w = cross(axis, v); return v.map((e, i) => e * c + w[i] * k + axis[i] * d); };
/** A spray at a place on the skin of something green: one that faces out, and one that stands across it. */
function spray(mid, way, half, shade, across = 0.75) {
  const list = [], any = () => unit([roll() - 0.5, roll() - 0.5, roll() - 0.5]);
  for (const stands of roll() < across ? [false, true] : [false]) {
    let face = unit(way.map((v, k) => v + any()[k] * 0.75)); if (abs(face[1]) > 0.96) face = unit([face[0] + 0.4, face[1], face[2] + 0.2]);
    let side = unit(cross([0, 1, 0], face)), up = cross(face, side); const lean = (roll() - 0.5) * 1.7;
    if (stands) { const s = side; side = turned(s, up, Math.PI / 2 + (roll() - 0.5) * 0.7); }
    side = turned(side, unit(cross(side, up)), lean); up = turned(up, unit(cross(side, up)), lean);
    const h = half * (0.8 + roll() * 0.4) * (stands ? 0.92 : 1);
    list.push({ mid: mid.map((v, k) => v + (stands ? way[k] * half * 0.22 : 0)), side: side.map((v) => v * h), up: up.map((v) => v * h), way, frame: Math.floor(roll() * 4), bend: 0, grow: 1, dark: shade });
  }
  return list;
}
/** A bush of `lumps` lumps, leaves down to the ground. It swells and sinks all over, dark in the hollows, and shoots stand out of it. */
function bush(name, { wide, high, lumps, half, seed: own }) {
  const was = seed; seed = own;
  const L = [{ c: [0, high * 0.42, 0], r: [wide * 0.36, high * 0.56, wide * 0.36] }];
  for (let i = 0; i < lumps; i++) { const a = (i / lumps) * 6.283 + roll() * 0.8, d = wide * (0.2 + roll() * 0.12), k = 0.2 + roll() * 0.1; L.push({ c: [Math.cos(a) * d, high * (0.2 + roll() * 0.34), Math.sin(a) * d], r: [wide * k, high * (0.26 + roll() * 0.16), wide * k] }); }
  const deep = (p) => min(...L.map(({ c, r }) => hypot(...p.map((v, k) => (v - c[k]) / r[k])))), skin = [];
  for (let i = 0; i < 24000; i++) { 
    const { c, r } = L[Math.floor(roll() * L.length)], w = unit([roll() - 0.5, roll() - 0.42, roll() - 0.5]), q = w.map((v, k) => c[k] + v * r[k]), f = 5.2 / wide, swell = (Math.sin(q[0] * f * 2.1 + own) * Math.sin(q[1] * f * 2.6 + own * 2) * Math.sin(q[2] * f * 2.3 + own * 3) + 0.6 * Math.sin(q[0] * f * 4.7 + 1) * Math.sin(q[1] * f * 5.3 + 2) * Math.sin(q[2] * f * 4.1 + own)) * 0.9, p = w.map((v, k) => c[k] + v * r[k] * (1 + swell * 0.2));
    if (p[1] < half * 0.25 || deep(p) < 0.9) continue;
    skin.push(Object.assign(p, { swell, way: unit(w.map((v, k) => v / r[k] + (roll() - 0.5) * 0.7 / wide)) }));
  }
  const told = [];
  [[0.62, 1], [1.05, 1.3], [1.9, 1.95]].forEach(([gap, grow], lod) => {
    const all = apart(skin, half * gap, roll).flatMap((p) => { const low = min(1, p[1] / (high * 0.55)); const shoot = lod < 2 && p.swell > 0 && roll() < 0.16;
      return spray(p.map((v, k) => v + (shoot ? p.way[k] * 0.3 + (k === 1 ? 0.35 : 0) : -p.way[k] * 0.45) * half), unit([p.way[0], p.way[1] + (shoot ? 0.9 : 0.25), p.way[2]]), half * grow * (shoot ? 0.8 : 0.9 + roll() * 0.35), (0.3 + 0.7 * low) * min(1, max(0.35, 0.78 + p.swell * 0.75)), lod === 2 ? 0.35 : 0.8); });
    leaves_(lod ? far : near, `${name}.${lod}`, all, SPRAYS, (c) => c.dark); told.push(all.length);
  });
  console.log(name, told.join(" | "), "sprays"); seed = was;
}

/** One plant at three distances. `size` is its height in metres; `lods` say how many leaves and how many faces of wood. */
async function plant(name, prims, { size, lods, leaf = /leaves|twigs/, full = 0.85, not = () => false, sprays = null }) {
  const wood = joined(prims.filter((p) => !leaf.test(p.material))), cards = [], frames = [], known = new Map();
  let tall = 0; for (let i = 1; i < wood.position.length; i += 3) tall = max(tall, wood.position[i]);
  for (const p of prims.filter((q) => leaf.test(q.material))) {
    const g = groups(p.index, p.position.length / 3), of = Array.from({ length: g.count }, () => []);
    for (let i = 0; i < g.of.length; i++) of[g.of[i]].push(i);
    for (const it of of) {
      if (it.length < 3) continue;
      let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const i of it) { a = min(a, p.uv[i * 2]); b = min(b, p.uv[i * 2 + 1]); c = max(c, p.uv[i * 2]); d = max(d, p.uv[i * 2 + 1]); }
      const key = [a, b, c, d].map((v) => round(v * 40)).join();
      if (!known.has(key)) { known.set(key, frames.length); frames.push(frameOf(p.uv, it)); }
      // Stalks that were cut from a plain green part of the picture are not kept: a card would show all of it.
      if (not(frames[known.get(key)].mid)) continue;
      const frame = known.get(key), card = lay(p.position, p.uv, it, frames[frame]);
      if (card) { tall = max(tall, card.mid[1]); cards.push({ ...card, frame, twig: /twig/.test(p.material) }); }
    }
  }
  const k = size / tall;
  for (const c of cards) for (const key of ["side", "up", "mid"]) c[key] = c[key].map((v) => v * k);
  for (const c of cards) c.bend *= k;
  wood.position = wood.position.map((v) => v * k);
  if (frames.length > 255) throw new Error(`${name}: ${frames.length} frames`);
  const shade = new Shade(cards.map((c) => c.mid), cards.map((c) => hypot(...c.side) * hypot(...c.up) * 1.6)), lean = weld(wood.position, wood.index), leaves = cards.filter((c) => !c.twig), twigs = cards.filter((c) => c.twig);
  if (sprays) {
    const { half, gaps, hero } = sprays;
    // The acacia wears the fine sprays of the tamarisk: its own read as mats.
    if (sprays.more) await clumps(leaves, frames, wood, path.join(sources, "leaves", `leaf-${name}.webp`), { out, name, half, ...sprays.more });
    // Outwards is where the leaves grow thin.
    const cell = 0.4, grid = new Map(), key = (p) => p.map((v) => Math.floor(v / cell)).join(), told = [];
    for (const c of leaves) grid.set(key(c.mid), (grid.get(key(c.mid)) ?? 0) + 1);
    const low = min(...leaves.map((c) => c.mid[1])), high = max(...leaves.map((c) => c.mid[1])), centre = [0, 1, 2].map((k) => leaves.reduce((sum, c) => sum + c.mid[k], 0) / leaves.length);
    const outwards = (p) => { const g = [0, 0, 0]; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) { const n = min(60, grid.get(key([p[0] + i * cell, p[1] + j * cell, p[2] + k * cell])) ?? 0); g[0] -= i * n; g[1] -= j * n; g[2] -= k * n; } const a = unit(g), b = unit(p.map((v, k) => (v - centre[k]) / (k === 1 ? 0.7 : 1))); return unit([a[0] + b[0] * 0.8, a[1] + b[1] * 0.8 + 0.22, a[2] + b[2] * 0.8]); };
    gaps.forEach(([gap, grow, faces, branches], lod) => {
      const all = apart(leaves.map((c) => c.mid), gap, roll).filter((p) => (grid.get(key(p)) ?? 0) > 2).flatMap((p) => spray(p, outwards(p), half * grow, min(1, 0.12 + shade.at(p) * 1.05) * (0.8 + (0.2 * (p[1] - low)) / (high - low)), lod === 2 ? 0.4 : 0.8));
      leaves_(lod ? far : near, `${name}.${lod}`, all, SPRAYS, (c) => c.dark);
      const bark = thin(lean, faces, branches);
      solid(lod ? far : near, `${name}.${lod}.wood`, { ...bark, normal: ways(bark.position, bark.index), shade: new Float32Array(bark.position.length / 3).map((_, i) => shade.at([0, 1, 2].map((c) => bark.position[i * 3 + c]))) });
      told.push(`${all.length} sprays + ${bark.index.length / 3}`);
    });
    if (hero) {
      // The one that stands before the eye has every leaf, but none without a branch to hold it.
      const [count, faces, branches, room] = hero, bark = thin(lean, faces, branches), near_ = new Map(), at = (p) => p.map((v) => Math.floor(v / room)).join();
      for (let i = 0; i < bark.position.length; i += 3) { const p = [...bark.position.subarray(i, i + 3)]; near_.set(at(p), [...(near_.get(at(p)) ?? []), p]); }
      const held = (m) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) for (const q of near_.get(at([m[0] + i * room, m[1] + j * room, m[2] + k * room])) ?? []) if (hypot(m[0] - q[0], m[1] - q[1], m[2] - q[2]) < room) return true; return false; };
      const kept = some(leaves.filter((c) => held(c.mid)), count).map((c) => ({ ...c, grow: 1.12 }));
      leaves_(near, "hero", kept, frames, (c) => shade.at(c.mid));
      const whole = tie(bark, kept.map((c) => c.mid));
      solid(near, "hero.wood", { ...whole, normal: ways(whole.position, whole.index), shade: new Float32Array(whole.position.length / 3).map((_, i) => shade.at([0, 1, 2].map((c) => whole.position[i * 3 + c]))) });
      told.push(`${whole.tied} twigs`);
      told.push(`hero ${kept.length} leaves + ${bark.index.length / 3}`);
    }
    console.log(name, told.join(" | "));
    return;
  }
  const area = leaves.reduce((sum, c) => sum + hypot(...c.side) * hypot(...c.up), 0), told = [];
  lods.forEach(([count, faces, branches, sprigs = 0], lod) => {
    const kept = some(leaves, count), has = kept.reduce((sum, c) => sum + hypot(...c.side) * hypot(...c.up), 0), grow = max(1, sqrt(area / has) * (full - lod * 0.02));
    const all = [...kept.map((c) => ({ ...c, grow })), ...some(twigs, sprigs).map((c) => ({ ...c, grow: 1.15 }))];
    leaves_(lod ? far : near, `${name}.${lod}`, all, frames, (c) => shade.at(c.mid));
    let bark = thin(lean, faces, branches); if (bark.index.length < faces) bark = thin(lean, faces * 3, branches);
    solid(lod ? far : near, `${name}.${lod}.wood`, { ...bark, normal: ways(bark.position, bark.index), shade: new Float32Array(bark.position.length / 3).map((_, i) => shade.at([0, 1, 2].map((c) => bark.position[i * 3 + c]))) });
    told.push(`${all.length} leaves x${grow.toFixed(1)} + ${bark.index.length / 3}`);
  });
  console.log(name, `${cards.length} cards, ${frames.length} frames:`, told.join(" | "));
}

/** Stones and logs: fewer faces, the same picture. */
function lump(name, prim, { size, lods }) {
  const spans = [0, 1, 2].map((c) => { let a = Infinity, b = -Infinity; for (let i = c; i < prim.position.length; i += 3) { a = min(a, prim.position[i]); b = max(b, prim.position[i]); } return [a, b]; });
  const k = size / max(...spans.map(([a, b]) => b - a)), position = prim.position.map((v, i) => (v - (i % 3 === 1 ? spans[1][0] : (spans[i % 3][0] + spans[i % 3][1]) / 2)) * k);
  lods.forEach((faces, lod) => {
    const [less] = MeshoptSimplifier.simplifyWithAttributes(prim.index, position, 3, prim.uv, 2, [0.4, 0.4], null, faces * 3, 1, []), mesh = tidy(position, less, prim.uv);
    // The ways of the full stone are kept, or the fewer faces would show.
    const full = tidy(prim.normal, less).position;
    solid(lod ? far : near, `${name}.${lod}`, { ...mesh, normal: full });
    console.log(name, lod, less.length / 3, "faces");
  });
}

const from = (id) => readGltf(path.join(models, id)), of = (all, name) => all.filter((p) => p.name.startsWith(name));
const a = from("jacaranda_tree"); await plant("acacia", a, { size: 8, sprays: { half: 0.5, gaps: [[0.36, 1, 9000, 1200], [0.72, 1.3, 1200, 110], [1.4, 2, 260, 20]] } });
const o = from("island_tree_02"); await plant("olive", o, { size: 5.6, sprays: { half: 0.5, more: { thick: 0.9 }, gaps: [[0.29, 1, 8000, 900], [0.52, 1.3, 1100, 90], [1.0, 2, 240, 18]], hero: [15000, 17000, 2600, 0.24] } });
const s = from("tree_small_02"); await plant("tamarisk", s, { size: 6, not: ([u, v]) => u > 0.88 || (u > 0.6 && v > 0.7), sprays: { half: 0.55, more: { thick: 0.6, above: 0.7, limb: 0.03 }, gaps: [[0.3, 1, 7000, 700], [0.4, 1.12, 1000, 90], [1.0, 2, 220, 18]] } });
bush("round1", { wide: 1.4, high: 0.95, lumps: 4, half: 0.27, seed: 11 }); bush("round2", { wide: 1.6, high: 0.8, lumps: 6, half: 0.27, seed: 12 });
bush("round3", { wide: 2.7, high: 1.7, lumps: 5, half: 0.4, seed: 13 }); bush("round4", { wide: 3.1, high: 1.5, lumps: 7, half: 0.4, seed: 14 });
bush("round5", { wide: 4.6, high: 2.9, lumps: 6, half: 0.55, seed: 15 }); bush("round6", { wide: 5.4, high: 2.5, lumps: 9, half: 0.55, seed: 16 });
const b = from("searsia_burchellii");
await plant("thicket1", of(b, "searsia_burchellii_large"), { size: 3, lods: [[13000, 7000, 2500, 900], [2600, 800, 90, 120], [900, 160, 16]] });
await plant("thicket2", of(b, "searsia_burchellii_medium"), { size: 2.2, lods: [[9000, 5000, 1800, 700], [1900, 600, 70, 90], [700, 120, 14]] });
const l = from("searsia_lucida");
await plant("bush1", of(l, "searsia_lucida_a"), { size: 2.1, lods: [[5280, 5000, 2500, 300], [1300, 500, 60, 60], [420, 90, 10]] });
await plant("bush2", of(l, "searsia_lucida_c"), { size: 1.5, lods: [[3960, 4000, 2000, 200], [1000, 400, 50, 40], [340, 80, 10]] });
const h = from("othonna_cerarioides");
await plant("saltbush1", of(h, "othonna_cerarioides_a"), { size: 1.35, lods: [[9213, 5000, 1500], [1900, 400, 60], [560, 60, 8]] });
await plant("saltbush2", of(h, "othonna_cerarioides_b"), { size: 1.0, lods: [[4528, 3000, 800], [1200, 300, 40], [400, 50, 8]] });
const r = from("wild_rooibos_bush");
await plant("scrub1", of(r, "wild_rooibos_bush_a"), { size: 0.8, lods: [[1661, 2600, 280, 123], [700, 300, 30, 60], [260, 40, 8]] });
await plant("scrub2", of(r, "wild_rooibos_bush_b"), { size: 0.65, lods: [[676, 1600, 160, 64], [400, 200, 20, 30], [180, 30, 6]] });
for (const [i, id] of ["namaqualand_boulder_02", "namaqualand_boulder_03", "namaqualand_boulder_04", "namaqualand_boulder_05"].entries()) lump(`rock${i + 1}`, from(id)[0], { size: [3.2, 2.4, 2.2, 1.6][i], lods: [5000, 700] });
from("namaqualand_rocks_01").slice(0, 4).forEach((p, i) => lump(`stone${i + 1}`, p, { size: 0.34, lods: [700, 90] }));
lump("log", from("dead_tree_trunk_02")[0], { size: 3.6, lods: [6000, 700] });
from("dry_branches_medium_01").slice(0, 2).forEach((p, i) => lump(`branch${i + 1}`, p, { size: 1.5, lods: [1800, 260] }));

/**
 * The date palm, which no free collection has: a trunk of old leaf bases, and fronds of
 * narrow blades that stand up when young and hang when old. Its picture is drawn by textures.mjs.
 */
function palm() {
  const PX = (x, y, w, h) => ({ mid: [(x + w / 2) / 512, (y + h / 2) / 512], wide: [w / 1024, 0], long: [0, -h / 1024] }), frames = [PX(4, 4, 40, 504), PX(52, 4, 40, 504), PX(100, 4, 190, 504), PX(300, 4, 120, 504), PX(428, 4, 20, 504), PX(456, 4, 52, 504)];
  const high = 8.2, lean = [0.5, 0.16], stem = (t) => [lean[0] * t * t, high * t, lean[1] * t * t], old = seed; seed = 91;
  const fronds = Array.from({ length: 50 }, (_, i) => {
    const age = i / 49, dry = age > 0.86, a = i * 2.39996 + roll() * 0.3, rise = dry ? -1.1 - roll() * 0.3 : 1.38 - age * 1.55 + (roll() - 0.5) * 0.16, long = dry ? 2.2 + roll() * 0.6 : (3 + roll() * 0.7) * (0.75 + 0.25 * min(1, age * 5)), fall = dry ? 0.2 : 0.55 + roll() * 0.35, P = [], step = long / 24;
    let at = stem(1).map((v, c) => v + [Math.cos(a) * 0.16, 0.05 - age * 0.55, Math.sin(a) * 0.16][c]), e = rise;
    for (let k = 0; k <= 24; k++) { P.push({ at, e }); e = max(-1.5, e - (fall / 24) * (0.5 + 2.2 * (k / 24)) * (1 + Math.cos(e))); at = at.map((v, c) => v + [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)][c] * step); }
    return { a, dry, long, age, P, twist: (roll() - 0.5) * 0.9 };
  });
  const mix = (p, q, t) => p.map((v, c) => v + (q[c] - v) * t), mul = (p, k) => p.map((v) => v * k), add = (...ps) => ps.reduce((p, q) => p.map((v, c) => v + q[c]));
  const place = (f, t) => {
    const k = min(23, Math.floor(t * 24)), at = mix(f.P[k].at, f.P[k + 1].at, t * 24 - k), way = unit(f.P[k + 1].at.map((v, c) => v - f.P[k].at[c])), flat = [-Math.sin(f.a), 0, Math.cos(f.a)], top = unit(cross(flat, way)), w = f.twist * t;
    return { at, way, side: add(mul(flat, Math.cos(w)), mul(top, Math.sin(w))), top: add(mul(top, Math.cos(w)), mul(flat, -Math.sin(w))) };
  };
  const cards = [[], [], []];
  for (const f of fronds) {
    const n = 62, dark = (t) => (f.dry ? 0.45 : 0.5 + 0.5 * (1 - f.age) * (0.4 + 0.6 * t) + 0.25 * t);
    for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
      const t = 0.16 + 0.83 * ((k + (s > 0 ? 0.5 : 0) + roll() * 0.3) / n), { at, way, side, top } = place(f, min(0.999, t)), long = 0.5 * Math.sin(Math.PI * min(1, 0.22 + t * 0.72)) ** 0.8 * (0.85 + roll() * 0.3), up = unit(add(mul(side, s), mul(way, 0.55 + t * 0.7), mul(top, 0.38 + (roll() - 0.5) * 0.5 - (f.dry ? 0.7 : 0))));
      cards[0].push({ mid: add(at, mul(up, long / 2)), up: mul(up, long / 2), side: mul(unit(cross(up, top)), 0.021), frame: f.dry || roll() < 0.05 ? 1 : 0, bend: -long * 0.1, grow: 1, dark: min(1, dark(t)) });
    }
    for (const [lod, parts, wide] of [[1, 5, 1], [2, 3, 1.25]]) {
      if (lod === 2 && f.dry && f.age < 0.93) continue;
      for (let k = 0; k < parts; k++) for (const s of [-1, 1]) {
        const t0 = 0.1 + (0.9 * k) / parts, t1 = 0.1 + (0.9 * (k + 1)) / parts, A = place(f, t0), B = place(f, min(0.999, t1)), m = place(f, (t0 + t1) / 2), half = 0.42 * Math.sin(Math.PI * min(1, 0.24 + ((t0 + t1) / 2) * 0.68)) * wide, out_ = unit(add(mul(m.side, s), mul(m.top, f.dry ? -0.5 : 0.36)));
        cards[lod].push({ mid: add(mix(A.at, B.at, 0.5), mul(out_, half / 2)), up: mul(B.at.map((v, c) => v - A.at[c]), 0.56), side: mul(out_, half / 2), frame: f.dry ? 3 : 2, bend: 0, grow: 1, dark: min(1, dark((t0 + t1) / 2)) });
      }
    }
    for (const [lod, parts] of [[0, 7], [1, 3]]) for (let k = 0; k < parts; k++) { const A = place(f, k / parts), B = place(f, min(0.999, (k + 1) / parts)); cards[lod].push({ mid: mix(A.at, B.at, 0.5), up: mul(B.at.map((v, c) => v - A.at[c]), 0.52), side: mul(A.side, 0.03 * (1 - (k / parts) * 0.8)), frame: 4, bend: 0, grow: 1, dark: 0.7 }); }
  }
  for (let i = 0; i < 7; i++) { const a = i * 0.9 + 0.3, r = 0.55 + roll() * 0.2, at = stem(1); for (const [lod, n] of [[0, 3], [1, 2], [2, 1]]) for (let k = 0; k < n; k++) cards[lod].push({ mid: [at[0] + Math.cos(a) * r, at[1] - 0.75, at[2] + Math.sin(a) * r], up: [Math.cos(a) * 0.12, 0.5, Math.sin(a) * 0.12], side: mul([Math.cos(a + k * 1.2), 0, Math.sin(a + k * 1.2)], 0.15), frame: 5, bend: 0, grow: 1, dark: 0.55 }); }
  const middle = stem(1);
  cards.forEach((all, lod) => {
    leaves_(lod ? far : near, `palm.${lod}`, all, frames, (c) => c.dark);
    const [around, rows] = [[18, 110], [9, 16], [5, 3]][lod], P = [], S = [], I = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i < around; i++) {
      const t = j / rows, a = (i / around) * Math.PI * 2, at = stem(t), scale = lod ? 0 : ((t * 26 + (i % 2 ? 0.5 : 0) + 8) % 1), r = (0.2 + 0.1 * Math.exp(-t * 22) + 0.05 * Math.exp(-(1 - t) * 14)) * (1 + 0.3 * (scale - 0.4) * (lod ? 0 : 1) * (0.5 + 0.7 * t));
      P.push(at[0] + Math.cos(a) * r, at[1] - (j ? 0 : 0.3), at[2] + Math.sin(a) * r); S.push((0.55 + 0.45 * scale) * (1 - 0.45 * Math.exp(-(1 - t) * 9)));
      if (j) { const k = P.length / 3 - 1, n = i === around - 1 ? k + 1 - around : k + 1; I.push(k - around, k, n - around, n - around, k, n); }
    }
    const position = Float32Array.from(P), index = Uint32Array.from(I);
    solid(lod ? far : near, `palm.${lod}.wood`, { position, index, normal: ways(position, index), shade: S });
    console.log("palm", lod, all.length, "leaves", I.length / 3, "faces", middle[1]);
  });
  seed = old;
}
palm();

console.log("far", far.write(path.join(out, "growth.bin")), "near", near.write(path.join(out, "near.bin")));
