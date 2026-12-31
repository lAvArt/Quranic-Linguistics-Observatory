import * as THREE from "three/webgpu";
import * as tsl from "three/tsl";
import { layered, REACH } from "./land";
import { FAR } from "./water";

/** What things are made of: sand, walls, leaves, stone, water, sky. All in the light of one low sun. */

// The types of three's shader language do not follow swizzles and mixed operands well; the shaders are checked by the pictures.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const { attribute, texture, uniform, float, vec2, vec3, vec4, mix, smoothstep, positionGeometry, normalGeometry, positionWorld, cameraPosition, cameraViewMatrix, Fn, varying, dFdx, dFdy, normalize, max, abs, pow, dot, sin, cos, select, exp, int, positionView, step } = tsl as N;

export const DIR = "/rijal/real/";
/** The sand's, the earth's and the walls' pictures, in the order of their layers. */
const LAND = ["sand", "steps", "ripples", "earth", "gravel"], WALLS = ["plaster", "planks", "mat", "worn", "stone", "lime", "lime", "brick"];

/** What the light of the place is. The sun's way is where it stands. */
export class Light {
  readonly sun = new THREE.Vector3(0.93, 0, -0.37).normalize().multiplyScalar(Math.cos(0.29)).setY(Math.sin(0.29)).normalize();
  readonly toSun: N = uniform(this.sun);
  readonly glow: N = uniform(new THREE.Color(1, 0.67, 0.39));
  /** The sun's colour once it has met the ground and the walls and gone on. */
  readonly thrown: N = uniform(new THREE.Color(0.8, 0.7, 0.57));
  readonly strength: N = uniform(13);
  readonly haze: N = uniform(new THREE.Color(0.86, 0.72, 0.58));
  readonly hazeSun: N = uniform(new THREE.Color(1.5, 1.0, 0.58));
  readonly thick: N = uniform(0.0001);
  /** The sand's own colour. */
  readonly soil: N = uniform(new THREE.Color(0.5, 0.335, 0.2));
  /** Mist: thicker near the ground and towards the sun. */
  fog(): N {
    const { toSun, haze, hazeSun, thick } = this;
    const away = positionWorld.sub(cameraPosition), far = away.length(), way = away.div(far.max(0.001)), low = exp(positionWorld.y.max(0).mul(-0.012)).mul(0.7).add(0.3);
    const facing = dot(way, toSun).mul(0.5).add(0.5), tone = mix(haze, hazeSun, pow(facing, 5));
    return tsl.fog(tone as N, float(1).sub(exp(far.mul(thick).mul(low).mul(facing.mul(facing).mul(1.1).add(0.55)).negate())).min(0.985));
  }
}

const image = (url: string) => new Promise<HTMLImageElement>((done, fail) => { const img = new Image(); img.onload = () => done(img); img.onerror = () => fail(new Error(url)); img.src = DIR + url; });
async function sheet(names: string[], side: number, colours: boolean): Promise<THREE.DataArrayTexture> {
  const data = new Uint8Array(side * side * 4 * names.length), canvas = document.createElement("canvas"), ink = canvas.getContext("2d", { willReadFrequently: true })!;
  canvas.width = canvas.height = side;
  ink.setTransform(1, 0, 0, -1, 0, side);
  const images = await Promise.all(names.map((name) => image(`${name}${colours ? "" : "-n"}.webp`)));
  images.forEach((img, i) => { ink.drawImage(img, 0, 0, side, side); data.set(ink.getImageData(0, 0, side, side).data, i * side * side * 4); });
  const map = new THREE.DataArrayTexture(data, side, side, names.length);
  map.format = THREE.RGBAFormat; map.colorSpace = colours ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tiled(map);
}
function tiled<T extends THREE.Texture>(map: T): T {
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 8; map.needsUpdate = true;
  return map;
}
/** Uneven tones that repeat: a broad one, a fine one, and the slope of soft wind-blown humps. */
function clouds(): THREE.DataTexture {
  const side = 256, data = new Uint8Array(side * side * 4), field = (o: number, k: number, n: number) => { const f = new Float32Array(side * side); for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) { const u = i / side, v = j / side, a = (x: number, y: number) => layered(x * k + o, y * k + o * 1.7, n); f[j * side + i] = (a(u, v) * (1 - u) + a(u - 1, v) * u) * (1 - v) + (a(u, v - 1) * (1 - u) + a(u - 1, v - 1) * u) * v; } return f; };
  const broad = field(3.1, 5, 4), fine = field(40.7, 14, 4), hump = field(77.3, 9, 4), stretch = (v: number) => Math.max(0, Math.min(255, ((v - 0.5) * 2.1 + 0.5) * 255));
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const k = j * side + i, h = (a: number, b: number) => hump[((b + side) % side) * side + ((a + side) % side)];
    data[k * 4] = stretch(broad[k]); data[k * 4 + 1] = stretch(fine[k]);
    data[k * 4 + 2] = Math.max(0, Math.min(255, 127.5 - (h(i + 1, j) - h(i - 1, j)) * 1500)); data[k * 4 + 3] = Math.max(0, Math.min(255, 127.5 - (h(i, j + 1) - h(i, j - 1)) * 1500));
  }
  return tiled(new THREE.DataTexture(data, side, side, THREE.RGBAFormat));
}

/** Everything that is downloaded once and kept while the page lives in the dive. */
export class Sheets {
  land!: THREE.DataArrayTexture; landN!: THREE.DataArrayTexture; walls!: THREE.DataArrayTexture; wallsN!: THREE.DataArrayTexture;
  readonly clouds = clouds();
  means: Record<string, number[]> = {};
  private readonly own = new Map<string, Promise<THREE.Texture>>();
  async open(side: number) {
    const [means, ...maps] = await Promise.all([fetch(`${DIR}means.json`).then((r) => r.json()), sheet(LAND, side, true), sheet(LAND, side, false), sheet(WALLS, side, true), sheet(WALLS, side, false)]);
    this.means = means; [this.land, this.landN, this.walls, this.wallsN] = maps;
    return this;
  }
  /** One picture. Those that a model laid out itself (leaves, stones, dead wood) count from their top. */
  one(name: string, colours = true): Promise<THREE.Texture> {
    let has = this.own.get(name);
    if (!has) this.own.set(name, has = image(`${name}.webp`).then((img) => { const map = tiled(new THREE.Texture(img)); map.flipY = !/^(leaf|twigs|rock\d|stones|log|branch)/.test(name); if (colours) map.colorSpace = THREE.SRGBColorSpace; return map; }));
    return has;
  }
  dispose() { for (const map of [this.land, this.landN, this.walls, this.wallsN, this.clouds]) if (map) { map.dispose(); (map.source as { data: unknown }).data = null; } for (const map of this.own.values()) void map.then((m) => m.dispose()); this.own.clear(); }
}

/** The pictures of one place, from above. */
export interface Above { masks: THREE.Texture; around: THREE.Texture; /** The wide land, seven times as far. */ wide: THREE.Texture; /** The rock of the hills, where there are any. */ rock?: { map: THREE.Texture; tilt: THREE.Texture } }

const seen = (map: THREE.Texture, at: N) => texture(map, at.div(REACH * 2).add(0.5));
const worldNormal = (n: N) => cameraViewMatrix.transformDirection(n);

/** Light that is not the sun's own: what the sky gives through what stands about, and what lit ground throws back. */
function bounced(light: Light, above: Above, way: N, base: N, baked: N): { ao: N; warm: N } {
  const spot = seen(above.around, positionWorld.xz.add(way.xz.mul(2.2))), rise = positionWorld.y.div(spot.g.mul(25).max(0.5)).saturate(), open = mix(spot.r, 1, rise.mul(0.75));
  const lit = mix(spot.b, 0.8, rise.mul(0.4));
  const down = float(0.5).sub(way.y.mul(0.5)).mul(0.85).add(0.1), warm = base.mul(light.soil).mul(light.thrown).mul(light.strength).mul(light.toSun.y).mul(lit).mul(down).mul(baked.mul(0.7).add(0.3)).mul(0.32);
  return { ao: baked.mul(open), warm };
}

export function landStuff(light: Light, sheets: Sheets, above: Above, patch: N, close = false): THREE.MeshStandardNodeMaterial {
  const stuff = new THREE.MeshStandardNodeMaterial({ metalness: 0 }), P = positionWorld, xz: N = P.xz, noise = texture(sheets.clouds, xz.div(143)).toVar(), mid = texture(sheets.clouds, xz.div(37).add(0.37)).toVar(), fine = texture(sheets.clouds, xz.div(9.1).add(0.11)).toVar();
  const near = seen(above.masks, xz).toVar(), far = positionView.z.negate();
  // Past the edge of the near pictures the wide one speaks.
  const box = max(abs(xz.x), abs(xz.y)), beyond = smoothstep(262, 284, box).toVar(), wide: N = texture(above.wide, xz.div(FAR * 2).add(0.5)).toVar(), masks: N = vec4(near.r.mul(beyond.oneMinus()), mix(near.g, wide.g, beyond), mix(near.b, wide.b, beyond), near.a.mul(beyond.oneMinus())).toVar();
  const stones = mix(seen(above.around, xz).a, wide.r, beyond).toVar(), shore = masks.g.sub(0.5).mul(40).toVar();
  // From far off the fine grain is gone; the same ground is then laid once more, larger.
  const over = smoothstep(35, 120, far).toVar();
  const lay = (i: number, size: number, wide = 0) => {
    const uv = xz.div(size), other = vec2(uv.x.mul(0.8).sub(uv.y.mul(0.6)), uv.x.mul(0.6).add(uv.y.mul(0.8))).mul(0.83).add(0.31), t = smoothstep(0.38, 0.62, mid.g), mean = sheets.means[LAND[i]];
    const paint = mix(texture(sheets.land, uv).depth(int(i)).rgb, texture(sheets.land, other).depth(int(i)).rgb, t).div(vec3(...mean));
    const a = texture(sheets.landN, uv).depth(int(i)).rgb, b = texture(sheets.landN, other).depth(int(i)).rgb, bt = b.rg.sub(0.5);
    const near = { paint, tilt: mix(a.rg.sub(0.5), vec2(bt.x.mul(0.8).add(bt.y.mul(0.6)), bt.y.mul(0.8).sub(bt.x.mul(0.6))), t).mul(2) };
    if (!wide) return near;
    const broad = xz.div(wide).add(vec2(mid.r, mid.g).mul(0.12)), c = texture(sheets.land, broad).depth(int(i)).rgb.div(vec3(...mean)), d = texture(sheets.landN, broad).depth(int(i)).rg.sub(0.5).mul(2.2);
    return { paint: near.paint.mul(mix(vec3(1), mix(vec3(1), c, 0.3), over)), tilt: near.tilt.mul(over.mul(-0.6).add(1)).add(d.mul(over).mul(0.22)) };
  };
  stuff.colorNode = Fn(() => {
    const sand = lay(0, 2.3), steps = lay(1, 3.6, 19), ripples = lay(2, 7.5, 41), earth = lay(3, 5.2, 29), gravel = lay(4, 3.1, 17);
    // How much each kind of ground shows here.
    const path = masks.b, town = smoothstep(0.1, 0.5, masks.r.add(mid.r.sub(0.5).mul(0.35))), litter = masks.a.mul(fine.g.mul(0.9).add(0.45)).saturate();
    const trod = max(path.mul(1.2), smoothstep(0.02, 0.2, masks.r)).add(mid.r.sub(0.62)).saturate(), blown = smoothstep(0.5, 0.68, noise.r).mul(town.oneMinus()).mul(path.oneMinus()), rough = above.rock ? smoothstep(0.4, 0.6, mid.r.mul(0.6).add(noise.g.mul(0.4))).mul(0.8) : smoothstep(0.35, 0.75, stones.add(mid.g.sub(0.5).mul(0.5))).max(smoothstep(0.62, 0.8, mid.r.mul(0.6).add(noise.g.mul(0.4))).mul(0.5));
    const tilt = sand.tilt.mul(0.5).toVar(), paint = sand.paint.toVar();
    const put = (what: ReturnType<typeof lay>, much: N, deep: number, strong = 1) => { tilt.assign(mix(tilt, what.tilt.mul(deep), much)); paint.assign(mix(paint, mix(vec3(1), what.paint, strong), much)); };
    put(steps, smoothstep(0.25, 0.6, trod.add(mid.g.mul(0.4)).sub(0.1)).mul(0.9), 0.9);
    put(ripples, blown.mul(smoothstep(0.35, 0.65, mid.g)).mul(0.6), 0.55, 0.4);
    put(gravel, rough.mul(0.85), 0.7, 0.8);
    put(earth, town.mul(0.8), 0.8, 0.8);
    // Lines that hooves and carts wore, along each road.
    const lines = sin(path.mul(26).add(fine.r.mul(2.2))).mul(smoothstep(0.12, 0.4, path)).mul(smoothstep(1, 0.75, path));
    const tone = noise.r.sub(0.5).mul(0.5).add(mid.g.sub(0.5).mul(over.mul(-0.2).add(0.42))).add(fine.g.sub(0.5).mul(0.14)).add(1);
    const soil: N = light.soil, out = soil.mul(mix(vec3(1), vec3(1.0, 0.84, 0.7), smoothstep(0.3, 0.75, noise.g))).mul(tone).toVar();
    out.assign(mix(out, soil.mul(vec3(1.4, 1.36, 1.3)), smoothstep(0.25, 0.6, path).mul(0.85)));
    out.mulAssign(lines.mul(0.13).add(1));
    out.assign(mix(out, soil.mul(vec3(0.9, 0.87, 0.84)), town.mul(0.6)));
    out.mulAssign(mix(vec3(1), paint, 0.85));
    // Stony ground is darker, and the wheels have pressed the middle of a road and thrown the sand to its sides.
    out.mulAssign(mix(vec3(1), vec3(0.76, 0.735, 0.72), smoothstep(0.35, 0.8, stones.add(mid.g.sub(0.5).mul(0.6))).mul(path.oneMinus()).mul(town.oneMinus())));
    out.mulAssign(smoothstep(0.04, 0.2, path).mul(smoothstep(0.42, 0.22, path)).mul(-0.16).add(1));
    // Under plants the ground is dark with leaves, by water it is wet.
    out.assign(mix(out, vec3(0.13, 0.095, 0.05).mul(paint), litter.mul(0.46)));
    const damp = smoothstep(-9, -1.5, shore.add(fine.g.sub(0.5).mul(6)).add(mid.r.sub(0.5).mul(5))), wet = smoothstep(-2.4, -0.3, shore.add(fine.r.sub(0.5).mul(1.6))).toVar();
    out.assign(mix(out, out.mul(vec3(0.6, 0.57, 0.5)), damp));
    out.mulAssign(mix(vec3(1), vec3(0.62, 0.6, 0.58), wet));
    let steep: N = float(0);
    if (above.rock) {
      const bare = smoothstep(0.3, 0.62, stones.add(mid.g.sub(0.5).mul(0.45))).toVar(), at = (size: number) => { const uv = xz.div(size).add(vec2(positionWorld.y.div(size * 1.7), 0)); return { p: texture(above.rock!.map, uv).rgb.div(vec3(...sheets.means.rock)), t: texture(above.rock!.tilt, uv).rg.sub(0.5).mul(2) }; }, a = at(8.7), b = at(61);
      const stone = mix(vec3(0.115, 0.088, 0.07), vec3(0.2, 0.15, 0.115), smoothstep(0.3, 0.7, noise.g.mul(0.5).add(fine.g.mul(0.5)))).mul(mix(vec3(1), a.p, 0.75)).mul(mix(vec3(1), b.p, 0.85));
      // Sand lies in the folds and on what is level.
      const sandy = smoothstep(0.8, 0.96, normalWorldG.y).mul(smoothstep(0.34, 0.56, mid.g)).mul(0.9);
      steep = bare.mul(sandy.oneMinus()).toVar();
      out.assign(mix(out, stone, steep)); tilt.assign(mix(tilt, a.t.mul(1.1).add(b.t.mul(1.2)), steep));
    }
    const soft = float(1).div(far.mul(0.0016).add(1)), hump = mid.ba.sub(0.5).mul(0.55).add(noise.ba.sub(0.5).mul(0.42)).add(fine.ba.sub(0.5).mul(0.42)).mul(town.oneMinus().mul(0.8).add(0.2)).mul(over.mul(-0.76).add(1)).mul(float(1).sub(steep.mul(0.6)));
    const g = normalWorldG.toVar(), n = normalize(vec3(g.x.add(tilt.x.mul(soft)).add(hump.x), g.y, g.z.add(tilt.y.mul(soft)).add(hump.y))).toVar();
    // Close by, in some places and faintly, the ripples that the wind makes: each patch in its own way and as wide as it likes.
    const calm = float(1).sub(path.mul(0.8)).mul(litter.oneMinus()).mul(wet.oneMinus()).mul(rough.mul(-0.7).add(1)).mul(smoothstep(14, 4, far)).toVar(), tug = texture(sheets.clouds, xz.div(17.3).add(0.7)).toVar();
    const waves = (x: number, y: number, long: number, k: number, there: N) => { const bent = xz.x.mul(x).add(xz.y.mul(y)).div(long).mul(Math.PI * 2).add(sin(xz.x.mul(1.31 * k).add(sin(xz.y.mul(0.93)).mul(1.4))).mul(3.4)).add(sin(xz.y.mul(2.7).sub(xz.x.mul(1.9 * k))).mul(1.3)).add(tug.r.sub(0.5).mul(46 * k)).toVar(), much = there.mul(calm).mul(tug.g.mul(0.9).add(0.25)).toVar(); return { tilt: vec3(x, 0, y).mul(cos(bent).add(cos(bent.mul(2).add(0.9)).mul(0.35))).mul(much), tone: sin(bent).mul(much) }; };
    const one = waves(0.86, 0.51, 0.105, 1, smoothstep(0.55, 0.72, tug.g.mul(0.6).add(mid.g.mul(0.4)))), two = waves(0.97, -0.22, 0.15, 0.7, smoothstep(0.45, 0.28, tug.g.mul(0.6).add(mid.g.mul(0.4))));
    n.assign(normalize(n.add(one.tilt.mul(0.13)).add(two.tilt.mul(0.1))));
    out.mulAssign(one.tone.add(two.tone).mul(0.045).add(1));
    // Where the sheet is coarse the river is painted on it.
    // The wide picture is coarse: a stream of a few metres is only a hint in it, so it is taken for deeper than it says.
    const flood = smoothstep(-2.2, -0.4, shore).mul(smoothstep(264, 281, box)).toVar(), slow = tsl.time.mul(0.006), wave = texture(sheets.clouds, xz.div(23).add(slow)).ba.add(texture(sheets.clouds, xz.yx.div(9.3).sub(slow)).ba).sub(1).mul(0.12);
    out.assign(mix(out, mix(vec3(0.1, 0.11, 0.075), vec3(0.018, 0.055, 0.06), smoothstep(-4, 4, shore)), flood)); n.assign(normalize(mix(n, vec3(wave.x, 1, wave.y), flood)));
    nLand.assign(n); wetness.assign(max(wet.mul(0.62), flood)); shut.assign(mix(float(1), 0.62, litter));
    return vec4(out, 1);
  })();
  const normalWorldG: N = varying(normalGeometry), nLand: N = tsl.property("vec3", "nLand"), wetness: N = tsl.property("float", "wetness"), shut: N = tsl.property("float", "shut");
  stuff.normalNode = worldNormal(nLand).normalize();
  stuff.roughnessNode = mix(float(0.96), 0.09, wetness);
  const bounce = bounced(light, above, nLand, tsl.diffuseColor.rgb, shut);
  stuff.aoNode = bounce.ao; stuff.emissiveNode = tsl.diffuseColor.rgb.mul(light.soil).mul(light.thrown).mul(light.strength).mul(float(1).sub(seen(above.around, xz).r)).mul(0.16);
  // The shaped sand and the sheet around it share one rim.
  const off = xz.sub(patch.xy).length();
  stuff.maskNode = close ? off.lessThan(patch.z.add(0.3)) : off.greaterThan(patch.z);
  return stuff;
}

/** Where each copy of a piece stands: `spot` is its place and turn, `size` its size to each side and its luck, `tint` its colour. */
export function placed(lean = 0) {
  const spot: N = attribute("spot", "vec4"), size: N = attribute("size", "vec4"), tint: N = attribute("tint", "vec4"), c = cos(spot.w), s = sin(spot.w);
  const turn = (v: N) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
  const own = positionGeometry.mul(size.xyz), leaning = lean ? own.add(vec3(own.y.mul(size.w.sub(0.5)).mul(lean), 0, own.y.mul(size.w.mul(7.3).fract().sub(0.5)).mul(lean))) : own;
  const vc = varying(c), vs = varying(s);
  return { position: turn(leaning).add(spot.xyz), own: varying(own), size: varying(size), tint: varying(tint), foot: varying(spot.y), turned: (v: N) => vec3(v.x.mul(vc).add(v.z.mul(vs)), v.y, v.z.mul(vc).sub(v.x.mul(vs))), way: varying(normalGeometry.div(size.xyz)) };
}

export function wallStuff(light: Light, sheets: Sheets, above: Above): THREE.MeshStandardNodeMaterial {
  const stuff = new THREE.MeshStandardNodeMaterial({ metalness: 0 }), at = placed(), feel: N = attribute("feel", "vec4"), paint: N = varying(attribute("paint", "vec3")), kind = varying(feel.y), baked = varying(feel.x), wear = varying(feel.z);
  const nWall: N = tsl.property("vec3", "nWall"), rough: N = tsl.property("float", "roughWall");
  stuff.positionNode = at.position;
  stuff.colorNode = Fn(() => {
    const id = kind.add(0.5).floor().toVar(), way = normalize(at.way).toVar(), a = abs(way), top = step(0.62, a.y), side = step(a.z, a.x), luck = at.size.w, P = at.own.toVar();
    const px = dFdx(P).toVar(), py = dFdy(P).toVar(), flat = (v: N) => mix(mix(v.xy, v.zy, side), v.xz, top);
    const uv = flat(P).toVar(), ux = flat(px), uy = flat(py), jump = vec2(luck.mul(17.3), luck.mul(31.7));
    // Metres that one picture spans: plaster, planks, mats, dark, stone, cloth, pots.
    const isWood = id.equal(1), isMat = id.equal(2), isDark = id.equal(3), isStone = id.equal(4), isMud = id.equal(0), isBrick = id.equal(7), isMarble = id.equal(11), isLead = id.equal(8), isDome = id.equal(9).or(id.equal(12)), isTile = id.equal(10);
    const span = select(isWood, float(1.3), select(isMat, float(1.7), select(isStone, float(3.6), select(isBrick, float(2.1), select(isMarble, float(5), float(3.1))))));
    const layer = select(id.greaterThan(7), select(isMarble, int(4), int(5)), int(id)), look = (map: N, l: N, k: N) => texture(map, uv.div(k).add(jump)).grad(ux.div(k), uy.div(k)).depth(l);
    const skin = look(sheets.walls, layer, span).rgb.toVar(), skinN = look(sheets.wallsN, layer, span).rgb.toVar();
    const mean = select(isWood, vec3(...sheets.means.planks), select(isMat, vec3(...sheets.means.mat), select(isStone, vec3(...sheets.means.stone), select(isMud, vec3(...sheets.means.plaster), select(isBrick, vec3(...sheets.means.brick), select(isMarble, vec3(...sheets.means.stone), vec3(...sheets.means.lime)))))));
    const spots = texture(sheets.clouds, uv.div(6.3).add(jump)).grad(ux.div(6.3), uy.div(6.3)).toVar(), drips = texture(sheets.clouds, uv.mul(vec2(0.21, 0.018)).add(jump)).grad(ux.mul(0.21), uy.mul(0.21)).toVar(), high = P.y, rise = positionGeometry.y;
    // The house's own earth, and whether it was whitened.
    const warm = mix(mix(vec3(0.5, 0.385, 0.27), vec3(0.37, 0.235, 0.15), luck.mul(5.7).fract()), vec3(0.45, 0.375, 0.29), step(0.66, luck.mul(23.7).fract())), pale = vec3(0.62, 0.535, 0.42), earth = mix(warm, pale, smoothstep(0.62, 0.78, luck)).mul(luck.mul(13.1).fract().mul(0.24).add(0.88)).mul(at.tint.rgb);
    const base = select(isWood, vec3(0.19, 0.125, 0.078), select(isMat, vec3(0.42, 0.31, 0.18), select(isDark, vec3(0.018, 0.013, 0.01), select(isStone, vec3(0.52, 0.42, 0.29).mul(at.tint.rgb), select(id.equal(5), mix(vec3(0.6, 0.5, 0.37), vec3(0.42, 0.2, 0.12), step(0.5, luck.mul(3.3).fract())), select(id.equal(6), vec3(0.44, 0.22, 0.12), select(isBrick, vec3(0.46, 0.3, 0.185).mul(at.tint.rgb), select(isMarble, vec3(0.6, 0.545, 0.46), select(isLead, vec3(0.265, 0.265, 0.255), select(id.equal(9), vec3(0.075, 0.2, 0.145), select(id.equal(12), vec3(0.42, 0.27, 0.09), select(isTile, vec3(0.4, 0.19, 0.105).mul(luck.mul(7.7).fract().mul(0.15).add(0.92)), earth))))))))))));
    const out = base.mul(mix(vec3(1), skin.div(mean), select(isMud, float(0.9), select(isMarble.or(isLead), float(0.3), select(isDome, float(0.35), select(isStone, float(0.62), float(0.8))))))).mul(paint).toVar(), tilt = skinN.rg.sub(0.5).mul(2).mul(select(isMud, float(0.75), select(isBrick, float(1.8), select(isMarble.or(isDome).or(isLead), float(0.22), float(0.9))))).toVar();
    // Where the plaster has gone, the bricks show.
    const bare = smoothstep(0.62, 0.7, spots.r.mul(0.62).add(wear.mul(0.55)).add(smoothstep(1.2, 0, high).mul(0.16)).add(skinN.b.sub(0.5).mul(0.3)).add(luck.mul(9.7).fract().sub(0.6).mul(0.22))).mul(select(isMud, float(1), float(0))).mul(top.oneMinus()).toVar();
    const brick = look(sheets.walls, int(7), float(2.1)).rgb, brickN = look(sheets.wallsN, int(7), float(2.1)).rgb;
    out.assign(mix(out, warm.mul(0.86).mul(brick.div(vec3(...sheets.means.brick))).mul(at.tint.rgb), bare)); tilt.assign(mix(tilt, brickN.rg.sub(0.5).mul(2.1), bare));
    // Rain has run down the walls, dust lies at their feet and on the roofs, edges are rubbed pale.
    const solid = select(isMud.or(isStone).or(isBrick), float(1), select(isLead.or(isTile).or(isMarble), float(0.35), select(isDome, float(0.18), float(0))));
    out.mulAssign(mix(float(1), 0.74, smoothstep(0.5, 0.75, drips.g).mul(smoothstep(0.25, 0.75, rise)).mul(top.oneMinus()).mul(solid)));
    out.mulAssign(spots.g.sub(0.5).mul(0.42).add(1));
    const soil: N = light.soil, dust = smoothstep(1.3, 0, high.sub(spots.g.mul(0.9))).mul(0.62).mul(solid);
    out.assign(mix(out, soil.mul(0.8), dust));
    out.assign(mix(out, mix(soil, earth, 0.45).mul(spots.r.mul(0.5).add(0.72)), top.mul(0.72).mul(solid)));
    out.assign(mix(out, out.mul(1.22), wear.mul(solid).mul(bare.oneMinus()).mul(0.6)));
    tilt.addAssign(texture(sheets.clouds, uv.div(4.1).add(jump)).grad(ux.div(4.1), uy.div(4.1)).ba.sub(0.5).mul(0.5).mul(solid));
    const slope = mix(mix(vec3(tilt.x, tilt.y, 0), vec3(0, tilt.y, tilt.x), side), vec3(tilt.x, 0, tilt.y), top);
    nWall.assign(normalize(at.turned(normalize(way.add(slope.mul(select(isDark, float(0), float(0.8))))))));
    rough.assign(select(isWood, float(0.78), select(isDark, float(1), select(isDome, float(0.42), select(isLead, float(0.6), select(isMarble, float(0.7), float(0.94)))))));
    return vec4(out, 1);
  })();
  stuff.normalNode = worldNormal(nWall).normalize();
  stuff.roughnessNode = rough;
  const bounce = bounced(light, above, nWall, tsl.diffuseColor.rgb, baked);
  stuff.aoNode = bounce.ao; stuff.emissiveNode = bounce.warm;
  return stuff;
}

/** Leaves let some of the sun through, and glow when it stands behind them. */
class LeafLight extends THREE.PhysicalLightingModel {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  direct(input: any, builder: any) {
    const { lightDirection, lightColor, reflectedLight } = input, through = tsl.normalView.dot(lightDirection).negate().mul(0.6).add(0.4).saturate(), ahead: N = pow((tsl.positionViewDirection as N).dot(lightDirection.negate()).saturate(), 5);
    reflectedLight.directDiffuse.addAssign((tsl.diffuseColor.rgb as N).mul(vec3(1.15, 1.2, 0.5)).mul(lightColor).mul(through.mul(0.55).add(ahead.mul(0.8))).div(Math.PI));
    super.direct(input, builder);
  }
}
class LeafStuff extends THREE.MeshStandardNodeMaterial {
  setupLightingModel() { return new LeafLight(); }
}
/** Without a picture these are blades of dry grass. With `tilts` each card is a spray, and every leaf on it has a way of its own. */
export function leafStuff(light: Light, map: THREE.Texture | null, above: Above, tilts: THREE.Texture | null = null): THREE.MeshStandardNodeMaterial {
  const stuff = new LeafStuff({ metalness: 0, side: THREE.DoubleSide, alphaTest: map ? 0.45 : 0 }), at = placed(0.09), feel: N = attribute("feel", "vec4"), shade = varying(feel.x), luck = varying(feel.y), out3: N = normalize(at.turned(varying(normalGeometry)));
  let way: N = out3;
  if (tilts) {
    const across: N = attribute("across", "vec3"), side = normalize(at.turned(varying(across))), up = normalize(at.turned(varying(vec3(feel.z, float(1).sub(feel.z.mul(feel.z)).sub(feel.w.mul(feel.w)).max(0).sqrt(), feel.w)))), face = side.cross(up), t: N = texture(tilts).rgb.sub(0.5).mul(2);
    way = normalize(out3.mul(0.95).add(side.mul(t.x).add(up.mul(t.y)).mul(1.15)).add(face.mul(t.z).mul(dot(face, out3).sign()).mul(0.3))).toVar();
  }
  const leaf: N = map ? texture(map).bias(tilts ? -1.6 : -0.9).toVar() : vec4(mix(vec3(0.44, 0.33, 0.17), vec3(0.62, 0.5, 0.29), luck), 1), spread: N = tsl.uv().mul(map ? (map.image as { width: number }).width : 1), small: N = max(dot(dFdx(spread), dFdx(spread)), dot(dFdy(spread), dFdy(spread))).log2().mul(0.5).clamp(0, 5);
  stuff.positionNode = at.position;
  stuff.colorNode = Fn(() => {
    const lum = dot(leaf.rgb, vec3(0.3, 0.6, 0.1)), own = mix(vec3(lum), leaf.rgb, at.tint.a).mul(map ? vec3(0.76, 1.03, 0.78) : vec3(1)).mul(tilts ? lum.div(0.085).clamp(0.22, 1.9).mul(vec3(0.84, 0.69, 0.7)) : 1), hue = luck.sub(0.5).mul(0.22).add(at.size.w.sub(0.5).mul(0.3));
    const out = own.mul(at.tint.rgb).mul(vec3(hue.add(1), hue.mul(0.4).add(1), hue.negate().mul(0.5).add(1))).mul(tilts ? shade.mul(shade).mul(0.75).add(0.25) : shade.mul(0.55).add(0.45));
    // Small pictures of leaves lose their edges to the gaps: the smaller the picture is on the screen, the more of the edge is kept.
    return vec4(out, map ? leaf.a.mul(small.mul(tilts ? 0.05 : 0.2).add(1)) : 1);
  })();
  stuff.normalNode = worldNormal(way).normalize();
  stuff.roughnessNode = float(0.86);
  const bounce = bounced(light, above, way, tsl.diffuseColor.rgb, shade);
  stuff.aoNode = bounce.ao.mul(0.95); stuff.emissiveNode = bounce.warm.mul(0.8);
  return stuff;
}

/** Bark, by its place on the trunk; rocks and dead wood, by their own pictures. */
const softer = (c: N) => mix(vec3(dot(c, vec3(0.33))), c, 0.45);
export function solidStuff(light: Light, map: THREE.Texture, normals: THREE.Texture, mean: number[], base: [number, number, number], above: Above, by: "uv" | "place", span = 0.6): THREE.MeshStandardNodeMaterial {
  const stuff = new THREE.MeshStandardNodeMaterial({ metalness: 0 }), at = placed(0.09), feel: N = attribute("feel", "vec4"), shade = varying(feel.x), way: N = normalize(at.turned(varying(normalGeometry))).toVar();
  stuff.positionNode = at.position;
  const own = at.own, a = abs(varying(normalGeometry)), uv: N = by === "uv" ? tsl.uv() : select(a.x.greaterThan(a.z), own.zy, own.xy).div(vec2(span, span * 1.6));
  const up = way.y.saturate(), soil: N = light.soil, dust = by === "uv" ? smoothstep(0.35, 0, positionWorld.y.sub(at.foot)).mul(0.6).add(pow(up, 3).mul(0.28)) : smoothstep(0.3, 0, positionWorld.y.sub(at.foot)).mul(0.5);
  stuff.colorNode = vec4(mix(vec3(...base).mul(softer(texture(map, uv).rgb.div(vec3(...mean)))).mul(at.tint.rgb), soil.mul(0.9), dust), 1);
  if (by === "place") { const t = texture(normals, uv).rg.sub(0.5).mul(1.6); stuff.normalNode = worldNormal(normalize(way.add(vec3(t.x, t.y.mul(0.5), t.x.negate())))).normalize(); }
  else {
    const t = texture(normals).rg.sub(0.5).mul(2), n = normalize(at.turned(varying(normalGeometry)));
    // No tangents are kept: they are found from how the picture lies on the screen.
    const p1 = dFdx(positionWorld), p2 = dFdy(positionWorld), q1 = dFdx(tsl.uv()), q2 = dFdy(tsl.uv()), r2 = p2.cross(n), r1 = n.cross(p1), T = r2.mul(q1.x).add(r1.mul(q2.x)), B = r2.mul(q1.y).add(r1.mul(q2.y)), k = tsl.inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-9));
    stuff.normalNode = worldNormal(normalize(n.add(T.mul(t.x).sub(B.mul(t.y)).mul(k)))).normalize();
  }
  stuff.roughnessNode = float(0.9);
  const bounce = bounced(light, above, way, tsl.diffuseColor.rgb, shade);
  stuff.aoNode = bounce.ao; stuff.emissiveNode = bounce.warm;
  return stuff;
}

export function waterStuff(sheets: Sheets, above: Above): THREE.MeshStandardNodeMaterial {
  const stuff = new THREE.MeshStandardNodeMaterial({ metalness: 0, transparent: true, depthWrite: false }), xz: N = positionWorld.xz, drift: N = tsl.time.mul(0.006), a = texture(sheets.clouds, xz.div(23).add(drift)).ba, b = texture(sheets.clouds, xz.yx.div(9.3).sub(drift)).ba, c = texture(sheets.clouds, xz.div(3.7).add(drift.mul(2))).ba, deep = smoothstep(-0.4, 6.5, seen(above.masks, xz).g.sub(0.5).mul(40));
  const t = a.add(b).add(c).sub(1.5).mul(0.16);
  stuff.normalNode = worldNormal(normalize(vec3(t.x, 1, t.y))).normalize();
  stuff.colorNode = vec4(mix(vec3(0.1, 0.11, 0.075), vec3(0.018, 0.055, 0.06), deep), smoothstep(-0.15, 2.6, seen(above.masks, xz).g.sub(0.5).mul(40)).mul(0.62).add(0.35));
  stuff.roughnessNode = float(0.09);
  stuff.envMapIntensity = 1.4;
  return stuff;
}

/** The dome of the sky. Its picture has the sun in the middle. */
export function skyStuff(light: Light, map: THREE.Texture, floor = false): THREE.MeshBasicNodeMaterial {
  const stuff = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }), way = normalize(positionWorld.sub(cameraPosition)), turn = Math.atan2(light.sun.x, light.sun.z), { toSun } = light;
  const around = tsl.atan(way.x, way.z).sub(turn).negate().div(Math.PI * 2).add(0.5), up = tsl.asin(way.y.clamp(-1, 1)).div(Math.PI / 2), raw = texture(map, vec2(around, up.max(0.004))).level(0).rgb, sky = raw.mul(raw).mul(6).mul(floor ? vec3(1.2, 0.97, 0.74) : vec3(1.45, 1.42, 1.36));
  const near = dot(way, toSun).saturate(), glare = light.glow.mul(pow(near, 90).mul(1.6).add(pow(near, 12).mul(0.35)));
  const mist = mix(light.haze, light.hazeSun, pow(near, 4)), low = exp(up.max(0).mul(-16)).mul(0.62), dome = mix(sky.mul(0.92).add(glare), mist, low);
  stuff.colorNode = floor ? mix(dome, light.soil.mul(light.glow).mul(light.strength).mul(light.toSun.y).div(Math.PI).mul(0.6).add(light.soil.mul(0.6)), smoothstep(0.02, -0.05, way.y)) : dome;
  return stuff;
}
