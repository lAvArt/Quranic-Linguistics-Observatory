import { expect, test, type Page } from "@playwright/test";

/** The search page answers from files it already has, so nothing here may need the database. */
async function blockDatabase(page: Page) {
  await page.route(/supabase\.(co|in)/, (route) => route.abort());
}

const isQuranCom = (url: string) => /(^|\.)quran\.com$/.test(new URL(url).hostname);
const total = (page: Page) => page.getByTestId("search-total");
const input = (page: Page) => page.getByTestId("search-page-input");
const open = async (page: Page, locale: string, query: Record<string, string>) => {
  await page.goto(`/${locale}/search?${new URLSearchParams(query)}`);
};
/** Read in the page: page.url() lags behind history.replaceState. */
const param = (page: Page, name: string) =>
  expect.poll(() => page.evaluate((key) => new URLSearchParams(window.location.search).get(key), name));

/** Anything wider than the panel it sits in, or a page that scrolls sideways. Rows made to be swiped are cut off at their own edge. */
async function overflowing(page: Page) {
  return page.evaluate(() => {
    const panel = document.querySelector(".ui-page-panel")!.getBoundingClientRect();
    const swiped = (node: Element | null): boolean =>
      Boolean(node?.closest(".ui-page-panel")) && (getComputedStyle(node!).overflowX === "auto" || swiped(node!.parentElement));
    const wide = [...document.querySelectorAll(".ui-page-panel *")].filter((node) => {
      const box = node.getBoundingClientRect();
      return box.width > 0 && !node.closest("svg") && !swiped(node.parentElement) && (box.right > panel.right + 1 || box.left < panel.left - 1);
    });
    const sideways = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    return { sideways, wide: wide.map((node) => `${node.tagName}.${node.className}`) };
  });
}

// The service worker keeps the corpus file, and would hide a failed download.
test.use({ serviceWorkers: "block" });
test.beforeEach(async ({ page }) => {
  await blockDatabase(page);
  await page.addInitScript(() => window.localStorage.setItem(
    "quran-corpus-onboarding",
    JSON.stringify({ version: "2", showOnStartup: false, completed: true }),
  ));
});

test("counts and marks a word without the database", async ({ page }) => {
  await open(page, "en", { q: "كتاب" });
  await expect(total(page)).toHaveAttribute("data-total", "260");
  await expect(page.getByTestId("search-tier-1")).toContainText("47");
  await expect(page.getByTestId("search-tier-2")).toContainText("194");
  await expect(page.getByTestId("search-tier-3")).toContainText("19");
  await expect(page.locator("mark").first()).toBeVisible();
});

for (const [query, count] of [
  ["Allah", 2699], ["الله", 2704], ["صلاة", 83], ["بسم الله", 3], ["ر ح م", 339], ["ر-ح-م", 339], ["root:رحم", 339],
] as const) {
  test(`answers ${query}, as the home page sends it`, async ({ page }) => {
    await open(page, "ar", { q: query });
    await expect(total(page)).toHaveAttribute("data-total", String(count));
    await expect(page.locator("mark").first()).toBeVisible();
  });
}

for (const locale of ["en", "ar"]) {
  for (const width of [1280, 390]) {
    test(`reload and Back restore the search (${locale}, ${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`/${locale}/search`);
      await input(page).fill("رحمة");
      await expect(total(page)).toHaveAttribute("data-total", "115");
      await param(page, "q").toBe("رحمة");

      await page.getByTestId("search-mode-word").click();
      await param(page, "mode").toBe("word");

      if (width < 768) await page.getByTestId("search-filter-button").click();
      const panel = width < 768 ? page.getByTestId("search-filter-sheet") : page.getByTestId("search-filters");
      const count = Number(await panel.getByTestId("facet-place-madinah").locator("span").innerText());
      await panel.getByTestId("facet-place-madinah").click();
      await expect(total(page)).toHaveAttribute("data-total", String(count));
      if (width < 768) await page.keyboard.press("Escape");
      await param(page, "place").toBe("madinah");

      await page.reload();
      await expect(input(page)).toHaveValue("رحمة");
      await expect(page.getByTestId("search-mode-word")).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByTestId("search-active-filters").getByRole("button")).toHaveCount(1);
      await expect(total(page)).toHaveAttribute("data-total", String(count));

      await page.goBack();
      await expect(total(page)).toHaveAttribute("data-total", "115");
      await expect(page.getByTestId("search-active-filters")).toHaveCount(0);
      await expect(page.getByTestId("search-mode-word")).toHaveAttribute("aria-pressed", "true");
      await page.goBack();
      await expect(page.getByTestId("search-mode-all")).toHaveAttribute("aria-pressed", "true");
      await expect(input(page)).toHaveValue("رحمة");
    });

    test(`nothing runs off the side (${locale}, ${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      for (const query of ["", "سنة", "salat", "mercy", "root:كون", "2:282", "القسطنطينية", "الحمد لله رب العالمين"]) {
        await open(page, locale, query ? { q: query } : {});
        await expect(page.getByTestId(query ? "search-summary" : "search-examples")).toBeVisible();
        expect(await overflowing(page), query).toEqual({ sideways: 0, wide: [] });
      }
      await open(page, locale, { q: "رحمة" });
      await expect(total(page)).toBeVisible();
      await page.getByTestId("search-explore-toggle").click();
      await expect(page.getByTestId("search-root-dossier")).toBeVisible();
      await expect(page.getByTestId("search-nearby-panel")).toBeVisible();
      expect(await overflowing(page), "explorer").toEqual({ sideways: 0, wide: [] });
    });
  }
}

test("asks for word meanings only when told to, and never for AI suggestions", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await page.route(/api\.quran\.com/, (route) =>
    route.fulfill({
      json: {
        verse: {
          id: 262, verse_key: "2:255",
          words: Array.from({ length: 50 }, (_, i) => ({
            id: i + 1, position: i + 1, char_type_name: "word", translation: { text: `meaning ${i + 1}` },
          })),
        },
      },
    }));
  await open(page, "en", { q: "mercy" });
  await expect(total(page)).toHaveAttribute("data-total", "339");
  await expect(page.getByTestId("search-coverage")).toContainText("180");
  await expect(page.getByTestId("search-coverage")).toContainText("1,642");
  await input(page).fill("water");
  await expect(page.getByTestId("search-topic-note")).toContainText("AI");
  await input(page).fill("2:255");
  await expect(page.getByTestId("search-result")).toHaveCount(1);
  expect(asked.filter(isQuranCom)).toEqual([]);

  await page.getByTestId("word-meanings-button").click();
  await expect(page.getByTestId("word-meanings")).toContainText("meaning 50");
  await expect(page.getByTestId("word-meanings")).toContainText("Quran.com");
  expect(asked.filter(isQuranCom)).toHaveLength(1);
  expect(asked.filter((url) => url.includes("/api/search"))).toEqual([]);
});

test("loads more ayahs until all are there", async ({ page }) => {
  await open(page, "en", { q: "رحمة" });
  await expect(total(page)).toHaveAttribute("data-total", "115");
  const cards = page.getByTestId("search-result");
  await expect(async () => {
    const more = page.getByTestId("search-load-more");
    // Scrolling to the button may load the rest itself, and then it is gone.
    if (await more.count()) await more.click({ timeout: 1000 });
    await expect(cards).toHaveCount(113, { timeout: 500 });
  }).toPass();
  await expect(page.getByTestId("search-load-more")).toHaveCount(0);
});

test("offers another try when the text cannot load", async ({ page }) => {
  let fail = true;
  await page.route(/\/data\/corpus\./, (route) => (fail ? route.abort() : route.continue()));
  await open(page, "en", { q: "كتاب" });
  await expect(page.getByTestId("search-failed")).toBeVisible();
  fail = false;
  await page.getByTestId("search-failed").getByRole("button").click();
  await expect(total(page)).toHaveAttribute("data-total", "260");
});

test("keeps what was typed before the page was ready", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/_next\/static\/.*\.js/, async (route) => { await held; await route.continue(); });
  await page.goto("/en/search", { waitUntil: "commit" });
  await input(page).fill("كتاب");
  release();
  await expect(total(page)).toHaveAttribute("data-total", "260");
});

test("Search in the navigation starts over", async ({ page }) => {
  await open(page, "en", { q: "كتاب" });
  await expect(total(page)).toHaveAttribute("data-total", "260");
  await page.getByTestId("app-mode-link-search").first().click();
  await expect(page.getByTestId("search-examples")).toBeVisible();
  await expect(input(page)).toHaveValue("");
  await page.goBack();
  await expect(total(page)).toHaveAttribute("data-total", "260");
});

test("fast typing is never undone by the address", async ({ page }) => {
  await page.goto("/en/search");
  await input(page).click();
  for (const part of ["mu", "s", "a"]) {
    await input(page).pressSequentially(part);
    await page.waitForTimeout(310); // just past the pause that writes the address
  }
  await expect(input(page)).toHaveValue("musa");
  await param(page, "q").toBe("musa");
});

test("a mode that finds nothing points to the ones that do", async ({ page }) => {
  await open(page, "ar", { q: "رحمة", mode: "name" });
  await page.getByTestId("search-all-modes").click();
  await expect(total(page)).toHaveAttribute("data-total", "115");
});

test("a subject finds the ayahs about it, in both languages, and says who wrote the topics", async ({ page }) => {
  for (const [locale, q, note] of [["en", "backbiting", "AI"], ["ar", "شكر النعمة", "الذكاء الاصطناعي"]] as const) {
    await open(page, locale, { q, mode: "meaning" });
    await expect(page.getByTestId("search-topic-note")).toContainText(note);
    await expect(page.getByTestId("card-topics").first()).toBeVisible();
    expect(await overflowing(page), locale).toEqual({ sideways: 0, wide: [] });
  }
  await page.getByTestId("card-topics").first().getByRole("link").first().click();
  await param(page, "mode").toBe("meaning");
  await expect(page.getByTestId("search-result").first()).toBeVisible();
});

test("words that no ayah has together fall back to what ayahs are about", async ({ page }) => {
  await open(page, "en", { q: "kindness to parents" });
  await expect(page.getByTestId("search-topic-note")).toBeVisible();
  await expect(page.locator('[data-testid="search-result"][data-ref="17:23"]')).toBeVisible();
});

test("a word offers the ayahs about it", async ({ page }) => {
  await open(page, "ar", { q: "صبر" });
  await page.getByTestId("search-by-topic").click();
  await param(page, "mode").toBe("meaning");
  await expect(page.getByTestId("search-topic-note")).toBeVisible();
});

test("half a query is not called missing", async ({ page }) => {
  await page.goto("/en/search");
  for (const text of ["2:", "ــ"]) {
    await input(page).fill(text);
    await expect(page.getByTestId("search-summary")).toContainText("Keep typing");
  }
});

test("one letter lists every word that has it, and where", async ({ page }) => {
  await open(page, "en", { q: "ق" });
  await expect(total(page)).toHaveAttribute("data-total", "7020");
  await expect(total(page)).toContainText("7,034 times");
  await page.getByTestId("letter-at-end").click();
  await expect(page).toHaveURL(/at=end/);
  const last = page.getByTestId("search-result").first().locator("mark").first();
  expect((await last.textContent())?.replace(/[^\u0621-\u064A]/g, "").endsWith("ق")).toBe(true);
});

test("a letter is picked from the board", async ({ page }) => {
  await page.goto("/ar/search?mode=letter");
  await page.getByTestId("letter-ظ").click();
  await expect(total(page)).toHaveAttribute("data-total", "853");
});

test("word parts are picked, combined, shared by link and undone", async ({ page }) => {
  await page.goto("/en/search?mode=part");
  await page.getByTestId("part-att.3MP").click();
  await expect(total(page)).toHaveAttribute("data-total", "3455");
  // Only the pronoun is marked inside its word.
  await expect(page.getByTestId("search-result").first().locator("mark span span").first()).toHaveText(/^ه[\u064B-\u0652]?م[\u064B-\u0652]?$/);

  await page.getByTestId("search-filters").getByTestId("parts-aspect").getByRole("button", { name: "Verb tense" }).click();
  const past = page.getByTestId("search-filters").getByTestId("part-aspect.PERF");
  const promised = Number((await past.textContent())?.replace(/\D/g, ""));
  await past.click();
  await expect(total(page)).toHaveAttribute("data-total", String(promised));

  await page.reload();
  await expect(total(page)).toHaveAttribute("data-total", String(promised));
  await page.getByTestId("search-active-filters").getByRole("button", { name: /Past/ }).click();
  await expect(total(page)).toHaveAttribute("data-total", "3455");
});

test("word parts are not downloaded until they are needed", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => { if (/\/data\/parts\./.test(request.url())) asked.push(request.url()); });
  await open(page, "en", { q: "كتاب" });
  await expect(total(page)).toBeVisible();
  expect(asked).toHaveLength(0);
  await page.getByTestId("search-filters").getByTestId("facet-parts-toggle").click();
  await expect(page.getByTestId("search-filters").getByTestId("part-picker")).toBeVisible();
  expect(asked).toHaveLength(1);
});

test("a pronoun typed as a word also offers the joined one", async ({ page }) => {
  await open(page, "ar", { q: "هم" });
  await page.getByTestId("search-readings").getByRole("button", { name: /الضمير المتصل/ }).click();
  await expect(total(page)).toHaveAttribute("data-total", "3455");
});

test("says when a verse does not exist", async ({ page }) => {
  await open(page, "en", { q: "2:999" });
  await expect(page.getByTestId("search-summary")).toContainText("There is no such verse");
});

test("suggestions can be picked from the keyboard", async ({ page }) => {
  await page.goto("/en/search");
  await input(page).click();
  await input(page).pressSequentially("rahm");
  await expect(page.getByTestId("search-suggestion").first()).toBeVisible();
  await input(page).press("ArrowDown");
  await expect(page.getByTestId("search-suggestion").first()).toHaveAttribute("aria-selected", "true");
  await input(page).press("Enter");
  await expect(page.getByTestId("search-suggestion").first()).toBeHidden();
  await expect(page.locator("mark").first()).toBeVisible();
});

test("a result opens in the graph", async ({ page }) => {
  await open(page, "en", { q: "root:رحم" });
  const link = page.getByTestId("search-result").first().getByRole("link");
  await expect(link).toHaveAttribute("href", /\/en\/?\?viz=radial-sura&surah=1&ayah=1&root=.*&token=1%3A1%3A3/);
});

test("the header box shows exact counts and leads here", async ({ page }) => {
  await page.goto("/en?viz=radial-sura&surah=1");
  const box = page.locator('[data-tour-id="global-search-root"] input').first();
  await box.fill("كتاب");
  const answers = page.getByTestId("search-exact-answers").first();
  await expect(answers).toContainText("260");
  await page.getByTestId("search-see-all").first().click();
  await expect(page).toHaveURL(/\/en\/search\?q=/);
  await expect(total(page)).toHaveAttribute("data-total", "260");
});

test("the phone search box does the same, in the page's language", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ar?viz=radial-sura&surah=1");
  await page.getByTestId("tab-search").click();
  const overlay = page.getByTestId("mobile-search-overlay");
  await expect(overlay).toContainText("البحث");
  await overlay.getByRole("combobox").fill("رحمة");
  await expect(overlay.getByTestId("search-see-all")).toContainText("115");
  // The list used to be there but cut off by the panel around it.
  const [panel, link] = [await overlay.boundingBox(), await overlay.getByTestId("search-see-all").boundingBox()];
  expect(link!.y + link!.height).toBeLessThanOrEqual(panel!.y + panel!.height);
  await overlay.getByTestId("search-see-all").click();
  await expect(page).toHaveURL(/\/ar\/search\?q=/);
  await expect(total(page)).toHaveAttribute("data-total", "115");
});
