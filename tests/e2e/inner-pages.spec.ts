import { expect, test, type Page } from "@playwright/test";
import en from "../../messages/en.json";
import { blockPaidSearch, skipWelcome } from "./shell-helpers";

/** A newcomer on a phone: each inner page leads with the one thing to do there. */
test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await blockPaidSearch(page);
});

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const top = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!.y;

for (const locale of ["en", "ar"]) {
  test(`guest study offers one first action and no zeros (${locale})`, async ({ page }) => {
    await page.goto(`/${locale}/study`);

    await expect(page.getByTestId("study-start-quiz")).toBeVisible();
    await expect(page.getByTestId("study-start-quiz")).toBeInViewport();
    await expect(page.locator(".study-metric")).toHaveCount(0);
    await expect(page.locator(".study-panel-tab")).toHaveCount(0);
    // Sign-in and the data tools are still there, after the first action.
    await expect(page.getByTestId("study-guest-banner").getByRole("button")).toBeVisible();
    expect(await top(page, '[data-testid="study-start"]')).toBeLessThan(await top(page, '[data-testid="study-guest-banner"]'));
    await page.getByTestId("study-more").locator("summary").click();
    await expect(page.getByTestId("study-more").getByRole("button").first()).toBeVisible();
    expect(await sideways(page)).toBe(0);
  });

  test(`frequency shows the words before the statistics, and fits the phone (${locale})`, async ({ page }) => {
    await page.goto(`/${locale}/frequency`);

    const list = page.getByTestId("frequency-list");
    const more = page.getByTestId("frequency-more");
    await expect(list.locator("tbody .fq-word").first()).toBeInViewport();
    await expect(more).not.toHaveAttribute("open", "");
    await expect(more.locator(".fq-kpis").first()).toBeHidden();
    expect(await top(page, '[data-testid="frequency-list"]')).toBeLessThan(await top(page, '[data-testid="frequency-more"]'));

    const fits = () => list.locator(".fq-board-table").evaluate((box) => box.scrollWidth - box.clientWidth);
    expect(await fits()).toBeLessThanOrEqual(0);
    expect(await sideways(page)).toBe(0);

    await more.locator("summary").click();
    await expect(more.locator(".fq-kpis").first()).toBeVisible();
    expect(await sideways(page), "opened").toBe(0);
  });

  test(`search shows no kinds before typing, and only kinds with results after (${locale})`, async ({ page }) => {
    await page.goto(`/${locale}/search`);

    await expect(page.getByTestId("search-examples")).toBeVisible();
    await expect(page.getByTestId("search-modes")).toHaveCount(0);

    await page.getByTestId("search-page-input").fill("رحمة");
    await expect(page.getByTestId("search-total")).toHaveAttribute("data-total", "115");
    await expect(page.getByTestId("search-mode-all")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("search-mode-word")).toBeVisible();
    // رحمة is nobody's name, so that kind is not offered.
    await expect(page.getByTestId("search-mode-name")).toHaveCount(0);
    await expect(page.getByTestId("search-mode-part")).toHaveCount(0);

    // Every kind offered finds something.
    const offered = await page.getByTestId("search-modes").getByRole("button").evaluateAll((buttons) =>
      buttons.map((button) => button.getAttribute("data-testid")!.replace("search-mode-", "")));
    for (const mode of offered) {
      await page.getByTestId(`search-mode-${mode}`).click();
      await expect(page.getByTestId("search-total"), mode).not.toHaveAttribute("data-total", "0");
    }
    expect(await sideways(page)).toBe(0);
  });
}

test("the letter and word-part boards open from the start of search, and lead back", async ({ page }) => {
  await page.goto("/en/search");
  for (const [button, board] of [["search-browse-letters", "letter-board"], ["search-browse-parts", "part-board"]]) {
    await page.getByTestId(button).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId(board)).toBeVisible();
    await page.getByTestId("search-back-all").click();
    await expect(page.getByTestId("search-examples")).toBeVisible();
  }
});

test("the first thing on study leads to a quiz on that word", async ({ page }) => {
  await page.goto("/en/study");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.Profile.pageTitle);
  await page.getByTestId("study-start-quiz").click();
  await expect(page).toHaveURL(/\/en\/quiz\?root=/, { timeout: 60_000 });
});

test("study names the last view in words and opens that very view again", async ({ page }) => {
  await page.goto("/en?viz=root-network&surah=2&root=%D8%B5%D8%A8%D8%B1");
  await expect(page.getByTestId("thread-steps").or(page.locator(".thread-steps"))).toBeVisible({ timeout: 60_000 });
  await page.goto("/en/study");
  const resume = page.locator(".study-panel-block", { hasText: en.Profile.lastView });
  await expect(resume).toContainText(en.VizCatalog["root-network"].name);
  await expect(resume).toContainText("Al-Baqarah");
  await expect(resume).not.toContainText("root-network");
  await resume.getByRole("button").click();
  await expect(page).toHaveURL(/viz=root-network&surah=2&root=/, { timeout: 60_000 });
});

for (const locale of ["en", "ar"]) {
  test(`the reader's text starts at the top of the phone (${locale})`, async ({ page }) => {
    await page.goto(`/${locale}?viz=dependency-tree&surah=2&ayah=153`);
    await expect(page.locator(".thread-steps")).toBeVisible({ timeout: 60_000 });
    const bar = page.locator(".ayah-words > div").first();
    await expect.poll(async () => (await bar.boundingBox())!.y, { timeout: 15_000 }).toBeLessThan(120);
  });
}

for (const width of [1000, 1100, 1366]) {
  test(`the sentence under the title stays clear of the steps (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 768 });
    for (const locale of ["en", "ar"]) {
      await page.goto(`/${locale}?viz=root-network&surah=2&root=%D8%B5%D8%A8%D8%B1`);
      await expect(page.locator(".thread-step").first()).toBeVisible({ timeout: 60_000 });
      await page.evaluate(() => document.fonts.ready);
      const over = () => page.evaluate(() => {
        const box = (s: string) => document.querySelector(s)?.getBoundingClientRect(), said = box(".thread-invite"), bar = box(".thread")!;
        return [...document.querySelectorAll(".thread .thread-step, .thread .thread-thing")].map((e) => e.getBoundingClientRect())
          .filter((r) => r.width > 0 && ((said && r.left < said.right - 1 && r.right > said.left + 1) || r.left < bar.left - 1 || r.right > bar.right + 1)).length;
      });
      await expect.poll(over, { message: locale, timeout: 10_000 }).toBe(0);
    }
  });
}
