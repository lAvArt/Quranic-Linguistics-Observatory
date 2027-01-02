import { readKit, type Kit } from "../towns";
import { fromKit, SEA, whitened } from "./built";
import { blades } from "./growth";
import { layered } from "./land";
import { Pack, tuft } from "./pack";
import { relief } from "./relief";
import { type Asked, dryIn, type Herd, type Load, type Picture, type Shape } from "./shape";
import { layOut, type Town } from "./town";

/**
 * The workshop: works out a town and unpacks what it is drawn with. It never draws, and
 * knows nothing of the card, so it can work on another thread than the one that does.
 */

/** Where the files are. */
export const DIR = "/rijal/real/";

/** All that has to be known of a town before its land is drawn. */
export interface Lay {
  stage: { x: number; z: number; way: number };
  /** How far the town goes, how high its water stands, how high its middle lies. */
  reach: number; level: number; middle: number;
  water: boolean; rocky: boolean; hills: boolean; soil: [number, number, number];
  masks: Picture; around: Picture; wide: Picture; trails: Picture;
  sheet: Shape & { line: Float32Array };
  /** A place on every roof, for the names and the lamps. */
  roofs: Float32Array;
}

const file = async (url: string) => { const got = await fetch(url); if (!got.ok) throw new Error(`${url} ${got.status}`); return got; };

export class Shop {
  private kit: Promise<Kit> | null = null;
  private readonly packs = new Map<string, Promise<Pack>>();
  private readonly pictures = new Map<string, Promise<Blob>>();
  /** What was handed over once is kept there. */
  private readonly sent = new Set<string>();
  /** The town that was asked for last. Whatever else is asked for is of that one. */
  private laid: Promise<Town> | null = null;
  constructor(private readonly sun: { x: number; y: number; z: number }) {}

  private pack(name: string) { let has = this.packs.get(name); if (!has) this.packs.set(name, has = Pack.open(`${DIR}${name}.bin`)); return has; }
  private map() { return (this.kit ??= file("/rijal/world/kit.gz.bin").then((got) => new Response(got.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()).then(readKit)); }

  /** One picture as it is sent. Lime is on the list of the walls twice, and is fetched once. */
  private picture(name: string) { let has = this.pictures.get(name); if (!has) this.pictures.set(name, has = file(`${DIR}${name}.webp`).then((got) => got.blob())); return has; }
  /** Several pictures of one size, one behind the other. */
  async sheet(names: string[], side: number): Promise<Picture> {
    const data = new Uint8Array(side * side * 4 * names.length), ink = new OffscreenCanvas(side, side).getContext("2d", { willReadFrequently: true })!;
    ink.setTransform(1, 0, 0, -1, 0, side);
    const pictures = await Promise.all(names.map(async (name) => createImageBitmap(await this.picture(name))));
    pictures.forEach((one, i) => { ink.drawImage(one, 0, 0, side, side); one.close(); data.set(ink.getImageData(0, 0, side, side).data, i * side * side * 4); });
    return { data, side, deep: names.length };
  }
  /** Uneven tones that repeat: a broad one, a fine one, and the slope of soft wind-blown humps. */
  clouds(): Picture {
    const side = 256, data = new Uint8Array(side * side * 4), field = (o: number, k: number, n: number) => { const f = new Float32Array(side * side); for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) { const u = i / side, v = j / side, a = (x: number, y: number) => layered(x * k + o, y * k + o * 1.7, n); f[j * side + i] = (a(u, v) * (1 - u) + a(u - 1, v) * u) * (1 - v) + (a(u, v - 1) * (1 - u) + a(u - 1, v - 1) * u) * v; } return f; };
    const broad = field(3.1, 5, 4), fine = field(40.7, 14, 4), hump = field(77.3, 9, 4), stretch = (v: number) => Math.max(0, Math.min(255, ((v - 0.5) * 2.1 + 0.5) * 255));
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const k = j * side + i, h = (a: number, b: number) => hump[((b + side) % side) * side + ((a + side) % side)];
      data[k * 4] = stretch(broad[k]); data[k * 4 + 1] = stretch(fine[k]);
      data[k * 4 + 2] = Math.max(0, Math.min(255, 127.5 - (h(i + 1, j) - h(i - 1, j)) * 1500)); data[k * 4 + 3] = Math.max(0, Math.min(255, 127.5 - (h(i, j + 1) - h(i, j - 1)) * 1500));
    }
    return { data, side };
  }

  /** The fine shape of the sand under this sun. */
  relief(side: number): Picture { return relief(side, this.sun); }

  /** The land of a town, with the houses and the plants already in their places. */
  async lay({ place, year, province, look, dry }: Asked, much: number, side: number): Promise<Lay> {
    const { sun } = this, laid = this.laid = this.map().then((kit) => layOut({ place, year, province, look, dry: dryIn(dry) }, kit, much, sun as never, side)), { plan, ground, sheet, built, growth, stage, rocky, soil } = await laid;
    const far = built.roofs.map(([x, , z]) => Math.hypot(x, z)).sort((a, b) => a - b).slice(0, Math.max(1, Math.floor(built.roofs.length * 0.92))).slice(-1);
    return { stage, reach: Math.max(70, ...far), level: ground.level, middle: ground.height(0, 0), water: ground.hasWater, rocky: rocky || !!ground.reef, hills: !!plan.hills, soil, masks: ground.masks(), around: ground.around([...built.bulks, ...growth.bulks], sun as never), wide: ground.wide(), trails: ground.trails(), sheet, roofs: Float32Array.from(built.roofs.flat()) };
  }
  /** What is built. `much` as in Built.herds. */
  async houses(much: "plain" | "air" | "fine"): Promise<Load> {
    const pack = this.pack("walls"), { built } = await this.laid!, walls = await pack, great = new Map(await Promise.all(built.great.map(async (piece) => [piece, await this.pack(`great-${piece}`)] as const))), kit = await this.map();
    if ([...built.where.keys()].some((piece) => SEA.test(piece))) { const sea = await this.pack("sea"); for (const piece of built.where.keys()) if (SEA.test(piece)) great.set(piece, sea); }
    const from = (shape: string) => great.get(shape.slice(0, -2)) ?? walls;
    return this.load(built.herds((shape) => from(shape).has(shape), much), (shape) => { const pack = from(shape); return pack.has(shape) ? whitened(pack.get(shape)) : fromKit(kit, shape); });
  }
  /** What grows, and the stones. With `near` also the finest leaves, for whoever stands on the ground. */
  async plants(near: boolean): Promise<Load> {
    const packs = Promise.all([this.pack("growth"), near ? this.pack("near") : null]), { growth } = await this.laid!, [far, close] = await packs, from = (shape: string) => (far.has(shape) ? far : close!);
    // The ground at one's feet has dents by now, and what lies there lies in them.
    if (near) growth.rest();
    return this.load(growth.herds((shape) => from(shape)?.full(shape) ?? false, near), (shape) => { const tufts = blades(shape); return tufts ? tuft(...tufts) : from(shape).get(shape); });
  }
  /** The ground at the feet of whoever stands there. */
  async bed(): Promise<Shape> { const { ground, stage } = await this.laid!; return ground.patch(stage.x + Math.cos(stage.way) * 10, stage.z + Math.sin(stage.way) * 10, 16, 560); }

  private load(herds: Herd[], make: (shape: string) => Shape | null): Load {
    const shapes: Record<string, Shape> = {};
    for (const { steps, shade } of herds) for (const [name] of [...steps.flatMap((s) => s.parts), ...(shade ?? [])]) {
      if (this.sent.has(name)) continue;
      const shape = make(name);
      if (shape) { this.sent.add(name); shapes[name] = shape; }
    }
    return { herds, shapes };
  }
}

type Tasks = Pick<Shop, "sheet" | "clouds" | "relief" | "lay" | "houses" | "plants" | "bed">;
/** Someone who does the work of the shop: another thread, or this one. */
export interface Hand { ask<K extends keyof Tasks>(task: K, ...what: Parameters<Tasks[K]>): Promise<Awaited<ReturnType<Tasks[K]>>>; end(): void }
/** This thread. */
export function own(shop: Shop): Hand { return { ask: async (task, ...what) => (shop[task] as (...all: unknown[]) => never)(...what), end() {} }; }
