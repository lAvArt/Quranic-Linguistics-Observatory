import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * The landing page: which language it opens in, and the one thing it is for.
 * The verse lookup is always intercepted — these tests are about the page, and
 * must not depend on a database being reachable.
 */
const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

const AYAH = {
  sura: 2,
  ayah: 32,
  text: "قَالُوا۟ سُبْحَٰنَكَ لَا عِلْمَ لَنَآ إِلَّا مَا عَلَّمْتَنَآ إِنَّكَ أَنتَ ٱلْعَلِيمُ ٱلْحَكِيمُ",
  positions: [4],
};

const answerVerses = (page: Page) =>
  page.route("**/api/corpus/occurrences**", (route) => route.fulfill({ json: { ayahs: [AYAH] } }));

const box = (page: Page) => page.locator(".mhome-search input");
/** Typing before hydration would be lost, so wait for the page to react. */
async function open(page: Page, url: string) {
  await page.goto(url, { waitUntil: "load" });
  await expect(async () => {
    await page.locator(".mhome-search").dispatchEvent("pointerdown");
    expect(await page.evaluate(() => performance.getEntriesByType("resource").some((r) => r.name.includes("/data/root-stats")))).toBe(true);
  }).toPass();
}
async function search(page: Page, locale: string, query: string) {
  await answerVerses(page);
  await open(page, `/${locale}`);
  await box(page).fill(query);
}

test.describe("language", () => {
  test("follows the browser and the country, then the reader's own choice", async ({ browser, baseURL }) => {
    const visit = async (locale: string, prepare?: (c: BrowserContext) => Promise<void>, country?: string) => {
      const context = await browser.newContext({ locale, baseURL, extraHTTPHeaders: country ? { "x-vercel-ip-country": country } : undefined });
      await prepare?.(context);
      const page = await context.newPage();
      await page.goto("/");
      const path = new URL(page.url()).pathname;
      const stored = (await context.cookies()).map((c) => c.name).filter((n) => /locale/i.test(n));
      await context.close();
      return { path, stored };
    };
    expect(await visit("ar-SA")).toEqual({ path: "/ar", stored: [] });
    expect(await visit("en-GB")).toEqual({ path: "/en", stored: [] });
    expect(await visit("fr-FR")).toEqual({ path: "/ar", stored: [] });
    expect(await visit("en-US", undefined, "SA")).toEqual({ path: "/ar", stored: [] });
    expect(await visit("en-US", undefined, "US")).toEqual({ path: "/en", stored: [] });
    const cookie = (name: string, value: string) => (c: BrowserContext) =>
      c.addCookies([{ name, value, url: baseURL! }]);
    expect(await visit("ar-SA", cookie("qo_locale", "en"))).toEqual({ path: "/en", stored: ["qo_locale"] });
    expect(await visit("en-US", cookie("qo_locale", "en"), "SA")).toEqual({ path: "/en", stored: ["qo_locale"] });
    // A leftover from when a guess was stored: ignored, and gone afterwards.
    expect(await visit("ar-SA", cookie("NEXT_LOCALE", "en"))).toEqual({ path: "/ar", stored: [] });
  });

  test("the switcher keeps the query and remembers for a year", async ({ page, context }) => {
    await answerVerses(page);
    await open(page, "/en?q=mercy");
    await page.getByRole("button", { name: "العربية" }).click();
    await expect(page).toHaveURL(/\/ar\?q=mercy$/);
    const choice = (await context.cookies()).find((c) => c.name === "qo_locale");
    expect(choice?.value).toBe("ar");
    const days = (choice!.expires - Date.now() / 1000) / 86_400;
    expect(days).toBeGreaterThan(360);
    expect(days).toBeLessThan(370);
  });

  test("one button names the other language, the same on every page", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const boxes: string[] = [];
    for (const path of ["/ar", "/ar/search", "/ar/study", "/ar?viz=radial-sura&surah=1"]) {
      await page.goto(path);
      const button = page.locator(".site-language");
      await expect(button).toHaveCount(1);
      await expect(button).toHaveText("English");
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      boxes.push(JSON.stringify(await button.boundingBox()));
    }
    expect(new Set(boxes).size).toBe(1);
  });
});

for (const locale of ["ar", "en"]) {
  for (const viewport of SIZES) {
    test.describe(`${locale} at ${viewport.width}px`, () => {
      test.use({ viewport });

      test("shows one obvious action on the first screen", async ({ page }) => {
        const data: string[] = [];
        page.on("request", (r) => { if (new URL(r.url()).pathname.startsWith("/data/")) data.push(r.url()); });
        await page.goto(`/${locale}`, { waitUntil: "networkidle" });

        await expect(page.locator("h1")).toHaveCount(1);
        await expect(page.locator(".mhome-submit")).toBeInViewport({ ratio: 1 });
        await expect(page.locator(".site-brand")).toBeInViewport({ ratio: 1 });
        await expect(page.locator(".mhome-chip")).toHaveCount(3);
        await expect(page.locator(".mhome-ways a")).toHaveCount(3);
        await expect(page.locator(".mhome-ways")).toBeInViewport({ ratio: 1 });
        const controls = await page.locator(".mhome a, .mhome button, .mhome input").evaluateAll((els) =>
          els.filter((e) => !e.closest(".site-nav-map, .page-about") && e.getBoundingClientRect().width > 0).length);
        expect(controls).toBeLessThanOrEqual(14);
        expect(data).toEqual([]);

        await box(page).focus();
        await expect.poll(() => data.length).toBeGreaterThan(0);
      });

      test("puts the main button of a result on the first screen", async ({ page }) => {
        for (const query of ["علم", "موسى", "mercy", "رحمة"]) {
          await search(page, locale, query);
          await expect(page.locator(".mhome-carousel")).toBeVisible();
          await expect(page.locator(".mhome-cta-p")).toBeInViewport({ ratio: 1 });
          await expect(page.locator(".mhome-ctas-sub a")).toHaveAttribute(
            "href", `/${locale}/search?q=${encodeURIComponent(query)}`);
        }
      });
    });
  }

  test(`${locale} does not scroll sideways at 360px`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`/${locale}`);
    await expect(page.locator(".site-brand")).toBeInViewport({ ratio: 1 });
    expect(await page.locator(".mhome").evaluate((e) => e.scrollWidth)).toBeLessThanOrEqual(360);
  });

  test(`${locale} sends a miss on to the full search`, async ({ page }) => {
    for (const query of ["2:255", "الفاتحة", "زقزقزق"]) {
      await search(page, locale, query);
      await expect(page.locator(".mhome-nomatch .mhome-cta-p")).toHaveAttribute(
        "href", `/${locale}/search?q=${encodeURIComponent(query)}`);
      await expect(page.locator(".mhome-chip")).toHaveCount(0);
    }
  });
}

test("Enter on a miss opens the full search", async ({ page }) => {
  await search(page, "en", "زقزقزق");
  await box(page).press("Enter");
  await expect(page).toHaveURL((url) => url.pathname === "/en/search" && url.searchParams.get("q") === "زقزقزق");
});

test("the list of choices works from the keyboard", async ({ page }) => {
  await search(page, "ar", "رح");
  await box(page).press("Enter");
  const rows = page.locator(".mhome-chooser-row");
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue("رح");
  await page.keyboard.press("ArrowDown");
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".mhome-result")).toBeFocused();
  await expect(page.locator(".mhome-count")).toHaveText("339");
});

test("Back from a direct link shows the resting home, not the previous site", async ({ page }) => {
  await answerVerses(page);
  await page.goto("/en/search");
  await open(page, `/en?q=${encodeURIComponent("علم")}`);
  await page.locator(".mhome-back").click();
  await expect(page.locator(".mhome-resting")).toBeVisible();
  await expect(page).toHaveURL(/\/en$/);
  await expect(box(page)).toHaveValue("");
});

test("a failed verse lookup says so, keeps the count and can be retried", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/corpus/occurrences**", (route) =>
    ++calls === 1 ? route.fulfill({ status: 500, json: { error: "Lookup failed" } }) : route.fulfill({ json: { ayahs: [AYAH] } }));
  await open(page, "/en");
  await box(page).fill("mercy");
  await expect(page.locator(".mhome-rv-failed")).toContainText("Verses could not be loaded");
  await expect(page.locator(".mhome-count")).toHaveText("339");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".mhome-carousel")).toBeVisible();
});

test("a second word of the same root brings its own verses", async ({ page }) => {
  const refs: string[] = [];
  await page.route("**/api/corpus/occurrences**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.has("refs")) refs.push(params.get("refs")!);
    return route.fulfill({ json: { ayahs: [AYAH] } });
  });
  await open(page, "/ar");
  await box(page).fill("رحمة");
  await expect(page.locator(".mhome-count")).toHaveText("114");
  await expect.poll(() => refs.length).toBe(1);
  await box(page).fill("رحيم");
  await expect(page.locator(".mhome-count")).toHaveText("116");
  await expect.poll(() => refs.length).toBe(2);
  expect(refs[1]).not.toBe(refs[0]);
});

test("Enter on a result moves focus to it", async ({ page }) => {
  await search(page, "en", "mercy");
  await box(page).press("Enter");
  await expect(page.locator(".mhome-result")).toBeFocused();
});

for (const width of [320, 390, 844]) {
  test(`a long miss wraps and the header stays clear at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 844 ? 320 : 640 });
    await open(page, "/en");
    const rect = (selector: string) => page.locator(selector).evaluate((e) => e.getBoundingClientRect().toJSON());
    expect((await rect(".site-brand")).right).toBeLessThanOrEqual((await rect(".site-header-actions")).left);
    expect((await rect(".site-header-actions")).bottom).toBeLessThanOrEqual((await rect(".mhome-headline")).top);
    await box(page).fill("x".repeat(200));
    await expect(page.locator(".mhome-nomatch")).toBeVisible();
    expect(await page.locator(".mhome").evaluate((e) => e.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test("a word ending in a small vowel letter is still marked", async ({ page }) => {
  const words = "فَلَوْلَا فَضْلُ ٱللَّهِ عَلَيْكُمْ وَرَحْمَتُهُۥ";
  await page.route("**/api/corpus/occurrences**", (route) =>
    route.fulfill({ json: { ayahs: [{ sura: 2, ayah: 64, text: words, positions: [5] }] } }));
  await open(page, "/ar");
  await box(page).fill("رحمة");
  await expect(page.locator(".mhome-verse-hl")).toHaveText(["وَرَحْمَتُهُۥ"]);
});
