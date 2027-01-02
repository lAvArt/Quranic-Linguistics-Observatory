import * as THREE from "three";

/**
 * The land of a phone, in tiles. A phone's graphics chip pays for every small triangle as if it
 * were a large one, and the land as one sheet is some 330,000 of them, most no wider than a dot.
 * So land outside the picture is not drawn, and land far away is drawn in larger triangles.
 * The light comes from the sheets of the shader and not from the triangles, so this does not show.
 */

const SIDE = 64, STEPS = [1, 2, 4, 8];
/** How wide a triangle is at least to be on the screen, in dots, while there are larger ones to take. */
const WIDTH = 12;

/** Far land is drawn in rougher slopes: it gives way a little, so that what lies on it is not swallowed. */
export const GIVING = /* glsl */ `vec4 giving(vec3 at) { vec4 here = projectionMatrix * modelViewMatrix * vec4(at, 1.0), past = projectionMatrix * modelViewMatrix * vec4(at + (at - cameraPosition) * 0.0025, 1.0); here.z = past.z / past.w * here.w; return here; }`;

/** `west`, `east`, `north`, `south`: the step of the neighbour. An edge takes the wider step of the two, so that no gap opens between them. */
function weave(step: number, west: number, east: number, north: number, south: number): THREE.BufferAttribute {
  const index: number[] = [], snap = (v: number, by: number) => v - (v % by);
  const at = (i: number, j: number) => {
    const y = i === 0 ? snap(j, west) : i === SIDE ? snap(j, east) : j, x = j === 0 ? snap(i, north) : j === SIDE ? snap(i, south) : i;
    return y * (SIDE + 1) + x;
  };
  const add = (a: number, b: number, c: number) => { if (a !== b && b !== c && a !== c) index.push(a, b, c); };
  for (let j = 0; j < SIDE; j += step) for (let i = 0; i < SIDE; i += step) {
    const a = at(i, j), b = at(i, j + step), c = at(i + step, j + step), d = at(i + step, j);
    add(a, b, d); add(b, c, d);
  }
  return new THREE.BufferAttribute(new Uint16Array(index), 1);
}

export class Tiles {
  readonly group = new THREE.Group();
  private readonly tiles: { mesh: THREE.Mesh<THREE.BufferGeometry>; box: THREE.Box3; step: number; woven: number }[] = [];
  private readonly woven = new Map<number, THREE.BufferAttribute>();
  private readonly across: number;
  private readonly down: number;
  private readonly cell: number;

  /** `heights`: row by row, `gridX + 1` to a row. Both numbers of cells are whole tiles. */
  constructor(wide: number, deep: number, gridX: number, gridZ: number, heights: Float32Array, material: THREE.Material) {
    this.across = gridX / SIDE; this.down = gridZ / SIDE; this.cell = wide / gridX;
    for (let n = 0; n < this.down; n++) for (let m = 0; m < this.across; m++) {
      const at = new Float32Array((SIDE + 1) ** 2 * 3), uv = new Float32Array((SIDE + 1) ** 2 * 2);
      for (let j = 0, k = 0; j <= SIDE; j++) for (let i = 0; i <= SIDE; i++, k++) {
        const x = m * SIDE + i, z = n * SIDE + j;
        at.set([(x / gridX - 0.5) * wide, heights[z * (gridX + 1) + x], (z / gridZ - 0.5) * deep], k * 3);
        uv.set([x / gridX, 1 - z / gridZ], k * 2);
      }
      const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(at, 3)).setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      geometry.computeBoundingBox(); geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, material);
      this.tiles.push({ mesh, box: geometry.boundingBox!, step: 1, woven: -1 });
      this.group.add(mesh);
    }
  }

  get positions(): THREE.BufferAttribute[] { return this.tiles.map(({ mesh }) => mesh.geometry.attributes.position as THREE.BufferAttribute); }

  /** `rows`: how many dots the picture is high. */
  tend(camera: THREE.PerspectiveCamera, rows: number) {
    const dots = (rows / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * this.cell, { tiles, across, down } = this;
    for (const tile of tiles) {
      const wide = dots / Math.max(tile.box.distanceToPoint(camera.position), 0.1);
      // Once taken, a step is kept until it is clearly the wrong one.
      const want = STEPS.find((step) => step * wide >= WIDTH) ?? 8, still = tile.step * wide >= WIDTH * 0.85 && (tile.step === 1 || (tile.step / 2) * wide < WIDTH * 1.15);
      if (!still) tile.step = want;
    }
    tiles.forEach((tile, k) => {
      const m = k % across, n = (k - m) / across, { step } = tile, by = (on: boolean, o: number) => (on ? Math.max(step, tiles[o].step) : step);
      const sides = [step, by(m > 0, k - 1), by(m < across - 1, k + 1), by(n > 0, k - across), by(n < down - 1, k + across)] as const, key = sides.reduce((sum, s) => sum * 16 + s, 0);
      if (key === tile.woven) return;
      let index = this.woven.get(key);
      if (!index) this.woven.set(key, (index = weave(...sides)));
      tile.woven = key;
      tile.mesh.geometry.setIndex(index);
    });
  }
}
