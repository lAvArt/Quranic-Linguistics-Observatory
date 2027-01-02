// @vitest-environment node
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CITIES, planOf, wayToMakka } from "../cityplans";
import { readKit } from "../towns";
import { filled } from "./eye";
import { METRES, sheetAt } from "./land";
import { layOut } from "./town";

const file = gunzipSync(readFileSync("public/rijal/world/kit.gz.bin")), kit = readKit(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const sun = new THREE.Vector3(0.93, 0, -0.37).normalize().multiplyScalar(Math.cos(0.29)).setY(Math.sin(0.29)).normalize() as never;

describe("the towns as real places", () => {
  it("shows the town, not a hillside, to whoever stands before it", () => {
    const poor: string[] = [];
    for (const [id, { from }] of Object.entries(CITIES)) for (const year of from) {
      const { ground, built, stage } = layOut({ place: id, year, look: "town", dry: () => true }, kit, 0.3, sun), share = filled(ground, stage, built.bulks);
      if (process.env.TELL) console.log(id, year, share.toFixed(2), Math.round(stage.x), Math.round(stage.z), stage.way.toFixed(2));
      if (share < 0.45) poor.push(`${id} ${year} ${share.toFixed(2)}`);
    }
    expect(poor).toEqual([]);
  }, 180_000);

  it("opens al-Aqsa to the north, on the map and as a real place", () => {
    for (const year of [96, 616]) {
      const { plan, built } = layOut({ place: "BAYTMAQDIS_352E317N_S", year, look: "town", dry: () => true }, kit, 0.3, sun), turn = new THREE.Quaternion();
      // The arcade is at the back of the map's piece and at the front of the modelled one; north is -z.
      const front = (at: number) => { const v = new THREE.Vector3(0, 0, at).applyQuaternion(turn); return [Math.round(v.x), Math.round(v.z)]; };
      plan.parts.find((p) => p.piece === "aqsa")!.at.decompose(new THREE.Vector3(), turn, new THREE.Vector3());
      expect(front(-1)).toEqual([0, -1]);
      const [item, ...more] = built.where.get("aqsa")!;
      expect(more).toEqual([]);
      turn.setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.turn);
      expect(front(1)).toEqual([0, -1]);
    }
  }, 60_000);

  it("gives the hall of eleven aisles to Cordoba alone, and Seville, Fez and Marrakesh a plain mosque with its hall to the south", () => {
    const aisled = new Set<string>();
    for (const [place, { from }] of Object.entries(CITIES)) for (const year of from) {
      if (layOut({ place, year, look: "town", dry: () => true }, kit, 0.1, sun).plan.parts.some((p) => p.piece === "aisles")) aisled.add(place);
    }
    expect([...aisled]).toEqual(["QURTUBA_047W379N_S"]);
    for (const [place, year, many] of [["ISHBILIYYA_059W374N_S", 594, 1], ["FAS_050W340N_S", 193, 2], ["FAS_050W340N_S", 462, 2], ["x:مراكش", 595, 2]] as const) {
      const { plan } = layOut({ place, year, look: "town", dry: () => true }, kit, 0.1, sun), tower = plan.parts.filter((p) => p.piece === "minaret4");
      const south = plan.parts.filter((p) => p.piece === "mosque").filter((p) => { const turn = new THREE.Quaternion(); p.at.decompose(new THREE.Vector3(), turn, new THREE.Vector3()); return new THREE.Vector3(0, 0, -1).applyQuaternion(turn).z > 0.9; });
      expect([place, year, south.length, tower.length]).toEqual([place, year, many, place === "x:مراكش" ? 1 : many]);
    }
  }, 180_000);

  it("turns the mosques of all other towns to Makka, with no house in them", () => {
    const HALL: Record<string, [number, number]> = { mosque: [0, -1], towered: [1, 0], porches: [0, 1] }, kept = /^(MAKKA|MADINA|ISHBILIYYA|FAS_|x:مراكش)/, off: string[] = [];
    const towns = [...Object.entries(CITIES).flatMap(([id, { from }]) => from.map((year) => [id, year] as const)), ["TOWN_363E335N_S", 200] as const, ["TOWN_600E350N_S", 200] as const];
    let seen = 0;
    for (const [id, year] of towns) {
      let s = 7; const { parts } = planOf(undefined, () => (s = (s * 16807) % 2147483647) / 2147483647, id, year, "town", "");
      for (const { piece, at } of parts) if (HALL[piece]) {
        const turn = new THREE.Quaternion(), spot = new THREE.Vector3(), size = new THREE.Vector3(), [x, z] = HALL[piece]; at.decompose(spot, turn, size); seen++;
        const hall = new THREE.Vector3(x, 0, z).applyQuaternion(turn), way = kept.test(id) ? Math.PI : wayToMakka(id), inside = piece === "towered" ? 0.33 : 0.5;
        if (hall.x * Math.sin(way) - hall.z * Math.cos(way) < Math.cos(0.12)) off.push(`${id} ${year} ${piece}`);
        for (const h of parts) if (h.piece.startsWith("house")) { const v = new THREE.Vector3(h.at.elements[12], spot.y, h.at.elements[14]).sub(spot).applyQuaternion(turn.clone().invert()); if (Math.abs(v.x) < size.x / 2 && Math.abs(v.z) < size.z * inside) off.push(`${id} ${year} ${h.piece} in the ${piece}`); }
      }
    }
    expect(off).toEqual([]);
    expect(seen).toBeGreaterThan(60);
    for (const [id, way] of [["BAGHDAD_443E333N_S", 200], ["FUSTAT_312E300N_S", 136], ["SANA_442E153N_S", 327], ["GHARNATA_035W372N_S", 101]] as const) expect(Math.abs(((wayToMakka(id) * 180) / Math.PI + 360) % 360 - way)).toBeLessThan(1);
  });

  it("covers the Dome of the Rock with gilded brass until it fell in 407, then with lead", () => {
    for (const [year, piece] of [[60, []], [72, ["rock"]], [406, ["rock"]], [407, ["rock-lead"]], [700, ["rock-lead"]]] as const) {
      const { plan, built } = layOut({ place: "BAYTMAQDIS_352E317N_S", year, look: "town", dry: () => true }, kit, 0.1, sun);
      expect(plan.parts.map((p) => p.piece).filter((p) => p.startsWith("rock"))).toEqual(piece);
      expect([...built.where.keys()].filter((k) => /^rock(-lead)?$/.test(k))).toEqual(piece);
    }
  }, 60_000);

  it("lets nothing hang over the ground as it is drawn: no stone, no bush, no tree, no house", () => {
    const hanging: string[] = [];
    for (const [place, year, province, side] of [["TOWN_A", 150, "خراسان", 460], ["DIMASHQ_363E335N_S", 150, "شام", 300], ["MAKKA_398E213N_S", 200, "حجاز", 460], ["MADINA_396E244N_S", 100, "حجاز", 300], ["FUSTAT_312E300N_S", 260, "مصر", 460]] as const) {
      const { ground, growth, built, sheet: { line, rows: { position: [at] } }, stage } = layOut({ place, year, province, look: "town", dry: () => true }, kit, 1, sun, side), high = Float32Array.from({ length: at.length / 3 }, (_, i) => at[i * 3 + 1]), drawn = (x: number, z: number) => sheetAt(line, high, x, z);
      // The feet of everything that grows or lies about: its middle, and a stone also at both its ends.
      for (const [kind, items] of growth.where) for (const { x, y, z, turn, size: [sx], lie: [nx, nz] = [0, 0] } of items) {
        const ends = kind === "log" ? [-1.5, 0, 1.5] : kind === "rock1" ? [-1.3, 0, 1.3] : [0], ny = Math.sqrt(1 - nx * nx - nz * nz);
        for (const e of ends) { const dx = Math.cos(turn) * e * sx, dz = -Math.sin(turn) * e * sx, rise = -(nx * dx + nz * dz) / ny, over = y + rise * ny - drawn(x + dx, z + dz); if (over > 0.06) hanging.push(`${place} ${kind} ${Math.round(x)},${Math.round(z)} ${over.toFixed(2)}`); }
      }
      for (const [kind, items] of built.where) if (/^(house|wall$|tower|gate|plot|mosque|umayyad|palace)/.test(kind)) for (const { x, y, z } of items) if (y > drawn(x, z) + 0.25) hanging.push(`${place} ${kind} ${Math.round(x)},${Math.round(z)} ${(y - drawn(x, z)).toFixed(2)}`);
      // Once the trodden ground lies at one's feet, things lie in its dents.
      ground.patch(stage.x + Math.cos(stage.way) * 10, stage.z + Math.sin(stage.way) * 10, 16, 80); growth.rest();
      for (const [kind, items] of growth.where) for (const { x, y, z } of items) if (y > ground.surface(x, z) + 0.005) hanging.push(`${place} ${kind} at the feet ${Math.round(x)},${Math.round(z)}`);
    }
    expect(hanging).toEqual([]);
  }, 60_000);

  it("keeps the hills off the houses of Makka and al-Madina", () => {
    const id = "MAKKA_398E213N_S", steep: string[] = [];
    for (const [place, year] of [[id, 100], [id, 200], ["MADINA_396E244N_S", 100]] as const) {
      const { ground, built } = layOut({ place, year, look: "town", dry: () => true }, kit, 0.3, sun);
      for (const b of built.bulks) {
        const c = Math.cos(b.turn), s = Math.sin(b.turn), high = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([u, v]) => ground.height(b.x + u * b.w * c + v * b.d * s, b.z + v * b.d * c - u * b.w * s));
        if (Math.max(...high) - Math.min(...high) > 1.2) steep.push(`${place} ${Math.round(b.x)},${Math.round(b.z)} ${(Math.max(...high) - Math.min(...high)).toFixed(1)}`);
      }
      expect(Math.abs(ground.height(0.1 * METRES, 0) - ground.height(0, 0))).toBeLessThan(0.6);
    }
    expect(steep).toEqual([]);
  }, 60_000);
});
