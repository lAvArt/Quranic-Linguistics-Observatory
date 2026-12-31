import * as THREE from "three/webgpu";
import type { Kit } from "../towns";
import type { Plan } from "../cityplans";
import { Crowd, type Item } from "./crowd";
import { hash, METRES, type Bulk, type Ground } from "./ground";
import type { Pack } from "./pack";

/** The houses, walls and great buildings of a plan. Those that were not made anew come from the map's own kit, in the new stuff. */

const FOOT: Record<string, [number, number]> = { wall: [0.5, 0.12], gate: [0.5, 0.2], porch: [0.5, 0.12], hall: [0.48, 0.33], enclosure: [0.5, 0.34] };
/** What the kit's colours are made of: wood, dark, and all else a wall with its own tone. */
const WOOD = new THREE.Color("#a5805f"), DARK = new THREE.Color("#3a2a20"), WALL = new THREE.Color("#f4eee4"), STONY = /rock|esplanade|citadel|pharos|aqsa|umayyad|tomb|porch|bridge/;

function whitened(shape: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!shape.attributes.paint) shape.setAttribute("paint", new THREE.BufferAttribute(new Float32Array(shape.attributes.position.count * 3).fill(1), 3));
  return shape;
}
function fromKit(kit: Kit, piece: string): THREE.BufferGeometry | null {
  const from = kit.get(piece);
  if (!from) return null;
  const { position, normal, color } = from.attributes, n = position.count, feel = new Float32Array(n * 4), paint = new Float32Array(n * 3), c = new THREE.Color(), off = (a: THREE.Color) => Math.hypot(c.r - a.r, c.g - a.g, c.b - a.b);
  for (let i = 0; i < n; i++) {
    c.setRGB(color.getX(i), color.getY(i), color.getZ(i), THREE.LinearSRGBColorSpace);
    const dark = off(DARK) < 0.05, wood = off(WOOD) < 0.06, up = Math.max(0, normal.getY(i));
    feel[i * 4] = 0.72 + 0.28 * up; feel[i * 4 + 1] = dark ? 3 : wood ? 1 : STONY.test(piece) ? 4 : 0; feel[i * 4 + 3] = 1;
    paint[i * 3] = dark || wood ? 1 : c.r / WALL.r; paint[i * 3 + 1] = dark || wood ? 1 : c.g / WALL.g; paint[i * 3 + 2] = dark || wood ? 1 : c.b / WALL.b;
  }
  const shape = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(position.array, 3)).setAttribute("normal", new THREE.BufferAttribute(normal.array, 3)).setAttribute("feel", new THREE.BufferAttribute(feel, 4)).setAttribute("paint", new THREE.BufferAttribute(paint, 3));
  if (from.index) shape.setIndex(new THREE.BufferAttribute(from.index.array, 1));
  return shape;
}

export class Built {
  readonly where = new Map<string, Item[]>();
  readonly bulks: Bulk[] = [];
  /** Roofs of houses, in metres, for the name pins. */
  readonly roofs: [number, number, number][] = [];
  private readonly made: THREE.BufferGeometry[] = [];
  constructor(plan: Plan, ground: Ground, private readonly kit: Kit) {
    const spot = new THREE.Vector3(), quat = new THREE.Quaternion(), size = new THREE.Vector3(), turn = new THREE.Euler(), tint = new THREE.Color();
    plan.parts.forEach((part, i) => {
      if (/^(tree\d|palm)$/.test(part.piece)) return;
      part.at.decompose(spot, quat, size); turn.setFromQuaternion(quat, "YXZ"); tint.set(part.tint);
      const x = spot.x * METRES, z = spot.z * METRES, [w, d] = FOOT[part.piece] ?? [0.46, 0.46], sx = size.x * METRES, sy = size.y * METRES, sz = size.z * METRES * (part.piece === "wall" ? 0.55 : 1), lift = spot.y - plan.lie(spot.x, spot.z), reach = Math.max(sx * w, sz * d) * 0.7;
      const y = Math.min(ground.height(x, z), ground.height(x + reach, z), ground.height(x - reach, z), ground.height(x, z + reach), ground.height(x, z - reach)) - 0.12 + lift * METRES;
      const list = this.where.get(part.piece) ?? [], luck = hash(i * 7 + 3, Math.round(x * 13 + z));
      list.push({ x, y, z, turn: turn.y, size: [sx, sy, sz], luck: /^(wall|tower|gate)$/.test(part.piece) ? 0.1 + luck * 0.5 : luck, tint: [tint.r, tint.g, tint.b, 1] });
      this.where.set(part.piece, list);
      const high = /mosque/.test(part.piece) ? 0.27 : /enclosure/.test(part.piece) ? 0.15 : /hall|porch/.test(part.piece) ? 0.4 : /^wall|gate|tower/.test(part.piece) ? 1.1 : 0.72;
      if (!/tell/.test(part.piece)) this.bulks.push({ x, z, w: sx * w, d: sz * d, turn: turn.y, top: high * sy });
      if (/^house/.test(part.piece)) this.roofs.push([x, y + sy * 0.8, z]);
    });
    this.close();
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
  crowds(walls: Pack, stuff: THREE.Material, light: boolean): Crowd[] {
    const out: Crowd[] = [];
    for (const [piece, items] of this.where) {
      if (walls.has(`${piece}.1`)) {
        const fine = whitened(walls.get(`${piece}.0`)), plain = whitened(walls.get(`${piece}.1`)), big = /mosque|hall|enclosure/.test(piece);
        out.push(new Crowd(items, light ? [{ until: 1e9, parts: [[plain, stuff]] }] : [{ until: big ? 260 : 85, parts: [[fine, stuff]], most: 60 }, { until: 1e9, parts: [[plain, stuff]] }], [[plain, stuff]], 1));
        continue;
      }
      const shape = fromKit(this.kit, piece);
      if (!shape) continue;
      this.made.push(shape);
      out.push(new Crowd(items, [{ until: 1e9, parts: [[shape, stuff]] }], [[shape, stuff]], 1));
    }
    return out;
  }
  dispose() { for (const shape of this.made) shape.dispose(); }
}
