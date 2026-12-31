import * as THREE from "three/webgpu";
import { HILL_REACH, type Plan } from "../cityplans";

/**
 * The lie of the land about a town, in metres, worked out once when one arrives: its height,
 * and three pictures seen from above that tell every surface what is around it.
 */

/** One unit of a plan in metres: a house is ten metres wide. */
export const METRES = 200;
/** How far the pictures from above reach to each side, in metres, and how fine they are. */
export const REACH = 290;
const PX = 512;

export const hash = (x: number, y: number) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Even noise from 0 to 1. */
export function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), u = f(x - i), v = f(y - j);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
export const layered = (x: number, y: number, n: number) => { let sum = 0, a = 0.5, all = 0; for (let i = 0; i < n; i++) { sum += noise(x, y) * a; all += a; a *= 0.5; const t = x * 1.62 - y * 1.18 + 13.7; y = x * 1.18 + y * 1.62 + 7.1; x = t; } return sum / all; };
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Something that stands on the ground, for the shade it makes: middle, half sizes, turn, height. */
export interface Bulk { x: number; z: number; w: number; d: number; turn: number; top: number; soft?: number }

function blur(field: Float32Array, px: number, r: number) {
  const out = new Float32Array(field.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < px; j++) { let sum = 0; for (let i = -r; i <= r; i++) sum += field[j * px + Math.max(0, Math.min(px - 1, i))]; for (let i = 0; i < px; i++) { out[j * px + i] = sum / (2 * r + 1); sum += field[j * px + Math.min(px - 1, i + r + 1)] - field[j * px + Math.max(0, i - r)]; } }
    for (let i = 0; i < px; i++) { let sum = 0; for (let j = -r; j <= r; j++) sum += out[Math.max(0, Math.min(px - 1, j)) * px + i]; for (let j = 0; j < px; j++) { field[j * px + i] = sum / (2 * r + 1); sum += out[Math.min(px - 1, j + r + 1) * px + i] - out[Math.max(0, j - r) * px + i]; } }
  }
  return field;
}

/** Trodden sand: soft dents with a low rim, over small humps. */
function dents(x: number, z: number): number {
  const size = 0.62, i = Math.floor(x / size), j = Math.floor(z / size), thick = 0.35 + 0.65 * smooth(0.35, 0.6, layered(x / 7 + 3, z / 7, 2));
  let deep = 0;
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
    const u = (a + 0.15 + hash(a, b) * 0.7) * size, v = (b + 0.15 + hash(b + 71, a) * 0.7) * size, turn = hash(a + 13, b + 5) * 3.14, c = Math.cos(turn), s = Math.sin(turn), dx = x - u, dz = z - v, r = Math.hypot((dx * c + dz * s) / 0.42, (dz * c - dx * s) / 0.27), k = 0.4 + hash(a + 3, b + 91) * 0.6;
    deep += k * (0.022 * Math.exp(-((r - 1.05) ** 2) * 9) - 0.062 * Math.exp(-(r ** 4) * 1.6));
  }
  return deep * thick + (layered(x / 1.7, z / 1.7 + 9, 3) - 0.5) * 0.13 + (layered(x / 0.33, z / 0.33, 2) - 0.5) * 0.02;
}

export class Ground {
  /** 0 to 1: how much of a place is trodden by the town, and how near water is. */
  private readonly built = new Float32Array(PX * PX);
  private readonly water = new Float32Array(PX * PX);
  private readonly path = new Float32Array(PX * PX);
  private readonly litter = new Float32Array(PX * PX);
  readonly hasWater: boolean;
  /** Where the water stands, in metres. */
  readonly level = -0.62;
  readonly tracks: [number, number][][] = [];
  constructor(private readonly plan: Plan, private readonly seed: number, dry: (x: number, z: number) => boolean, private readonly dunes: number) {
    let wet = 0;
    for (let j = 0; j < PX; j++) for (let i = 0; i < PX; i++) {
      const x = this.metre(i), z = this.metre(j), a = x / METRES, b = z / METRES;
      // The plan ends a little outside the town. A river that reaches its end runs on over the land.
      const r = Math.hypot(a, b);
      if (plan.wet(a, b, 0.002) || !dry(a, b) || (r > 1 && plan.wet(a / r, b / r, 0.002))) { this.water[j * PX + i] = 1; wet++; }
    }
    this.hasWater = wet > 40;
    if (this.hasWater) blur(this.water, PX, 5);
    for (const [x, z, r, built] of plan.shade) if (built) this.dab(this.built, x * METRES, z * METRES, r * METRES * 0.95, 1);
    blur(this.built, PX, 7);
    this.lay();
  }
  private metre = (i: number) => ((i + 0.5) / PX) * 2 * REACH - REACH;
  private dab(field: Float32Array, x: number, z: number, r: number, v: number, add = false) {
    const k = PX / (2 * REACH), u = (x + REACH) * k, w = (z + REACH) * k, s = Math.max(1, r * k);
    for (let j = Math.max(0, Math.floor(w - s)); j <= Math.min(PX - 1, w + s); j++) for (let i = Math.max(0, Math.floor(u - s)); i <= Math.min(PX - 1, u + s); i++) { const f = v * (1 - smooth(0.35, 1, Math.hypot(i + 0.5 - u, j + 0.5 - w) / s)), at = j * PX + i; field[at] = add ? field[at] + f : Math.max(field[at], f); }
  }
  private read(field: Float32Array, x: number, z: number) {
    const u = ((x + REACH) / (2 * REACH)) * PX - 0.5, v = ((z + REACH) / (2 * REACH)) * PX - 0.5, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= PX - 1 || j >= PX - 1) return field[Math.max(0, Math.min(PX - 1, j)) * PX + Math.max(0, Math.min(PX - 1, i))];
    const a = u - i, b = v - j, k = j * PX + i;
    return (field[k] * (1 - a) + field[k + 1] * a) * (1 - b) + (field[k + PX] * (1 - a) + field[k + PX + 1] * a) * b;
  }
  town = (x: number, z: number) => this.read(this.built, x, z);
  wet = (x: number, z: number) => (this.hasWater ? this.read(this.water, x, z) : 0);
  trodden = (x: number, z: number) => this.read(this.path, x, z);

  /** Roads that leave by the gates, or where the streets end, and wander off over the land. */
  private lay() {
    const gates = this.plan.parts.filter((p) => p.piece === "gate").map((p) => [p.at.elements[12] * METRES, p.at.elements[14] * METRES] as [number, number]), from = gates.length ? gates.slice(0, 6) : [0.5, 2.2, 3.9].map((a): [number, number] => { let r = 20; while (r < 170 && this.town(Math.cos(a) * r, Math.sin(a) * r) > 0.12) r += 4; return [Math.cos(a) * (r - 6), Math.sin(a) * (r - 6)]; });
    from.forEach(([x, z], n) => {
      let way = Math.atan2(z, x);
      const line: [number, number][] = [[x - Math.cos(way) * 8, z - Math.sin(way) * 8]], turn = (hash(n, this.seed) - 0.5) * 0.03;
      for (let i = 0; i < 90; i++) { line.push([x, z]); way += turn + (layered(i * 0.12, n * 9 + this.seed, 2) - 0.5) * 0.14; const a = x + Math.cos(way) * 5, b = z + Math.sin(way) * 5; if (this.wet(a, b) > 0.25) way += 0.5; else { x = a; z = b; } }
      this.tracks.push(line);
      for (let i = 1; i < line.length; i++) for (let k = 0; k < 5; k++) { const t = k / 5; this.dab(this.path, line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t, 3.6, 0.9); }
    });
  }
  /** Leaves and shade under what grows. */
  shed(x: number, z: number, r: number) { this.dab(this.litter, x, z, r, 0.85); }

  height(x: number, z: number): number {
    const r = Math.hypot(x, z), s = this.seed, town = this.town(x, z), out = 1 - 0.86 * smooth(0.02, 0.4, town), { hills } = this.plan;
    let h = (layered(x / 105 + s, z / 105, 2) - 0.5) * 11 * out + (layered(x / 31, z / 31 + s, 2) - 0.5) * 1.1 * out;
    // Dunes: long backs that the wind has turned one way, steeper on the lee.
    const away = smooth(120, 330, r) * out * this.dunes;
    if (away > 0) { const u = x * 0.82 + z * 0.57 + 26 * layered(x / 140, z / 140 + s, 2), v = u / 88 + layered(x / 210 + 4, z / 210, 2) * 1.6, t = v - Math.floor(v), back = t < 0.7 ? smooth(0, 0.7, t) : 1 - smooth(0.7, 1, t); h += back * 6.5 * away * (0.35 + 0.9 * layered(x / 170, z / 170 + 9, 2)); }
    if (r > 500) h += smooth(500, 1500, r) * (layered(x / 620 + s, z / 620, 4) - 0.42) * 60 * (0.3 + this.dunes) + smooth(2300, 4300, r) * Math.max(0, layered(x / 1500 + 3, z / 1500 + s, 5) - 0.44) * 900 * this.dunes;
    if (hills) { const side = 1 - smooth(0.86, 1, Math.max(Math.abs(x), Math.abs(z)) / (HILL_REACH * METRES)); if (side > 0) h = h * (1 - side * 0.7) + this.plan.lie(x / METRES, z / METRES) * METRES * side; }
    const w = this.wet(x, z);
    if (w > 0.001) h = h * (1 - smooth(0.05, 0.4, w)) - smooth(0.12, 0.85, w) * 3.2;
    return h;
  }

  /** What each place sees of the sky and of the sun, given what stands about. Red: sky at the ground. Green: how high the things around are. Blue: how much of the ground around has sun. */
  around(bulks: Bulk[], sun: THREE.Vector3): THREE.DataTexture {
    const n = 384, k = n / (2 * REACH), high = new Float32Array(n * n), out = new Uint8Array(n * n * 4);
    for (const b of bulks) {
      const c = Math.cos(b.turn), s = Math.sin(b.turn), reach = Math.hypot(b.w, b.d), u0 = (b.x + REACH) * k, v0 = (b.z + REACH) * k, r = reach * k;
      for (let j = Math.max(0, Math.floor(v0 - r)); j <= Math.min(n - 1, v0 + r); j++) for (let i = Math.max(0, Math.floor(u0 - r)); i <= Math.min(n - 1, u0 + r); i++) {
        const x = (i + 0.5) / k - REACH - b.x, z = (j + 0.5) / k - REACH - b.z, u = x * c - z * s, w = x * s + z * c;
        if (Math.abs(u) < b.w && Math.abs(w) < b.d) high[j * n + i] = Math.max(high[j * n + i], b.top * (b.soft ?? 1));
      }
    }
    const sky = new Float32Array(n * n).fill(1), lit = new Float32Array(n * n), ways = 12, steps = [1, 2, 3.4, 5.5, 9, 14], far = 1 / Math.tan(Math.asin(sun.y)), sx = (sun.x / Math.hypot(sun.x, sun.z)), sz = (sun.z / Math.hypot(sun.x, sun.z));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const at = j * n + i, own = high[at] > 1 ? high[at] : 0;
      let open = 0;
      for (let a = 0; a < ways; a++) { const c = Math.cos((a / ways) * 6.2832 + at * 0.7), s = Math.sin((a / ways) * 6.2832 + at * 0.7); let t = 0; for (const d of steps) { const x = Math.round(i + c * d), y = Math.round(j + s * d); if (x < 0 || y < 0 || x >= n || y >= n) break; t = Math.max(t, (high[y * n + x] - own) / (d / k)); } open += 1 / (1 + t * t); }
      sky[at] = open / ways;
      let sunny = 1;
      for (let d = 1; d < 40; d++) { const x = Math.round(i + sx * d), y = Math.round(j + sz * d); if (x < 0 || y < 0 || x >= n || y >= n) break; if (high[y * n + x] - own > d / k / far) { sunny = 0; break; } }
      lit[at] = sunny;
    }
    blur(sky, n, 1); blur(lit, n, 3);
    const about = blur(high.slice(), n, 3);
    for (let i = 0; i < n * n; i++) { out[i * 4] = sky[i] * 255; out[i * 4 + 1] = Math.min(255, (about[i] / 25) * 255); out[i * 4 + 2] = lit[i] * 255; out[i * 4 + 3] = 255; }
    return picture(out, n);
  }
  /** Red: town. Green: water. Blue: road. Alpha: what fell from the plants. */
  masks(): THREE.DataTexture {
    const out = new Uint8Array(PX * PX * 4), fields = [this.built, this.water, this.path, this.litter];
    for (let i = 0; i < PX * PX; i++) for (let k = 0; k < 4; k++) out[i * 4 + k] = Math.min(255, fields[k][i] * 255);
    return picture(out, PX);
  }

  /** One sheet, fine about the town and ever coarser to the horizon. */
  sheet(side: number): THREE.BufferGeometry {
    const n = side * side, at = new Float32Array(n * 3), way = new Float32Array(n * 3), order = new Uint32Array((side - 1) * (side - 1) * 6), line = Float32Array.from({ length: side }, (_, i) => { const t = (i / (side - 1)) * 2 - 1, a = Math.abs(t); return Math.sign(t) * (300 * a + 6700 * a ** 7); });
    for (let j = 0, i = 0; j < side; j++) for (let k = 0; k < side; k++, i++) { const x = line[k], z = line[j]; at[i * 3] = x; at[i * 3 + 1] = this.height(x, z); at[i * 3 + 2] = z; }
    for (let j = 0, i = 0; j < side; j++) for (let k = 0; k < side; k++, i++) {
      const l = j * side + Math.max(0, k - 1), r = j * side + Math.min(side - 1, k + 1), u = Math.max(0, j - 1) * side + k, d = Math.min(side - 1, j + 1) * side + k, nx = -(at[r * 3 + 1] - at[l * 3 + 1]) / (at[r * 3] - at[l * 3]), nz = -(at[d * 3 + 1] - at[u * 3 + 1]) / (at[d * 3 + 2] - at[u * 3 + 2]), len = Math.hypot(nx, 1, nz);
      way[i * 3] = nx / len; way[i * 3 + 1] = 1 / len; way[i * 3 + 2] = nz / len;
    }
    for (let j = 0, o = 0; j < side - 1; j++) for (let k = 0; k < side - 1; k++) { const a = j * side + k; order[o++] = a; order[o++] = a + side; order[o++] = a + 1; order[o++] = a + 1; order[o++] = a + side; order[o++] = a + side + 1; }
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(at, 3)).setAttribute("normal", new THREE.BufferAttribute(way, 3));
    geometry.setIndex(new THREE.BufferAttribute(order, 1));
    return geometry;
  }
  /** A close patch for the feet of whoever stands there, so that footprints have their shade. */
  patch(x0: number, z0: number, half: number, side: number): THREE.BufferGeometry {
    const geometry = new THREE.PlaneGeometry(half * 2, half * 2, side, side).rotateX(-Math.PI / 2), at = geometry.attributes.position, way = geometry.attributes.normal;
    for (let i = 0; i < at.count; i++) at.setXYZ(i, at.getX(i) + x0, 0, at.getZ(i) + z0);
    // The dents are of a hand's or a foot's size, thick where many have walked.
    const n = side + 1, step = (half * 2) / side, high = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) { const x = at.getX(i), z = at.getZ(i), rim = 1 - smooth(half * 0.78, half * 0.93, Math.hypot(x - x0, z - z0)); high[i] = this.height(x, z) + 0.004 + rim * dents(x, z); at.setY(i, high[i]); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, l = j * n + Math.max(0, i - 1), r = j * n + Math.min(n - 1, i + 1), u = Math.max(0, j - 1) * n + i, d = Math.min(n - 1, j + 1) * n + i, nx = (high[l] - high[r]) / (2 * step), nz = (high[u] - high[d]) / (2 * step), m = Math.hypot(nx, 1, nz); way.setXYZ(k, nx / m, 1 / m, nz / m); }
    return geometry;
  }
}

function picture(data: Uint8Array, side: number): THREE.DataTexture {
  const map = new THREE.DataTexture(data, side, side, THREE.RGBAFormat);
  map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.needsUpdate = true;
  return map;
}
