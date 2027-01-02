import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { NOISE, type Uniforms } from "./atmosphere";
import { layered } from "./real/land";
import { GIVING } from "./tiles";

/**
 * The travel map as the real earth, for a device that can carry it: unlit ground, its slopes and
 * its water (scripts/rijal/real_world.py), lit here by the sun of the hour. Weak machines keep the
 * painted sheet of painting.ts. What is told on the map is the same on both.
 * A phone (`small`) gets sheets of half the size, and a shader that looks less often at each thing:
 * the same land, light and water, with less to fetch and less to work out.
 */

const DIR = "/rijal/world/real/";
export const EARTH_PARTS = ["land", "form", "wet"] as const;
export type Part = (typeof EARTH_PARTS)[number];
export type EarthSheet = Record<Part, ImageBitmap>;

/** The three pictures of a piece of land, top row first. */
export async function loadEarth(name: string): Promise<EarthSheet> {
  const [land, form, wet] = await Promise.all(EARTH_PARTS.map(async (part) => {
    const file = await fetch(`${DIR}${name}-${part}.webp`);
    if (!file.ok) throw new Error(`${name}-${part} ${file.status}`);
    return createImageBitmap(await file.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  }));
  return { land, form, wet };
}

/** Once the graphics card has it, the copy in memory is let go. */
export function sheetOf(image: ImageBitmap, part: Part, sharp: number): THREE.Texture {
  const map = new THREE.Texture(image);
  if (part === "land") map.colorSpace = THREE.SRGBColorSpace; else map.format = THREE.RedFormat;
  map.flipY = false;
  map.unpackAlignment = 1;
  map.anisotropy = sharp;
  map.onUpdate = () => image.close();
  map.needsUpdate = true;
  return map;
}

/** Photographs of broken ground, for what the survey does not know: its colour divided by its mean, and how it leans. */
export async function loadClose(small: boolean): Promise<[ImageBitmap, ImageBitmap]> {
  const one = async (name: string) => { const file = await fetch(small ? `${DIR}small-${name}.webp` : `/rijal/real/${name}.webp`); if (!file.ok) throw new Error(`${name} ${file.status}`); return createImageBitmap(await file.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" }); };
  return Promise.all([one("rock"), one("rock-n")]);
}
export function closeOf(image: ImageBitmap, paint: boolean, sharp: number): THREE.Texture {
  const map = new THREE.Texture(image);
  if (paint) map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = false; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = sharp;
  map.onUpdate = () => image.close();
  map.needsUpdate = true;
  return map;
}

/** Uneven tones that repeat: a broad and a fine one, and the slope of soft humps. */
export function unevenness(): THREE.DataTexture {
  const side = 256, data = new Uint8Array(side * side * 4);
  const field = (o: number, k: number) => {
    const f = new Float32Array(side * side);
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const u = i / side, v = j / side, a = (x: number, y: number) => layered(x * k + o, y * k + o * 1.7, 5);
      f[j * side + i] = (a(u, v) * (1 - u) + a(u - 1, v) * u) * (1 - v) + (a(u, v - 1) * (1 - u) + a(u - 1, v - 1) * u) * v;
    }
    return f;
  };
  const broad = field(3.1, 5), fine = field(40.7, 13), hump = field(77.3, 10), byte = (v: number) => Math.max(0, Math.min(255, v)), stretch = (v: number) => byte(((v - 0.5) * 2.1 + 0.5) * 255);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const k = j * side + i, h = (a: number, b: number) => hump[((b + side) % side) * side + ((a + side) % side)];
    data.set([stretch(broad[k]), stretch(fine[k]), byte(127.5 - (h(i + 1, j) - h(i - 1, j)) * 1500), byte(127.5 - (h(i, j + 1) - h(i, j - 1)) * 1500)], k * 4);
  }
  const map = new THREE.DataTexture(data, side, side);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = true; map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}

// ---- the light of the hour

type Key = [hour: number, sun: number[], sky: number[], haze: number[], dust: number[]];
/** What comes from the sun or the moon, what comes from the sky, the colour of the far air, and of the air towards the sun. */
const KEYS: Key[] = [
  [0, [0.100, 0.145, 0.225], [0.022, 0.035, 0.060], [0.020, 0.034, 0.058], [0.034, 0.050, 0.078]],
  [4.2, [0.100, 0.145, 0.225], [0.022, 0.035, 0.060], [0.020, 0.034, 0.058], [0.034, 0.050, 0.078]],
  [5.2, [0.02, 0.02, 0.02], [0.085, 0.105, 0.16], [0.17, 0.17, 0.21], [0.55, 0.28, 0.16]],
  [6.4, [1.80, 1.02, 0.54], [0.15, 0.19, 0.28], [0.42, 0.37, 0.35], [1.25, 0.68, 0.34]],
  [8.2, [2.20, 1.68, 1.17], [0.155, 0.225, 0.345], [0.36, 0.43, 0.52], [1.05, 0.82, 0.60]],
  [11, [2.35, 1.86, 1.34], [0.165, 0.245, 0.375], [0.36, 0.46, 0.58], [0.86, 0.80, 0.70]],
  [14, [2.35, 1.84, 1.30], [0.165, 0.245, 0.375], [0.36, 0.46, 0.58], [0.88, 0.80, 0.68]],
  [16, [2.30, 1.58, 0.96], [0.155, 0.22, 0.34], [0.40, 0.42, 0.47], [1.20, 0.82, 0.50]],
  [17.6, [1.80, 0.95, 0.44], [0.15, 0.18, 0.27], [0.42, 0.34, 0.32], [1.25, 0.60, 0.27]],
  [18.8, [0.02, 0.02, 0.02], [0.080, 0.095, 0.15], [0.16, 0.15, 0.19], [0.50, 0.24, 0.14]],
  [19.8, [0.100, 0.145, 0.225], [0.022, 0.035, 0.060], [0.020, 0.034, 0.058], [0.034, 0.050, 0.078]],
  [24, [0.100, 0.145, 0.225], [0.022, 0.035, 0.060], [0.020, 0.034, 0.058], [0.034, 0.050, 0.078]],
];

/** The sun here stands lower than that of the painted map: long shadows are what makes land look real. */
export class Daylight {
  readonly uniforms = { uSunlight: { value: new THREE.Vector3(2, 1.5, 1) }, uSkylight: { value: new THREE.Vector3(0.2, 0.3, 0.4) }, uHaze: { value: new THREE.Vector3() }, uDust: { value: new THREE.Vector3() } };
  /** Writes its own light over what the painted map takes for the same hour. */
  set(hour: number, air: Uniforms) {
    const h = ((hour % 24) + 24) % 24, u = this.uniforms;
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1][0] <= h) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = THREE.MathUtils.smoothstep(h, a[0], b[0]), to = new THREE.Vector3();
    [u.uSunlight, u.uSkylight, u.uHaze, u.uDust].forEach(({ value }, k) => value.fromArray(a[k + 1] as number[]).lerp(to.fromArray(b[k + 1] as number[]), t));
    const day = (h - 5.2) / 13.6, up = day > 0 && day < 1, way = THREE.MathUtils.degToRad(up ? 74 - 176 * day : -52), high = THREE.MathUtils.degToRad(up ? 6 + 18 * Math.sin(Math.PI * day) : 31);
    (air.uSun.value as THREE.Vector3).set(Math.sin(way) * Math.cos(high), Math.sin(high), -Math.cos(way) * Math.cos(high));
    // What is laid flat on the land takes the same light.
    (air.uShade.value as THREE.Vector3).copy(u.uSkylight.value).multiplyScalar(1.25);
    (air.uLight.value as THREE.Vector3).copy(u.uSunlight.value).multiplyScalar(Math.sin(high) + 0.18).add(air.uShade.value as THREE.Vector3);
    (air.uSky.value as THREE.Color).setRGB(u.uHaze.value.x, u.uHaze.value.y, u.uHaze.value.z);
  }
}

// ---- the land and the water

const LIGHT = /* glsl */ `
  uniform vec3 uSunlight, uSkylight, uHaze, uDust;
  uniform sampler2D uUneven;
  vec2 humps(vec2 p) { return texture2D(uUneven, p).ba * 2.0 - 1.0; }
  /* The air far off: blue, and golden towards the sun. */
  vec3 rim(vec3 way, vec3 sun) { return mix(uHaze, uDust, pow(max(dot(way, sun), 0.0), 3.0) * 0.75); }
  vec3 above(vec3 way, vec3 sun) {
    float up = clamp(way.y, 0.0, 1.0);
    return mix(rim(way, sun), uSkylight * vec3(0.95, 1.20, 1.55), 1.0 - exp(-up * 4.2)) + uDust * 0.30 * pow(max(dot(way, sun), 0.0), 24.0);
  }
  /* Air between the eye and a place. */
  vec3 aired(vec3 c, vec3 way, vec3 sun, float much) { return mix(c, rim(way, sun), much); }`;

/** The same air for what stands on the land. `at`: where it is. */
export const FAR = /* glsl */ `
  uniform vec3 uHaze; uniform float uReach;
  float afar(vec3 at) { vec3 way = at - cameraPosition; float eye = length(way); return (1.0 - exp(-pow(eye / (uReach * 1.5 + 20.0), 2.0))) * mix(1.0, 0.22, smoothstep(0.35, 0.9, -way.y / eye)); }`;

/** The clouds, seen from above and cast on the land: one field for both. */
const CLOUDS = /* glsl */ `
  /* They keep clear of what is looked at: far off on a journey, near the middle when the whole land is seen. */
  float aloof(vec2 p) { float whole = smoothstep(26.0, 50.0, uAway); return smoothstep(mix(0.40, 0.02, whole), mix(0.95, 0.20, whole), distance(p, uFocus.xz) / uReach) * smoothstep(9.0, 30.0, uAway); }
  float heap(vec2 p, float t, float fine) {
    p = mat2(0.8, 0.6, -0.6, 0.8) * p + vec2(t * 0.055, t * 0.018);
    vec2 bent = p + (texture2D(uUneven, p / 47.0 + 0.3).ba - 0.5) * 1.6;
    // Where there is cloud at all, and the heaps it is made of.
    float bank = texture2D(uUneven, bent / 71.0).r, a = smoothstep(0.42, 0.80, bank) * 0.46 - 0.16 * smoothstep(0.60, 0.42, bank) + texture2D(uUneven, bent.yx / 27.0 + 0.17).g * 0.28 + texture2D(uUneven, bent / 11.9 + 0.61).g * 0.17;
    a += fine > 0.5 ? texture2D(uUneven, bent.yx / 4.7 + t * 0.002).g * 0.09 + (texture2D(uUneven, bent / 1.9).g - 0.5) * 0.05 : 0.045;
    return a;
  }
  float shadeOf(vec2 p, float t) { return smoothstep(0.42, 0.53, heap(p, t, 0.0)); }`;

export interface EarthInputs { close: THREE.Texture[]; land: THREE.IUniform; form: THREE.IUniform; wet: THREE.IUniform; near: { box: THREE.IUniform; on: THREE.IUniform; land: THREE.IUniform; form: THREE.IUniform; wet: THREE.IUniform }[] }

/** `marks`: what the page draws on the land, the same as on the painted sheet. `lift`: scene units for a metre. */
export function earthStuff(shared: Uniforms, { close, land, form, wet, near }: EarthInputs, heights: THREE.Texture, air: string, marks: string, lift: number, small: boolean): THREE.ShaderMaterial {
  const casts = small ? 11 : 30;
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared, uHeights: { value: heights }, uLand: land, uForm: form, uWet: wet, uStone: { value: close[0] }, uStoneN: { value: close[1] },
      uLandA: near[0].land, uFormA: near[0].form, uWetA: near[0].wet, uBoxA: near[0].box, uOnA: near[0].on,
      uLandB: near[1].land, uFormB: near[1].form, uWetB: near[1].wet, uBoxB: near[1].box, uOnB: near[1].on,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vAt;
      ${small ? GIVING : ""}
      void main() { vUv = uv; vAt = position; gl_Position = ${small ? "giving(position)" : "projectionMatrix * modelViewMatrix * vec4(position, 1.0)"}; }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uStone, uStoneN, uLand, uForm, uWet, uLandA, uFormA, uWetA, uLandB, uFormB, uWetB; uniform vec4 uBoxA, uBoxB; uniform float uOnA, uOnB;
      uniform sampler2D uHeights, uRealmA, uRealmB; uniform vec4 uWeather, uEvent; uniform float uRealmMix, uRealms;
      uniform vec3 uSky, uFocus; uniform float uTime, uReach, uAway, uRelief, uRipple;
      varying vec2 vUv; varying vec3 vAt;
      ${NOISE}
      ${air}
      ${LIGHT}
      ${CLOUDS}
      float tall(vec2 p) { return texture2D(uHeights, p / vec2(160.0, 100.0) + 0.5).r; }
      float pen(float d, float r, float px) { return 1.0 - smoothstep(0.5, 1.5, abs(d - r) / px); }
      /* One of several sheets that lie over one another in a picture. */
      float leaf(sampler2D map, vec2 q, float i, float n) { return texture2D(map, vec2(q.x, (clamp(q.y, 0.0015, 0.9985) + i) / n)).r; }
      float let(float s) { s = s * 2.0 - 1.0; return sign(s) * s * s * 2600.0; }
      void sheet(sampler2D a, sampler2D b, sampler2D w, vec2 q, float much, inout vec3 paint, inout vec3 shape, inout vec2 water) {
        if (much <= 0.0) return;
        paint = mix(paint, texture2D(a, q).rgb, much);
        shape = mix(shape, vec3(let(leaf(b, q, 0.0, 3.0)), let(leaf(b, q, 1.0, 3.0)), leaf(b, q, 2.0, 3.0)), much);
        water = mix(water, vec2(leaf(w, q, 0.0, 2.0), leaf(w, q, 1.0, 2.0)), much);
      }
      float within(vec2 p, float on) { vec2 e = min(p, 1.0 - p); return on * smoothstep(0.0, 0.2, min(e.x, e.y) + (texture2D(uUneven, vAt.xz / 5.3).r - 0.5) * 0.08); }
      /* Whether the sun comes over the land between: a soft edge, the softer the farther off the ridge is. */
      float shone(vec2 p, float here) {
        float flatly = length(uSun.xz), climb = uSun.y / flatly, open = 1.0; vec2 way = uSun.xz / flatly;
        for (int i = 0; i < ${casts}; i++) {
          float d = 0.08 + 5.0 * pow((float(i) + 0.5) / ${casts}.0, 1.5);
          open = min(open, 0.5 + (here + d * climb - tall(p + way * d)) / (0.045 + d * 0.085));
        }
        return smoothstep(0.0, 1.0, open);
      }
      /* A photograph laid again and again, each time from another place, so that no pattern shows. */
      vec4 strewn(sampler2D map, vec2 p, float k) {
        float l = k * 9.0, i = floor(l), f = l - i; vec2 a = sin(vec2(3.0, 7.0) * i), b = sin(vec2(3.0, 7.0) * (i + 1.0)), dx = dFdx(p), dy = dFdy(p);
        vec4 u = textureGrad(map, p + a, dx, dy), v = textureGrad(map, p + b, dx, dy);
        return mix(u, v, smoothstep(0.2, 0.8, f - 0.15 * dot(u.rgb - v.rgb, vec3(1.0))));
      }
      /* Bushes, each with its shade beside it. x: leaves, y: shade. */
      vec2 bushes(vec2 p, float size, float many) {
        vec2 i = floor(p / size), h = vec2(hash(i), hash(i + 19.7)); float r = (0.07 + 0.11 * h.x * h.y) * size;
        vec2 o = p - (i + 0.5 + (h - 0.5) * 0.5) * size, way = uSun.xz / max(length(uSun.xz), 0.01); float long_ = min(r * 1.2 * length(uSun.xz) / max(uSun.y, 0.1), size * 0.22), on = step(hash(i + 7.3), many);
        float t = clamp(-dot(o, way), 0.0, long_); r *= 0.45 + 1.1 * texture2D(uUneven, p / size * 0.14).g;
        float px = max(length(fwidth(p)) * 0.5, r * 0.25);
        return on * vec2(1.0 - smoothstep(r - px, r + px, length(o)), 1.0 - smoothstep(r - px, r + px, length(o + way * t)));
      }
      void main() {
        vec2 q = vAt.xz / vec2(160.0, 100.0) + 0.5;
        vec3 paint = vec3(0.0), shape = vec3(0.0); vec2 water = vec2(0.0);
        sheet(uLand, uForm, uWet, q, 1.0, paint, shape, water);
        vec2 a = (vAt.xz - uBoxA.xy) / uBoxA.zw, b = (vAt.xz - uBoxB.xy) / uBoxB.zw;
        sheet(uLandA, uFormA, uWetA, a, within(a, uOnA), paint, shape, water);
        sheet(uLandB, uFormB, uWetB, b, within(b, uOnB), paint, shape, water);

        vec3 look = vAt - cameraPosition; float eye = length(look); look /= eye;
        // How much of the land one dot of the screen covers.
        float dot_ = max(length(fwidth(vAt.xz)), 1e-5), close = 1.0 - smoothstep(10.0, 30.0, eye);
        float off = (0.5 - water.x) * 24.0 / 25.6;
        float ragged = (texture2D(uUneven, vAt.xz / 2.1).g - 0.5) * 0.035 + (texture2D(uUneven, vAt.xz / 0.53).g - 0.5) * 0.012;
        float sea = smoothstep(-dot_ * 0.7, dot_ * 0.7, off + ragged * close), stream = smoothstep(0.11, 0.26, water.y) * (1.0 - sea), flood = max(sea, stream);

        // ---- the ground
        float steep = length(shape.xy), rock = smoothstep(120.0, 620.0, steep), green = smoothstep(-0.01, 0.06, paint.g - paint.r);
        vec2 slope = shape.xy * ${(lift * 25.6 * 0.62).toFixed(6)};
        slope = slope / (1.0 + length(slope) * 0.42);
        // Closer than the survey goes, rock breaks up and sand lies in waves.
        vec2 wind = mat2(0.86, 0.51, -0.51, 0.86) * vAt.xz;
        vec2 broken = humps(vAt.xz / 3.7) * 0.5 + humps(vAt.zx / 1.31 + 0.4) * 0.5 + humps(vAt.xz / 0.47 + 0.7) * 0.42;
        vec2 waves = humps(wind / vec2(1.05, 3.4)) * 0.6 + humps(wind / vec2(0.31, 1.2) + 0.3) * 0.34 + humps(vAt.xz / 7.9) * 0.55;
        float detail = 1.0 - smoothstep(16.0, 60.0, eye);
        slope -= mix(waves * 0.16 * (1.0 - green * 0.5), broken * 0.55, rock) * detail;
        // What a camera at this height would see: broken stone, gullies, patches of gravel.
        float where = texture2D(uUneven, vAt.xz / 29.0).r, near_ = 1.0 - smoothstep(9.0, 26.0, eye), stony = mix(0.45, 1.0, max(rock, smoothstep(0.5, 0.75, texture2D(uUneven, vAt.zx / 6.7).r)));
        vec3 tone = vec3(1.0);
        if (near_ > 0.01) {
          ${small ? /* glsl */ `
          tone = mix(vec3(1.0), pow(strewn(uStone, vAt.xz / 1.7, where).rgb / vec3(0.226, 0.141, 0.081), vec3(1.25)), near_ * stony * 0.75);
          slope -= (strewn(uStoneN, vAt.xz / 1.7, where).rg - 0.5) * 2.1 * near_ * stony;` : /* glsl */ `
          vec4 s1 = strewn(uStone, vAt.xz / 2.3, where), s2 = strewn(uStone, vAt.zx / 0.61, where + 0.37); vec2 t1 = strewn(uStoneN, vAt.xz / 2.3, where).rg - 0.5, t2 = strewn(uStoneN, vAt.zx / 0.61, where + 0.37).gr - 0.5;
          tone = mix(vec3(1.0), pow(s1.rgb / vec3(0.226, 0.141, 0.081), vec3(0.95)) * pow(s2.rgb / vec3(0.226, 0.141, 0.081), vec3(0.8)), near_ * stony * 0.75);
          slope -= (t1 * 1.5 + t2 * 1.1) * near_ * stony;`}
        }
        // Seas of sand here and there, with their crests across the wind; plains of gravel elsewhere.
        float sands = smoothstep(0.50, 0.72, texture2D(uUneven, vAt.zx / 41.0 + 0.13).r) * (1.0 - green) * (1.0 - rock) * smoothstep(0.12, 0.30, paint.r);
        vec2 dune = humps(wind / vec2(1.9, 6.1) + humps(vAt.xz / 9.0) * 0.06) * 0.85 + humps(wind / vec2(0.63, 1.7) + 0.2) * 0.5;
        slope -= dune * sands * (1.0 - smoothstep(26.0, 75.0, eye));
        slope -= green * (1.0 - rock) * (humps(vAt.xz / 0.62) * 0.55 + humps(vAt.zx / 0.23) * 0.45) * detail;
        float t1 = texture2D(uUneven, vAt.xz / 4.3).r, t2 = texture2D(uUneven, vAt.zx / 0.97 + 0.2).g, t3 = texture2D(uUneven, vAt.xz / 0.21).g;
        vec3 c = paint * (1.0 + ((t1 - 0.5) * 0.26 + (t2 - 0.5) * 0.20 + (t3 - 0.5) * 0.10 * close) * detail);
        c = mix(c, c * vec3(0.72, 0.70, 0.69), smoothstep(0.52, 0.78, t2 * 0.6 + t1 * 0.4) * (1.0 - green) * 0.45 * detail);
        float mid_ = (1.0 - smoothstep(26.0, 70.0, eye)) * max(rock, 0.35);
        if (mid_ > 0.01) { vec4 s3 = strewn(uStone, vAt.zx / 7.3, where + 0.71); tone *= mix(vec3(1.0), s3.rgb / vec3(0.226, 0.141, 0.081), mid_ * 0.55); slope -= (strewn(uStoneN, vAt.zx / 7.3, where + 0.71).gr - 0.5) * 1.7 * mid_; }
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
        c *= mix(tone, vec3(1.0), sands * 0.7);
        c *= mix(mix(vec3(0.76, 0.76, 0.78), vec3(1.10, 1.05, 0.98), smoothstep(0.25, 0.75, texture2D(uUneven, vAt.xz / 17.3 + 0.57).r)), vec3(1.12, 1.03, 0.90), sands);
        // Scrub: thick where the land is green, thin on sand, none on bare rock.
        float fine_ = 1.0 - smoothstep(0.004, 0.012, dot_), grown = (1.0 - rock * 0.7) * (0.06 + 0.85 * green) * smoothstep(0.38, 0.70, texture2D(uUneven, vAt.xz / 5.9 + 0.4).g);
        if (fine_ > 0.01) {
          vec2 b1 = bushes(vAt.xz, 0.062, grown), b2 = ${small ? "vec2(0.0)" : "bushes(mat2(0.8, 0.6, -0.6, 0.8) * vAt.xz + 3.1, 0.037, grown * 0.8)"}; float leaf_ = max(b1.x, b2.x), under = max(b1.y, b2.y);
          c *= 1.0 - under * 0.62 * fine_ * (1.0 - uNight * 0.6);
          c = mix(c, vec3(0.085, 0.092, 0.042) * (0.7 + 0.8 * t3), leaf_ * fine_ * 0.92);
        }
        c = mix(c, c * vec3(0.90, 0.92, 0.88), grown * (1.0 - fine_) * 0.5);
        // The wet edge of the land.
        c *= mix(1.0, 0.62, smoothstep(-0.10, -0.01, off) * (1.0 - sea) * close);
        if (uRealms > 0.002) {
          vec4 wash = mix(texture2D(uRealmA, q), texture2D(uRealmB, q), uRealmMix);
          c = mix(c, mix(c, wash.rgb / max(wash.a, 0.01) * dot(c, vec3(0.3, 0.55, 0.15)) * 3.4, 0.62), wash.a * uRealms * 0.8);
        }
        float about = exp(-pow(distance(vAt.xz, uFocus.xz) / 11.0, 2.0)); vec4 sort = uWeather * about;
        if (uWeather.x > 0.01) {
          float metres = vAt.y / ${lift}, lies = smoothstep(1250.0, 2100.0, metres + (t1 - 0.5) * 1100.0 - steep * 0.5);
          c = mix(c, vec3(0.86, 0.89, 0.93), lies * sort.x * 0.9);
        }
        c *= mix(vec3(1.0), vec3(0.62, 0.64, 0.68), sort.y);

        // ---- the light
        float here = tall(vAt.xz) + 0.012, sun = shone(vAt.xz, here);
        float cover = shadeOf(vAt.xz + uSun.xz / max(uSun.y, 0.25) * 1.6, uTime) * aloof(vAt.xz) * 0.72;
        cover = max(cover, 0.72 * clamp(dot(sort, vec4(0.9, 1.0, 0.45, 0.6)), 0.0, 1.0));
        sun *= 1.0 - cover;
        float open = smoothstep(0.16, 0.66, shape.z), ao = mix(0.34, 1.08, open);
        float face = max(dot(n, uSun), 0.0);
        // From the sunlit ground around some warmth comes back into the shade.
        vec3 back = uSunlight * uSun.y * vec3(0.50, 0.36, 0.24) * (0.10 + 0.34 * (1.0 - n.y)) * (1.0 - cover);
        vec3 lit = c * (uSunlight * face * sun * mix(1.0, 1.12, open) + (uSkylight * (0.55 + 0.45 * n.y) + back) * ao);
        // Leaves let light through.
        lit += c * green * uSunlight * sun * 0.10;

        // ---- the water
        if (flood > 0.001) {
          float calm = mix(1.0, 0.35, stream), t = uTime;
          vec2 w = humps(vAt.xz / 5.1 + vec2(t * 0.006, t * 0.003)) * 0.30 + humps(vAt.zx / 1.7 - vec2(t * 0.013, -t * 0.008)) * 0.34 + humps(vAt.xz / 0.57 + vec2(-t * 0.03, t * 0.022)) * 0.30 + humps(vAt.zx / 0.19 + vec2(t * 0.06, t * 0.05)) * 0.20;
          vec3 m = normalize(vec3(w.x * 0.15 * calm, 1.0, w.y * 0.15 * calm));
          float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(m, -look), 0.0), 5.0);
          vec3 bounce = reflect(look, m); bounce.y = abs(bounce.y);
          vec3 body = mix(paint, vec3(0.055, 0.115, 0.105), stream);
          // Streaks of wind, and the slow unevenness of a great water.
          body *= 0.86 + 0.34 * texture2D(uUneven, wind / vec2(9.0, 31.0) + t * 0.0008).r;
          vec3 deep = body * (uSunlight * uSun.y * mix(1.0, sun, 0.8) + uSkylight) * 0.95;
          // The track of the sun: as wide as the waves that one dot holds are uneven.
          vec3 mid = normalize(uSun - look); float hard = mix(0.0135, 0.05, smoothstep(0.0, 0.16, dot_)), nh = max(dot(m, mid), 0.0), g = nh * nh * (hard - 1.0) + 1.0;
          float glint = hard / (3.14159 * g * g) * 0.25;
          vec3 sheen = mix(deep, above(bounce, uSun), min(fresnel * 1.15, 1.0));
          // It is made of sparks, and it never burns the water white.
          float spark = glint * (0.02 + fresnel) * sun * 2.4 * mix(0.34 + 1.5 * smoothstep(0.40, 0.72, texture2D(uUneven, vAt.xz / 0.15 + vec2(t * 0.031, -t * 0.022)).g * 0.6 + texture2D(uUneven, vAt.zx / 0.49 - t * 0.011).g * 0.4), 0.9, smoothstep(0.003, 0.012, dot_));
          sheen += uSunlight * spark / (1.0 + spark * 1.9);
          // Surf: lines that come in, break up and are gone.
          float run = off * 15.0 + t * 0.55 + texture2D(uUneven, vAt.xz / 2.3).r * 5.0, line = pow(0.5 + 0.5 * sin(run), 7.0) * smoothstep(0.34, 0.03, off) * smoothstep(0.35, 0.72, texture2D(uUneven, vAt.xz / 0.34 + t * 0.006).g + 0.16);
          float edge_ = smoothstep(0.030, 0.0, off + (texture2D(uUneven, vAt.xz / 0.27 - t * 0.01).g - 0.5) * 0.06);
          float foam = clamp(max(line * 0.7, edge_ * 0.62) * sea, 0.0, 1.0) * (1.0 - smoothstep(0.02, 0.09, dot_));
          sheen = mix(sheen, vec3(0.80, 0.84, 0.84) * (uSunlight * uSun.y * sun + uSkylight * 1.3), foam);
          lit = mix(lit, sheen, flood);
        }

        paint = c; c = lit;
        // The traveller's lantern, by night.
        vec3 d_ = (vAt - uLamp) / uPool; float held = dot(d_, d_);
        c += paint * vec3(1.25, 0.66, 0.26) * (exp(-held) * 0.55 + exp(-held / 9.0) * 0.10) * uGlow * uNight;
        ${marks.replaceAll(/\bWATER\b/g, "flood")}
        float edge = smoothstep(0.0, 0.10, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
        float much = 1.0 - exp(-pow(eye / ((uReach * 1.5 + 20.0) * (1.0 - 0.35 * max(uWeather.z, uWeather.w))), 2.0));
        much *= mix(1.0, 0.22, smoothstep(0.35, 0.9, -look.y));
        // Low land lies deeper in the haze than the heights do.
        much *= mix(1.0, 0.62, smoothstep(0.15, 1.1, vAt.y));
        gl_FragColor = vec4(aired(c, look, uSun, clamp(max(much, 1.0 - edge), 0.0, 1.0)), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Heaps of cloud with a lit and a shaded side. They keep clear of what is looked at. */
export function cloudStuff(shared: Uniforms, air: string, wide: number, deep: number, small: boolean): THREE.Mesh {
  const LOW = 2.9, HIGH = 4.5, most = small ? 24 : 34, least = small ? 10 : 12;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, deep).rotateX(-Math.PI / 2).translate(0, HIGH, 0), new THREE.ShaderMaterial({
    uniforms: shared, transparent: true, depthWrite: false, depthTest: false, premultipliedAlpha: true,
    vertexShader: "varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      uniform vec3 uFocus; uniform float uTime, uReach, uAway; varying vec3 vAt;
      ${air}
      ${LIGHT}
      ${CLOUDS}
      float thick(vec3 p) {
        float h = (p.y - ${LOW.toFixed(1)}) / ${(HIGH - LOW).toFixed(1)}, a = heap(p.xz, uTime, ${small ? "0.0" : "1.0"});
        // Heaps are round: they draw in as they rise, and their billows are not the same at every height.
        // On a small screen the finest of them would only be grain.
        ${small ? "a += (texture2D(uUneven, p.xz / 5.3 + vec2(p.y * 0.21, -p.y * 0.17)).g - 0.5) * 0.11;" : "a += (texture2D(uUneven, p.xz / 5.3 + vec2(p.y * 0.21, -p.y * 0.17)).g + texture2D(uUneven, p.zx / 2.3 + vec2(-p.y * 0.33, p.y * 0.29)).g * 0.5 - 0.75) * 0.13;"}
        return clamp((a - 0.42 - 0.36 * h * sqrt(max(h, 0.0)) - 0.08 * smoothstep(0.25, 0.0, h)) * ${small ? "5.5" : "8.0"}, 0.0, 1.0);
      }
      void main() {
        float aside = aloof(vAt.xz) * smoothstep(${(HIGH + 0.2).toFixed(1)}, ${(HIGH + 2.6).toFixed(1)}, cameraPosition.y);
        vec2 edge = smoothstep(vec2(0.0), vec2(14.0), vec2(${(wide / 2).toFixed(1)}, ${(deep / 2).toFixed(1)}) - abs(vAt.xz));
        aside *= edge.x * edge.y;
        if (aside < ${small ? "0.04" : "0.004"}) discard;
        vec3 way = normalize(vAt - cameraPosition); float down = max(-way.y, 0.2), steps = floor(mix(${most}.0, ${least}.0, smoothstep(0.5, 0.88, down))), pace = ${(HIGH - LOW).toFixed(4)} / steps / down;
        // Where the whole way through holds no cloud, nothing is looked for.
        vec2 through = way.xz / down * ${(HIGH - LOW).toFixed(1)}; float most = max(max(heap(vAt.xz, uTime, 0.0), heap(vAt.xz + through * 0.33, uTime, 0.0)), max(heap(vAt.xz + through * 0.66, uTime, 0.0), heap(vAt.xz + through, uTime, 0.0)));
        if (most < 0.27) discard;
        float jag = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), clear_ = 1.0;
        vec3 sum = vec3(0.0), p = vAt + way * pace * jag * 0.7;
        for (int i = 0; i < ${most}; i++) {
          float d = thick(p);
          if (d > 0.01) {
            float shut = ${small ? "thick(p + uSun * 0.55) * 2.0" : "thick(p + uSun * 0.32) * 0.9 + thick(p + uSun * 0.85) * 1.1"}, h = (p.y - ${LOW.toFixed(1)}) / ${(HIGH - LOW).toFixed(1)};
            vec3 c = uSunlight * (0.10 + 0.62 * exp(-shut * 1.7)) * (0.75 + 0.35 * h) + uSkylight * (0.85 + 0.75 * h);
            float a = 1.0 - exp(-d * pace * 8.0);
            sum += c * a * clear_; clear_ *= 1.0 - a;
          }
          p += way * pace;
          if (clear_ < 0.03 || float(i) > steps - 1.5) break;
        }
        float a = 1.0 - clear_; vec3 c = a > 0.001 ? aired(sum / a, way, uSun, 0.12 + 0.45 * smoothstep(0.5, 1.6, distance(vAt.xz, uFocus.xz) / uReach)) : vec3(0.0);
        float over = a * aside * 0.94;
        gl_FragColor = vec4(c * over, over);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = 6;
  return mesh;
}

/** The sky over the far land, with the sun or the stars in it. It goes with the eye. */
export function skyStuff(shared: Uniforms, air: string): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 24), new THREE.ShaderMaterial({
    uniforms: shared, side: THREE.BackSide, depthWrite: false, depthTest: false,
    vertexShader: "varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); }",
    fragmentShader: /* glsl */ `
      varying vec3 vWay;
      ${NOISE}
      ${air}
      ${LIGHT}
      void main() {
        vec3 way = normalize(vWay), c = above(way, uSun); float to = dot(way, uSun);
        // Thin high cloud, drawn out towards the horizon.
        vec2 p = way.xz / max(way.y + 0.10, 0.05); float wisp = smoothstep(0.48, 0.85, texture2D(uUneven, p / vec2(5.0, 2.1)).r * 0.65 + texture2D(uUneven, p.yx / 1.3).g * 0.35) * smoothstep(0.02, 0.16, way.y);
        c = mix(c, uSunlight * 0.42 + uSkylight * 1.5, wisp * 0.55 * (1.0 - uNight * 0.7));
        c += uSunlight * smoothstep(0.99955, 0.99975, to) * mix(9.0, 14.0, uNight);
        if (uNight > 0.2) { vec2 s = vec2(atan(way.z, way.x) * 90.0, way.y * 130.0), i = floor(s); float on = step(0.94, hash(i)); c += on * uNight * smoothstep(0.02, 0.2, way.y) * vec3(0.5, 0.55, 0.65) * (1.0 - smoothstep(0.05, 0.22, length(s - i - 0.5))) * hash(i + 3.0); }
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = -20;
  return mesh;
}

// ---- the lens

const OVER = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

/** Light that spreads in the glass: the picture made smaller and smaller, and added up again from the smallest. */
class Glow {
  private readonly steps = Array.from({ length: 6 }, () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
  private readonly down = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { uFrom: { value: null }, uOne: { value: new THREE.Vector2() } }, vertexShader: OVER,
    fragmentShader: /* glsl */ `
      uniform sampler2D uFrom; uniform vec2 uOne; varying vec2 vUv;
      vec3 a(float x, float y) { return clamp(texture2D(uFrom, vUv + vec2(x, y) * uOne).rgb, 0.0, 12.0); }
      void main() { gl_FragColor = vec4(a(0.0, 0.0) * 0.25 + (a(-1.0, -1.0) + a(1.0, -1.0) + a(-1.0, 1.0) + a(1.0, 1.0)) * 0.125 + (a(-2.0, 0.0) + a(2.0, 0.0) + a(0.0, -2.0) + a(0.0, 2.0)) * 0.0625, 1.0); }`,
  });
  private readonly up = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uFrom: { value: null }, uOne: { value: new THREE.Vector2() } }, vertexShader: OVER,
    fragmentShader: /* glsl */ `
      uniform sampler2D uFrom; uniform vec2 uOne; varying vec2 vUv;
      vec3 a(float x, float y) { return texture2D(uFrom, vUv + vec2(x, y) * uOne).rgb; }
      void main() { gl_FragColor = vec4((a(0.0, 0.0) * 4.0 + (a(-1.0, 0.0) + a(1.0, 0.0) + a(0.0, -1.0) + a(0.0, 1.0)) * 2.0 + a(-1.0, -1.0) + a(1.0, -1.0) + a(-1.0, 1.0) + a(1.0, 1.0)) / 16.0, 1.0); }`,
  });
  private readonly quad = new FullScreenQuad(this.down);
  /** All the steps added up: divide by how many there are. */
  get map() { return this.steps[0].texture; }
  get many() { return this.steps.length; }
  resize(w: number, h: number) { this.steps.forEach((step, i) => step.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); }
  render(renderer: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget) {
    const clears = renderer.autoClear;
    renderer.autoClear = false;
    const pass = (stuff: THREE.ShaderMaterial, source: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget) => {
      stuff.uniforms.uFrom.value = source.texture; stuff.uniforms.uOne.value.set(1 / source.width, 1 / source.height);
      this.quad.material = stuff; renderer.setRenderTarget(to); this.quad.render(renderer);
    };
    this.steps.forEach((step, i) => pass(this.down, i ? this.steps[i - 1] : from, step));
    for (let i = this.steps.length - 1; i > 0; i--) pass(this.up, this.steps[i], this.steps[i - 1]);
    renderer.autoClear = clears;
  }
  dispose() { for (const step of this.steps) step.dispose(); this.down.dispose(); this.up.dispose(); this.quad.dispose(); }
}

export interface Shot { night: number; wet: number; open: number; away: number; soft: number; sun: THREE.Vector3; gold: THREE.Vector3 }

/** The last pass: what the lens and the film make of it. It is the film that the towns are seen with. */
export class Film {
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly glow = new Glow();

  constructor(private readonly target: THREE.WebGLRenderTarget, uneven: THREE.Texture, small: boolean) {
    const looks = small ? 7 : 16;
    this.material = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        uPicture: { value: target.texture }, uDepth: { value: target.depthTexture }, uGlowing: { value: this.glow.map }, uUneven: { value: uneven }, uSize: { value: new THREE.Vector2(1, 1) }, uMiddle: { value: new THREE.Vector2(0.5, 0.5) },
        uNear: { value: 0.05 }, uFar: { value: 700 }, uFocal: { value: 10 }, uSoft: { value: 0 }, uNight: { value: 0 }, uWet: { value: 1 }, uOpen: { value: 0 }, uSunAt: { value: new THREE.Vector3() }, uGold: { value: new THREE.Vector3() },
      },
      vertexShader: OVER,
      fragmentShader: /* glsl */ `
        uniform sampler2D uPicture, uDepth, uUneven, uGlowing; uniform vec2 uSize, uMiddle; uniform vec3 uSunAt, uGold; uniform float uNear, uFar, uFocal, uSoft, uNight, uWet, uOpen;
        varying vec2 vUv;
        #define saturate(a) clamp(a, 0.0, 1.0)
        #include <tonemapping_pars_fragment>
        float far(vec2 uv) { return uNear * uFar / (uFar - texture2D(uDepth, uv).r * (uFar - uNear)); }
        /* How wide a point is spread that lies before or behind what the lens is set to, in dots. */
        float spread(float z) { return clamp(abs(1.0 - uFocal / z) - 0.10, 0.0, 1.0) * uSoft; }
        vec3 seen(vec2 uv) { return clamp(texture2D(uPicture, uv).rgb, 0.0, 30.0); }
        void main() {
          vec2 one = 1.0 / uSize, p = vUv - 0.5; float z = far(vUv), wide = spread(z), tall = uSize.x / uSize.y;
          vec3 c = seen(vUv);
          if (uSoft > 0.01) {
            float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832, many = 1.0; vec3 sum = c;
            for (int i = 0; i < ${looks}; i++) {
              float r = sqrt((float(i) + 0.5) / ${looks}.0), a = float(i) * 2.39996 + turn; vec2 at = vUv + vec2(cos(a), sin(a)) * r * max(wide, uSoft * 0.35) * one;
              float zz = far(at), theirs = spread(zz), k = smoothstep(0.0, 1.0, (zz > z ? min(theirs, wide) : theirs) - r * max(wide, uSoft * 0.35) + 1.0);
              sum += seen(at) * k; many += k;
            }
            c = sum / many;
          }
          // Towards its rim a lens parts the colours a little, and what is sharp is drawn a little crisper.
          float sharp = 1.0 - smoothstep(0.3, 1.5, wide); vec2 part = p * dot(p, p) * 0.0036;
          c.r = mix(c.r, seen(vUv + part).r, sharp); c.b = mix(c.b, seen(vUv - part).b, sharp);
          vec3 round_ = (seen(vUv + vec2(one.x, 0.0)) + seen(vUv - vec2(one.x, 0.0)) + seen(vUv + vec2(0.0, one.y)) + seen(vUv - vec2(0.0, one.y))) * 0.25;
          c += clamp((seen(vUv) - round_) * 0.30 * sharp, -0.10, 0.10);
          c = mix(c, texture2D(uGlowing, vUv).rgb / ${this.glow.many.toFixed(1)}, 0.10);
          // Light from a sun near the picture spills over the glass.
          c += uGold * exp(-length((vUv - uSunAt.xy) * vec2(tall, 1.0)) * 1.9) * uSunAt.z * 0.10;
          c = AgXToneMapping(max(c, 0.0) * 1.5);
          c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
          float grey = dot(c, vec3(0.25, 0.65, 0.1));
          c = pow(max(mix(vec3(grey), c, 1.14), 0.0), vec3(mix(1.30, 1.16, uNight)));
          c = mix(c, c * c * (3.0 - 2.0 * c), 0.72);
          c *= mix(mix(vec3(1.05, 0.965, 0.9), vec3(0.90, 0.99, 1.10), uNight), vec3(1.02, 1.0, 0.97), smoothstep(0.08, 0.72, grey));
          c *= 1.0 - dot(p, p) * 0.40 * (1.0 - uOpen);
          // It is laid on the page as a wash is, from the middle outwards, and dries into a photograph.
          float away = length((vUv - uMiddle) * vec2(tall, 1.0)), run = uWet * 2.15 - away - texture2D(uUneven, vUv * vec2(tall, 1.0) * 0.9).r * 0.34 - 0.05, there = smoothstep(0.0, 0.035, run), dry = smoothstep(0.03, 0.42, run);
          if (uWet < 0.999) {
            vec3 paper = vec3(0.941, 0.914, 0.859), washed = paper * mix(vec3(0.42, 0.36, 0.30), vec3(1.02), grey) * mix(0.78, 1.0, smoothstep(0.02, 0.09, run));
            c = mix(paper, mix(washed, c, dry), there);
          }
          float fine = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
          gl_FragColor = vec4(c + fine * 1.5 / 255.0, 1.0);
        }`,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  resize(w: number, h: number) { this.glow.resize(w, h); }

  /** `away`: how far off the lens is set to. `soft`: how much it blurs what is nearer and farther, in dots. `sun`: where on the screen it would be, and how much of it comes in. */
  show(renderer: THREE.WebGLRenderer, middle: { x: number; y: number }, { night, wet, open, away, soft, sun, gold }: Shot) {
    const u = this.material.uniforms, { target } = this;
    this.glow.render(renderer, target);
    renderer.setRenderTarget(null);
    u.uSize.value.set(target.width, target.height); u.uMiddle.value.set(middle.x, middle.y);
    u.uNight.value = night; u.uWet.value = wet; u.uOpen.value = open; u.uFocal.value = away; u.uSoft.value = soft; u.uSunAt.value.copy(sun); u.uGold.value.copy(gold);
    this.quad.render(renderer);
  }

  dispose() { this.glow.dispose(); this.material.dispose(); this.quad.dispose(); }
}
