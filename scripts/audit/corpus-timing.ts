/**
 * How long the corpus takes to be ready, with the database blocked: a first
 * visit, reloads in the same browser, then a reload with no network at all.
 *   npx tsx scripts/audit/corpus-timing.ts [--base http://localhost:3000] [--route "/en?viz=radial-sura&surah=2"] [--cpu 4] [--channel chrome]
 */
import { chromium, devices } from "@playwright/test";
import { EXPERIENCE_VERSION } from "../../lib/config/version";

const arg = (n: string, f: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : f;
};
const BASE = arg("base", "http://localhost:3000");
const ROUTE = arg("route", "/en?viz=radial-sura&surah=2");
const CPU = Number(arg("cpu", "4"));
const CHANNEL = arg("channel", "");

async function main() {
  const browser = await chromium.launch(CHANNEL ? { channel: CHANNEL } : {});
  const context = await browser.newContext(CPU > 1 ? { ...devices["iPhone 13"] } : { viewport: { width: 1440, height: 900 } });
  await context.addInitScript((v) => {
    try {
      localStorage.setItem("quran-corpus-onboarding", JSON.stringify({ version: v, showOnStartup: false, completed: true }));
    } catch {
      /* ignore */
    }
  }, EXPERIENCE_VERSION);
  // By name, not with a route: routing would turn off the HTTP cache and hide
  // the worker's own requests, which are what this measures.
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setBlockedURLs", { urls: ["*supabase.co*"] });
  if (CPU > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });

  let requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  const count = (part: RegExp) => requests.filter((url) => part.test(url)).length;

  for (const visit of ["first", "reload-1", "reload-2", "offline"]) {
    if (visit === "offline") await context.setOffline(true);
    requests = [];
    const started = Date.now();
    if (visit === "first") await page.goto(`${BASE}${ROUTE}`, { waitUntil: "commit" });
    else await page.reload({ waitUntil: "commit" });
    let full = "never reached full";
    try {
      await page.waitForSelector('[data-status="full"]', { timeout: 20000, state: "attached" });
      full = `full after ${Date.now() - started} ms`;
    } catch {
      /* reported below */
    }
    const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker?.controller));
    console.log(
      `${visit}: ${full} · corpus file ${count(/\/data\/corpus\./)} · corpus_tokens ${count(/corpus_tokens/)} · morphology .txt ${count(/morphology.*\.txt/)} · service worker ${controlled ? "on" : "off"}`,
    );
    await page.waitForTimeout(1500);
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
