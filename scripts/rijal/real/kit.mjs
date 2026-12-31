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
import { arch, box, dome, drum, slope } from "./clay.mjs";
import { block, CLAYPOT, CLOTH, DARK, door, ends, ladder, MAT, piece, roll, save, shelter, some, spout, steps, TILE, window_, WOOD } from "./parts.mjs";

const { cos, sin, PI } = Math, out = process.argv[2];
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

piece("house10", HOUSE, [-6.4, -0.3, -6.4, 6.4, 7.2, 6.4], (c, p, more) => {
  // Four wings with tiled roofs that fall into the court.
  for (const [x0, z0, x1, z1] of [[-5.5, -5.5, 5.5, -2.7], [-5.5, 2.7, 5.5, 5.5], [-5.5, -5.5, -2.7, 5.5], [2.7, -5.5, 5.5, 5.5]]) c.add(slope(x0, z0, x1, z1, -0.6, 5, 0.004, 0.1), 0.05);
  more(TILE, [-6.4, 3.4, -6.4, 6.4, 7.2, 6.4], { faces: [2600, 420], bend: 0.05 }).add({ near: [-5.9, 3.8, -5.9, 5.9, 6.6, 5.9], at: (x, y, z) => { const r = Math.max(Math.abs(x), Math.abs(z)), top = 4.3 + (r - 2.4) * 0.55 + 0.05 * Math.abs(Math.sin((Math.abs(x) > Math.abs(z) ? z : x) * 7)); return Math.max((y - top) * 0.86, top - 0.45 - y, r - 5.85, 2.3 - r); } }, 0.03);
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
piece("plot", ONE, [-3.6, -0.6, -3.1, 3.6, 2.5, 3.1], (c, p) => { for (const [a, b, d, e] of [[-3.3, 2.45, 3.3, 2.8], [-3.3, -2.8, -2.95, 2.8], [2.95, -2.8, 3.3, 2.8]]) c.add(slope(a, b, d, e, -0.5, 1.95, 0.012, 0.1), 0.08); door(c, p, 1.4, 2.8, 1, 1.7, { flat: true }); p.jar(-2.5, 0, 2, 0.7, 0.27); p.jar(-2, 0, 2.15, 0.5, 0.2); }, { cell: 0.09, faces: [1500, 380], bend: 0.09 });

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

console.log(save(path.join(out, some ? "walls-test.bin" : "walls.bin")), "MB");
