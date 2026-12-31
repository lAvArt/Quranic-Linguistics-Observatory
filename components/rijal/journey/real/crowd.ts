import * as THREE from "three/webgpu";
import { ROW } from "./shape";

/** Many copies of one thing, each drawn as finely as it is near. */

/** One way to draw it: up to how far off, what of, and at most how many. */
export interface Step { until: number; parts: [THREE.BufferGeometry, THREE.Material][]; most?: number }

/** Drawn for the eye; drawn only for the shadow of the whole place; drawn for the sharp shadow near the eye. */
export const SEEN = 0, FAR_SHADE = 1, NEAR_SHADE = 2;

class Rows {
  readonly spot: THREE.InstancedBufferAttribute; readonly size: THREE.InstancedBufferAttribute; readonly tint: THREE.InstancedBufferAttribute;
  readonly shapes: THREE.InstancedBufferGeometry[] = [];
  readonly meshes: THREE.Mesh[] = [];
  count = 0;
  constructor(readonly room: number, parts: Step["parts"]) {
    const row = () => { const a = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, room) * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.spot = row(); this.size = row(); this.tint = row();
    for (const [from, stuff] of parts) {
      const shape = new THREE.InstancedBufferGeometry();
      shape.index = from.index;
      for (const [name, a] of Object.entries(from.attributes)) shape.setAttribute(name, a);
      shape.setAttribute("spot", this.spot).setAttribute("size", this.size).setAttribute("tint", this.tint);
      shape.instanceCount = 0;
      const mesh = new THREE.Mesh(shape, stuff);
      mesh.frustumCulled = false; mesh.visible = false; mesh.matrixAutoUpdate = false;
      this.shapes.push(shape); this.meshes.push(mesh);
    }
  }
  /** Takes one over from the packed items. */
  add(items: Float32Array, at: number) {
    const k = this.count++ * 4, { array: spot } = this.spot, { array: size } = this.size, { array: tint } = this.tint;
    for (let i = 0; i < 4; i++) { spot[k + i] = items[at + i]; size[k + i] = items[at + 4 + i]; tint[k + i] = items[at + 8 + i]; }
  }
  done() {
    for (const a of [this.spot, this.size, this.tint]) { a.clearUpdateRanges(); if (this.count) a.addUpdateRange(0, this.count * 4); a.needsUpdate = true; }
    for (const shape of this.shapes) shape.instanceCount = this.count;
    for (const mesh of this.meshes) mesh.visible = this.count > 0;
  }
  dispose() { for (const shape of this.shapes) shape.dispose(); }
}

const ball = new THREE.Sphere();
export class Crowd {
  readonly group = new THREE.Group();
  private readonly rows: Rows[];
  private readonly until: number[];
  /** `shade` is what throws the shadow of the whole place, `radius` how large one is at size 1. */
  constructor(private readonly items: Float32Array, steps: Step[], shade: Step["parts"] | null, private readonly radius: number, private readonly gone = Infinity) {
    const many = items.length / ROW;
    this.rows = steps.map((step) => new Rows(Math.min(many, step.most ?? Infinity), step.parts));
    this.until = steps.map((step) => step.until);
    this.rows.forEach((row, i) => { for (const mesh of row.meshes) { mesh.receiveShadow = true; mesh.castShadow = true; if (i < Math.max(1, this.rows.length - 1)) mesh.layers.enable(NEAR_SHADE); this.group.add(mesh); } });
    if (shade) {
      const all = new Rows(many, shade);
      for (let i = 0; i < items.length; i += ROW) all.add(items, i);
      all.done();
      for (const mesh of all.meshes) { mesh.castShadow = true; mesh.layers.set(FAR_SHADE); this.group.add(mesh); }
      this.rows.push(all);
    }
  }
  /** Chooses anew what is drawn, and how finely, for where the eye is. */
  choose(eye: THREE.Vector3, sight: THREE.Frustum, finer: number) {
    const { items, rows, until, radius } = this, steps = until.length, gone = this.gone * finer;
    for (let i = 0; i < steps; i++) rows[i].count = 0;
    for (let k = 0; k < items.length; k += ROW) {
      const x = items[k], y = items[k + 1], z = items[k + 2], big = Math.max(items[k + 4], items[k + 5], items[k + 6]) * radius, d = Math.sqrt((x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2) - big * 0.5;
      if (d > gone) continue;
      ball.center.set(x, y + big * 0.5, z); ball.radius = big * 1.3 + 1;
      if (d > 26 && !sight.intersectsSphere(ball)) continue;
      let i = 0;
      while (i < steps - 1 && (d > until[i] * finer || rows[i].count >= rows[i].room)) i++;
      if (rows[i].count < rows[i].room) rows[i].add(items, k);
    }
    for (let i = 0; i < steps; i++) this.rows[i].done();
  }
  dispose() { for (const row of this.rows) row.dispose(); }
}
