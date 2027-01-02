import { expect, test, type Page } from "@playwright/test";

// Same gate as rijal.spec.ts: these pages exist only when the data mode is on.
test.skip(process.env.RIJAL_DATA_MODE !== "fixture", "Needs a server started with RIJAL_DATA_MODE=fixture");
test.use({ contextOptions: { reducedMotion: "reduce" } });

const main = ".jr-row .jr-main";
const setOut = (page: Page, name = "Set out") => page.getByRole("button", { name }).click({ timeout: 20_000 });

test("a journey can be travelled, its people met and remembered", async ({ page }) => {
  await page.goto("/en/rijal/journey");
  await expect(page.getByRole("heading", { name: "Invented Traveller" })).toBeVisible();
  await setOut(page);

  for (const [at, name] of [[1, "First Person"], [2, "Second Person"], [3, "Third Person"]] as const) {
    await expect(page.getByRole("heading", { name: `Stop ${at}` })).toBeVisible();
    // Whose life it is stays in sight, and an age is only given where the years allow it.
    await expect(page.locator(".jr-who-name")).toContainText("Invented Traveller");
    if (at === 2) await expect(page.locator(".jr-who-name")).toContainText("aged 30 or less");
    if (at === 3) await expect(page.locator(".jr-who-name")).toContainText("aged about 55");
    await page.locator(".jr-person", { hasText: name }).click();
    await expect(page.getByText(`New card · ${at} of 3`)).toBeVisible();
    await page.getByRole("button", { name: /^Back to Town/ }).click();
    if (at < 3) await page.locator(main).click();
  }

  await page.locator(".jr-who-mark").click();
  const picture = page.getByRole("dialog", { name: "The full picture" });
  await expect(picture.locator(".jg-album button")).toHaveCount(3);
  await picture.getByRole("button", { name: "Test your memory" }).click();
  await expect(picture).toBeHidden();
  await page.locator(".jg-choices button").first().click();
  await expect(page.locator(".jg-verdict")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: "Continue from Town C" })).toBeVisible({ timeout: 20_000 });
});

test("the name opens in place, and Escape closes it", async ({ page }) => {
  await page.goto("/en/rijal/journey");
  await setOut(page);
  const name = page.locator(".jr-who-name");
  await name.click();
  await expect(name).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".jr-who-more")).toContainText("Stop 1 of 3");
  await page.keyboard.press("Escape");
  await expect(page.locator(".jr-who-more")).toBeHidden();
  await expect(name).toBeFocused();
});

test("someone found in a town opens their own journey, and there is a way back", async ({ page }) => {
  await page.goto("/en/rijal/journey");
  await setOut(page);
  await page.getByRole("button", { name: /^Dive in/ }).click();
  // She is not alive yet in the year he is born: the town has to be moved on.
  await page.locator(".dv-scrub").focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("PageUp");
  await page.locator(".dv-list li", { hasText: "Second Traveller" }).getByRole("button").first().click();
  await page.locator(".dv-travel").click();
  await expect(page).toHaveURL(/who=fx-second/);
  await setOut(page);
  // No title was written for this life: the kind and the place make it, and the source's words are the text.
  await expect(page.getByRole("heading", { name: "Study in Town A" })).toBeVisible();
  await expect(page.locator(".jr-large blockquote")).toBeVisible();
  await page.locator(main).click();
  await expect(page.locator(".jr-how")).toContainText("On foot");

  await page.locator(".jr-who-name").click();
  await page.getByRole("button", { name: "Back to the journey of Invented Traveller" }).click();
  await expect(page.getByRole("heading", { name: "Stop 1" })).toBeVisible({ timeout: 20_000 });
});

test("a person can be searched for and chosen", async ({ page }) => {
  await page.goto("/ar/rijal/journey?choose=1");
  const chooser = page.getByRole("dialog", { name: "مع من تسافر؟" });
  await expect(chooser.locator(".jr-pick")).toHaveCount(4);
  await chooser.getByRole("searchbox").fill("مُسافرة ثانية");
  await expect(chooser.locator(".jr-pick")).toHaveCount(1);
  await chooser.locator(".jr-pick").click();
  await expect(page).toHaveURL(/who=fx-second/);
  await expect(page.getByRole("heading", { name: "مسافرة ثانية" })).toBeVisible();
});

test("an unknown person leads to the choice", async ({ page }) => {
  await page.goto("/en/rijal/journey?who=nobody");
  await expect(page.getByRole("dialog", { name: "Who will you travel with?" })).toContainText("There is no journey at this address");
});

test("the words and the journey stay when the land cannot be drawn", async ({ page }) => {
  await page.route("**/rijal/world/height.*", (route) => route.abort());
  await page.goto("/ar/rijal/journey");
  await expect(page.locator(".jr")).toHaveAttribute("dir", "rtl");
  await setOut(page, "ابدأ الرحلة");
  await expect(page.getByRole("heading", { name: "محطة 1" })).toBeVisible();
  await page.locator(main).click();
  await expect(page.getByRole("heading", { name: "محطة 2" })).toBeVisible();
});

test("on a telephone held sideways everything can be reached", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/en/rijal/journey");
  await setOut(page);
  await page.locator(main).scrollIntoViewIfNeeded();
  await expect(page.locator(main)).toBeInViewport({ ratio: 0.9 });
  await page.locator(".jr-person").first().click();
  await expect(page.getByText("New card · 1 of 3")).toBeVisible();
});

for (const [lang, go, whole, other] of [["en", "Set out", "See the whole journey", "Choose someone else"], ["ar", "ابدأ الرحلة", "شاهد الرحلة كلها", "اختر شخصًا آخر"]] as const) {
  test(`on a telephone held sideways the end of the journey is seen without scrolling (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto(`/${lang}/rijal/journey`);
    await setOut(page, go);
    await page.locator(main).click();
    await expect(page.locator(".jr-row .jr-side")).toHaveCount(0);
    await page.locator(main).click();
    for (const [width, height] of [[844, 390], [740, 360], [667, 375], [640, 360], [776, 309], [640, 280]]) {
      await page.setViewportSize({ width, height });
      for (const name of [whole, other]) {
        const button = page.locator(".tl-plate").getByRole("button", { name });
        await expect(button).toBeInViewport({ ratio: 1 });
        expect(await button.evaluate((e) => e.scrollWidth <= e.clientWidth + 1 && e.clientHeight >= 42)).toBe(true);
      }
    }
  });
}

test("on a telephone held sideways a long name does not lie over the years, and can be read whole", async ({ page }) => {
  const long = "Abu Abd Allah Muhammad ibn Ismail ibn Ibrahim ibn al-Mughira al-Jufi al-Bukhari";
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/en/rijal/journey");
  await setOut(page);
  const word = page.locator(".jr-who-name b > span");
  await word.evaluate((e, to) => { e.firstChild!.nodeValue = to; }, long);
  for (const [width, height] of [[844, 390], [740, 360], [667, 375], [640, 360], [776, 309], [640, 280]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => document.querySelector(".jr-top")!.getBoundingClientRect().bottom <= document.querySelector(".tl")!.getBoundingClientRect().top)).toBe(true);
  }
  // The name was cut, so what opens begins with the whole of it.
  await page.locator(".jr-who-name").click();
  await expect(page.locator(".jr-who-more > :first-child")).toHaveText("Invented Traveller");
  await expect(page.locator(".jr-who-more")).toBeInViewport({ ratio: 1 });
});

test("starting over asks first", async ({ page }) => {
  await page.goto("/en/rijal/journey");
  await setOut(page);
  await page.locator(main).click();
  await expect(page.getByRole("heading", { name: "Stop 2" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Start over" }).click({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: /^Press again/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue from Town B" })).toBeVisible();
});

test("events stand over their own years before anything is moved", async ({ page }) => {
  await page.goto("/en/rijal/journey?at=1");
  await expect(page.locator(".tl-mark").first()).toBeAttached({ timeout: 20_000 });
  // The dial is one drawing; the buttons over it, for keys and readers, must be turned to the same year.
  const turns = () => page.evaluate(() => [document.querySelector<HTMLElement>(".tl-dial")!.dataset.turn ?? "", document.querySelector<HTMLElement>(".tl-above")!.style.transform]);
  await expect.poll(async () => { const [dial, events] = await turns(); return dial !== "" && Number(dial) !== 0 && events === `rotate(${dial}rad)`; }).toBe(true);
});

test("the page stays out of search engines", async ({ page }) => {
  await page.goto("/en/rijal/journey");
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
});

test("where movement is not wanted the dive keeps the paper town, and nothing of the real one is fetched", async ({ page }) => {
  // The travel map has its broken ground from the same folder (loadClose in earth.ts): those two files, and no others.
  const ofTheMap = /\/rijal\/real\/rock(-n)?\.webp$/;
  const asked: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/rijal/real/")) asked.push(r.url()); });
  await page.goto("/en/rijal/journey");
  await setOut(page);
  await page.getByRole("button", { name: /^Dive in/ }).click();
  await expect(page.locator(".dv-scrub")).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(page.locator(".jr-stand")).toHaveCount(0);
  expect(asked.filter((url) => !ofTheMap.test(url))).toEqual([]);
});

test.describe("with movement", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });
  test("the real town comes, is stood in, and is let go; without a graphics card the paper one stays", async ({ page }) => {
    const wrong: string[] = [];
    page.on("pageerror", (e) => wrong.push(String(e)));
    const asked: string[] = [];
    page.on("request", (r) => { if (r.url().includes("/rijal/real/")) asked.push(r.url()); });
    await page.goto("/en/rijal/journey");
    await setOut(page);
    const dive = page.getByRole("button", { name: /^Dive in/ });
    await dive.click();
    await expect(page.locator(".dv-scrub")).toBeVisible();
    const down = page.getByRole("button", { name: "Down to the ground" });
    const came = await down.waitFor({ timeout: 25_000 }).then(() => true, () => false);
    if (came) {
      await down.click();
      const up = page.getByRole("button", { name: "Back above the town" });
      await expect(up).toBeVisible();
      await up.click();
      await expect(down).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(dive).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(".jr-real")).toHaveCount(0, { timeout: 10_000 });
    // A town that was just left is still there, and nothing is asked for again. What the
    // ground needs may still be on its way for the first time when one leaves it at once.
    if (came) {
      expect(asked.length).toBeGreaterThan(0);
      await dive.click();
      await expect(down).toBeVisible({ timeout: 10_000 });
      expect(asked.filter((url, i) => asked.indexOf(url) !== i)).toEqual([]);
    }
    expect(wrong).toEqual([]);
  });
});
