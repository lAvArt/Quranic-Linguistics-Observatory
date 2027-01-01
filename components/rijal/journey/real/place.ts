import * as THREE from "three/webgpu";
import * as tsl from "three/tsl";
import { ao } from "three/examples/jsm/tsl/display/GTAONode.js";
import { bloom } from "three/examples/jsm/tsl/display/BloomNode.js";
import { traa } from "three/examples/jsm/tsl/display/TRAANode.js";
import { Crowd, FAR_SHADE, NEAR_SHADE } from "./crowd";
import { Eye, type View } from "./eye";
import { METRES, sheetAt } from "./land";
import type { Asked, Herd, Load, Part, Picture, Shape } from "./shape";
import type { Hand, Lay } from "./shop";
import { type Above, landStuff, leafStuff, Light, Sheets, skyStuff, solidStuff, told, wallStuff, waterStuff } from "./stuff";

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
export interface Told { frame?: () => void; slow?: () => void; lost?: () => void; view?: (view: View) => void }

/** How far the sun's shadows reach, in metres. */
const DEEP = 1400;
const rest = () => new Promise<void>((go) => setTimeout(go, 0));
/** One hand for the pictures, one for the towns. */
export type Hands = [pictures: Hand, towns: Hand];
export interface How { still?: boolean; gl?: boolean; hands: (light: Light) => Hands }

function drawn({ rows, order }: Shape): THREE.BufferGeometry {
  const shape = new THREE.BufferGeometry();
  for (const [name, [numbers, of]] of Object.entries(rows)) shape.setAttribute(name, new THREE.BufferAttribute(numbers, of));
  return shape.setIndex(new THREE.BufferAttribute(order, 1));
}
/** How high the land lies, read from the sheet that is drawn. */
function lie({ rows: { position: [at] }, line }: Lay["sheet"]): (x: number, z: number) => number {
  const high = Float32Array.from({ length: at.length / 3 }, (_, i) => at[i * 3 + 1]);
  return (x, z) => sheetAt(line, high, x, z);
}
/** The base colour of stones and dead wood, before their picture is laid on. */
const LUMP: Record<string, [number, number, number]> = { log: [0.21, 0.155, 0.11], branch: [0.21, 0.155, 0.11] };

/** A town as it is drawn. */
interface Shown { group: THREE.Group; lay: Lay; height: (x: number, z: number) => number; crowds: { houses: Crowd[]; plants: Crowd[] }; drops: (() => void)[]; /** Kept once its plants stand. */ whole: Promise<void> }
export class Place {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(31, 1, 1, 9000);
  readonly light = new Light();
  readonly renderer: THREE.WebGPURenderer;
  eye: Eye | null = null;
  private readonly sheets = new Sheets();
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  private readonly lamp = new THREE.DirectionalLight(0xffffff, 1);
  private readonly nearBy: { at: N; on: N } = { at: T.uniform(new THREE.Vector2()), on: T.uniform(0) };
  private readonly patch: N = T.uniform(new THREE.Vector3());
  private readonly before: N = T.uniform(new THREE.Matrix4());
  private readonly now: N = T.uniform(new THREE.Matrix4());
  private pipeline: THREE.RenderPipeline | null = null;
  private town: Shown | null = null;
  private pass: N = null;
  /** The shapes that the shop handed over, and what things are made of: kept for the next town. */
  private readonly shapes = new Map<string, THREE.BufferGeometry>();
  private readonly stuffs = new Map<string, THREE.Material>();
  private readonly above = {} as Above;
  private readonly hands: Hands;
  private readonly opened: Promise<void>;
  private drops: (() => void)[] = [];
  private passes: { dispose(): void }[] = [];
  private gone = false;
  private last = 0;
  private lastPos = new THREE.Vector3(1e9); private lastDir = new THREE.Vector3();
  private wide = 1; private high = 1; private slowFor = 0;
  private inset = { bottom: 0, side: 0 };
  private round = 0;

  constructor(readonly canvas: HTMLCanvasElement | OffscreenCanvas, public quality: Quality, private readonly told: Told, { still = false, gl = false, hands }: How) {
    this.still = still; this.hands = hands(this.light);
    this.renderer = new THREE.WebGPURenderer({ canvas: canvas as HTMLCanvasElement, antialias: false, powerPreference: "high-performance", forceWebGL: gl, alpha: true });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.onDeviceLost = () => { if (!this.gone) this.told.lost?.(); };
    this.opened = this.open();
    this.opened.catch(() => {});
  }
  private readonly still: boolean;
  private async open() {
    const sky = this.sheets.one("sky", false);
    await Promise.all([this.renderer.init(), this.sheets.open(this.quality.sheet, this.hands[0])]);
    const map = await sky;
    map.wrapT = THREE.ClampToEdgeWrapping; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
    if (this.gone) throw new Error("gone");
    this.heaven(map);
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
    const { x, y, z } = light.sun, glow = light.glow.value as THREE.Color, shade = (of: THREE.DirectionalLight, reach: number, tall: number, side: number, layer: number, radius: number) => {
      of.color.copy(glow); of.intensity = light.strength.value; of.castShadow = true;
      const { camera } = of.shadow; camera.left = -reach; camera.right = reach; camera.bottom = -tall; camera.top = tall; camera.near = 1; camera.far = 1 + DEEP; camera.layers.set(layer);
      of.shadow.mapSize.set(side, side); (of.shadow as N).filterNode = this.soft(side, radius, reach, tall); of.shadow.autoUpdate = false; of.shadow.needsUpdate = true; of.shadow.radius = radius; of.shadow.bias = -0.00003; of.shadow.normalBias = 0.03;
      of.position.set(x, y, z).multiplyScalar(600); of.updateMatrixWorld(); of.target.updateMatrixWorld();
    };
    // The sun is low, so the land is seen from it as a narrow band: no more is taken than that, and every shadow is the finer for it.
    shade(sun, 300, 138, this.quality.shade, FAR_SHADE, 2.6);
    shade(lamp, 44, 24, 2048, NEAR_SHADE, 2.2);
    lamp.shadow.normalBias = 0.008; lamp.shadow.bias = -0.00001;
    const wide = T.shadow(sun, sun.shadow), sharp = T.shadow(lamp, lamp.shadow), { at, on } = this.nearBy;
    const k = T.smoothstep(26, 36, T.positionWorld.xz.sub(at).length()).max(on.oneMinus());
    (sun.shadow as N).shadowNode = T.mix(sharp, wide, k);
    scene.add(sun, sun.target);
  }
  /** The edge of a shadow is tried at five places that turn with every frame, so that the frames together make it soft and no pattern is left. */
  private readonly turning: N = T.uniform(0);
  private soft(side: number, radius: number, reach: number, tall: number) {
    // How the sun's own picture lies in the world: to its right, up, and towards the sun.
    const to = this.light.sun, right = new THREE.Vector3(0, 1, 0).cross(to).normalize(), x = T.vec3(...right), y = T.vec3(...to.clone().cross(right)), z = T.vec3(...to), wide = T.vec2(1, Math.min(reach / tall, 1.6));
    return T.Fn(({ depthTexture, shadowCoord }: { depthTexture: THREE.DepthTexture; shadowCoord: N }) => {
      // Each of the five is compared with the depth that the surface itself has there. So no shadow has to be pushed away from what throws it, and nothing seems to hang over the sand.
      const P: N = T.positionWorld, n = T.cross(T.dFdx(P), T.dFdy(P)).toVar(), own = T.dot(n, z), steep = T.vec2(T.dot(n, x).mul(2 * reach), T.dot(n, y).mul(-2 * tall)).div(DEEP).toVar(), face = own.abs().max(n.length().mul(0.12)).mul(T.select(own.lessThan(0), -1, 1)), slope = steep.div(face.add(T.select(own.lessThan(0), -1e-12, 1e-12))).toVar();
      const least = slope.x.abs().add(slope.y.abs()).mul(0.55 / side), phi = T.interleavedGradientNoise(T.screenCoordinate.xy).add(this.turning).mul(Math.PI * 2).toVar(), base = shadowCoord.z.sub(least).toVar();
      const at = (i: number) => { const off = T.vogelDiskSample(i, 5, phi).mul(radius / side).mul(wide).toVar(); return T.texture(depthTexture, shadowCoord.xy.add(off)).compare(base.add(T.dot(off, slope))); };
      return at(0).add(at(1)).add(at(2)).add(at(3)).add(at(4)).mul(0.2);
    });
  }
  private dome: THREE.Mesh | null = null;

  /** Builds a town: its land and its houses, and when these can be seen, what grows there. `then` is called when all of it stands. */
  async show(asked: Asked, then?: () => void): Promise<void> {
    const mine = ++this.round, { quality, light, scene, sheets, above, hands: [, hand] } = this, off = () => this.gone || mine !== this.round;
    this.clear();
    // All is asked for at once; the shop makes it in this order.
    const laid = hand.ask("lay", asked, quality.much, quality.near ? 460 : 300), built = hand.ask("houses", quality.near ? "air" : "plain"), grown = hand.ask("plants", false);
    for (const one of [built, grown]) one.catch(() => {});
    await this.opened;
    const lay = await laid;
    if (off()) return;
    (light.soil.value as THREE.Color).setRGB(...lay.soil, THREE.LinearSRGBColorSpace);
    for (const name of ["masks", "around", "wide"] as const) this.overlay(name, lay[name]);
    if (lay.rocky && !above.rock) { const [map, tilt] = await Promise.all([sheets.one("rock"), sheets.one("rock-n", false)]); above.rock = { map, tilt }; }
    const group = new THREE.Group(), drops: (() => void)[] = [], sheet = drawn(lay.sheet), floor = new THREE.Mesh(sheet, this.stuff(lay.rocky ? "land/rocky" : "land"));
    floor.receiveShadow = true; floor.frustumCulled = false; floor.layers.enable(NEAR_SHADE); floor.castShadow = lay.rocky || lay.hills;
    if (floor.castShadow) floor.layers.enable(FAR_SHADE);
    group.add(floor); drops.push(() => sheet.dispose());
    this.patch.value.set(0, 0, 0);
    if (lay.water) { const shape = new THREE.PlaneGeometry(560, 560).rotateX(-Math.PI / 2), sea = new THREE.Mesh(shape, this.stuff("water")); sea.position.y = lay.level; sea.receiveShadow = true; group.add(sea); drops.push(() => shape.dispose()); }
    if (/^MAKKA/.test(asked.place)) group.add(kaaba(lay.middle, drops));
    const town: Shown = this.town = { group, lay, height: lie(lay.sheet), crowds: { houses: [], plants: [] }, drops, whole: Promise.resolve() };
    town.crowds.houses = await this.people(await built);
    if (off()) return;
    for (const crowd of town.crowds.houses) group.add(crowd.group);
    scene.add(group);
    this.eye = new Eye(this.camera, town, lay.stage, lay.reach, this.still);
    this.lastPos.set(1e9, 0, 0);
    if (!this.pipeline) this.develop();
    this.resize();
    this.eye.step(0, this.wide / this.high);
    this.camera.updateProjectionMatrix(); this.camera.updateMatrixWorld();
    this.choose(true);
    await this.prepare();
    if (off()) return;
    this.shadows();
    town.whole = (async () => {
      await this.settle(town, "plants", await grown);
      if (this.town === town) then?.();
    })().catch((error) => console.warn("[journey] plants", error));
  }
  /** One of the pictures from above. The surfaces read it wherever it changes, and need not be made anew for another town. */
  private overlay(name: "masks" | "around" | "wide", picture: Picture) {
    const has = this.above[name] as THREE.DataTexture | undefined;
    if (has) { has.image = { ...has.image, data: picture.data } as typeof has.image; has.needsUpdate = true; return; }
    const map = this.above[name] = told(picture) as THREE.DataTexture;
    map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping; map.anisotropy = 1;
  }
  /** What a thing is made of, by name. Leaves, bark and stones have their pictures brought first. */
  private stuff(name: string): THREE.Material {
    const has = this.stuffs.get(name);
    if (has) return has;
    const { light, sheets, above } = this, [kind, of] = name.split("/");
    if (kind !== "land" && kind !== "water" && kind !== "wall") throw new Error(`no stuff ${name}`);
    const made = kind === "wall" ? wallStuff(light, sheets, above) : kind === "water" ? waterStuff(sheets, above) : landStuff(light, sheets, of?.startsWith("rocky") ? above : { ...above, rock: undefined }, this.patch, of?.endsWith("close"));
    if (kind === "wall") made.shadowSide = THREE.FrontSide;
    this.stuffs.set(name, made);
    return made;
  }
  private async pictured(name: string): Promise<void> {
    if (this.stuffs.has(name) || name === "wall") return;
    const { light, sheets, above } = this, [kind, of] = name.split("/"), pair = (key: string) => Promise.all([sheets.one(key), sheets.one(`${key}-n`, false)]);
    let made: THREE.Material;
    if (kind === "leaf") { const [map, tilts] = of === "twigs" ? await pair(of) : [of ? await sheets.one(of) : null, null]; made = leafStuff(light, map, above, tilts); }
    else { const key = kind === "lump" ? of : kind, [map, normals] = await pair(key); made = kind === "lump" ? solidStuff(light, map, normals, sheets.means[of], LUMP[of] ?? [0.42, 0.29, 0.195], above, "uv") : solidStuff(light, map, normals, sheets.means[key], key === "bark" ? [0.2, 0.145, 0.1] : [0.27, 0.2, 0.135], above, "place", key === "bark" ? 0.55 : 0.8); }
    // The side that the sun sees throws the shadow: then it begins at the foot of the thing.
    if (kind !== "leaf") made.shadowSide = THREE.FrontSide;
    if (this.stuffs.has(name)) made.dispose(); else this.stuffs.set(name, made);
  }
  /** Crowds from what the shop sends. */
  private async people({ herds, shapes }: Load): Promise<Crowd[]> {
    for (const [name, shape] of Object.entries(shapes)) this.shapes.set(name, drawn(shape));
    const parts = (of: Part[]) => of.filter(([shape]) => this.shapes.has(shape)), all = (one: Herd) => [...one.steps.flatMap((s) => parts(s.parts)), ...parts(one.shade ?? [])];
    await Promise.all([...new Set(herds.flatMap(all).map(([, stuff]) => stuff))].map((stuff) => this.pictured(stuff)));
    const real = (of: Part[]) => parts(of).map(([shape, stuff]) => [this.shapes.get(shape)!, this.stuff(stuff)] as [THREE.BufferGeometry, THREE.Material]);
    return herds.filter((one) => all(one).length).map((one) => new Crowd(one.items, one.steps.map((s) => ({ ...s, parts: real(s.parts) })), one.shade && real(one.shade), one.radius, one.gone));
  }
  /** Lets some more of the town in, one kind after another, so that no frame has much to do. What was there of it before goes when all of the new is there. */
  private async settle(town: Shown, which: "houses" | "plants", load: Load) {
    const off = () => this.gone || this.town !== town, come = await this.people(load), { group, crowds } = town, before = crowds[which];
    if (off()) { for (const one of come) one.dispose(); return; }
    const sight = this.sight();
    for (const crowd of come) { crowd.choose(this.camera.position, sight, this.quality.finer); await this.prepare(crowd.group); if (off()) { for (const one of come) one.dispose(); return; } if (before.length) continue; group.add(crowd.group); crowds[which] = [...crowds[which], crowd]; this.shadows(); await rest(); if (off()) { for (const one of come) if (!crowds[which].includes(one)) one.dispose(); return; } }
    if (!before.length) return;
    for (const crowd of before) { group.remove(crowd.group); crowd.dispose(); }
    for (const crowd of come) { crowd.choose(this.camera.position, sight, this.quality.finer); group.add(crowd.group); }
    crowds[which] = come;
    this.shadows(); this.choose(true);
  }
  private shadows() { this.sun.shadow.needsUpdate = this.lamp.shadow.needsUpdate = true; }
  /** Makes the shaders of something ready before it is drawn; of everything, when nothing is named. */
  private async prepare(what?: THREE.Object3D) {
    const { renderer, pass, scene, camera } = this;
    if (!what) return void await (pass.compileAsync(renderer) as Promise<void>).catch(() => {});
    const target = renderer.getRenderTarget(), mrt = renderer.getMRT();
    renderer.setRenderTarget(pass.renderTarget); renderer.setMRT(pass.getMRT());
    const done = renderer.compileAsync(what, camera, scene);
    renderer.setRenderTarget(target); renderer.setMRT(mrt);
    await done.catch(() => {});
  }
  private clear() {
    const { town } = this;
    if (!town) return;
    this.town = null; this.eye = null;
    this.scene.remove(town.group); cut(town.group);
    for (const x of [...town.crowds.houses, ...town.crowds.plants]) x.dispose();
    for (const drop of town.drops) drop();
  }

  private closer: Shown | null = null;
  /** Brings what is only seen close by: the finest leaves and stones, the houses in all their parts, and the ground at one's feet, every dent of it. */
  async refine(): Promise<void> {
    const { town, quality, hands: [, hand] } = this;
    if (!quality.near || !town || this.closer === town) return;
    this.closer = town;
    const { stage, rocky } = town.lay, off = () => this.gone || this.town !== town, [made] = await Promise.all([hand.ask("bed"), town.whole]), shape = drawn(made);
    if (off()) return;
    const bed = new THREE.Mesh(shape, this.stuff(rocky ? "land/rocky-close" : "land/close"));
    bed.receiveShadow = bed.castShadow = true; bed.layers.enable(NEAR_SHADE);
    await this.prepare(bed);
    if (off()) return;
    this.patch.value.set(stage.x + Math.cos(stage.way) * 10, stage.z + Math.sin(stage.way) * 10, 15);
    town.group.add(bed); town.drops.push(() => shape.dispose());
    await this.settle(town, "houses", await hand.ask("houses", "fine"));
    if (!off()) await this.settle(town, "plants", await hand.ask("plants", true));
  }

  /** From light to picture: shade in the corners, several frames made one, glow, and the curve of film. */
  private develop() {
    const { renderer, scene, camera, quality, before, now } = this, scenePass = this.pass = T.pass(scene, camera);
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

  /** The sheet is this large, in pixels of the page, with this many of its own to each. */
  fit(wide: number, high: number, ratio: number) { this.size = [Math.max(1, wide), Math.max(1, high), Math.min(ratio || 1, 1.5)]; }
  private size: [number, number, number] = [1, 1, 1];
  private resize() {
    const { renderer, quality } = this, [w, h, dense] = this.size, ratio = dense * quality.scale;
    if (this.wide === w && this.high === h && renderer.getPixelRatio() === ratio) return;
    this.wide = w; this.high = h; this.shape.value = w / h;
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
  }
  setInset(bottom: number, side: number) { this.inset = { bottom, side }; }

  private sight() {
    const { camera } = this, sight = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, (camera as N).reversedDepth);
    for (const plane of sight.planes) plane.constant += 3;
    return sight;
  }
  private choose(now = false) {
    const { camera } = this, dir = camera.getWorldDirection(new THREE.Vector3()), low = camera.position.y - (this.town?.height(camera.position.x, camera.position.z) ?? 0) < 14;
    if (!now && camera.position.distanceTo(this.lastPos) < (low ? 0.6 : 3) && dir.dot(this.lastDir) > 0.9995) return;
    this.lastPos.copy(camera.position); this.lastDir.copy(dir);
    const sight = this.sight();
    for (const crowd of this.town ? [...this.town.crowds.houses, ...this.town.crowds.plants] : []) crowd.choose(camera.position, sight, this.quality.finer);
    this.nearBy.on.value = low ? 1 : 0;
    if (low) {
      const { lamp, light } = this, ahead = new THREE.Vector3(dir.x, 0, dir.z).normalize().multiplyScalar(22).add(camera.position), y = this.town!.height(ahead.x, ahead.z), step = 0.5;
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
    this.turning.value = (this.turning.value + 0.61803) % 1;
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
        const roofs = this.town?.lay.roofs;
        if (!roofs || roof < 0 || roof * 3 >= roofs.length || on < 0.02 || n >= 500) continue;
        const x = roofs[roof * 3], y = roofs[roof * 3 + 1], z = roofs[roof * 3 + 2], size = Math.max(0.16, Math.hypot(x - eye.x, y - eye.y, z - eye.z) * 0.0021) * on;
        mesh.setMatrixAt(n++, m.makeScale(size, size, size).setPosition(x, y + 0.5, z));
      }
      mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
    };
  }
  go(view: View) { this.eye?.go(view); if (view === "ground") void this.refine(); this.told.view?.(view); }
  /** From where on the screen everything is seen now: 16 numbers that turn a place into a spot on it, then where the eye is. */
  get seen(): Float32Array { const { x, y, z } = this.camera.position; return Float32Array.of(...this.now.value.elements, x, y, z); }
  get roofs() { return this.town?.lay.roofs ?? new Float32Array(); }
  dispose() {
    if (this.gone) return;
    this.gone = true; this.round++;
    void this.renderer.setAnimationLoop(null);
    this.clear();
    for (const drop of this.drops) drop();
    for (const pass of this.passes) pass.dispose();
    for (const x of [...this.shapes.values(), ...this.stuffs.values(), this.above.masks, this.above.around, this.above.wide]) x?.dispose();
    for (const hand of this.hands) hand.end();
    this.pipeline?.dispose(); this.sheets.dispose();
    this.sun.shadow.dispose(); this.lamp.shadow.dispose(); this.sun.dispose(); this.lamp.dispose();
    this.renderer.dispose();
    // three remembers what it drew last until it draws again. So that no whole town hangs on that, the ties to it are cut.
    this.renderer.onDeviceLost = () => {};
    cut(this.scene);
    this.shapes.clear(); this.stuffs.clear(); this.drops = []; this.passes = []; this.pipeline = null; this.pass = null;
  }
}

/** Takes a tree of things apart, down to their shapes. */
function cut(root: THREE.Object3D) {
  const all: THREE.Object3D[] = [];
  root.traverse((one) => all.push(one));
  for (const one of all) { one.clear(); if ((one as THREE.Mesh).isMesh) (one as THREE.Mesh).geometry = new THREE.BufferGeometry(); }
}

/** The Kaaba, plain as on the map: a black cloth with a band. Cloth gives back almost nothing of the sun, so it is black in full light too, and it hangs in long soft folds. */
function kaaba(foot: number, drops: (() => void)[]): THREE.Group {
  const group = new THREE.Group(), box = (w: number, h: number, d: number, y: number, paint: [number, number, number], shine: number) => {
    const shape = new THREE.BoxGeometry(w * METRES, h * METRES, d * METRES).translate(0, (y + h / 2) * METRES, 0), stuff = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.9, metalness: 0, specularIntensity: shine }), P: N = T.positionGeometry, way: N = T.normalGeometry, side = T.step(0.5, way.x.abs()), along = T.mix(P.x, P.z, side), up = way.y.abs().lessThan(0.5), sway = T.sin(P.y.mul(0.32).add(along.mul(0.9))).mul(0.7);
    const fold = T.select(up, T.cos(along.mul(5.2).add(sway)).mul(0.1).add(T.cos(along.mul(12.7).sub(sway.mul(1.7))).mul(0.045)), 0), weave = T.mx_noise_float(T.vec3(along.mul(3), P.y.mul(3), side.mul(9))).mul(0.14).add(1);
    stuff.colorNode = T.vec4(T.vec3(...paint).mul(weave), 1);
    stuff.normalNode = T.transformNormalToView(T.normalize(way.add(T.mix(T.vec3(1, 0, 0), T.vec3(0, 0, 1), side).mul(fold))));
    stuff.shadowSide = THREE.FrontSide;
    const mesh = new THREE.Mesh(shape, stuff);
    mesh.castShadow = mesh.receiveShadow = true; mesh.layers.enable(FAR_SHADE); mesh.layers.enable(NEAR_SHADE);
    drops.push(() => { shape.dispose(); stuff.dispose(); }); group.add(mesh);
  };
  // It goes a little way into the ground, which is not quite level.
  box(0.075, 0.093, 0.066, -0.003, [0.0045, 0.0042, 0.0042], 0.12);
  box(0.0757, 0.007, 0.0667, 0.067, [0.36, 0.215, 0.05], 0.5);
  group.rotation.y = 0.75; group.position.y = foot;
  return group;
}
