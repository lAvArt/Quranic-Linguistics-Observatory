// @vitest-environment node
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CITIES } from "../cityplans";
import { readKit } from "../towns";
import { filled } from "./eye";
import { METRES } from "./land";
import { layOut } from "./town";

const file = gunzipSync(readFileSync("public/rijal/world/kit.gz.bin")), kit = readKit(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const sun = new THREE.Vector3(0.93, 0, -0.37).normalize().multiplyScalar(Math.cos(0.29)).setY(Math.sin(0.29)).normalize() as never;

describe("the towns as real places", () => {
  it("shows the town, not a hillside, to whoever stands before it", async () => {
    const poor: string[] = [];
    for (const [id, { from }] of Object.entries(CITIES)) for (const year of from) {
      const { ground, built, stage } = await layOut({ place: id, year, look: "town", dry: () => true }, kit, 0.3, sun), share = filled(ground, stage, built.bulks);
      if (process.env.TELL) console.log(id, year, share.toFixed(2), Math.round(stage.x), Math.round(stage.z), stage.way.toFixed(2));
      if (share < 0.45) poor.push(`${id} ${year} ${share.toFixed(2)}`);
    }
    expect(poor).toEqual([]);
  }, 180_000);

  it("keeps the hills off the houses of Makka and al-Madina", async () => {
    const id = "MAKKA_398E213N_S", steep: string[] = [];
    for (const [place, year] of [[id, 100], [id, 200], ["MADINA_396E244N_S", 100]] as const) {
      const { ground, built } = await layOut({ place, year, look: "town", dry: () => true }, kit, 0.3, sun);
      for (const b of built.bulks) {
        const c = Math.cos(b.turn), s = Math.sin(b.turn), high = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([u, v]) => ground.height(b.x + u * b.w * c + v * b.d * s, b.z + v * b.d * c - u * b.w * s));
        if (Math.max(...high) - Math.min(...high) > 1.2) steep.push(`${place} ${Math.round(b.x)},${Math.round(b.z)} ${(Math.max(...high) - Math.min(...high)).toFixed(1)}`);
      }
      expect(Math.abs(ground.height(0.1 * METRES, 0) - ground.height(0, 0))).toBeLessThan(0.6);
    }
    expect(steep).toEqual([]);
  }, 60_000);
});
