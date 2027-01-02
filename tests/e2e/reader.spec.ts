import { expect, test, type Page } from "@playwright/test";
import { blockPaidSearch, expectParams, param, skipWelcome } from "./shell-helpers";

/** Reading the Quran: running text on every screen; a wide one opens an ayah's words on a press. */

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

const scroller = (page: Page) => page.getByTestId("surah-scroll");
const heading = (page: Page) => page.locator("main h2").first();

/** A point in the middle of a word (numbered from 1), as the reader sees it. */
async function wordPoint(page: Page, ayah: number, position: number) {
  return page.locator(`[data-ayah="${ayah}"]`).evaluate((element, wanted) => {
    const node = element.firstChild!;
    const words = node.textContent!.split(" ");
    const start = words.slice(0, wanted - 1).join(" ").length + (wanted > 1 ? 1 : 0);
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + words[wanted - 1].length);
    const box = range.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }, position);
}

/** The words of an ayah as the page holds them. */
const wordsOf = async (page: Page, ayah: number) =>
  (await page.locator(`[data-ayah="${ayah}"]`).textContent())!.trim().split(" ");

async function swipe(page: Page, by: number) {
  await page.mouse.move(195, 500);
  await page.mouse.wheel(0, by);
}

async function openReader(page: Page, path: string) {
  await skipWelcome(page);
  await blockPaidSearch(page);
  await page.goto(path);
  await expect(page.getByTestId("surah-text")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test.describe("on a phone", () => {
  test.use(PHONE);

  test("opens the surah at the linked ayah and stays there", async ({ page }) => {
    await openReader(page, "/ar?viz=dependency-tree&surah=2&ayah=255");
    await expect(page.locator("[data-ayah]")).toHaveCount(286);
    const offset = async () => {
      const view = (await scroller(page).boundingBox())!;
      const ayah = await page.locator('[data-ayah="255"]').evaluate((el) => el.getBoundingClientRect().top);
      return ayah - view.y;
    };
    await expect.poll(offset).toBeLessThan(60);
    await page.waitForTimeout(2500);
    expect(await offset()).toBeGreaterThanOrEqual(0);
    expect(await offset()).toBeLessThan(60);
    await expect(heading(page)).toContainText("255");
    await expectParams(page, { surah: "2", ayah: "255" });
  });

  test("scrolling names the ayah in the address, adds no history and is remembered", async ({ page }) => {
    await openReader(page, "/ar?viz=dependency-tree&surah=2");
    await page.waitForTimeout(1200);
    const before = await page.evaluate(() => history.length);
    expect(await page.evaluate(() => localStorage.getItem("quran-corpus-last-read"))).toBeNull();
    for (let i = 0; i < 5; i++) {
      await swipe(page, 900);
      await page.waitForTimeout(100);
    }
    await expect.poll(() => Number(param(page, "ayah"))).toBeGreaterThan(20);
    const top = await scroller(page).evaluate((el) => el.scrollTop);
    await page.waitForTimeout(1200);
    // Writing the address must not pull the text back to the ayah's start.
    expect(await scroller(page).evaluate((el) => el.scrollTop)).toBe(top);
    expect(await page.evaluate(() => history.length)).toBe(before);
    const ayah = Number(param(page, "ayah"));
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("quran-corpus-last-read")!))).toEqual({ surah: 2, ayah });
    await expect(heading(page)).toContainText(String(ayah));
  });

  test("the end of the surah is its last ayah, and leads to the next surah", async ({ page }) => {
    await openReader(page, "/en?viz=dependency-tree&surah=18");
    await page.waitForTimeout(1000);
    await scroller(page).focus();
    await page.keyboard.press("End");
    await expect.poll(() => param(page, "ayah")).toBe("110");
    await page.getByRole("button", { name: "Next surah Maryam" }).tap();
    await expectParams(page, { surah: "19" });
    await expect(page.locator("[data-ayah]")).toHaveCount(98);
    expect(await scroller(page).evaluate((el) => el.scrollTop)).toBe(0);
  });

  test("a tapped word opens its sheet, and the next word is one tap on", async ({ page }) => {
    await openReader(page, "/ar?viz=dependency-tree&surah=1&ayah=2");
    const words = [...(await wordsOf(page, 2)), ...(await wordsOf(page, 3))];
    const point = await wordPoint(page, 2, 3);
    await page.touchscreen.tap(point.x, point.y);
    const sheet = page.getByTestId("word-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet.locator("strong")).toHaveText(words[2]);
    await expect(sheet.locator("dd").nth(1)).toHaveText("ربب");
    await expect(sheet.getByRole("link")).toHaveAttribute("href", /\/ar\/search\?q=.*mode=root/);
    const mark = (await page.getByTestId("reader-word-mark").boundingBox())!;
    expect(point.x).toBeGreaterThan(mark.x);
    expect(point.x).toBeLessThan(mark.x + mark.width);

    await sheet.getByRole("button", { name: "الكلمة التالية" }).tap();
    await expect(sheet.locator("strong")).toHaveText(words[3]);
    await sheet.getByRole("button", { name: "الكلمة التالية" }).tap();
    await expect(sheet.locator("strong")).toHaveText(words[4]);
    await expectParams(page, { ayah: "3" });
    await sheet.getByRole("button", { name: "إغلاق" }).tap();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('[data-ayah-end="3"]')).toBeFocused();
  });

  test("the sheet closes when dragged down, and a word near the edge stays above it", async ({ page }) => {
    await openReader(page, "/ar?viz=dependency-tree&surah=2&ayah=30");
    await page.waitForTimeout(800);
    const target = await page.evaluate(() => {
      const ends = [...document.querySelectorAll<HTMLElement>("[data-ayah-end]")];
      const low = ends.filter((el) => el.getBoundingClientRect().bottom < 740).at(-1)!;
      return low.dataset.ayahEnd!;
    });
    await page.locator(`[data-ayah-end="${target}"]`).tap();
    const sheet = page.getByTestId("word-sheet");
    await page.waitForTimeout(900);
    const box = (await sheet.boundingBox())!;
    const mark = (await page.getByTestId("reader-word-mark").boundingBox())!;
    expect(mark.y + mark.height).toBeLessThan(box.y);

    await page.mouse.move(195, box.y + 12);
    await page.mouse.down();
    await page.mouse.move(195, box.y + 140, { steps: 5 });
    await page.mouse.up();
    await expect(sheet).toHaveCount(0);
  });

  test("shows no sample text for the surah while the corpus loads", async ({ page }) => {
    await skipWelcome(page);
    await page.route(/\/data\/corpus\./, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });
    await page.goto("/en?viz=dependency-tree&surah=1");
    await expect(page.getByText("The words of Al-Fatihah have not loaded yet.")).toBeVisible();
    await expect(page.locator("[data-ayah]")).toHaveCount(0);
    await expect(page.locator("[data-ayah]")).toHaveCount(7);
  });

  test("the basmala opens a surah outside its count, and not At-Tawbah", async ({ page }) => {
    await openReader(page, "/ar?viz=dependency-tree&surah=112");
    await expect(page.getByTestId("reader-basmala")).toBeVisible();
    const basmala = await page.getByTestId("reader-basmala").textContent();
    await expect(page.locator("[data-ayah]")).toHaveCount(4);
    for (const surah of [1, 9]) {
      await page.goto(`/ar?viz=dependency-tree&surah=${surah}`);
      await expect(page.locator('[data-ayah="7"]')).toBeAttached();
      await expect(page.getByTestId("reader-basmala")).toHaveCount(0);
      // The words are those of 1:1, not a copy typed into the page.
      if (surah === 1) expect((await wordsOf(page, 1)).join(" ")).toBe(basmala);
    }
  });

  test("the picker finds a surah by name and an ayah by number", async ({ page }) => {
    await openReader(page, "/ar?viz=dependency-tree&surah=1");
    await heading(page).getByRole("button").tap();
    const picker = page.getByTestId("surah-picker");
    expect(await picker.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
    await picker.getByRole("searchbox").fill("الكهف");
    await picker.getByRole("button", { name: /الكهف/ }).tap();
    await expect(picker).toHaveCount(0);
    await expectParams(page, { surah: "18" });
    await heading(page).getByRole("button").tap();
    await picker.getByRole("searchbox").fill("٢:٢٥٥");
    await page.keyboard.press("Enter");
    await expectParams(page, { surah: "2", ayah: "255" });
    await expect(page.locator('[data-ayah="255"]')).toBeInViewport();
  });

  test("a new text size keeps the place and the next visit", async ({ page }) => {
    await openReader(page, "/en?viz=dependency-tree&surah=2&ayah=142");
    const size = () => page.getByTestId("surah-text").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    const before = await size();
    await page.getByRole("button", { name: "Text size" }).tap();
    await page.getByRole("button", { name: "Larger text" }).tap();
    await page.getByRole("button", { name: "Larger text" }).tap();
    const after = await size();
    expect(after).toBeGreaterThan(before);
    await expect(page.locator('[data-ayah="142"]')).toBeInViewport();
    await page.reload();
    await expect(page.getByTestId("surah-text")).toBeVisible();
    expect(await size()).toBe(after);
  });

  test("shows the text whatever the link says, and its address never names the words", async ({ page }) => {
    await openReader(page, "/ar?viz=dependency-tree&surah=2&ayah=255&view=words");
    await expect(page.getByTestId("ayah-words")).toHaveCount(0);
    await expect(page.locator('[data-ayah="255"]')).toBeInViewport();
    await page.waitForTimeout(800);
    await expectParams(page, { ayah: "255", view: null });
    // A tapped word opens its sheet over the text, as before.
    const point = await wordPoint(page, 255, 1);
    await page.touchscreen.tap(point.x, point.y);
    await expect(page.getByTestId("word-sheet")).toBeVisible();
    await page.waitForTimeout(800);
    await expect(page.getByTestId("surah-text")).toBeVisible();
    await expectParams(page, { view: null });
  });

  test("the text never runs wider than the screen", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("quran-reader-text-size", "5"));
    await openReader(page, "/ar?viz=dependency-tree&surah=2");
    expect(await scroller(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  });
});

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  const shell = (page: Page) => page.locator(".immersive-dashboard");
  const words = (page: Page) => page.getByTestId("ayah-words").locator(".ayah-word");
  const pressed = (page: Page) => page.getByTestId("ayah-words").locator('.ayah-word[aria-pressed="true"]');

  test("opens as running text at the linked ayah, with nothing picked and no panel", async ({ page }) => {
    await openReader(page, `/en?viz=dependency-tree&surah=2&ayah=255&root=${encodeURIComponent("علم")}`);
    await expect(page.locator("[data-ayah]")).toHaveCount(286);
    await expect(page.locator('[data-ayah="255"]')).toBeInViewport();
    await expect(page.getByTestId("reader-lead")).toHaveText("Press an ayah to see its words.");
    await page.waitForTimeout(2000);
    await expect(shell(page)).toHaveAttribute("data-drawer", "closed");
    await expect(page.getByTestId("ayah-words")).toHaveCount(0);
    await expect(page.getByTestId("word-sheet")).toHaveCount(0);
    await expect(page.getByTestId("reader-word-mark")).toHaveCount(0);
    await expectParams(page, { surah: "2", ayah: "255" });
  });

  test("a press on an ayah shows its words, a press on a word picks it, Escape steps back", async ({ page }) => {
    await openReader(page, "/en?viz=dependency-tree&surah=2&ayah=255");
    const point = await wordPoint(page, 255, 3);
    await page.mouse.click(point.x, point.y);
    await expect(words(page)).toHaveCount(50);
    await expect(pressed(page)).toHaveCount(0);
    await expect(shell(page)).toHaveAttribute("data-drawer", "closed");

    await words(page).nth(2).click();
    await expect(pressed(page)).toHaveCount(1);
    await expect(shell(page)).toHaveAttribute("data-drawer", "open");
    await expect(page.getByTestId("reader-all-of-word")).toHaveAttribute("href", /\/en\/search\?q=/);

    // One thing per press: the word, then the ayah's words.
    await page.keyboard.press("Escape");
    await expect(pressed(page)).toHaveCount(0);
    await expect(words(page)).toHaveCount(50);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("surah-text")).toBeVisible();
    await expect(page.locator('[data-ayah="255"]')).toBeInViewport();
  });

  test("the words and the running text, and from ayah to ayah", async ({ page }) => {
    await openReader(page, "/en?viz=dependency-tree&surah=2&ayah=255");
    await page.getByRole("button", { name: "Word by word" }).click();
    await expect(words(page)).toHaveCount(50);
    await page.getByRole("button", { name: "Next ayah" }).click();
    await expectParams(page, { ayah: "256" });
    await page.getByRole("button", { name: "Reading text" }).click();
    await expect(page.locator('[data-ayah="256"]')).toBeInViewport();
  });

  test("Back returns to the surah left, as text", async ({ page }) => {
    await openReader(page, "/en?viz=dependency-tree&surah=2&ayah=255");
    await page.waitForTimeout(600);
    await heading(page).getByRole("button").click();
    await page.getByTestId("surah-picker").getByRole("searchbox").fill("18:10");
    await page.keyboard.press("Enter");
    await expectParams(page, { surah: "18", ayah: "10" });
    await expect(page.locator("[data-ayah]")).toHaveCount(110);
    await page.locator('[data-ayah-end="10"]').click();
    await expect(page.getByTestId("ayah-words")).toBeVisible();
    await page.waitForTimeout(600);
    // First out of the ayah's words, then out of the surah.
    await page.goBack();
    await expectParams(page, { surah: "18", ayah: "10", view: null });
    await expect(page.locator("[data-ayah]")).toHaveCount(110);
    await page.goBack();
    await expectParams(page, { surah: "2" });
    await expect(page.locator("[data-ayah]")).toHaveCount(286);
    await expect(shell(page)).toHaveAttribute("data-drawer", "closed");
  });

  const entries = (page: Page) => page.evaluate(() => history.length);
  const stops = (page: Page) => page.locator(".thread-stop");

  test("Back steps from an ayah's words to the text at that ayah, Forward returns, and a reload keeps the words", async ({ page }) => {
    await openReader(page, "/en?viz=dependency-tree&surah=2&ayah=255");
    await page.waitForTimeout(600);
    const before = await entries(page);
    const point = await wordPoint(page, 255, 3);
    await page.mouse.click(point.x, point.y);
    await expect(words(page)).toHaveCount(50);
    await expectParams(page, { ayah: "255", view: "words" });
    expect(await entries(page)).toBe(before + 1);
    await expect(stops(page)).toHaveText(["Reading text · Al-Baqarah 255", "Word by word · Al-Baqarah 255"]);

    // From ayah to ayah inside the words is the same entry.
    await page.getByRole("button", { name: "Next ayah" }).click();
    await page.getByRole("button", { name: "Next ayah" }).click();
    await expectParams(page, { ayah: "257", view: "words" });
    await page.waitForTimeout(500);
    expect(await entries(page)).toBe(before + 1);

    await page.goBack();
    await expect(page.getByTestId("surah-text")).toBeVisible();
    await expect(page.getByTestId("ayah-words")).toHaveCount(0);
    await expect(page.locator('[data-ayah="257"]')).toBeInViewport();
    await expectParams(page, { ayah: "257", view: null });
    await expect(shell(page)).toHaveAttribute("data-drawer", "closed");
    await expect(stops(page).and(page.locator('[aria-current="step"]'))).toHaveText("Reading text · Al-Baqarah 257");
    await page.waitForTimeout(600);
    expect(await entries(page)).toBe(before + 1);

    await page.goForward();
    await expect(page.getByTestId("ayah-words")).toBeVisible();
    await expect(page.getByRole("heading", { level: 2 }).first()).toContainText("257");
    await expectParams(page, { ayah: "257", view: "words" });
    await expect(stops(page).and(page.locator('[aria-current="step"]'))).toHaveText("Word by word · Al-Baqarah 257");

    await page.reload();
    await expect(page.getByTestId("ayah-words")).toBeVisible();
    await expect(pressed(page)).toHaveCount(0);
    await page.waitForTimeout(800);
    await expectParams(page, { ayah: "257", view: "words" });
    await expect(shell(page)).toHaveAttribute("data-drawer", "closed");
    await page.goBack();
    await expect(page.getByTestId("surah-text")).toBeVisible();
    await expect(page.locator('[data-ayah="257"]')).toBeInViewport();
    await expectParams(page, { ayah: "257", view: null });
  });

  test("Escape and the view switch each add an entry, which Back undoes", async ({ page }) => {
    await openReader(page, "/en?viz=dependency-tree&surah=2&ayah=255");
    await page.waitForTimeout(600);
    const before = await entries(page);
    await page.getByRole("button", { name: "Word by word" }).click();
    await expectParams(page, { view: "words" });
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("surah-text")).toBeVisible();
    await expectParams(page, { ayah: "255", view: null });
    await page.getByRole("button", { name: "Word by word", exact: true }).click();
    await expectParams(page, { view: "words" });
    await page.getByRole("button", { name: "Reading text", exact: true }).click();
    await expectParams(page, { view: null });
    expect(await entries(page)).toBe(before + 4);

    for (const shown of ["ayah-words", "surah-text", "ayah-words", "surah-text"]) {
      await page.goBack();
      await expect(page.getByTestId(shown)).toBeVisible();
      await expectParams(page, { ayah: "255", view: shown === "ayah-words" ? "words" : null });
    }
    await page.goForward();
    await expect(page.getByTestId("ayah-words")).toBeVisible();
    await expect(stops(page)).toHaveCount(5);
    // A walk along the trail is the same walk.
    await stops(page).first().click();
    await expect(page.getByTestId("surah-text")).toBeVisible();
    await expectParams(page, { view: null });
    await expect(stops(page).and(page.locator('[aria-current="step"]'))).toHaveAttribute("data-testid", "thread-stop-0");
  });

  test("Back from a picked word returns to the text, and Forward shows the ayah's words without it", async ({ page }) => {
    await openReader(page, "/en?viz=dependency-tree&surah=2&ayah=255");
    await page.waitForTimeout(600);
    const before = await entries(page);
    const point = await wordPoint(page, 255, 3);
    await page.mouse.click(point.x, point.y);
    await expectParams(page, { view: "words" });
    // Picking a word in the reader chooses no root, so it is no entry of its own, as before.
    await words(page).nth(6).click();
    await expect(pressed(page)).toHaveCount(1);
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(600);
    expect(await entries(page)).toBe(before + 1);

    await page.goBack();
    await expect(page.getByTestId("surah-text")).toBeVisible();
    await expect(page.locator('[data-ayah="255"]')).toBeInViewport();
    await expectParams(page, { ayah: "255", view: null });
    await page.goForward();
    await expect(words(page)).toHaveCount(50);
    await expect(pressed(page)).toHaveCount(0);
    await expectParams(page, { ayah: "255", view: "words" });
    // Escape still lets go of one thing per press: here, the words.
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("surah-text")).toBeVisible();
  });

  test("turning a tablet upright shows the text without adding an entry, and Back still works", async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await openReader(page, "/en?viz=dependency-tree&surah=112&ayah=2");
    await page.waitForTimeout(600);
    await page.locator('[data-ayah-end="3"]').click();
    await expectParams(page, { ayah: "3", view: "words" });
    const before = await entries(page);
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect(page.getByTestId("surah-text")).toBeVisible();
    await expectParams(page, { ayah: "3", view: null });
    await page.waitForTimeout(500);
    expect(await entries(page)).toBe(before);
  });

  test("a quick press and Back, before the address was written, goes where Back went and stays", async ({ page }) => {
    await skipWelcome(page);
    await blockPaidSearch(page);
    await page.goto("/en?viz=radial-sura&surah=112&ayah=2");
    await page.waitForTimeout(1500);
    await page.getByTestId("thread-step-ayahRead").click();
    await expect(page.getByTestId("surah-text")).toBeVisible();
    await expectParams(page, { viz: "dependency-tree", ayah: "2", view: null });
    const before = await entries(page);

    // Press and Back within the 300 ms the address waits: there is no entry for the words yet.
    await page.locator('[data-ayah-end="3"]').click();
    await expect(page.getByTestId("ayah-words")).toBeVisible();
    await page.goBack();
    await expectParams(page, { viz: "radial-sura", ayah: "2", view: null });
    await expect(page.locator("canvas.radial-sura-map")).toBeVisible();
    await page.waitForTimeout(800);
    await expectParams(page, { viz: "radial-sura", view: null });
    expect(await entries(page)).toBe(before);

    // Nothing is stuck: Forward is the text, and the words open and close as before.
    await page.goForward();
    await expect(page.getByTestId("surah-text")).toBeVisible();
    await expectParams(page, { viz: "dependency-tree", view: null });
    await page.locator('[data-ayah-end="3"]').click();
    await expectParams(page, { ayah: "3", view: "words" });
    await page.goBack();
    await expect(page.getByTestId("surah-text")).toBeVisible();
    await expectParams(page, { viz: "dependency-tree", ayah: "3", view: null });
    await page.goBack();
    await expect(page.locator("canvas.radial-sura-map")).toBeVisible();
  });

  test("the address says which: a link to the words opens them, older links open as they did", async ({ page }) => {
    await openReader(page, "/en?viz=dependency-tree&surah=2&ayah=255");
    await page.waitForTimeout(800);
    await expectParams(page, { ayah: "255", view: null });

    // A shared link to an ayah's words.
    await page.goto("/ar?viz=dependency-tree&surah=2&ayah=255&view=words");
    await expect(words(page)).toHaveCount(50);
    await expect(pressed(page)).toHaveCount(0);
    await page.waitForTimeout(800);
    await expectParams(page, { ayah: "255", view: "words" });
    await expect(shell(page)).toHaveAttribute("data-drawer", "closed");

    // A link that names a word opens the words with it picked, and now says so.
    await page.goto("/en?viz=dependency-tree&token=2:255:3");
    await expect(pressed(page)).toHaveCount(1);
    await page.waitForTimeout(800);
    await expectParams(page, { token: "2:255:3", view: "words" });

    // A value it does not know is not one.
    await page.goto("/en?viz=dependency-tree&surah=2&ayah=255&view=tree");
    await expect(page.getByTestId("surah-text")).toBeVisible();
    await expect(page.locator('[data-ayah="255"]')).toBeInViewport();
    await page.waitForTimeout(800);
    await expectParams(page, { ayah: "255", view: null });

    // It belongs to the reader alone.
    await page.goto("/en?viz=radial-sura&surah=112&view=words");
    await expect(page.locator("canvas.radial-sura-map")).toBeVisible();
    await page.waitForTimeout(1200);
    await expectParams(page, { viz: "radial-sura", view: null });

    // An embed starts on the words and writes nothing.
    await page.goto("/embed/dependency-tree?surah=112");
    await expect(page.getByTestId("ayah-words")).toBeVisible();
    await page.waitForTimeout(800);
    expect(new URL(page.url()).search).toBe("?surah=112");
  });

  test("the keyboard walks the ayahs, opens their words and picks one", async ({ page }) => {
    await openReader(page, "/en?viz=dependency-tree&surah=112");
    await page.locator('[data-ayah-end="1"]').focus();
    await expect(page.locator('[data-ayah-end][tabindex="0"]')).toHaveCount(1);
    await page.keyboard.press("ArrowDown");
    await expect(page.locator('[data-ayah-end="2"]')).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("ayah-words")).toBeFocused();
    await expect(pressed(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-ayah-end="2"]')).toBeFocused();
    // That Escape closed the words and nothing else.
    await expectParams(page, { ayah: "2" });

    await page.keyboard.press("Enter");
    await expect(page.getByTestId("ayah-words")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(words(page).first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(pressed(page)).toHaveCount(1);
    await expect(shell(page)).toHaveAttribute("data-drawer", "open");
  });

  test("words of the selected root are marked in the text", async ({ page }) => {
    await openReader(page, `/en?viz=dependency-tree&surah=1&root=${encodeURIComponent("رحم")}`);
    await expect(page.locator("[data-ayah] mark")).toHaveCount(4);
  });
});
