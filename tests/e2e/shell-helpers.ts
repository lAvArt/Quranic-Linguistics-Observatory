import { expect, type Page } from "@playwright/test";
import { EXPERIENCE_VERSION } from "../../lib/config/version";

/** The observatory. Bare `/en` is the landing page, which has no shell. */
export const OBSERVATORY = "/en?viz=radial-sura&surah=1";

/** A returning reader with default (beginner) settings. */
export async function skipWelcome(page: Page) {
  await page.addInitScript((version) => {
    localStorage.setItem("quran-corpus-onboarding", JSON.stringify({ version, showOnStartup: false, completed: true }));
  }, EXPERIENCE_VERSION);
}

/** Typing an English word asks the AI search lane too, which costs money per call. */
export async function blockPaidSearch(page: Page) {
  await page.route("**/api/search/concept**", (route) => route.abort());
}

export async function corpusReady(page: Page) {
  await page.waitForSelector('.status-bar-label[data-status="full"]', { state: "attached", timeout: 60_000 });
}

/** The view's options: colours, export, display settings and the view's own cards. Closed until asked for. */
export async function openOptions(page: Page) {
  const button = page.locator(".status-bar-options");
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await expect(page.locator("#viz-options")).toHaveAttribute("data-open", "true");
}

export const param = (page: Page, key: string) => new URL(page.url()).searchParams.get(key);

export async function expectParams(page: Page, expected: Record<string, string | null>) {
  for (const [key, value] of Object.entries(expected)) {
    await expect.poll(() => param(page, key), { message: key }).toBe(value);
  }
}

export async function chooseView(page: Page, mode: string) {
  await page.getByTestId("viz-switcher-trigger").first().click();
  // A few views are suggested; the rest are under "All views".
  const all = page.getByTestId("viz-all-views");
  if (await all.isVisible()) await all.click();
  await page.getByTestId(`viz-option-${mode}`).click();
}
