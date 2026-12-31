/**
 * The sky of a dive: one Poly Haven sky (CC0), its sun taken out, turned so that the sun
 * stands in the middle of the picture, and pressed into 8 bits.
 *   node scripts/rijal/real/sky.mjs <sky.hdr> <folder of the game's files>
 * Only the half above the horizon is kept. A byte b holds the light (b/255)^2 * TOP.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const [file, out] = process.argv.slice(2), TOP = 6;
const bytes = readFileSync(file);
let at = 0;
const line = () => { let s = ""; while (bytes[at] !== 10) s += String.fromCharCode(bytes[at++]); at++; return s; };
while (line() !== "");
const [, high, , wide] = line().split(" ").map(Number), light = new Float32Array(wide * high * 3), row = new Uint8Array(wide * 4);
for (let y = 0; y < high; y++) {
  if (bytes[at] !== 2 || bytes[at + 1] !== 2) throw new Error("not run-length coded");
  at += 4;
  for (let c = 0; c < 4; c++) for (let x = 0; x < wide;) { let n = bytes[at++]; if (n > 128) { n -= 128; row.fill(bytes[at++], c * wide + x, c * wide + x + n); } else { row.set(bytes.subarray(at, at + n), c * wide + x); at += n; } x += n; }
  for (let x = 0; x < wide; x++) { const e = 2 ** (row[3 * wide + x] - 136); for (let c = 0; c < 3; c++) light[(y * wide + x) * 3 + c] = row[c * wide + x] * e; }
}
let best = 0, sun = 0;
const lum = (i) => light[i * 3] * 0.21 + light[i * 3 + 1] * 0.72 + light[i * 3 + 2] * 0.07;
for (let i = 0; i < wide * high; i++) if (lum(i) > best) { best = lum(i); sun = i; }
// How much light the upper half sends down, to give every sky the same strength.
let sum = 0, all = 0;
for (let y = 0; y < high / 2; y++) { const el = Math.PI / 2 - ((y + 0.5) / high) * Math.PI, w = Math.cos(el) * Math.sin(el); for (let x = 0; x < wide; x++) { sum += Math.min(lum(y * wide + x), 40) * w; all += w; } }
const even = 1 / (sum / all), shift = (sun % wide) - wide / 2, half = high / 2, raw = Buffer.alloc(wide * half * 3);
console.log("sun", ((sun % wide) / wide) * 360, 90 - (Math.floor(sun / wide) / high) * 180, "scale", even);
for (let y = 0; y < half; y++) for (let x = 0; x < wide; x++) for (let c = 0; c < 3; c++) {
  const v = light[(y * wide + ((x + shift + wide) % wide)) * 3 + c] * even, soft = v < 2.5 ? v : 2.5 + (TOP - 2.5) * (1 - Math.exp(-(v - 2.5) / (TOP - 2.5)));
  raw[(y * wide + x) * 3 + c] = Math.max(0, Math.min(255, Math.sqrt(soft / TOP) * 255 + Math.random() + Math.random() - 1));
}
const { size } = await sharp(raw, { raw: { width: wide, height: half, channels: 3 } }).webp({ quality: 90, effort: 6, smartSubsample: true }).toFile(join(out, "sky.webp"));
console.log("sky.webp", size);
