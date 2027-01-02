/**
 * Draws the twigs that bushes and trees are clothed in: four kinds of leaves side by side,
 * and of each a full twig, a thin one, a young shoot, a tuft, a spray of many shoots from one
 * foot, and a close pad for what is far away. Dry straw stands where a thin dry twig would.
 * Every leaf is laid in space and drawn with its own colour and tilt, so nothing here is
 * taken from anyone: public/rijal/real/twigs.webp and twigs-n.webp.
 *
 * usage: node scripts/rijal/real/twigs.mjs <out folder>
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const { hypot, sin, cos, PI, min, max, floor, abs, sqrt } = Math;
/** The kinds from left to right, and their six pictures from the top. */
export const KINDS = ["olive", "feather", "salt", "dry"], SHAPES = { full: 0, thin: 1, shoot: 2, tuft: 3, spray: 4, pad: 5 }, ROWS = 6;
/** One picture: its middle and half sides, `v` counted from the top as in all pictures of plants. A twig stands with its foot at the lower edge. */
export const FRAMES = KINDS.flatMap((_, k) => Object.values(SHAPES).map((s) => ({ mid: [(k + 0.5) / 4, (s + 0.5) / ROWS], wide: [0.494 / 4, 0], long: [0, -0.494 / ROWS] })));
export const frameOf = (kind, shape) => (kind === "straw" ? frameOf("dry", "") + SHAPES.thin : KINDS.indexOf(kind) * ROWS + (kind === "dry" && shape === "thin" ? 0 : SHAPES[shape] ?? 0));

const SIDE = 384, D = 3, S = SIDE * D;
let seed = 5; const roll = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, about = (v, by) => v + (roll() - 0.5) * 2 * by;
const unit = (a) => { const l = hypot(...a) || 1; return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

class Sheet {
  z = new Float32Array(S * S).fill(-1e9); c = new Float32Array(S * S * 3); n = new Float32Array(S * S * 3); has = new Uint8Array(S * S);
  put(x, y, z, colour, way) { const k = y * S + x; if (z <= this.z[k]) return; this.z[k] = z; this.has[k] = 1; this.c.set(colour, k * 3); this.n.set(way, k * 3); }
  /** A thin round stalk that narrows. */
  strand(a, b, r0, r1, colour) {
    const A = [(a[0] * 0.5 + 0.5) * S, (0.5 - a[1] * 0.5) * S], B = [(b[0] * 0.5 + 0.5) * S, (0.5 - b[1] * 0.5) * S], k = S / 2, R = max(r0, r1) * k + 1, dx = B[0] - A[0], dy = B[1] - A[1], ll = dx * dx + dy * dy || 1, l = sqrt(ll);
    for (let y = max(0, floor(min(A[1], B[1]) - R)); y <= min(S - 1, max(A[1], B[1]) + R); y++) for (let x = max(0, floor(min(A[0], B[0]) - R)); x <= min(S - 1, max(A[0], B[0]) + R); x++) {
      const t = max(0, min(1, ((x - A[0]) * dx + (y - A[1]) * dy) / ll)), r = max(0.75, (r0 + (r1 - r0) * t) * k), off = ((x - A[0]) * -dy + (y - A[1]) * dx) / l, d = hypot(x - A[0] - dx * t, y - A[1] - dy * t);
      if (d > r) continue;
      const s = max(-1, min(1, off / r)), nz = sqrt(max(0, 1 - s * s)); this.put(x, y, a[2] + (b[2] - a[2]) * t + nz * r / k, colour.map((v) => v * (0.75 + 0.25 * nz)), [(-dy / l) * s, (-dx / l) * s, nz]);
    }
  }
  /** One leaf: from its foot along `way`, `flat` the way its face looks. Its two halves fold a little along the rib. */
  leaf(foot, way, flat, long, wide, face, back, { blunt = 0.8, rib = 0.14, fold = 0.35, tip = 0 } = {}) {
    const up = unit(way); let side = unit(cross(up, flat)); const n = cross(side, up), m = add(foot, up, long / 2), front = n[2] >= 0, colour = front ? face : back, f = front ? 1 : -1;
    const k = S / 2, ax = side[0] * wide * k, ay = -side[1] * wide * k, bx = up[0] * (long / 2) * k, by = -up[1] * (long / 2) * k, ox = (m[0] * 0.5 + 0.5) * S, oy = (0.5 - m[1] * 0.5) * S; let det = ax * by - ay * bx; if (abs(det) < 6) return;
    const rx = abs(ax) + abs(bx), ry = abs(ay) + abs(by);
    for (let y = max(0, floor(oy - ry)); y <= min(S - 1, oy + ry); y++) for (let x = max(0, floor(ox - rx)); x <= min(S - 1, ox + rx); x++) {
      const ex = x + 0.5 - ox, ey = y + 0.5 - oy, p = (ex * by - ey * bx) / det, q = (ax * ey - ay * ex) / det, t = (q + 1) / 2;
      if (t < 0 || t > 1 || abs(p) > sin(PI * t ** blunt) ** 0.85) continue;
      const own = 1 - rib * (abs(p) < 0.12 ? -1.4 : 0) - 0.1 * abs(p) + 0.1 * (t - 0.5), old = tip * max(0, t - 0.6) * 2.5, w = unit(add(add(n.map((v) => v * f), side, p * fold), up, (t - 0.5) * 0.5));
      this.put(x, y, m[2] + side[2] * p * wide + up[2] * q * long / 2, mix(colour.map((v) => v * own), [0.42, 0.33, 0.14], old), w);
    }
  }
}

/** The colours are plain light, 0 to 1 as on a screen. */
const LOOK = {
  olive: { bark: [0.42, 0.36, 0.28], face: [0.33, 0.42, 0.2], back: [0.52, 0.57, 0.42], young: [0.5, 0.56, 0.24], long: 0.23, wide: 0.036, gap: 0.075, open: 0.95 },
  salt: { bark: [0.5, 0.44, 0.34], face: [0.44, 0.49, 0.32], back: [0.54, 0.57, 0.42], young: [0.56, 0.59, 0.36], long: 0.1, wide: 0.03, gap: 0.042, open: 1.05 },
  feather: { bark: [0.4, 0.28, 0.2], face: [0.36, 0.44, 0.2], back: [0.4, 0.47, 0.24], young: [0.5, 0.55, 0.26], long: 0.17, wide: 0.0075, gap: 0.03, open: 0.6 },
  dry: { bark: [0.5, 0.42, 0.32], face: [0.52, 0.42, 0.22], back: [0.58, 0.48, 0.3], young: [0.6, 0.5, 0.28], long: 0.12, wide: 0.024, gap: 0.2, open: 1.1 },
};
/** A stalk with its leaves, and its own side stalks. */
function twig(sheet, kind, foot, way, long, thick, { size = 1, deep = 0, keep = 1, young = 0, sides = 5, leafy = 1 } = {}) {
  const look = LOOK[kind], n = max(5, Math.round(long / 0.055)); let p = foot, d = unit(way), turn = roll() * 6.28; const bend = deep ? [about(0, 0.05), about(0.02, 0.03), about(0, 0.05)] : [-foot[0] * 0.05 + about(0, 0.012), 0.04, about(0, 0.03)];
  const path = [p]; for (let i = 0; i < n; i++) { d = unit(add(add(d, bend), [about(0, deep ? 0.05 : 0.03) - (deep ? 0 : p[0] * 0.25), about(0, 0.03), about(0, 0.05)])); const q = add(p, d, long / n); sheet.strand(p, q, thick * (1 - (i / n) * 0.75), thick * (1 - ((i + 1) / n) * 0.75), mix(look.bark, look.young, 0.15 + 0.6 * (i / n) * (deep ? 1 : 0.6))); path.push(q); p = q; }
  const at = (t) => { const k = min(n - 1, floor(t * n)); return [mix(path[k], path[k + 1], t * n - k), unit(add(path[k + 1], path[k], -1))]; };
  if (deep < 2) for (let i = 0; i < sides; i++) { const t = 0.16 + (0.72 * (i + roll() * 0.7)) / sides, [q, w] = at(t), a = (i % 2 ? 1 : -1) * about(0.72, 0.22), f = about(0, 0.5), s = unit([w[0] * cos(a) - w[1] * sin(a), w[0] * sin(a) + w[1] * cos(a), w[2] + f]); twig(sheet, kind, q, s, long * (0.52 - t * 0.26) * about(1, 0.2), thick * 0.55, { size, deep: deep + 1, keep, young: young + 0.12, sides: max(0, sides - 3), leafy }); }
  // Leaves in pairs, each pair turned against the last; at the tip the smallest and palest.
  for (let s = look.gap * 0.7; s < long; s += look.gap * size * about(1, 0.2)) for (const e of [-1, 1]) {
    if (roll() > keep) continue;
    const t = s / long, [q, w] = at(min(0.999, t)); if (deep === 0 && t < 0.2 && sides) continue;
    const o = turn + (e > 0 ? 0 : PI), u = unit(cross(w, abs(w[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), v = cross(w, u), out = add(u.map((c) => c * cos(o)), v, sin(o)), a = look.open * about(1, 0.25) * (1 - t * 0.45), dir = unit(add(w.map((c) => c * cos(a)), out, sin(a))), l = look.long * size * about(1, 0.22) * (0.65 + 0.5 * sin(PI * min(1, t * 0.8 + 0.18)));
    const tone = about(1, 0.16), warm = roll() < 0.07 ? 0.6 : 0, y = min(1, young + t * 0.35 + roll() * 0.12), face = mix(mix(look.face, look.young, y), [0.55, 0.47, 0.18], warm).map((c) => c * tone), back = mix(look.back, look.young, y * 0.6).map((c) => c * tone);
    if (kind === "feather") {
      // Threads set with scales, some of them parted.
      const rough = [about(0, 0.05), about(0, 0.05), about(0, 0.05)]; let c = q, g = dir; for (let k = 0; k < 4; k++) { g = unit(add(g, add(rough, [0, 0.03, 0]))); const e2 = add(c, g, l / 4); sheet.strand(c, e2, look.wide * size * (1 - k * 0.15), look.wide * size * (0.85 - k * 0.17), face.map((v) => v * (0.9 + k * 0.05))); if (k && roll() < 0.6) sheet.strand(c, add(c, unit(add(g, [about(0, 0.8), about(0.1, 0.5), about(0, 0.8)])), l * 0.3), look.wide * size * 0.7, look.wide * size * 0.4, face); c = e2; }
      turn += 2.4; break;
    }
    const flat = unit(add(add(cross(dir, cross(w, dir)), w, 0.5), [about(0, 0.45), about(0.1, 0.45), about(0.35, 0.45)]));
    if (roll() < leafy) sheet.leaf(q, dir, flat, l, look.wide * size * about(1, 0.15), face, back, { blunt: kind === "salt" ? 1.25 : 0.85, tip: roll() < 0.12 ? 0.8 : 0 });
    if (e > 0) turn += PI / 2 + about(0, 0.3);
  }
}
const DRAW = {
  full: (s, k) => twig(s, k, [0, -1, 0], [about(0, 0.06), 1, 0.05], 1.86, 0.02, { sides: 6, keep: k === "dry" ? 0.35 : k === "feather" ? 0.85 : 0.62, size: 1.12 }),
  thin: (s, k) => (k === "dry" ? straw(s) : twig(s, k, [0.02, -1, 0], [about(0, 0.05), 1, 0.1], 1.9, 0.017, { sides: 4, keep: 0.62, young: 0.1, size: 1.15 })),
  shoot: (s, k) => { twig(s, k, [0, -1, 0], [0.03, 1, 0], 1.92, 0.013, { sides: 0, young: 0.55, keep: k === "dry" ? 0.2 : 1, size: 1.05 }); if (k !== "olive") twig(s, k, [0.01, -0.8, 0], [0.24, 1, 0.1], 1.55, 0.011, { sides: 0, young: 0.5, keep: k === "dry" ? 0.2 : 1 }); },
  // Many small twigs from one place, to all sides: what a tuft at the end of a bough is from afar.
  tuft: (s, k) => { for (let i = 0; i < 19; i++) { const a = i * 2.39996, y = 1 - (2 * (i + 0.5)) / 19, r = sqrt(1 - y * y), d = [cos(a) * r, y * 0.95 + 0.12, sin(a) * r]; twig(s, k, add([about(0, 0.12), about(-0.05, 0.12), about(0, 0.12)], d, 0.03), d, about(0.72, 0.13), 0.01, { sides: 3, deep: 1, size: 0.78, keep: k === "dry" ? 0.3 : 0.7, young: max(0, d[1]) * 0.3 }); } },
  // Many shoots from one foot, leafy from the ground on: what a cushion is set with.
  spray: (s, k) => { const n = k === "dry" ? 22 : 17; for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n - 0.5) * 1.75 + about(0, 0.07), long = min(1.84 / cos(a), 0.84 / max(0.01, abs(sin(a)))) * about(0.86, 0.12); twig(s, k, [about(0, 0.07), -1, about(0, 0.2)], [sin(a), cos(a), about(0, 0.35)], long, 0.011, { sides: 5, deep: 1, size: k === "olive" ? 0.62 : 0.74, keep: k === "dry" ? 0.34 : 0.85, young: 0.12 }); } },
  // A tuft again, but so close that little light comes through it, and with smaller leaves.
  pad: (s, k) => { const n = 46; for (let i = 0; i < n; i++) { const a = i * 2.39996, y = 1 - (2 * (i + 0.5)) / n, r = sqrt(1 - y * y), d = [cos(a) * r, y * 0.95 + 0.1, sin(a) * r]; twig(s, k, add([about(0, 0.22), about(-0.03, 0.22), about(0, 0.22)], d, 0.03), d, about(0.7, 0.12), 0.009, { sides: 4, deep: 1, size: 0.62, keep: k === "dry" ? 0.5 : 0.8, young: max(0, d[1]) * 0.3 }); } },
};

/** Dry grass: thin blades from one foot that lean out and bend over, the old ones broken. */
function straw(sheet) {
  for (let i = 0; i < 74; i++) {
    const a = about(0, 0.62) * (0.4 + 0.6 * roll()), long = about(1.35, 0.45) * (1 - abs(a) * 0.3), fall = about(0, 0.5) + a * 0.9, n = 9, tone = about(0.9, 0.2), colour = mix([0.8, 0.66, 0.4], [0.58, 0.54, 0.3], roll() < 0.2 ? 0.8 : roll() * 0.3).map((v) => v * tone), wide = about(0.0095, 0.003);
    let p = [about(0, 0.16), -1, about(0, 0.16)], t = a; const z = about(0, 0.5);
    for (let k = 0; k < n; k++) { const q = add(p, [sin(t), cos(t), z * 0.4], long / n); if (abs(q[0]) > 0.95 || q[1] > 0.95) { t = 9; break; } sheet.strand(p, q, wide * (1 - k / n * 0.8), wide * (1 - (k + 1) / n * 0.8), colour.map((v) => v * (0.72 + 0.4 * (k / n)))); p = q; t += (fall / n) * (0.4 + 1.4 * (k / n)); }
    if (t < 9 && roll() < 0.3) for (let k = 0; k < 5; k++) sheet.leaf(add(p, [0, -k * 0.022, 0]), [sin(t) + about(0, 0.5), cos(t), about(0, 0.4)], [about(0, 0.5), about(0, 0.3), 1], 0.06, 0.008, [0.84, 0.7, 0.45], [0.74, 0.62, 0.38]);
  }
}
/** Runs the colour out into the clear, or a dark rim would show from afar. */
export function spread(px, n, wide, mask = px) {
  const of = wide === 4 ? 4 : 3, levels = [{ n, v: new Float32Array(n * n * 4) }];
  for (let i = 0; i < n * n; i++) { const w = mask[i * 4 + 3] > 90 ? 1 : 0; for (let k = 0; k < 3; k++) levels[0].v[i * 4 + k] = px[i * of + k] * w; levels[0].v[i * 4 + 3] = w; }
  while (levels[levels.length - 1].n > 1) { const a = levels[levels.length - 1], m = a.n >> 1, v = new Float32Array(m * m * 4); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let k = 0; k < 4; k++) v[(y * m + x) * 4 + k] = a.v[(y * 2 * a.n + x * 2) * 4 + k] + a.v[(y * 2 * a.n + x * 2 + 1) * 4 + k] + a.v[((y * 2 + 1) * a.n + x * 2) * 4 + k] + a.v[((y * 2 + 1) * a.n + x * 2 + 1) * 4 + k]; levels.push({ n: m, v }); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; if (mask[i * 4 + 3] > 200) continue; for (const { n: m, v } of levels) { const k = (floor((y * m) / n) * m + floor((x * m) / n)) * 4; if (v[k + 3] > 0) { for (let e = 0; e < 3; e++) px[i * of + e] = v[k + e] / v[k + 3]; break; } } }
}
async function draw(out) {
  const wide = SIDE * 4, high = SIDE * ROWS, colour = Buffer.alloc(wide * high * 4), tilt = Buffer.alloc(wide * high * 3, 128);
  for (const [k, kind] of KINDS.entries()) for (const [name, s] of Object.entries(SHAPES)) {
    seed = 11 + k * 37 + s * 101; const sheet = new Sheet(); DRAW[name](sheet, kind); const own = Buffer.alloc(SIDE * SIDE * 4), leans = Buffer.alloc(SIDE * SIDE * 3, 128);
    const deep = []; for (let i = 0; i < S * S; i += 61) if (sheet.has[i]) deep.push(sheet.z[i]); deep.sort((a, b) => a - b); const z0 = deep[floor(deep.length * 0.05)], z1 = deep[floor(deep.length * 0.9)] + 1e-4, dim = name === "tuft" || name === "pad" ? 0.72 : 0.5; let full = 0;
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
      const m = [0, 0, 0, 0, 0, 0]; let n = 0;
      for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) { const q = (y * D + j) * S + x * D + i; if (!sheet.has[q]) continue; n++; const dark = 1 - dim + dim * max(0, min(1, (sheet.z[q] - z0) / (z1 - z0))); for (let e = 0; e < 3; e++) { m[e] += max(0, sheet.c[q * 3 + e]) ** 2.2 * dark; m[e + 3] += sheet.n[q * 3 + e]; } }
      if (!n) continue; full += n;
      // The foot of a spray is deep in its bush, and dark; its tips are in the light.
      const t = 1 - y / SIDE, deep = name === "spray" ? 0.22 + 0.78 * min(1, t / 0.62) ** 1.3 : 1, o = y * SIDE + x, w = unit(m.slice(3)); for (let e = 0; e < 3; e++) { own[o * 4 + e] = min(255, ((m[e] / n) * deep) ** (1 / 2.2) * 255); leans[o * 3 + e] = w[e] * 127 + 128; }
      own[o * 4 + 3] = (n / (D * D)) * 255;
    }
    spread(own, SIDE, 4); spread(leans, SIDE, 3, own);
    for (let y = 0; y < SIDE; y++) { const o = (s * SIDE + y) * wide + k * SIDE; own.copy(colour, o * 4, y * SIDE * 4, (y + 1) * SIDE * 4); leans.copy(tilt, o * 3, y * SIDE * 3, (y + 1) * SIDE * 3); }
    console.log(kind, name, `${((full / (S * S)) * 100).toFixed(0)}% leaf`);
  }
  // Sides that halve evenly, for the smaller copies the card makes.
  const a = await sharp(colour, { raw: { width: wide, height: high, channels: 4 } }).webp({ quality: 74, alphaQuality: 75, effort: 6, smartSubsample: true }).toFile(path.join(out, "twigs.webp")), b = await sharp(tilt, { raw: { width: wide, height: high, channels: 3 } }).resize(wide / 2).webp({ quality: 58, effort: 6 }).toFile(path.join(out, "twigs-n.webp"));
  console.log("twigs", a.size, b.size);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await draw(process.argv[2]);
