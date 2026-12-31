/**
 * Every listed view, measured the same way, for before/after comparison:
 * time from opening the link to a drawing that has stopped changing, blocked
 * main thread, JavaScript downloaded, then frame pacing while hovering,
 * zooming and panning, and how long a click takes to show.
 *
 *   npx tsx scripts/audit/graphs-perf.ts --base http://localhost:3300 --out before.json
 *     [--views radial-sura,root-network] [--devices desktop,phone] [--cpu 1,4] [--runs 3]
 *
 * Runs on the real GPU in the system Edge (headless Chromium otherwise draws
 * in software). Nothing else may be busy on the machine: every number here is
 * wall-clock. Medians over the runs are printed and saved.
 */
import { chromium, devices, type CDPSession, type Page } from "@playwright/test";
import { promises as fs } from "fs";
import { EXPERIENCE_VERSION } from "../../lib/config/version";

const arg = (n: string, f: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : f;
};
const BASE = arg("base", "http://localhost:3300");
const OUT = arg("out", "");
const RUNS = Number(arg("runs", "3"));
const DEVICES = arg("devices", "desktop,phone").split(",");
const CPUS = arg("cpu", "1,4").split(",").map(Number);
const root = encodeURIComponent("علم");

/** `click`: a mark to click, or an offset from the drawing's centre as a share of its half-height. */
const VIEWS: Record<string, { query: string; click: string | [number, number] }> = {
  "radial-sura": { query: "surah=2", click: [-0.72, 0.1] },
  "root-network": { query: "surah=2", click: ".rn-node" },
  "surah-distribution": { query: `root=${root}`, click: ".surah-dot" },
  "sankey-flow": { query: `root=${root}`, click: ".root-forms-row" },
  "collocation-network": { query: `root=${root}`, click: ".cn-node" },
  "corpus-architecture": { query: `root=${root}`, click: [-0.55, 0.1] },
  "dependency-tree": { query: "surah=2&ayah=282", click: ".ayah-word" },
  "concordance-rings": { query: `roots=${encodeURIComponent("خلق,سمو,ارض")}`, click: [-0.4, 0.1] },
};
const ONLY = arg("views", Object.keys(VIEWS).join(",")).split(",");

// Strings, not functions: tsx wraps inner functions in __name(), which the page lacks.
const PROBE = `(() => {
  const p = (window.__p = { long: [], events: [], gaps: [], last: 0, on: false, first: 0, final: 0, sig: "" });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) p.long.push([e.startTime, e.duration]); }).observe({ type: "longtask", buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (/^(click|pointerup)$/.test(e.name)) p.events.push(e.duration); }).observe({ type: "event", durationThreshold: 16 });
  const frame = (t) => { if (p.on) { if (p.last) p.gaps.push(t - p.last); p.last = t; } else p.last = 0; requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  const pen = document.createElement("canvas"); pen.width = pen.height = 24;
  const seen = () => {
    const box = document.querySelector(".viz-picture");
    if (!box) return "";
    const marked = box.querySelector("[data-marks]");
    if (marked) return Number(marked.dataset.marks) > 0 ? "marks" + marked.dataset.marks : "";
    const canvas = box.querySelector("canvas[data-ayahs]");
    if (canvas) {
      if (!canvas.width || canvas.dataset.ayahs === "0") return "";
      const c = pen.getContext("2d", { willReadFrequently: true });
      c.clearRect(0, 0, 24, 24); c.drawImage(canvas, 0, 0, 24, 24);
      return c.getImageData(0, 0, 24, 24).data.some((v) => v > 0) ? "ayahs" + canvas.dataset.ayahs : "";
    }
    const words = box.querySelectorAll(".ayah-word, [data-reader-word], .ayah-words p, .ayah-words [data-token-id]");
    if (words.length > 5) return "words" + words.length;
    let best = null, n = 0;
    for (const svg of box.querySelectorAll("svg")) { const k = svg.querySelectorAll("circle,path,rect,text").length; if (k > n) { n = k; best = svg; } }
    if (!best || n < 12 || getComputedStyle(best).visibility === "hidden") return "";
    const g = best.querySelector("g[transform]");
    return "svg" + n + (g ? g.getAttribute("transform") : "");
  };
  setInterval(() => {
    if (p.done) return;
    const s = seen();
    if (!s || s === p.sig) return;
    p.sig = s; p.final = performance.now(); p.first = p.first || p.final;
  }, 30);
})()`;

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? NaN;
type Row = Record<string, number>;

async function paced(page: Page, act: () => Promise<void>): Promise<{ fps: number; p95: number; blocked: number }> {
  const from = (await page.evaluate("window.__p.gaps = [], window.__p.last = 0, window.__p.on = true, performance.now()")) as number;
  await act();
  const r = (await page.evaluate("window.__p.on = false, { gaps: window.__p.gaps, long: window.__p.long }")) as { gaps: number[]; long: [number, number][] };
  const gaps = r.gaps.sort((a, b) => a - b);
  const sum = gaps.reduce((a, b) => a + b, 0);
  return {
    fps: Math.round((gaps.length / sum) * 1000),
    p95: Math.round(gaps[Math.floor(gaps.length * 0.95)] ?? 0),
    blocked: Math.round(r.long.filter(([at]) => at >= from).reduce((a, [, d]) => a + d, 0)),
  };
}

async function visit(view: string, device: string, cpu: number): Promise<Row> {
  const browser = await chromium.launch({ channel: "msedge", args: ["--use-angle=d3d11"] });
  try {
    const context = await browser.newContext(device === "phone" ? { ...devices["iPhone 13"] } : { viewport: { width: 1440, height: 900 } });
    await context.addInitScript((v) => {
      localStorage.setItem("quran-corpus-onboarding", JSON.stringify({ version: v, showOnStartup: false, completed: true }));
    }, EXPERIENCE_VERSION);
    await context.addInitScript(PROBE);
    const page = await context.newPage();
    const cdp: CDPSession = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    const scripts = new Set<string>();
    let js = 0;
    cdp.on("Network.responseReceived", (e) => { if (e.type === "Script" || /\.js(\?|$)/.test(e.response.url)) scripts.add(e.requestId); });
    cdp.on("Network.loadingFinished", (e) => { if (scripts.has(e.requestId)) js += e.encodedDataLength; });
    if (cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });

    const { query, click } = VIEWS[view];
    const url = `${BASE}/ar?viz=${view}&${query}`;
    const load = async () => {
      await page.waitForFunction("window.__p && window.__p.first > 0 && performance.now() - window.__p.final > 2000 && document.querySelector('[data-status=\"full\"]')", undefined, { timeout: 90000, polling: 100 });
      return (await page.evaluate("window.__p.done = true, { first: window.__p.first, final: window.__p.final, long: window.__p.long }")) as { first: number; final: number; long: [number, number][] };
    };
    await page.goto(url, { waitUntil: "commit" });
    const cold = await load();
    const out: Row = {
      "js KB": Math.round(js / 1024),
      "first visit: drawn": Math.round(cold.final),
    };
    await page.reload({ waitUntil: "commit" });
    const warm = await load();
    out["drawn: first marks"] = Math.round(warm.first);
    out["drawn: final"] = Math.round(warm.final);
    out["load blocked ms"] = Math.round(warm.long.reduce((a, [, d]) => a + Math.max(0, d - 50), 0));
    out["load worst task"] = Math.round(Math.max(0, ...warm.long.map(([, d]) => d)));

    // The search index is built three seconds after the corpus lands: not the gesture's cost.
    await page.waitForTimeout(3500);
    await page.waitForFunction("performance.now() - Math.max(0, ...window.__p.long.map((l) => l[0] + l[1])) > 1500", undefined, { timeout: 30000, polling: 200 }).catch(() => {});

    out["svg nodes"] = (await page.evaluate("document.querySelectorAll('.viz-picture svg *, .viz-picture li *').length")) as number;
    const box = (await page.evaluate(`(() => { const r = document.querySelector(".viz-picture").getBoundingClientRect();
      const inset = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
      const dock = inset(".viz-dock"), drawer = inset(".context-drawer");
      let l = r.left, w = r.right;
      if (innerWidth > 980) for (const d of [dock, drawer]) if (d && d.width && d.left < innerWidth && d.right > 0) { if (d.left + d.width / 2 < innerWidth / 2) l = Math.max(l, d.right); else w = Math.min(w, d.left); }
      return { x: (l + w) / 2, y: (r.top + r.bottom) / 2 + 10, w: w - l, h: r.height * 0.8 }; })()`)) as { x: number; y: number; w: number; h: number };

    const note = (name: string, r: { fps: number; p95: number; blocked: number }) => {
      out[`${name} fps`] = r.fps;
      out[`${name} p95 ms`] = r.p95;
      out[`${name} blocked`] = r.blocked;
    };
    const steps = 60;
    if (device === "phone") {
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", touchPoints: { x: number; y: number; id?: number }[]) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      note("pan", await paced(page, async () => {
        await touch("touchStart", [{ x: box.x - 80, y: box.y }]);
        for (let i = 1; i <= steps; i++) { await touch("touchMove", [{ x: box.x - 80 + (160 * i) / steps, y: box.y + 30 * Math.sin(i / 8) }]); await page.waitForTimeout(12); }
        await touch("touchEnd", []);
        await page.waitForTimeout(300);
      }));
      note("zoom", await paced(page, async () => {
        const pts = (d: number) => [{ x: box.x - d, y: box.y, id: 1 }, { x: box.x + d, y: box.y, id: 2 }];
        await touch("touchStart", pts(30));
        for (let i = 1; i <= steps; i++) { await touch("touchMove", pts(30 + (100 * i) / steps)); await page.waitForTimeout(12); }
        await touch("touchEnd", []);
        await page.waitForTimeout(300);
      }));
    } else {
      note("hover", await paced(page, async () => {
        for (let i = 0; i <= steps * 2; i++) {
          const a = (i / steps) * Math.PI * 2;
          const r = 0.25 + 0.2 * (i / (steps * 2));
          await page.mouse.move(box.x + Math.cos(a) * box.h * r, box.y + Math.sin(a) * box.h * r);
          await page.waitForTimeout(12);
        }
        await page.waitForTimeout(200);
      }));
      note("zoom", await paced(page, async () => {
        await page.mouse.move(box.x, box.y);
        for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, i < 20 ? -80 : 80); await page.waitForTimeout(24); }
        await page.waitForTimeout(400);
      }));
      note("pan", await paced(page, async () => {
        await page.mouse.move(box.x + box.w * 0.2, box.y + box.h * 0.45);
        await page.mouse.down();
        for (let i = 1; i <= steps; i++) { await page.mouse.move(box.x + box.w * 0.2 + 130 * Math.sin(i / 10), box.y + box.h * 0.45 - 70 * (1 - Math.cos(i / 10))); await page.waitForTimeout(12); }
        await page.mouse.up();
        await page.waitForTimeout(300);
      }));
    }

    // From a fresh frame, choose something.
    await page.reload({ waitUntil: "commit" });
    await load();
    await page.waitForTimeout(3500);
    let at = Array.isArray(click) ? { x: box.x + click[0] * (box.h / 2), y: box.y + click[1] * (box.h / 2) } : null;
    if (!Array.isArray(click)) {
      at = (await page.evaluate(`(() => { const all = [...document.querySelectorAll(${JSON.stringify(click)})].map((e) => e.getBoundingClientRect())
        .filter((r) => Math.hypot(r.x + r.width / 2 - ${box.x}, r.y + r.height / 2 - ${box.y}) > 60 && Math.abs(r.x + r.width / 2 - ${box.x}) < ${box.w * 0.4} && Math.abs(r.y + r.height / 2 - ${box.y}) < ${box.h * 0.45});
        const r = all[Math.floor(all.length / 3)]; return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`)) as { x: number; y: number } | null;
    }
    if (at) {
      await page.evaluate("window.__p.events = []");
      const r = await paced(page, async () => {
        if (device === "phone") await page.touchscreen.tap(at.x, at.y);
        else await page.mouse.click(at.x, at.y);
        await page.waitForTimeout(1200);
      });
      out["click ms"] = Math.max(0, ...((await page.evaluate("window.__p.events")) as number[]));
      out["click blocked"] = r.blocked;
    }
    return out;
  } finally {
    await browser.close();
  }
}

async function main() {
  const all: Record<string, Row> = {};
  for (const device of DEVICES)
    for (const cpu of CPUS)
      for (const view of ONLY) {
        const rows: Row[] = [];
        for (let i = 0; i < RUNS; i++) {
          try {
            rows.push(await visit(view, device, cpu));
          } catch (e) {
            console.error(`${view} ${device} ${cpu}x: ${(e as Error).message.split("\n")[0]}`);
          }
        }
        const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
        const row = Object.fromEntries(keys.map((k) => [k, median(rows.map((r) => r[k]).filter((v) => v !== undefined))]));
        all[`${view} | ${device} | ${cpu}x`] = row;
        console.log(`${view} | ${device} | ${cpu}x  ${keys.map((k) => `${k}: ${row[k]}`).join(" · ")}`);
        if (OUT) await fs.writeFile(OUT, JSON.stringify(all, null, 1));
      }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
