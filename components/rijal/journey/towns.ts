import * as THREE from "three";
import type { Look } from "@/lib/rijal/journey";
import { AIR, dice, NOISE, type Uniforms } from "./atmosphere";
import { FAR } from "./earth";
import { CITIES, HILL_REACH, planOf, type Hills, type Plan, type Part, type Stream } from "./cityplans";

/**
 * Towns as plaster models, from pieces made in Blender (scripts/rijal/town_kit.py), set
 * out by the plans of cityplans.ts. Only what is recorded is given a shape of its own;
 * the streets are a pattern from a seeded dice, and the page says so.
 */

export interface Kit extends Map<string, THREE.BufferGeometry> { hills(place: string): Hills | undefined }

/** Reads the pieces when they are first asked for: corners as whole numbers of 1/8192 of a size, colours with square-root steps. */
class Pieces extends Map<string, THREE.BufferGeometry> {
  private readonly table: Record<string, [number, number, number, number]>;
  private readonly start: number;
  constructor(private readonly file: ArrayBuffer) {
    super();
    const long = new DataView(file).getUint32(0, true);
    this.start = 4 + long;
    this.table = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, long)));
  }
  override get(name: string) {
    const has = super.get(name), row = this.table[name];
    if (has || !row) return has;
    const [at, corners, order, size] = row, { file, start } = this, even = (n: number) => n + (-n & 3);
    const places = new Int16Array(file, start + at, corners * 3), paints = new Uint8Array(file, start + at + even(corners * 6), corners * 4);
    const position = Float32Array.from(places, (v) => (v / 8192) * size), color = Float32Array.from({ length: corners * 3 }, (_, i) => (paints[((i / 3) | 0) * 4 + (i % 3)] / 255) ** 2);
    let geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(position, 3)).setAttribute("color", new THREE.BufferAttribute(color, 3));
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(file, start + at + even(corners * 6) + corners * 4, order), 1));
    if (!name.startsWith("tell")) geometry = geometry.toNonIndexed();
    geometry.computeVertexNormals();
    this.set(name, geometry);
    return geometry;
  }
  /** The real ground about a town, where the kit has it. */
  hills(place: string): Hills | undefined {
    const row = this.table[`hills:${place.split("_")[0]}`];
    if (!row) return;
    const [at, side, , top] = row, raw = new Uint8Array(this.file, this.start + at, side * side), z = new Float32Array(side * side);
    // Bytes make small steps: each height is evened with its neighbours.
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      let sum = 0, n = 0;
      for (let b = Math.max(0, j - 1); b <= Math.min(side - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(side - 1, i + 1); a++) { const w = a === i && b === j ? 4 : 1; sum += raw[b * side + a] * w; n += w; }
      z[j * side + i] = (sum / n / 255) * top;
    }
    return { side, z };
  }
}

export const readKit = (file: ArrayBuffer): Kit => new Pieces(file);

/** The Kaaba in its open court: plain, and nothing added to it. */
function kaaba(): THREE.Group {
  const group = new THREE.Group();
  const box = (w: number, h: number, d: number, y: number, color: string) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(0, y + h / 2, 0), new THREE.MeshLambertMaterial({ color }));
    mesh.castShadow = true;
    group.add(mesh);
  };
  box(0.075, 0.09, 0.066, 0.005, "#1b1613");
  box(0.0757, 0.007, 0.0667, 0.072, "#b98f45");
  group.rotation.y = 0.75;
  return group;
}

/**
 * Gives a material the lantern, and to buildings their evening: the kit paints its
 * doors and windows dark, so whatever is dark on a house is lit from within at night.
 */
function airy<M extends THREE.Material>(material: M, air: Uniforms, how: "house" | "built" | "plain" | "hill" | "relief" | "crown" | "palm" | "flat" | "glow"): M {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, air);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSpot; varying vec2 vHome;").replace("#include <project_vertex>", /* glsl */ `#include <project_vertex>
      vec4 spot = vec4(transformed, 1.0);
      vHome = vec2(0.5, 0.0);
      #ifdef USE_INSTANCING
        spot = instanceMatrix * spot;
        vHome = vec2(fract(sin(dot(instanceMatrix[3].xz, vec2(127.1, 311.7))) * 437.5), spot.y);
      #endif
      vSpot = (modelMatrix * spot).xyz;`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vSpot; varying vec2 vHome;\n${AIR}`);
    // Near by, walls take a skin of plaster and flat tops one of earth. Each picture is divided by its own mean, so only its unevenness is laid on the colours.
    if (how === "house" || how === "built") shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uPlaster, uEarth; uniform float uReal;").replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
      if (uReal > 0.003) {
        vec3 face = normalize(cross(dFdx(vSpot), dFdy(vSpot)));
        vec2 along = normalize(vec2(-face.z, face.x) + 1e-5);
        float top = smoothstep(0.6, 0.8, abs(face.y));
        vec3 wall = texture2D(uPlaster, vec2(dot(vSpot.xz, along), vSpot.y) * 5.5 + vHome.x * 7.0).rgb / vec3(0.746, 0.648, 0.510);
        vec3 roof = texture2D(uEarth, vSpot.xz * 9.0 + vHome.x * 5.0).rgb / vec3(0.528, 0.420, 0.300);
        diffuseColor.rgb *= mix(vec3(1.0), mix(wall, roof, top), uReal * 0.8);
      }`);
    // On the real earth nothing is a plaster model: walls are of the earth they stand on, a few are whitened, and trees are dark.
    if (how !== "glow") shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nuniform float uEarthly;\n${FAR}`).replace("#include <opaque_fragment>", /* glsl */ `${how === "relief" || how === "hill" ? "outgoingLight = mix(outgoingLight, vec3(pow(dot(outgoingLight, vec3(0.3, 0.55, 0.15)), 1.25)), uEarthly);\n" : ""}outgoingLight *= mix(vec3(1.0), ${{
      house: "mix(mix(vec3(0.62, 0.44, 0.29), vec3(0.47, 0.385, 0.30), fract(vHome.x * 23.3)) * (0.66 + 0.56 * fract(vHome.x * 7.31)), vec3(0.84, 0.77, 0.66), step(0.84, fract(vHome.x * 13.7))) * mix(0.55, 1.0, smoothstep(0.0, 0.028, vHome.y))", built: "vec3(0.56, 0.42, 0.295) * mix(0.55, 1.0, smoothstep(0.0, 0.035, vHome.y))", crown: "vec3(0.24, 0.29, 0.155) * (0.7 + 0.6 * vHome.x)", palm: "vec3(0.26, 0.30, 0.16) * (0.75 + 0.5 * vHome.x)",
      plain: "vec3(0.29, 0.34, 0.20) * (0.75 + 0.5 * vHome.x)", hill: "vec3(0.50, 0.37, 0.265)", relief: "vec3(0.50, 0.37, 0.265)", flat: "vec3(0.46, 0.36, 0.27)",
    }[how]}, uEarthly);\noutgoingLight = mix(max(outgoingLight, 0.0), uHaze, afar(vSpot) * uEarthly);\n#include <opaque_fragment>`);
    // A hill has no edge: at its foot it is the land it stands on.
    if (how === "hill") {
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying float vFoot; uniform float uEarthly;").replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
      vFoot = position.y;
      #ifdef USE_INSTANCING
        // On the real earth its foot runs in and out, as rock does.
        float round_ = atan(position.z, position.x), luck = instanceMatrix[3].x * 9.0 + instanceMatrix[3].z * 5.0;
        transformed.xz *= 1.0 + uEarthly * (1.0 - smoothstep(0.1, 0.7, position.y)) * (0.07 * sin(round_ * 3.0 + luck) + 0.06 * sin(round_ * 7.0 + luck * 1.7) + 0.022 * sin(round_ * 13.0 - luck) + 0.01 * sin(round_ * 23.0 + luck));
      #endif`);
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vFoot; uniform sampler2D uEarth; uniform float uReal;").replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
      diffuseColor.a *= smoothstep(-0.004, 0.03, vFoot);
      if (uEarthly * uReal > 0.003) {
        vec3 r1 = texture2D(uEarth, vSpot.xz * 0.55).rgb, r2 = texture2D(uEarth, vSpot.zx * 1.7 + 0.31).rgb; float coarse = dot(r1, vec3(0.333)) / 0.416, fine = dot(r2, vec3(0.333)) / 0.416;
        diffuseColor.rgb *= mix(1.0, clamp(1.0 + (coarse - 1.0) * 1.1 + (fine - 1.0) * 0.5, 0.6, 1.35), uReal) * mix(0.5, 1.0, smoothstep(0.02, 0.22, vFoot));
      }`);
    }
    if (how === "relief") shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.a *= 1.0 - smoothstep(0.80, 0.98, length(vMapUv - 0.5) * 2.0);");
    // The round crowns draw in to be the dark heart of the leaves.
    if (how === "crown") shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float uLeaves; uniform vec2 uLeafy;").replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float close = smoothstep(0.5, 1.0, uLeaves * (1.0 - smoothstep(uLeafy.x, uLeafy.y, distance(cameraPosition, (modelMatrix * instanceMatrix[3]).xyz))));
        float leafy = step(0.045, length(position.xz));
        transformed = mix(transformed, vec3(0.0, 0.52, 0.0) + (transformed - vec3(0.0, 0.52, 0.0)) * 0.72, close * leafy);
        vColor.rgb *= 1.0 - 0.45 * close * leafy;
      #endif`);
    if (how === "palm") shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float uLeaves, uFronds; uniform vec2 uLeafy;").replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float close = smoothstep(0.5, 1.0, uLeaves * uFronds * (1.0 - smoothstep(uLeafy.x, uLeafy.y, distance(cameraPosition, (modelMatrix * instanceMatrix[3]).xyz))));
        transformed = mix(transformed, vec3(0.0, 0.715, 0.0), close * max(step(0.05, length(position.xz)), step(0.725, position.y)));
      #endif`);
    if (how !== "flat" && how !== "relief" && how !== "glow") shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", /* glsl */ `
      outgoingLight = lantern(outgoingLight, diffuseColor.rgb, vSpot, 0.0);
      ${how === "house" ? `
        float open = 1.0 - smoothstep(0.05, 0.16, dot(vColor.rgb, vec3(1.0)));
        // Lamps are lit one house after another, and some stay dark.
        float lit = smoothstep(vHome.x * 0.7, vHome.x * 0.7 + 0.12, uNight) * step(0.22, vHome.x);
        outgoingLight += vec3(1.7, 0.80, 0.24) * open * lit;
        outgoingLight += diffuseColor.rgb * vec3(1.0, 0.50, 0.18) * 0.30 * uNight * exp(-vHome.y * 34.0) * (0.35 + lit);` : ""}
      #include <opaque_fragment>`);
    else shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", how !== "glow"
      ? "outgoingLight = lantern(graded(outgoingLight, 0.85), outgoingLight, vSpot, 0.0);\n#include <opaque_fragment>"
      : "outgoingLight = vec3(1.0, 0.46, 0.14); diffuseColor.a *= uNight;\n#include <opaque_fragment>");
  };
  material.customProgramCacheKey = () => `air-${how}`;
  return material;
}

/** A sheet that follows the hills. Where it is wider than they are, its rim is level. */
function lie({ side, z }: Hills, wide: number): THREE.BufferGeometry {
  const sheet = new THREE.PlaneGeometry(2 * HILL_REACH, 2 * HILL_REACH, side - 1, side - 1).rotateX(-Math.PI / 2), at = sheet.attributes.position, uv = sheet.attributes.uv;
  for (let i = 0; i < at.count; i++) { at.setY(i, z[i]); uv.setXY(i, at.getX(i) / wide + 0.5, 0.5 - at.getZ(i) / wide); }
  sheet.computeVertexNormals();
  return sheet;
}

/** The hills themselves, painted and lit like the land of the map. Their picture comes when it is needed. */
function land(place: string, hills: Hills, air: Uniforms, ready: () => void): THREE.Mesh {
  const stuff = airy(new THREE.MeshBasicMaterial({ transparent: true, map: new THREE.Texture() }), air, "relief"), mesh = new THREE.Mesh(lie(hills, 2 * HILL_REACH), stuff);
  mesh.renderOrder = -1;
  mesh.visible = false;
  void (async () => {
    const file = await fetch(`/rijal/world/hills/${place.split("_")[0]}.webp`);
    if (!file.ok) return;
    const image = await createImageBitmap(await file.blob(), { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" });
    if (mesh.userData.gone) return image.close();
    const map = stuff.map!;
    map.image = image; map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 6; map.onUpdate = () => image.close(); map.needsUpdate = true;
    mesh.visible = true;
    ready();
  })().catch(() => {});
  return mesh;
}

/** Shade gathered between the houses, and the town's own cast shadow, laid on the land of the map. */
function footing({ shade, soil, hills, court, parts }: Plan, air: Uniforms): THREE.Group {
  const wide = 2.6;
  const draw = (px: number, some: Plan["shade"], bed = false) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = px;
    const ink = canvas.getContext("2d")!;
    // First the colour of the trodden ground, then the shade.
    if (bed) {
      // Drawn small and stretched, so that it has no edge.
      const { r, g, b } = new THREE.Color(soil).convertLinearToSRGB(), few = 84, bed = document.createElement("canvas"), pale = bed.getContext("2d")!;
      bed.width = bed.height = few;
      pale.fillStyle = `rgba(${[r, g, b].map((v) => Math.round(v * 250)).join()},.42)`;
      for (const [x, z, , built] of some) if (built) { pale.beginPath(); pale.arc((x / wide + 0.5) * few, (z / wide + 0.5) * few, (0.058 / wide) * few, 0, 6.3); pale.fill(); }
      // On the real earth the ground of a grove is green and damp, in plots with a bank between them.
      if (air.uEarthly?.value) for (const { piece, at } of parts) if (/tree|palm/.test(piece)) {
        const u = (at.elements[12] / wide + 0.5) * px, v = (at.elements[14] / wide + 0.5) * px, k = (0.085 / wide) * px, plot = ink.createRadialGradient(u, v, k * 0.2, u, v, k);
        plot.addColorStop(0, "rgba(122,146,98,.42)"); plot.addColorStop(1, "rgba(122,146,98,0)");
        ink.fillStyle = plot; ink.fillRect(u - k, v - k, k * 2, k * 2);
      }
      ink.imageSmoothingQuality = "high";
      ink.drawImage(bed, 0, 0, px, px);
      if (court) {
        const u = (court[0] / wide + 0.5) * px, v = (court[1] / wide + 0.5) * px, k = (court[2] / wide) * px, floor = ink.createRadialGradient(u, v, k * 0.86, u, v, k * 1.15);
        floor.addColorStop(0, "#f2ede4"); floor.addColorStop(1, "rgba(242,237,228,0)");
        ink.fillStyle = floor; ink.fillRect(u - k * 1.2, v - k * 1.2, k * 2.4, k * 2.4);
      }
    }
    for (const [x, z, r] of some) {
      if (r > 0.3) continue;
      const u = (x / wide + 0.5) * px, v = (z / wide + 0.5) * px, k = ((r * 1.7) / wide) * px, soft = ink.createRadialGradient(u, v, 0, u, v, k);
      soft.addColorStop(0, "rgba(92,72,54,.34)");
      soft.addColorStop(1, "rgba(92,72,54,0)");
      ink.fillStyle = soft;
      ink.fillRect(u - k, v - k, k * 2, k * 2);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  };
  const map = draw(512, shade, true);
  const group = new THREE.Group(), ground = hills ? lie(hills, wide) : new THREE.PlaneGeometry(wide, wide).rotateX(-Math.PI / 2);
  const between = new THREE.Mesh(ground, airy(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.8 }), air, "flat"));
  const cast = new THREE.Mesh(ground, new THREE.ShadowMaterial({ color: "#2b1a10", opacity: air.uEarthly?.value ? 0.72 : 0.5, depthWrite: false }));
  // At night the lanes hold a little of the lamplight.
  const lanes = new THREE.Mesh(ground, airy(new THREE.MeshBasicMaterial({ map: draw(256, shade.filter((spot) => spot[3])), transparent: true, depthWrite: false, opacity: 0.42, blending: THREE.AdditiveBlending }), air, "glow"));
  lanes.position.y = 0.004;
  lanes.renderOrder = 1;
  between.position.y = 0.003;
  cast.position.y = 0.005;
  between.renderOrder = cast.renderOrder = 1;
  cast.receiveShadow = true;
  group.add(between, lanes, cast);
  return group;
}

/** Places to put a light: roofs of houses, as x, height and z in the town. */
export type Roofs = [x: number, y: number, z: number][];

/** The water of streams and canals, in one sheet that fades where they leave the town. */
function water(streams: Stream[], air: Uniforms): THREE.Mesh {
  const at: number[] = [], paint: number[] = [], index: number[] = [], tone = new THREE.Color(WATER);
  const corner = (x: number, z: number, a: number) => { at.push(x, 0, z); paint.push(tone.r, tone.g, tone.b, a); };
  for (const { points, wide, ends } of streams) {
    if (points.length === 1) {
      const [[x, z]] = points, from = at.length / 3;
      corner(x, z, 1);
      for (let i = 0; i <= 40; i++) corner(x + Math.cos((i / 40) * Math.PI * 2) * wide, z + Math.sin((i / 40) * Math.PI * 2) * wide, 1);
      for (let i = 1; i <= 40; i++) index.push(from, from + i + 1, from + i);
      continue;
    }
    const line = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z))), steps = points.length * 8, from = at.length / 3;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, p = line.getPoint(t), d = line.getTangent(t), half = (wide / 2) * (1 + 0.16 * Math.sin(t * 40)), a = ends ? Math.min(1, t * 7, (1 - t) * 7) : 1;
      corner(p.x - d.z * half, p.z + d.x * half, a); corner(p.x + d.z * half, p.z - d.x * half, a);
      if (i) { const k = from + i * 2; index.push(k - 2, k, k - 1, k - 1, k, k + 1); }
    }
  }
  const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(at, 3)).setAttribute("color", new THREE.Float32BufferAttribute(paint, 4));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, airy(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }), air, "flat"));
  mesh.position.y = 0.0045;
  mesh.renderOrder = 2;
  return mesh;
}
const WATER = "#6f9da3";
/** All plaster leans to this, so that the colour of a place stays a hint. */
const BONE = new THREE.Color("#f6f7f8");

/** What stands only once or twice, made into one body so that it costs one drawing. */
function joined(parts: Part[], kit: Kit): THREE.BufferGeometry {
  const from = parts.map((part) => kit.get(part.piece)!), count = from.reduce((n, one) => n + one.attributes.position.count, 0), tint = new THREE.Color(), turn = new THREE.Matrix3();
  const at = new Float32Array(count * 3), normal = new Float32Array(count * 3), color = new Float32Array(count * 3);
  let k = 0;
  parts.forEach((part, i) => {
    const { position, normal: way, color: paint } = from[i].attributes as Record<string, THREE.BufferAttribute>, P = position.array, N = way.array, C = paint.array, e = part.at.elements, n = turn.getNormalMatrix(part.at).elements;
    tint.set(part.tint).lerp(BONE, 0.55);
    for (let j = 0; j < P.length; j += 3, k += 3) {
      const x = P[j], y = P[j + 1], z = P[j + 2], u = N[j], v = N[j + 1], w = N[j + 2];
      at[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; at[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; at[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const a = n[0] * u + n[3] * v + n[6] * w, b = n[1] * u + n[4] * v + n[7] * w, c = n[2] * u + n[5] * v + n[8] * w, long = Math.hypot(a, b, c) || 1;
      normal[k] = a / long; normal[k + 1] = b / long; normal[k + 2] = c / long;
      color[k] = C[j] * tint.r; color[k + 1] = C[j + 1] * tint.g; color[k + 2] = C[j + 2] * tint.b;
    }
  });
  return new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(at, 3)).setAttribute("normal", new THREE.BufferAttribute(normal, 3)).setAttribute("color", new THREE.BufferAttribute(color, 3));
}

export function buildTown(look: Look, place: string, year: number, province: string, kit: Kit, air: Uniforms, ready: () => void, dry: (x: number, z: number) => boolean = () => true): THREE.Group {
  const plan = planOf(kit.hills(place), dice(/^(FUSTAT|QAHIRA|region:مصر)/.test(place) ? "misr" : place), place, year, look === "village" ? "village" : look === "open" ? "open" : "town", province), known = place in CITIES;
  // On a coast nothing grows on the water, and the town keeps firm ground under it.
  const wet = !known && !Array.from({ length: 48 }, (_, i) => dry(Math.cos(i * 2.4) * 0.09 * Math.sqrt(i), Math.sin(i * 2.4) * 0.09 * Math.sqrt(i))).every(Boolean);
  if (wet) {
    const bare = (x: number, z: number) => Math.hypot(x, z) > 0.62 && !dry(x, z);
    plan.parts.splice(0, plan.parts.length, ...plan.parts.filter(({ at }) => !bare(at.elements[12], at.elements[14])));
    plan.shade.splice(0, plan.shade.length, ...plan.shade.filter(([x, z]) => !bare(x, z)));
  }
  const group = new THREE.Group(), tint = new THREE.Color(), roofs: Roofs = [];
  if (plan.hills) group.add(land(place, plan.hills, air, ready));
  group.add(footing(plan, air));
  if (plan.streams.length) group.add(water(plan.streams, air));
  if (place === "MAKKA_398E213N_S") group.add(kaaba());
  if (wet) {
    const floor = new THREE.Mesh(new THREE.CircleGeometry(look === "village" ? 0.24 : 0.67, 64).rotateX(-Math.PI / 2), airy(new THREE.MeshBasicMaterial({ color: "#e9e1d0" }), air, "flat"));
    floor.position.y = 0.002;
    group.add(floor);
  }
  const by = new Map<string, Part[]>(), single: Part[] = [];
  for (const part of plan.parts) { const some = by.get(part.piece); if (some) some.push(part); else by.set(part.piece, [part]); }
  const add = (geometry: THREE.BufferGeometry, how: Parameters<typeof airy>[2], parts: Part[], name: string) => {
    const mesh = new THREE.InstancedMesh(geometry, airy(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: how === "hill" }), air, how), parts.length);
    parts.forEach((part, i) => { mesh.setMatrixAt(i, part.at); mesh.setColorAt(i, tint.set(part.tint).lerp(BONE, how === "hill" ? 0.7 : 0.55)); });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = name;
    // Seen through at the foot, a hill comes after the ground and before what stands on it.
    if (how === "hill") mesh.renderOrder = -1;
    group.add(mesh);
  };
  for (const [piece, parts] of by) {
    const geometry = kit.get(piece);
    if (!geometry) continue;
    if (piece.startsWith("house")) {
      geometry.computeBoundingBox();
      const top = geometry.boundingBox!.max.y;
      for (const { at } of parts) roofs.push([at.elements[12], top * at.elements[5] + at.elements[13], at.elements[14]]);
    } else if (parts.length < 4 && !piece.startsWith("tell") && !/tree|palm/.test(piece)) { single.push(...parts); continue; }
    add(geometry, piece === "tree1" || piece === "tree2" ? "crown" : piece === "palm" ? "palm" : piece.startsWith("tell") ? "hill" : piece === "tree3" ? "plain" : piece.startsWith("wall") ? "built" : "house", parts, piece);
  }
  if (single.length) add(joined(single, kit), "house", [{ piece: "landmarks", at: new THREE.Matrix4(), tint: "#ffffff" }], "landmarks");
  group.userData.roofs = roofs;
  return group;
}

/** Lets go of what a town alone owns. The pieces belong to all towns. */
export function clearTown(town: THREE.Group, kit: Kit) {
  const shared = new Set(kit.values());
  town.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.userData.gone = true;
    if (mesh.geometry && !shared.has(mesh.geometry)) mesh.geometry.dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
    for (const m of [mesh.material ?? []].flat()) { if (!mesh.userData.leaves) (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose(); }
  });
}

/** The pictures of surfaces and leaves, fetched only when someone goes down into a town. A phone gets three small ones, and keeps the palms of the model. */
export interface Pictures { plaster: THREE.Texture; earth: THREE.Texture; olive: THREE.Texture; plane?: THREE.Texture; palm?: THREE.Texture }

export async function loadPictures(small: boolean): Promise<Pictures> {
  const one = async (name: string, repeats: boolean) => {
    const file = await fetch(`/rijal/textures/${small ? "small/" : ""}${name}.webp`);
    if (!file.ok) throw new Error(`${name} ${file.status}`);
    const map = new THREE.Texture(await createImageBitmap(await file.blob(), { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" }));
    // An ImageBitmap is turned over as it is read, not as it is sent.
    map.flipY = false;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = small ? 2 : 6;
    if (repeats) map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.needsUpdate = true;
    return map;
  };
  const [plaster, earth, olive] = await Promise.all([one("plaster", true), one("roof", true), one("olive", false)]);
  if (small) return { plaster, earth, olive };
  const [plane, palm] = await Promise.all([one("plane", false), one("palm", false)]);
  return { plaster, earth, olive, plane, palm };
}

/** Sprigs set about a crown, or fronds about the head of a palm. Normals point out from the middle, so a tree has a lit side and a shaded one. */
function leaves(kind: "tree1" | "tree2" | "palm"): THREE.BufferGeometry {
  const roll = dice(`leaves:${kind}`), at: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
  const strip = (points: THREE.Vector3[], side: THREE.Vector3, wide: number, cell: [number, number, number, number], middle: THREE.Vector3) => {
    const from = at.length / 3, [u0, v0, u1, v1] = cell;
    points.forEach((p, i) => {
      const t = i / (points.length - 1);
      for (const s of [-1, 1]) {
        const q = p.clone().addScaledVector(side, (s * wide) / 2), n = q.clone().sub(middle).normalize();
        at.push(q.x, q.y, q.z); normal.push(n.x, n.y, n.z); uv.push(s < 0 ? u0 : u1, v0 + (v1 - v0) * t);
      }
      if (i) index.push(from + i * 2 - 2, from + i * 2 - 1, from + i * 2, from + i * 2 - 1, from + i * 2 + 1, from + i * 2);
    });
  };
  if (kind === "palm") {
    const middle = new THREE.Vector3(0, 0.6, 0);
    for (let i = 0; i < 20; i++) {
      const a = i * 2.39996, high = i / 20, long = 0.36 + roll() * 0.07, lift = 0.06 + high * 0.34, fall = 0.34 - high * 0.2, col = i % 3;
      const points = [0, 0.35, 0.7, 1].map((t) => new THREE.Vector3(Math.cos(a) * long * t, 0.715 + lift * Math.sin(t * 2.2) - fall * t * t, Math.sin(a) * long * t));
      strip(points, new THREE.Vector3(-Math.sin(a), (roll() - 0.5) * 0.5, Math.cos(a)).normalize(), 0.15, [0.047 + col * 0.31, 0.075, 0.332 + col * 0.31, 0.915], middle);
    }
  } else {
    const middle = new THREE.Vector3(0, kind === "tree1" ? 0.56 : 0.48, 0), count = kind === "tree1" ? 74 : 84, wide = kind === "tree1" ? 0.36 : 0.34;
    for (let i = 0; i < count; i++) {
      const y = 1 - ((i + 0.5) / count) * 1.72, a = i * 2.39996, flat = Math.sqrt(Math.max(0, 1 - y * y));
      const out = new THREE.Vector3(Math.cos(a) * flat, y, Math.sin(a) * flat), base = out.clone().multiply(new THREE.Vector3(0.24, 0.17, 0.24)).multiplyScalar(0.55 + roll() * 0.55).add(middle);
      const way = out.clone().add(new THREE.Vector3(roll() - 0.5, roll() * 0.7, roll() - 0.5)).normalize(), side = new THREE.Vector3(roll() - 0.5, roll() - 0.5, roll() - 0.5).cross(way).normalize();
      const col = i % 3, row = (i >> 1) % 2, size = 0.17 + roll() * 0.06;
      strip([base, base.clone().addScaledVector(way, size)], side, size * wide * 2.3, [0.06 + col * 0.31, row ? 0.10 : 0.53, 0.32 + col * 0.31, row ? 0.465 : 0.895], middle);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)).setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3)).setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

/** Gives the trees of a town their leaves. They grow from nothing as one comes near. */
export function dress(town: THREE.Group, pictures: Pictures, air: Uniforms): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  for (const kind of ["tree1", "tree2", "palm"] as const) {
    const trees = town.children.find((child) => child.name === kind) as THREE.InstancedMesh | undefined;
    const map = kind === "tree1" ? (pictures.plane ?? pictures.olive) : kind === "tree2" ? pictures.olive : pictures.palm;
    if (!trees || !map) continue;
    const material = airy(new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.4, alphaToCoverage: true }), air, "plain");
    const lit = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      lit(shader, renderer);
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float uLeaves, uTime; uniform vec2 uLeafy;\n" + NOISE).replace("#include <begin_vertex>", /* glsl */ `#include <begin_vertex>
        vec3 tree = (modelMatrix * instanceMatrix[3]).xyz;
        float close = smoothstep(0.0, 0.6, uLeaves * (1.0 - smoothstep(uLeafy.x, uLeafy.y, distance(cameraPosition, tree))));
        vec3 heart = vec3(0.0, ${kind === "palm" ? "0.715" : "0.5"}, 0.0);
        transformed = heart + (transformed - heart) * close;
        transformed.xz += (noise(tree.xz * 3.0 + position.xy * 4.0 + uTime * 0.35) - 0.5) * 0.022 * close;`);
      // Both faces of a leaf are lit as the side of the tree they are on, and a little light comes through.
      shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;").replace("#include <map_fragment>", `#include <map_fragment>\ndiffuseColor.rgb = pow(diffuseColor.rgb, vec3(0.88)) * ${{ tree1: "vec3(1.06, 1.18, 1.55)", tree2: "vec3(1.42, 1.34, 1.20)", palm: "vec3(1.22, 1.20, 1.0)" }[map === pictures.olive ? "tree2" : kind]};`);
    };
    material.customProgramCacheKey = () => `leaf-${kind}-${map === pictures.olive}`;
    const mesh = new THREE.InstancedMesh(leaves(kind), material, trees.count);
    mesh.instanceMatrix.copy(trees.instanceMatrix);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.userData.leaves = true;
    out.push(mesh);
  }
  return out;
}
