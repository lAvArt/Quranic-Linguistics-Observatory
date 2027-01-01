/**
 * Models the great buildings for the view of a real place, each in a file of its own: public/rijal/real/great-<piece>.bin.
 *
 * usage: node scripts/rijal/real/great.mjs <out folder> [piece ...]
 *
 * Outlines are those of scripts/rijal/town_kit.py, front to +z. A piece shows what lib/rijal/cities.json records of the
 * building in its time and is plain in all else: no dome, tower, basin or ornament is put in because later ages had one.
 * What each rests on is said above it.
 */
import path from "node:path";
import { arch, bow, box, drum, slope } from "./clay.mjs";
import { block, BRICK, colonnade, DARK, door, ends, fresh, GILT, GREEN, LEAD, MARBLE, MAT, MUD, piece, portal, save, spout, STONE, TILE, wanted, window_, WOOD } from "./parts.mjs";

const { cos, sin, PI, min, max, abs, hypot, floor } = Math, out = process.argv[2], ONE = [1, 1, 1];
/** One building, one file. */
function great(name, ...rest) { if (!wanted(name)) return; fresh(); piece(name, ...rest); console.log("  ", save(path.join(out, `great-${name}.bin`)), "MB"); }
/** Four walls about a court. */
const walls = (c, x0, z0, x1, z1, h, thick, lean = 0.006) => { for (const [a, b, d, e] of [[x0, z0, x1, z0 + thick], [x0, z1 - thick, x1, z1], [x0, z0, x0 + thick, z1], [x1 - thick, z0, x1, z1]]) c.add(slope(a, b, d, e, -0.8, h, lean, 0.08), 0.06); };
/** Beams of a flat roof, seen where it ends over a court. */
const eaves = (p, from, to, y, at, side = false, out_ = 0.35) => p.near(() => { for (let t = from + 0.3; t < to; t += 0.62) p.beam(side ? [at, y, t] : [t, y, at], side ? [at + out_, y - 0.03, t] : [t, y - 0.03, at + out_], 0.15, 0.17, WOOD, 0.75); });
const slab = (c, x0, z0, x1, z1, y, h) => c.add(box(x0, y, z0, x1, y + h, z1, 0.06), 0.05);

// The congregational mosque where no more is recorded than that it stood there (Kufa, Basra, al-Fustat, Madina after 91, and many others):
// a walled court, a deep hall of arches on columns towards the wall of prayer (-z), a row of arches on the other sides, flat roofs.
great("mosque", [46, 40, 44], [-23.6, -0.4, -22.8, 23.6, 8.2, 22.8], (c, p, more) => {
  walls(c, -23, -22, 23, 22, 7.2, 1); c.add(box(-22.4, -0.5, -21.6, 22.4, 0.1, 21.6, 0.03), 0.02);
  for (let k = 0; k < 5; k++) colonnade(c, p, -22.2, 22.2, -17.8 + k * 4.1, { bays: 13 });
  slab(c, -22.4, -21.6, 22.4, -0.9, 5.15, 0.75); for (let k = 0; k < 5; k++) c.add(box(-22.3, 5.8, -21.4 + k * 4.1, 22.3, 6.02, -18.2 + k * 4.1, 0.1), 0.25);
  colonnade(c, p, -18.4, 18.4, 18, { bays: 11 }); slab(c, -22.4, 17.4, 22.4, 21.4, 5.15, 0.7);
  for (const s of [-1, 1]) { colonnade(c, p, -1.4, 18, s * 18.4, { bays: 6, side: true }); slab(c, min(s * 17.8, s * 22.4), -1.2, max(s * 17.8, s * 22.4), 21.4, 5.15, 0.7); }
  eaves(p, -17.6, 17.6, 5.3, -0.95); eaves(p, -17.6, 17.6, 5.3, 17.45, false, -0.35); for (const s of [-1, 1]) eaves(p, -0.4, 17.2, 5.3, s * 17.85, true, -0.35 * s);
  portal(c, p, 0, 22, 2.6, 4.2); portal(c, p, 9, 23, 2, 3.5, { side: true }); portal(c, p, 9, -23, 2, 3.5, { side: true, s: -1 });
  for (let k = 0; k < 13; k++) window_(c, p, -20 + k * 3.33, 4.1, -22, 0.65, 1.2, { s: -1, flat: false }); for (let k = 0; k < 5; k++) for (const s of [-1, 1]) window_(c, p, -19.5 + k * 4.1, 4.1, s * 23, 0.65, 1.2, { side: true, s, flat: false });
  p.near(() => { for (let k = 0; k < 7; k++) spout(p, -19 + k * 6.3, 5.95, -22); for (const s of [-1, 1]) for (const z of [-15, -7, 1.5, 15]) spout(p, z, 5.95, s * 23, true); });
}, { cell: 0.13, faces: [21000, 6500], bend: 0.07, deep: true });

// The first mosque of the Prophet: a roof of palm leaves and clay on palm trunks. Walls of clay, no tower, no niche; what is not known is left out.
great("mosque-first", ONE, [-11.4, -0.4, -13.4, 11.4, 4.4, 13.4], (c, p) => {
  walls(c, -11, -13, 11, 13, 3.3, 0.75, 0.02);
  for (const z of [5.6, 8.6, 11.6]) for (let k = 0; k < 7; k++) { const x = -9.3 + k * 3.1, t = 0.36 + 0.06 * sin(k * 7 + z), lean = 0.12 * sin(k * 3 + z * 2); p.beam([x, -0.1, z], [x + lean, 3.05, z + lean * 0.5], t, t, WOOD, 0.8, true); }
  for (const z of [5.6, 8.6, 11.6]) for (let k = 0; k < 6; k++) p.beam([-9.6 + k * 3.1, 3.12 + 0.03 * sin(k * 5), z], [-6 + k * 3.1, 3.12 + 0.03 * sin(k * 9), z], 0.24, 0.22, WOOD, 0.75, true);
  p.near(() => { for (let k = 0; k < 34; k++) { const x = -10.2 + k * 0.62; p.beam([x, 3.3, 5], [x + 0.08 * sin(k * 4), 3.34, 12.4], 0.1, 0.09, WOOD, 0.7, true); } });
  // Leaves laid over the beams, and clay on them; the leaves hang out at the edge.
  for (let k = 0; k < 15; k++) { const x = -10.3 + k * 1.38, w = 0.82, y = 3.42 + 0.05 * sin(k * 5); p.sheet([x, y, 4.55 - 0.25 * abs(sin(k * 3))], [x + w * 1.8, y + 0.02, 4.6 - 0.2 * abs(sin(k * 8))], [x + w * 1.8, y + 0.02, 12.4], [x, y, 12.4], MAT, 0.03, 4); }
  c.add(box(-10.4, 3.42, 5.5, 10.4, 3.66, 12.5, 0.1), 0.1);
  for (const s of [-1, 1]) c.cut(arch(-1, 0.02, 1.7, 2.3, min(s * 10, s * 11.6), max(s * 10, s * 11.6), { side: true, flat: true }), 0.05); c.cut(arch(0, 0.02, 1.8, 2.3, -13.6, -12, { flat: true }), 0.05);
  for (const s of [-1, 1]) p.beam([s * 10.62, 2.4, -2.2], [s * 10.62, 2.4, 0.2], 0.8, 0.2, WOOD, 0.8); p.beam([-1.3, 2.4, -12.62], [1.3, 2.4, -12.62], 0.8, 0.2, WOOD, 0.8);
}, { cell: 0.09, faces: [7000, 1600], bend: 0.12, deep: true });

/** A walled court with one gate, and nothing said of what stood in it: of clay, or of old hewn stone. */
const bare = (stone) => (c, p) => {
  walls(c, -30.5, -19.7, 30.5, 19.7, 5.4, 1.15, 0.008); c.add(box(-30, -0.5, -19, 30, 0.08, 19, 0.03), 0.02);
  if (stone) for (const s of [-1, 1]) { c.add(box(-30.6, 5.1, min(s * 18.5, s * 19.85), 30.6, 5.5, max(s * 18.5, s * 19.85), 0.05), 0.03); c.add(box(min(s * 29.3, s * 30.65), 5.1, -19.8, max(s * 29.3, s * 30.65), 5.5, 19.8, 0.05), 0.03); }
  c.add(slope(28.6, -3.6, 31.4, 3.6, -0.6, 7.2, 0.004, 0.08), 0.05); portal(c, p, 0, 31.4, 3, 4.9, { side: true, flat: stone });
};
great("enclosure", [60, 52, 60], [-31.8, -0.4, -20.2, 33, 8, 20.2], bare(false), { cell: 0.15, faces: [5200, 1500], bend: 0.12 });
// Damascus before 96: the walled ground of the ancient temple.
great("temple", [60, 52, 60], [-31.8, -0.4, -20.2, 33, 8, 20.2], bare(true), { cell: 0.15, faces: [5200, 1500], bend: 0.03, stuff: STONE });

// The Umayyad Mosque of Damascus, finished in 96: "a court with porticoes, and three long aisles crossed by a higher nave with the dome".
// The hall is on the south (+z). No tower: none is in the record of the building.
great("umayyad", [72, 84, 72], [-37, -0.5, -24.4, 37, 17.2, 24.4], (c, p, more) => {
  walls(c, -36, -23.4, 36, 23.4, 9.4, 1.3, 0.002); for (const s of [-1, 1]) { c.add(box(-36.15, 9, min(s * 22, s * 23.55), 36.15, 9.5, max(s * 22, s * 23.55), 0.05), 0.03); c.add(box(min(s * 34.6, s * 36.15), 9, -23.5, max(s * 34.6, s * 36.15), 9.5, 23.5, 0.05), 0.03); }
  c.add(box(-35.4, -0.5, -22.8, 35.4, 0.1, 22.8, 0.03), 0.02);
  // Three aisles along the wall of prayer, each under a roof of two slopes.
  for (const [z, bays] of [[4.6, 9], [10.5, 9], [16.4, 9]]) for (const s of [-1, 1]) colonnade(c, p, s < 0 ? -34.7 : 5, s < 0 ? -5 : 34.7, z, { spring: 5, h: 8.7, bays, r: 0.36, thick: 0.75 });
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) p.gable(s < 0 ? -34.7 : 4.9, s < 0 ? -4.9 : 34.7, 4.5 + k * 5.9 + 0.1, 10.4 + k * 5.9 - 0.1, 8.7, 2.3, "x", LEAD, { over: 0.1 });
  // The nave: higher, across the three, open to the court by a great arch.
  for (const s of [-1, 1]) { c.add(box(min(s * 4.3, s * 5.3), 0, 4.2, max(s * 4.3, s * 5.3), 13, 22.6, 0.05), 0.04); for (const z of [7.55, 13.45, 19.3]) c.cut(bow(z, 0.1, 4.6, 3.9, min(s * 3.8, s * 5.8), max(s * 3.8, s * 5.8), { side: true }), 0.04); for (const z of [6.4, 8.8, 18.6, 21]) window_(c, p, z, 11.1, s * 5.3, 0.8, 1.3, { side: true, s, flat: false, bars: false }); }
  c.add(box(-5.3, 0, 3.9, 5.3, 13, 5, 0.05), 0.04); c.add(box(-5.3, 8, 21.6, 5.3, 13, 22.6, 0.05), 0.04);
  c.add({ near: [-5.3, 12.8, 3.9, 5.3, 16, 5], at: (x, y, z) => max((y - (15.6 - abs(x) * 0.5)) * 0.89, abs(z - 4.45) - 0.55, 12.5 - y) }, 0.04); c.add({ near: [-5.3, 12.8, 21.6, 5.3, 16, 22.6], at: (x, y, z) => max((y - (15.6 - abs(x) * 0.5)) * 0.89, abs(z - 22.1) - 0.5, 12.5 - y) }, 0.04);
  c.cut(bow(0, 0.1, 6.4, 6.6, 3, 6), 0.05); for (const x of [-2, 0, 2]) c.cut(bow(x, 10.6, 11.7, 1.1, 3, 6), 0.03);
  p.gable(-5, 5, 4.7, 9.2, 13, 2.5, "z", LEAD, { over: 0.45 }); p.gable(-5, 5, 17.8, 22, 13, 2.5, "z", LEAD, { over: 0.45 });
  const mid = more(STONE, [-5.6, 11, 8.6, 5.6, 21, 18.4], { faces: [2600, 700], bend: 0.02, cell: 0.12 });
  mid.add(box(-5.1, 11.5, 8.9, 5.1, 16.6, 18.1, 0.06), 0.04); mid.add(box(-5.25, 16.3, 8.75, 5.25, 16.75, 18.25, 0.05), 0.03); mid.add(drum(0, 16, 13.5, 4.5, 4.4, 3.4, 0.06), 0.05); mid.cut(drum(0, 11, 13.5, 3.8, 3.8, 20, 0.05), 0.03);
  for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * 2 * PI, x = cos(a) * 4.5, z = 13.5 + sin(a) * 4.5; mid.cut({ near: [x - 1, 17, z - 1, x + 1, 19, z + 1], at: (X, y, Z) => { const u = -(X) * sin(a) + (Z - 13.5) * cos(a), o = X * cos(a) + (Z - 13.5) * sin(a); return max(y < 18.2 ? max(abs(u) - 0.42, 17.2 - y) : hypot(u, y - 18.2) - 0.42, 4 - o); } }, 0.02); }
  p.turned(0, 19.3, 13.5, [[4.75, 0], [4.72, 0.15], ...Array.from({ length: 9 }, (_, k) => { const t = (k / 8) * (PI / 2); return [4.55 * cos(t) ** 0.85, 0.15 + 5 * sin(t)]; })], 28, LEAD);
  // The porticoes of the other three sides.
  colonnade(c, p, -30.2, 30.2, -18.6, { spring: 4.6, h: 7.2, bays: 15, r: 0.33 }); slab(c, -35, -22.6, 35, -18, 7, 0.6);
  for (const s of [-1, 1]) { colonnade(c, p, -18.6, 4.4, s * 30.2, { spring: 4.6, h: 7.2, bays: 6, r: 0.33, side: true }); slab(c, min(s * 29.6, s * 35), -22.6, max(s * 29.6, s * 35), 4.4, 7, 0.6); }
  portal(c, p, 0, -23.4, 3.6, 5.6, { s: -1 }); for (const s of [-1, 1]) portal(c, p, -7, s * 36, 3.4, 5.4, { side: true, s, ajar: true });
  for (let k = 0; k < 20; k++) { const u = -33 + k * 3.47; if (abs(u) > 5) window_(c, p, u, 6.6, 23.4, 0.95, 1.6, { flat: false, bars: false }); }
}, { cell: 0.17, faces: [26000, 8000], bend: 0.025, stuff: STONE, deep: true });

// The house of a governor or a castle hall: recorded only as having stood there. A block with an open front, plain.
great("hall", [34, 36, 34], [-17.4, -0.4, -10.8, 17.4, 18.2, 12.2], (c, p) => {
  block(c, -17, -10.2, 17, 10.2, -0.6, 12.4, { rim: 0.7, deep: 0.9, lean: 0.006 }); block(c, -6.8, -8.8, 6.8, 3.4, 11, 17.2, { rim: 0.5, deep: 0.8, lean: 0.006 });
  // The porch before it is a room of its own, open by arches on piers.
  c.add(box(-14.6, -0.4, 9.6, 14.6, 8.6, 11.6, 0.06), 0.06); c.cut(box(-13.8, 0.12, 7.2, 13.8, 7.2, 10.9, 0.05), 0.05); for (let k = 0; k < 7; k++) c.cut(arch(-11.7 + k * 3.9, 0.12, 2.8, 6, 10.5, 12.2), 0.05);
  c.add(box(-14.75, 8.4, 9.5, 14.75, 8.95, 11.75, 0.05), 0.04); p.near(() => { for (let k = 0; k < 22; k++) p.beam([-13.3 + k * 1.27, 7.1, 7.1], [-13.3 + k * 1.27, 7.1, 11], 0.18, 0.2, WOOD, 0.45); });
  portal(c, p, 0, 7.2, 2.4, 4.4, { step: false }); for (const x of [-7.8, 7.8]) door(c, p, x, 7.2, 1.3, 2.6);
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { window_(c, p, -7.6 + k * 3.7, 6.6, s * 17, 0.85, 1.7, { side: true, s, flat: false }); if (k % 2) window_(c, p, -7.6 + k * 3.7, 2.4, s * 17, 0.5, 0.8, { side: true, s }); }
  for (let k = 0; k < 8; k++) window_(c, p, -14 + k * 4, 6.6, -10.2, 0.85, 1.7, { s: -1, flat: false }); for (const x of [-15.6, 15.6]) window_(c, p, x, 6.6, 10.2, 0.6, 1.3, { flat: false }); for (const x of [-4, 0, 4]) window_(c, p, x, 13.2, 3.4, 0.9, 1.9, { flat: false });
  for (const s of [-1, 1]) for (const z of [-6, -1.5]) window_(c, p, z, 13.2, s * 6.8, 0.8, 1.6, { side: true, s, flat: false });
  p.near(() => { ends(p, -16.4, 16.4, 11.1, -10.2, false, 0.4, 1); ends(p, -9.6, 9.6, 11.1, 17, true, 0.4, 1); ends(p, -9.6, 9.6, 11.1, -17, true, 0.4, 1); for (const x of [-12, -4, 4, 12]) spout(p, x, 11.6, -10.2); });
}, { cell: 0.13, faces: [11000, 2800], bend: 0.08 });

// The palace of the Golden Gate (Baghdad, 145), and that of al-Hajjaj at Wasit: brick, square, a great arch in the front. The dome is apart, for only these are said to have one that was green.
great("palace", [29, 29, 29], [-15.4, -0.4, -15.4, 15.4, 20, 16.6], (c, p) => {
  block(c, -14.5, -14.5, 14.5, 14.5, -0.6, 12.2, { rim: 0.9, deep: 1, lean: 0.004 });
  for (const y of [3.4, 9.6]) for (const s of [-1, 1]) { c.add(box(-14.62, y, min(s * 14, s * 14.6), 14.62, y + 0.26, max(s * 14, s * 14.6), 0.04), 0.03); c.add(box(min(s * 14, s * 14.6), y, -14.62, max(s * 14, s * 14.6), y + 0.26, 14.62, 0.04), 0.03); }
  c.add(box(-5.4, -0.5, 11, 5.4, 16, 15.6, 0.08), 0.06); c.cut(arch(0, 0.1, 6.4, 12.6, 9.4, 17), 0.05); p.face([[-3.3, 0.1, 9.55], [3.3, 0.1, 9.55], [3.3, 12.7, 9.55], [-3.3, 12.7, 9.55]], DARK, 0.3); c.add(box(-3.4, -0.2, 9.5, 3.4, 6.2, 10.2, 0.05), 0.05); portal(c, p, 0, 10.2, 2.6, 4.6, { step: false });
  c.add(box(-6.4, 10.6, -6.4, 6.4, 19.2, 6.4, 0.08), 0.07); c.cut(box(-5.7, 18.6, -5.7, 5.7, 20, 5.7, 0.05), 0.04);
  for (const s of [-1, 1]) { for (const u of [-11, -7.8, 7.8, 11]) window_(c, p, u, 4.8, s * 14.5, 1.1, 3.2, { s, flat: false, bars: false }); for (const u of [-11, -7.8, -4.6, 0, 4.6, 7.8, 11]) window_(c, p, u, 4.8, s * 14.5, 1.1, 3.2, { side: true, s, flat: false, bars: false }); for (const u of [-3.8, 0, 3.8]) { window_(c, p, u, 14, s * 6.4, 1.3, 3, { s, flat: false, bars: false }); window_(c, p, u, 14, s * 6.4, 1.3, 3, { side: true, s, flat: false, bars: false }); } }
  portal(c, p, 0, -14.5, 2.6, 4.6, { s: -1 });
}, { cell: 0.12, faces: [12000, 3000], bend: 0.05, stuff: BRICK });
const rounded = (r, h, k = 0.85, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * (PI / 2); return [r * cos(t) ** k, h * sin(t)]; });
for (const [name, stuff] of [["dome-green", GREEN], ["dome-plain", BRICK]]) great(name, [29, 29, 29], [-6.4, 18.4, -6.4, 6.4, 22.6, 6.4], (c, p) => {
  c.add(drum(0, 18.6, 0, 5.7, 5.6, 3.4, 0.06), 0.05); for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * 2 * PI; c.cut({ near: [cos(a) * 5.6 - 0.9, 19.4, sin(a) * 5.6 - 0.9, cos(a) * 5.6 + 0.9, 21.6, sin(a) * 5.6 + 0.9], at: (x, y, z) => { const u = -x * sin(a) + z * cos(a), o = x * cos(a) + z * sin(a); return max(y < 20.9 ? max(abs(u) - 0.42, 19.7 - y) : hypot(u, y - 20.9) - 0.42, 4.9 - o); } }, 0.02); }
  p.turned(0, 21.9, 0, [[5.85, -0.05], [5.85, 0.16], ...rounded(5.6, 7.6)], 32, stuff);
}, { cell: 0.11, faces: [2400, 500], bend: 0.03, stuff: BRICK });

// Jerusalem: "a walled ground with a raised platform reached by stairs".
great("esplanade", [100, 100, 124], [-31.8, -0.6, -62.8, 31.8, 5.2, 62.8], (c, p) => {
  walls(c, -31.4, -62.4, 31.4, 62.4, 4.5, 1.2, 0.002); c.add(box(-31, -0.6, -62, 31, 0.1, 62, 0.03), 0.02);
  c.add(box(-17, -0.4, -29.6, 13, 3.6, 14.8, 0.06), 0.04); c.add(box(-17.15, 3.42, -29.75, 13.15, 3.7, 14.95, 0.05), 0.03); c.cut(box(-16.6, 3.6, -29.2, 12.6, 4.4, 14.4, 0.03), 0.02);
  const n = 12, rise = 3.6 / n; for (let k = 0; k < n; k++) { const t = 0.36, y = 3.6 - k * rise, a = k * t; for (const [x0, x1] of [[-6, 2]]) { c.add(box(x0, -0.4, 14.6 + a - 0.3, x1, y, 14.9 + a + t, 0.02), 0.01); c.add(box(x0, -0.4, -29.7 - a - t, x1, y, -29.4 - a + 0.3, 0.02), 0.01); } c.add(box(12.8 + a - 0.3, -0.4, -11.4, 13.1 + a + t, y, -3.4, 0.02), 0.01); c.add(box(-17.1 - a - t, -0.4, -11.4, -16.8 - a + 0.3, y, -3.4, 0.02), 0.01); }
  for (const z of [-40, 0, 30]) portal(c, p, z, -31.4, 2.6, 3.6, { side: true, s: -1 }); portal(c, p, 0, -62.4, 2.6, 3.6, { s: -1 });
}, { cell: 0.19, faces: [9000, 3000], bend: 0.03, stuff: STONE });
// The Dome of the Rock, finished in 72: "an octagon under a dome", with a door to each stair. Gilded brass on the dome (al-Muqaddasi, 375) until it fell in 407, then lead (Nasir-i Khusraw, 438). Stone and marble; the tiles it has today were set some nine centuries later.
for (const [name, stuff] of [["rock", GILT], ["rock-lead", LEAD]]) great(name, [23, 30, 23], [-12.4, -0.4, -12.4, 12.4, 14.6, 12.4], (c, p) => {
  const oct = (r, y0, y1) => ({ near: [-r * 1.09, y0, -r * 1.09, r * 1.09, y1, r * 1.09], at: (x, y, z) => { let d = -9; for (let i = 0; i < 4; i++) { const a = ((i + 0.5) / 4) * PI; d = max(d, abs(x * cos(a) + z * sin(a)) - r); } return max(d, y - y1, y0 - y); } });
  c.add(oct(10.6, -0.5, 8.3), 0.03); c.add(oct(10.75, -0.5, 0.35), 0.02); c.add(oct(10.75, 8.0, 8.4), 0.02); c.cut(oct(9.9, 7.2, 9.4), 0.03);
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * 2 * PI, C = cos(a), S = sin(a), way = i % 2 === 0; for (let k = -2; k <= 2; k++) { const u0 = k * 1.62, wide = 1.02, gate = way && k === 0, foot = gate ? 0 : 1.9, spring = gate ? 3.3 : 5.4, half = gate ? 1.05 : wide / 2; c.cut({ near: [C * 10.6 - S * u0 - 1.6, foot, S * 10.6 + C * u0 - 1.6, C * 10.6 - S * u0 + 1.6, spring + half, S * 10.6 + C * u0 + 1.6], at: (x, y, z) => { const u = -x * S + z * C - u0, o = x * C + z * S; return max(y < spring ? max(abs(u) - half, foot - y) : hypot(u, y - spring) - half, (gate ? 9.7 : 10.28) - o); } }, 0.02);
    if (!gate && k % 2 === 0 || (!gate && abs(k) === 1)) { const o = 10.3, e = (u, y) => [C * o - S * (u0 + u), y, S * o + C * (u0 + u)], q = [e(-0.32, 3), e(0.32, 3), e(0.32, 5.5), e(-0.32, 5.5)], n = [C, 0, S], w = [q[1], q[2]].map((v) => v.map((t, m) => t - q[0][m])), f = [w[0][1] * w[1][2] - w[0][2] * w[1][1], 0, w[0][0] * w[1][1] - w[0][1] * w[1][0]]; p.face(f[0] * n[0] + f[2] * n[2] > 0 ? q : q.reverse(), DARK, 0.5); }
    if (gate) { const e = (u, y, o = 9.82) => [C * o - S * u, y, S * o + C * u], q = [e(-1.05, 0), e(1.05, 0), e(1.05, 4.4), e(-1.05, 4.4)]; p.face(q, DARK, 0.2); p.face([...q].reverse(), DARK, 0.2); for (let b = 0; b < 8; b++) p.beam(e(-0.92 + b * 0.263, 0.05, 9.95), e(-0.92 + b * 0.263, 3.2 + 0.9 * (1 - ((b - 3.5) / 4) ** 2), 9.95), 0.24, 0.07, WOOD, 0.7); } } }
  p.turned(0, 0, 0, [[10.7, 7.5], [5.6, 9.1]], 8, LEAD, { sharp: true });
  c.add(drum(0, 7, 0, 5.75, 5.7, 6.7, 0.05), 0.04); c.add(drum(0, 13.4, 0, 5.95, 5.95, 0.4, 0.04), 0.03); for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * 2 * PI; c.cut({ near: [cos(a) * 5.7 - 0.9, 10.4, sin(a) * 5.7 - 0.9, cos(a) * 5.7 + 0.9, 13.1, sin(a) * 5.7 + 0.9], at: (x, y, z) => { const u = -x * sin(a) + z * cos(a), o = x * cos(a) + z * sin(a); return max(y < 12.3 ? max(abs(u) - 0.46, 10.7 - y) : hypot(u, y - 12.3) - 0.46, 5.25 - o); } }, 0.02); }
  p.turned(0, 13.75, 0, [[6, 0], [6, 0.12], [5.86, 0.2], [5.98, 1.6], ...rounded(6, 7.2, 0.9).map(([r, h]) => [r, h + 1.9])], 40, stuff);
}, { cell: 0.1, faces: [12000, 2800], bend: 0.012, stuff: MARBLE });
// The Aqsa mosque at the southern end, by 96. Of its form then little is known, so: a long hall of stone under three plain roofs, open to the north (+z here) by arches. No dome, no porch of later days.
great("aqsa", [26, 26, 24], [-11.2, -0.4, -13, 11.2, 9.4, 13.4], (c, p) => {
  walls(c, -10.4, -12, 10.4, 12, 6, 0.9, 0.002); c.add(box(-10, -0.4, -11.6, 10, 0.1, 11.6, 0.03), 0.02); for (let k = 0; k < 7; k++) c.cut(bow(-8.6 + k * 2.86, 0.1, 2.9, 1.95, 10.6, 12.8), 0.03);
  for (const x of [-3.6, 3.6]) c.add(box(x - 0.4, 0, -11.6, x + 0.4, 6, 11.6, 0.04), 0.03); for (const s of [-1, 1]) for (let k = 0; k < 6; k++) window_(c, p, -9.6 + k * 3.7, 3.4, s * 10.4, 0.8, 1.5, { side: true, s, flat: false, bars: false }); for (const x of [-6.9, 0, 6.9]) window_(c, p, x, 3.4, -12, 0.8, 1.5, { s: -1, flat: false, bars: false });
  for (const x of [-7, 0, 7]) { p.gable(x - 3.35, x + 3.35, -11.9, 11.9, 6, 1.9, "z", LEAD, { over: 0.1 }); for (const s of [-1, 1]) c.add({ near: [x - 3.5, 5.6, min(s * 11.1, s * 12), x + 3.5, 8, max(s * 11.1, s * 12)], at: (X, y, z) => max((y - (7.95 - abs(X - x) * 0.55)) * 0.87, abs(z - s * 11.55) - 0.45, 5.4 - y, abs(X - x) - 3.45) }, 0.03); }
}, { cell: 0.11, faces: [7000, 1800], bend: 0.02, stuff: STONE, deep: true });

// The great mosque of Cordoba (170): "eleven aisles", each under a tiled roof of its own, open to the court. It is drawn out as the hall was made longer. The court before it is plain.
great("aisles", [42, 80, 30], [-22, -0.4, -16, 22, 14, 16], (c, p) => {
  walls(c, -21, -15, 21, 15, 9.6, 1, 0.002); c.add(box(-20.6, -0.4, -14.6, 20.6, 0.1, 14.6, 0.03), 0.02);
  const w = 40.2 / 11; for (let k = 0; k < 11; k++) { const x = -20.1 + (k + 0.5) * w; c.cut(bow(x, 0.1, 4.2, w - 0.9, -16, -13.4), 0.03); p.gable(x - w / 2 + 0.05, x + w / 2 - 0.05, -14.9, 14.9, 9.6, 1.7, "z", TILE, { over: 0.05 }); for (const s of [-1, 1]) c.add({ near: [x - w / 2, 9.2, min(s * 14, s * 15), x + w / 2, 11.6, max(s * 14, s * 15)], at: (X, y, z) => max((y - (11.35 - abs(X - x) * 0.92)) * 0.72, abs(z - s * 14.5) - 0.5, 9 - y, abs(X - x) - w / 2) }, 0.03); }
  for (let k = 1; k < 11; k++) colonnade(c, p, -13.8, 13.8, -20.1 + k * w, { spring: 4, h: 9.4, bays: 8, side: true, r: 0.24, thick: 0.7 });
  for (const s of [-1, 1]) for (let k = 0; k < 7; k++) { c.add(box(min(s * 20.6, s * 21.9), -0.5, -14 + k * 4.5, max(s * 20.6, s * 21.9), 9.2, -12.4 + k * 4.5, 0.06), 0.05); } for (let k = 0; k < 8; k++) c.add(box(-19.4 + k * 5.35, -0.5, 14.6, -18 + k * 5.35, 9.2, 15.9, 0.06), 0.05);
  for (const s of [-1, 1]) portal(c, p, 1.8, s * 21, 1.9, 3.8, { side: true, s });
}, { cell: 0.14, faces: [14000, 4500], bend: 0.03, stuff: STONE, deep: true });
great("yard", [42, 80, 34], [-22, -0.4, -11, 22, 9.6, 11], (c, p) => {
  walls(c, -21, -10.2, 21, 10.2, 8.8, 1, 0.002); c.cut(box(-20, 0.1, 8.6, 20, 12, 11, 0.04), 0.03); c.add(box(-20.6, -0.4, -10, 20.6, 0.1, 10.4, 0.03), 0.02);
  portal(c, p, 0, -10.2, 3, 5.2, { s: -1 }); for (const s of [-1, 1]) portal(c, p, -1, s * 21, 2.4, 4.4, { side: true, s });
}, { cell: 0.14, faces: [3600, 1000], bend: 0.03, stuff: STONE });

// The mosque of al-Mutawakkil at Samarra (237): "240 by 156 metres, in a wall with round towers". Of brick; the halls about the court stand on plain piers.
great("towered", [68, 100, 68], [-36, -0.4, -24.6, 36, 11, 24.6], (c, p) => {
  walls(c, -34, -22.1, 34, 22.1, 8.4, 0.9, 0.002); c.add(box(-33.6, -0.4, -21.7, 33.6, 0.1, 21.7, 0.03), 0.02);
  for (let k = 0; k < 13; k++) for (const s of [-1, 1]) c.add(drum(-34 + (k * 68) / 12, -0.5, s * 22.4, 1.35, 1.25, 9.1, 0.06), 0.06); for (let k = 1; k < 8; k++) for (const s of [-1, 1]) c.add(drum(s * 34.3, -0.5, -22.1 + (k * 44.2) / 8, 1.35, 1.25, 9.1, 0.06), 0.06);
  const pier = (x, z) => c.add(box(x - 0.36, -0.3, z - 0.36, x + 0.36, 6.3, z + 0.36, 0.05), 0.04);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 12; j++) pier(16 + i * 3.7, -19.6 + j * 3.56); for (let i = 0; i < 2; i++) for (let j = 0; j < 12; j++) pier(-26.8 - i * 3.6, -19.6 + j * 3.56); for (let i = 0; i < 11; i++) for (const s of [-1, 1]) for (const z of [13, 16.8]) pier(-22.6 + i * 3.55, s * z);
  slab(c, 15.4, -21.8, 33.6, 21.8, 6.2, 0.7); slab(c, -33.6, -21.8, -26.2, 21.8, 6.2, 0.7); for (const s of [-1, 1]) slab(c, -27, min(s * 12.4, s * 21.8), 16, max(s * 12.4, s * 21.8), 6.2, 0.7);
  for (let k = 0; k < 7; k++) for (const s of [-1, 1]) portal(c, p, -25.5 + k * 8.5, s * 22.1, 1.7, 3.4, { s, step: false, ajar: k % 2 === 0 }); for (let k = 0; k < 6; k++) portal(c, p, -13.8 + k * 5.5, -34, 1.6, 3.4, { side: true, s: -1, step: false });
  for (let k = 0; k < 12; k++) for (const s of [-1, 1]) window_(c, p, -31.2 + (k * 68) / 12, 5.6, s * 22.1, 0.6, 1.1, { s, bars: false });
}, { cell: 0.16, faces: [22000, 7500], bend: 0.04, stuff: BRICK, deep: true });
// The Malwiya: "a tower standing by itself, with the way up on the outside".
great("spiral", [30, 44, 30], [-10.4, -0.4, -10.4, 10.4, 44.8, 10.4], (c, p) => {
  const T = 5, foot = 2.6, top = 39.4; c.add(box(-9.6, -0.5, -9.6, 9.6, foot, 9.6, 0.07), 0.05);
  c.add({ near: [-9, 2, -9, 9, top + 0.8, 9], at: (x, y, z) => { const r = hypot(x, z), a = ((Math.atan2(z, x) / (2 * PI)) + 1) % 1; let d = 9; for (let k = 0; k <= T; k++) { const t = min(T, k + a), R = 8.7 - (6.4 * t) / T, H = foot + ((top - foot) * t) / T; d = min(d, max(r - R, (y - H) * 0.98)); if (t >= T) break; } return max(d, 1.5 - y); } }, 0.04);
  // The outer edge of the way has a low kerb.
  c.add({ near: [-9, 2, -9, 9, top + 1.4, 9], at: (x, y, z) => { const r = hypot(x, z), a = ((Math.atan2(z, x) / (2 * PI)) + 1) % 1; let d = 9; for (let k = 0; k < T; k++) { const t = k + a, R = 8.7 - (6.4 * t) / T, H = foot + ((top - foot) * t) / T; d = min(d, max(abs(r - R + 0.16) - 0.16, abs(y - H) - 0.45)); } return d; } }, 0.03);
  c.add(drum(0, top - 1, 0, 2.2, 2.05, 5.2, 0.05), 0.04); for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * PI; c.cut({ near: [cos(a) * 2.1 - 0.7, top, sin(a) * 2.1 - 0.7, cos(a) * 2.1 + 0.7, top + 3.6, sin(a) * 2.1 + 0.7], at: (x, y, z) => { const u = -x * sin(a) + z * cos(a), o = x * cos(a) + z * sin(a), s = top + 2.7; return max(y < s ? max(abs(u) - 0.45, top + 0.3 - y) : hypot(u, y - s) - 0.45, (i ? 1.8 : 0.9) - o); } }, 0.02); }
  for (let k = 0; k < 12; k++) c.add(box(10.0 + k * 0.34 - 0.2, -0.4, -1.4, 10.4 + k * 0.34, foot - k * 0.21, 1.4, 0.02), 0.01);
}, { cell: 0.12, faces: [9000, 2600], bend: 0.04, stuff: BRICK });

// Towers for the call. Qayrawan (221): "square, of three stages, about 32 metres high".
great("minaret3", [48, 54, 48], [-8.8, -0.4, -8.8, 8.8, 49.6, 8.8], (c, p) => {
  c.add(slope(-8.2, -8.2, 8.2, 8.2, -0.6, 32.6, 0.014, 0.07), 0.05); block(c, -6, -6, 6, 6, 31, 41.8, { rim: 0.6, deep: 0.9, lean: 0.006 }); c.cut(box(-7, 31.8, -7, 7, 33, 7, 0.05), 0.04); c.add(box(-6, 30, -6, 6, 41, 6, 0.06), 0.05); c.cut(box(-5.3, 40.9, -5.3, 5.3, 43, 5.3, 0.05), 0.04); c.add(box(-4, 39, -4, 4, 48.8, 4, 0.06), 0.05);
  portal(c, p, 0, 8.2, 2.4, 4.6); for (const y of [10, 17, 24]) window_(c, p, 0, y, 8.2 - y * 0.014, 1, 2.2, { flat: false, bars: false }); for (const s of [-1, 1]) for (const y of [13, 22]) window_(c, p, 0, y, s * (8.2 - y * 0.014), 0.7, 1.6, { side: true, s, flat: false, bars: false });
  for (const s of [-1, 1]) { for (const u of [-3.2, 0, 3.2]) { c.cut(bow(u, 33.6, 37, 1.9, min(s * 5.1, s * 6.6), max(s * 5.1, s * 6.6)), 0.03); c.cut(bow(u, 33.6, 37, 1.9, min(s * 5.1, s * 6.6), max(s * 5.1, s * 6.6), { side: true }), 0.03); } c.cut(bow(0, 41.4, 44.8, 2.2, min(s * 2.6, s * 4.6), max(s * 2.6, s * 4.6)), 0.03); c.cut(bow(0, 41.4, 44.8, 2.2, min(s * 2.6, s * 4.6), max(s * 2.6, s * 4.6), { side: true }), 0.03); }
}, { cell: 0.16, faces: [6500, 1500], bend: 0.05, stuff: STONE });
// The square towers (the four of Madina, 91; Harran, Aleppo, al-Ramla, and the west): a plain square shaft, narrow lights for its stair, and an open place at the head. No lantern or dome is recorded, so there is none.
great("minaret4", [40, 40, 40], [-4.3, -0.4, -4.3, 4.3, 37.4, 4.3], (c, p) => {
  c.add(slope(-3.85, -3.85, 3.85, 3.85, -0.6, 36.6, 0.006, 0.07), 0.05); c.cut(box(-3, 31.2, -3, 3, 38, 3, 0.06), 0.05);
  for (const s of [-1, 1]) for (const u of [-1.55, 1.55]) { c.cut(bow(u, 31.4, 34, 1.7, min(s * 2.6, s * 4.2), max(s * 2.6, s * 4.2)), 0.03); c.cut(bow(u, 31.4, 34, 1.7, min(s * 2.6, s * 4.2), max(s * 2.6, s * 4.2), { side: true }), 0.03); }
  for (const y of [30.4]) { c.add(box(-3.85, y, -3.85, 3.85, y + 0.35, 3.85, 0.05), 0.03); }
  portal(c, p, 0, 3.85, 1.6, 3.2); for (const [y, k] of [[8, 0], [14, 1], [20, 2], [26, 3]]) for (let i = 0; i < 4; i++) if ((i + k) % 2 === 0) window_(c, p, 0, y, (i % 2 ? -1 : 1) * (3.85 - y * 0.006), 0.45, 1.5, { side: i > 1, s: i % 2 ? -1 : 1, flat: false, bars: false });
}, { cell: 0.12, faces: [4200, 1000], bend: 0.06 });
// The great round towers of brick (Bukhara 521, Mosul 568).
great("minaretr", [54, 50, 54], [-6.4, -0.4, -6.4, 6.4, 50.6, 6.4], (c, p) => {
  c.add(box(-6, -0.5, -6, 6, 4, 6, 0.07), 0.05); c.add(drum(0, 3, 0, 5.3, 3.6, 38, 0.05), 0.04); for (let k = 0; k < 9; k++) { const y = 7.4 + k * 4, r = 5.3 - ((y - 3) / 38) * 1.7; c.add(drum(0, y, 0, r + 0.12, r + 0.1, 0.7, 0.04), 0.03); }
  c.add(drum(0, 40, 0, 3.6, 4.6, 2, 0.05), 0.04); c.add(drum(0, 41.9, 0, 4.3, 4.2, 5.2, 0.05), 0.04); for (let i = 0; i < 10; i++) { const a = (i / 10) * 2 * PI; c.cut({ near: [cos(a) * 4.2 - 0.9, 42, sin(a) * 4.2 - 0.9, cos(a) * 4.2 + 0.9, 46.4, sin(a) * 4.2 + 0.9], at: (x, y, z) => { const u = -x * sin(a) + z * cos(a), o = x * cos(a) + z * sin(a); return max(y < 45 ? max(abs(u) - 0.6, 42.6 - y) : hypot(u, y - 45) - 0.6, 3.5 - o); } }, 0.02); }
  p.turned(0, 47, 0, [[4.45, 0], [4.4, 0.15], [1.3, 3]], 20, BRICK); portal(c, p, 0, 6, 1.6, 3);
}, { cell: 0.14, faces: [6500, 1500], bend: 0.03, stuff: BRICK });

// The lighthouse of Alexandria: "square below and of white stone, eight-sided above, round at the top".
great("pharos", [60, 72, 60], [-17.2, -0.4, -17.2, 17.2, 70, 17.2], (c, p) => {
  c.add(slope(-16.8, -16.8, 16.8, 16.8, -0.6, 3.6, 0.02, 0.08), 0.05); c.add(slope(-9.1, -9.1, 9.1, 9.1, 3, 39.4, 0.045, 0.07), 0.05); c.add(box(-8.1, 38.8, -8.1, 8.1, 40.6, 8.1, 0.06), 0.05); c.cut(box(-7.4, 39.9, -7.4, 7.4, 42, 7.4, 0.05), 0.04);
  c.add({ near: [-6, 38, -6, 6, 58.4, 6], at: (x, y, z) => { let d = -9; for (let i = 0; i < 4; i++) { const a = (i / 4) * PI; d = max(d, abs(x * cos(a) + z * sin(a)) - 5.1 + (y - 40) * 0.04); } return max(d * 0.99, y - 58.2, 38 - y); } }, 0.04); c.add({ near: [-5.4, 57, -5.4, 5.4, 59.3, 5.4], at: (x, y, z) => { let d = -9; for (let i = 0; i < 4; i++) { const a = (i / 4) * PI; d = max(d, abs(x * cos(a) + z * sin(a)) - 4.7); } return max(d, abs(y - 58.4) - 0.7); } }, 0.03);
  c.add(drum(0, 58, 0, 3, 2.7, 8.6, 0.05), 0.04); for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * PI; c.cut({ near: [cos(a) * 2.8 - 0.8, 60, sin(a) * 2.8 - 0.8, cos(a) * 2.8 + 0.8, 65.4, sin(a) * 2.8 + 0.8], at: (x, y, z) => { const u = -x * sin(a) + z * cos(a), o = x * cos(a) + z * sin(a); return max(y < 64 ? max(abs(u) - 0.62, 60.4 - y) : hypot(u, y - 64) - 0.62, 1.9 - o); } }, 0.02); } p.turned(0, 66.5, 0, [[3, 0], [3, 0.3], [2.6, 1.1], [1.5, 2], [0, 2.4]], 20, STONE);
  portal(c, p, 0, 9.0, 2.4, 7.6, { step: false }); for (const y of [12, 18, 24, 30, 35]) for (const s of [-1, 1]) for (const u of [-3, 0, 3]) { const at = s * (9.1 - (y - 3) * 0.045); window_(c, p, u, y, at, 0.6, 1.4, { s, bars: false }); window_(c, p, u, y, at, 0.6, 1.4, { side: true, s, bars: false }); }
}, { cell: 0.2, faces: [8500, 2200], bend: 0.05, stuff: STONE });

/** A length of portico: a wall behind, arches before it, a flat roof of clay on beams. */
const porch = (stuff, columns) => (c, p, more) => {
  c.add(box(-5.4, -0.5, -1.3, 5.4, 4.95, -0.95, 0.05), 0.05); more(MUD, [-5.15, 4, -1.5, 5.15, 5.4, 1.5], { faces: [420, 120], bend: 0.05 }).add(box(-5.4, 4.4, -1.02, 5.4, 4.86, 1.05, 0.06), 0.05);
  colonnade(c, p, -5, 5, 0.75, { spring: columns ? 2.6 : 2.4, h: 4.5, y: -0.05, bays: 5, thick: 0.42, r: 0.2, stuff, piers: columns ? 0 : 0.62, both: false }); if (columns) p.column(-5, 0, 0.75, 2.6, 0.2, stuff);
  p.near(() => { for (let k = 0; k < 14; k++) p.beam([-4.65 + k * 0.715, 4.36, -1], [-4.65 + k * 0.715, 4.36, 1.3], 0.14, 0.17, WOOD, 0.6); });
};
// Markets, and the first porticoes of Makka (26), whose form is not known: low piers of clay.
great("porch", [10, 24, 10], [-5.15, -0.3, -1.6, 5.15, 5.6, 1.6], porch(MUD, false), { cell: 0.08, faces: [2200, 600], bend: 0.05, still: [1, 0, 0], deep: true });
// Makka from 169: "deep porticoes on marble columns".
great("porch-marble", [10, 24, 10], [-5.15, -0.3, -1.6, 5.15, 5.6, 1.6], porch(MARBLE, true), { cell: 0.08, faces: [2200, 600], bend: 0.02, still: [1, 0, 0], deep: true, stuff: STONE });
// The mosque of al-Madina as Uthman rebuilt it (29): "walls and pillars of stone, and a roof of teak". Its form is not known in detail; three rows of pillars to the south, one on the other sides, as on the map. No tower.
great("mosque-stone", ONE, [-20.8, -0.5, -20.2, 20.8, 6, 20.2], (c, p, more) => {
  walls(c, -20.4, -19.8, 20.4, 19.8, 5.1, 0.9, 0.004); c.add(box(-20, -0.4, -19.4, 20, 0.1, 19.4, 0.03), 0.02);
  const roof = more(MUD, [-20, 4, -19.4, 20, 5.6, 19.4], { faces: [1200, 300], bend: 0.05, cell: 0.16 });
  for (const [a, b, d, e] of [[-19.6, 4.6, 19.6, 19], [-19.6, -19, 19.6, -14.6], [-19.6, -19, -15, 19], [15, -19, 19.6, 19]]) roof.add(box(a, 4.35, b, d, 4.72, e, 0.06), 0.05);
  const row = (a, b, side) => { const [x, z] = a, n = Math.round(hypot(b[0] - x, b[1] - z) / 3.1); for (let k = 0; k <= n; k++) p.column(x + ((b[0] - x) * k) / n, 0.1, z + ((b[1] - z) * k) / n, 3.85, 0.3, STONE); p.beam([x, 4.02, z], [b[0], 4.02, b[1]], 0.34, 0.3, WOOD, 0.7); };
  for (const z of [5, 9.8, 14.6]) row([-18.6, z], [18.6, z]); row([-15.3, -15], [15.3, -15]); for (const s of [-1, 1]) row([s * 15.3, -12], [s * 15.3, 2]);
  p.near(() => { for (let k = 0; k < 60; k++) p.beam([-19.2 + k * 0.65, 4.26, 4.2], [-19.2 + k * 0.65, 4.26, 19], 0.15, 0.17, WOOD, 0.65); for (let k = 0; k < 60; k++) p.beam([-19.2 + k * 0.65, 4.26, -19], [-19.2 + k * 0.65, 4.26, -14.2], 0.15, 0.17, WOOD, 0.65); for (const s of [-1, 1]) for (let k = 0; k < 27; k++) p.beam([s * 19.4, 4.26, -13.6 + k * 0.65], [s * 14.6, 4.26, -13.6 + k * 0.65], 0.15, 0.17, WOOD, 0.65); });
  portal(c, p, 0, -19.8, 2, 3.2, { s: -1, flat: true }); for (const s of [-1, 1]) for (const z of [-7, 2.4]) portal(c, p, z, s * 20.4, 1.8, 3, { side: true, s, flat: true });
}, { cell: 0.12, faces: [6000, 1600], bend: 0.04, stuff: STONE, deep: true });
