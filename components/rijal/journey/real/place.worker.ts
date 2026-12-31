import type { View } from "./eye";
import { away } from "./hand";
import { Place, QUALITY, type Quality } from "./place";
import type { Asked } from "./shape";

/**
 * The town on a thread of its own: it is built and drawn here, so that the page, with the
 * map and its panels, goes on answering all the while. The page sends what the hand does
 * and is told where things are on the screen.
 */

/** What the page asks for. */
export type Order =
  | { do: "open"; canvas: OffscreenCanvas; /** To the two workshops. */ lines: [MessagePort, MessagePort]; still: boolean; step: number }
  | { do: "show"; asked: Asked }
  | { do: "fit"; wide: number; high: number; ratio: number }
  | { do: "inset"; bottom: number; side: number }
  | { do: "appear"; on: boolean }
  | { do: "zoom"; by: number }
  | { do: "drag"; dx: number; dy: number; pan: boolean }
  | { do: "touch" } | { do: "rest" } | { do: "end" }
  | { do: "go"; view: View }
  | { do: "lamps"; roofs: [number, number][] };
/** What the page is told. */
export type Word =
  | { say: "step"; step: number }
  | { say: "no" }
  | { say: "there"; roofs: Float32Array }
  | { say: "whole" }
  | { say: "view"; view: View }
  | { say: "over"; on: boolean }
  | { say: "frame"; seen: Float32Array };

const STEPS: Quality[] = [QUALITY.full, QUALITY.even, QUALITY.light];
const here = self as unknown as { onmessage: (e: MessageEvent<Order>) => void; postMessage(what: Word, over?: Transferable[]): void; close(): void };
let place: Place | null = null, step = -1, ready: Promise<unknown> = Promise.resolve();

/** How finely this device can begin, or more than there are steps when it should not try. */
async function measured(): Promise<{ at: number; gl: boolean }> {
  const nav = navigator as unknown as { hardwareConcurrency?: number; deviceMemory?: number; gpu?: { requestAdapter(o?: object): Promise<{ info?: { vendor?: string; architecture?: string; isFallbackAdapter?: boolean } } | null> } };
  const adapter = await nav.gpu?.requestAdapter({ powerPreference: "high-performance" }).catch(() => null);
  if (!adapter) {
    // Without the newer way to the card there is the older one. Where the browser draws by itself, without a card, the paper town is better.
    const gl = new OffscreenCanvas(1, 1).getContext("webgl2"), told = gl?.getExtension("WEBGL_debug_renderer_info"), name = gl && told ? String(gl.getParameter(told.UNMASKED_RENDERER_WEBGL)) : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return { at: !gl || /swiftshader|software|basic render|llvmpipe/i.test(name) ? STEPS.length : 2, gl: true };
  }
  const { vendor = "", architecture = "", isFallbackAdapter } = adapter.info ?? {};
  if (isFallbackAdapter || /swiftshader|software/i.test(`${vendor} ${architecture}`)) return { at: STEPS.length, gl: false };
  const card = /nvidia|amd|apple/i.test(vendor), strong = card && (nav.hardwareConcurrency || 4) >= 8 && (nav.deviceMemory ?? 8) >= 8;
  return { at: strong ? 0 : card ? 1 : 2, gl: false };
}

const fail = (error?: unknown) => { if (error) console.warn("[journey] real", error); place?.stop(); here.postMessage({ say: "no" }); };

async function open({ canvas, lines, still, step: known }: Extract<Order, { do: "open" }>) {
  const { at, gl } = await measured();
  step = Math.max(known, at);
  here.postMessage({ say: "step", step });
  if (step >= STEPS.length) return fail();
  place = new Place(canvas, STEPS[step], {
    frame: () => { const { seen } = place!; here.postMessage({ say: "frame", seen }, [seen.buffer]); },
    view: (view) => here.postMessage({ say: "view", view }),
    lost: () => { step = STEPS.length; here.postMessage({ say: "step", step }); fail(); },
    slow: () => {
      here.postMessage({ say: "step", step: ++step });
      if (step < STEPS.length) place!.lower(STEPS[step]); else fail();
    },
  }, { still, gl, hands: ({ sun }) => [away(lines[0], sun), away(lines[1], sun)] });
}
async function show(asked: Asked) {
  if (!place) return;
  await place.show(asked, () => here.postMessage({ say: "whole" }));
  // One frame unseen, so that nothing is made ready while it is watched.
  place.draw(0);
  here.postMessage({ say: "there", roofs: place.roofs.slice() });
}

here.onmessage = ({ data }) => {
  switch (data.do) {
    case "open": ready = open(data).catch(fail); return;
    case "end": place?.dispose(); here.close(); return;
    // Everything else waits until there is a place.
    default: void ready.then(() => {
      if (!place) return;
      switch (data.do) {
        case "show": show(data.asked).catch(fail); break;
        case "fit": place.fit(data.wide, data.high, data.ratio); break;
        case "inset": place.setInset(data.bottom, data.side); break;
        case "appear": place.appear(data.on, () => here.postMessage({ say: "over", on: data.on })); if (data.on) place.start(); break;
        case "rest": place.stop(); break;
        case "touch": place.eye?.touch(); break;
        case "drag": place.eye?.drag(data.dx, data.dy, data.pan); break;
        case "zoom": { const next = place.eye?.zoom(data.by); if (next) place.go(next); break; }
        case "go": place.go(data.view); break;
        case "lamps": place.lights(data.roofs); break;
      }
    });
  }
};
