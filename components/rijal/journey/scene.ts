import * as THREE from "three";
import { MapControls } from "three/examples/jsm/controls/MapControls.js";
import { ASSUMED_LIFE, sceneYears, type Journey, type Look, type World } from "@/lib/rijal/journey";
import { AIR, dice, Falling, Ground, Hour, NOISE, Realms, Flock, weatherAlong, type Realm, type Weather } from "./atmosphere";
import { CITIES, phaseOf } from "./cityplans";
import { Daylight, EARTH_PARTS, earthStuff, cloudStuff, closeOf, FAR, Film, loadClose, loadEarth, sheetOf, skyStuff, unevenness, type EarthSheet } from "./earth";
import { Painting } from "./painting";
import type { RealDive } from "./real/dive";
import { GIVING, Tiles } from "./tiles";
import { buildTown, clearTown, dress, loadPictures, readKit, type Pictures, type Kit, type Roofs } from "./towns";

export interface Lettering { text: string; at: [number, number]; size: number; sea: boolean; bend?: number; turn?: number }

/** Map pixels to the scene: the baked map is 4096 × 2560 and lies 160 × 100. */
const PX = 25.6, WIDE = 160, DEEP = 100;
const LIFT = 0.00028; // scene units per metre, about 18 times too tall so that mountains can be seen
const toX = (px: number) => px / PX - WIDE / 2;
const toZ = (py: number) => py / PX - DEEP / 2;

export interface Label { key: string; x: number; y: number; z: number; rank: number; far: boolean }
export interface Placed { key: string; left: number; top: number }

export interface SceneEvents {
  frame(labels: Placed[]): void;
  year(year: number): void;
  travel(km: number): void;
  town(id: string): void;
  /** He comes through a known town on the road, or has left it behind. */
  passing?(place: string | null): void;
  /** How far along the road he is, 0 to 1. */
  arriving?(t: number): void;
  /** The graphics card was taken away and is back, empty: the scene has to be built again. */
  restored?(): void;
  /** The town dived into is seen as a real place, from the air or from the ground; null when it is the paper one. */
  real?(view: "air" | "ground" | null): void;
  /** Even the smallest picture is too slow here. */
  tooSlow(): void;
  /** The real earth is too much here: the scene has to be built again as a painted sheet. */
  paper?(): void;
}

export interface Pin { id: string; seed: string }

interface Road { stop: number; line: Line | null; km: number; via: [number, string][]; weather: (t: number) => Weather }
interface Flight { from: Pose; to: Pose; start: number; length: number; road?: Road; years?: [number, number]; hours?: [number, number]; done: () => void }
interface Pose { target: THREE.Vector3; distance: number; angle: number; tilt: number }
interface Line { points: THREE.Vector3[]; along: number[]; total: number }

/** Lights shown at once in a town that is dived into. */
const MOST = 500;
const FAIR = 9.5;

/** What is told on the land itself, on the painted sheet and on the real earth alike: where he is, where something happened, mist and blown dust. WATER: how much of this spot is water. */
const MARKS = /* glsl */ `
  if (uGlow > 0.004) {
    float d = distance(vAt.xz, uLamp.xz), px = max(fwidth(d), 1e-5), size = uPool * 2.1;
    if (d < size * 1.2) {
      // Two rings, one behind the other, that open and are gone, as when ink is touched.
      float ink = 0.0;
      for (int i = 0; i < 2; i++) {
        float t = fract(uTime * 0.20 + float(i) * 0.5);
        ink += pen(d, t * size, px) * smoothstep(0.0, 0.16, t) * pow(1.0 - t, 1.3);
      }
      // And one that stays, finely divided like the edge of an instrument.
      float a = atan(vAt.z - uLamp.z, vAt.x - uLamp.x), r = uPool * 0.52, tick = abs(fract(a * 24.0 / 6.28318) - 0.5) * 2.0;
      float still = max(pen(d, r, px), smoothstep(0.80, 0.90, tick) * step(r, d) * step(d, r * 1.16) * 0.8);
      ink = clamp(ink * 0.85 + still * 0.9, 0.0, 1.0) * uRipple;
      c = mix(c, mix(vec3(0.17, 0.07, 0.03), vec3(1.0, 0.74, 0.38), uNight), ink);
    }
    c += mix(vec3(0.55, 0.26, 0.06), vec3(1.0, 0.62, 0.26), uNight) * exp(-pow(d / (uPool * 0.16), 2.0)) * uGlow * uRipple;
  }
  if (uEvent.w > 0.002) {
    // Two fine circles and the short strokes an engraver sets around a place that is spoken of.
    vec2 o = vAt.xz - uEvent.xz; float d = length(o), px = max(fwidth(d), 1e-5), r = uAway * 0.030 * (0.75 + 0.25 * uEvent.w);
    if (d < r * 2.2) {
      float a = atan(o.y, o.x), k = a * 32.0 / 6.28318, spoke = abs(fract(k) - 0.5) * 2.0, reach = r * (mod(floor(k), 4.0) == 0.0 ? 1.75 : 1.38);
      float ink = max(pen(d, r, px), pen(d, r * 0.84, px) * 0.7);
      ink = max(ink, smoothstep(0.76, 0.90, spoke) * step(r * 1.12, d) * step(d, mix(r * 1.12, reach, uEvent.w)) * 0.85);
      ink = max(ink, 1.0 - smoothstep(0.8, 1.8, d / max(px, r * 0.05)));
      c = mix(c, mix(vec3(0.16, 0.07, 0.04), vec3(0.95, 0.86, 0.68), uNight), ink * uEvent.w * 0.9);
    }
  }
  if (uWeather.w + uWeather.z > 0.01) {
    // Mist lies low and in banks; dust runs with the wind.
    float bank = banks(vAt.xz * 0.30 + vec2(uTime * 0.05, uTime * 0.02));
    float low = 1.0 - smoothstep(0.05, 0.55, vAt.y - uFocus.y);
    c = mix(c, mix(uSky, uLight, 0.45) * vec3(0.95, 0.98, 1.0), sort.w * low * smoothstep(0.36, 0.78, bank) * 0.72);
    vec2 w = mat2(0.92, -0.39, 0.39, 0.92) * vAt.xz;
    float run = noise(w * vec2(0.30, 1.9) - vec2(uTime * 0.75, 0.0)) * 0.6 + noise(w * vec2(0.8, 4.6) - vec2(uTime * 1.5, 0.0)) * 0.4;
    c = mix(c, vec3(0.74, 0.56, 0.37) * mix(uShade, uLight, 0.85), sort.z * (1.0 - WATER) * (0.16 + 0.46 * smoothstep(0.42, 0.78, run)));
  }`;

/** A road is walked at an even pace, but for the setting out and the arriving. */
const stride = (t: number) => { const a = 0.2, v = 1 / (1 - a); return t < a ? (v * t * t) / (2 * a) : t > 1 - a ? 1 - (v * (1 - t) ** 2) / (2 * a) : v * (t - a / 2); };
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Closer sheets of the land: left, top and size in map pixels, by name. */
type Near = Record<string, [number, number, number]>;

export interface Assets { ground: ImageBitmap; earth: EarthSheet | null; close: [ImageBitmap, ImageBitmap] | null; height: HTMLImageElement; near: Near; kit: Kit; roads: { lines: [number, number, number, number[]][] } }

function loadImage(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  return image.decode().then(() => image);
}

/** Read off the main thread, and upside down as WebGL wants it. */
async function loadSheet(src: string): Promise<ImageBitmap> {
  const file = await fetch(src);
  if (!file.ok) throw new Error(`${src} ${file.status}`);
  return createImageBitmap(await file.blob(), { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" });
}

/** `real`: the land as the real earth. The painted sheet then only says where water and green are. */
export async function loadAssets(small: boolean, real: boolean): Promise<Assets> {
  const [ground, earth, close, height, near, kit, roads] = await Promise.all([
    loadSheet(small && real ? "/rijal/world/real/small-sort.webp" : `/rijal/world/ground${small || real ? "-small" : ""}.webp`),
    real ? loadEarth(small ? "small" : "base") : null,
    real ? loadClose(small) : null,
    loadImage("/rijal/world/height.png"),
    fetch("/rijal/world/near.json").then((r) => (r.ok ? r.json() : {})),
    fetch("/rijal/world/kit.gz.bin").then((r) => { if (!r.ok || !r.body) throw new Error(`kit ${r.status}`); return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(); }).then(readKit),
    fetch("/rijal/world/roads.json").then((r) => { if (!r.ok) throw new Error(`roads ${r.status}`); return r.json(); }),
  ]);
  return { ground, earth, close, height, near, kit, roads };
}

export class JourneyScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(38, 1, 0.05, 700);
  private readonly controls: MapControls;
  private readonly gridX: number;
  private readonly gridZ: number;
  private readonly heights: Float32Array;
  private readonly spots = new Map<string, THREE.Vector3>();
  private readonly towns = new Map<string, THREE.Group>();
  /** The town asked for last. */
  private front = "";
  private readonly years: number[];
  private readonly lines: (Line | null)[];
  private readonly trail: (THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null)[];
  private readonly threads = new THREE.Group();
  private readonly fill = new THREE.HemisphereLight("#eef2f6", "#d9cdb8", 1.45);
  private readonly air = new Hour();
  private readonly painted: Ground;
  /** The light on the real earth; the painted sheet has its own. */
  private readonly light = new Daylight();
  private readonly realms = new Realms();
  private readonly borders = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[]>();
  private lands: Realm[] = [];
  private event = { on: 0, want: 0 };
  private readonly falling: Falling;
  /** Everything laid on the land, to follow it when a town needs level ground. */
  private readonly draped: THREE.BufferAttribute[] = [];
  private hour = FAIR;
  private rest = 0;
  private shaded = NaN;
  private setOut = false;
  private weathers = true;
  /** The pictures of plaster and leaves: asked for at the first dive, and never where the device is slow. */
  private pictures: Pictures | "coming" | null = null;
  private dressed = new Set<THREE.Group>();
  private recalling = false;
  /** Birds and materials. */
  private fine = true;
  private slowed = false;
  private readonly flock: Flock;
  /** Where he is, whatever is being looked at. */
  private readonly lamp = new THREE.Vector3();
  /** The size of the stage, measured only when it changes. */
  private size = { w: 0, h: 0 };
  private passed: string | null = null;
  private yearWanted: number | null = null;
  /** The town as a real place, on its own sheet over the map. While it covers the map, the map is not drawn. */
  private real: RealDive | null = null;
  /** Lets go of the real town that was kept for a second visit. */
  private forget: (() => void) | null = null;
  private covered = false;
  private dived: { place: string; town: THREE.Group; year: number; spots: Map<string, { slot: number; on: number; want: number }>; order: string[]; shown: Set<string>; points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> } | null = null;
  private readonly sun = new THREE.DirectionalLight("#ffefdc", 3.3);
  private readonly shared = {
    uYear: { value: 0 }, uTime: { value: 0 }, uFocus: { value: new THREE.Vector3() }, uReach: { value: 60 }, uPixels: { value: 1 }, uAway: { value: 60 },
    uWeather: { value: new THREE.Vector4(0, 0, 0, 0) }, uDived: { value: 0 }, uEvent: { value: new THREE.Vector4(0, 0, 0, 0) }, uReal: { value: 0 }, uLeaves: { value: 0 }, uFronds: { value: 0 }, uPlaster: { value: blank() as THREE.Texture }, uEarth: { value: blank() as THREE.Texture }, uUneven: { value: blank() as THREE.Texture }, uEarthly: { value: 0 }, uLeafy: { value: new THREE.Vector2(2, 3.2) }, ...this.realms.uniforms, ...this.air.uniforms, ...this.light.uniforms,
  };
  /** Two closer sheets at a time: where he is and where he is going. */
  private readonly sheets = [0, 1].map(() => ({ name: "", map: { value: blank() as THREE.Texture }, form: { value: blank() as THREE.Texture }, wet: { value: blank() as THREE.Texture }, box: { value: new THREE.Vector4(0, 0, 1, 1) }, on: { value: 0 }, want: 0 }));
  private readonly letters = new THREE.Group();
  private readonly rings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly picture = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
  private readonly drawing: Painting | Film;
  /** How much of the sheet has its colour. It is washed off and laid on again where the page goes from a map to a town. */
  private wet = { now: 0, want: 1, back: 0 };
  private labels: Label[] = [];
  private flight: Flight | null = null;
  private drift = true;
  private inset = { bottom: 0, side: 0 };
  private head = 0;
  /** What the camera has moved over for so far, on its way to `inset`. */
  private held = { bottom: 0, side: 0, head: 0 };
  /** How far down the middle has gone to come out from behind the bar. */
  private sunk = 0;
  private easing = 0;
  /** How much of the foot of the picture lies under paper and is not drawn, and since when that is so. */
  private under = { rows: 0, since: 0 };
  private frameId = 0;
  private last = 0;
  /** Frames still owed when nothing moves by itself. */
  private owed = 3;
  private pace = { frames: -8, spent: 0, long: 0, lost: 0 };
  private sharpness: number;
  private lastYear = NaN;
  private gone = false;
  private down: { x: number; y: number } | null = null;
  private readonly observer: ResizeObserver;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly assets: Assets,
    private readonly journey: Journey,
    private readonly world: World,
    private readonly events: SceneEvents,
    private readonly options: { small: boolean; still: boolean; rtl: boolean; letters: Lettering[]; font: string; /** The year at each stop, where the stops are not one life in order. */ years?: number[] },
  ) {
    // The browser's own smoothing drops whole objects from some frames on NVIDIA's OpenGL
    // driver, so the picture is drawn into a smoothed target of ours and copied across.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.sharpness = Math.min(window.devicePixelRatio, !options.small ? 2 : assets.earth ? 1.5 : 1.75);
    this.renderer.setPixelRatio(this.sharpness);
    if (assets.earth) { this.shared.uUneven.value.dispose(); this.shared.uUneven.value = unevenness(); this.shared.uEarthly.value = 1; this.shared.uLeafy.value.set(6, 9); }
    this.drawing = assets.earth ? new Film(this.picture, this.shared.uUneven.value, options.small) : new Painting(this.picture, options.small, this.wake);
    if (options.still) this.wet.now = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.gridX = options.small ? 512 : 1120;
    this.gridZ = this.gridX * 0.625;
    this.heights = new Float32Array((this.gridX + 1) * (this.gridZ + 1));
    this.scene.background = this.air.uniforms.uSky.value;
    this.years = options.years ?? sceneYears(journey.stops, journey.born, journey.died);

    this.readHeights(assets.height);
    for (const place of world.places) this.spots.set(place.id, this.on(toX(place.at[0]), toZ(place.at[1])));
    this.painted = new Ground(assets.ground);
    for (const id of new Set(journey.stops.map((stop) => stop.place))) this.level(id);
    if (assets.earth) assets.ground.close();
    this.addGround(assets.earth ?? assets.ground);
    this.addRoads(assets.roads);
    this.addLives();
    this.addLetters();
    this.addClouds();
    this.lines = journey.stops.map((stop) => (stop.leg && stop.leg.line.length > 3 ? this.drape(stop.leg.line) : null));
    this.trail = this.lines.map((line, i) => (line ? this.ribbon(line, "#cf4326", 0, journey.stops[i].leg!.how === "sea" ? "sea" : journey.stops[i].leg!.guess ? "guess" : "road") : null));
    this.falling = new Falling(this.shared, options.small);
    this.flock = new Flock(this.shared);
    this.scene.add(this.falling.group, this.flock.birds);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(options.small ? 1024 : 2048);
    Object.assign(this.sun.shadow.camera, { left: -1.3, right: 1.3, top: 1.3, bottom: -1.3, near: 0.1, far: 8 });
    this.sun.shadow.bias = -0.0012;
    this.sun.shadow.normalBias = 0.004;
    this.scene.add(this.sun, this.sun.target, this.fill, this.threads);

    this.rings = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#1f7f88", transparent: true, depthTest: false }));
    this.rings.visible = false;
    this.rings.renderOrder = 8;
    this.scene.add(this.rings);

    this.controls = new MapControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.09, minDistance: 2.2, maxDistance: 400, maxPolarAngle: assets.earth ? 1.36 : 1.25, zoomToCursor: true });
    this.controls.addEventListener("start", this.onTouch);
    this.controls.addEventListener("change", this.wake);
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("webglcontextrestored", this.onRestored);
    this.observer = new ResizeObserver(([{ contentRect }]) => { this.size = { w: contentRect.width, h: contentRect.height }; this.resize(); });
    this.observer.observe(canvas.parentElement!);
    this.size = { w: canvas.parentElement!.clientWidth, h: canvas.parentElement!.clientHeight };
    this.resize();
    this.turn(this.years[0]);
    this.pose(this.overview());
    this.arrive(0, false);
    // Everything is made ready now, so that the first road does not stumble.
    this.renderer.compile(this.scene, this.camera);
    this.falling.show(null);
    this.frameId = requestAnimationFrame(this.tick);
  }

  dispose() {
    this.gone = true;
    this.real?.dispose();
    this.forget?.();
    for (const { map, form, wet } of this.sheets) for (const { value } of [map, form, wet]) value.dispose();
    for (const map of this.land) map.dispose();
    this.shared.uUneven.value.dispose();
    cancelAnimationFrame(this.frameId);
    cancelAnimationFrame(this.easing);
    this.observer.disconnect();
    this.controls.dispose();
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.canvas.removeEventListener("pointerup", this.onUp);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    delete this.canvas.parentElement?.dataset.hour;
    this.heightMap.dispose();
    this.realms.dispose();
    this.shared.uPlaster.value.dispose();
    this.shared.uEarth.value.dispose();
    if (this.pictures && this.pictures !== "coming") for (const map of Object.values(this.pictures) as THREE.Texture[]) map.dispose();
    this.sun.dispose();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
      for (const m of [mesh.material ?? []].flat()) { (m as THREE.MeshBasicMaterial).map?.dispose(); (m as THREE.ShaderMaterial).uniforms?.uMap?.value.dispose(); m.dispose(); }
    });
    this.picture.dispose();
    this.picture.depthTexture?.dispose();
    this.drawing.dispose();
    // The next scene gets the same canvas, and a renderer takes for granted that these are off.
    const gl = this.renderer.getContext(); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.renderer.dispose();
    // The picture's memory goes now, and not whenever the browser tidies up.
    this.canvas.width = this.canvas.height = 1;
  }

  // ---- what the page may ask for

  /** How far down the bar at the top of a narrow page reaches: no name goes under it. */
  setHead(rows: number) { if (this.head !== rows) { this.head = rows; this.makeWay(); } }

  /** `under`: of the height, what nobody can see. */
  setInset(bottom: number, side: number, under = 0) {
    if (this.under.rows !== under) { this.under = { rows: under, since: performance.now() }; this.wake(); }
    if (this.inset.bottom === bottom && this.inset.side === side) return;
    this.inset = { bottom, side };
    this.real?.setInset(bottom, this.options.rtl ? -side : side);
    this.makeWay();
    // Before he sets out the whole world should fit beside the panel, whatever its size.
    if (!this.setOut && !this.flight) this.pose(this.overview());
  }

  /** The land makes way for what lies over it. */
  private makeWay() {
    const { inset: { bottom, side }, head } = this;
    cancelAnimationFrame(this.easing);
    if (!this.setOut || this.options.still) { this.held = { bottom, side, head }; this.aside(); } else {
      const old = { ...this.held }, start = performance.now();
      const step = () => {
        if (this.gone) return;
        const e = ease(Math.min(1, (performance.now() - start) / 700));
        this.held = { bottom: THREE.MathUtils.lerp(old.bottom, bottom, e), side: THREE.MathUtils.lerp(old.side, side, e), head: THREE.MathUtils.lerp(old.head, head, e) };
        this.aside();
        this.wake();
        if (e < 1) this.easing = requestAnimationFrame(step);
      };
      step();
    }
    this.wake();
  }

  setLabels(labels: { key: string; place: string; rank: number; far?: boolean; rise?: number; turn?: number }[]) {
    this.wake();
    this.labels = labels.flatMap(({ key, place, rank, far = false, rise = 0, turn }) => {
      const at = this.spots.get(place);
      if (!at) return [];
      const aside = turn === undefined ? 0 : 0.5;
      return [{ key, rank, far, x: at.x + Math.cos(turn ?? 0) * aside, y: at.y + rise, z: at.z + Math.sin(turn ?? 0) * aside }];
    });
  }

  /** The whole world he moved in. */
  showWorld(done = () => {}) {
    this.leave();
    this.fly(this.overview(), 2600, done);
  }

  /** The angle nearest to the wanted one that leaves land, and not dark water, behind the words beside a town. */
  private overLand(at: THREE.Vector3, wanted: number) {
    if (this.canvas.clientWidth < 900) return wanted;
    const side = this.options.rtl ? 1 : -1;
    const water = (angle: number) => {
      let wet = 0;
      for (let u = 1.6; u < 5; u += 0.6) for (let v = -1; v < 3; v += 0.7) {
        const x = at.x + Math.cos(angle) * u * side - Math.sin(angle) * v, z = at.z - Math.sin(angle) * u * side - Math.cos(angle) * v;
        if (this.heightAt(x, z) < 1e-4) wet++;
      }
      return wet;
    };
    let best = wanted, least = water(wanted);
    for (const turn of [0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, 3]) { const wet = water(wanted + turn); if (wet < least - 3) { best = wanted + turn; least = wet; } }
    return best;
  }

  /** Travels the road when it is the next one, and flies straight there otherwise. */
  goTo(stop: number, byRoad: boolean, done: () => void) {
    const place = this.journey.stops[stop].place;
    const at = this.spots.get(place)!;
    this.recall(false);
    const leg = this.journey.stops[stop].leg, line = byRoad ? this.lines[stop] : null, km = leg?.km ?? 0;
    this.leave();
    this.link(null);
    this.nearer(place);
    // Where he only stays, the town changes when the years have passed.
    if (!byRoad || !leg || leg.line.length || !this.towns.has(place)) this.build(place, this.lookOf(place), this.years[stop]);
    this.setOut = true;
    this.controls.maxDistance = 230;
    const to: Pose = { target: at.clone(), distance: this.close(this.lookOf(place)), angle: this.overLand(at, 0.5 + stop * 0.7), tilt: this.low };
    const from = this.now();
    // The short way round.
    to.angle = from.angle + ((((to.angle - from.angle) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    if (byRoad && !this.options.still) to.angle = from.angle + Math.max(-1.1, Math.min(1.1, this.overLand(at, from.angle + Math.max(-0.7, Math.min(0.7, to.angle - from.angle))) - from.angle));
    this.trail.forEach((ribbon, i) => { if (ribbon) ribbon.material.uniforms.uHead.value = i < stop || (i === stop && !line) ? 1e6 : 0; });
    const land = () => { this.arrive(stop, true); done(); };
    if (!byRoad || !leg) {
      this.lamp.copy(at);
      this.fly(to, 2400, land, { years: [this.shared.uYear.value, this.years[stop]] });
      return;
    }
    // A day and a night on the road, and two on the longest. Where he stays, the years turn over the town.
    const nights = km > 1500 && line ? 2 : 1, length = !line ? 6000 : nights > 1 ? Math.min(16500, 12500 + km * 0.7) : Math.min(11500, 7000 + km * 3);
    this.fly(to, length, land, {
      road: { stop, line, km, via: line ? (leg.via ?? []) : [], weather: line ? this.weather(line, `${this.journey.id}:${stop}`) : () => [0, 0, 0, 0] },
      years: [this.years[stop - 1], this.years[stop]], hours: [this.hour, nights * 24 + FAIR],
    });
  }

  /** Brings a journey that is under way to its end within a moment. */
  hurry() {
    if (!this.flight) return;
    const clock = performance.now(), done = Math.min(1, (clock - this.flight.start) / this.flight.length), left = Math.min(900, (1 - done) * this.flight.length);
    if (done >= 1) return;
    this.flight.length = left / (1 - done);
    this.flight.start = clock - done * this.flight.length;
  }

  /** Down among the houses of a town. Everyone in `pins` gets a light on a roof, and a label `d:<id>` where there is room. */
  dive(place: string, pins: Pin[], done: () => void = () => {}) {
    const at = this.spots.get(place);
    if (!at) return done();
    const year = this.dived?.year ?? this.shared.uYear.value, from0 = this.now().distance;
    this.leave();
    this.link(null);
    this.mark(null);
    this.level(place);
    this.nearer(place);
    const look = this.lookOf(place), town = this.build(place, look, year);
    this.shine(place);
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(MOST * 3), 3)).setAttribute("on", new THREE.BufferAttribute(new Float32Array(MOST), 1));
    geometry.setDrawRange(0, 0);
    const points = new THREE.Points(geometry, this.lampStuff());
    points.frustumCulled = false;
    points.renderOrder = 5;
    town.add(points);
    this.recall(false);
    void this.enter(place, look, year, from0 > 12 ? 3000 : 2300);
    void this.furnish(town);
    this.dived = { place, town, year, spots: new Map(), order: [], shown: new Set(), points };
    this.pins(pins);
    this.drift = false;
    const from = this.now(), { width, height } = this.view();
    const distance = (look === "village" ? 0.72 : look === "makka" ? 1.75 : 1.35) * Math.max(1, Math.min(1.45, 0.95 / (width / height)));
    this.controls.minDistance = 0.55;
    this.wash(from.distance > 12 ? 2500 : 1700);
    this.fly({ target: at.clone().setY(at.y + 0.05), distance, angle: from.angle + 0.95, tilt: look === "makka" ? 1.0 : 1.13 }, from.distance > 12 ? 4200 : 3400, () => {
      this.controls.maxDistance = Math.max(3.2, distance * 1.4);
      this.drift = !this.options.still;
      if (!this.options.still) this.flock.release(at, look === "village" ? 0.4 : 0.62, `${this.journey.id}:${place}`, 0.6);
      done();
    });
  }

  /** The same town as a real place, where the device can: it is fetched while the camera comes down, and shows through the wash. */
  private async enter(place: string, look: Look, year: number, wait: number) {
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData, stage = this.canvas.parentElement;
    if (this.options.small || this.options.still || saving || !stage) return;
    // The sheet stays bare until the real town comes through it.
    const at = this.spots.get(place)!, province = this.world.places.find((p) => p.id === place)?.province ?? "", colour = () => { if (this.wet.back) this.wet.back = performance.now(); };
    this.wet.back = performance.now() + 9000;
    try {
      const { RealDive, forget } = await import("./real/dive");
      if (this.gone || this.dived?.place !== place || this.real) return;
      if (!RealDive.able) return colour();
      this.forget = forget;
      const real = this.real = new RealDive(stage, this.canvas.nextElementSibling, {
        view: (view) => this.events.real?.(view),
        covers: (on) => { this.covered = on; if (on) colour(); this.wake(); },
        frame: () => { if (this.dived && this.real === real) { this.tendReal(real); if (this.covered) this.events.frame(this.placePins(new THREE.Vector3(), this.size.w, this.size.h, this.view(), this.options.rtl ? 0 : this.inset.side)); } },
      });
      real.setInset(this.inset.bottom, this.options.rtl ? -this.inset.side : this.inset.side);
      const there = await real.enter({ place, year, province, look: look === "village" ? "village" : look === "open" ? "open" : "town", dry: (x, z) => this.painted.at((at.x + x) / WIDE + 0.5, (at.z + z) / DEEP + 0.5).water < 0.5 }, wait);
      if (!there) colour();
      if (!there && this.real === real) { real.dispose(); this.real = null; }
    } catch (error) {
      console.warn("[journey] real", error);
      colour();
      this.real?.dispose(); this.real = null; this.covered = false;
      this.events.real?.(null);
    }
  }
  /** The lamps of the paper town, on the roofs of the real one. */
  private tendReal(real: RealDive) {
    const { spots, town } = this.dived!, many = this.roofs(town).length, lit: [number, number][] = [];
    for (const spot of spots.values()) lit.push([real.roof(spot.slot, many), spot.on]);
    real.lamps(lit);
  }
  /** From the air to the ground at the edge of the town, or back. */
  look(view: "air" | "ground") { this.real?.go(view); }

  /** Plaster, earth and leaves for a town, brought in while the camera comes down. */
  private async furnish(town: THREE.Group) {
    const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData, idle = () => new Promise((then) => requestAnimationFrame(then));
    if (!this.fine || saving || this.pictures === "coming") return;
    if (!this.pictures) {
      this.pictures = "coming";
      const pictures = await loadPictures(this.options.small).catch(() => null);
      if (this.gone) { if (pictures) for (const map of Object.values(pictures) as THREE.Texture[]) (map.image as ImageBitmap).close(); return; }
      this.pictures = pictures;
      if (!pictures) return;
      // One to a frame, so that none is missed.
      for (const map of Object.values(pictures) as THREE.Texture[]) { await idle(); if (this.gone) return; this.renderer.initTexture(map); (map.image as ImageBitmap).close(); }
      this.shared.uFronds.value = pictures.palm ? 1 : 0;
      this.shared.uPlaster.value.dispose();
      this.shared.uEarth.value.dispose();
      this.shared.uPlaster.value = pictures.plaster;
      this.shared.uEarth.value = pictures.earth;
    }
    const now = this.dived?.town ?? this.towns.get(this.front) ?? town;
    if (this.dressed.has(now)) return;
    this.dressed.add(now);
    for (const mesh of dress(now, this.pictures as Pictures, this.shared)) {
      await this.renderer.compileAsync(mesh, this.camera, this.scene).catch(() => {});
      if (this.gone) { (mesh as THREE.InstancedMesh).geometry.dispose(); return; }
      now.add(mesh);
    }
    this.wake();
  }

  /** While the memory is tried, nothing on the map may say where he is or which way he went. */
  recall(on: boolean) {
    this.recalling = on;
    this.trail.forEach((ribbon) => { if (ribbon) ribbon.visible = !on; });
    this.wake();
  }

  /** Who is shown while dived. A person keeps the same roof. */
  pins(pins: Pin[]) {
    const dived = this.dived;
    if (!dived) return;
    this.wake();
    const roofs = this.roofs(dived.town), spots = dived.spots, some = pins.slice(0, MOST), now = new Set(some.map((pin) => pin.id));
    for (const [id, spot] of spots) spot.want = now.has(id) ? 1 : 0;
    const taken = [...spots.values()].filter((spot) => spot.want).map((spot) => roofs[spot.slot]);
    for (const { id, seed } of some) {
      if (spots.has(id)) continue;
      // Of a few roofs drawn by his own dice, the one with most room about it.
      const roll = dice(`${seed}:${id}`);
      let slot = 0, room = -1;
      for (let i = 0; i < 7; i++) {
        const k = Math.floor(roll() * roofs.length), near = taken.reduce((least, roof) => Math.min(least, Math.hypot(roof[0] - roofs[k][0], roof[2] - roofs[k][2])), 9);
        if (near > room) { room = near; slot = k; }
      }
      spots.set(id, { slot, on: 0, want: 1 });
      taken.push(roofs[slot]);
    }
    dived.order = some.map((pin) => pin.id);
  }

  /** The colour is washed off the sheet, and laid on again this much later. */
  private wash(after: number) {
    if (this.options.still) return;
    this.wet.want = 0;
    this.wet.back = performance.now() + after;
  }

  /** Back up to the whole town. */
  surface(done: () => void = () => {}) {
    if (!this.dived) return done();
    const { place, year } = this.dived, at = this.spots.get(place)!, from = this.now();
    this.leave();
    this.wash(1100);
    this.fly({ target: at.clone(), distance: this.close(this.lookOf(place)), angle: from.angle - 0.5, tilt: this.low }, 2200, () => { this.drift = !this.options.still; done(); }, { years: [this.shared.uYear.value, year] });
  }

  /** The lights of the land follow this year. Not told back through `year`: the page already knows. */
  setYear(year: number) {
    this.wake();
    this.yearWanted = year;
  }

  private unthread() {
    for (const child of [...this.threads.children] as THREE.Mesh[]) {
      this.threads.remove(child);
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
  }

  private thread(a: THREE.Vector3, b: THREE.Vector3) {
    const top = a.clone().add(b).multiplyScalar(0.5);
    top.y += a.distanceTo(b) * 0.32;
    this.threads.add(this.ribbon(measure(new THREE.QuadraticBezierCurve3(a, top, b).getPoints(60)), "#1f7f88", 1e6));
  }

  /** One thread from place to place. The camera looks at the last of it, or at all of it through a disc of this size. */
  chain(places: string[], disc = 0) {
    this.leave();
    this.unthread();
    const spots = places.flatMap((id) => this.spots.get(id) ?? []);
    spots.slice(1).forEach((b, i) => { if (spots[i].distanceTo(b) >= 0.4) this.thread(spots[i], b); });
    const [a, b] = spots.slice(-2);
    if (disc || !b) return this.fly(this.overview(disc), 2600);
    // Both ends in sight, on a wide screen and on an upright one, with room for their names.
    const { width, height, full } = this.view(), half = Math.tan((this.camera.fov * Math.PI) / 360) * (height / full);
    const distance = Math.max(16, (Math.max((Math.abs(a.x - b.x) * height) / width, Math.abs(a.z - b.z)) / 2 / half) * 1.55);
    this.fly({ ...this.now(), target: a.clone().add(b).multiplyScalar(0.5), distance, angle: 0, tilt: 0.5 }, 2400);
  }

  /** Threads from the present town to every other town a person is recorded in. */
  link(towns: { from: string; to: string[] } | null) {
    this.unthread();
    if (!towns) return;
    const a = this.spots.get(towns.from);
    let furthest = 0;
    for (const id of towns.to) {
      const b = this.spots.get(id);
      if (!a || !b || a.distanceTo(b) < 0.4) continue;
      furthest = Math.max(furthest, a.distanceTo(b));
      this.thread(a, b);
    }
    if (!a || !furthest) return;
    this.leave();
    this.fly({ ...this.now(), target: a.clone(), distance: Math.min(60, Math.max(7, furthest * 1.9)), tilt: 0.85 }, 1900);
  }

  mark(place: string | null, right = true) {
    this.wake();
    const at = place ? this.spots.get(place) : undefined;
    this.rings.visible = Boolean(at);
    if (!at) return;
    this.rings.position.copy(at).setY(at.y + 0.1);
    this.rings.material.color.set(right ? "#1f7f88" : "#cf4326");
  }

  zoom(by: number) {
    if (this.real?.shown) return this.real.zoom(by);
    const pose = this.now();
    this.drift = false;
    this.fly({ ...pose, distance: THREE.MathUtils.clamp(pose.distance * by, this.controls.minDistance * 1.05, this.controls.maxDistance) }, 380);
  }

  /** The lands of each age. Drawn only once they are asked for. */
  setRealms(realms: Realm[]) {
    for (const mesh of [...this.borders.values()].flat()) { this.scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); }
    this.borders.clear();
    this.lands = realms;
    this.realms.set(realms);
    this.wake();
  }

  showRealms(on: boolean) {
    this.realms.on = on;
    this.wake();
  }

  /** An engraved ring where something happened. The camera draws back only if the place is out of sight. */
  showEvent(at: [number, number] | null) {
    this.wake();
    this.event.want = at ? 1 : 0;
    if (!at) return;
    const spot = this.on(toX(at[0]), toZ(at[1])), { uEvent } = this.shared;
    uEvent.value.set(spot.x, spot.y, spot.z, this.options.still ? 1 : 0);
    this.event.on = this.options.still ? 1 : 0;
    if (this.flight || this.dived) return;
    const { w, h } = this.size, view = this.view(), p = spot.clone().project(this.camera), left = (p.x * 0.5 + 0.5) * w - (this.options.rtl ? 0 : this.inset.side), top = (0.5 - p.y * 0.5) * h;
    if (p.z < 1 && left > 40 && left < view.width - 40 && top > 110 && top < view.height - 30) return;
    const here = this.setOut ? this.lamp : this.controls.target, apart = here.distanceTo(spot), half = Math.tan((this.camera.fov * Math.PI) / 360) * (view.height / view.full) * Math.min(1, view.width / view.height);
    this.drift = false;
    this.fly({ ...this.now(), target: here.clone().add(spot).multiplyScalar(0.5).setY(0), distance: THREE.MathUtils.clamp((apart * 0.68) / half, 9, 200), tilt: 0.7 }, 2200);
  }

  private tendLands(step: number) {
    const { still } = this.options, u = this.shared.uEvent.value;
    if (this.event.on !== this.event.want) { this.event.on = still ? this.event.want : THREE.MathUtils.clamp(this.event.on + Math.sign(this.event.want - this.event.on) * step * 1.1, 0, 1); this.wake(); }
    u.w = this.event.on;
    if (this.realms.tend(this.shared.uYear.value, step, still)) this.wake();
    const shown = this.shared.uRealms.value;
    for (const realm of this.lands) {
      const on = shown > 0 && this.realms.active.has(realm.id);
      let edges = this.borders.get(realm.id);
      if (!edges) {
        if (!on) continue;
        edges = realm.rings.filter((ring) => ring.length > 2).map((ring) => this.ribbon(this.drape([...ring, ring[0]].flat()), this.realms.tint(realm), 1e6, "realm"));
        for (const edge of edges) edge.renderOrder = 3;
        this.borders.set(realm.id, edges);
      }
      for (const edge of edges) {
        const { uniforms } = edge.material;
        const want = on ? shown : 0;
        uniforms.uShow.value = still ? want : want > uniforms.uShow.value ? Math.min(want, uniforms.uShow.value + step * 1.1) : Math.max(want, uniforms.uShow.value - step * 1.1);
        if (uniforms.uShow.value !== want) this.wake();
        edge.visible = uniforms.uShow.value > 0.002;
      }
    }
  }

  // ---- the land

  /** The heights once more, for the shader to throw the shadows of the hour. */
  private readonly heightMap = new THREE.DataTexture(new Uint16Array(1), 1, 1, THREE.RedFormat, THREE.HalfFloatType);

  private readHeights(image: HTMLImageElement) {
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ink = canvas.getContext("2d", { willReadFrequently: true })!;
    ink.drawImage(image, 0, 0);
    const { data } = ink.getImageData(0, 0, image.width, image.height);
    const { width, height } = image, half = new Uint16Array(width * height), tall = new Float32Array(width * height), unit = (6000 * LIFT) / 65535;
    for (let k = 0; k < tall.length; k++) { tall[k] = ((data[k * 4] << 8) + data[k * 4 + 1]) * unit; half[k] = THREE.DataUtils.toHalfFloat(tall[k]); }
    this.heightMap.image = { data: half, width, height };
    this.heightMap.minFilter = this.heightMap.magFilter = THREE.LinearFilter;
    this.heightMap.needsUpdate = true;
    for (let j = 0; j <= this.gridZ; j++) {
      const v = Math.min(height - 1.001, Math.max(0, (j / this.gridZ) * height - 0.5)), y = Math.floor(v), b = v - y;
      for (let i = 0; i <= this.gridX; i++) {
        const u = Math.min(width - 1.001, Math.max(0, (i / this.gridX) * width - 0.5)), x = Math.floor(u), a = u - x, k = y * width + x;
        this.heights[j * (this.gridX + 1) + i] = (tall[k] * (1 - a) + tall[k + 1] * a) * (1 - b) + (tall[k + width] * (1 - a) + tall[k + width + 1] * a) * b;
      }
    }
  }

  private heightAt(x: number, z: number): number {
    const u = Math.min(this.gridX - 0.001, Math.max(0, (x / WIDE + 0.5) * this.gridX));
    const v = Math.min(this.gridZ - 0.001, Math.max(0, (z / DEEP + 0.5) * this.gridZ));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, row = this.gridX + 1;
    const h = this.heights, k = j * row + i;
    return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + row] * (1 - a) + h[k + row + 1] * a) * b;
  }

  private on = (x: number, z: number, rise = 0) => new THREE.Vector3(x, this.heightAt(x, z) + rise, z);

  private readonly even = new Set<string>();

  /** A model town needs level ground, so the land around it is eased flat, with all that lies on it. */
  private level(id: string) {
    if (this.even.has(id)) return;
    this.even.add(id);
    const at = this.spots.get(id)!, row = this.gridX + 1, cellX = WIDE / this.gridX, cellZ = DEEP / this.gridZ, reach = 2.1 + cellX;
    const near: [THREE.BufferAttribute, number, number][] = [];
    for (const line of this.draped) for (let i = 0; i < line.count; i++) if (Math.abs(line.getX(i) - at.x) < reach && Math.abs(line.getZ(i) - at.z) < reach) near.push([line, i, this.heightAt(line.getX(i), line.getZ(i))]);
    const i0 = Math.max(0, Math.floor((at.x + WIDE / 2 - reach) / cellX)), i1 = Math.min(this.gridX, Math.ceil((at.x + WIDE / 2 + reach) / cellX));
    const j0 = Math.max(0, Math.floor((at.z + DEEP / 2 - reach) / cellZ)), j1 = Math.min(this.gridZ, Math.ceil((at.z + DEEP / 2 + reach) / cellZ));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const far = Math.hypot(i * cellX - WIDE / 2 - at.x, j * cellZ - DEEP / 2 - at.z);
      if (far <= 2.1) this.heights[j * row + i] += (at.y - this.heights[j * row + i]) * (1 - THREE.MathUtils.smoothstep(far, 0.95, 2.1));
    }
    const moved = new Set<THREE.BufferAttribute>();
    for (const [line, i, was] of near) { line.setY(i, line.getY(i) + this.heightAt(line.getX(i), line.getZ(i)) - was); moved.add(line); }
    for (const line of moved) line.needsUpdate = true;
    for (const spot of this.spots.values()) spot.y = this.heightAt(spot.x, spot.z);
    for (const [place, town] of this.towns) town.position.y = this.spots.get(place)!.y + 0.004;
  }

  /** The weather of the land under a road. */
  private weather(line: Line, seed: string) {
    const look = (x: number, z: number) => this.painted.at(x / WIDE + 0.5, z / DEEP + 0.5);
    return weatherAlong(seed, (t) => {
      const { x, z } = pointAt(line, line.total * t), { water, green } = look(x, z);
      let coast = 0, grown = green;
      for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, there = look(x + Math.cos(a) * 1.1, z + Math.sin(a) * 1.1); coast += there.water / 5; grown += there.green; }
      return { metres: this.heightAt(x, z) / LIFT, water, green: Math.min(1, grown / 6), coast: Math.min(1, coast) };
    });
  }

  /** Once the graphics card has it, the copy in memory is let go: 160 MB for the large map. */
  private painting(image: ImageBitmap): THREE.Texture {
    const map = new THREE.Texture(image);
    map.colorSpace = THREE.SRGBColorSpace;
    map.flipY = false;
    map.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    map.onUpdate = () => image.close();
    map.needsUpdate = true;
    return map;
  }

  private land: THREE.Texture[] = [];
  /** The land of a phone is laid in tiles. */
  private tiles?: Tiles;

  private addGround(image: ImageBitmap | EarthSheet) {
    const lay = (stuff: THREE.Material) => {
      if (this.options.small) {
        this.tiles = new Tiles(WIDE, DEEP, this.gridX, this.gridZ, this.heights, stuff);
        this.draped.push(...this.tiles.positions);
        this.scene.add(this.tiles.group);
        return;
      }
      const geometry = new THREE.PlaneGeometry(WIDE, DEEP, this.gridX, this.gridZ).rotateX(-Math.PI / 2), position = geometry.attributes.position;
      for (let i = 0; i < position.count; i++) position.setY(i, this.heights[i]);
      geometry.deleteAttribute("normal");
      this.draped.push(position as THREE.BufferAttribute);
      geometry.computeBoundingSphere();
      this.scene.add(new THREE.Mesh(geometry, stuff));
    };
    if ("land" in image) {
      const sharp = Math.min(16, this.renderer.capabilities.getMaxAnisotropy()), [land, form, wet, ...close] = this.land = [...EARTH_PARTS.map((part) => sheetOf(image[part], part, sharp)), ...this.assets.close!.map((one, i) => closeOf(one, !i, sharp))];
      lay(earthStuff(this.shared, { close, land: { value: land }, form: { value: form }, wet: { value: wet }, near: this.sheets.map(({ map, ...rest }) => ({ ...rest, land: map })) }, this.heightMap, AIR, MARKS, LIFT, this.options.small));
      return;
    }
    const map = this.painting(image);
    lay(new THREE.ShaderMaterial({
      uniforms: {
        ...this.shared, uMap: { value: map }, uHeights: { value: this.heightMap },
        uNearA: this.sheets[0].map, uBoxA: this.sheets[0].box, uOnA: this.sheets[0].on, uNearB: this.sheets[1].map, uBoxB: this.sheets[1].box, uOnB: this.sheets[1].on,
      },
      defines: { CAST: this.options.small ? 5 : 9 },
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vAt;
        ${this.options.small ? GIVING : ""}
        void main() { vUv = uv; vAt = position; gl_Position = ${this.options.small ? "giving(position)" : "projectionMatrix * modelViewMatrix * vec4(position, 1.0)"}; }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap, uNearA, uNearB; uniform vec4 uBoxA, uBoxB; uniform float uOnA, uOnB;
        uniform sampler2D uHeights, uRealmA, uRealmB; uniform vec4 uWeather, uEvent; uniform float uRealmMix, uRealms;
        uniform vec3 uSky, uFocus; uniform float uTime, uReach, uAway, uRelief, uRipple;
        varying vec2 vUv; varying vec3 vAt;
        ${NOISE}
        ${AIR}
        float tall(vec2 p) { return texture2D(uHeights, p / vec2(160.0, 100.0) + 0.5).r; }
        /* The map is painted in one steady light. The hour's own light is laid over it. */
        float sunlit(vec2 p) {
          float e = 0.17, here = tall(p) + 0.015, shut = 0.0;
          vec3 n = normalize(vec3(tall(p - vec2(e, 0.0)) - tall(p + vec2(e, 0.0)), 2.0 * e, tall(p - vec2(0.0, e)) - tall(p + vec2(0.0, e))));
          float flatly = length(uSun.xz), climb = uSun.y / flatly; vec2 way = uSun.xz / flatly;
          for (int i = 1; i <= CAST; i++) {
            float d = 3.6 * pow(float(i) / float(CAST), 1.7);
            shut = max(shut, smoothstep(0.0, 0.10 + d * 0.06, tall(p + way * d) - here - d * climb));
          }
          return clamp(0.76 + (dot(n, uSun) - uSun.y) * 1.7, 0.0, 1.0) * (1.0 - 0.85 * shut);
        }
        /* A line as thin as a pen makes it, however near. */
        float pen(float d, float r, float px) { return 1.0 - smoothstep(0.5, 1.5, abs(d - r) / px); }
        vec3 closer(vec3 c, sampler2D map, vec4 box, float on) {
          vec2 p = (vAt.xz - box.xy) / box.zw;
          vec2 e = min(p, 1.0 - p);
          float a = on * smoothstep(0.0, 0.16, min(e.x, e.y) + (noise(vAt.xz * 1.4) - 0.5) * 0.05);
          return a > 0.0 ? mix(c, texture2D(map, vec2(p.x, 1.0 - p.y)).rgb, a) : c;
        }
        void main() {
          vec3 c = texture2D(uMap, vUv).rgb;
          c = closer(c, uNearA, uBoxA, uOnA);
          c = closer(c, uNearB, uBoxB, uOnB);
          float water = smoothstep(0.02, 0.09, c.b - c.r);
          if (uRealms > 0.002) {
            vec2 q = vAt.xz / vec2(160.0, 100.0) + 0.5;
            vec4 wash = mix(texture2D(uRealmA, q), texture2D(uRealmB, q), uRealmMix);
            c = mix(c, c * (wash.rgb / max(wash.a, 0.01)) * 1.9, wash.a * uRealms * 0.30 * (1.0 - water));
          }
          float eye = distance(cameraPosition, vAt);
          // The tooth of the paper, seen only from near.
          float tooth = noise(vAt.xz * 60.0) * 0.5 + noise(vAt.xz * vec2(150.0, 130.0)) * 0.5;
          c *= 1.0 + (tooth - 0.5) * 0.10 * (1.0 - smoothstep(4.0, 16.0, eye));
          c += water * 0.02 * smoothstep(0.55, 0.9, noise(vAt.xz * 1.3 + vec2(uTime * 0.09, -uTime * 0.05)));
          float here = exp(-pow(distance(vAt.xz, uFocus.xz) / uReach, 2.0)), about = exp(-pow(distance(vAt.xz, uFocus.xz) / 11.0, 2.0));
          vec4 sort = uWeather * about;
          if (uWeather.x > 0.01) {
            float metres = vAt.y / ${LIFT}, lies = smoothstep(1250.0, 2100.0, metres + (noise(vAt.xz * 2.6) - 0.5) * 900.0);
            c = mix(c, vec3(0.90, 0.93, 0.97) * (0.55 + 0.45 * smoothstep(0.1, 0.6, c.g)), lies * sort.x * 0.78 * (1.0 - water));
          }
          c *= mix(vec3(1.0), vec3(0.74, 0.80, 0.84), sort.y);
          vec3 paint = c;
          float lit = uRelief > 0.01 ? mix(1.0, sunlit(vAt.xz), uRelief) : 1.0;
          float cover = cloud(vAt.xz + vec2(1.6, 1.6), uTime);
          lit *= 1.0 - cover * mix(max(0.30 * smoothstep(12.0, 40.0, uAway), 0.34 * min(1.0, dot(sort, vec4(1.0, 1.2, 0.5, 0.6)))), 0.0, uNight * 0.6);
          float ragged = (noise(vAt.xz / uBeam * 1.7 + 4.0) - 0.5) * 0.42 + (noise(vAt.xz / uBeam * 4.3) - 0.5) * 0.16;
          c = graded(c, lit);
          c *= mix(vec3(0.80, 0.81, 0.83), vec3(1.0), here);
          c = lantern(c, paint, vAt, ragged);
          ${MARKS.replaceAll(/\bWATER\b/g, "water")}
          float edge = smoothstep(0.0, 0.09, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
          float haze = 1.0 - exp(-pow(eye / ((uReach * 1.7 + 36.0) * (1.0 - 0.35 * max(uWeather.z, uWeather.w))), 3.0));
          gl_FragColor = vec4(mix(c, uSky, clamp(max(haze, 1.0 - edge), 0.0, 1.0)), 1.0);
          #include <colorspace_fragment>
        }`,
    }));
  }

  /** Brings the closer sheet for a town, and lets go of the one longest behind. */
  private nearer(place: string) {
    const at = this.spots.get(place)!, px = (at.x + WIDE / 2) * PX, py = (at.z + DEEP / 2) * PX;
    // Towns close together share a sheet.
    let name: string | undefined, best = 60;
    for (const [n, [l, t, w]] of Object.entries(this.assets.near)) { const far = Math.hypot(l + w / 2 - px, t + w / 2 - py); if (far <= best) { best = far; name = n; } }
    const has = this.sheets.find((sheet) => sheet.name === name);
    if (!name || has) { if (has) has.want = 1; return; }
    const [left, top, wide] = this.assets.near[name], sheet = this.sheets[0];
    this.sheets.push(this.sheets.shift()!);
    sheet.name = name;
    sheet.want = 0;
    (this.assets.earth ? loadEarth(name) : loadSheet(`/rijal/world/near/${name}.webp`)).then((image) => {
      if (this.gone || sheet.name !== name) return;
      if ("land" in image) [sheet.map, sheet.form, sheet.wet].forEach((to, i) => { to.value.dispose(); to.value = sheetOf(image[EARTH_PARTS[i]], EARTH_PARTS[i], 8); });
      else { sheet.map.value.dispose(); sheet.map.value = this.painting(image); }
      sheet.box.value.set(toX(left), toZ(top), wide / PX, wide / PX);
      sheet.on.value = 0;
      sheet.want = 1;
      this.wake();
    }, () => { sheet.name = ""; });
  }

  /** Names of provinces and seas, set on the land itself in a gentle curve. */
  private addLetters() {
    for (const { text, at, size, sea, bend = 0.12, turn = 0 } of this.options.letters) {
      const canvas = document.createElement("canvas"), ink = canvas.getContext("2d")!, high = 128;
      const set = () => { ink.font = `${this.options.rtl ? 700 : 500} ${high * 0.62}px ${this.options.font}`; if (!this.options.rtl) ink.letterSpacing = `${high * 0.26}px`; };
      set();
      canvas.width = Math.ceil(ink.measureText(text).width + high);
      canvas.height = high;
      set();
      Object.assign(ink, { textAlign: "center", textBaseline: "middle", fillStyle: "#ffffff" });
      ink.fillText(text, canvas.width / 2 + (this.options.rtl ? 0 : high * 0.13), high * 0.5);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      const wide = (size * canvas.width) / high, geometry = new THREE.PlaneGeometry(wide, size, 64, 6).rotateX(-Math.PI / 2);
      const p = geometry.attributes.position, x0 = toX(at[0]), z0 = toZ(at[1]);
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i), v = p.getZ(i) + ((u * u) / wide) * bend * 2;
        const x = x0 + u * Math.cos(turn) - v * Math.sin(turn), z = z0 + u * Math.sin(turn) + v * Math.cos(turn);
        p.setXYZ(i, x, this.heightAt(x, z) + 0.1, z);
      }
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, color: sea ? "#1d434d" : "#4b2c1c", transparent: true, opacity: 0, depthWrite: false, depthTest: false }));
      mesh.renderOrder = 2;
      mesh.userData = { full: sea ? 0.72 : 0.5, sea };
      this.letters.add(mesh);
    }
    this.scene.add(this.letters);
  }

  /** A little weather, drifting over the parts he is not in. */
  private addClouds() {
    if (this.assets.earth) { this.scene.add(skyStuff(this.shared, AIR), cloudStuff(this.shared, AIR, WIDE, DEEP, this.options.small)); return; }
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(WIDE, DEEP).rotateX(-Math.PI / 2).translate(0, 3.4, 0), new THREE.ShaderMaterial({
      uniforms: this.shared, transparent: true, depthWrite: false, depthTest: false,
      vertexShader: "varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        uniform vec3 uFocus; uniform float uTime, uReach, uAway; varying vec3 vAt;
        ${NOISE}
        ${AIR}
        void main() {
          float a = cloud(vAt.xz, uTime);
          // Lit from the same side as the land.
          float side = clamp((a - cloud(vAt.xz + vec2(-0.7, -0.7), uTime)) * 1.6 + 0.62, 0.0, 1.0);
          float aside = smoothstep(0.42, 0.95, distance(vAt.xz, uFocus.xz) / uReach);
          vec2 rim = smoothstep(vec2(0.0), vec2(14.0), vec2(80.0, 50.0) - abs(vAt.xz));
          gl_FragColor = vec4(graded(mix(vec3(0.62, 0.60, 0.58), vec3(1.0, 0.985, 0.95), side), side), a * aside * rim.x * rim.y * 0.86 * smoothstep(9.0, 30.0, uAway));
          #include <colorspace_fragment>
        }`,
    }));
    mesh.renderOrder = 6;
    this.scene.add(mesh);
  }

  private addRoads(roads: Assets["roads"]) {
    const at: number[] = [];
    for (const [, , , pts] of roads.lines) for (let i = 0; i + 3 < pts.length; i += 2) {
      const a = this.on(toX(pts[i]), toZ(pts[i + 1]), 0.035), b = this.on(toX(pts[i + 2]), toZ(pts[i + 3]), 0.035);
      at.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    this.draped.push(geometry.attributes.position as THREE.BufferAttribute);
    const ink = new THREE.LineBasicMaterial({ color: "#6d4a33", transparent: true, opacity: 0.26, depthWrite: false });
    // On the real earth a road far off is lost in the haze, and by night it is not seen.
    if (this.assets.earth) ink.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.shared);
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSpot;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vSpot; uniform float uNight;\n${FAR}`).replace("#include <opaque_fragment>", "diffuseColor.a *= (1.0 - smoothstep(0.1, 0.6, afar(vSpot))) * (1.0 - uNight * 0.8);\n#include <opaque_fragment>");
    };
    this.scene.add(new THREE.LineSegments(geometry, ink));
  }

  /** One light for each recorded person, lit in the years they lived. */
  private addLives() {
    const { lights, places } = this.world, count = lights.length / 3;
    const at = new Float32Array(count * 3), life = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const place = places[lights[i * 3]], born = lights[i * 3 + 1], died = lights[i * 3 + 2];
      const spot = this.spots.get(place.id)!;
      // Even rings by the golden angle, wider for the towns with more names.
      const n = (i * 0.754878) % 1, a = ((i * 0.56984) % 1) * Math.PI * 2, r = (0.16 + Math.min(1.15, Math.sqrt(place.people) / 105)) * Math.sqrt(n);
      const x = spot.x + Math.cos(a) * r, z = spot.z + Math.sin(a) * r;
      at.set([x, this.heightAt(x, z) + 0.06 + ((i * 0.4142) % 1) * 0.16, z], i * 3);
      life.set([born || died - ASSUMED_LIFE, died, (i * 0.137) % 1], i * 3);
    }
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(at, 3)).setAttribute("life", new THREE.BufferAttribute(life, 3));
    const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      uniforms: this.shared, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 life; uniform float uYear, uTime, uPixels, uDived, uAway, uNight; varying float vOn;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          vOn = smoothstep(life.x, life.x + 6.0, uYear) * (1.0 - smoothstep(life.y, life.y + 1.0, uYear));
          vOn *= (1.0 - uDived) * mix(0.45, 1.0, max(uNight, smoothstep(6.0, 14.0, uAway)));
          vOn *= 0.72 + 0.28 * sin(uTime * (1.0 + life.z * 1.6) + life.z * 40.0);
          gl_Position = projectionMatrix * p;
          gl_PointSize = vOn > 0.01 ? clamp(uPixels * 0.075 / -p.z, 3.2 * uPixels / 900.0, 10.0 * uPixels / 900.0) : 0.0;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uNight; varying float vOn;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0, heart = smoothstep(0.36, 0.20, d);
          vec3 c = mix(mix(vec3(0.98, 0.46, 0.10), vec3(0.72, 0.17, 0.03), heart), mix(vec3(1.0, 0.44, 0.10), vec3(1.0, 0.76, 0.40), heart), uNight);
          gl_FragColor = vec4(c, vOn * (mix(0.30, 0.55, uNight) * pow(1.0 - min(d, 1.0), 1.5) + smoothstep(0.36, 0.22, d)));
          #include <colorspace_fragment>
        }`,
    }));
    points.renderOrder = 4;
    points.frustumCulled = false;
    this.scene.add(points);
  }

  // ---- lines on the land

  private drape(pts: number[]): Line {
    const flat: THREE.Vector2[] = [];
    for (let i = 0; i + 1 < pts.length; i += 2) flat.push(new THREE.Vector2(toX(pts[i]), toZ(pts[i + 1])));
    const out: THREE.Vector3[] = [];
    for (let i = 0; i + 1 < flat.length; i++) {
      const steps = Math.max(1, Math.ceil(flat[i].distanceTo(flat[i + 1]) / 0.12));
      for (let s = 0; s < steps; s++) { const p = flat[i].clone().lerp(flat[i + 1], s / steps); out.push(this.on(p.x, p.y, 0.06)); }
    }
    const end = flat[flat.length - 1];
    out.push(this.on(end.x, end.y, 0.06));
    return measure(out);
  }

  private ribbon(line: Line, color: string, head: number, kind: "road" | "guess" | "sea" | "thread" | "realm" = "thread"): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const n = line.points.length, at = new Float32Array(n * 6), way = new Float32Array(n * 6), along = new Float32Array(n * 6), index: number[] = [];
    line.points.forEach((p, i) => {
      const a = line.points[Math.max(0, i - 1)], b = line.points[Math.min(n - 1, i + 1)];
      const wet = kind === "realm" ? this.shore(p) : kind === "guess" || kind === "sea" ? this.painted.at(p.x / WIDE + 0.5, p.z / DEEP + 0.5).water : 0;
      for (const side of [0, 1]) {
        at.set([p.x, p.y, p.z], (i * 2 + side) * 3);
        way.set([b.x - a.x, b.y - a.y, b.z - a.z], (i * 2 + side) * 3);
        along.set([line.along[i], side * 2 - 1, wet], (i * 2 + side) * 3);
      }
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(at, 3));
    geometry.setAttribute("way", new THREE.BufferAttribute(way, 3));
    geometry.setAttribute("along", new THREE.BufferAttribute(along, 3));
    geometry.setIndex(index);
    if (kind !== "thread") this.draped.push(geometry.attributes.position as THREE.BufferAttribute);
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: { ...this.shared, uHead: { value: head }, uColor: { value: new THREE.Color(color) }, uKind: { value: ["road", "guess", "sea", "thread", "realm"].indexOf(kind) }, uShow: { value: kind === "realm" ? 0 : 1 }, uTotal: { value: line.total } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // The same width on the screen however far away, so the road never thins to nothing.
      vertexShader: /* glsl */ `
        attribute vec3 way, along; uniform vec3 uFocus; uniform float uPixels, uHead, uKind; varying vec3 vAlong; varying float vOut;
        void main() {
          vAlong = along; vOut = distance(position.xz, uFocus.xz);
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          vec4 q = modelViewMatrix * vec4(position + normalize(way + vec3(1e-5)) * 0.01, 1.0);
          vec4 a = projectionMatrix * p, b = projectionMatrix * q;
          float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
          vec2 d = (b.xy / b.w - a.xy / a.w) * vec2(aspect, 1.0);
          d = normalize(d + vec2(1e-6, 0.0));
          a.xy += vec2(-d.y / aspect, d.x) * along.y * (uKind == 4.0 ? 0.0034 : uKind == 1.0 ? 0.0042 : 0.0056 + 0.0036 * exp(-abs(uHead - along.x) * 1.8)) * a.w;
          a.z -= 0.0006 * a.w;
          gl_Position = a;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uHead, uTime, uKind, uNight, uAway, uTotal, uShow, uDived; uniform vec3 uColor; varying vec3 vAlong; varying float vOut;
        void main() {
          if (vAlong.x > uHead) discard;
          // Pen on paper: solid, a little uneven, and still wet at the tip.
          float side = abs(vAlong.y), behind = uHead - vAlong.x, wet = uKind == 3.0 ? 0.0 : exp(-behind * 1.1);
          float wobble = 0.36 + 0.04 * sin(vAlong.x * 5.0) + wet * 0.12;
          float core = 1.0 - smoothstep(wobble, wobble + 0.16, side), under = 0.26 * (1.0 - smoothstep(0.3, 1.0, side));
          vec3 ink = uColor * mix(vec3(1.0), vec3(0.78, 0.66, 0.70), uNight * step(uKind, 2.5));
          // Wet ink is darker, and takes the light along its middle.
          ink = mix(ink, uColor * 0.55, wet * 0.7 * (1.0 - uNight));
          ink += vec3(1.0, 0.62, 0.30) * wet * (1.0 - smoothstep(0.0, 0.26, side)) * mix(0.55, 0.9, uNight);
          float a = max(core * 0.96, under);
          if (uKind == 1.0 || uKind == 2.0) {
            float sea = smoothstep(0.35, 0.65, vAlong.z), beat = uKind == 1.0 ? 0.62 : 0.95;
            float dash = smoothstep(0.0, 0.08, abs(fract(vAlong.x / beat) - 0.5) - (uKind == 1.0 ? 0.22 : 0.10));
            // On water a line of light, with the wake still open behind the ship.
            ink = mix(ink, vec3(0.93, 0.90, 0.80) * mix(1.0, 0.72, uNight), sea);
            float wake = (1.0 - smoothstep(0.0, 0.14, abs(side - min(0.85, behind * 0.55)))) * exp(-behind * 0.8) * 0.8;
            a = max(core * dash * (uKind == 1.0 ? 0.62 : 0.94), under * dash * (1.0 - sea) * 0.6);
            if (uKind == 2.0) a = max(a, wake * sea);
          }
          // Seen from near, a road stops at the gates and does not cut across the houses.
          if (uKind < 2.5) a *= mix(1.0, smoothstep(0.58, 0.74, min(vAlong.x, uTotal - vAlong.x)), 1.0 - smoothstep(7.0, 10.0, uAway));
          a *= mix(1.0, smoothstep(0.95, 1.5, vOut), uDived);
          if (uKind == 4.0) {
            // A border nobody surveyed: a long stroke and a dot, and none on the water.
            float at = fract(vAlong.x / 1.15), dash = max(1.0 - smoothstep(0.60, 0.64, at), step(0.78, at) * step(at, 0.84));
            ink = mix(uColor * 0.62, uColor * 1.5 + 0.16, uNight);
            a = core * dash * 0.8 * (1.0 - smoothstep(0.3, 0.7, vAlong.z)) * uShow;
          }
          gl_FragColor = vec4(mix(vec3(0.16, 0.07, 0.03), ink, uKind == 0.0 || uKind == 3.0 ? core : 1.0), a);
          #include <colorspace_fragment>
        }`,
    }));
    mesh.renderOrder = 5;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  /** A border is drawn only inland: along the coast the sea is border enough, and past the edge of the map nothing is known. */
  private shore({ x, z }: THREE.Vector3) {
    if (Math.abs(x) > 75 || Math.abs(z) > 45.5) return 1;
    for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6, r = i % 2 ? 0.8 : 0.4; if (this.painted.at((x + Math.cos(a) * r) / WIDE + 0.5, (z + Math.sin(a) * r) / DEEP + 0.5).water > 0.6) return 1; }
    return 0;
  }

  // ---- towns and arriving

  /** How wide a town is, for the camera. One with a plan of its own is a town whatever its age. */
  private lookOf(place: string): Look {
    if (place in CITIES) return place.startsWith("MAKKA") ? "makka" : "town";
    const here = this.journey.stops.find((stop) => stop.place === place);
    if (here) return here.look;
    const known = this.world.places.find((p) => p.id === place);
    return known?.region ? "open" : (known?.people ?? 0) > 40 ? "town" : "village";
  }

  /** A town as it was in a year. When its form has changed since it was last drawn, the old one goes. */
  private build(place: string, look: Look, year: number): THREE.Group {
    const has = this.towns.get(place), phase = phaseOf(place, year);
    this.front = place;
    if (has && (has.userData.phase === phase || has === this.dived?.town)) return has;
    const at = this.spots.get(place)!, province = this.world.places.find((p) => p.id === place)?.province ?? "";
    const town = buildTown(look, place, year, province, this.assets.kit, this.shared, this.wake, (x, z) => this.painted.at((at.x + x) / WIDE + 0.5, (at.z + z) / DEEP + 0.5).water < 0.5);
    town.userData.phase = phase;
    town.position.copy(at).y += 0.004;
    if (has) { town.scale.copy(has.scale); this.dressed.delete(has); this.scene.remove(has); clearTown(has, this.assets.kit); }
    this.towns.set(place, town);
    this.scene.add(town);
    this.shaded = NaN;
    return town;
  }

  /** Where a person can have a lamp. */
  private roofs = (town: THREE.Group) => town.userData.roofs as Roofs;

  /** How low the eye stands over a town: real land is looked across, a map is looked down on. */
  private get low() { return this.assets.earth ? 1.2 : 1.02; }

  /** Near enough to walk in, far enough that a narrow screen holds the whole town. */
  private close(look: Look) {
    const { width, height } = this.view();
    return (look === "village" ? 2.6 : 4.6) * Math.max(1, 1.02 / (width / height));
  }

  /** The sun and its shadows stand over one town at a time. */
  private shine(place: string) {
    this.sun.target.position.copy(this.spots.get(place)!);
    this.shaded = NaN;
  }

  private arrive(stop: number, turning: boolean) {
    const { place } = this.journey.stops[stop], look = this.lookOf(place);
    this.nearer(place);
    this.build(place, look, this.years[stop]);
    this.shine(place);
    if (this.assets.earth && this.setOut) void this.furnish(this.towns.get(place)!);
    this.lamp.copy(this.spots.get(place)!);
    if (turning && !this.options.still) this.flock.release(this.lamp, look === "village" ? 0.7 : 1.25, `${this.journey.id}:${stop}`, 0.5);
    this.trail.forEach((ribbon, i) => { if (ribbon) ribbon.material.uniforms.uHead.value = i <= stop ? 1e6 : 0; });
    this.drift = turning && !this.options.still;
  }

  /** The lamps of the people who are shown. */
  private lampStuff() {
    return new THREE.ShaderMaterial({
      uniforms: this.shared, transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float on; uniform float uPixels, uTime; varying float vOn;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          vOn = on * (0.9 + 0.1 * sin(uTime * 1.7 + position.x * 90.0));
          gl_Position = projectionMatrix * p;
          gl_Position.z -= 0.004 * gl_Position.w;
          gl_PointSize = on > 0.01 ? clamp(uPixels * 0.075 / -p.z, uPixels * 0.018, uPixels * 0.06) : 0.0;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uNight; varying float vOn;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0, heart = 1.0 - smoothstep(0.10, 0.22, d);
          gl_FragColor = vec4(mix(vec3(1.0, 0.52, 0.12), vec3(1.0, 0.93, 0.74), heart), vOn * max(heart, mix(0.62, 0.8, uNight) * pow(max(0.0, 1.0 - d), 1.7)));
          #include <colorspace_fragment>
        }`,
    });
  }

  /** Lamps come up and go out softly as the year changes. */
  private tend(step: number) {
    const dived = this.dived;
    if (!dived) return;
    const { spots, points } = dived, roofs = this.roofs(dived.town), at = points.geometry.attributes.position as THREE.BufferAttribute, on = points.geometry.attributes.on as THREE.BufferAttribute;
    let i = 0;
    for (const [id, spot] of spots) {
      if (spot.on !== spot.want) { spot.on = this.options.still ? spot.want : THREE.MathUtils.clamp(spot.on + Math.sign(spot.want - spot.on) * step * 1.8, 0, 1); this.wake(); }
      // Someone long gone out keeps no place in memory: his dice will find it again.
      if (!spot.on && !spot.want && spots.size > MOST) { spots.delete(id); continue; }
      if (!spot.on || i >= MOST) continue;
      const [x, y, z] = roofs[spot.slot];
      at.setXYZ(i, x, y + 0.012, z);
      on.setX(i++, spot.on);
    }
    points.geometry.setDrawRange(0, i);
    at.needsUpdate = on.needsUpdate = true;
  }

  private leave() {
    if (!this.dived) return;
    const { town, points } = this.dived;
    town.remove(points);
    points.geometry.dispose();
    points.material.dispose();
    this.dived = null;
    this.real?.leave();
    this.real = null;
    this.covered = false;
    this.yearWanted = null;
    this.controls.minDistance = 2.2;
    this.controls.maxDistance = 230;
  }

  /** `disc`: the share of the height that the round opening takes, or 0 where the land fills the screen. */
  private overview(disc = this.setOut ? 0 : 0.84): Pose {
    // Wide enough for every stop, whatever the shape of the screen.
    const box = new THREE.Box3().setFromPoints(this.journey.stops.map((s) => this.spots.get(s.place)!));
    const size = box.getSize(new THREE.Vector3());
    const view = this.view();
    const half = Math.tan((this.camera.fov * Math.PI) / 360) * (view.height / view.full);
    // Before he sets out the map is seen through a round opening, narrower than the screen.
    const arch = this.inset.side ? Math.min(this.size.w - this.inset.side - 80, this.size.h * disc) : this.size.w * 1.2;
    const [wide, high] = !disc ? [view.width, view.height] : [Math.min(view.width, arch) * (this.inset.side ? 0.8 : 0.62), view.height * (this.inset.side ? disc * 0.72 : 0.5)];
    const distance = Math.max(size.x / 2 / (half * (wide / view.height)), (size.z * 0.95) / 2 / (half * (high / view.height))) * 1.18;
    const away = THREE.MathUtils.clamp(distance, 16, disc ? 380 : 225), target = box.getCenter(new THREE.Vector3()).setY(0);
    // Lower, into the middle of the opening.
    if (disc && !this.inset.side) target.z -= away * 2 * half * 0.05;
    return { target, distance: away, angle: 0, tilt: 0.42 };
  }

  // ---- the camera

  private view() {
    const { w, h } = this.size;
    return { width: Math.max(120, w - this.inset.side), height: Math.max(120, h - this.inset.bottom), full: h };
  }

  private resize() {
    const { w, h } = this.size;
    if (!w || !h) return;
    this.wake();
    this.renderer.setSize(w, h, false);
    this.picture.setSize(w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio());
    if (this.drawing instanceof Film) this.drawing.resize(this.picture.width, this.picture.height);
    this.camera.aspect = w / h;
    this.aside();
    this.shared.uPixels.value = h * this.renderer.getPixelRatio();
  }

  private aside() {
    const { w, h } = this.size;
    if (!w || !h) return;
    // What the panel covers does not count: the middle of the free part is the middle.
    // On a short screen that middle is behind the bar above: the town comes down to where it is seen, with room for a name over it.
    const { bottom, side, head } = this.held, free = h - bottom;
    this.sunk = head ? Math.max(0, Math.min(head + 70, (free + head) / 2) - free / 2) : 0;
    this.camera.setViewOffset(w, h, (this.options.rtl ? 1 : -1) * (side / 2), bottom / 2 - this.sunk, w, h);
    this.camera.updateProjectionMatrix();
  }

  private now(): Pose {
    const target = this.controls.target.clone(), away = this.camera.position.clone().sub(target), distance = away.length();
    return { target, distance, angle: Math.atan2(away.x, away.z), tilt: Math.acos(THREE.MathUtils.clamp(away.y / distance, -1, 1)) };
  }

  private pose({ target, distance, angle, tilt }: Pose) {
    this.controls.target.copy(target);
    this.camera.position.set(Math.sin(angle) * Math.sin(tilt), Math.cos(tilt), Math.cos(angle) * Math.sin(tilt)).multiplyScalar(distance).add(target);
    // Never inside a mountain.
    this.camera.position.y = Math.max(this.camera.position.y, this.heightAt(this.camera.position.x, this.camera.position.z) + 0.35);
    this.camera.lookAt(target);
  }

  private fly(to: Pose, length: number, done: () => void = () => {}, more: Pick<Flight, "road" | "years" | "hours"> = {}) {
    this.wake();
    if (this.options.still) length = 1;
    this.pass(null);
    this.flight = { from: this.now(), to, start: performance.now(), length, done, ...more };
    this.controls.enabled = false;
  }

  private pass(place: string | null) {
    if (this.passed === place) return;
    this.passed = place;
    this.events.passing?.(place);
  }

  private follow(flight: Flight, clock: number) {
    const t = Math.min(1, (clock - flight.start) / flight.length), { from, to, road } = flight, line = road?.line, e = line ? stride(t) : ease(t);
    const target = from.target.clone().lerp(to.target, e);
    // Coming down, each moment covers the same share of what is left.
    let distance = from.distance * (to.distance / from.distance) ** e;
    let tilt = THREE.MathUtils.lerp(from.tilt, to.tilt, e);
    if (road && line) {
      const walked = line.total * e, head = pointAt(line, walked);
      this.trail[road.stop]!.material.uniforms.uHead.value = walked;
      this.lamp.copy(head);
      // Pull in to him as he leaves, and let go of him into the town.
      const held = THREE.MathUtils.smoothstep(t, 0, 0.16);
      target.copy(from.target).lerp(head, held);
      const rise = 5.5 + Math.min(line.total, 33) * 0.32 + Math.min(12, Math.max(0, line.total - 50) * 0.2);
      const up = Math.sin(Math.PI * Math.min(1, t * 1.04)) ** 0.8;
      distance = THREE.MathUtils.lerp(distance, Math.max(distance, rise), up);
      tilt = THREE.MathUtils.lerp(tilt, this.assets.earth ? 1.33 : 0.98, up);
      this.events.travel(Math.round(road.km * e));
      const near = Math.max(0.025, 1.1 / line.total);
      this.pass(t < 1 ? (road.via.find(([at]) => Math.abs(at - e) < near)?.[1] ?? null) : null);
      if (e > 0.5 && this.sun.target.position.distanceTo(to.target) > 0.01) this.shine(this.journey.stops[road.stop].place);
      if (this.weathers && !this.options.still) {
        const calm = THREE.MathUtils.smoothstep(t, 0, 0.12) * (1 - THREE.MathUtils.smoothstep(t, 0.86, 0.98));
        this.shared.uWeather.value.fromArray(road.weather(e)).multiplyScalar(calm);
      }
    } else if (from.target.distanceTo(to.target) > 6) {
      distance += Math.sin(Math.PI * e) * from.target.distanceTo(to.target) * 0.45;
    }
    if (road) this.events.arriving?.(e);
    if (flight.hours) this.hour = THREE.MathUtils.lerp(flight.hours[0], flight.hours[1], t);
    if (flight.years) { this.yearWanted = null; this.turn(THREE.MathUtils.lerp(flight.years[0], flight.years[1], e)); }
    this.pose({ target, distance, angle: THREE.MathUtils.lerp(from.angle, to.angle, e), tilt });
    if (t === 1) {
      this.flight = null;
      this.hour %= 24;
      this.rest = 0;
      this.shared.uWeather.value.set(0, 0, 0, 0);
      this.controls.enabled = true;
      flight.done();
    }
  }

  private turn(year: number) {
    this.shared.uYear.value = year;
    const whole = Math.round(year);
    if (whole !== this.lastYear) { this.lastYear = whole; this.events.year(whole); }
  }

  /** The hour, the lantern and the weather of this moment. */
  private breathe(step: number, away: number) {
    const u = this.air.uniforms, road = this.flight?.road;
    this.rest += step;
    if (this.options.still) this.hour = this.dived ? 16.8 : FAIR + 1;
    else if (!this.flight?.hours) {
      // In a town the morning wears on and turns back again; down among the houses it is afternoon.
      const wanted = this.dived ? 15 : FAIR + 3.2 - 3.2 * Math.cos(this.rest / 40);
      this.hour += (wanted - this.hour) * (1 - Math.exp(-step * 0.9));
    }
    this.air.set(this.hour);
    const { uLight: { value: light }, uShade: { value: shade } } = u, top = Math.max(light.x, light.y, light.z), low = Math.max(shade.x, shade.y, shade.z);
    this.sun.intensity = this.air.sun * 0.74;
    this.sun.color.setRGB(light.x / top, (light.y / top) * 0.95, (light.z / top) * 0.86);
    this.fill.intensity = this.air.fill * 1.28;
    this.fill.color.setRGB(shade.x / low, shade.y / low, shade.z / low);
    if (this.assets.earth) {
      this.light.set(this.hour, u);
      const { uSunlight: { value: sun }, uSkylight: { value: sky } } = this.light.uniforms;
      // Models take the very light that the land under them takes.
      this.sun.color.setRGB(sun.x, sun.y, sun.z); this.fill.color.setRGB(sky.x, sky.y, sky.z); this.fill.groundColor.setRGB(sun.x * 0.16 + sky.x * 0.3, sun.y * 0.12 + sky.y * 0.3, sun.z * 0.08 + sky.z * 0.3);
      this.sun.intensity = this.fill.intensity = Math.PI;
    }
    this.sun.position.copy(this.sun.target.position).addScaledVector(u.uSun.value, 3.3);
    if (Math.abs(this.hour - this.shaded) > (this.flight ? 0.12 : 0.03) && away < 14 || Number.isNaN(this.shaded)) { this.shaded = this.hour; this.renderer.shadowMap.needsUpdate = true; }
    // On the road the lantern is plain to see; at rest it sinks into the town, and comes up again from afar.
    const far = THREE.MathUtils.smoothstep(away, 8, 16), soft = this.options.still ? 1 : 1 - Math.exp(-step * 2.2);
    // The light does not leap to another town: it goes out here and comes up there.
    const place = this.dived ? this.spots.get(this.dived.place)! : this.lamp;
    if (road || this.options.still || u.uLamp.value.distanceTo(place) < 0.5 || u.uVeil.value + u.uGlow.value < 0.04) u.uLamp.value.copy(place);
    const elsewhere = u.uLamp.value.distanceTo(place) >= 0.5;
    const glow = elsewhere || !this.setOut || this.recalling || this.dived ? 0 : road ? 1 : THREE.MathUtils.lerp(0.4, 0.95, far), ripple = elsewhere || !this.setOut || this.recalling || this.dived ? 0 : road ? 1 : far * 0.8;
    u.uGlow.value += (glow - u.uGlow.value) * soft;
    u.uRipple.value += (ripple - u.uRipple.value) * soft;
    u.uPool.value = away * 0.062;
    // From the open road, through the shade, into a sunlit court.
    const slow = this.options.still ? 1 : 1 - Math.exp(-step * 2), look = this.dived && this.lookOf(this.dived.place);
    const veil = elsewhere || this.assets.earth ? 0 : look ? 0.22 : !this.setOut || this.recalling ? 0 : road ? 0.6 : 0.16 * (1 - THREE.MathUtils.smoothstep(away, 9, 20));
    u.uVeil.value += (veil - u.uVeil.value) * slow;
    const beam = look ? (look === "village" ? 0.17 : 0.40) : road ? away * 0.165 : Math.max(away * 0.20, 0.5);
    u.uBeam.value += (beam - u.uBeam.value) * slow;
    // The edge of the shade creeps over the court and back in some minutes.
    u.uEdge.value = (look === "village" ? 0.4 : 1) * (this.options.still ? -0.02 : -0.05 + 0.13 * Math.sin(this.rest / 26));
    const real = (this.dived || this.assets.earth) && this.fine && this.pictures && this.pictures !== "coming" ? 1 : 0, dressed = real && this.dressed.has(this.dived?.town ?? this.towns.get(this.front)!) ? 1 : 0;
    for (const [uniform, want] of [[this.shared.uReal, real], [this.shared.uLeaves, dressed]] as const) if (uniform.value !== want) {
      uniform.value = this.options.still ? want : THREE.MathUtils.clamp(uniform.value + Math.sign(want - uniform.value) * step * 0.8, 0, 1);
      this.wake();
    }
    for (const town of this.dressed) for (const child of town.children) if (child.userData.leaves) child.visible = this.shared.uLeaves.value > 0.01;
    this.flock.tend(step, this.fine && !this.options.still);
    this.shared.uDived.value += ((this.dived ? 1 : 0) - this.shared.uDived.value) * soft;
    this.falling.show(this.weathers && road ? (this.shared.uWeather.value.toArray() as Weather) : null);
    const parent = this.canvas.parentElement!, name = this.air.name;
    if (parent.dataset.hour !== name) parent.dataset.hour = name;
  }

  private tick = (clock: number) => {
    this.frameId = requestAnimationFrame(this.tick);
    const step = Math.min(0.05, (clock - this.last) / 1000);
    const waiting = this.options.still && !this.flight && this.owed <= 0;
    if (!waiting && !this.keepPace(clock - this.last)) return;
    this.last = clock;
    if (waiting) { this.controls.update(); return; }
    this.owed--;
    if (!this.options.still) this.shared.uTime.value += step;
    if (this.flight) this.follow(this.flight, clock);
    else {
      if (this.drift) { const pose = this.now(); this.pose({ ...pose, angle: pose.angle + step * 0.045 }); }
      this.controls.update();
      const { target } = this.controls, home = this.dived && this.spots.get(this.dived.place)!;
      if (home) target.set(THREE.MathUtils.clamp(target.x, home.x - 0.5, home.x + 0.5), home.y + 0.05, THREE.MathUtils.clamp(target.z, home.z - 0.5, home.z + 0.5));
      else target.set(THREE.MathUtils.clamp(target.x, -75, 75), target.y, THREE.MathUtils.clamp(target.z, -44, 44));
    }
    const away = this.camera.position.distanceTo(this.controls.target);
    this.shared.uFocus.value.copy(this.controls.target);
    this.shared.uReach.value = Math.max(5, away * 1.25);
    this.shared.uAway.value = away;
    if (this.yearWanted !== null) {
      const off = this.yearWanted - this.shared.uYear.value;
      this.shared.uYear.value = this.options.still || Math.abs(off) < 0.05 ? this.yearWanted : this.shared.uYear.value + off * (1 - Math.exp(-step * 9));
      this.lastYear = Math.round(this.shared.uYear.value);
      if (this.shared.uYear.value === this.yearWanted) this.yearWanted = null;
    }
    this.breathe(step, away);
    const { wet } = this;
    if (wet.back && clock >= wet.back) { wet.back = 0; wet.want = 1; }
    if (wet.back || wet.now !== wet.want) {
      wet.now = this.options.still ? wet.want : wet.now < wet.want ? Math.min(wet.want, wet.now + step * 0.62) : Math.max(wet.want, wet.now - step * 2.4);
      this.wake();
    }
    this.tend(step);
    this.tendLands(step);
    for (const sheet of this.sheets) if (sheet.on.value !== sheet.want) {
      sheet.on.value = this.options.still ? sheet.want : Math.min(sheet.want, sheet.on.value + step * 1.6);
      if (sheet.on.value !== sheet.want) this.wake();
    }
    const read = THREE.MathUtils.smoothstep(away, 11, 26);
    this.letters.visible = read > 0;
    for (const mesh of this.letters.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]) {
      mesh.material.opacity = mesh.userData.full * read;
      if (!mesh.userData.sea) mesh.material.color.copy(INK).lerp(PALE, this.assets.earth ? 1 : this.air.uniforms.uNight.value);
    }
    const beat = this.options.still ? 1 : 1 + Math.sin(this.shared.uTime.value * 2.2) * 0.08;
    if (this.rings.visible) this.rings.scale.setScalar(away * 0.035 * beat);
    // A model town the size of a province would hide the map, so towns grow as you come down to them.
    const size = THREE.MathUtils.lerp(1, 0.28, THREE.MathUtils.smoothstep(away, 9, 40));
    // Of towns that would stand in one another, the one nearest to the eye is shown.
    for (const [place, town] of this.towns) {
      town.scale.setScalar(size);
      let shown = true;
      for (const [other, rival] of this.towns) if (rival !== town && Math.hypot(rival.position.x - town.position.x, rival.position.z - town.position.z) < 1.7 * size) {
        const mine = this.controls.target.distanceToSquared(town.position), its = this.controls.target.distanceToSquared(rival.position);
        if (its < mine - 1e-4 || (Math.abs(its - mine) <= 1e-4 && other === this.front && place !== this.front)) shown = false;
      }
      if (town.visible !== shown) { town.visible = shown; this.shaded = NaN; }
    }
    // Under a real town the map is not seen, and rests.
    if (this.covered) return;
    // While the paper over the land still moves, all of the land is drawn.
    this.tiles?.tend(this.camera, this.picture.height);
    const { w: across, h: tall } = this.size, sharp = this.renderer.getPixelRatio(), foot = clock - this.under.since > 2600 ? Math.min(this.under.rows, tall - 60) : 0;
    this.picture.scissorTest = foot > 0;
    this.picture.scissor.set(0, Math.floor(foot * sharp), this.picture.width, this.picture.height);
    this.renderer.setScissorTest(foot > 0);
    this.renderer.setScissor(0, foot, across, tall);
    this.renderer.setRenderTarget(this.picture);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    const view = this.view(), { w, h } = this.size, side = (this.options.rtl ? -1 : 1) * this.held.side;
    const middle = { x: 0.5 + side / 2 / w, y: 0.5 + (this.held.bottom / 2 - this.sunk) / h }, night = this.air.uniforms.uNight.value, open = this.setOut ? 0 : 1;
    if (this.drawing instanceof Film) this.drawing.show(this.renderer, middle, { night, wet: this.wet.now, open, away, soft: this.fine ? this.picture.height / 900 * 3.4 * (1 - THREE.MathUtils.smoothstep(away, 14, 60)) : 0, ...this.glare() });
    else this.drawing.show(this.renderer, this.size, middle, view, night, this.wet.now, open);
    this.events.frame(this.place());
  };

  /** Where the sun would stand in the picture, and how much of its light falls into the lens. */
  private glare() {
    const sun = this.camera.position.clone().addScaledVector(this.air.uniforms.uSun.value, 300), ahead = this.camera.getWorldDirection(new THREE.Vector3()).dot(this.air.uniforms.uSun.value);
    sun.project(this.camera);
    return { sun: new THREE.Vector3(sun.x * 0.5 + 0.5, sun.y * 0.5 + 0.5, THREE.MathUtils.smoothstep(ahead, 0.1, 0.7)), gold: this.light.uniforms.uDust.value };
  }

  /** Trades sharpness for speed on a slow device, and gives up when there is none left to trade. */
  private keepPace(spent: number): boolean {
    // While a real town is made ready the page stands still at times: that is not the map being slow. Once shown, the town minds its own pace.
    if (this.real) { this.pace = { frames: 0, spent: 0, long: 0, lost: 0 }; return true; }
    const { pace } = this;
    // The first frames make the shaders ready, and say nothing about the device.
    if (pace.frames < 0) { pace.lost += spent; pace.frames = pace.lost > 2500 ? 0 : pace.frames + 1; if (!pace.frames) pace.lost = 0; return true; }
    // A single long gap is a hidden tab or a town being built, unless most are like that.
    if (spent > 250) { pace.long++; pace.lost += Math.min(spent, 1000); } else { pace.frames++; pace.spent += spent; }
    const crawling = pace.long >= 4 && pace.long > pace.frames;
    // A slow device is noticed within seconds, not after so many frames.
    if (!crawling && pace.frames < 24 && (pace.frames < 5 || pace.spent < 2500)) return true;
    const each = crawling ? pace.lost / pace.long : pace.spent / pace.frames;
    this.pace = { frames: 0, spent: 0, long: 0, lost: 0 };
    if (each < 34) { this.slowed = false; return true; }
    // The birds and the materials go first, then the weather, then sharpness.
    if (this.covered) return true;
    if (this.fine) {
      // One slow moment may be a town being built or another program at work.
      if (each < 60 && !this.slowed) { this.slowed = true; return true; }
      this.fine = this.slowed = false;
      if (each < 60) return true;
    }
    if (this.assets.earth && this.events.paper && (this.sharpness <= 1 || each > 80)) {
      // The painted sheet is hardly faster than this on such a device, so the real land stays until it is clearly too much, and not for a moment only.
      if (each < 45) { this.slowed = false; return true; }
      if (each < 80 && !this.slowed) { this.slowed = true; return true; }
      const flight = this.flight;
      cancelAnimationFrame(this.frameId);
      this.flight = null;
      this.events.paper();
      flight?.done();
      return false;
    }
    if (this.weathers && (this.flight?.road || each > 80)) {
      this.weathers = false;
      this.shared.uWeather.value.set(0, 0, 0, 0);
      if (each < 80) return true;
    }
    if (this.sharpness > 0.75) {
      this.sharpness = Math.max(this.assets.earth ? 1 : 0.75, this.sharpness * (each > 300 ? 0.3 : each > 80 ? 0.5 : 0.75));
      this.renderer.setPixelRatio(this.sharpness);
      this.resize();
      return true;
    }
    if (each < 160) return true;
    const flight = this.flight;
    cancelAnimationFrame(this.frameId);
    this.flight = null;
    this.events.tooSlow();
    flight?.done();
    return false;
  }

  // ---- names and touch

  /** So far off that it is only haze: a name there would hang in the sky. */
  private lost({ x, y, z }: Label) { return this.camera.position.distanceTo(new THREE.Vector3(x, y, z)) > this.shared.uReach.value * 1.5 + 16; }

  private place(): Placed[] {
    const { w, h } = this.size, view = this.view();
    const taken: { left: number; top: number }[] = [], out: Placed[] = [], at = new THREE.Vector3();
    const start = this.options.rtl ? 0 : this.inset.side;
    const away = this.camera.position.distanceTo(this.controls.target);
    if (this.dived) return this.placePins(at, w, h, view, start);
    if (this.setOut && !this.flight) {
      at.copy(this.lamp).setY(this.lamp.y + 0.12).project(this.camera);
      if (at.z < 1) out.push({ key: "@", left: (at.x * 0.5 + 0.5) * w, top: (0.5 - at.y * 0.5) * h });
    }
    for (const label of this.labels) {
      // Among its houses a town needs no name across it; the panel has it.
      if (label.far && away < 10) continue;
      at.set(label.x, label.y, label.z).project(this.camera);
      if (at.z > 1 || (this.assets.earth && this.lost(label))) continue;
      const left = (at.x * 0.5 + 0.5) * w;
      let top = (0.5 - at.y * 0.5) * h;
      if (left < start + 24 || left > start + view.width - 24 || top < Math.max(70, this.head + 6) || top > view.height - 8) continue;
      if (label.rank > 1 && taken.some((other) => Math.abs(other.left - left) < 84 && Math.abs(other.top - top) < 30)) continue;
      // Pins of people in one town stand clear of each other, and of the bar above.
      if (label.rank === 0) {
        top = Math.max(top, 132, this.head + 66);
        while (taken.some((other) => Math.abs(other.left - left) < 150 && Math.abs(other.top - top) < 36)) top += 38;
      }
      taken.push({ left, top });
      out.push({ key: label.key, left, top });
    }
    return out;
  }

  /** Pins of those in the town, first come first: whoever has no room keeps only his lamp. */
  private placePins(at: THREE.Vector3, w: number, h: number, view: { width: number; height: number }, start: number): Placed[] {
    const { town, spots, order, shown } = this.dived!, roofs = this.roofs(town), out: Placed[] = [], phone = view.width < 520, most = phone ? 6 : 16, wide = phone ? 164 : 180, edge = phone ? 108 : 92;
    const real = this.real?.shown ? this.real : null;
    if (!real && this.shared.uAway.value > 3.4) return out;
    for (const id of order) {
      if (out.length >= most) break;
      const spot = spots.get(id);
      if (!spot || spot.on < 0.3) continue;
      let left: number, top: number;
      if (real) {
        const seen = real.at(real.roof(spot.slot, roofs.length));
        if (!seen) continue;
        [left, top] = seen;
      } else {
        const [x, y, z] = roofs[spot.slot];
        at.set(x, y + 0.02, z).multiplyScalar(town.scale.x).add(town.position).project(this.camera);
        if (at.z > 1) continue;
        left = (at.x * 0.5 + 0.5) * w; top = (0.5 - at.y * 0.5) * h;
      }
      const ease = shown.has(id) ? 0.86 : 1;
      if (left < start + edge || left > start + view.width - edge || top < Math.max(150, this.head + 66) || top > view.height - 12) continue;
      if (out.some((other) => Math.abs(other.left - left) < wide * ease && Math.abs(other.top - top) < 46 * ease)) continue;
      out.push({ key: `d:${id}`, left, top });
    }
    shown.clear();
    for (const { key } of out) shown.add(key.slice(2));
    return out;
  }

  private onRestored = () => { cancelAnimationFrame(this.frameId); this.events.restored?.(); };
  private onTouch = () => { this.drift = false; };
  private wake = () => { this.owed = 3; };
  private onDown = (e: PointerEvent) => { this.down = { x: e.clientX, y: e.clientY }; };
  private onUp = (e: PointerEvent) => {
    const moved = this.down ? Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) : 99;
    this.down = null;
    if (moved > 8 || this.flight || this.dived) return;
    const box = this.canvas.getBoundingClientRect(), at = new THREE.Vector3();
    let best: string | null = null, near = 30;
    for (const place of this.world.places) {
      at.copy(this.spots.get(place.id)!).project(this.camera);
      if (at.z > 1 || place.region) continue;
      const far = Math.hypot((at.x * 0.5 + 0.5) * box.width - (e.clientX - box.left), (0.5 - at.y * 0.5) * box.height - (e.clientY - box.top));
      // Large towns win a close call.
      const score = far - Math.min(8, Math.sqrt(place.people) / 12);
      if (far < 30 && score < near) { near = score; best = place.id; }
    }
    if (best) this.events.town(best);
  };
}

const blank = () => new THREE.DataTexture(new Uint8Array([233, 224, 205, 255]), 1, 1);

const INK = new THREE.Color("#4b2c1c"), PALE = new THREE.Color("#e9dcc2");

function measure(points: THREE.Vector3[]): Line {
  const along = [0];
  for (let i = 1; i < points.length; i++) along.push(along[i - 1] + points[i].distanceTo(points[i - 1]));
  return { points, along, total: along[along.length - 1] };
}

function pointAt(line: Line, at: number): THREE.Vector3 {
  let low = 0, high = line.along.length - 1;
  while (high - low > 1) { const mid = (low + high) >> 1; if (line.along[mid] <= at) low = mid; else high = mid; }
  const span = line.along[high] - line.along[low];
  return line.points[low].clone().lerp(line.points[high], span ? Math.min(1, (at - line.along[low]) / span) : 0);
}
