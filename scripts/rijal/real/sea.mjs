/**
 * Models what stands in the water for the view of a real place: public/rijal/real/sea.bin.
 *
 * usage: node scripts/rijal/real/sea.mjs <out folder> [piece ...]
 *
 * All is in metres, y up, and y = 0 is the face of the water. A bridge of boats is told of in Baghdad and other towns:
 * hulls side by side across the stream, made fast to one another, and planks laid over them. Its hulls, rails and ropes
 * are the common ones of river boats; nothing more is known of them. The way to the lighthouse of Alexandria was measured
 * by Ibn al-Shaykh: laid of stone over the sea, 20 cubits wide and 3 over the water.
 */
import path from "node:path";
import { box } from "./clay.mjs";
import { piece, roll, save, some, STONE, WOOD } from "./parts.mjs";

const { abs, max, min, sin, sqrt } = Math, out = process.argv[2], ONE = [1, 1, 1];
/** How much of the bridge one hull carries, how high the planks lie, and half of their width. */
const BAY = 5.4, DECK = 1.34, HALF = 2.5;

/** A river boat along z: planked sides that rise to both ends. `cut` is how many pieces it is long. */
function hull(p, { long, wide, deep = 0.55, rise = 0.55, x = 0, cut = 14, strakes = 5 }) {
  const at = (t, v, inner = 0) => {
    const full = max(0, 1 - abs(t) ** 2.7) ** 0.62, top = 0.92 + rise * abs(t) ** 2.4, foot = -deep + (deep + 0.35) * abs(t) ** 5, belly = sqrt(1 - (1 - v) ** 2.3);
    return [x + max(0, (wide / 2) * (0.06 + 0.94 * full) * belly - inner), foot + (top - foot) * v + (v < 0.5 ? inner : 0), (long / 2) * t * (0.9 + 0.1 * v)];
  };
  const put = (q, way, shade) => { const u = q[1].map((v, k) => v - q[0][k]), w = q[2].map((v, k) => v - q[0][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; p.face(n[0] * way[0] + n[1] * way[1] + n[2] * way[2] > 0 ? q : [...q].reverse(), WOOD, shade); };
  const flip = (q, s) => (s < 0 ? q.map(([a, b, c]) => [2 * x - a, b, c]) : q);
  for (const s of [-1, 1]) for (let j = 0; j < strakes; j++) {
    const own = 0.62 + roll() * 0.2;
    for (let i = 0; i < cut; i++) {
      const a = (i / cut) * 2 - 1, b = ((i + 1) / cut) * 2 - 1, v = j / strakes, w = (j + 1) / strakes;
      // Each plank laps a little over the one below it.
      const lap = (q, k) => [q[0] + k, q[1], q[2]];
      put(flip([lap(at(a, v), 0.035), lap(at(b, v), 0.035), at(b, w), at(a, w)], s), [s, -0.2, 0], own * (0.72 + 0.28 * v));
      put(flip([at(a, v, 0.09), at(b, v, 0.09), at(b, w, 0.09), at(a, w, 0.09)], s), [-s, 0.6, 0], 0.32 + 0.3 * v);
    }
  }
  return at;
}
/** The rail that closes the sides, the ribs, and the posts at both ends. */
function trim(p, at, x, cut) {
  for (const s of [-1, 1]) for (let i = 0; i < cut; i++) { const a = at((i / cut) * 2 - 1, 1), b = at(((i + 1) / cut) * 2 - 1, 1); p.beam([x + s * (a[0] - x - 0.03), a[1], a[2]], [x + s * (b[0] - x - 0.03), b[1], b[2]], 0.15, 0.09, WOOD, 0.9); }
  for (const t of [-0.66, -0.4, 0.4, 0.66]) { const a = at(t, 0.93, 0.08); p.beam([2 * x - a[0], a[1], a[2]], a, 0.2, 0.07, WOOD, 0.7); }
  for (const s of [-1, 1]) { const a = at(s, 0.2), b = at(s, 1); p.beam([x, a[1] - 0.1, a[2] + s * 0.03], [x, b[1] + 0.32, b[2] + s * 0.16], 0.15, 0.15, WOOD, 0.75, true); }
}
/** The planks across the way, each a little out of line, on two long beams, and a rope on posts to both sides. */
function deck(p) {
  for (const z of [-1.7, 0, 1.7]) p.beam([-BAY / 2, DECK - 0.2, z], [BAY / 2, DECK - 0.2, z], 0.22, 0.26, WOOD, 0.5);
  p.near(() => { const n = 15, w = BAY / n; for (let i = 0; i < n; i++) { const x = -BAY / 2 + (i + 0.5) * w, a = HALF - 0.12 + roll() * 0.3, b = HALF - 0.12 + roll() * 0.3, y = DECK + roll() * 0.03; p.beam([x, y, -a], [x + (roll() - 0.5) * 0.05, y + (roll() - 0.5) * 0.03, b], w - 0.03 - roll() * 0.03, 0.08, WOOD, 0.74 + roll() * 0.26); } });
  p.far(() => p.beam([-BAY / 2, DECK, 0], [BAY / 2, DECK, 0], HALF * 2, 0.08, WOOD, 0.88));
  for (const s of [-1, 1]) for (const x of [-BAY / 4, BAY / 4]) {
    p.beam([x, DECK - 0.3, s * (HALF - 0.2)], [x + (roll() - 0.5) * 0.06, DECK + 0.98, s * (HALF - 0.16)], 0.11, 0.11, WOOD, 0.75, true);
    p.near(() => { for (const y of [0.9, 0.5]) for (let k = 0; k < 4; k++) { const u = (i) => [x + (BAY / 2) * (i / 4), DECK + y - 0.13 * 4 * (i / 4) * (1 - i / 4), s * (HALF - 0.16)]; if (x < 0) p.beam(u(k), u(k + 1), 0.045, 0.045, WOOD, 0.95); else if (k < 2) p.beam(u(k), u(k + 1), 0.045, 0.045, WOOD, 0.95); else { const back = (i) => { const q = u(i); return [q[0] - BAY, q[1], q[2]]; }; p.beam(back(k), back(k + 1), 0.045, 0.045, WOOD, 0.95); } } });
  }
}
const boat = (name, form, more) => piece(name, ONE, [-0.3, -0.3, -0.3, 0.3, 0.3, 0.3], (c, p) => {
  p.near(() => trim(p, hull(p, { ...form, cut: 16 }), 0, 16)); p.far(() => hull(p, { ...form, cut: 6, strakes: 2 }));
  deck(p); more?.(p);
}, { bare: true });
// The ropes that hold a hull against the stream go down before its bow.
boat("boats1", { long: 11.6, wide: 3.7 }, (p) => p.near(() => { for (const s of [-1, 1]) p.beam([s * 0.1, 1.35, 5.3], [s * 0.9, -0.5, 9.4], 0.05, 0.05, WOOD, 0.9); }));
boat("boats2", { long: 10.2, wide: 3.4, rise: 0.75, deep: 0.5 }, (p) => p.near(() => { p.beam([-0.5, 1.02, 3.3], [0.55, 1.06, 3.5], 0.3, 0.16, WOOD, 0.95); p.jar(0.6, 0.1, -3.3, 0.7, 0.26); }));

// Where the bridge comes to the bank: a low stone footing, and planks that lead down to the road. It falls towards +x.
piece("landing", ONE, [-1.6, -2.2, -3.6, 3.4, 1.6, 3.6], (c, p) => {
  // Its top falls with the planks.
  const fall = (x) => DECK - 0.14 - (1.32 * max(0, x + 1.3)) / 8.5;
  c.add({ near: [-1.4, -2.2, -3.2, 3.2, DECK, 3.2], at: (x, y, z) => max(abs(x - 0.9) - 2.1, abs(z) - 3 + 0.05 * y, y - fall(x)) - 0.05 }, 0.1);
  for (let k = 0; k < 7; k++) for (const s of [-1, 1]) { const x = -1 + roll() * 3.4, z = s * (2.9 + roll() * 0.5), r = 0.35 + roll() * 0.35; c.add(box(x - r, -1.6, z - r * 0.8, x + r, -0.1 + roll() * 0.9, z + r * 0.8, 0.14), 0.05); }
  for (const z of [-1.9, 0, 1.9]) p.beam([-1.3, DECK - 0.16, z], [7.2, -0.1, z], 0.24, 0.24, WOOD, 0.5);
  for (let i = 0; i < 22; i++) { const t = (i + 0.5) / 22, x = -1.3 + t * 8.4, y = DECK + 0.01 + (0.04 - DECK - 0.0) * max(0, (x + 1.3) / 8.5); p.beam([x, y, -HALF + roll() * 0.25], [x, y + (roll() - 0.5) * 0.03, HALF - roll() * 0.25], 0.35, 0.08, WOOD, 0.72 + roll() * 0.26); }
  for (const s of [-1, 1]) p.beam([-0.9, 0.4, s * (HALF + 0.1)], [-0.9, DECK + 1.35, s * (HALF + 0.1)], 0.26, 0.26, WOOD, 0.8, true);
}, { stuff: STONE, cell: 0.1, faces: [1500, 420], bend: 0.06 });

// Ten metres of the way over the sea: courses of large blocks, worn and shifted by the waves, its top just uneven.
piece("causeway", [10, 6, 14], [-5.1, -2.6, -6.6, 5.1, 2, 6.6], (c) => {
  c.add({ near: [-5.6, -3, -5.4, 5.6, 1.4, 5.4], at: (x, y, z) => max(abs(z) - 4.55 + 0.12 * (y + 0.5), y - 1.3) - 0.03 }, 0.05);
  // The pavement, and the larger stones of both edges; those that lie across a joint are in the next length too.
  for (let x = -5; x < 4.9; x += 1.25) for (let k = 0; k < 6; k++) { const z = -3.3 + k * 1.32 + sin(x * 3.1 + k) * 0.08, y = 1.36 + 0.13 * sin(x * 2.51 * 1.005 + k * 2.3) * sin(k * 1.7 + 0.4); c.add(box(x + 0.03, 0.9, z - 0.63, x + 1.22, y, z + 0.63, 0.07), 0.02); }
  for (const s of [-1, 1]) for (let j = 0; j < 3; j++) for (let x = -5 + (j % 2) * 0.83; x < 4.8; x += 1.667) { const top = 1.5 - j * 0.78 + (roll() - 0.5) * 0.14, z = s * (4.35 + j * 0.24 + (roll() - 0.5) * 0.2), w = 0.62 + roll() * 0.12; if (roll() < 0.07 * (1 + j)) continue; c.add(box(x + 0.05, top - 0.74, z - w, min(5.2, x + 1.61), top, z + w, 0.1), 0.02); }
  // What the sea has broken off lies at the foot.
  for (let k = 0; k < 9; k++) { const s = k % 2 ? 1 : -1, x = -4.2 + roll() * 8.4, z = s * (5.35 + roll() * 0.9), r = 0.35 + roll() * 0.45; c.add(box(x - r, -1.8, z - r * 0.8, x + r, -0.1 + roll() * 0.55, z + r * 0.8, 0.16), 0.04); }
}, { stuff: STONE, cell: 0.1, faces: [4600, 1100], bend: 0.05, still: [1, 0, 0] });

console.log(save(path.join(out, some ? "sea-test.bin" : "sea.bin")), "MB");
