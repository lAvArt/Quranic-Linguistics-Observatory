/** What the workshop makes and the scene draws. All of it is plain arrays, which go from one thread to another without being copied. */

/** One thing to draw: its corners, each row of numbers with how many of them belong to a corner, and the order they are joined in. */
export interface Shape { rows: Record<string, [Float32Array, number]>; order: Uint16Array | Uint32Array }
/** A square picture of four channels, or of one. */
export interface Picture { data: Uint8Array; side: number; /** How many lie one behind the other. */ deep?: number; one?: boolean }

/** One of many copies of a thing. */
export interface Item { x: number; y: number; z: number; turn: number; size: [number, number, number]; luck: number; tint: [number, number, number, number]; /** How it leans to the ground it lies on: the way up from it, to the east and to the south. */ lie?: [number, number] }
/** How many numbers an item is once packed: where it stands and how it is turned, its size and its luck, its tint, how it leans. */
export const ROW = 14;
export function packed(items: readonly Item[]): Float32Array {
  const out = new Float32Array(items.length * ROW);
  items.forEach((one, i) => out.set([one.x, one.y, one.z, one.turn, ...one.size, one.luck, ...one.tint, ...(one.lie ?? [0, 0])], i * ROW));
  return out;
}

/** A thing as it is drawn: of which shape, and what it is made of. */
export type Part = [shape: string, stuff: string];
/** Many copies of one thing: up to how far off each way to draw it holds, what throws its shadow, how large one is at size 1, and from where on it is left out. */
export interface Herd { items: Float32Array; steps: { until: number; parts: Part[]; most?: number }[]; shade: Part[] | null; radius: number; gone?: number }
/** Some herds, and the shapes they need that were not sent before. */
export interface Load { herds: Herd[]; shapes: Record<string, Shape> }

/** Every array in a thing, once each, to be handed over. */
export function arrays(thing: unknown, out = new Set<ArrayBuffer>()): ArrayBuffer[] {
  if (ArrayBuffer.isView(thing)) out.add(thing.buffer as ArrayBuffer);
  else if (thing && typeof thing === "object") for (const one of Object.values(thing)) arrays(one, out);
  return [...out];
}

/** Which town, and when. `dry` is where there is land about it: a net of ones and noughts, or null for land everywhere. */
export interface Asked { place: string; year: number; province?: string; look: "town" | "open" | "village"; dry: Uint8Array | null }
/** The net: how many cells to a side, and how far it reaches from the middle, in metres. The map has its shores in steps of thirty. */
const NET = 304, OUT = 1520, METRES = 200;
/** Filled in a few rows at a time, so that the page can answer in between. */
export async function dryNet(dry: (x: number, z: number) => boolean): Promise<Uint8Array | null> {
  const net = new Uint8Array(NET * NET);
  let all = true;
  for (let j = 0; j < NET; j++) {
    if (j % 38 === 37) await new Promise((go) => setTimeout(go, 0));
    for (let i = 0; i < NET; i++) { const v = dry((((i + 0.5) / NET) * 2 - 1) * (OUT / METRES), (((j + 0.5) / NET) * 2 - 1) * (OUT / METRES)); net[j * NET + i] = +v; all &&= v; }
  }
  return all ? null : net;
}
export const dryIn = (net: Uint8Array | null) => (x: number, z: number) => { if (!net) return true; const c = (v: number) => Math.max(0, Math.min(NET - 1, Math.floor(((v * METRES) / OUT + 1) * 0.5 * NET))); return net[c(z) * NET + c(x)] > 0; };
