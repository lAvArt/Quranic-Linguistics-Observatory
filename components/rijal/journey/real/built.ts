import * as THREE from "three";
import type { Kit } from "../towns";
import type { Plan } from "../cityplans";
import { type Bulk, type Ground } from "./ground";
import { hash, layered, METRES } from "./land";
import { type Herd, type Item, packed, type Shape } from "./shape";
import { FOOT } from "./water";

/** The houses, walls and great buildings of a plan. Those that were not made anew come from the map's own kit, in the new stuff. */

/** What the kit's colours are made of: wood, dark, and all else a wall with its own tone. */
const WOOD = new THREE.Color("#a5805f"), DARK = new THREE.Color("#3a2a20"), WALL = new THREE.Color("#f4eee4"), STONY = /rock|esplanade|citadel|pharos|aqsa|umayyad|tomb|porch|bridge/;
/** How much of a bridge one boat carries, in metres. */
const BAY = 5.4;

export function fromKit(kit: Kit, piece: string): Shape | null {
  const from = kit.get(piece);
  if (!from) return null;
  const { position, normal, color } = from.attributes, n = position.count, feel = new Float32Array(n * 4), paint = new Float32Array(n * 3), c = new THREE.Color(), off = (a: THREE.Color) => Math.hypot(c.r - a.r, c.g - a.g, c.b - a.b);
  for (let i = 0; i < n; i++) {
    c.setRGB(color.getX(i), color.getY(i), color.getZ(i), THREE.LinearSRGBColorSpace);
    const dark = off(DARK) < 0.05, wood = off(WOOD) < 0.06, up = Math.max(0, normal.getY(i));
    feel[i * 4] = 0.72 + 0.28 * up; feel[i * 4 + 1] = dark ? 3 : wood ? 1 : STONY.test(piece) ? 4 : 0; feel[i * 4 + 3] = 1;
    paint[i * 3] = dark || wood ? 1 : c.r / WALL.r; paint[i * 3 + 1] = dark || wood ? 1 : c.g / WALL.g; paint[i * 3 + 2] = dark || wood ? 1 : c.b / WALL.b;
  }
  // The kit stays whole for the next town: what is sent away is a copy.
  return { rows: { position: [Float32Array.from(position.array), 3], normal: [Float32Array.from(normal.array), 3], feel: [feel, 4], paint: [paint, 3] }, order: from.index ? Uint32Array.from(from.index.array) : Uint32Array.from({ length: n }, (_, i) => i) };
}

/** The stuff of the walls takes a colour from every corner. Those of our own models are white. */
export const whitened = (shape: Shape): Shape => ({ ...shape, rows: { ...shape.rows, paint: [new Float32Array((shape.rows.position[0].length / 3) * 3).fill(1), 3] } });

/** Great buildings that were modelled from what is recorded of them, each in a file of its own. */
/** What stands in the water: scripts/rijal/real/sea.mjs. */
export const SEA = /^(boats\d|landing|causeway)$/;
const GREAT = new Set(["mosque", "mosque-first", "enclosure", "temple", "umayyad", "hall", "palace", "dome-green", "dome-plain", "esplanade", "rock", "rock-lead", "aqsa", "aisles", "yard", "towered", "spiral", "minaret3", "minaret4", "minaretr", "pharos", "porch", "porch-marble", "mosque-stone"]);
/** The plan has one piece for things that were not alike in every town. Which of them stood here is in cities.json. */
function kinds(piece: string, place: string, year: number): string[] {
  switch (piece) {
    case "wallbridge": return [/^ISKANDARIYYA/.test(place) ? "causeway" : piece];
    case "enclosure": return [/^MADINA/.test(place) ? "mosque-first" : /^(DIMASHQ|ISKANDARIYYA)/.test(place) ? "temple" : piece];
    case "porch": return [/^MAKKA/.test(place) && year >= 169 ? "porch-marble" : /^MADINA/.test(place) ? "mosque-stone" : piece];
    // A green dome is told of in Baghdad and in Wasit, a dome in Marw and over the chamber in al-Madina; of other palaces no dome is.
    case "palace": return /^(BAGHDAD|WASIT)/.test(place) ? [piece, "dome-green"] : /^(MARW_|MADINA)/.test(place) ? [piece, "dome-plain"] : [piece];
    default: return [piece];
  }
}

/** Where a roof is free, in metres of the house as it was modelled: x, height, z. */
const ROOFS: Record<string, [number, number, number][]> = {
  house1: [[-3, 5.45, 2], [0, 5.45, 2.1], [3, 5.45, 2], [2.5, 7.65, -2]],
  house2: [[-3.4, 7.65, -2.8], [-0.7, 7.65, -2.4], [-3.2, 7.65, 0.2], [-0.6, 7.65, 1], [-3, 7.65, 2.9], [3.4, 4.15, 0.6]],
  house3: [[-4.6, 6.85, -4.2], [-1.5, 6.85, -4.2], [1.5, 6.85, -4.2], [4.6, 6.85, -4.2], [-4, 4.65, 4.6], [0, 4.65, 4.6], [3.5, 4.65, 4.6], [5, 5.55, 0]],
  house5: [[-3.6, 8.95, -2.2], [-1, 8.95, -0.6], [1.8, 8.95, -2.2], [3.8, 8.95, -0.6], [-2.8, 4.25, 3.2]],
  house6: [[1.6, 4.85, 3.4], [-1.8, 7.25, -3], [1.6, 7.25, -3]],
  house9: [[-3, 13.65, 2.4], [0, 13.65, 2.4], [3, 13.65, 2.4]],
};
/** Where a whole room more fits on a roof. */
const UPPER: Record<string, [number, number, number]> = { house2: [-2, 7.6, -1.9], house5: [-2.2, 8.9, -1.4] };
/** Courts inside a house, wide enough for a tree. */
const COURTS: Record<string, [x: number, z: number, room: number]> = { house3: [0.2, 0.6, 0.62], house10: [0, 0, 0.5] };
const WARES = ["roof-mats", "roof-mats", "roof-jars", "roof-wood", "roof-shade", "roof-cloth", "roof-line", "roof-low", "roof-room", "roof-shade", "roof-jars"];
/** The clay of a house: its own earth, lime wash, grey earth, red earth. */
const TONES: [number, number, number][] = [[1, 1, 1], [1.04, 1.0, 0.95], [1.2, 1.22, 1.24], [0.84, 0.85, 0.87], [1.06, 0.88, 0.76], [0.93, 0.86, 0.8], [1.12, 1.08, 0.98]];

/** The lowest that the ground lies under something: at its corners, along its sides and in its middle. */
function lowest(ground: Ground, x: number, z: number, w: number, d: number, turn: number): number {
  const c = Math.cos(turn), s = Math.sin(turn), long = Math.max(1, Math.min(4, Math.round(w / 3))), deep = Math.max(1, Math.min(4, Math.round(d / 3)));
  let low = Infinity;
  for (let i = -long; i <= long; i++) for (let j = -deep; j <= deep; j++) { const u = (i / long) * w, v = (j / deep) * d; low = Math.min(low, ground.surface(x + u * c + v * s, z + v * c - u * s)); }
  return low;
}

export class Built {
  /** Where a tree may stand in a court or a yard, and how large. */
  readonly courts: [x: number, z: number, size: number][] = [];
  readonly where = new Map<string, Item[]>();
  readonly bulks: Bulk[] = [];
  /** Roofs of houses, in metres, for the name pins. */
  readonly roofs: [number, number, number][] = [];
  constructor(plan: Plan, ground: Ground, place = "", year = 0) {
    const spot = new THREE.Vector3(), quat = new THREE.Quaternion(), size = new THREE.Vector3(), turn = new THREE.Euler(), tint = new THREE.Color();
    plan.parts.forEach((part, i) => {
      // The rock before Alexandria is part of the land here.
      if (/^(tree\d|palm)$/.test(part.piece) || (ground.reef && part.piece === "tellstone")) return;
      part.at.decompose(spot, quat, size); turn.setFromQuaternion(quat, "YXZ"); tint.set(part.tint);
      let sy = size.y * METRES;
      const x = spot.x * METRES, z = spot.z * METRES, [w, d] = FOOT[part.piece] ?? [0.46, 0.46], sx = size.x * METRES, sz = size.z * METRES * (part.piece === "wall" ? 0.55 : 1), lift = spot.y - plan.lie(spot.x, spot.z);
      // Boats and wheels are at the water, the piers of a bridge in it, and what stands on a rock in the sea keeps its height.
      const at = /boats/.test(part.piece) ? ground.level - 0.1 : /wheel/.test(part.piece) ? ground.level - 0.7 : /bridge/.test(part.piece) ? ground.level - 1.6 : (lift > 0.001 && ground.onReef(x, z) < 0) || /tell/.test(part.piece) ? Math.max(-0.4, ground.surface(x, z)) : null;
      const y = at !== null ? at + (/bridge|boats|wheel/.test(part.piece) ? 0 : lift * METRES) : lowest(ground, x, z, sx * w, sz * d, turn.y) - 0.12 + (ground.onReef(x, z) < 0 ? lift * METRES : 0);
      const luck = hash(i * 7 + 3, Math.round(x * 13 + z)), house = /^house/.test(part.piece);
      // The houses are only a pattern: some are low, some high, each quarter in its own way, and no two of one clay.
      const tall = house ? 0.82 + 0.3 * hash(i + 11, 5) + 0.34 * Math.max(0, layered(x / 46 + 3, z / 46, 2) - 0.36) * (part.piece === "house4" ? 0.4 : 1.4) : 1;
      if (house) { sy *= tall; const t = TONES[Math.floor(hash(i + 5, 23) * TONES.length)], k = 0.93 + hash(i + 2, 41) * 0.14; tint.setRGB(tint.r * t[0] * k, tint.g * t[1] * k, tint.b * t[2] * k); }
      const item: Item = { x, y, z, turn: turn.y, size: [sx, sy, sz], luck: /^(wall|tower|gate)$/.test(part.piece) ? 0.1 + luck * 0.5 : luck, tint: [tint.r, tint.g, tint.b, 1] };
      for (const kind of kinds(part.piece, place, year)) {
        // This one was modelled in metres, with its hall to the south.
        if (kind === "causeway") this.add(kind, { ...item, y: ground.level });
        else if (kind === "mosque-first") this.add(kind, { ...item, turn: 0, size: [(sz * 0.68) / 22, 1, (sx * 1.02) / 26] });
        // The map has a portico for each side of it; here it is one building.
        else if (kind === "mosque-stone") { if (!this.where.has(kind)) this.add(kind, { ...item, x: 0, z: 0, turn: 0, size: [1, 1, 1] }); }
        // On the map al-Aqsa opens at the back of its piece; this one was modelled with its arcade in front.
        else if (kind === "aqsa") this.add(kind, { ...item, turn: item.turn + Math.PI, y: item.y + 0.2, luck: 0.1 + hash(kind.length, place.length) * 0.45 });
        // The floor of a court lies a little over the land about it. What stands in several places of one town is of one clay.
        else this.add(kind, GREAT.has(kind) && !/porch|dome/.test(kind) ? { ...item, y: item.y + 0.2, luck: 0.1 + hash(kind.length, place.length) * 0.45 } : item);
      }
      const high = /mosque/.test(part.piece) ? 0.27 : /enclosure/.test(part.piece) ? 0.15 : /hall|porch/.test(part.piece) ? 0.4 : /^wall|gate|tower/.test(part.piece) ? 1.1 : 0.72;
      if (!/tell/.test(part.piece)) this.bulks.push({ x, z, w: sx * w, d: sz * d, turn: turn.y, top: high * sy, great: GREAT.has(part.piece) && !/porch/.test(part.piece) });
      if (house) { this.roofs.push([x, y + sy * 0.8, z]); this.furnish(part.piece, i, { x, y, z, turn: turn.y, size: [sx, sy, sz], luck, tint: [tint.r, tint.g, tint.b, 1] }); }
    });
    this.boats(ground);
    this.close();
    this.yards(ground);
  }
  /** The plan has a bridge of boats in lengths; here it is as many boats as it takes from bank to bank, no two quite alike, and a way down to the road at both ends. */
  private boats(ground: Ground) {
    const parts = this.where.get("wallboats") ?? [], runs: Item[][] = [];
    this.where.delete("wallboats");
    for (const one of parts) { const run = runs.find((r) => { const last = r[r.length - 1]; return Math.abs(last.turn - one.turn) < 0.01 && Math.hypot(last.x - one.x, last.z - one.z) < one.size[0] * 1.3; }); if (run) run.push(one); else runs.push([one]); }
    for (const run of runs) {
      const [a] = run, b = run[run.length - 1], ux = Math.cos(a.turn), uz = -Math.sin(a.turn), half = a.size[0] / 2, middle = [(a.x + b.x) / 2, (a.z + b.z) / 2], reach = Math.hypot(b.x - a.x, b.z - a.z) / 2 + half;
      // From where the bank begins on one side to where it does on the other.
      const end = (s: number) => { let d = Math.min(4, reach); while (d < reach + 8 && ground.shore(middle[0] + ux * s * d, middle[1] + uz * s * d) > 0.2) d += 0.5; return d; }, [from, to] = [-end(-1), end(1)];
      const n = Math.max(1, Math.round((to - from) / BAY)), w = (to - from) / n, plain = { size: [w / BAY, 1, 1] as [number, number, number], tint: [1, 1, 1, 1] as [number, number, number, number] };
      for (let i = 0; i < n; i++) { const d = from + (i + 0.5) * w, luck = hash(i + 3, Math.round(a.x)); this.add(hash(i, 7) < 0.55 ? "boats1" : "boats2", { ...plain, x: middle[0] + ux * d, y: ground.level, z: middle[1] + uz * d, turn: a.turn, luck }); }
      for (const s of [-1, 1]) { const d = (s < 0 ? from : to) + s * 1.2; this.add("landing", { ...plain, size: [1, 1, 1], x: middle[0] + ux * d, y: ground.level, z: middle[1] + uz * d, turn: a.turn + (s < 0 ? Math.PI : 0), luck: 0.4 }); }
    }
  }
  private add(piece: string, item: Item) { const list = this.where.get(piece) ?? []; list.push(item); this.where.set(piece, list); }
  /** What people keep on their roofs, and a tree in the court. */
  private furnish(piece: string, i: number, house: Item) {
    const { x, y, z, turn, size, luck, tint } = house, c = Math.cos(turn), s = Math.sin(turn), at = (u: number, v: number) => [x + (u * c + v * s) * size[0] / 10, z + (v * c - u * s) * size[2] / 10] as const;
    const court = COURTS[piece];
    if (court && hash(i, 77) < 0.75) this.courts.push([...at(court[0], court[1]), court[2] * size[0] / 10]);
    const upper = UPPER[piece], room = upper && hash(i, 31) < 0.42;
    if (room) { const [u, v] = at(upper[0], upper[2]); this.add("roof-upper", { x: u, y: y + upper[1] * size[1] / 10, z: v, turn: turn + (hash(i, 8) < 0.5 ? 0 : Math.PI), size: [0.95, 0.9 + hash(i, 9) * 0.2, 0.95], luck, tint }); }
    (ROOFS[piece] ?? []).forEach(([u, high, v], k) => {
      if (hash(i * 3 + k, 19) > 0.62 || (room && Math.abs(high - upper[1]) < 0.2 && Math.hypot(u - upper[0], v - upper[2]) < 3.4)) return;
      const what = WARES[Math.floor(hash(i + 7, k * 5 + 2) * WARES.length)], [a, b] = at(u, v), clay = what === "roof-room" || what === "roof-low", t = turn + Math.floor(hash(k, i) * 4) * (Math.PI / 2) + (clay ? 0 : (hash(k + 3, i) - 0.5) * 0.4), g = 0.85 + hash(k + 9, i) * 0.25;
      this.add(what, { x: a, y: y + (high * size[1]) / 10 + 0.02, z: b, turn: t, size: [g, g, g], luck: clay ? luck : hash(i + k, 3), tint: clay ? tint : [1, 1, 1, 1] });
    });
  }
  /** Where there is room behind or beside a house it has a yard, with a tree in some. */
  private yards(ground: Ground) {
    const all = [...this.bulks], free = (x: number, z: number, turn: number, own: Bulk) => {
      const c = Math.cos(turn), s = Math.sin(turn);
      for (const u of [-3.6, 0, 3.6]) for (const v of [-2.2, 0.6, 4.4]) {
        const a = x + u * c + v * s, b = z + v * c - u * s;
        if (ground.shore(a, b) > -5 || ground.trodden(a, b) > 0.35) return false;
        for (const o of all) { if (o === own || Math.abs(o.x - a) > 40 || Math.abs(o.z - b) > 40) continue; const p = Math.cos(o.turn), q = Math.sin(o.turn), dx = a - o.x, dz = b - o.z; if (Math.abs(dx * p - dz * q) < o.w + 0.9 && Math.abs(dx * q + dz * p) < o.d + 0.9) return false; }
      }
      return true;
    };
    for (const [piece, items] of [...this.where]) if (/^house/.test(piece)) items.forEach((h, i) => {
      if (hash(i + 4, 61) > 0.6) return;
      const own = this.bulks.find((b) => b.x === h.x && b.z === h.z);
      if (!own) return;
      for (const [turn, deep] of [[h.turn + Math.PI, own.d], [h.turn + Math.PI / 2, own.w], [h.turn - Math.PI / 2, own.w]]) {
        const d = deep + 2.55, x = h.x + Math.sin(turn) * d, z = h.z + Math.cos(turn) * d;
        if (!free(x, z, turn, own)) continue;
        // On a slope there is no room for one.
        const c = Math.cos(turn), s = Math.sin(turn), rises = [[-3.2, -2.6], [3.2, -2.6], [-3.2, 2.7], [3.2, 2.7], [0, 0]].map(([u, v]) => ground.surface(x + u * c + v * s, z + v * c - u * s)), low = Math.min(...rises);
        if (Math.max(...rises) - low > 0.8) continue;
        const b: Bulk = { x, z, w: 3.3, d: 2.8, turn, top: 1.4, soft: 0.5 };
        this.add("plot", { x, y: low - 0.05, z, turn, size: [1, 0.9 + hash(i, 12) * 0.25, 1], luck: h.luck, tint: h.tint });
        all.push(b); this.bulks.push(b); this.courts.push([x, z, 0.5 + hash(i, 3) * 0.3]);
        break;
      }
    });
  }
  /** The plan leaves room at each gate; here the wall runs up to it. */
  private close() {
    const walls = this.where.get("wall") ?? [], add: Item[] = [];
    for (const gate of this.where.get("gate") ?? []) for (const side of [-1, 1]) {
      const ux = Math.cos(gate.turn) * side, uz = -Math.sin(gate.turn) * side;
      let best: Item | null = null, far = 34;
      for (const wall of walls) { const dx = wall.x - gate.x, dz = wall.z - gate.z, along = dx * ux + dz * uz, off = Math.abs(dx * uz - dz * ux); if (along > 0 && along < far && off < 7) { far = along; best = wall; } }
      if (!best) continue;
      const from = gate.size[0] * 0.46, to = far - best.size[0] * 0.5, long = to - from;
      if (long < 0.4) continue;
      const k = (from + to) / 2 / far;
      add.push({ ...best, x: gate.x + (best.x - gate.x) * k, z: gate.z + (best.z - gate.z) * k, turn: gate.turn, size: [long + 1.6, best.size[1], best.size[2]] });
    }
    walls.push(...add, ...(add.length || walls.length ? this.corners([...walls, ...add]) : []));
    for (const w of add) this.bulks.push({ x: w.x, z: w.z, w: w.size[0] / 2, d: w.size[2] * 0.12, turn: w.turn, top: w.size[1] * 1.1 });
  }
  /** Where two walls end a little short of each other, at a corner, a short piece joins them. */
  private corners(walls: Item[]): Item[] {
    const ends = walls.flatMap((w) => [-1, 1].map((s) => ({ w, x: w.x + Math.cos(w.turn) * s * w.size[0] * 0.5, z: w.z - Math.sin(w.turn) * s * w.size[0] * 0.5 }))), out: Item[] = [];
    const gates = this.where.get("gate") ?? [], lone = ends.filter((e) => !ends.some((o) => o.w !== e.w && Math.hypot(o.x - e.x, o.z - e.z) < 0.7) && !gates.some((g) => Math.hypot(g.x - e.x, g.z - e.z) < g.size[0] * 0.7));
    while (lone.length > 1) {
      const e = lone.pop()!;
      let best = -1, far = 15;
      lone.forEach((o, i) => { const d = Math.hypot(o.x - e.x, o.z - e.z); if (o.w !== e.w && d < far) { far = d; best = i; } });
      if (best < 0) continue;
      const [o] = lone.splice(best, 1);
      out.push({ ...e.w, x: (e.x + o.x) / 2, z: (e.z + o.z) / 2, turn: Math.atan2(-(o.z - e.z), o.x - e.x), size: [far + 2, e.w.size[1], e.w.size[2]] });
    }
    return out;
  }
  /** Whether a place lies within a great building. The plan sets its trees without asking. */
  covers(x: number, z: number) { return this.bulks.some((b) => { if (!b.great) return false; const c = Math.cos(b.turn), s = Math.sin(b.turn), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.w + 1.5 && Math.abs(dx * s + dz * c) < b.d + 1.5; }); }
  /** The great buildings of this town, for whoever brings their files. */
  get great() { return [...this.where.keys()].filter((piece) => GREAT.has(piece)); }
  /** All of it as it is drawn. `fine` is for a strong card and an eye close by; from the air only the great buildings are drawn finely. */
  herds(modelled: (shape: string) => boolean, much: "plain" | "air" | "fine"): Herd[] {
    return [...this.where].map(([piece, items]) => {
      const big = GREAT.has(piece) && !/porch/.test(piece), own = modelled(`${piece}.1`), plain: [string, string][] = [[own ? `${piece}.1` : piece, "wall"]], steps: Herd["steps"] = [{ until: 1e9, parts: plain }];
      if (own && (much === "fine" || (big && much === "air"))) steps.unshift({ until: big ? 260 : 85, parts: [[`${piece}.0`, "wall"]], most: 60 });
      return { items: packed(items), steps, shade: plain, radius: 1 };
    });
  }
}
