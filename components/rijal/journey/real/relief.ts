import type { Picture } from "./shape";
import { hash } from "./land";

/**
 * The fine shape of the sand, worked out once as three squares that repeat: trodden ground,
 * ground strewn with pebbles, and sand as the wind leaves it. The sun of a town never moves,
 * so each square also knows where it lies in its own shade. That is what makes sand look
 * like sand when the sun is low.
 */

/** How many metres one square spans. */
export const SPAN = 32;
export const TRODDEN = 0, PEBBLES = 1, BLOWN = 2;
const wrap = (i: number, n: number) => ((i % n) + n) % n, fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
/** Even noise of `n` cells to a side that meets itself at the edges, over the whole square: `u` and `v` from 0 to 1. Its corners are worked out once. */
const nets = new Map<number, Float64Array>();
function net(n: number, seed: number) {
  const key = n * 1024 + seed; let has = nets.get(key);
  if (!has) { has = new Float64Array(n * n); for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) has[q * n + p] = hash(p + seed, q + seed * 3); nets.set(key, has); }
  return has;
}
function even(u: number, v: number, n: number, seed: number) { return read(net(n, seed), u, v, n); }
function read(has: Float64Array, u: number, v: number, n: number) {
  const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), a = fade(x - i), b = fade(y - j), i0 = wrap(i, n), i1 = i0 + 1 === n ? 0 : i0 + 1, j0 = wrap(j, n), j1 = j0 + 1 === n ? 0 : j0 + 1, r0 = j0 * n, r1 = j1 * n;
  return (has[r0 + i0] * (1 - a) + has[r0 + i1] * a) * (1 - b) + (has[r1 + i0] * (1 - a) + has[r1 + i1] * a) * b;
}
/** Several rounds of it, each twice as fine and half as strong. */
function rounds(n: number, seed: number, times: number) {
  const all = Array.from({ length: times }, (_, r) => net(n << r, seed + r * 17)); let whole = 0; for (let r = 0, k = 1; r < times; r++, k *= 0.5) whole += k;
  return (u: number, v: number) => { let sum = 0, k = 1; for (let r = 0; r < times; r++, k *= 0.5) sum += read(all[r], u, v, n << r) * k; return sum / whole; };
}

/** Heights in metres. Trodden sand is hollows side by side with sharp backs between them, slumped as dry sand slumps. */
function trodden(side: number): Float32Array {
  const high = new Float32Array(side * side), bendU = rounds(40, 3, 2), bendV = rounds(40, 9, 2), broad = rounds(7, 31, 2), swell = rounds(9, 12, 3);
  // Every hollow's way, middle and size, by cell.
  const sets = ([[52, 0.1, 1], [97, 0.042, 5]] as const).map(([n, deep, seed]) => { const cells = new Float64Array(n * n * 5); for (let l = 0; l < n; l++) for (let k = 0; k < n; k++) { const turn = hash(k + seed, l + 40) * 6.2832; cells.set([Math.cos(turn), Math.sin(turn), hash(k + seed * 7, l), hash(k, l + seed * 7), 0.75 + hash(k + 3, l + seed) * 0.6], (l * n + k) * 5); } return { n, deep, seed, cells }; });
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const u = i / side, v = j / side, pu = u + (bendU(u, v) - 0.5) * 0.018, pv = v + (bendV(u, v) - 0.5) * 0.018;
    let h = 0;
    for (const { n, deep, seed, cells } of sets) {
      const x = pu * n, y = pv * n, a = Math.floor(x), b = Math.floor(y);
      let first = 9, second = 9;
      for (let p = a - 1; p <= a + 1; p++) for (let q = b - 1; q <= b + 1; q++) {
        const o = (wrap(q, n) * n + wrap(p, n)) * 5, c = cells[o], s = cells[o + 1], dx = x - p - cells[o + 2], dy = y - q - cells[o + 3], f = dx * c + dy * s, g = (dy * c - dx * s) * 1.5, e = Math.sqrt(f * f + g * g) * cells[o + 4];
        if (e < first) { second = first; first = e; } else if (e < second) second = e;
      }
      // Each hollow has a depth of its own: some are fresh, some have run full.
      const much = 0.35 + 0.95 * even(u, v, n >> 1, seed + 60);
      h += Math.min(first * first, 0.5) * deep * 2.1 * much - Math.exp(-((second - first) ** 2) * 60) * deep * 0.16 * much;
    }
    high[j * side + i] = h * (0.3 + 0.95 * broad(u, v)) + (swell(u, v) - 0.5) * 0.11 + (even(u, v, 256, 8) - 0.5) * 0.008;
  }
  return high;
}
/** Backs that the wind has driven one way, each steeper on its far side, over soft humps. */
function blown(side: number): Float32Array {
  const high = new Float32Array(side * side), bends = rounds(5, 51, 3), here = rounds(6, 71, 2), there = rounds(8, 91, 2), humps = rounds(6, 22, 4);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const u = i / side, v = j / side, saw = (t: number) => { const f = t - Math.floor(t); return f < 0.7 ? Math.sin((f / 0.7 - 0.5) * Math.PI) * 0.5 + 0.5 : Math.cos(((f - 0.7) / 0.3) * Math.PI) * 0.5 + 0.5; };
    const bend = bends(u, v), great = saw(u * 11 + v * 4 + bend * 2.6) * smooth(0.3, 0.7, here(u, v)), small = saw(u * 52 + v * 17 + bend * 6 + even(u, v, 23, 4) * 1.5) * smooth(0.35, 0.65, there(u, v));
    high[j * side + i] = great * 0.15 + small * 0.026 + (humps(u, v) - 0.5) * 0.4;
  }
  return high;
}
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Stones of all sizes on nearly level ground, the small ones many. Returns also where there is stone. */
function strewn(side: number): [Float32Array, Float32Array] {
  const high = new Float32Array(side * side), stone = new Float32Array(side * side), k = side / SPAN, rough = rounds(10, 7, 4), thick = rounds(6, 44, 2);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) high[j * side + i] = (rough(i / side, j / side) - 0.5) * 0.16;
  for (let n = 0; n < 5200; n++) {
    const u = hash(n, 1), v = hash(n, 2); if (thick(u, v) < 0.34 + hash(n, 3) * 0.3) continue;
    const r = 0.035 + hash(n, 4) ** 8 * 0.24, x = u * side, y = v * side, turn = hash(n, 5) * 6.28, c = Math.cos(turn), s = Math.sin(turn), flat = 0.6 + hash(n, 6) * 0.35, reach = Math.ceil(r * k) + 1, tone = 0.45 + hash(n, 8) * 0.55;
    for (let b = -reach; b <= reach; b++) for (let a = -reach; a <= reach; a++) {
      const i = Math.floor(x) + a, j = Math.floor(y) + b, dx = (i + 0.5 - x) / k, dy = (j + 0.5 - y) / k, e = Math.max(Math.abs(dx * c + dy * s), Math.abs(dy * c - dx * s) / flat) * 0.6 + Math.hypot(dx * c + dy * s, (dy * c - dx * s) / flat) * 0.4, t = e / r;
      if (t >= 1.15) continue;
      const at = wrap(j, side) * side + wrap(i, side), much = 1 - smooth(0.7, 1.15, t);
      high[at] += r * 0.75 * much; stone[at] = Math.max(stone[at], much * tone);
    }
  }
  return [high, stone];
}
/** Dry sand slides where it is steeper than it can stand. */
function slump(high: Float32Array, side: number, steep: number, times: number) {
  const settle = (at: number, to: number) => { const d = high[at] - high[to], over = Math.abs(d) - steep; if (over > 0) { const m = Math.sign(d) * over * 0.3; high[at] -= m; high[to] += m; } };
  for (let r = 0; r < times; r++) for (let j = 0; j < side; j++) { const row = j * side, below = (j + 1 === side ? 0 : j + 1) * side; for (let i = 0; i < side; i++) { settle(row + i, row + (i + 1 === side ? 0 : i + 1)); settle(row + i, below + i); } }
  return high;
}
const kept = new Map<number, Float32Array>();
export function treads(side: number): Float32Array { let has = kept.get(side); if (!has) kept.set(side, has = made(side)); return has; }
function made(side: number): Float32Array { return slump(trodden(side), side, (SPAN / side) * 0.62, 4); }

/** Red and green: the slope, from -1.25 to 1.25. Blue: how high, or where there is stone. Alpha: how much of the sun comes to it. */
export function relief(side: number, sun: { x: number; y: number; z: number }): Picture {
  const data = new Uint8Array(side * side * 4 * 3), cell = SPAN / side, flat = Math.hypot(sun.x, sun.z), sx = sun.x / flat, sz = sun.z / flat, rise = (sun.y / flat) * cell, byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255))), [pebbled, stone] = strewn(side);
  [treads(side), pebbled, slump(blown(side), side, cell * 0.6, 2)].forEach((high, layer) => {
    // The way to the sun, step by step: the same for every place.
    const steps = 22, ways = new Int32Array(steps), downs = new Int32Array(steps), ups = new Float64Array(steps); let low = 9, top = -9;
    for (let n = 0; n < steps; n++) { const d = 1 + n * (1 + n * 0.055); ways[n] = Math.round(sx * d); downs[n] = Math.round(sz * d); ups[n] = d * rise; }
    for (let n = 0; n < high.length; n++) { const v = high[n]; if (v < low) low = v; if (v > top) top = v; }
    const rows = new Int32Array(steps);
    for (let j = 0, o = layer * side * side * 4; j < side; j++) {
      const row = j * side, next = wrap(j + 1, side) * side, prev = wrap(j - 1, side) * side; for (let n = 0; n < steps; n++) rows[n] = wrap(j + downs[n], side) * side;
      for (let i = 0; i < side; i++, o += 4) {
        const own = high[row + i]; let over = -1;
        for (let n = 0; n < steps; n++) { let x = i + ways[n]; if (x >= side) x -= side; else if (x < 0) x += side; const up = high[rows[n] + x] - own - ups[n]; if (up > over) over = up; }
        const e = high[row + (i + 1 === side ? 0 : i + 1)] - high[row + (i === 0 ? side - 1 : i - 1)], f = high[next + i] - high[prev + i];
        data[o] = byte(0.5 - e / (2 * cell) / 2.5); data[o + 1] = byte(0.5 - f / (2 * cell) / 2.5);
        data[o + 2] = byte(layer === PEBBLES ? stone[row + i] : (own - low) / (top - low)); data[o + 3] = byte(1 - smooth(-0.35 * rise, 0.9 * rise, over));
      }
    }
  });
  return { data, side, deep: 3 };
}
