import * as THREE from "three/webgpu";
import * as tsl from "three/tsl";
import { REACH, TRAILS } from "./land";
import { SPAN } from "./relief";
import type { Picture } from "./shape";
import { DIR, type Hand } from "./shop";
import { FAR } from "./water";

/** What things are made of: sand, walls, leaves, stone, water, sky. All in the light of one low sun. */

// The types of three's shader language do not follow swizzles and mixed operands well; the shaders are checked by the pictures.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const { attribute, texture, uniform, float, vec2, vec3, vec4, mix, smoothstep, positionGeometry, normalGeometry, positionWorld, cameraPosition, cameraViewMatrix, Fn, varying, dFdx, dFdy, normalize, max, abs, pow, dot, sin, cos, select, exp, int, positionView, step } = tsl as N;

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
  readonly thick: N = uniform(0.00006);
  /** Where things were on the screen, now and one frame ago, and the two moments. What the wind moves needs both, or it would smear. */
  readonly now: N = uniform(new THREE.Matrix4()); readonly before: N = uniform(new THREE.Matrix4()); readonly time: N = uniform(0); readonly was: N = uniform(0);
  /** How dark the shadows of the clouds are: they belong to the view from far. */
  readonly clouded: N = uniform(0.5);
  /** How much sun the clouds let through to a place. They drift. */
  cover(clouds: THREE.Texture, at: N): N {
    const t = this.time, far = texture(clouds, at.div(1270).add(vec2(t.mul(0.0021), t.mul(0.0008)))).level(0).r.mul(0.68).add(texture(clouds, at.div(437).add(vec2(t.mul(0.0047), t.mul(0.002)))).level(0).r.mul(0.32));
    return float(1).sub(smoothstep(0.5, 0.74, far).mul(this.clouded));
  }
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

/** A picture that repeats, from numbers. */
export function told({ data, side, deep, one }: Picture, colours = false): THREE.DataTexture | THREE.DataArrayTexture {
  const map = deep ? new THREE.DataArrayTexture(data, side, side, deep) : new THREE.DataTexture(data, side, side, THREE.RGBAFormat);
  map.format = one ? THREE.RedFormat : THREE.RGBAFormat; map.colorSpace = colours ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tiled(map as THREE.DataTexture);
}
function tiled<T extends THREE.Texture>(map: T): T {
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 8; map.needsUpdate = true;
  return map;
}

/** Everything that is downloaded once and kept while the page lives in the dive. */
export class Sheets {
  land!: THREE.DataArrayTexture; landN!: THREE.DataArrayTexture; walls!: THREE.DataArrayTexture; wallsN!: THREE.DataArrayTexture;
  clouds!: THREE.DataTexture; relief!: THREE.DataArrayTexture;
  means: Record<string, number[]> = {};
  private readonly own = new Map<string, Promise<THREE.Texture>>();
  async open(side: number, hand: Hand) {
    const names = (of: string[], tilt: boolean) => of.map((name) => (tilt ? `${name}-n` : name));
    const [means, clouds, relief, ...maps] = await Promise.all([fetch(`${DIR}means.json`).then((r) => r.json()), hand.ask("clouds"), hand.ask("relief", side), ...[LAND, WALLS].flatMap((of) => [false, true].map((tilt) => hand.ask("sheet", names(of, tilt), side)))]);
    this.means = means; this.clouds = told(clouds) as THREE.DataTexture; this.relief = told(relief) as THREE.DataArrayTexture;
    [this.land, this.landN, this.walls, this.wallsN] = maps.map((map, i) => told(map, i % 2 === 0)) as THREE.DataArrayTexture[];
    return this;
  }
  /** One picture. Those that a model laid out itself (leaves, stones, dead wood) count from their top. */
  one(name: string, colours = true): Promise<THREE.Texture> {
    let has = this.own.get(name);
    if (!has) this.own.set(name, has = fetch(`${DIR}${name}.webp`).then((r) => { if (!r.ok) throw new Error(`${name} ${r.status}`); return r.blob(); })
      .then((blob) => createImageBitmap(blob, { imageOrientation: /^(leaf|twigs|rock\d|stones|log|branch)/.test(name) ? "none" : "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" }))
      .then((one) => { const map = tiled(new THREE.Texture(one as unknown as HTMLImageElement)); map.flipY = false; if (colours) map.colorSpace = THREE.SRGBColorSpace; return map; }));
    return has;
  }
  dispose() { for (const map of [this.land, this.landN, this.walls, this.wallsN, this.clouds, this.relief]) if (map) { map.dispose(); (map.source as { data: unknown }).data = null; } for (const map of this.own.values()) void map.then((m) => m.dispose()); this.own.clear(); }
}

/** The pictures of one place, from above. */
export interface Above { masks: THREE.Texture; around: THREE.Texture; /** The wide land, seven times as far. */ wide: THREE.Texture; /** The paths that were trodden. */ trails: THREE.Texture; /** 1 by the sea, less by a river. */ sea?: N; /** The rock of the hills, where there are any. */ rock?: { map: THREE.Texture; tilt: THREE.Texture } }

/** A picture that repeats, without the eye finding out: slow noise shifts it from place to place, and it is never turned, since the shade in it belongs to this sun. */
const vary = (sheets: Sheets, at: N) => texture(sheets.clouds, at.div(61)).r.mul(0.6).add(texture(sheets.clouds, at.yx.div(173).add(0.3)).g.mul(0.4)).mul(9).toVar();
function loose(map: THREE.Texture, layer: N, uv: N, k: N, blur = 0): N {
  const i = k.floor(), f = k.fract(), shift = (n: N) => vec2(sin(n.mul(3.17).add(1)), sin(n.mul(7.31).add(2))).mul(0.5), soft = 2 ** blur, dx = dFdx(uv).mul(soft).toVar(), dy = dFdy(uv).mul(soft).toVar(), at = (n: N) => texture(map, uv.add(shift(n))).grad(dx, dy).depth(layer).toVar(), a = at(i), b = at(i.add(1));
  return mix(a, b, smoothstep(0.3, 0.7, f.sub(dot(a.rgb.sub(b.rgb), vec3(0.12))))).toVar();
}
/** Noise of two sizes that never meet again. */
const uneven = (map: THREE.Texture, at: N, size: number, from: number) => texture(map, at.div(size).add(from)).add(texture(map, at.div(size * 1.381).add(from + 0.43))).mul(0.5).sub(0.5).mul(1.36).add(0.5).saturate().toVar();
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
  const stuff = new THREE.MeshStandardNodeMaterial({ metalness: 0 }), P = positionWorld, xz: N = P.xz, noise = uneven(sheets.clouds, xz, 143, 0), mid = uneven(sheets.clouds, xz, 37, 0.37), fine = uneven(sheets.clouds, xz, 9.1, 0.11);
  const where = vary(sheets, xz), near = seen(above.masks, xz).toVar(), far = positionView.z.negate();
  // Past the edge of the near pictures the wide one speaks.
  const box = max(abs(xz.x), abs(xz.y)), beyond = smoothstep(262, 284, box).toVar(), wide: N = texture(above.wide, xz.div(FAR * 2).add(0.5)).toVar(), masks: N = vec4(near.r.mul(beyond.oneMinus()), mix(near.g, wide.g, beyond), mix(near.b, wide.b, beyond), near.a.mul(beyond.oneMinus())).toVar();
  const stones = mix(seen(above.around, xz).a, wide.r, beyond).toVar(), shore = masks.g.sub(0.5).mul(40).toVar();
  // From far off the fine grain is gone; the same ground is then laid once more, larger.
  const over = smoothstep(35, 120, far).toVar();
  const lay = (i: number, size: number, wide = 0) => {
    const uv = xz.div(size), mean = sheets.means[LAND[i]], near = { paint: loose(sheets.land, int(i), uv, where.add(i * 1.7)).rgb.div(vec3(...mean)), tilt: loose(sheets.landN, int(i), uv, where.add(i * 1.7)).rg.sub(0.5).mul(2) };
    if (!wide) return near;
    const broad = xz.div(wide).add(vec2(mid.r, mid.g).mul(0.12)), c = loose(sheets.land, int(i), broad, where.add(i * 2.3)).rgb.div(vec3(...mean)), d = loose(sheets.landN, int(i), broad, where.add(i * 2.3)).rg.sub(0.5).mul(2.2);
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
    const tone = noise.r.sub(0.5).mul(0.5).add(mid.g.sub(0.5).mul(over.mul(-0.2).add(0.42))).add(fine.g.sub(0.5).mul(0.14)).add(1);
    const soil: N = light.soil, out = soil.mul(mix(vec3(1), vec3(1.0, 0.84, 0.7), smoothstep(0.3, 0.75, noise.g))).mul(tone).toVar();
    out.assign(mix(out, soil.mul(vec3(1.22, 1.19, 1.15)), smoothstep(0.12, 0.7, path).mul(0.5)));
    // The paths themselves, trodden pale and a hand deep.
    const way = xz.div(TRAILS * 2).add(0.5), step_ = 0.34 / (TRAILS * 2), worn = (x: number, y: number) => texture(above.trails, way.add(vec2(x * step_, y * step_))).r, inside = smoothstep(TRAILS, TRAILS - 30, box), trail = worn(0, 0).mul(inside).toVar(), rut = vec2(worn(1, 0).sub(worn(-1, 0)), worn(0, 1).sub(worn(0, -1))).mul(inside).mul(town.mul(-0.6).add(1)).toVar();
    out.assign(mix(out, soil.mul(vec3(1.34, 1.31, 1.26)), trail.mul(0.5)));
    out.assign(mix(out, soil.mul(vec3(0.9, 0.87, 0.84)), town.mul(0.6)));
    out.mulAssign(mix(vec3(1), paint, 0.85));
    // Stony ground is darker, and the wheels have pressed the middle of a road and thrown the sand to its sides.
    out.mulAssign(mix(vec3(1), vec3(0.76, 0.735, 0.72), smoothstep(0.35, 0.8, stones.add(mid.g.sub(0.5).mul(0.6))).mul(path.oneMinus()).mul(town.oneMinus())));
    // Under plants the ground is dark with leaves, by water it is wet.
    out.assign(mix(out, vec3(0.13, 0.095, 0.05).mul(paint), litter.mul(0.6)));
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
    const flood = smoothstep(-2.2, -0.4, shore).mul(smoothstep(264, 281, box)).toVar(), slow = light.time.mul(0.006), wave = texture(sheets.clouds, xz.div(23).add(slow)).ba.add(texture(sheets.clouds, xz.yx.div(9.3).sub(slow)).ba).sub(1).mul(0.12);
    out.assign(mix(out, mix(vec3(0.1, 0.11, 0.075), vec3(0.018, 0.055, 0.06), smoothstep(-4, 4, shore)), flood)); n.assign(normalize(mix(n, vec3(wave.x, 1, wave.y), flood)));
    // The fine shape of the sand, with its own shade: hollows where many walked, backs where the wind has been, pebbles on stony ground; and the last two once more at a larger size, for whoever looks from far.
    const feet = xz.sub(patch.xy).length(), here = smoothstep(70, 22, feet).mul(step(0.5, patch.z)), ground = float(1).sub(steep).mul(wet.oneMinus()).mul(flood.oneMinus()).toVar(), still = blown.mul(0.75).add(0.25);
    const shape = (layer: number, size: number, much: N, soft = 0) => { const s = loose(sheets.relief, int(layer), xz.div(SPAN * size).add(layer * 0.37), where.mul(1 / Math.sqrt(size)).add(layer * 3.1), soft), k = much.mul(ground).toVar(); n.addAssign(vec3(s.r.sub(0.5).mul(2.5), 0, s.g.sub(0.5).mul(2.5)).mul(k)); sunned.mulAssign(mix(float(1), s.a, k.min(1))); return { s, k }; };
    sunned.assign(1);
    n.addAssign(vec3(rut.x, 0, rut.y).mul(0.42).mul(ground));
    const walkedOn = max(max(path, trail).mul(0.9), max(here, smoothstep(0.45, 0.7, mid.r.mul(0.5).add(noise.g.mul(0.5))).mul(0.8).add(0.12))).max(town.mul(0.5)).toVar();
    shape(0, 1, close ? walkedOn.mul(smoothstep(12.5, 14.9, feet).mul(1.3).add(0.15)) : walkedOn.mul(1.45));
    shape(2, 1, still.mul(walkedOn.oneMinus()).mul(0.7));
    // Of the large copy only the broad backs are taken, not the ripples on them.
    shape(2, 5.3, town.oneMinus().mul(path.oneMinus()).mul(0.9), 3.6);
    const strewn = smoothstep(0.3, 0.7, stones.add(mid.g.sub(0.5).mul(0.7))).max(smoothstep(0.6, 0.75, mid.r)).mul(town.oneMinus()).mul(max(path, trail).oneMinus()).toVar();
    for (const [size, much] of [[1, strewn.max(0.2)], [2.9, strewn.mul(smoothstep(40, 90, far))]] as [number, N][]) { const { s, k } = shape(1, size, much.mul(close ? 0 : 1)); out.assign(mix(out, mix(vec3(0.2, 0.15, 0.115), vec3(0.36, 0.28, 0.21), s.b), smoothstep(0.1, 0.5, s.b).mul(k).mul(0.85))); }
    // At one's feet: grit, and the grains themselves.
    const byMe = smoothstep(15, 5, far).mul(ground).toVar(), grit = shape(1, 0.27, byMe.mul(smoothstep(0.3, 0.62, fine.r.mul(0.6).add(mid.g.mul(0.4))).mul(0.65).add(0.15)));
    out.assign(mix(out, out.mul(mix(vec3(0.58, 0.55, 0.54), vec3(1.25, 1.22, 1.18), grit.s.b)), smoothstep(0.1, 0.5, grit.s.b).mul(grit.k).mul(0.8)));
    out.mulAssign(mix(vec3(1), loose(sheets.land, int(0), xz.div(0.83), where.add(5.5)).rgb.div(vec3(...sheets.means[LAND[0]])), smoothstep(8, 2.5, far).mul(0.38)));
    n.assign(normalize(n));
    nLand.assign(n); wetness.assign(max(wet.mul(0.62), flood)); shut.assign(mix(float(1), 0.62, litter));
    return vec4(out, 1);
  })();
  const normalWorldG: N = varying(normalGeometry), nLand: N = tsl.property("vec3", "nLand"), wetness: N = tsl.property("float", "wetness"), shut: N = tsl.property("float", "shut"), sunned: N = tsl.property("float", "sunned");
  stuff.normalNode = worldNormal(nLand).normalize();
  stuff.receivedShadowNode = ((shadow: N) => shadow.mul(sunned)) as never;
  stuff.roughnessNode = mix(float(0.96), 0.09, wetness);
  const bounce = bounced(light, above, nLand, tsl.diffuseColor.rgb, shut);
  stuff.aoNode = bounce.ao; stuff.emissiveNode = tsl.diffuseColor.rgb.mul(light.soil).mul(light.thrown).mul(light.strength).mul(float(1).sub(seen(above.around, xz).r)).mul(0.16);
  // The shaped sand and the sheet around it share one rim.
  const off = xz.sub(patch.xy).length();
  stuff.maskNode = close ? off.lessThan(patch.z.add(0.3)) : off.greaterThan(patch.z);
  return stuff;
}

/** Where each copy of a piece stands: `spot` is its place and turn, `size` its size to each side and its luck, `tint` its colour, `lie` how it leans to the ground. */
export function placed(lean = 0, light: Light | null = null, leaf = false) {
  const spot: N = attribute("spot", "vec4"), size: N = attribute("size", "vec4"), tint: N = attribute("tint", "vec4"), lie: N = attribute("lie", "vec2"), c = cos(spot.w), s = sin(spot.w);
  // Turned first, then tipped the shortest way, until its own up is the up of the ground.
  const tip = (v: N, to: N) => { const y = float(1).sub(dot(to, to)).max(0.01).sqrt(), axis = vec3(to.y, 0, to.x.negate()); return v.mul(y).add(axis.cross(v)).add(axis.mul(dot(axis, v)).div(y.add(1))); };
  const turn = (v: N) => tip(vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))), lie);
  const own = positionGeometry.mul(size.xyz), leaning = lean ? own.add(vec3(own.y.mul(size.w.sub(0.5)).mul(lean), 0, own.y.mul(size.w.mul(7.3).fract().sub(0.5)).mul(lean))) : own;
  const vc = varying(c), vs = varying(s), vl = varying(lie);
  const stood: N = turn(leaning), high = stood.y.max(0), swing = (t: N) => {
    // Gusts go over the land as waves; trunks bend with them, twigs swing, leaves tremble.
    const gust = sin(spot.x.mul(0.041).add(spot.z.mul(0.027)).add(t.mul(0.62))).mul(0.5).add(0.5), strong = gust.mul(gust).mul(0.85).add(0.3), own = spot.x.mul(1.7).add(spot.z.mul(2.3)), bend = pow(high, 1.35).mul(0.0052).mul(strong).mul(sin(t.mul(1.37).add(own)).mul(0.55).add(0.75));
    const far = vec3(bend.mul(-0.93), 0, bend.mul(0.37));
    if (!leaf) return far;
    const loose = high.mul(1.6).min(1).mul(strong), p = positionGeometry, twig = sin(t.mul(2.9).add(own).add(p.x.mul(2.1)).add(p.y.mul(1.7))).mul(0.014), shake = sin(t.mul(8.3).add(p.x.mul(13)).add(p.z.mul(17)).add(own)).mul(0.0045);
    return far.add(vec3(twig.add(shake), shake.mul(0.8), twig.mul(0.7).sub(shake)).mul(loose));
  };
  const go: N = light ? swing(light.time) : vec3(0), back = light ? varying(go.sub(swing(light.was))) : null;
  const flow = () => { const at = vec4(positionWorld, 1), a = light!.now.mul(at), b = light!.before.mul(vec4(positionWorld.sub(back), 1)); return tsl.mrt({ velocity: vec4(a.xy.div(a.w).sub(b.xy.div(b.w)), 0, 1) } as never); };
  return { flow, position: stood.add(spot.xyz).add(go), own: varying(own), size: varying(size), tint: varying(tint), foot: varying(spot.y), turned: (v: N) => tip(vec3(v.x.mul(vc).add(v.z.mul(vs)), v.y, v.z.mul(vc).sub(v.x.mul(vs))), vl), way: varying(normalGeometry.div(size.xyz)) };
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
    // Plaster has no joints, so it may be shifted from place to place and never repeats. Courses of stone and brick have to go on.
    const free = select(isMud.or(isDome), float(1), float(0)), part = texture(sheets.clouds, uv.div(19).add(jump)).grad(ux.div(19), uy.div(19)).r.mul(8).mul(free).toVar();
    const layer = select(id.greaterThan(7), select(isMarble, int(4), int(5)), int(id)), look = (map: N, l: N, k: N) => { const u = uv.div(k).add(jump), gx = ux.div(k), gy = uy.div(k), f = part.fract(), at = (n: N) => texture(map, u.add(vec2(sin(n.mul(3.17)), sin(n.mul(7.31))).mul(0.5))).grad(gx, gy).depth(l); return mix(at(part.floor()), at(part.floor().add(1)), smoothstep(0.35, 0.65, f).mul(free)); };
    const skin = look(sheets.walls, layer, span).rgb.toVar(), skinN = look(sheets.wallsN, layer, span).rgb.toVar();
    const mean = select(isWood, vec3(...sheets.means.planks), select(isMat, vec3(...sheets.means.mat), select(isStone, vec3(...sheets.means.stone), select(isMud, vec3(...sheets.means.plaster), select(isBrick, vec3(...sheets.means.brick), select(isMarble, vec3(...sheets.means.stone), vec3(...sheets.means.lime)))))));
    const spots = texture(sheets.clouds, uv.div(6.3).add(jump)).grad(ux.div(6.3), uy.div(6.3)).toVar(), drips = texture(sheets.clouds, uv.mul(vec2(0.21, 0.018)).add(jump)).grad(ux.mul(0.21), uy.mul(0.21)).toVar(), high = P.y, rise = positionGeometry.y;
    // The house's own earth, and whether it was whitened.
    const warm = mix(mix(vec3(0.5, 0.385, 0.27), vec3(0.37, 0.235, 0.15), luck.mul(5.7).fract()), vec3(0.45, 0.375, 0.29), step(0.66, luck.mul(23.7).fract())), pale = vec3(0.68, 0.6, 0.48), earth = mix(warm, pale, smoothstep(0.52, 0.66, luck)).mul(luck.mul(13.1).fract().mul(0.24).add(0.88)).mul(at.tint.rgb);
    const base = select(isWood, vec3(0.19, 0.125, 0.078), select(isMat, vec3(0.42, 0.31, 0.18), select(isDark, vec3(0.018, 0.013, 0.01), select(isStone, vec3(0.52, 0.42, 0.29).mul(at.tint.rgb), select(id.equal(5), mix(vec3(0.6, 0.5, 0.37), vec3(0.42, 0.2, 0.12), step(0.5, luck.mul(3.3).fract())), select(id.equal(6), vec3(0.44, 0.22, 0.12), select(isBrick, vec3(0.46, 0.3, 0.185).mul(at.tint.rgb), select(isMarble, vec3(0.6, 0.545, 0.46), select(isLead, vec3(0.265, 0.265, 0.255), select(id.equal(9), vec3(0.075, 0.2, 0.145), select(id.equal(12), vec3(0.42, 0.27, 0.09), select(isTile, vec3(0.4, 0.19, 0.105).mul(luck.mul(7.7).fract().mul(0.15).add(0.92)), earth))))))))))));
    const out = base.mul(mix(vec3(1), skin.div(mean), select(isMud, float(0.9), select(isMarble.or(isLead), float(0.3), select(isDome, float(0.35), select(isStone, float(0.62), float(0.8))))))).mul(paint).toVar(), tilt = skinN.rg.sub(0.5).mul(2).mul(select(isMud, float(0.75), select(isBrick, float(1.8), select(isMarble.or(isDome).or(isLead), float(0.22), float(0.9))))).toVar();
    // Where the plaster has gone, the bricks show. Domes are small and round: a few big holes would make a face of them.
    const round = smoothstep(0.985, 0.94, max(a.y, max(a.x, a.z))).mul(smoothstep(0.02, 0.12, a.y));
    const bare = smoothstep(0.62, 0.7, spots.r.mul(0.62).add(wear.mul(0.55)).add(smoothstep(1.2, 0, high).mul(0.16)).add(skinN.b.sub(0.5).mul(0.3)).add(luck.mul(9.7).fract().sub(0.6).mul(0.22))).mul(select(isMud, float(1), float(0))).mul(top.oneMinus()).mul(round.mul(-0.9).add(1)).toVar();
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
    // Walls of earth are made by hand, course upon course: uneven all over, a seam at every course, patches laid on anew, holes where the beams of the scaffold went, and channels that the rain has cut from the top.
    const byHand = select(isMud, float(1), select(isBrick.or(isStone), float(0.3), float(0))).mul(top.oneMinus()).mul(bare.mul(-0.7).add(1)).toVar(), hand = (k: number, l: number) => texture(sheets.relief, uv.div(k).add(jump)).grad(ux.div(k), uy.div(k)).depth(int(l)).toVar(), lumps = hand(11, 0), sag = hand(23, 2);
    tilt.addAssign(lumps.rg.sub(0.5).mul(1.5).add(sag.rg.sub(0.5).mul(1.1)).mul(byHand)); out.mulAssign(mix(float(1), lumps.b.mul(0.5).add(0.72), byHand.mul(0.75)));
    const course = high.div(0.82).add(spots.r.sub(0.5).mul(0.16)).add(luck.mul(3)).toVar(), seam = course.fract().sub(0.5).toVar(), cut = exp(seam.mul(seam).mul(-420)).mul(smoothstep(0.46, 0.72, spots.g.mul(0.7).add(lumps.b.mul(0.3)))).mul(byHand).toVar();
    out.mulAssign(cut.mul(-0.22).add(1)); tilt.y.addAssign(seam.mul(cut).mul(-6));
    const laid = smoothstep(0.52, 0.56, texture(sheets.clouds, uv.div(17).add(jump.yx)).grad(ux.div(17), uy.div(17)).r.add(lumps.b.sub(0.5).mul(0.12))).mul(byHand).toVar();
    out.assign(mix(out, out.mul(vec3(1.2, 1.17, 1.12)), laid.mul(0.75)));
    const beam = vec2(uv.x.div(2.3).add(luck.mul(5)), high.div(1.64).add(luck.mul(7))), cellAt = beam.floor(), chance = sin(dot(cellAt, vec2(12.99, 78.23)).add(luck.mul(40))).mul(43758.5).fract(), from = beam.fract().sub(0.5).mul(vec2(2.3, 1.64)).abs(), hole = smoothstep(0.085, 0.06, max(from.x, from.y)).mul(step(0.62, chance)).mul(smoothstep(2.6, 3, high)).mul(byHand);
    out.mulAssign(hole.mul(-0.82).add(1));
    const gully = texture(sheets.clouds, uv.mul(vec2(0.55, 0.03)).add(jump.yx)).grad(ux.mul(0.55), uy.mul(0.55)).toVar(), run = smoothstep(0.52, 0.72, gully.g).mul(smoothstep(0.35, 0.95, rise)).mul(byHand).toVar();
    out.mulAssign(run.mul(-0.24).add(1)); tilt.x.addAssign(gully.b.sub(0.5).mul(run).mul(1.6));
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
    // A crown is no ball: on every side of it, its top too, some leaves stand square to a low sun. So all that has sun is bright, and most of it is the light that came through.
    const { lightDirection, lightColor, reflectedLight } = input, through = tsl.normalView.dot(lightDirection).negate().mul(0.5).add(0.5).saturate(), ahead: N = pow((tsl.positionViewDirection as N).dot(lightDirection.negate()).saturate(), 4), leaf = tsl.diffuseColor.rgb as N;
    reflectedLight.directDiffuse.addAssign(leaf.mul(vec3(1.2, 1.16, 0.62)).mul(lightColor).mul(through.mul(0.34).add(ahead.mul(0.85)).add(0.42)).div(Math.PI));
    super.direct(input, builder);
  }
}
class LeafStuff extends THREE.MeshStandardNodeMaterial {
  setupLightingModel() { return new LeafLight(); }
}
/** Without a picture these are blades of dry grass. With `tilts` each card is a spray, and every leaf on it has a way of its own. */
export function leafStuff(light: Light, map: THREE.Texture | null, above: Above, tilts: THREE.Texture | null = null): THREE.MeshStandardNodeMaterial {
  const stuff = new LeafStuff({ metalness: 0, side: THREE.DoubleSide, alphaTest: map ? 0.45 : 0 }), at = placed(0.09, light, true), feel: N = attribute("feel", "vec4"), shade = varying(feel.x), luck = varying(feel.y), out3: N = normalize(at.turned(varying(normalGeometry)));
  let way: N = out3;
  if (tilts) {
    const across: N = attribute("across", "vec3"), side = normalize(at.turned(varying(across))), up = normalize(at.turned(varying(vec3(feel.z, float(1).sub(feel.z.mul(feel.z)).sub(feel.w.mul(feel.w)).max(0).sqrt(), feel.w)))), face = side.cross(up), t: N = texture(tilts).rgb.sub(0.5).mul(2);
    way = normalize(out3.mul(0.95).add(side.mul(t.x).add(up.mul(t.y)).mul(1.15)).add(face.mul(t.z).mul(dot(face, out3).sign()).mul(0.3))).toVar();
  }
  const leaf: N = map ? texture(map).bias(tilts ? -1.6 : -0.9).toVar() : vec4(mix(vec3(0.44, 0.33, 0.17), vec3(0.62, 0.5, 0.29), luck), 1), spread: N = tsl.uv().mul(map ? vec2((map.image as { width: number }).width, (map.image as { height: number }).height) : 1), small: N = max(dot(dFdx(spread), dFdx(spread)), dot(dFdy(spread), dFdy(spread))).log2().mul(0.5).clamp(0, 5);
  stuff.positionNode = at.position; stuff.mrtNode = at.flow();
  stuff.colorNode = Fn(() => {
    const lum = dot(leaf.rgb, vec3(0.3, 0.6, 0.1)), own = mix(vec3(lum), leaf.rgb, at.tint.a).mul(map ? vec3(0.76, 1.03, 0.78) : vec3(1)).mul(tilts ? lum.div(0.085).clamp(0.22, 1.9).mul(vec3(0.68, 0.635, 0.86)) : 1), hue = luck.sub(0.5).mul(0.22).add(at.size.w.sub(0.5).mul(0.3));
    const out = own.mul(at.tint.rgb).mul(vec3(hue.add(1), hue.mul(0.4).add(1), hue.negate().mul(0.5).add(1))).mul(tilts ? shade.mul(0.62).add(0.38).mul(vec3(1.28, 1.2, 1.24)) : map ? shade.mul(0.42).add(0.28) : shade.mul(0.45).add(0.22));
    // Small pictures of leaves lose their edges to the gaps: the smaller the picture is on the screen, the more of the edge is kept.
    return vec4(out, map ? leaf.a.mul(small.mul(tilts ? 0.05 : 0.2).add(1)) : 1);
  })();
  stuff.normalNode = worldNormal(way).normalize();
  stuff.roughnessNode = float(0.86);
  const bounce = bounced(light, above, way, tsl.diffuseColor.rgb, shade);
  stuff.aoNode = bounce.ao.mul(0.95); stuff.emissiveNode = bounce.warm.mul(1.1).add(tsl.diffuseColor.rgb.mul(vec3(0.31, 0.32, 0.27)).mul(shade.mul(0.7).add(0.3)));
  return stuff;
}

/** Bark, by its place on the trunk; rocks and dead wood, by their own pictures. */
const softer = (c: N) => mix(vec3(dot(c, vec3(0.33))), c, 0.45);
export function solidStuff(light: Light, map: THREE.Texture, normals: THREE.Texture, mean: number[], base: [number, number, number], above: Above, by: "uv" | "place", span = 0.6): THREE.MeshStandardNodeMaterial {
  const stuff = new THREE.MeshStandardNodeMaterial({ metalness: 0 }), wind = by === "place", at = placed(0.09, wind ? light : null), feel: N = attribute("feel", "vec4"), shade = varying(feel.x), way: N = normalize(at.turned(varying(normalGeometry))).toVar();
  stuff.positionNode = at.position; if (wind) stuff.mrtNode = at.flow();
  const own = at.own, a = abs(varying(normalGeometry)), uv: N = by === "uv" ? tsl.uv() : select(a.x.greaterThan(a.z), own.zy, own.xy).div(vec2(span, span * 1.6));
  const up = way.y.saturate(), soil: N = light.soil, dust = by === "uv" ? smoothstep(0.35, 0, positionWorld.y.sub(at.foot)).mul(0.6).add(pow(up, 3).mul(0.28)) : smoothstep(0.3, 0, positionWorld.y.sub(at.foot)).mul(0.5);
  // The sun bleaches bark until it is as pale as the sand behind it; from afar a trunk is told by its dark side, so there it is darker, and no dust hides its foot.
  const off: N = by === "place" ? smoothstep(30, 130, positionWorld.sub(cameraPosition).length()) : float(0), dark = by === "place" ? off.mul(-0.24).add(0.7) : float(1);
  stuff.colorNode = vec4(mix(vec3(...base).mul(dark).mul(softer(texture(map, uv).rgb.div(vec3(...mean)))).mul(at.tint.rgb), soil.mul(0.9), dust.mul(off.mul(-0.8).add(1))), 1);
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

export function waterStuff(light: Light, sheets: Sheets, above: Above): THREE.MeshStandardNodeMaterial {
  const stuff = new THREE.MeshStandardNodeMaterial({ metalness: 0, transparent: true, depthWrite: false }), xz: N = positionWorld.xz, drift: N = light.time.mul(0.006), a = texture(sheets.clouds, xz.div(23).add(drift)).ba, b = texture(sheets.clouds, xz.yx.div(9.3).sub(drift)).ba, c = texture(sheets.clouds, xz.div(3.7).add(drift.mul(2))).ba, past = smoothstep(262, 284, max(abs(xz.x), abs(xz.y)));
  // Metres from the shore: past the edge of the near picture the wide one speaks, so that the sea goes on to where the air takes it.
  const reach: N = mix(seen(above.masks, xz).g, texture(above.wide, xz.div(FAR * 2).add(0.5)).g, past).sub(0.5).mul(40), deep = smoothstep(-0.4, 6.5, reach), salt: N = smoothstep(0.5, 1, above.sea ?? 0);
  const off = positionView.z.negate(), t = a.sub(0.5).mul(0.55).add(b.sub(0.5).mul(0.8)).add(c.sub(0.5).mul(smoothstep(120, 20, off).mul(0.9).add(0.1))).add(texture(sheets.clouds, xz.yx.div(1.37).add(drift.mul(5))).ba.sub(0.5).mul(smoothstep(45, 8, off)).mul(0.6)).mul(0.15);
  stuff.normalNode = worldNormal(normalize(vec3(t.x, 1, t.y))).normalize();
  // A river is dark and green. The sea is clear: pale over the sand, then blue, in slow patches.
  const patch = texture(sheets.clouds, xz.div(97).add(0.3)).r.sub(0.5).mul(9), clear = mix(mix(vec3(0.16, 0.15, 0.09), vec3(0.03, 0.15, 0.145), smoothstep(-0.4, 5, reach)), vec3(0.008, 0.055, 0.085), smoothstep(7, 19, reach.add(patch)));
  stuff.colorNode = vec4(mix(mix(vec3(0.12, 0.105, 0.062), vec3(0.012, 0.043, 0.05), deep), clear, salt), smoothstep(-0.15, 2.6, reach).mul(0.62).add(0.35));
  // Where it meets the land it breaks in thin lines that come and go.
  const ragged = texture(sheets.clouds, xz.div(6.1).add(drift)).g, line = (from: N) => exp(reach.sub(from).add(ragged.sub(0.5).mul(1.3)).mul(3.6).pow(2).negate()), foam = line(sin(light.time.mul(0.45).add(xz.x.mul(0.05))).mul(0.3).add(0.45)).add(line(sin(light.time.mul(0.38).add(xz.y.mul(0.06))).mul(0.5).add(1.7)).mul(0.5)).mul(smoothstep(0.42, 0.7, texture(sheets.clouds, xz.div(2.3).sub(drift.mul(3))).g)).mul(above.sea ?? 0).saturate();
  stuff.colorNode = mix(stuff.colorNode as N, vec4(0.72, 0.7, 0.64, 1), foam.mul(0.75));
  // Far off the small waves are too small to be seen one by one; they make the water dull instead.
  stuff.roughnessNode = smoothstep(30, 420, off).mul(0.22).add(0.07);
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
