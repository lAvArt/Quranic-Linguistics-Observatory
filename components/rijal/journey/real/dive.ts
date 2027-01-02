import type { View } from "./eye";
import type { Order, Word } from "./place.worker";
import { type Asked, dryNet } from "./shape";
import { hash } from "./land";

/**
 * The dive into a town as a real place. The paper map stays beneath: it washes out as
 * always, and where the wash has run the town shows through, on a sheet of its own.
 * The town is built and drawn on another thread; this is the page's side of it. All is
 * loaded at the first dive. When one leaves, the town is kept a while for a second visit,
 * and then let go.
 */

/** What this device has shown that it can do: 0 is the finest, 3 is nothing but paper. It holds for all later dives. */
let step = -1;
const PAPER = 3;
/** How long a town that was left is kept, in ms. */
const KEPT = 150_000;

export interface Where { place: string; year: number; province?: string; look: "town" | "open" | "village"; dry: (x: number, z: number) => boolean }
export interface Asks { /** The town is seen now, from here; or it is not any more. */ view(view: View | null): void; /** The town covers the map, which need not be drawn. */ covers(on: boolean): void; frame(): void }

/** A sheet, the thread that draws on it, and those that work for it. */
class Easel {
  readonly canvas = document.createElement("canvas");
  /** Which town stands there, and when. */
  town = "";
  roofs: Float32Array = new Float32Array();
  heard: ((word: Word) => void) | null = null;
  gone = false;
  private readonly worker: Worker;
  /** One for the pictures, one for the towns. */
  private readonly shops = [0, 1].map(() => new Worker(new URL("./shop.worker.ts", import.meta.url), { type: "module" }));
  private timer = 0;
  constructor() {
    const { canvas } = this;
    canvas.className = "jr-real"; canvas.tabIndex = -1; canvas.setAttribute("aria-hidden", "true");
    this.worker = new Worker(new URL("./place.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = ({ data }: MessageEvent<Word>) => { if (data.say === "step") step = data.step; if (data.say === "there") this.roofs = data.roofs; if (data.say === "no") this.end(); this.heard?.(data); };
    this.worker.onerror = (e) => { console.warn("[journey] real", e.message); this.end(); this.heard?.({ say: "no" }); };
    const sheet = canvas.transferControlToOffscreen();
    const lines = this.shops.map((shop) => { const { port1, port2 } = new MessageChannel(); shop.onerror = this.worker.onerror; shop.postMessage(port1, [port1]); return port2; }) as [MessagePort, MessagePort];
    this.send({ do: "open", canvas: sheet, lines, still: false, step }, [sheet, ...lines]);
  }
  send(order: Order, over: Transferable[] = []) { if (!this.gone) this.worker.postMessage(order, over); }
  /** Puts it away for a while. */
  keep() { this.heard = null; this.send({ do: "rest" }); this.canvas.remove(); this.timer = window.setTimeout(() => this.end(), KEPT); }
  take() { window.clearTimeout(this.timer); }
  end() {
    if (this.gone) return;
    this.send({ do: "end" });
    this.gone = true;
    window.clearTimeout(this.timer);
    this.canvas.remove();
    if (kept === this) kept = null;
    for (const shop of this.shops) shop.terminate();
    // It lets go of the card itself; should it be stuck, it is stopped.
    window.setTimeout(() => this.worker.terminate(), 1500);
  }
}
let kept: Easel | null = null;
/** Nothing is kept any longer: the page of the journey is left. */
export function forget() { kept?.end(); }

export class RealDive {
  private readonly easel: Easel;
  private readonly canvas: HTMLCanvasElement;
  private gone = false;
  private down = new Map<number, { x: number; y: number }>();
  private apart = 0;
  private seen: Float32Array | null = null;
  private size = { w: 1, h: 1 };
  private lit = "";
  private readonly watch: ResizeObserver;
  view: View = "air";
  shown = false;
  /** Whether this browser can draw on another thread at all. */
  static get able() { return step < PAPER && typeof Worker === "function" && typeof OffscreenCanvas === "function" && "transferControlToOffscreen" in HTMLCanvasElement.prototype; }

  constructor(stage: HTMLElement, before: Element | null, private readonly asks: Asks) {
    const easel = this.easel = kept ?? new Easel(), canvas = this.canvas = easel.canvas;
    kept = null; easel.take();
    canvas.classList.remove("jr-real-on");
    stage.insertBefore(canvas, before);
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onUp);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("contextmenu", this.onMenu);
    this.watch = new ResizeObserver(this.fit);
    this.watch.observe(canvas);
    this.fit();
  }
  private fit = () => { const { clientWidth: w, clientHeight: h } = this.canvas; if (!w || !h) return; this.size = { w, h }; this.easel.send({ do: "fit", wide: w, high: h, ratio: window.devicePixelRatio || 1 }); };

  /** Builds the town and shows it, not before `wait` ms have gone. False when this device cannot. */
  async enter({ dry, ...where }: Where, wait: number): Promise<boolean> {
    const from = performance.now(), { easel } = this, town = `${where.place} ${where.year} ${where.look}`, asked: Asked = { ...where, dry: easel.town === town ? null : await dryNet(dry) };
    if (this.gone) return false;
    const there = easel.town === town || await new Promise<boolean>((done) => {
      easel.heard = (word) => { if (word.say === "there") done(true); else if (word.say === "no") done(false); };
      easel.town = town;
      easel.send({ do: "show", asked });
    });
    if (!there || this.gone) return false;
    easel.heard = this.hear;
    const left = wait - (performance.now() - from);
    if (left > 0) await new Promise((go) => setTimeout(go, left));
    if (this.gone || easel.gone) return false;
    this.canvas.classList.add("jr-real-on");
    this.shown = true;
    this.view = "air";
    easel.send({ do: "go", view: "air" });
    easel.send({ do: "appear", on: true });
    this.asks.view("air");
    return true;
  }
  private hear = (word: Word) => {
    switch (word.say) {
      case "frame": this.seen = word.seen; this.asks.frame(); break;
      case "view": this.view = word.view; if (this.shown) this.asks.view(word.view); break;
      case "over": if (word.on) { if (this.shown) this.asks.covers(true); } else if (!this.shown) this.away(true); break;
      // This device is too slow, or its card went away: the paper town is there still.
      case "no": if (this.shown) { this.shown = false; this.asks.view(null); this.asks.covers(false); } this.away(false); break;
    }
  };
  /** Back to the paper: the place dries out, and is put away. */
  leave() {
    if (this.gone) return;
    const was = this.shown;
    this.shown = false;
    this.asks.view(null); this.asks.covers(false);
    if (!was) return this.dispose();
    this.canvas.classList.remove("jr-real-on");
    this.easel.send({ do: "appear", on: false });
  }

  zoom(by: number) { this.easel.send({ do: "zoom", by }); }
  go(view: View) { this.easel.send({ do: "go", view }); }
  setInset(bottom: number, side: number) { this.easel.send({ do: "inset", bottom, side }); }
  /** A roof for a person: always the same one for the same dice. */
  roof(slot: number, of: number): number { const n = this.easel.roofs.length / 3; return n ? Math.floor((slot / Math.max(1, of)) * n + hash(slot, 7) * 0.99) % n : -1; }
  /** Where a roof is on the screen, in pixels, and how far off, or null when it is behind. */
  at(roof: number): [number, number, number] | null {
    const { seen, easel: { roofs }, size } = this;
    if (!seen || roof < 0 || roof * 3 >= roofs.length) return null;
    const x = roofs[roof * 3], y = roofs[roof * 3 + 1] + 1.2, z = roofs[roof * 3 + 2], w = seen[3] * x + seen[7] * y + seen[11] * z + seen[15];
    if (w <= 0) return null;
    return [((seen[0] * x + seen[4] * y + seen[8] * z + seen[12]) / w * 0.5 + 0.5) * size.w, (0.5 - (seen[1] * x + seen[5] * y + seen[9] * z + seen[13]) / w * 0.5) * size.h, Math.hypot(seen[16] - x, seen[17] - y, seen[18] - z)];
  }
  lamps(roofs: [number, number][]) { const now = roofs.map(([a, b]) => `${a}:${b.toFixed(2)}`).join(); if (now !== this.lit) { this.lit = now; this.easel.send({ do: "lamps", roofs }); } }

  private onDown = (e: PointerEvent) => { this.canvas.setPointerCapture(e.pointerId); this.down.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.easel.send({ do: "touch" }); this.apart = this.spread(); };
  private onMove = (e: PointerEvent) => {
    const was = this.down.get(e.pointerId);
    if (!was) return;
    const dx = e.clientX - was.x, dy = e.clientY - was.y;
    was.x = e.clientX; was.y = e.clientY;
    if (this.down.size > 1) { const now = this.spread(); if (this.apart && now) this.zoom(this.apart / now); this.apart = now; this.easel.send({ do: "drag", dx: dx / 2, dy: dy / 2, pan: true }); return; }
    this.easel.send({ do: "drag", dx, dy, pan: e.shiftKey || (e.buttons & 2) !== 0 });
  };
  private onUp = (e: PointerEvent) => { this.down.delete(e.pointerId); this.apart = this.spread(); };
  private spread() { const [a, b] = [...this.down.values()]; return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; }
  private onWheel = (e: WheelEvent) => { e.preventDefault(); this.easel.send({ do: "touch" }); this.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 24 : 1))) * 0.0022)); };
  private onMenu = (e: Event) => e.preventDefault();

  /** Takes its hands off the sheet. The town on it is kept for a second visit, or ended. */
  private away(keep: boolean) {
    if (this.gone) return;
    this.gone = true;
    const { canvas, easel } = this;
    this.watch.disconnect();
    canvas.removeEventListener("pointerdown", this.onDown); canvas.removeEventListener("pointermove", this.onMove); canvas.removeEventListener("pointerup", this.onUp); canvas.removeEventListener("pointercancel", this.onUp);
    canvas.removeEventListener("wheel", this.onWheel); canvas.removeEventListener("contextmenu", this.onMenu);
    if (keep && !easel.gone && !kept) { kept = easel; easel.keep(); } else easel.end();
  }
  dispose() { this.away(false); }
}
