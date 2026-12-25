import * as THREE from "three";

/**
 * Hour and weather. Neither is recorded for any journey, and the page says so:
 * the hour only turns, and the weather is what such land has, thrown by a seeded
 * dice so that the same journey always looks the same.
 */

export const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  float cloud(vec2 p, float t) {
    p = p * 0.055 + vec2(t * 0.006, t * 0.002);
    // Stirred first, or the squares of the noise would show.
    p = mat2(0.8, 0.6, -0.6, 0.8) * p; p += 1.1 * vec2(noise(p * 1.3 + 3.1), noise(p.yx * 1.3 + 8.7));
    float a = 0.0, k = 0.5;
    for (int i = 0; i < 5; i++) { a += k * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; k *= 0.5; }
    return smoothstep(0.54, 0.78, a);
  }
  float banks(vec2 p) {
    p = mat2(0.8, 0.6, -0.6, 0.8) * p; p += 1.3 * vec2(noise(p * 0.9 + 1.7), noise(p.yx * 0.9 + 5.2));
    float a = 0.0, k = 0.54;
    for (int i = 0; i < 4; i++) { a += k * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; k *= 0.48; }
    return a;
  }`;

/** What every lit thing shares: the light of the hour, and the lantern that marks the traveller. */
export const AIR = /* glsl */ `
  uniform vec3 uLight, uShade, uLamp; uniform float uNight, uGlow, uPool, uVeil, uBeam, uDived, uEdge; uniform vec3 uSun;
  vec3 graded(vec3 c, float lit) {
    c = mix(c, vec3(dot(c, vec3(0.30, 0.52, 0.18))), uNight * 0.4);
    return c * mix(uShade, uLight, lit);
  }
  float pool(vec3 at) { vec3 d = (at - uLamp) / uPool; return uGlow * exp(-dot(d, d)); }
  /* By day the sun falls through one break in the cloud, and the rest lies in warm shade. By night a lantern gives the land its colours back. */
  vec3 lantern(vec3 c, vec3 paint, vec3 at, float ragged) {
    float open = 1.0 - smoothstep(0.55, 1.45, length(at.xz - uLamp.xz) / uBeam + ragged), veil = uVeil * (1.0 - uNight);
    // Down in a town a tall shade lies slantwise over it, with a clean edge that climbs the walls it meets.
    vec2 foot = at.xz - uLamp.xz - uSun.xz / max(uSun.y, 0.2) * (at.y - uLamp.y);
    float sunny = smoothstep(-0.014, 0.014, dot(foot, vec2(0.80, 0.60)) - uEdge);
    open = mix(open, sunny * mix(0.68, 1.0, open) + (1.0 - sunny) * open * 0.12, uDived);
    c *= mix(vec3(1.0), mix(vec3(0.56, 0.485, 0.435), vec3(1.10, 1.05, 0.95) * (1.0 + 0.14 * uDived), open), veil);
    float k = pool(at), wide = uGlow * exp(-dot(at - uLamp, at - uLamp) / (uPool * uPool * 9.0));
    c *= mix(vec3(1.0), vec3(1.12, 0.88, 0.54), k * (1.0 - uNight) * 0.75);
    return c + paint * vec3(1.25, 0.72, 0.30) * (k * 0.95 + wide * 0.16) * uNight;
  }`;

type Key = [hour: number, light: number[], shade: number[], sky: string, sun: number, fill: number, night: number, relief: number];

// The sun gives way to the moon where neither casts a shadow.
const KEYS: Key[] = [
  [0, [0.195, 0.275, 0.31], [0.10, 0.145, 0.165], "#34454a", 0.8, 0.46, 1, 0.8],
  [4, [0.195, 0.275, 0.31], [0.10, 0.145, 0.165], "#34454a", 0.8, 0.46, 1, 0.8],
  [5.2, [0.44, 0.45, 0.43], [0.29, 0.32, 0.32], "#7d8782", 0, 0.65, 0.7, 0],
  [6.4, [1.02, 0.81, 0.58], [0.47, 0.44, 0.40], "#dfcba9", 1.9, 0.95, 0.12, 1],
  [8, [1.06, 0.97, 0.83], [0.62, 0.58, 0.53], "#e8dcc6", 3.3, 1.05, 0, 0.8],
  [10, [1, 1, 1], [0.73, 0.69, 0.66], "#e4dccb", 3.6, 1.2, 0, 0.45],
  [14, [1, 1, 1], [0.73, 0.69, 0.66], "#e4dccb", 3.6, 1.2, 0, 0.45],
  [16, [1.07, 0.96, 0.78], [0.55, 0.50, 0.44], "#e9d8b9", 3.5, 0.95, 0, 0.9],
  [17.6, [1.05, 0.84, 0.58], [0.40, 0.35, 0.29], "#dec49c", 2.7, 0.75, 0.25, 1],
  [18.8, [0.50, 0.45, 0.38], [0.30, 0.29, 0.27], "#8a8171", 0, 0.62, 0.72, 0],
  [20, [0.195, 0.275, 0.31], [0.10, 0.145, 0.165], "#34454a", 0.8, 0.46, 1, 0.8],
  [24, [0.195, 0.275, 0.31], [0.10, 0.145, 0.165], "#34454a", 0.8, 0.46, 1, 0.8],
];
const SKIES = KEYS.map((k) => new THREE.Color(k[3]));

export type Uniforms = Record<string, THREE.IUniform>;

/** The light of the hour, written into uniforms the whole scene reads. */
export class Hour {
  readonly uniforms = {
    uLight: { value: new THREE.Vector3(1, 1, 1) }, uShade: { value: new THREE.Vector3(1, 1, 1) }, uNight: { value: 0 },
    uSun: { value: new THREE.Vector3(-0.6, 0.5, -0.6) }, uRelief: { value: 0 }, uSky: { value: new THREE.Color("#e4dccb") },
    uLamp: { value: new THREE.Vector3() }, uGlow: { value: 0 }, uPool: { value: 1 }, uRipple: { value: 0 }, uVeil: { value: 0 }, uBeam: { value: 1 }, uEdge: { value: 0 },
  };
  sun = 3.3;
  fill = 1.45;

  set(hour: number) {
    const h = ((hour % 24) + 24) % 24, u = this.uniforms;
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1][0] <= h) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = THREE.MathUtils.smoothstep(h, a[0], b[0]), mix = (n: 4 | 5 | 6 | 7) => a[n] + (b[n] - a[n]) * t;
    u.uLight.value.fromArray(a[1]).lerp(new THREE.Vector3().fromArray(b[1]), t);
    u.uShade.value.fromArray(a[2]).lerp(new THREE.Vector3().fromArray(b[2]), t);
    u.uSky.value.copy(SKIES[i]).lerp(SKIES[i + 1], t);
    this.sun = mix(4); this.fill = mix(5); u.uNight.value = mix(6); u.uRelief.value = mix(7);
    // East to west by way of the north: relief lit from below reads inside out, so maps are lit from above.
    const day = (h - 5.2) / 13.6, up = day > 0 && day < 1;
    const way = THREE.MathUtils.degToRad(up ? 62 - 157 * day : -45), high = THREE.MathUtils.degToRad(up ? 15 + 30 * Math.sin(Math.PI * day) : 36);
    u.uSun.value.set(Math.sin(way) * Math.cos(high), Math.sin(high), -Math.cos(way) * Math.cos(high));
  }

  /** The word the page hangs its colours on. */
  get name(): "day" | "dusk" | "night" {
    const n = this.uniforms.uNight.value;
    return n > 0.5 ? "night" : n > 0.1 ? "dusk" : "day";
  }
}

export function dice(seed: string) {
  let s = 2166136261;
  for (const c of seed) s = Math.imul(s ^ c.charCodeAt(0), 16777619);
  return () => {
    s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909);
    return ((s ^= s >>> 16) >>> 0) / 4294967296;
  };
}

/** What the painted map says of a piece of land: water, and how green. */
export class Ground {
  private readonly data: Uint8ClampedArray;
  private readonly w = 1024;
  private readonly h = 640;
  /** The map comes upside down. */
  constructor(image: ImageBitmap) {
    const canvas = document.createElement("canvas");
    canvas.width = this.w; canvas.height = this.h;
    const ink = canvas.getContext("2d", { willReadFrequently: true })!;
    ink.setTransform(1, 0, 0, -1, 0, this.h);
    ink.drawImage(image, 0, 0, this.w, this.h);
    this.data = ink.getImageData(0, 0, this.w, this.h).data;
  }
  /** u and v run from 0 to 1 across the map. */
  at(u: number, v: number): { water: number; green: number } {
    const x = Math.min(this.w - 1, Math.max(0, Math.floor(u * this.w))), y = Math.min(this.h - 1, Math.max(0, Math.floor(v * this.h))), k = (y * this.w + x) * 4;
    const [r, g, b] = [this.data[k], this.data[k + 1], this.data[k + 2]], water = THREE.MathUtils.smoothstep(b - r, 4, 34);
    return { water, green: (1 - water) * THREE.MathUtils.smoothstep(g - r, -5, 5) };
  }
}

/** How much of each there is: snow, rain, blown dust, mist. */
export type Weather = [snow: number, rain: number, dust: number, mist: number];
const PARTS = 48;

/** The weather along a road, from the land it crosses. */
export function weatherAlong(seed: string, at: (t: number) => { metres: number; water: number; green: number; coast: number }): (t: number) => Weather {
  const roll = dice(seed), step = THREE.MathUtils.smoothstep;
  const chance = [0.95, 0.8, 0.6, 0.8].map((p) => (roll() < p ? 0.6 + roll() * 0.4 : 0)), shift = roll() * 9, fallback = 0.6 + roll() * 0.3;
  const make = () => Array.from({ length: PARTS + 1 }, (_, i): Weather => {
    const t = i / PARTS, { metres, water, green, coast } = at(t), high = step(metres, 1100, 1800), sea = Math.max(water, coast);
    // It comes and goes.
    const spell = (k: number) => step(Math.sin(t * 9 + shift + k * 2.1) + 0.45 * Math.sin(t * 21 + shift * k), -0.5, 0.5);
    return [
      high * chance[0], green * (1 - high) * chance[1] * spell(1),
      (1 - green) * (1 - sea) * (1 - step(metres, 700, 1300)) * chance[2] * spell(2),
      Math.max(sea * chance[3], high * 0.65 * chance[0]) * (0.4 + 0.6 * spell(3)),
    ];
  });
  let raw = make();
  // A road where the dice left nothing gets the weather its land has most of.
  if (Math.max(...raw.flat()) < 0.4) {
    chance.fill(1);
    const sum = make().reduce<number[]>((all, now) => all.map((v, k) => v + now[k]), [0, 0, 0, 0]), most = sum.indexOf(Math.max(...sum));
    chance.forEach((_, k) => { chance[k] = k === most ? fallback : 0; });
    raw = make();
  }
  // A change of weather takes a while.
  const soft = raw.map((_, i) => [0, 1, 2, 3].map((k) => { let sum = 0; for (let j = -3; j <= 3; j++) sum += raw[Math.min(PARTS, Math.max(0, i + j))][k]; return sum / 7; }) as Weather);
  return (t) => {
    const x = Math.min(PARTS - 0.001, Math.max(0, t * PARTS)), i = Math.floor(x);
    return soft[i].map((v, k) => v + (soft[i + 1][k] - v) * (x - i)) as Weather;
  };
}

/** Falling and blowing things: strokes of rain, flakes, grains. They live in a box that goes with him, but keep their place over the land. */
export class Falling {
  readonly group = new THREE.Group();
  private readonly kinds: THREE.Object3D[] = [];
  constructor(uniforms: Uniforms, small: boolean) {
    const roll = dice("weather");
    const vertex = (kind: 0 | 1 | 2) => /* glsl */ `
      attribute vec4 seed; uniform vec3 uFocus; uniform vec4 uWeather; uniform float uTime, uPixels; varying float vOn;
      ${NOISE}
      const vec3 BOX = vec3(26.0, 6.0, 26.0);
      void main() {
        vec3 wind = ${["vec3(0.5, -0.55, 0.3)", "vec3(1.4, -7.5, 0.7)", "vec3(2.6, -0.05, 1.1)"][kind]};
        vec3 p = seed.xyz * BOX + wind * uTime * (0.75 + 0.5 * fract(seed.x * 91.7));
        ${kind === 0 ? "p.xz += 0.35 * sin(uTime * 0.9 + seed.zx * 40.0);" : ""}
        ${kind === 2 ? "p.y += 0.25 * sin(uTime * 1.3 + seed.x * 60.0);" : ""}
        vec3 corner = vec3(uFocus.x, uFocus.y + ${kind === 2 ? "0.9" : "2.4"}, uFocus.z) - BOX * vec3(0.5, ${kind === 2 ? "0.18" : "0.5"}, 0.5);
        p = corner + mod(p - corner, BOX) * vec3(1.0, ${kind === 2 ? "0.3" : "1.0"}, 1.0);
        float far = distance(p.xz, uFocus.xz) / 13.0;
        vOn = uWeather.${["x", "y", "z"][kind]} * (1.0 - smoothstep(0.55, 1.0, far));
        ${kind === 1 ? "vOn *= smoothstep(0.35, 0.6, noise(p.xz * 0.32 + uTime * 0.12)); p -= normalize(wind) * seed.w * 0.26;" : ""}
        vec4 q = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * q;
        vOn *= smoothstep(0.6, 2.5, -q.z);
        gl_PointSize = clamp(uPixels * ${kind === 2 ? "0.016" : "0.05"} * (0.6 + 0.8 * seed.w) / -q.z, 1.0, uPixels * 0.007);
      }`;
    const fragment = (kind: 0 | 1 | 2) => /* glsl */ `
      uniform float uNight; uniform vec3 uLight; varying float vOn;
      void main() {
        ${kind === 1 ? "float a = 0.30;" : `float a = 1.0 - smoothstep(0.2, 1.0, length(gl_PointCoord - 0.5) * 2.0);`}
        vec3 c = ${["mix(vec3(1.0), vec3(0.62, 0.72, 0.92), uNight)", "mix(vec3(0.16, 0.24, 0.29), vec3(0.50, 0.62, 0.80), uNight)", "vec3(0.62, 0.42, 0.24) * mix(vec3(1.0), uLight, 0.8)"][kind]};
        gl_FragColor = vec4(c, a * vOn * ${["0.95", "1.0", "0.5"][kind]});
        #include <colorspace_fragment>
      }`;
    for (const kind of [0, 1, 2] as const) {
      const count = Math.round([2600, 3000, 1000][kind] * (small ? 0.45 : 1)), ends = kind === 1 ? 2 : 1, seed = new Float32Array(count * ends * 4);
      for (let i = 0; i < count; i++) {
        const s = [roll(), roll(), roll()], w = roll();
        for (let e = 0; e < ends; e++) seed.set([...s, kind === 1 ? e : w], (i * ends + e) * 4);
      }
      const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * ends * 3), 3)).setAttribute("seed", new THREE.BufferAttribute(seed, 4));
      const material = new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, vertexShader: vertex(kind), fragmentShader: fragment(kind) });
      const mesh = kind === 1 ? new THREE.LineSegments(geometry, material) : new THREE.Points(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 7;
      this.kinds.push(mesh);
      this.group.add(mesh);
    }
  }
  show(weather: Weather | null) { this.kinds.forEach((mesh, i) => { mesh.visible = weather !== null && weather[i] > 0.01; }); }
}

/** Lands under one rule for a span of years, in map pixels. */
export interface Realm { id: string; name: { ar: string; en: string }; from: number; to: number; rings: [number, number][][] }

const TINTS = ["#2a7480", "#c08a2a", "#b0503a", "#7c8a35", "#4a6496", "#8a5f3c", "#b5776c"];
const HUES = TINTS.map((tint) => [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16)));

/** One tint for each name, kept unlike those of its neighbours in the same age. For the map, and for a key beside it. */
export function realmColors(realms: Realm[]): Map<string, string> {
  const lands = new Map<string, { from: number; to: number; box: number[]; tint: number }>();
  for (const { name, from, to, rings } of realms) {
    const land = lands.get(name.en) ?? { from, to, box: [Infinity, Infinity, -Infinity, -Infinity], tint: 0 };
    land.from = Math.min(land.from, from); land.to = Math.max(land.to, to);
    for (const ring of rings) for (const [x, y] of ring) land.box = [Math.min(land.box[0], x), Math.min(land.box[1], y), Math.max(land.box[2], x), Math.max(land.box[3], y)];
    lands.set(name.en, land);
  }
  const done: { from: number; to: number; box: number[]; tint: number }[] = [], out = new Map<string, string>(), area = ({ box: [l, t, r, b] }: { box: number[] }) => (r - l) * (b - t);
  // The widest first, since they touch the most.
  for (const [name, land] of [...lands].sort((a, b) => area(b[1]) - area(a[1]))) {
    const cost = HUES.map((hue) => done.reduce((sum, other) => {
      if (other.from > land.to || other.to < land.from) return sum;
      const touch = other.box[0] < land.box[2] + 40 && other.box[2] > land.box[0] - 40 && other.box[1] < land.box[3] + 40 && other.box[3] > land.box[1] - 40;
      return sum + (touch ? 1 : 0.1) * Math.exp(-Math.hypot(...hue.map((v, i) => v - HUES[other.tint][i])) / 45);
    }, 0));
    land.tint = cost.indexOf(Math.min(...cost));
    done.push(land);
    out.set(name, TINTS[land.tint]);
  }
  return out;
}

/** The lands of a year as thin washes of colour: two sheets, one giving way to the other. */
export class Realms {
  readonly uniforms = { uRealmA: { value: null as THREE.Texture | null }, uRealmB: { value: null as THREE.Texture | null }, uRealmMix: { value: 0 }, uRealms: { value: 0 } };
  private readonly sheets = [0, 1].map(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024; canvas.height = 640;
    const map = new THREE.CanvasTexture(canvas);
    map.flipY = false;
    map.colorSpace = THREE.SRGBColorSpace;
    return { map, canvas };
  });
  private all: Realm[] = [];
  private tints = new Map<string, string>();
  private drawn = "";
  private front = 0;
  on = false;
  active = new Set<string>();
  constructor() { this.uniforms.uRealmA.value = this.sheets[0].map; this.uniforms.uRealmB.value = this.sheets[1].map; }

  set(realms: Realm[]) { this.all = realms; this.tints = realmColors(realms); this.drawn = ""; }
  tint(realm: Realm) { return this.tints.get(realm.name.en)!; }

  /** Says whether something is still changing. */
  tend(year: number, step: number, still: boolean): boolean {
    const u = this.uniforms, want = this.on ? 1 : 0;
    u.uRealms.value = still ? want : THREE.MathUtils.clamp(u.uRealms.value + Math.sign(want - u.uRealms.value) * step * 1.4, 0, 1);
    if (!this.on && !u.uRealms.value) return false;
    const to = this.front, moving = u.uRealmMix.value !== to;
    if (moving) u.uRealmMix.value = still ? to : to ? Math.min(1, u.uRealmMix.value + step * 1.1) : Math.max(0, u.uRealmMix.value - step * 1.1);
    // A change waits until the last one has settled, or quick years would flash.
    const now = this.all.filter((realm) => year >= realm.from && year < realm.to + 1), key = now.map((realm) => realm.id).join() || "none";
    if (key !== this.drawn && u.uRealmMix.value === to) {
      this.drawn = key;
      this.active = new Set(now.map((realm) => realm.id));
      this.front = 1 - this.front;
      const { canvas, map } = this.sheets[this.front], ink = canvas.getContext("2d")!;
      ink.clearRect(0, 0, 1024, 640);
      for (const realm of now) {
        ink.beginPath();
        for (const ring of realm.rings) { ring.forEach(([x, y], i) => (i ? ink.lineTo(x / 4, y / 4) : ink.moveTo(x / 4, y / 4))); ink.closePath(); }
        ink.fillStyle = this.tint(realm);
        ink.fill("evenodd");
      }
      map.needsUpdate = true;
      return true;
    }
    return moving || u.uRealms.value !== want;
  }
  dispose() { for (const { map } of this.sheets) map.dispose(); }
}

/** The shaft of sun that stands on the pool, with dust turning in it, and now and then a flock of birds. The first things a slow device goes without. */
export class Shaft {
  readonly group = new THREE.Group();
  private readonly birds: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly flight = { uFrom: { value: new THREE.Vector3() }, uFlown: { value: 1 }, uSpan: { value: 1 }, uTurn: { value: 0 } };
  constructor(uniforms: Uniforms, small: boolean) {
    const roll = dice("shaft"), way = /* glsl */ `
      uniform vec3 uSun, uLamp; uniform float uBeam, uVeil, uNight, uAway, uTime;
      /* Never so low that it would lie along the ground. */
      vec3 upward() { return normalize(vec3(uSun.x, max(uSun.y, 0.62) + 0.35, uSun.z)); }`;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 40, 8, true).translate(0, 0.5, 0), new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying float vUp, vEdge, vWay; ${way}
        void main() {
          vec3 up = upward(), at = uLamp + vec3(position.x, 0.0, position.z) * uBeam * mix(0.86, 0.60, position.y) + up * position.y * uAway * 0.62;
          vec3 n = normalize(vec3(position.x, 0.0, position.z)), eye = normalize(cameraPosition - at);
          vec3 flatEye = normalize(eye - up * dot(eye, up));
          vEdge = abs(dot(normalize(n - up * dot(n, up)), flatEye)); vUp = position.y; vWay = atan(position.z, position.x);
          gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vUp, vEdge, vWay; uniform float uVeil, uNight, uTime; ${NOISE}
        void main() {
          float rays = 0.55 + 1.5 * noise(vec2(vWay * 5.0, uTime * 0.10)) * noise(vec2(vWay * 8.0 + 4.0, uTime * 0.07 + 9.0));
          float a = pow(clamp(vEdge, 0.0, 1.0), 2.2) * smoothstep(0.0, 0.10, vUp) * pow(clamp(1.0 - vUp, 0.0, 1.0), 1.25) * rays * uVeil * (1.0 - uNight);
          gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * a * 0.085, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    const seed = new Float32Array((small ? 60 : 150) * 3).map(() => roll());
    const motes = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(seed, 3)), new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uPixels; varying float vOn; ${way}
        void main() {
          float t = fract(position.y + uTime * 0.012 * (0.5 + position.x)), a = position.x * 6.2832 + uTime * 0.05, r = sqrt(position.z) * uBeam * 0.8;
          vec3 at = uLamp + vec3(cos(a) * r, 0.0, sin(a) * r) + upward() * t * uAway * 0.30;
          vOn = uVeil * (1.0 - uNight) * smoothstep(0.0, 0.15, t) * (1.0 - t) * (0.55 + 0.45 * sin(uTime * (0.6 + position.z) + position.x * 50.0));
          gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
          gl_PointSize = uPixels * (0.0022 + 0.0030 * position.z);
        }`,
      fragmentShader: /* glsl */ `
        varying float vOn;
        void main() {
          gl_FragColor = vec4(vec3(1.0, 0.86, 0.60) * vOn * (1.0 - smoothstep(0.1, 1.0, length(gl_PointCoord - 0.5) * 2.0)) * 0.55, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    // A bird is two strokes that open and close.
    const flock = 34, at = new Float32Array(flock * 18), own = new Float32Array(flock * 18);
    for (let i = 0; i < flock; i++) {
      const me = [roll(), roll(), roll()];
      [[0, 0.35], [0, -0.35], [1, -0.55], [0, 0.35], [0, -0.35], [-1, -0.55]].forEach(([x, z], k) => { at.set([x, 0, z], (i * 6 + k) * 3); own.set(me, (i * 6 + k) * 3); });
    }
    this.birds = new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(at, 3)).setAttribute("own", new THREE.BufferAttribute(own, 3)), new THREE.ShaderMaterial({
      uniforms: { ...uniforms, ...this.flight }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec3 own; uniform vec3 uFrom; uniform float uFlown, uSpan, uTurn, uTime; varying float vOn;
        void main() {
          // They come in from one side, turn once over the town, and are gone.
          float t = uFlown + (own.x - 0.5) * 0.10, a = uTurn + t * 5.2, wide = uSpan * (0.62 + 1.5 * pow(abs(t - 0.5) * 2.0, 3.0));
          vec3 mid = uFrom + vec3(cos(a) * wide, uSpan * (0.52 + 0.10 * sin(t * 7.0)), sin(a) * wide);
          mid += (own.zxy - 0.5) * uSpan * vec3(0.46, 0.20, 0.46) + 0.03 * uSpan * sin(uTime * 0.8 + own * 30.0);
          vec2 ahead = normalize(vec2(-sin(a), cos(a)));
          float size = uSpan * (0.012 + 0.006 * own.y), beat = sin(uTime * (9.0 + 3.0 * own.z) + own.x * 40.0) * step(0.25, fract(uTime * 0.25 + own.y));
          vec3 p = vec3(position.x, abs(position.x) * (0.25 + 0.55 * beat), position.z) * size;
          mid += vec3(ahead.y * p.x + ahead.x * p.z, p.y, -ahead.x * p.x + ahead.y * p.z);
          vOn = smoothstep(0.0, 0.12, uFlown) * (1.0 - smoothstep(0.86, 1.0, uFlown));
          vec4 near = viewMatrix * vec4(mid, 1.0);
          // One that flies at the camera is gone before it fills the picture.
          vOn *= smoothstep(30.0 * size, 70.0 * size, -near.z);
          gl_Position = projectionMatrix * near;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLight; varying float vOn;
        void main() {
          gl_FragColor = vec4(vec3(1.0, 0.97, 0.90) * uLight, vOn * 0.92);
          #include <colorspace_fragment>
        }`,
    }));
    this.birds.renderOrder = 8; beam.renderOrder = 6; motes.renderOrder = 7;
    for (const mesh of [beam, motes, this.birds]) { mesh.frustumCulled = false; this.group.add(mesh); }
  }

  /** A flock, if the dice allow one here. */
  release(over: THREE.Vector3, span: number, seed: string, chance: number) {
    const roll = dice(`birds:${seed}`);
    if (roll() > chance || this.flight.uFlown.value < 1) return;
    this.flight.uFrom.value.copy(over);
    this.flight.uSpan.value = span;
    this.flight.uTurn.value = roll() * Math.PI * 2;
    this.flight.uFlown.value = 0;
  }

  tend(step: number, on: boolean, veil: number) {
    this.flight.uFlown.value = Math.min(1, this.flight.uFlown.value + step / 11);
    this.birds.visible = this.flight.uFlown.value < 1;
    this.group.visible = on && (veil > 0.01 || this.birds.visible);
  }
}
