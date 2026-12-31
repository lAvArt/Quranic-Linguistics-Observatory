import * as THREE from "three/webgpu";

/** Many copies of one thing, each drawn as finely as it is near. */

export interface Item { x: number; y: number; z: number; turn: number; size: [number, number, number]; luck: number; tint: [number, number, number, number] }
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
  add(one: Item) {
    const k = this.count++ * 4;
    this.spot.array[k] = one.x; this.spot.array[k + 1] = one.y; this.spot.array[k + 2] = one.z; this.spot.array[k + 3] = one.turn;
    this.size.array[k] = one.size[0]; this.size.array[k + 1] = one.size[1]; this.size.array[k + 2] = one.size[2]; this.size.array[k + 3] = one.luck;
    this.tint.array.set(one.tint, k);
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
  constructor(readonly items: Item[], steps: Step[], shade: Step["parts"] | null, private readonly radius: number, private readonly gone = Infinity) {
    this.rows = steps.map((step) => new Rows(Math.min(items.length, step.most ?? Infinity), step.parts));
    this.until = steps.map((step) => step.until);
    this.rows.forEach((row, i) => { for (const mesh of row.meshes) { mesh.receiveShadow = true; mesh.castShadow = true; if (i < Math.max(1, this.rows.length - 1)) mesh.layers.enable(NEAR_SHADE); this.group.add(mesh); } });
    if (shade) {
      const all = new Rows(items.length, shade);
      for (const one of items) all.add(one);
      all.done();
      for (const mesh of all.meshes) { mesh.castShadow = true; mesh.layers.set(FAR_SHADE); this.group.add(mesh); }
      this.rows.push(all);
    }
  }
  /** Chooses anew what is drawn, and how finely, for where the eye is. */
  choose(eye: THREE.Vector3, sight: THREE.Frustum, finer: number) {
    const steps = this.until.length;
    for (let i = 0; i < steps; i++) this.rows[i].count = 0;
    for (const one of this.items) {
      const big = Math.max(one.size[0], one.size[1], one.size[2]) * this.radius, d = Math.hypot(one.x - eye.x, one.y - eye.y, one.z - eye.z) - big * 0.5;
      if (d > this.gone * finer) continue;
      ball.center.set(one.x, one.y + big * 0.5, one.z); ball.radius = big * 1.3 + 1;
      if (d > 26 && !sight.intersectsSphere(ball)) continue;
      let i = 0;
      while (i < steps - 1 && (d > this.until[i] * finer || this.rows[i].count >= this.rows[i].room)) i++;
      if (this.rows[i].count < this.rows[i].room) this.rows[i].add(one);
    }
    for (let i = 0; i < steps; i++) this.rows[i].done();
  }
  dispose() { for (const row of this.rows) row.dispose(); }
}
