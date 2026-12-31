/**
 * Makes the pictures of public/rijal/real from the CC0 files of Poly Haven, and draws the palm.
 *
 * usage: node scripts/rijal/real/textures.mjs <folder with models, tex and hdri> <out folder>
 *
 * Leaves get their colour spread under the clear parts, so that no dark rim shows from afar.
 * Of a surface two pictures are kept: its colour, and in one other the two tilts of its normal
 * with its height. All of them repeat already.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const [, , from, out] = process.argv, models = path.join(from, "models"), tex = path.join(from, "tex");
const raw = async (file, size, channels = 3) => { const s = sharp(file).toColourspace("srgb").removeAlpha().resize(size, size, { kernel: "lanczos3" }); return (channels === 1 ? s.extractChannel(0) : s).raw().toBuffer(); };
let sum = 0;
const save = async (data, size, channels, name, quality, to = out) => { const file = path.join(to, `${name}.webp`), { size: long } = await sharp(data, { raw: { width: size, height: size, channels } }).webp({ quality, alphaQuality: 80, effort: 6, smartSubsample: true }).toFile(file); sum += long; console.log(name, size, (long / 1024).toFixed(0), "KB"); };

/** Colour spreads from the leaf into the clear, from fine to coarse. */
async function leaf(name, picture, clear, size, quality = 78, bare = null, to = out) {
  const c = await raw(picture, size), a = await raw(clear, size, 1), px = Buffer.alloc(size * size * 4), sums = [];
  // Plain parts of a picture that no leaf is cut from are taken out.
  if (bare) for (let i = 0; i < a.length; i++) if (bare((i % size) / size, Math.floor(i / size) / size, c[i * 3], c[i * 3 + 1], c[i * 3 + 2])) a[i] = 0;
  let level = { n: size, v: new Float32Array(size * size * 4) };
  for (let i = 0; i < size * size; i++) { const w = a[i] > 150 ? 1 : 0; for (let k = 0; k < 3; k++) level.v[i * 4 + k] = c[i * 3 + k] * w; level.v[i * 4 + 3] = w; }
  for (sums.push(level); level.n > 1; sums.push(level)) {
    const n = level.n >> 1, v = new Float32Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let k = 0; k < 4; k++) v[(y * n + x) * 4 + k] = [0, 1].reduce((s, j) => s + [0, 1].reduce((t, i) => t + level.v[((y * 2 + j) * level.n + x * 2 + i) * 4 + k], 0), 0);
    level = { n, v };
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    for (const { n, v } of sums) { const s = size / n, k = (Math.floor(y / s) * n + Math.floor(x / s)) * 4; if (v[k + 3] > 0) { for (let b = 0; b < 3; b++) px[i * 4 + b] = v[k + b] / v[k + 3]; break; } }
    px[i * 4 + 3] = a[i];
  }
  await save(px, size, 4, `leaf-${name}`, quality, to);
}
const M = (id, file) => path.join(models, id, file);
// The leaves of the trees are for plants.mjs, which makes sprays of them. The olive before the eye keeps its own.
const kept = path.join(from, "leaves"); fs.mkdirSync(kept, { recursive: true });
await leaf("acacia", M("jacaranda_tree", "textures/jacaranda_tree_leaves_diff_1k.jpg"), M("jacaranda_tree", "leaves_alpha.png"), 1024, 95, null, kept);
await leaf("olive", M("island_tree_02", "textures/island_tree_02_leaves_diff_1k.jpg"), M("island_tree_02", "leaves_alpha.png"), 1024, 95, null, kept);
await leaf("olive", M("island_tree_02", "textures/island_tree_02_leaves_diff_1k.jpg"), M("island_tree_02", "leaves_alpha.png"), 512);
await leaf("tamarisk", M("tree_small_02", "textures/tree_small_02_leaves_diff_1k.jpg"), M("tree_small_02", "leaves_alpha.png"), 1024, 95, (u, v, r, g, b) => (u > 0.5 && b < g * 0.5 && r > g * 0.84) || u > 0.862 || (u > 0.45 && v > 0.695), kept);
for (const [name, id] of [["thicket", "searsia_burchellii"], ["bush", "searsia_lucida"], ["saltbush", "othonna_cerarioides"], ["scrub", "wild_rooibos_bush"]]) await leaf(name, M(id, `textures/${id}_diff_1k.jpg`), M(id, "Alpha.png"), 1024, 74);

// The palm: a green blade, a dry one, half a frond of each, the stem, and a bunch of dates.
let seed = 5; const roll = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const tone = (dry) => { const k = 0.8 + roll() * 0.4; return `rgb(${(dry ? [168, 138, 92] : [112, 124, 74]).map((v) => Math.min(255, Math.round(v * k + (roll() - 0.5) * 14))).join()})`; };
const blade = (x0, y0, x1, y1, w, dry) => { const l = Math.hypot(x1 - x0, y1 - y0), nx = (-(y1 - y0) / l) * w, ny = ((x1 - x0) / l) * w, mx = x0 + (x1 - x0) * 0.4, my = y0 + (y1 - y0) * 0.4; return `<path fill="${tone(dry)}" d="M${x0 - nx * 0.4} ${y0 - ny * 0.4}Q${mx - nx} ${my - ny} ${x1} ${y1}Q${mx + nx} ${my + ny} ${x0 + nx * 0.4} ${y0 + ny * 0.4}Z"/>`; };
const half = (x, w, n, dry) => Array.from({ length: n }, (_, i) => { const y = 500 - (i / n) * 440 + roll() * 6; return blade(x + 3, y, x + w * (0.8 + roll() * 0.2), y - 58 - roll() * 34, 5, dry); }).join("") + `<rect x="${x}" y="4" width="6" height="504" fill="${dry ? "#9b8055" : "#8f9560"}"/>`;
const dates = Array.from({ length: 130 }, () => `<ellipse cx="${466 + roll() * 32}" cy="${150 + roll() ** 0.8 * 340}" rx="3.4" ry="5.4" fill="rgb(${150 + roll() * 60},${82 + roll() * 40},${30 + roll() * 20})"/>`).join("");
const drawn = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512">${blade(24, 506, 24, 6, 19, false)}<path d="M24 500V20" stroke="#a9ad78" stroke-width="2"/>${blade(72, 506, 72, 6, 19, true)}${half(100, 188, 27, false)}${half(300, 118, 24, true)}<rect x="430" y="2" width="16" height="508" fill="#96925c"/><path d="M482 4v200" stroke="#b98a3c" stroke-width="5"/>${dates}</svg>`;
const flat = path.join(from, "palm.png"), mask = path.join(from, "palm-mask.png");
await sharp(Buffer.from(drawn)).png().toFile(flat);
await sharp(flat).extractChannel(3).png().toFile(mask);
await leaf("palm", flat, mask, 1024);

/** Colour, and tilt with height. */
async function surface(name, id, size, { quality = 72, bumps = 82, files } = {}) {
  const f = (m) => { const list = fs.readdirSync(tex), hit = list.find((v) => v.startsWith(`${id}_${m}.`)); return hit && path.join(tex, hit); };
  const [colour, tilt, high] = files ?? [f("Diffuse"), f("nor_gl"), f("Displacement")], c = await raw(colour, size), n = await raw(tilt, size), h = high ? await raw(high, size, 1) : null, px = Buffer.alloc(size * size * 3);
  let low = 255, top = 0; if (h) for (const v of h) { low = Math.min(low, v); top = Math.max(top, v); }
  for (let i = 0; i < size * size; i++) { px[i * 3] = n[i * 3]; px[i * 3 + 1] = n[i * 3 + 1]; px[i * 3 + 2] = h ? ((h[i] - low) / (top - low || 1)) * 255 : 128; }
  const mean = [0, 1, 2].map((k) => { let s = 0; for (let i = k; i < c.length; i += 3) s += (c[i] / 255) ** 2.2; return +(s / (size * size)).toFixed(3); });
  await save(c, size, 3, name, quality); await save(px, size, 3, `${name}-n`, bumps); means[name] = mean;
}
const means = {};
await surface("sand", "red_sand", 1024); await surface("steps", "park_sand", 1024); await surface("ripples", "aerial_beach_01", 1024);
await surface("earth", "dirt_aerial_03", 1024); await surface("gravel", "gravelly_sand", 1024);
// Only for towns between hills, and fetched only there.
await surface("rock", "rock_face_03", 1024, { quality: 66, bumps: 76 });
await surface("plaster", "clay_plaster", 1024); await surface("lime", "plaster_stone_wall_01", 1024, { quality: 68 }); await surface("brick", "slumped_mortar_brick", 1024); await surface("worn", "rough_plaster_broken", 1024, { quality: 68 });
await surface("stone", "large_sandstone_blocks_01", 1024); await surface("planks", "weathered_planks", 512); await surface("mat", "reed_roof_03", 512); await surface("trunk", "palm_tree_bark", 512);
await surface("bark", "", 512, { files: [M("jacaranda_tree", "textures/jacaranda_tree_branches_diff_1k.jpg"), M("jacaranda_tree", "textures/jacaranda_tree_branches_nor_gl_1k.jpg"), null] });
for (const [i, id] of ["namaqualand_boulder_02", "namaqualand_boulder_03", "namaqualand_boulder_04", "namaqualand_boulder_05", "namaqualand_rocks_01", "dead_tree_trunk_02", "dry_branches_medium_01"].entries()) {
  const dir = M(id, "textures"), list = fs.readdirSync(dir), hit = (m) => path.join(dir, list.find((v) => v.includes(m)));
  await surface(["rock1", "rock2", "rock3", "rock4", "stones", "log", "branch"][i], "", i < 4 ? 1024 : 512, { quality: 70, bumps: 76, files: [hit("_diff"), hit("_nor_gl"), null] });
}
fs.writeFileSync(path.join(out, "means.json"), JSON.stringify(means));
console.log("sum", (sum / 1e6).toFixed(1), "MB");
