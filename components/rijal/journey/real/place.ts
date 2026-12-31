import * as THREE from "three/webgpu";
import * as tsl from "three/tsl";
import { ao } from "three/examples/jsm/tsl/display/GTAONode.js";
import { bloom } from "three/examples/jsm/tsl/display/BloomNode.js";
import { traa } from "three/examples/jsm/tsl/display/TRAANode.js";
import { planOf } from "../cityplans";
import { dice } from "../atmosphere";
import { readKit, type Kit } from "../towns";
import { Built } from "./built";
import { FAR_SHADE, NEAR_SHADE, type Crowd } from "./crowd";
import { Eye, standing, type View } from "./eye";
import { Ground } from "./ground";
import { Growth } from "./growth";
import { METRES } from "./land";
import { Pack } from "./pack";
import { type Above, DIR, landStuff, Light, Sheets, skyStuff, wallStuff, waterStuff } from "./stuff";

/** A town as a real place: its plan is the one the map uses, everything else is light, sand, clay and leaves. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const T = tsl as N;

/** How much is drawn. `full` is for a strong card, `light` for an ordinary laptop. */
export interface Quality { name: string; scale: number; sheet: number; shade: number; much: number; finer: number; near: boolean; ao: boolean; bloom: boolean }
export const QUALITY: Record<"full" | "even" | "light", Quality> = {
  full: { name: "full", scale: 1, sheet: 1024, shade: 4096, much: 1, finer: 1, near: true, ao: true, bloom: true },
  even: { name: "even", scale: 0.85, sheet: 1024, shade: 2048, much: 0.65, finer: 0.7, near: true, ao: true, bloom: true },
  light: { name: "light", scale: 0.72, sheet: 512, shade: 2048, much: 0.45, finer: 0.5, near: false, ao: false, bloom: false },
};
export interface Where { place: string; year: number; province?: string; look: "town" | "open" | "village"; dry: (x: number, z: number) => boolean }
export interface Told { frame?: () => void; ready?: () => void; slow?: () => void; lost?: () => void; view?: (view: View) => void }

const rest = () => new Promise<void>((go) => setTimeout(go, 0));
/** How green the land of a region is, and how much of it is dunes. */
const LANDS: [RegExp, green: number, dunes: number, soil: [number, number, number], rocky?: boolean][] = [
  // Makka lies in a dry valley between bare dark hills, al-Madina on a plain with such hills about it.
  [/^MAKKA/, 0.01, 0.1, [0.4, 0.3, 0.215], true], [/^MADINA/, 0.35, 0.15, [0.43, 0.3, 0.2], true],
  [/مصر|FUSTAT|QAHIRA/, 0.35, 0.9, [0.52, 0.375, 0.225]], [/شام|الجزيرة|DIMASHQ/, 0.75, 0.35, [0.49, 0.32, 0.19]], [/عراق|BAGHDAD|BASRA|KUFA/, 0.6, 0.35, [0.49, 0.36, 0.235]],
  [/خراسان|ما وراء|طبرستان|جرجان/, 0.7, 0.45, [0.5, 0.32, 0.185]], [/حجاز|MAKKA|MADINA/, 0.2, 0.6, [0.5, 0.305, 0.175]],
];

export class Place {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(31, 1, 1, 9000);
  readonly light = new Light();
  readonly renderer: THREE.WebGPURenderer;
  eye: Eye | null = null;
  roofs: [number, number, number][] = [];
  private readonly sheets = new Sheets();
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  private readonly lamp = new THREE.DirectionalLight(0xffffff, 1);
  private readonly nearBy: { at: N; on: N } = { at: T.uniform(new THREE.Vector2()), on: T.uniform(0) };
  private readonly patch: N = T.uniform(new THREE.Vector3());
  private readonly before: N = T.uniform(new THREE.Matrix4());
  private readonly now: N = T.uniform(new THREE.Matrix4());
  private pipeline: THREE.RenderPipeline | null = null;
  private crowds: Crowd[] = [];
  private growth: Growth | null = null;
  private kit: Kit | null = null;
  private packs: { growth?: Pack; walls?: Pack; near?: Pack } = {};
  private drops: (() => void)[] = [];
  private passes: { dispose(): void }[] = [];
  private gone = false;
  private last = 0;
  private lastPos = new THREE.Vector3(1e9); private lastDir = new THREE.Vector3();
  private wide = 1; private high = 1; private slowFor = 0;
  private inset = { bottom: 0, side: 0 };
  private round = 0;

  private constructor(readonly canvas: HTMLCanvasElement, public quality: Quality, private readonly told: Told, private readonly still: boolean, gl: boolean) {
    this.renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: "high-performance", forceWebGL: gl, alpha: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.onDeviceLost = () => { if (!this.gone) this.told.lost?.(); };
  }
  static async open(canvas: HTMLCanvasElement, quality: Quality, told: Told = {}, still = false, gl = false): Promise<Place> {
    const place = new Place(canvas, quality, told, still, gl);
    const kit = fetch("/rijal/world/kit.gz.bin").then((r) => { if (!r.ok || !r.body) throw new Error(`kit ${r.status}`); return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(); }), sky = place.sheets.one("sky", false);
    const [, growth, walls] = await Promise.all([place.renderer.init(), Pack.open(`${DIR}growth.bin`), Pack.open(`${DIR}walls.bin`), place.sheets.open(quality.sheet)]);
    place.packs = { growth, walls };
    place.kit = readKit(await kit);
    const map = await sky;
    map.wrapT = THREE.ClampToEdgeWrapping; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
    if (place.gone) throw new Error("gone");
    place.heaven(map);
    return place;
  }
  /** `webgpu` or `webgl`. */
  get by() { return (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "webgpu" : "webgl"; }

  private heaven(map: THREE.Texture) {
    const { scene, light, renderer, sun, lamp } = this, ball = new THREE.SphereGeometry(8000, 48, 32), dome = new THREE.Mesh(ball, skyStuff(light, map));
    dome.frustumCulled = false; dome.renderOrder = -10;
    scene.add(dome);
    this.dome = dome;
    // The light of the sky and of the lit land, for all that the sun does not reach.
    const world = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer), stuff = skyStuff(light, map, true);
    world.add(new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), stuff));
    const target = pm.fromScene(world, 0, 0.1, 200);
    scene.environment = target.texture; scene.environmentIntensity = 0.42;
    this.drops.push(() => { target.dispose(); pm.dispose(); stuff.dispose(); ball.dispose(); (dome.material as THREE.Material).dispose(); });
    scene.fogNode = light.fog();
    const { x, y, z } = light.sun, glow = light.glow.value as THREE.Color, shade = (of: THREE.DirectionalLight, reach: number, side: number, layer: number, radius: number) => {
      of.color.copy(glow); of.intensity = light.strength.value; of.castShadow = true;
      const { camera } = of.shadow; camera.left = camera.bottom = -reach; camera.right = camera.top = reach; camera.near = 1; camera.far = 1400; camera.layers.set(layer);
      of.shadow.mapSize.set(side, side); of.shadow.autoUpdate = false; of.shadow.needsUpdate = true; of.shadow.radius = radius; of.shadow.bias = -0.0004; of.shadow.normalBias = 0.12;
      of.position.set(x, y, z).multiplyScalar(600); of.updateMatrixWorld(); of.target.updateMatrixWorld();
    };
    shade(sun, 300, this.quality.shade, FAR_SHADE, 3.2);
    shade(lamp, 44, 2048, NEAR_SHADE, 2.2);
    lamp.shadow.normalBias = 0.03; lamp.shadow.bias = -0.0002;
    const wide = T.shadow(sun, sun.shadow), sharp = T.shadow(lamp, lamp.shadow), { at, on } = this.nearBy;
    const k = T.smoothstep(26, 36, T.positionWorld.xz.sub(at).length()).max(on.oneMinus());
    (sun.shadow as N).shadowNode = T.mix(sharp, wide, k);
    scene.add(sun, sun.target);
  }
  private dome: THREE.Mesh | null = null;

  /** Builds a town. What was there before stays until the new one stands. */
  async show({ place, year, province, look, dry }: Where): Promise<void> {
    const mine = ++this.round, { kit, quality, light, scene, sheets, renderer } = this;
    if (!kit) return;
    const misr = /^(FUSTAT|QAHIRA|region:مصر)/.test(place), plan = planOf(kit.hills(place), dice(misr ? "misr" : place), place, year, look, province ?? ""), seed = Math.floor(dice(place)() * 1e6);
    const [, green, dunes, soil, rocky = false] = LANDS.find(([name]) => name.test(`${place} ${province ?? ""}`)) ?? [null, 0.5, 0.6, [0.51, 0.325, 0.185], false] as const;
    (light.soil.value as THREE.Color).setRGB(...(soil as [number, number, number]), THREE.LinearSRGBColorSpace);
    const ground = new Ground(plan, place, seed % 97, dry, { dunes, rocky });
    await rest();
    const built = new Built(plan, ground, kit), growth = new Growth(ground, plan, seed, green, quality.much, /^MAKKA/.test(place) ? 46 : 0), stage = standing(ground, light.sun, built.bulks, growth.bulks, built.where.get("gate"));
    growth.gardens(built.bulks, built.courts);
    growth.dress(stage);
    await rest();
    const above: Above = { masks: ground.masks(), around: ground.around([...built.bulks, ...growth.bulks], light.sun), wide: ground.wide() };
    if (rocky) { const [map, tilt] = await Promise.all([sheets.one("rock"), sheets.one("rock-n", false)]); above.rock = { map, tilt }; }
    await rest();
    const group = new THREE.Group(), stuffs: THREE.Material[] = [], shapes: THREE.BufferGeometry[] = [];
    const land = landStuff(light, sheets, above, this.patch), sheet = ground.sheet(quality.near ? 460 : 300), floor = new THREE.Mesh(sheet, land);
    floor.receiveShadow = true; floor.frustumCulled = false; floor.layers.enable(NEAR_SHADE); floor.castShadow = rocky || !!plan.hills;
    if (floor.castShadow) floor.layers.enable(FAR_SHADE);
    group.add(floor); stuffs.push(land); shapes.push(sheet);
    // About the feet of whoever stands there the sand is shaped, every dent of it.
    if (quality.near) {
      const shape = ground.patch(stage.x + Math.cos(stage.way) * 10, stage.z + Math.sin(stage.way) * 10, 16, 560), stuff = landStuff(light, sheets, above, this.patch, true), bed = new THREE.Mesh(shape, stuff);
      bed.receiveShadow = bed.castShadow = true; bed.layers.enable(NEAR_SHADE);
      this.patch.value.set(stage.x + Math.cos(stage.way) * 10, stage.z + Math.sin(stage.way) * 10, 15);
      group.add(bed); stuffs.push(stuff); shapes.push(shape);
    } else this.patch.value.set(0, 0, 0);
    if (ground.hasWater) { const stuff = waterStuff(sheets, above), shape = new THREE.PlaneGeometry(560, 560).rotateX(-Math.PI / 2), sea = new THREE.Mesh(shape, stuff); sea.position.y = ground.level; sea.receiveShadow = true; group.add(sea); stuffs.push(stuff); shapes.push(shape); }
    const walls = wallStuff(light, sheets, above), houses = built.crowds(this.packs.walls!, walls, !quality.near), plants = await growth.crowds(light, sheets, above, this.packs.growth!, this.packs.near ?? null);
    stuffs.push(walls);
    for (const crowd of [...houses, ...plants]) group.add(crowd.group);
    if (/^MAKKA/.test(place)) group.add(kaaba(ground, shapes, stuffs));
    if (this.gone || mine !== this.round) { for (const x of [...stuffs, ...shapes, ...houses, ...plants, built, growth]) x.dispose(); above.masks.dispose(); above.around.dispose(); above.wide.dispose(); return; }
    for (const drop of this.townDrops) drop();
    scene.add(group);
    this.crowds = [...houses, ...plants]; this.growth = growth; this.roofs = built.roofs; this.ground = ground;
    this.townDrops = [() => { scene.remove(group); cut(group); for (const x of [...stuffs, ...shapes, ...this.crowds, built, growth]) x.dispose(); above.masks.dispose(); above.around.dispose(); above.wide.dispose(); }];
    const reach = Math.max(70, ...built.roofs.map(([x, , z]) => Math.hypot(x, z)).sort((a, b) => a - b).slice(0, Math.max(1, Math.floor(built.roofs.length * 0.92))).slice(-1));
    this.eye = new Eye(this.camera, ground, stage, reach, this.still);
    this.sun.shadow.needsUpdate = this.lamp.shadow.needsUpdate = true;
    this.lastPos.set(1e9, 0, 0);
    if (!this.pipeline) this.develop();
    this.resize();
    this.eye.step(0, this.wide / this.high);
    this.camera.updateProjectionMatrix(); this.camera.updateMatrixWorld();
    this.choose(true);
    await renderer.compileAsync(scene, this.camera).catch(() => {});
    this.town = { plants, stuffs, group, above };
  }
  private town: { plants: Crowd[]; stuffs: THREE.Material[]; group: THREE.Group; above: Above } | null = null;
  private ground: Ground | null = null;
  private townDrops: (() => void)[] = [];

  /** Brings the finest leaves and stones, for whoever stands on the ground. */
  async refine(): Promise<void> {
    if (!this.quality.near || this.packs.near || !this.town || !this.growth) return;
    const mine = this.round, near = await Pack.open(`${DIR}near.bin`);
    if (this.gone || mine !== this.round) return;
    this.packs.near = near;
    const { town } = this, plants = await this.growth.crowds(this.light, this.sheets, town.above, this.packs.growth!, near);
    if (this.gone || mine !== this.round) return;
    for (const crowd of town.plants) { town.group.remove(crowd.group); crowd.dispose(); }
    for (const crowd of plants) town.group.add(crowd.group);
    this.crowds = [...this.crowds.filter((c) => !town.plants.includes(c)), ...plants];
    town.plants = plants;
    this.sun.shadow.needsUpdate = this.lamp.shadow.needsUpdate = true;
    this.choose(true);
    this.told.ready?.();
  }

  /** From light to picture: shade in the corners, several frames made one, glow, and the curve of film. */
  private develop() {
    const { renderer, scene, camera, quality, before, now } = this, scenePass = T.pass(scene, camera);
    const P4 = T.vec4(T.positionWorld, 1), a = now.mul(P4), b = before.mul(P4), moved = a.xy.div(a.w).sub(b.xy.div(b.w));
    scenePass.setMRT(T.mrt({ output: T.output, normal: T.packNormalToRGB(T.normalView), velocity: T.vec4(moved, 0, 1) }));
    const colour = scenePass.getTextureNode("output"), normal = scenePass.getTextureNode("normal"), depth = scenePass.getTextureNode("depth"), velocity = scenePass.getTextureNode("velocity");
    let lit: N = colour;
    if (quality.ao) {
      const corners = ao(depth, T.sample((uv: N) => T.unpackRGBToNormal(normal.sample(uv))) as N, camera) as N;
      corners.resolutionScale = 0.5; corners.useTemporalFiltering = true; corners.samples.value = 12; corners.distanceExponent.value = 1.2; corners.thickness.value = 1.4;
      this.corners = corners; this.passes.push(corners);
      const shade = corners.getTextureNode().r, bright = T.dot(colour.rgb, T.vec3(0.3, 0.6, 0.1));
      lit = T.vec4(colour.rgb.mul(T.mix(T.vec3(1), T.mix(T.vec3(0.34, 0.27, 0.22), T.vec3(1), shade), T.mix(0.95, 0.45, T.smoothstep(0.3, 1.6, bright)))), 1);
    }
    const steady = traa(lit, depth, velocity, camera) as N; this.passes.push(steady);
    let out: N = steady.rgb;
    if (quality.bloom) { const glow = bloom(steady as N, 0.1, 0.7, 1.6) as N; this.passes.push(glow); out = out.add(glow.rgb); }
    const exposure = T.uniform(1.55); this.exposure = exposure;
    const film = T.Fn(() => {
      const c = T.agxToneMapping ? T.agxToneMapping(out, exposure).toVar() : T.toneMapping(THREE.AgXToneMapping, exposure, out).toVar();
      const seen = T.workingToColorSpace(c, THREE.SRGBColorSpace).rgb.saturate().toVar();
      const grey = T.dot(seen, T.vec3(0.25, 0.65, 0.1));
      seen.assign(T.mix(T.vec3(grey), seen, 1.13).max(0).pow(T.vec3(1.28)));
      seen.assign(T.mix(seen, seen.mul(seen).mul(T.float(3).sub(seen.mul(2))), 0.62));
      seen.assign(seen.mul(T.mix(T.vec3(1.02, 0.972, 0.995), T.vec3(1.02, 1.0, 0.97), T.smoothstep(0.1, 0.8, grey))));
      const p = T.screenUV.sub(0.5), rim = p.dot(p).mul(0.42).oneMinus();
      // Laid over the paper as a wash is: it runs out from the middle with an uneven edge, dark where it gathers, and dries into colour.
      const ink = T.texture(this.sheets.clouds, T.screenUV.mul(T.vec2(this.shape, 1)).mul(0.9)), away = p.mul(T.vec2(this.shape, 1)).length(), run = this.wet.mul(2.15).sub(away).sub(ink.r.mul(0.34)).sub(ink.g.mul(0.1)), there = T.smoothstep(0.0, 0.035, run), dry = T.smoothstep(0.03, 0.42, run);
      const paper = T.vec3(0.925, 0.89, 0.81), washed = paper.mul(T.mix(T.vec3(0.42, 0.36, 0.3), T.vec3(1.02), grey)).mul(T.mix(0.78, 1, T.smoothstep(0.02, 0.09, run)));
      seen.assign(T.mix(washed, seen.mul(rim), dry));
      const grain = T.interleavedGradientNoise(T.screenCoordinate.xy).sub(0.5).mul(1.6 / 255);
      return T.vec4(seen.add(grain).mul(there), there);
    })();
    const pipeline = new THREE.RenderPipeline(renderer);
    pipeline.outputColorTransform = false;
    pipeline.outputNode = film;
    this.pipeline = pipeline;
    this.passes.push(scenePass);
  }
  /** How far the picture has run over the paper, and the shape of the screen. */
  private readonly wet: N = T.uniform(0);
  private readonly shape: N = T.uniform(1.6);
  private wetting: { to: number; done?: () => void } | null = null;
  appear(on: boolean, done?: () => void) { this.wetting = { to: on ? 1 : 0, done }; if (on) this.eye?.arrive(5.2); if (this.still) this.wet.value = on ? 0.999 : 0.001; }
  private corners: N = null;
  exposure: N = null;

  resize() {
    const { canvas, renderer, quality } = this, w = canvas.clientWidth || canvas.parentElement?.clientWidth || 1, h = canvas.clientHeight || 1, ratio = Math.min(window.devicePixelRatio || 1, 1.5) * quality.scale;
    if (this.wide === w && this.high === h && renderer.getPixelRatio() === ratio) return;
    this.wide = w; this.high = h; this.shape.value = w / h;
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
  }
  setInset(bottom: number, side: number) { this.inset = { bottom, side }; }

  private choose(now = false) {
    const { camera } = this, dir = camera.getWorldDirection(new THREE.Vector3()), low = camera.position.y - (this.ground?.height(camera.position.x, camera.position.z) ?? 0) < 14;
    if (!now && camera.position.distanceTo(this.lastPos) < (low ? 0.6 : 3) && dir.dot(this.lastDir) > 0.9995) return;
    this.lastPos.copy(camera.position); this.lastDir.copy(dir);
    const sight = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, (camera as N).reversedDepth);
    for (const plane of sight.planes) plane.constant += 3;
    for (const crowd of this.crowds) crowd.choose(camera.position, sight, this.quality.finer);
    this.nearBy.on.value = low ? 1 : 0;
    if (low) {
      const { lamp, light } = this, ahead = new THREE.Vector3(dir.x, 0, dir.z).normalize().multiplyScalar(22).add(camera.position), y = this.ground!.height(ahead.x, ahead.z), step = 0.5;
      ahead.x = Math.round(ahead.x / step) * step; ahead.z = Math.round(ahead.z / step) * step;
      this.nearBy.at.value.set(ahead.x, ahead.z);
      lamp.target.position.set(ahead.x, y, ahead.z); lamp.position.copy(light.sun).multiplyScalar(600).add(lamp.target.position); lamp.updateMatrixWorld(); lamp.target.updateMatrixWorld();
      lamp.shadow.needsUpdate = true;
    }
  }

  start() { this.last = performance.now(); void this.renderer.setAnimationLoop(this.frame); }
  stop() { void this.renderer.setAnimationLoop(null); }
  private frame = () => {
    const t = performance.now(), dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    this.draw(dt);
    // Too slow for two seconds together: the caller takes a step down.
    this.slowFor = dt > 1 / 34 ? this.slowFor + dt : Math.max(0, this.slowFor - dt * 2);
    if (this.slowFor > 2.2) { this.slowFor = -3; this.told.slow?.(); }
  };
  draw(dt: number) {
    const { camera, eye, pipeline } = this;
    if (!eye || !pipeline || this.gone) return;
    this.resize();
    eye.step(dt, (this.wide - Math.abs(this.inset.side)) / Math.max(200, this.high - this.inset.bottom));
    const { bottom, side } = this.inset, half = Math.tan((camera.fov * Math.PI) / 360);
    camera.updateProjectionMatrix();
    // The middle of the view is the middle of what the panels leave free.
    if (side) camera.rotateY(Math.atan((side / this.wide) * half * camera.aspect));
    if (bottom) camera.rotateX(-Math.atan((bottom / this.high) * half));
    camera.updateMatrixWorld();
    this.before.value.copy(this.now.value);
    this.now.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (this.exposure) this.exposure.value = 1.55 + 0.34 * Math.max(0, Math.min(1, (camera.position.y - 20) / 90));
    this.dome?.position.copy(camera.position); this.dome?.updateMatrixWorld();
    if (this.corners) this.corners.radius.value = Math.max(0.7, Math.min(5, camera.position.y * 0.022));
    this.choose();
    const { wetting, wet } = this;
    if (wetting) {
      wet.value = wetting.to ? Math.min(1, wet.value + dt * (0.18 + wet.value * 0.5)) : Math.max(0, wet.value - dt * 1.15);
      if (wet.value === wetting.to) { this.wetting = null; wetting.done?.(); if (this.gone) return; }
    }
    this.lampsAt?.(camera.position);
    pipeline.render();
    this.told.frame?.();
  }
  /** Takes a step down on a card that cannot keep up. */
  lower(to: Quality) {
    this.quality = to;
    for (const pass of this.passes) pass.dispose();
    this.passes = []; this.corners = null; this.pipeline?.dispose(); this.pipeline = null;
    this.develop(); this.resize(); this.choose(true);
  }
  private lampsAt: ((eye: THREE.Vector3) => void) | null = null;
  private lampMesh: THREE.InstancedMesh | null = null;
  /** A small lamp on each of these roofs, as bright as is asked. */
  lights(roofs: [roof: number, on: number][]) {
    if (!this.lampMesh) {
      const shape = new THREE.IcosahedronGeometry(1, 2), stuff = new THREE.MeshBasicNodeMaterial({ fog: false });
      stuff.colorNode = T.vec3(6.5, 2.9, 0.75);
      const mesh = this.lampMesh = new THREE.InstancedMesh(shape, stuff, 500);
      mesh.frustumCulled = false; mesh.count = 0;
      this.scene.add(mesh);
      this.drops.push(() => { shape.dispose(); stuff.dispose(); mesh.dispose(); });
    }
    const mesh = this.lampMesh, m = new THREE.Matrix4();
    this.lampsAt = (eye) => {
      let n = 0;
      for (const [roof, on] of roofs) {
        const spot = this.roofs[roof];
        if (!spot || on < 0.02 || n >= 500) continue;
        const [x, y, z] = spot, size = Math.max(0.16, Math.hypot(x - eye.x, y - eye.y, z - eye.z) * 0.0021) * on;
        mesh.setMatrixAt(n++, m.makeScale(size, size, size).setPosition(x, y + 0.5, z));
      }
      mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
    };
  }
  go(view: View) { this.eye?.go(view); if (view === "ground") void this.refine(); this.told.view?.(view); }
  /** Where a place of the town is on the screen, in pixels, or null when it is behind. */
  seen(x: number, y: number, z: number): [number, number, number] | null {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return v.z < 0 || v.z > 1 ? null : [(v.x * 0.5 + 0.5) * this.wide, (0.5 - v.y * 0.5) * this.high, this.camera.position.distanceTo(new THREE.Vector3(x, y, z))];
  }
  dispose() {
    if (this.gone) return;
    this.gone = true; this.round++;
    void this.renderer.setAnimationLoop(null);
    for (const drop of [...this.townDrops, ...this.drops]) drop();
    for (const pass of this.passes) pass.dispose();
    this.pipeline?.dispose(); this.sheets.dispose();
    for (const pack of Object.values(this.packs)) pack?.dispose();
    this.sun.shadow.dispose(); this.lamp.shadow.dispose(); this.sun.dispose(); this.lamp.dispose();
    this.renderer.dispose();
    // three remembers what it drew last until it draws again. So that no whole town hangs on that, the ties to it are cut.
    this.renderer.onDeviceLost = () => {};
    cut(this.scene);
    this.packs = {}; this.crowds = []; this.growth = null; this.kit = null; this.town = null; this.ground = null; this.eye = null; this.townDrops = []; this.drops = []; this.passes = []; this.pipeline = null;
  }
}

/** Takes a tree of things apart, down to their shapes. */
function cut(root: THREE.Object3D) {
  const all: THREE.Object3D[] = [];
  root.traverse((one) => all.push(one));
  for (const one of all) { one.clear(); if ((one as THREE.Mesh).isMesh) (one as THREE.Mesh).geometry = new THREE.BufferGeometry(); }
}

/** The Kaaba: plain, as on the map, and nothing added to it. */
function kaaba(ground: Ground, shapes: THREE.BufferGeometry[], stuffs: THREE.Material[]): THREE.Group {
  const group = new THREE.Group(), box = (w: number, h: number, d: number, y: number, paint: string) => {
    const shape = new THREE.BoxGeometry(w * METRES, h * METRES, d * METRES).translate(0, (y + h / 2) * METRES, 0), stuff = new THREE.MeshStandardNodeMaterial({ color: paint, roughness: 0.92, metalness: 0 }), mesh = new THREE.Mesh(shape, stuff);
    mesh.castShadow = mesh.receiveShadow = true; mesh.layers.enable(FAR_SHADE); mesh.layers.enable(NEAR_SHADE);
    shapes.push(shape); stuffs.push(stuff); group.add(mesh);
  };
  box(0.075, 0.09, 0.066, 0, "#1b1613");
  box(0.0757, 0.007, 0.0667, 0.067, "#b98f45");
  group.rotation.y = 0.75; group.position.y = ground.height(0, 0);
  return group;
}
