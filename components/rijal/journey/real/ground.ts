import type { Vector3 } from "three";
import { HILL_REACH, type Plan } from "../cityplans";
import { isleOf, LEVEL, type Isle } from "./isle";
import { hash, layered, METRES, REACH, ridged, sheetAt, smooth, TRAILS } from "./land";
import { SPAN, treads } from "./relief";
import type { Picture, Shape } from "./shape";
import { blur, FAR, FOOT, FPX, read, Water, type Bank } from "./water";

/**
 * The lie of the land about a town, in metres, worked out once when one arrives: its height,
 * and three pictures seen from above that tell every surface what is around it.
 */

const PX = 512;

/** Something that stands on the ground, for the shade it makes: middle, half sizes, turn, height. */
export interface Bulk { x: number; z: number; w: number; d: number; turn: number; top: number; soft?: number; great?: boolean }

/** Trodden sand, as in the picture of it that lies on the rest of the land. */
function dents(x: number, z: number): number {
  const side = 1024, high = treads(side), u = (x / SPAN) * side - 0.5, v = (z / SPAN) * side - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, at = (p: number, q: number) => high[(((q % side) + side) % side) * side + (((p % side) + side) % side)];
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
}

/** What the land of a region is like: its dunes, and whether rock stands about its towns instead. */
export interface Lie { dunes: number; rocky: boolean }

export class Ground {
  /** 0 to 1: how much of a place is trodden by the town, where its roads run, and what fell from the plants. */
  private readonly built = new Float32Array(PX * PX);
  private readonly path = new Float32Array(PX * PX);
  private readonly litter = new Float32Array(PX * PX);
  /** The roads again, further out. */
  private readonly ways = new Float32Array(FPX * FPX);
  private readonly water: Water;
  readonly hasWater: boolean;
  readonly banks: Bank[];
  /** Where the water stands, in metres. */
  readonly level = LEVEL;
  /** The rock in the sea of Alexandria or of Tyre. */
  readonly reef: Isle | null;
  /** How far the town goes. */
  private readonly rim: number;
  private readonly dunes: number;
  private readonly rocky: boolean;
  constructor(private readonly plan: Plan, place: string, readonly seed: number, dry: (x: number, z: number) => boolean, { dunes, rocky }: Lie) {
    this.dunes = dunes; this.rocky = rocky; this.reef = isleOf(plan, place);
    this.water = new Water(plan, place, dry, seed);
    this.hasWater = this.water.any; this.banks = this.water.banks;
    let rim = 60;
    for (const [x, z, r, built] of plan.shade) if (built) { this.dab(this.built, x * METRES, z * METRES, r * METRES * 0.95, 1); rim = Math.max(rim, Math.hypot(x, z) * METRES); }
    this.rim = Math.min(190, rim);
    blur(this.built, PX, 7);
    if (plan.hills) this.terrace();
    this.lay();
  }
  private dab(field: Float32Array, x: number, z: number, r: number, v: number, px = PX, reach = REACH) {
    const k = px / (2 * reach), u = (x + reach) * k, w = (z + reach) * k, s = Math.max(1, r * k);
    for (let j = Math.max(0, Math.floor(w - s)); j <= Math.min(px - 1, w + s); j++) for (let i = Math.max(0, Math.floor(u - s)); i <= Math.min(px - 1, u + s); i++) { const at = j * px + i; field[at] = Math.max(field[at], v * (1 - smooth(0.35, 1, Math.hypot(i + 0.5 - u, j + 0.5 - w) / s))); }
  }
  town = (x: number, z: number) => (Math.abs(x) > REACH || Math.abs(z) > REACH ? 0 : read(this.built, PX, REACH, x, z));
  trodden = (x: number, z: number) => (Math.abs(x) > REACH || Math.abs(z) > REACH ? 0 : read(this.path, PX, REACH, x, z));
  /** Metres from the shore, more than 0 in the water. */
  shore = (x: number, z: number) => {
    if (!this.hasWater) return -40;
    const far = smooth(268, 284, Math.max(Math.abs(x), Math.abs(z)));
    return (far < 1 ? read(this.water.near, PX, REACH, x, z) * (1 - far) : 0) + (far > 0 ? read(this.water.far, FPX, FAR, x, z) * far : 0);
  };
  wet = (x: number, z: number) => smooth(-4, 4, this.shore(x, z));
  /** 0 to 1: open ground that is strewn with stones. */
  stony = (x: number, z: number) => smooth(0.56, 0.7, layered(x / 44 + this.seed, z / 44 + 21, 3)) * (1 - smooth(0.02, 0.12, this.town(x, z))) * (1 - smooth(-12, -4, this.shore(x, z)));
  /** 0 to 1: bare rock. */
  rock = (x: number, z: number): number => (this.reef && this.onReef(x, z) > -5 ? this.reef.bare(this.onReef(x, z)) : this.rocky ? smooth(2.2, 6.5, this.hill(x, z) + (layered(x / 23, z / 23, 3) - 0.5) * 5) * (1 - smooth(0.06, 0.3, this.town(x, z)) * 0.75) * (1 - this.levelled(x, z)) : 0);
  private levelled = (x: number, z: number) => (this.cut && Math.abs(x) < REACH - 2 && Math.abs(z) < REACH - 2 ? read(this.cut.level, PX, REACH, x, z) : 0);

  /** The hills of the plan once the town has been cut into them: how high, and how much of each place is level. */
  private cut: { high: Float32Array; level: Float32Array } | null = null;
  /** No house stands on a slope or against a cliff: each has a level place of its own, and the slope between them is evened. */
  private terrace() {
    const { plan } = this, n = PX * PX, cell = (2 * REACH) / PX, high = new Float32Array(n), level = new Float32Array(n), sum = new Float32Array(n), all = new Float32Array(n);
    for (let j = 0; j < PX; j++) for (let i = 0; i < PX; i++) high[j * PX + i] = plan.lie(((i + 0.5) * cell - REACH) / METRES, ((j + 0.5) * cell - REACH) / METRES) * METRES;
    const even = blur(high.slice(), PX, 15), about = blur(this.built.map((v) => (v > 0.04 ? 1 : 0)), PX, 7);
    // The open middle is as level as it always was.
    if (plan.court) { const [x, z, r] = plan.court, own = plan.lie(x, z) * METRES; this.near(x * METRES, z * METRES, r * METRES, (k, d) => { const w = 1 - smooth(0, 8, d - r * METRES); even[k] = even[k] * (1 - w) + own * w; level[k] = Math.max(level[k], w); sum[k] += own * w ** 20; all[k] += w ** 20; }, 8); }
    const pads = plan.parts.filter(({ piece }) => !/tell|tree|palm|bridge|boats|wheel|porch/.test(piece)).map(({ piece, at }) => {
      const e = at.elements, x = e[12] * METRES, z = e[14] * METRES, turn = Math.atan2(-e[2], e[0]), [w, d] = FOOT[piece] ?? [0.46, 0.46];
      return { x, z, a: Math.hypot(e[0], e[1], e[2]) * METRES * w + 0.6, b: Math.hypot(e[8], e[9], e[10]) * METRES * d + 0.6, c: Math.cos(turn), s: Math.sin(turn), own: read(even, PX, REACH, x, z) };
    });
    // Houses that run into one another stand on one level place.
    const off = (p: (typeof pads)[0], dx: number, dz: number) => Math.hypot(Math.max(0, Math.abs(dx * p.c - dz * p.s) - p.a), Math.max(0, Math.abs(dx * p.s + dz * p.c) - p.b));
    const meet = (p: (typeof pads)[0], q: (typeof pads)[0]) => [-1, 0, 1].some((u) => [-1, 0, 1].some((v) => off(p, q.x + u * q.a * q.c + v * q.b * q.s - p.x, q.z + v * q.b * q.c - u * q.a * q.s - p.z) === 0));
    const one = pads.map((_, i) => i), head = (i: number): number => (one[i] === i ? i : (one[i] = head(one[i])));
    pads.forEach((p, i) => { for (let j = 0; j < i; j++) if (Math.hypot(p.x - pads[j].x, p.z - pads[j].z) < p.a + p.b + pads[j].a + pads[j].b && (meet(p, pads[j]) || meet(pads[j], p))) one[head(i)] = head(j); });
    const heights = new Map<number, number[]>(); pads.forEach((p, i) => heights.set(head(i), [...(heights.get(head(i)) ?? []), p.own]));
    pads.forEach((p, i) => {
      const all_ = heights.get(head(i))!, own = all_.reduce((t, v) => t + v, 0) / all_.length;
      this.near(p.x, p.z, Math.hypot(p.a, p.b), (k, _, dx, dz) => { const v = 1 - smooth(0, 4, off(p, dx, dz)); if (v <= 0) return; level[k] = Math.max(level[k], v); sum[k] += own * v ** 20; all[k] += v ** 20; }, 6);
    });
    for (let k = 0; k < n; k++) { const t = smooth(0.12, 0.6, about[k]), base = high[k] * (1 - t) + even[k] * t; high[k] = all[k] > 0 ? base * (1 - level[k]) + (sum[k] / all[k]) * level[k] : base; }
    this.cut = { high, level };
  }
  /** Every cell of the near pictures within `r` and `more` of a place. */
  private near(x: number, z: number, r: number, each: (k: number, far: number, dx: number, dz: number) => void, more: number) {
    const k = PX / (2 * REACH), u = (x + REACH) * k, v = (z + REACH) * k, s = (r + more) * k;
    for (let j = Math.max(0, Math.floor(v - s)); j <= Math.min(PX - 1, v + s); j++) for (let i = Math.max(0, Math.floor(u - s)); i <= Math.min(PX - 1, u + s); i++) { const dx = (i + 0.5 - u) / k, dz = (j + 0.5 - v) / k; each(j * PX + i, Math.hypot(dx, dz), dx, dz); }
  }

  /** How far a place lies within the shore of the rock in the sea: less than 0 outside of it. */
  onReef = (x: number, z: number): number => { const { reef } = this; if (!reef || Math.hypot(x - reef.x, z - reef.z) > 125) return -99; return reef.edge(x, z); };
  /** The rock over the water: a low shelf that the sea has broken into steps, higher to the middle, and level where people built and walk. */
  private shelf(x: number, z: number, e: number): number {
    const torn = (layered(x / 7.3, z / 7.3 + 3, 3) - 0.5) * 5.4, [even, to] = this.reef!.level(x, z, e);
    const step = smooth(-0.9, 1.1, e + torn * 0.3) * 1.25 + smooth(4.6, 5.9, e + torn) * 0.85 + smooth(9.4, 10.6, e + torn * 1.2) * 0.8, rough = (ridged(x / 9 + 4, z / 9, 3) - 0.45) * 1.7 * smooth(0.5, 5, e) + (ridged(x / 3.7, z / 3.7 + 6, 2) - 0.45) * 0.55;
    return LEVEL - 0.75 + (step + rough) * (1 - even) + (to + 0.75) * even;
  }

  /** Roads that leave by the gates, or where the streets end, and wander off over the land. */
  private lay() {
    const gates = this.plan.parts.filter((p) => p.piece === "gate").map((p) => [p.at.elements[12] * METRES, p.at.elements[14] * METRES] as [number, number]), from = gates.length ? gates.slice(0, 6) : [0.5, 2.2, 3.9].map((a): [number, number] => { let r = 172; while (r > 20 && this.town(Math.cos(a) * r, Math.sin(a) * r) < 0.12) r -= 4; return [Math.cos(a) * (r - 6), Math.sin(a) * (r - 6)]; });
    from.forEach(([x, z], n) => {
      let way = Math.atan2(z, x), kept = 2;
      const first = way;
      const line: [number, number][] = [[x - Math.cos(way) * 8, z - Math.sin(way) * 8]], turn = (hash(n, this.seed) - 0.5) * 0.02;
      for (let i = 0; i < 230; i++) {
        line.push([x, z]);
        way += turn + (layered(i * 0.12, n * 9 + this.seed, 2) - 0.5) * 0.14;
        // Roads go round the water and between the hills.
        const s = [0, -0.5, 0.5, -1.1, 1.1, 1.8, -1.8].find((t) => this.shore(x + Math.cos(way + t) * 13, z + Math.sin(way + t) * 13) < -7 && this.hill(x + Math.cos(way + t) * 30, z + Math.sin(way + t) * 30) < 9) ?? 0;
        way += s * 0.45;
        // One that the water sends back to where it came from ends before it turns.
        const off = Math.abs(way - first); if (off < 0.8) kept = line.length; else if (off > 2) { line.length = kept; break; }
        x += Math.cos(way) * 5; z += Math.sin(way) * 5;
      }
      this.roads.push(line);
      for (let i = 1; i < line.length; i++) {
        if (this.shore(...line[i]) > -2) break;
        for (let k = 0; k < 5; k++) { const t = k / 5; this.dab(this.path, line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t, 3.6, 0.9); }
        this.dab(this.ways, ...line[i], 7, 0.9, FPX, FAR);
      }
    });
  }
  private readonly roads: [number, number][][] = [];
  /** How deep feet and hooves have trodden each place. A road is no band: it is many narrow paths, one beside the other, that part and meet again, as camels walk. Lone ones cross the land between. */
  trails(): Picture {
    const side = 2048, data = new Uint8Array(side * side), k = side / (2 * TRAILS), tread = (x: number, z: number, r: number, much: number) => {
      const u = (x + TRAILS) * k, v = (z + TRAILS) * k, s = r * k * 2;
      for (let j = Math.max(0, Math.floor(v - s)); j <= Math.min(side - 1, v + s); j++) for (let i = Math.max(0, Math.floor(u - s)); i <= Math.min(side - 1, u + s); i++) { const d = Math.hypot(i + 0.5 - u, j + 0.5 - v) / (r * k), at = j * side + i, t = 255 * much * Math.exp(-d * d * 1.3); if (t > data[at]) data[at] = t; }
    };
    const walk = (line: [number, number][], strands: number, wide: number, seed: number, strong: number) => {
      for (let n = 0; n < strands; n++) {
        const own = strands > 1 ? (n / (strands - 1) - 0.5) * 2 * wide : 0;
        for (let i = 1; i + 1 < line.length; i++) {
          const [x0, z0] = line[i - 1], [x1, z1] = line[i], [x2, z2] = line[i + 1], [x3, z3] = line[Math.min(line.length - 1, i + 2)];
          if (Math.max(Math.abs(x1), Math.abs(z1)) > TRAILS + 8) break;
          if (this.shore(x1, z1) > -2) break;
          const l = Math.hypot(x2 - x1, z2 - z1) || 1, steps = Math.ceil(l / 0.3);
          for (let q = 0; q < steps; q++) {
            const t = q / steps, s = (i + t) * 5, c = (a: number, b: number, d: number, e: number) => 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t);
            const off = own + (layered(s / 34 + n * 7.3, seed + n * 3, 3) - 0.5) * (3.2 + wide * 1.6), much = smooth(0.3, 0.52, layered(s / 46 + n * 11, seed + 50, 2)) * strong;
            if (much > 0.03) tread(c(x0, x1, x2, x3) - ((z2 - z1) / l) * off, c(z0, z1, z2, z3) + ((x2 - x1) / l) * off, 0.3 + 0.14 * hash(n, seed), much);
          }
        }
      }
    };
    this.roads.forEach((line, n) => walk(line, 9, 2.7, this.seed + n * 13, 1));
    for (let n = 0; n < 13; n++) {
      const a = hash(n, this.seed + 7) * 6.2832; let r = 190; while (r > 20 && this.town(Math.cos(a) * r, Math.sin(a) * r) < 0.06) r -= 4;
      const line: [number, number][] = []; let x = Math.cos(a) * r, z = Math.sin(a) * r, way = a + (hash(n, 5) - 0.5) * 2.2;
      for (let i = 0; i < 90; i++) { line.push([x, z]); way += (layered(i * 0.09, n * 7 + this.seed, 2) - 0.5) * 0.34; x += Math.cos(way) * 5; z += Math.sin(way) * 5; if (this.shore(x, z) > -4 || this.hill(x, z) > 9) break; }
      walk(line, n % 3 ? 1 : 2, 0.7, this.seed + n * 5 + 200, 0.75);
    }
    return { data, side, one: true };
  }
  /** Leaves and shade under what grows. */
  shed(x: number, z: number, r: number) { this.dab(this.litter, x, z, r, 0.85); }

  /** The hills about a town in a valley: those of the plan, and beyond them others that leave the valley open at two ends. */
  private hill(x: number, z: number): number {
    if (!this.rocky) return 0;
    const { hills } = this.plan, edge = HILL_REACH * METRES * 0.985, r = Math.hypot(x, z), m = Math.max(Math.abs(x), Math.abs(z)), k = m > edge ? edge / m : 1;
    const own = !hills ? 0 : this.cut && m < REACH - 2 && k === 1 ? read(this.cut.high, PX, REACH, x, z) : this.plan.lie((x * k) / METRES, (z * k) / METRES) * METRES * Math.exp(-Math.max(0, m - edge) / 90);
    if (r < 130) return own;
    const a = Math.atan2(z, x) + 0.5 * Math.sin(r / 260 + this.seed), side = Math.abs(Math.sin(a - 1.15 - (this.seed % 5) * 0.13)), open = 0.1 + 0.9 * smooth(0.22, 0.75, side + (layered(x / 160, z / 160 + 5, 2) - 0.5) * 0.5);
    const rise = smooth(150, 430, r) * 0.62 + smooth(380, 1300, r) * 0.75;
    return own + open * rise * (16 + 74 * layered(x / 210 + this.seed, z / 210, 3) ** 1.3 + 46 * (ridged(x / 330 + 7, z / 330 + this.seed, 3) - 0.35));
  }

  height(x: number, z: number): number {
    const r = Math.hypot(x, z), s = this.seed, town = this.town(x, z), out = 1 - 0.86 * smooth(0.02, 0.4, town);
    let h = (layered(x / 105 + s, z / 105, 2) - 0.5) * (this.rocky ? 3 : 9) * out + (layered(x / 31, z / 31 + s, 2) - 0.5) * 1.1 * out;
    // Dunes: long soft backs that the wind has turned one way, steeper on the lee, and small ones that ride on them.
    const away = smooth(this.rim + 12, this.rim + 130, r) * out * this.dunes;
    if (away > 0) {
      const u = x * 0.82 + z * 0.57 + 44 * layered(x / 170, z / 170 + s, 2), v = u / 128 + layered(x / 260 + 4, z / 260, 2) * 1.9, t = v - Math.floor(v), back = t < 0.68 ? smooth(0, 0.68, t) : 1 - smooth(0.68, 1, t), much = smooth(0.3, 0.72, layered(x / 230 + s, z / 230 + 9, 2));
      h += back * 21 * away * (0.16 + much);
      const w = (x * 0.9 + z * 0.44 + 9 * layered(x / 38, z / 38 + s, 2)) / 31 + 5, q = w - Math.floor(w);
      h += (q < 0.7 ? smooth(0, 0.7, q) : 1 - smooth(0.7, 1, q)) * 1.5 * away * much * layered(x / 60 + 2, z / 60, 2) * 1.6;
    }
    if (r > 500) h += smooth(500, 1500, r) * (layered(x / 620 + s, z / 620, 4) - 0.42) * 60 * (0.3 + this.dunes) + smooth(2300, 4300, r) * Math.max(0, layered(x / 1500 + 3, z / 1500 + s, 5) - 0.44) * 900 * Math.max(this.dunes, this.rocky ? 0.9 : 0);
    if (this.rocky) {
      const hill = this.hill(x, z), bare = smooth(1.5, 9, hill) * (1 - smooth(0.02, 0.2, town) * 0.96) * (1 - this.levelled(x, z));
      h = h * (1 - smooth(1, 6, hill) * 0.7) + hill;
      if (bare > 0.01) h += bare * ((ridged(x / 47 + s, z / 47, 3) - 0.42) * 15 + (ridged(x / 13 + 2, z / 13 + s, 2) - 0.45) * 3.6 * (1 - smooth(260, 420, r)));
    }
    // Where there is water the land about it lies above it.
    if (this.hasWater && h < 0.4) h = 0.4 - 0.7 * (1 - Math.exp((h - 0.4) / 0.7));
    // Banks: the land comes down to the water, and beyond the town, where the sheet is coarse, the shallows are only painted on it.
    const d = this.shore(x, z);
    if (d > -26) { const k = smooth(-24, -4, d), deep = Math.max(1 - smooth(262, 280, Math.max(Math.abs(x), Math.abs(z))), smooth(8, 19, d)); h = h * (1 - k) + 0.3 * k - 0.86 * smooth(-5.5, 0, d) - deep * (0.1 + 2.6 * smooth(0, 9, d)) * smooth(-0.6, 0.3, d); }
    if (this.reef) { const e = this.onReef(x, z); if (e > -3) { const k = smooth(-3, 0, e); h = h * (1 - k) + this.shelf(x, z, e) * k; } }
    return h;
  }

  /** What each place sees of the sky and of the sun, given what stands about. Red: sky at the ground. Green: how high the things around are. Blue: how much of the ground around has sun. Alpha: stones, or bare rock. */
  around(bulks: Bulk[], sun: Vector3): Picture {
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
    for (let i = 0; i < n * n; i++) { out[i * 4] = sky[i] * 255; out[i * 4 + 1] = Math.min(255, (about[i] / 25) * 255); out[i * 4 + 2] = lit[i] * 255; const x = ((i % n) + 0.5) / k - REACH, z = (Math.floor(i / n) + 0.5) / k - REACH; out[i * 4 + 3] = Math.max(this.stony(x, z), this.rock(x, z)) * 255; }
    return { data: out, side: n };
  }
  /** Red: town. Green: how far the shore is, 40 metres in all. Blue: road. Alpha: what fell from the plants. */
  masks(): Picture {
    const out = new Uint8Array(PX * PX * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let i = 0; i < PX * PX; i++) { out[i * 4] = byte(this.built[i]); out[i * 4 + 1] = this.hasWater ? byte(this.water.near[i] / 40 + 0.5) : 0; out[i * 4 + 2] = byte(this.path[i]); out[i * 4 + 3] = byte(this.litter[i]); }
    return { data: out, side: PX };
  }
  /** The wide land in the same way. Red: stones or rock. Green: the shore. Blue: road. Alpha: groves too far to be planted. */
  wide(): Picture {
    const out = new Uint8Array(FPX * FPX * 4), byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255))), cell = (2 * FAR) / FPX;
    for (let j = 0; j < FPX; j++) for (let i = 0; i < FPX; i++) { const k = j * FPX + i, x = (i + 0.5) * cell - FAR, z = (j + 0.5) * cell - FAR, d = this.hasWater ? this.water.far[k] : -40; out[k * 4] = byte(Math.max(this.stony(x, z), this.rock(x, z))); out[k * 4 + 1] = this.hasWater ? byte(d / 40 + 0.5) : 0; out[k * 4 + 2] = byte(this.ways[k]); out[k * 4 + 3] = 0; }
    return { data: out, side: FPX };
  }

  /** The heights of the sheet that is drawn, and the trodden place at the feet of whoever stands here. */
  private drawn: { line: Float32Array; high: Float32Array } | null = null;
  private feet: { x: number; z: number; half: number } | null = null;
  /** How high the land is drawn. Between its corners the sheet is flat, so this is not quite `height`: whatever lies on the ground has to lie on this. */
  surface = (x: number, z: number): number => this.even(x, z) + (this.feet ? this.trod(x, z, this.feet) : 0);
  private even(x: number, z: number) { const { drawn } = this; return drawn ? sheetAt(drawn.line, drawn.high, x, z) : this.height(x, z); }
  /** How far the patch lies over the sheet: nothing outside of it. */
  private trod(x: number, z: number, { x: x0, z: z0, half }: { x: number; z: number; half: number }) { const d = Math.hypot(x - x0, z - z0); if (d > half * 0.94) return 0; const rim = 1 - smooth(half * 0.78, half * 0.93, d); return 0.004 + (rim > 0 ? rim * 1.5 * dents(x, z) : 0); }

  /** One sheet, fine about the town and ever coarser to the horizon. */
  sheet(side: number): Shape & { line: Float32Array } {
    const n = side * side, at = new Float32Array(n * 3), way = new Float32Array(n * 3), order = new Uint32Array((side - 1) * (side - 1) * 6), line = Float32Array.from({ length: side }, (_, i) => { const t = (i / (side - 1)) * 2 - 1, a = Math.abs(t); return Math.sign(t) * (300 * a + 6700 * a ** 7); });
    for (let j = 0, i = 0; j < side; j++) for (let k = 0; k < side; k++, i++) { const x = line[k], z = line[j]; at[i * 3] = x; at[i * 3 + 1] = this.height(x, z); at[i * 3 + 2] = z; }
    for (let j = 0, i = 0; j < side; j++) for (let k = 0; k < side; k++, i++) {
      const l = j * side + Math.max(0, k - 1), r = j * side + Math.min(side - 1, k + 1), u = Math.max(0, j - 1) * side + k, d = Math.min(side - 1, j + 1) * side + k, nx = -(at[r * 3 + 1] - at[l * 3 + 1]) / (at[r * 3] - at[l * 3]), nz = -(at[d * 3 + 1] - at[u * 3 + 1]) / (at[d * 3 + 2] - at[u * 3 + 2]), len = Math.hypot(nx, 1, nz);
      way[i * 3] = nx / len; way[i * 3 + 1] = 1 / len; way[i * 3 + 2] = nz / len;
    }
    for (let j = 0, o = 0; j < side - 1; j++) for (let k = 0; k < side - 1; k++) { const a = j * side + k; order[o++] = a; order[o++] = a + side; order[o++] = a + 1; order[o++] = a + 1; order[o++] = a + side; order[o++] = a + side + 1; }
    // The sheet itself is handed away; its heights are kept.
    this.drawn = { line: line.slice(), high: Float32Array.from({ length: n }, (_, i) => at[i * 3 + 1]) };
    return { rows: { position: [at, 3], normal: [way, 3] }, order, line };
  }
  /** A close patch for the feet of whoever stands there, so that footprints have their shade. */
  patch(x0: number, z0: number, half: number, side: number): Shape {
    // The dents are of a hand's or a foot's size, thick where many have walked.
    const n = side + 1, step = (half * 2) / side, at = new Float32Array(n * n * 3), way = new Float32Array(n * n * 3), order = new Uint32Array(side * side * 6);
    const feet = this.feet = { x: x0, z: z0, half };
    for (let i = 0; i < n * n; i++) {
      const x = x0 - half + (i % n) * step, z = z0 - half + Math.floor(i / n) * step;
      at[i * 3] = x; at[i * 3 + 1] = this.even(x, z) + Math.max(0.004, this.trod(x, z, feet)); at[i * 3 + 2] = z;
    }
    const high = (j: number, i: number) => at[(j * n + i) * 3 + 1];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (j * n + i) * 3, nx = (high(j, Math.max(0, i - 1)) - high(j, Math.min(n - 1, i + 1))) / (2 * step), nz = (high(Math.max(0, j - 1), i) - high(Math.min(n - 1, j + 1), i)) / (2 * step), l = Math.hypot(nx, 1, nz); way[k] = nx / l; way[k + 1] = 1 / l; way[k + 2] = nz / l; }
    for (let j = 0, o = 0; j < side; j++) for (let i = 0; i < side; i++) { const a = j * n + i; order[o++] = a; order[o++] = a + n; order[o++] = a + 1; order[o++] = a + n; order[o++] = a + n + 1; order[o++] = a + 1; }
    return { rows: { position: [at, 3], normal: [way, 3] }, order };
  }
}
