import { expect, test, type Page } from "@playwright/test";

/**
 * The narrator map. It is off by default, so a plain run checks that it stays
 * hidden; start the server with RIJAL_DATA_MODE=fixture to run the rest.
 */
let isOn = false;
test.beforeAll(async ({ playwright, baseURL }) => {
  const request = await playwright.request.newContext({ baseURL });
  isOn = (await request.get("/api/rijal/meta")).ok();
  await request.dispose();
});

const COPY = {
  ar: { find: "ابحث عن راوٍ", details: "تفاصيل الراوي", close: "إغلاق", missing: "لا يوجد مسار مسجل في هذه البيانات", connect: "الصلة بينه وبين…", list: "قائمة", map: "خريطة", notIsnad: "ليس إسنادًا مرويًا" },
  en: { find: "Find a narrator", details: "Narrator details", close: "Close", missing: "No path is recorded in this data", connect: "Connection between this narrator and…", list: "List", map: "Map", notIsnad: "This is not a transmitted isnad" },
};
const HUB = "راوٍ ح";
const card = (page: Page, id: string) => page.locator(`[data-stop="card:demo:${id}"]`);
const center = (page: Page) => page.locator(".rj-card.is-center");

test.describe("switched off", () => {
  test.beforeEach(() => test.skip(isOn, "the server has narrator data on"));

  test("answers 404 and leaves no trace", async ({ request }) => {
    for (const op of ["meta", "search?q=a", "ego?id=a", "narrator?id=a", "path?from=a&to=b"]) {
      expect((await request.get(`/api/rijal/${op}`)).status()).toBe(404);
    }
    const hidden = await (await request.get("/ar/rijal")).text();
    expect(hidden).toContain("noindex");
    expect(hidden).not.toContain("index, follow");
    expect(hidden).not.toMatch(/مصطنعة|خريطة الرواة|demo:/);
    for (const url of ["/ar", "/sitemap.xml"]) {
      expect(await (await request.get(url)).text()).not.toMatch(/rijal|علم الرجال/i);
    }
  });
});

test.describe("switched on", () => {
  test.beforeEach(() => test.skip(!isOn, "needs RIJAL_DATA_MODE=fixture"));

  for (const locale of ["ar", "en"] as const) {
    const copy = COPY[locale];

    test(`${locale}: search, choose, recentre, back, expand and details by keyboard`, async ({ page }) => {
      await page.goto(`/${locale}/rijal`);
      await page.getByRole("combobox", { name: copy.find }).focus();
      await page.keyboard.type("راو حاء");
      await expect(page.getByRole("option")).toHaveCount(1);
      await page.keyboard.press("Enter");

      await expect(card(page, "n06")).toHaveClass(/is-center/);
      await expect(card(page, "n06")).toBeFocused();
      await expect(page.locator(".rj-card")).toHaveCount(15);
      const hubBox = (await card(page, "n06").boundingBox())!;
      const teacherBox = (await card(page, "n01").boundingBox())!;
      expect(teacherBox.x > hubBox.x).toBe(locale === "ar");

      // Towards the teachers, then open one and close it again.
      await page.keyboard.press(locale === "ar" ? "ArrowRight" : "ArrowLeft");
      for (let i = 0; i < 4 && !(await card(page, "n01").evaluate((el) => el === document.activeElement)); i++) {
        await page.keyboard.press("ArrowUp");
      }
      await expect(card(page, "n01")).toBeFocused();
      await page.keyboard.press("Space");
      await expect(card(page, "n01")).toHaveAttribute("aria-expanded", "true");
      await expect(card(page, "n05")).toBeVisible();

      await page.keyboard.press("d");
      await expect(page.getByRole("heading", { name: copy.details })).toBeFocused();
      await expect(page.locator(".rj-details-name")).toHaveText("راوٍ أ");
      await page.keyboard.press("Escape");
      await expect(card(page, "n01")).toBeFocused();

      await page.keyboard.press("Enter");
      await expect(card(page, "n01")).toHaveClass(/is-center/);
      await expect(page).toHaveURL(/n=demo%3An01/);
      await page.goBack();
      await expect(card(page, "n06")).toHaveClass(/is-center/);
      await expect(card(page, "n06")).toBeFocused();
      // The branch opened before is still open.
      await expect(card(page, "n05")).toBeVisible();
    });

    test(`${locale}: the list has the same narrators as the map`, async ({ page }) => {
      await page.goto(`/${locale}/rijal?n=demo:n06`);
      await expect(page.locator(".rj-card")).toHaveCount(15);
      const onMap = await page.locator(".rj-card > title").allTextContents();
      await page.getByRole("button", { name: copy.list, exact: true }).click();
      await expect(page.locator(".rj-tree")).toBeVisible();
      const inList = await page.locator(".rj-tree h2, .rj-tree .rj-item-name").allTextContents();
      expect(inList.sort()).toEqual(onMap.sort());
    });

    test(`${locale}: a phone opens the list and does not scroll sideways`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`/${locale}/rijal?n=demo:n06`);
      await expect(page.locator(".rj-tree .rj-item-name")).toHaveCount(10);
      await expect(page.locator(".rj-map")).toHaveCount(0);
      const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(await overflow()).toBeLessThanOrEqual(0);
      await page.getByRole("button", { name: copy.map, exact: true }).click();
      await expect(center(page)).toBeVisible();
      expect(await overflow()).toBeLessThanOrEqual(0);
    });

    test(`${locale}: a connection is a recorded chain, a labelled path, or nothing`, async ({ page }) => {
      await page.goto(`/${locale}/rijal?n=demo:n06&with=demo:n38`);
      await expect(page.locator(".rj-gap")).toContainText("بينهما انقطاع");
      await expect(page.locator(".rj-path")).not.toContainText(copy.notIsnad);

      await page.goto(`/${locale}/rijal?n=demo:n06`);
      await page.getByRole("button", { name: copy.connect }).click();
      await page.keyboard.type("راوٍ سس");
      await expect(page.getByRole("option").first()).toBeVisible();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/with=/);
      await expect(page.locator(".rj-path")).toContainText(copy.missing);

      await page.goto(`/${locale}/rijal?n=demo:n39&with=demo:n06`);
      await expect(page.locator(".rj-path")).toContainText(copy.notIsnad);
      await expect(page.locator(".rj-chain li")).toHaveCount(4);
    });
  }

  test("two critics keep their own words and sources", async ({ page }) => {
    await page.goto("/ar/rijal?n=demo:n06");
    const critics = page.locator(".rj-critic");
    await expect(critics).toHaveCount(3);
    await expect(critics.nth(0)).toContainText("مصدر تجريبي ١");
    await expect(critics.nth(1)).toContainText("مصدر تجريبي ٢");
  });

  test("grouping by class changes with the scheme, and the full list pages and adds", async ({ page }) => {
    await page.goto("/en/rijal?n=demo:n06");
    await page.locator(".rj-scheme select").selectOption({ label: "تقسيم تجريبي ب" });
    await expect(page.locator(".rj-band").first()).toBeVisible();
    await expect(page).toHaveURL(/scheme=demo%3Ab/);
    await page.locator(".rj-more").first().click();
    const add = page.getByRole("button", { name: /Add to the map/ });
    await expect(add.first()).toBeVisible();
    const before = await page.locator(".rj-card").count();
    await add.first().click();
    await expect(page.locator(".rj-card")).toHaveCount(before + 1);
  });

  test("opening a branch while the next centre loads does not carry the old map over", async ({ page }) => {
    await page.goto("/en/rijal?n=demo:n06");
    await expect(page.locator(".rj-card")).toHaveCount(15);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(/api\/rijal\/ego\?id=demo%3An01&limit/, async (route) => {
      await held;
      await route.continue();
    });
    await card(page, "n01").focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/n=demo%3An01/);
    await card(page, "n02").focus();
    await page.keyboard.press("Space");
    // Long enough for a branch to have come back, had one been asked for.
    await page.waitForTimeout(300);
    release();
    await expect(card(page, "n01")).toHaveClass(/is-center/);
  });

  test("the keyboard keeps its place when a control goes away", async ({ page }) => {
    await page.goto("/en/rijal?n=demo:n06");
    const connect = page.getByRole("button", { name: COPY.en.connect });
    await connect.click();
    await page.keyboard.press("Escape");
    await expect(connect).toBeFocused();
    await connect.click();
    await page.keyboard.type("راوٍ سس");
    await expect(page.getByRole("option").first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.locator(".rj-path")).toBeFocused();
    await page.locator(".rj-path").getByRole("button", { name: "Close" }).click();
    await expect(connect).toBeFocused();

    await page.locator(".rj-more").first().click();
    const add = page.getByRole("button", { name: /Add to the map/ }).first();
    await add.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(":focus")).toHaveText("On the map");
  });

  test("the chosen search result stays in view", async ({ page }) => {
    await page.goto("/ar/rijal");
    await page.getByRole("combobox").fill("راو");
    await expect(page.getByRole("option")).toHaveCount(20);
    for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowDown");
    await expect(page.locator('[role="option"][aria-selected="true"]')).toBeInViewport({ ratio: 0.9 });
  });

  test("a synthetic dataset always says so", async ({ page }) => {
    await page.goto("/ar/rijal");
    await expect(page.getByText("بيانات تجريبية مصطنعة، لا تمثل رواة حقيقيين")).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.locator("body")).not.toContainText(HUB);
  });
});
