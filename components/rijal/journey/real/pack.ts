import * as THREE from "three/webgpu";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/** Reads the files of public/rijal/real that scripts/rijal/real writes: a table, then arrays pressed by meshoptimizer. */

interface Row { kind: "solid" | "leaves"; low: number[]; high: number[]; reach?: number; frames?: number[][]; streams: Record<string, [at: number, long: number, count: number, stride: number, order: number]> }

export class Pack {
  private readonly table: Record<string, Row>;
  private readonly start: number;
  private readonly made = new Map<string, THREE.BufferGeometry>();
  private constructor(private readonly file: ArrayBuffer) {
    const long = new DataView(file).getUint32(0, true);
    this.start = 4 + long;
    this.table = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, long)));
  }
  static async open(url: string): Promise<Pack> {
    const [file] = await Promise.all([fetch(url), MeshoptDecoder.ready]);
    if (!file.ok) throw new Error(`${url} ${file.status}`);
    return new Pack(await file.arrayBuffer());
  }
  has(name: string) { return name in this.table; }
  private read([at, long, count, stride, order]: Row["streams"][string]): Uint8Array {
    const out = new Uint8Array(count * stride), from = new Uint8Array(this.file, this.start + at, long);
    if (order) MeshoptDecoder.decodeIndexBuffer(out, count, stride, from); else MeshoptDecoder.decodeVertexBuffer(out, count, stride, from);
    return out;
  }
  get(name: string): THREE.BufferGeometry {
    const has = this.made.get(name);
    if (has) return has;
    const row = this.table[name];
    if (!row) throw new Error(`no piece ${name}`);
    const geometry = row.kind === "solid" ? this.solid(row) : this.leaves(row);
    geometry.name = name;
    this.made.set(name, geometry);
    return geometry;
  }
  /** A bush: the crown of a tree let down to the ground, with fewer and so larger leaves. */
  bush(tree: string, step: number): THREE.BufferGeometry {
    const name = `${tree}.${step}.leaves`, key = `bush:${name}`, has = this.made.get(key);
    if (has) return has;
    const geometry = this.leaves(this.table[name], [0.42, 0.5, 0.36][step]);
    this.made.set(key, geometry);
    return geometry;
  }
  dispose() { for (const g of this.made.values()) g.dispose(); this.made.clear(); }

  private solid(row: Row): THREE.BufferGeometry {
    const [, , n, stride] = row.streams.corners, bytes = this.read(row.streams.corners), view = new DataView(bytes.buffer), at = new Float32Array(n * 3), way = new Float32Array(n * 3), feel = new Float32Array(n * 4), uv = stride > 12 ? new Float32Array(n * 2) : null;
    for (let i = 0; i < n; i++) {
      const o = i * stride;
      for (let k = 0; k < 3; k++) { at[i * 3 + k] = row.low[k] + (view.getUint16(o + k * 2, true) / 65535) * (row.high[k] - row.low[k]); way[i * 3 + k] = view.getInt8(o + 6 + k) / 127; }
      feel[i * 4] = bytes[o + 9] / 255; feel[i * 4 + 1] = bytes[o + 10]; feel[i * 4 + 2] = bytes[o + 11] / 255; feel[i * 4 + 3] = 1;
      if (uv) { uv[i * 2] = view.getUint16(o + 12, true) / 65535; uv[i * 2 + 1] = view.getUint16(o + 14, true) / 65535; }
    }
    const geometry = new THREE.BufferGeometry(), [, , count, wide] = row.streams.order, order = this.read(row.streams.order);
    geometry.setAttribute("position", new THREE.BufferAttribute(at, 3)).setAttribute("normal", new THREE.BufferAttribute(way, 3)).setAttribute("feel", new THREE.BufferAttribute(feel, 4));
    if (uv) geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(new THREE.BufferAttribute(wide === 2 ? new Uint16Array(order.buffer, 0, count) : new Uint32Array(order.buffer, 0, count), 1));
    return geometry;
  }

  /** Each leaf is a card, bent along its length where it is seen from near. Its way is half its own and half that of the crown, so a tree has a lit side and a shaded one. */
  private leaves(row: Row, keep = 1): THREE.BufferGeometry {
    const [, , all] = row.streams.cards, bytes = this.read(row.streams.cards), view = new DataView(bytes.buffer), rows = all > 4000 ? 3 : 2, each = rows * 2, n = Math.floor(all * keep), grow = 1.12 / Math.sqrt(keep) - (keep === 1 ? 0.12 : 0), drop = keep < 1 ? row.low[1] + (row.high[1] - row.low[1]) * 0.2 : 0;
    const at = new Float32Array(n * each * 3), way = new Float32Array(n * each * 3), feel = new Float32Array(n * each * 4), uv = new Float32Array(n * each * 2), order = new Uint32Array(n * (rows - 1) * 6);
    const middle = row.low.map((v, k) => v + (row.high[k] - v) * (k === 1 ? 0.42 : 0.5)), half = row.low.map((v, k) => Math.max(0.2, (row.high[k] - v) / 2));
    let o = 0;
    for (let i = 0; i < n; i++) {
      const b = Math.floor(i / keep) * 20, m = [0, 1, 2].map((k) => row.low[k] + (view.getUint16(b + k * 2, true) / 65535) * (row.high[k] - row.low[k])), side = [0, 1, 2].map((k) => view.getInt8(b + 6 + k) / 127), up = [0, 1, 2].map((k) => view.getInt8(b + 10 + k) / 127);
      const wide = (bytes[b + 9] / 255) * row.reach! * grow, long = (bytes[b + 13] / 255) * row.reach! * grow, f = row.frames![bytes[b + 14]], bend = (view.getInt8(b + 16) / 127) * row.reach! * grow, shade = bytes[b + 15] / 255;
      let own = [side[1] * up[2] - side[2] * up[1], side[2] * up[0] - side[0] * up[2], side[0] * up[1] - side[1] * up[0]];
      const face = own, out = m.map((v, k) => (v - middle[k]) / half[k]), l = Math.hypot(...out) || 1, sphere = out.map((v) => v / l);
      if (own[0] * sphere[0] + own[1] * sphere[1] + own[2] * sphere[2] < 0) own = own.map((v) => -v);
      const mixed = own.map((v, k) => v * 0.55 + sphere[k] * 0.75 + (k === 1 ? 0.18 : 0)), ml = Math.hypot(...mixed) || 1, first = i * each, luck = ((i * 0.61803) % 1);
      for (let r = 0; r < rows; r++) for (let s = 0; s < 2; s++) {
        const v = (r / (rows - 1)) * 2 - 1, u = s * 2 - 1, c = first + r * 2 + s, lift = bend * (v * v - 1 / 3);
        for (let k = 0; k < 3; k++) { at[c * 3 + k] = m[k] - (k === 1 ? drop : 0) + side[k] * u * wide + up[k] * v * long + face[k] * lift; way[c * 3 + k] = mixed[k] / ml; }
        uv[c * 2] = f[0] + f[2] * u + f[4] * v; uv[c * 2 + 1] = f[1] + f[3] * u + f[5] * v;
        feel[c * 4] = shade; feel[c * 4 + 1] = luck; feel[c * 4 + 2] = 0; feel[c * 4 + 3] = 1;
      }
      for (let r = 1; r < rows; r++) { const a = first + r * 2 - 2; order[o++] = a; order[o++] = a + 1; order[o++] = a + 2; order[o++] = a + 1; order[o++] = a + 3; order[o++] = a + 2; }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(at, 3)).setAttribute("normal", new THREE.BufferAttribute(way, 3)).setAttribute("feel", new THREE.BufferAttribute(feel, 4)).setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(new THREE.BufferAttribute(order, 1));
    return geometry;
  }
}

/** A tuft of dry grass: thin blades that lean out and bend over. */
export function tuft(blades: number, thick: number, seed: number): THREE.BufferGeometry {
  const rows = 4, n = blades * rows * 2, at = new Float32Array(n * 3), way = new Float32Array(n * 3), feel = new Float32Array(n * 4), uv = new Float32Array(n * 2), order: number[] = [];
  const luck = (i: number) => { const v = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < blades; i++) {
    const a = luck(i) * 6.2832, r = Math.sqrt(luck(i + 0.3)) * 0.085, high = 0.16 + luck(i + 0.5) ** 1.6 * 0.3, lean = 0.12 + luck(i + 0.7) * 0.75, bend = 0.2 + luck(i + 0.9) * 0.8, turn = a + (luck(i + 0.2) - 0.5) * 1.6, c = Math.cos(turn), s = Math.sin(turn), wide = thick * (0.6 + luck(i + 0.4) * 0.8);
    for (let k = 0; k < rows; k++) {
      const t = k / (rows - 1), out = lean * t + bend * t * t * 0.6, y = high * (t - bend * 0.28 * t * t), w = wide * (1 - t * 0.92);
      for (let side = 0; side < 2; side++) {
        const o = (i * rows + k) * 2 + side, u = side * 2 - 1;
        at[o * 3] = Math.cos(a) * r + c * out * high - s * w * u; at[o * 3 + 1] = y; at[o * 3 + 2] = Math.sin(a) * r + s * out * high + c * w * u;
        way[o * 3] = c * 0.35; way[o * 3 + 1] = 0.93; way[o * 3 + 2] = s * 0.35;
        feel[o * 4] = 0.25 + 0.75 * t; feel[o * 4 + 1] = luck(i + 0.6); feel[o * 4 + 3] = 1; uv[o * 2] = side; uv[o * 2 + 1] = t;
      }
      if (k) { const o = (i * rows + k) * 2; order.push(o - 2, o - 1, o, o - 1, o + 1, o); }
    }
  }
  const shape = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(at, 3)).setAttribute("normal", new THREE.BufferAttribute(way, 3)).setAttribute("feel", new THREE.BufferAttribute(feel, 4)).setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  shape.setIndex(order);
  return shape;
}
