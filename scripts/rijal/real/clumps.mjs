/**
 * Takes four sprays of leaves out of the crown of a tree, each a metre wide, and draws them
 * once as pictures: colour with what is clear, and the tilt of every leaf. A crown or a bush
 * made of such sprays has leaves of their true size, and as many as a real one.
 */
import sharp from "sharp";

const { hypot, min, max, floor } = Math;
const sub = (a, b) => a.map((v, k) => v - b[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = hypot(...a) || 1; return a.map((v) => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** `cards` are leaves with their middle, sides and frame in metres; `wood` the branches; `leaf` the picture of the leaves with its clear parts. */
export async function clumps(cards, frames, wood, leaf, { half = 0.5, side = 512, seed = 3, bark = [96, 78, 60], out, name, quality = 74, thick = 1, keep = 1, above = 0.5, limb = 0.045 }) {
  let s = seed; const roll = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const { data: px, info } = await sharp(leaf).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), W = info.width, H = info.height, big = side * 2;
  const colour = Buffer.alloc(big * big * 4), tilt = Buffer.alloc(big * big * 3, 128);
  let low = [1e9, 1e9, 1e9], high = [-1e9, -1e9, -1e9]; for (const c of cards) { low = low.map((v, k) => min(v, c.mid[k])); high = high.map((v, k) => max(v, c.mid[k])); }
  const middle = low.map((v, k) => (v + high[k]) / 2);
  // Where the crown is thick and the leaves are near its skin.
  const cell = (p) => p.map((v) => floor(v / 0.25)).join(), thickly = new Map(); for (const c of cards) thickly.set(cell(c.mid), (thickly.get(cell(c.mid)) ?? 0) + 1);
  const about = (p) => { let n = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) n += thickly.get(cell([p[0] + i * 0.25, p[1] + j * 0.25, p[2] + k * 0.25])) ?? 0; return n; };
  const tries = Array.from({ length: 260 }, () => cards[floor(roll() * cards.length)].mid).map((p) => ({ p, n: about(p) })).sort((a, b) => b.n - a.n), picked = [];
  for (const { p } of tries) { if (picked.length < 4 && picked.every((q) => hypot(...sub(q, p)) > half * 2.2)) picked.push(p); }
  while (picked.length < 4) picked.push(tries[picked.length * 7].p);
  let told = [];
  picked.forEach((mid, n) => {
    // Seen from outside the crown, and from as far above as is asked.
    const flat = sub(mid, middle), look = unit([flat[0], Math.abs(flat[1]) * 0.3 + above * hypot(flat[0], flat[2]), flat[2]]), right = unit(cross([0, 1, 0], look)), up = cross(look, right), D = 3, S = side * D, z = new Float32Array(S * S).fill(-1e9), c = new Float32Array(S * S * 3), t = new Float32Array(S * S * 3), has = new Uint8Array(S * S);
    const to = (p) => { const d = sub(p, mid); return [(dot(d, right) / half * 0.5 + 0.5) * S, (0.5 - (dot(d, up) / half) * 0.5) * S, dot(d, look)]; };
    const put = (x, y, deep, r, g, b, w) => { const k = y * S + x; if (deep <= z[k]) return; z[k] = deep; has[k] = 1; c[k * 3] = r; c[k * 3 + 1] = g; c[k * 3 + 2] = b; t.set(w, k * 3); };
    // Branches.
    for (let i = 0; i < wood.index.length; i += 3) {
      const P = [0, 1, 2].map((e) => [0, 1, 2].map((k) => wood.position[wood.index[i + e] * 3 + k])); if (hypot(...sub(P[0], mid)) > half * 0.8) continue;
      // No limbs: only what is as thin as a finger.
      if (max(...[0, 1, 2].map((e) => min(hypot(...sub(P[e], P[(e + 1) % 3])), hypot(...sub(P[e], P[(e + 2) % 3]))))) > limb) continue;
      const Q = P.map(to), area = (Q[1][0] - Q[0][0]) * (Q[2][1] - Q[0][1]) - (Q[2][0] - Q[0][0]) * (Q[1][1] - Q[0][1]); if (Math.abs(area) < 1e-6) continue;
      const w = unit(cross(sub(P[1], P[0]), sub(P[2], P[0]))), v = [dot(w, right), dot(w, up), dot(w, look)], f = v[2] < 0 ? -1 : 1;
      for (let y = max(0, floor(min(...Q.map((q) => q[1])))); y <= min(S - 1, max(...Q.map((q) => q[1]))); y++) for (let x = max(0, floor(min(...Q.map((q) => q[0])))); x <= min(S - 1, max(...Q.map((q) => q[0]))); x++) {
        const a = ((x + 0.5 - Q[0][0]) * (Q[2][1] - Q[0][1]) - (Q[2][0] - Q[0][0]) * (y + 0.5 - Q[0][1])) / area, b = ((Q[1][0] - Q[0][0]) * (y + 0.5 - Q[0][1]) - (x + 0.5 - Q[0][0]) * (Q[1][1] - Q[0][1])) / area; if (a < -0.02 || b < -0.02 || a + b > 1.02) continue;
        put(x, y, Q[0][2] + a * (Q[1][2] - Q[0][2]) + b * (Q[2][2] - Q[0][2]), ...bark, v.map((e) => e * f));
      }
    }
    // Leaves, thinning to the rim, so that a spray has no edge of its own.
    let many = 0;
    for (const l of cards) {
      const d = sub(l.mid, mid), r = hypot(dot(d, right), dot(d, up) * 1.05) / half, deep = dot(d, look) / half; if (r > 0.93 || Math.abs(deep) > thick || roll() > keep || roll() < ((r - 0.45) / 0.5) ** 2) continue;
      many++;
      const f = frames[l.frame], o = to(l.mid), a = to(l.mid.map((v, k) => v + l.side[k])), b = to(l.mid.map((v, k) => v + l.up[k])), ax = a[0] - o[0], ay = a[1] - o[1], bx = b[0] - o[0], by = b[1] - o[1], det = ax * by - ay * bx; if (Math.abs(det) < 1) continue;
      const w = unit(cross(l.side, l.up)), v = [dot(w, right), dot(w, up), dot(w, look)], turn = v[2] < 0 ? -1 : 1, rx = Math.abs(ax) + Math.abs(bx), ry = Math.abs(ay) + Math.abs(by), tone = 0.86 + roll() * 0.28;
      for (let y = max(0, floor(o[1] - ry)); y <= min(S - 1, o[1] + ry); y++) for (let x = max(0, floor(o[0] - rx)); x <= min(S - 1, o[0] + rx); x++) {
        const ex = x + 0.5 - o[0], ey = y + 0.5 - o[1], p = (ex * by - ey * bx) / det, q = (ax * ey - ay * ex) / det; if (Math.abs(p) > 1 || Math.abs(q) > 1) continue;
        const u = floor((((f.mid[0] + f.wide[0] * p + f.long[0] * q) % 1) + 1) % 1 * W), h = floor((((f.mid[1] + f.wide[1] * p + f.long[1] * q) % 1) + 1) % 1 * H), k = (h * W + u) * 4; if (px[k + 3] < 110) continue;
        put(x, y, o[2] + p * (a[2] - o[2]) + q * (b[2] - o[2]), px[k] * tone, px[k + 1] * tone, px[k + 2] * tone, v.map((e) => e * turn));
      }
    }
    // What lies deeper is darker.
    const heights = []; for (let k = 0; k < S * S; k += 97) if (has[k]) heights.push(z[k]); heights.sort((a, b) => a - b); const z0 = heights[floor(heights.length * 0.08)] ?? 0, z1 = heights[floor(heights.length * 0.92)] ?? 1;
    const ox = (n % 2) * side, oy = floor(n / 2) * side; let full = 0;
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const m = [0, 0, 0, 0, 0, 0, 0]; for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) { const k = (y * D + j) * S + x * D + i; if (!has[k]) continue; const dark = 0.45 + 0.55 * max(0, min(1, (z[k] - z0) / (z1 - z0 || 1))); m[6]++; for (let e = 0; e < 3; e++) { m[e] += (c[k * 3 + e] / 255) ** 2.2 * dark; m[e + 3] += t[k * 3 + e]; } }
      const k = (oy + y) * big + ox + x; if (!m[6]) continue; full += m[6];
      for (let e = 0; e < 3; e++) colour[k * 4 + e] = min(255, (m[e] / m[6]) ** (1 / 2.2) * 255); colour[k * 4 + 3] = (m[6] / (D * D)) * 255;
      const w = unit([m[3], m[4], m[5]]); for (let e = 0; e < 3; e++) tilt[k * 3 + e] = w[e] * 127 + 128;
    }
    told.push(`${many} (${((full / (S * S)) * 100).toFixed(0)}%)`);
  });
  spread(colour, big, 4); spread(tilt, big, 3, colour);
  await sharp(colour, { raw: { width: big, height: big, channels: 4 } }).webp({ quality, alphaQuality: 70, effort: 6, smartSubsample: true }).toFile(`${out}/clump-${name}.webp`);
  await sharp(tilt, { raw: { width: big, height: big, channels: 3 } }).webp({ quality: 62, effort: 6 }).toFile(`${out}/clump-${name}-n.webp`);
  console.log("clumps", name, told.join(" | "));
}

/** Runs the colour out into the clear, or a dark rim would show from afar. */
function spread(px, n, wide, mask = px) {
  const of = wide === 4 ? 4 : 3, levels = [{ n, v: new Float32Array(n * n * 4) }];
  for (let i = 0; i < n * n; i++) { const w = mask[i * 4 + 3] > 90 ? 1 : 0; for (let k = 0; k < 3; k++) levels[0].v[i * 4 + k] = px[i * of + k] * w; levels[0].v[i * 4 + 3] = w; }
  while (levels[levels.length - 1].n > 1) { const a = levels[levels.length - 1], m = a.n >> 1, v = new Float32Array(m * m * 4); for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let k = 0; k < 4; k++) v[(y * m + x) * 4 + k] = a.v[(y * 2 * a.n + x * 2) * 4 + k] + a.v[(y * 2 * a.n + x * 2 + 1) * 4 + k] + a.v[((y * 2 + 1) * a.n + x * 2) * 4 + k] + a.v[((y * 2 + 1) * a.n + x * 2 + 1) * 4 + k]; levels.push({ n: m, v }); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; if (mask[i * 4 + 3] > 200) continue; for (const { n: m, v } of levels) { const k = (floor((y * m) / n) * m + floor((x * m) / n)) * 4; if (v[k + 3] > 0) { for (let e = 0; e < 3; e++) px[i * of + e] = v[k + e] / v[k + 3]; break; } } }
}

/** Chooses places in a crown, no two nearer than `gap`. */
export function apart(points, gap, roll) {
  const at = new Map(), key = (p) => p.map((v) => floor(v / gap)), out = [];
  const order = points.map((p) => [roll(), p]).sort((a, b) => a[0] - b[0]);
  for (const [, p] of order) { const [i, j, k] = key(p); let free = true; for (let a = -1; a <= 1 && free; a++) for (let b = -1; b <= 1 && free; b++) for (let c = -1; c <= 1 && free; c++) for (const q of at.get(`${i + a},${j + b},${k + c}`) ?? []) if (hypot(...sub(p, q)) < gap) { free = false; break; } if (!free) continue; const name = `${i},${j},${k}`; at.set(name, [...(at.get(name) ?? []), p]); out.push(p); }
  return out;
}
