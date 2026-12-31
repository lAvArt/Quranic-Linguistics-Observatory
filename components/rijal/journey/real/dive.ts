import { hash } from "./ground";
import { Place, QUALITY, type Quality, type Where } from "./place";
import type { View } from "./eye";

/**
 * The dive into a town as a real place. The paper map stays beneath: it washes out as
 * always, and where the wash has run the town shows through, on a sheet of its own.
 * Everything here is loaded at the first dive, and let go when one leaves.
 */

const STEPS: Quality[] = [QUALITY.full, QUALITY.even, QUALITY.light];
/** What this device has shown that it can do. It holds for all later dives. */
let step = -1;

/** Whether to try at all, and how finely to begin. */
async function measured(): Promise<number> {
  if (step >= 0) return step;
  const nav = navigator as Navigator & { deviceMemory?: number; gpu?: { requestAdapter(o?: object): Promise<{ info?: { vendor?: string; architecture?: string; isFallbackAdapter?: boolean } } | null> } };
  const adapter = await nav.gpu?.requestAdapter({ powerPreference: "high-performance" }).catch(() => null);
  if (!adapter) {
    // Without the newer way to the card there is the older one. Where the browser draws by itself, without a card, the paper town is better.
    const gl = document.createElement("canvas").getContext("webgl2"), told = gl?.getExtension("WEBGL_debug_renderer_info"), name = gl && told ? String(gl.getParameter(told.UNMASKED_RENDERER_WEBGL)) : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return (step = !gl || /swiftshader|software|basic render|llvmpipe/i.test(name) ? STEPS.length : 2);
  }
  const { vendor = "", architecture = "", isFallbackAdapter } = adapter.info ?? {};
  if (isFallbackAdapter || /swiftshader|software/i.test(`${vendor} ${architecture}`)) return (step = STEPS.length);
  const strong = /nvidia|amd|apple/i.test(vendor) && (navigator.hardwareConcurrency || 4) >= 8 && (nav.deviceMemory ?? 8) >= 8;
  return (step = strong ? 0 : /nvidia|amd|apple/i.test(vendor) ? 1 : 2);
}

export interface Seen { id: string; left: number; top: number; away: number }
export interface Asks { /** The town is seen now, from here; or it is not any more. */ view(view: View | null): void; /** The town covers the map, which need not be drawn. */ covers(on: boolean): void; frame(): void }

export class RealDive {
  private readonly canvas = document.createElement("canvas");
  private place: Place | null = null;
  private gone = false;
  private down = new Map<number, { x: number; y: number }>();
  private apart = 0;
  private inset = { bottom: 0, side: 0 };
  view: View = "air";
  shown = false;

  constructor(private readonly stage: HTMLElement, before: Element | null, private readonly asks: Asks) {
    const { canvas } = this;
    canvas.className = "jr-real";
    canvas.tabIndex = -1;
    canvas.setAttribute("aria-hidden", "true");
    stage.insertBefore(canvas, before);
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onUp);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("contextmenu", this.onMenu);
  }

  /** Builds the town and shows it, not before `wait` ms have gone. False when this device cannot. */
  async enter(where: Where, wait: number): Promise<boolean> {
    const from = performance.now(), at = await measured();
    if (this.gone || at >= STEPS.length) return false;
    const place = await Place.open(this.canvas, STEPS[at], { frame: () => this.asks.frame(), slow: this.lower, view: (view) => { this.view = view; if (this.shown) this.asks.view(view); }, lost: this.give });
    if (this.gone) { place.dispose(); return false; }
    this.place = place;
    place.setInset(this.inset.bottom, this.inset.side);
    await place.show(where);
    if (this.gone) return false;
    // One frame unseen, so that nothing is made ready while it is watched.
    place.draw(0);
    const left = wait - (performance.now() - from);
    if (left > 0) await new Promise((go) => setTimeout(go, left));
    if (this.gone) return false;
    this.canvas.classList.add("jr-real-on");
    this.shown = true;
    place.appear(true, () => { if (this.shown) this.asks.covers(true); });
    place.start();
    this.asks.view("air");
    // What only shows close by comes after the first picture.
    setTimeout(() => { if (!this.gone) void place.refine().catch(() => {}); }, 2600);
    return true;
  }
  /** Back to the paper: the place dries out, and is let go. */
  leave() {
    if (this.gone) return;
    const { place } = this, was = this.shown;
    this.shown = false;
    this.asks.view(null); this.asks.covers(false);
    if (!place || !was) return this.dispose();
    this.canvas.classList.remove("jr-real-on");
    place.appear(false, () => this.dispose());
  }
  private lower = () => {
    if (!this.place || this.gone) return;
    if (step + 1 < STEPS.length) { step++; this.place.lower(STEPS[step]); } else this.give();
  };
  /** This device is too slow, or its card went away: the paper town is there still. */
  private give = () => { step = STEPS.length; this.leave(); };

  zoom(by: number) { const next = this.place?.eye?.zoom(by); if (next) this.go(next); }
  go(view: View) { this.place?.go(view); }
  setInset(bottom: number, side: number) { this.inset = { bottom, side }; this.place?.setInset(bottom, side); }
  /** A roof for a person: always the same one for the same dice. */
  roof(slot: number, of: number): number { const n = this.place?.roofs.length ?? 0; return n ? Math.floor((slot / Math.max(1, of)) * n + hash(slot, 7) * 0.99) % n : -1; }
  at(roof: number) { const spot = this.place?.roofs[roof]; return spot ? this.place!.seen(spot[0], spot[1] + 1.2, spot[2]) : null; }
  lamps(roofs: [number, number][]) { this.place?.lights(roofs); }

  private onDown = (e: PointerEvent) => { this.canvas.setPointerCapture(e.pointerId); this.down.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.place?.eye?.touch(); this.apart = this.spread(); };
  private onMove = (e: PointerEvent) => {
    const was = this.down.get(e.pointerId);
    if (!was) return;
    const dx = e.clientX - was.x, dy = e.clientY - was.y;
    was.x = e.clientX; was.y = e.clientY;
    if (this.down.size > 1) { const now = this.spread(); if (this.apart && now) this.zoom(this.apart / now); this.apart = now; this.place?.eye?.drag(dx / 2, dy / 2, true); return; }
    this.place?.eye?.drag(dx, dy, e.shiftKey || (e.buttons & 2) !== 0);
  };
  private onUp = (e: PointerEvent) => { this.down.delete(e.pointerId); this.apart = this.spread(); };
  private spread() { const [a, b] = [...this.down.values()]; return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; }
  private onWheel = (e: WheelEvent) => { e.preventDefault(); this.place?.eye?.touch(); this.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 24 : 1))) * 0.0022)); };
  private onMenu = (e: Event) => e.preventDefault();

  dispose() {
    if (this.gone) return;
    this.gone = true;
    this.place?.dispose(); this.place = null;
    this.canvas.remove();
  }
}
