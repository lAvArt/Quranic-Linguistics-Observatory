import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Tiles } from "./tiles";

const X = 512, Z = 320, heights = Float32Array.from({ length: (X + 1) * (Z + 1) }, (_, k) => Math.abs(Math.sin(k * 12.9898)) * 2);
const lay = () => new Tiles(160, 100, X, Z, heights, new THREE.MeshBasicMaterial());
const look = (x: number, y: number, z: number) => { const camera = new THREE.PerspectiveCamera(38, 0.5, 0.05, 700); camera.position.set(x, y, z); return camera; };

/** The outline of a tile on one of its sides, or of the whole land: every edge that only one triangle has. */
function outlines(tiles: Tiles) {
  return (tiles.group.children as THREE.Mesh<THREE.BufferGeometry>[]).map(({ geometry }) => {
    const at = geometry.attributes.position, index = geometry.index!, seen = new Map<string, number>(), name = (k: number) => `${at.getX(k)},${at.getY(k)},${at.getZ(k)}`;
    for (let t = 0; t < index.count; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const key = [name(index.getX(t + a)), name(index.getX(t + b))].sort().join("|");
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    return [...seen].filter(([, times]) => times === 1).map(([key]) => key);
  });
}

describe("the land of a phone in tiles", () => {
  for (const [name, camera] of [["close above a town", look(12, 9, 8)], ["over the whole land", look(0, 70, 30)], ["in a far corner", look(-78, 3, -48)]] as const) it(`has no gap between tiles, ${name}`, () => {
    const tiles = lay(); tiles.tend(camera, 1000);
    const count = new Map<string, number>();
    for (const line of outlines(tiles)) for (const key of line) count.set(key, (count.get(key) ?? 0) + 1);
    const alone = [...count].filter(([, times]) => times === 1).map(([key]) => key);
    // What no neighbour shares is the rim of the land, and nothing else.
    for (const key of alone) {
      const [a, b] = key.split("|").map((p) => p.split(",").map(Number));
      expect(Math.abs(a[0]) === 80 && a[0] === b[0] || Math.abs(a[2]) === 50 && a[2] === b[2]).toBe(true);
    }
  });

  it("covers the same ground whatever the steps, and faces up", () => {
    const tiles = lay(), corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]; tiles.tend(look(12, 9, 8), 1000);
    let ground = 0;
    for (const { geometry } of tiles.group.children as THREE.Mesh<THREE.BufferGeometry>[]) for (let t = 0, index = geometry.index!; t < index.count; t += 3) {
      const [a, b, c] = corners.map((v, o) => v.fromBufferAttribute(geometry.attributes.position as THREE.BufferAttribute, index.getX(t + o))), up = ((b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)) / 2;
      expect(up).toBeGreaterThan(0);
      ground += up;
    }
    expect(ground).toBeCloseTo(16000, 1);
  });

  it("draws far land in fewer triangles, and near land in all of them", () => {
    const tiles = lay(), count = () => (tiles.group.children as THREE.Mesh<THREE.BufferGeometry>[]).map(({ geometry }) => geometry.index!.count / 3), sum = (all: number[]) => all.reduce((a, b) => a + b, 0);
    tiles.tend(look(0, 70, 30), 1000);
    const far = count();
    tiles.tend(look(12, 9, 8), 1000);
    expect(sum(far)).toBeLessThan((X * Z * 2) / 3);
    expect(Math.max(...count())).toBe(64 * 64 * 2);
  });
});
