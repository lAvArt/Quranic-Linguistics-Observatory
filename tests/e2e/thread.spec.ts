import { expect, test, type Page } from "@playwright/test";
import { VIZ_CATALOG } from "../../lib/config/vizCatalog";
import { corpusReady, expectParams, skipWelcome } from "./shell-helpers";

/**
 * The thread: pressing a thing offers a few next steps, a step opens the next
 * view on that same thing, and the trail of stops agrees with the browser's
 * Back and Forward. On a desk and on a phone.
 */

const ALM = "علم";

/** What each view offers for the thing its link names. `null`: nothing is held, the hint shows. */
const OFFERS: [link: string, thing: string | null, steps: string[]][] = [
  ["viz=radial-sura&surah=2", null, []],
  [`viz=radial-sura&surah=2&root=${ALM}`, `Root ${ALM}`, ["rootEverywhere", "rootCompanions", "rootForms"]],
  ["viz=radial-sura&surah=2&ayah=255", "Ayah 2:255", ["ayahRead", "surahRoots"]],
  ["viz=root-network&surah=2", null, []],
  [`viz=root-network&surah=2&root=${ALM}`, `Root ${ALM}`, ["rootInSurah", "rootEverywhere", "rootCompanions"]],
  ["viz=dependency-tree&surah=2&ayah=255", "Ayah 2:255", ["ayahInSurah", "surahRoots"]],
  ["viz=corpus-architecture", null, []],
  [`viz=corpus-architecture&root=${ALM}`, `Root ${ALM}`, ["rootCompanions", "rootForms", "rootInSurah"]],
  ["viz=collocation-network", null, []],
  [`viz=collocation-network&root=${ALM}`, `Root ${ALM}`, ["rootEverywhere", "rootForms", "rootInSurah"]],
  ["viz=sankey-flow&surah=2", null, []],
  [`viz=sankey-flow&root=${ALM}`, `Root ${ALM}`, ["rootEverywhere", "rootCompanions", "rootInSurah"]],
  ["viz=surah-distribution", null, []],
  [`viz=surah-distribution&root=${ALM}`, `Root ${ALM}`, ["rootEverywhere", "rootCompanions", "rootForms"]],
  ["viz=concordance-rings", null, []],
  [`viz=concordance-rings&root=${ALM}`, `Root ${ALM}`, ["rootEverywhere", "rootCompanions", "rootForms"]],
  ["viz=knowledge-graph", null, []],
  [`viz=knowledge-graph&root=${ALM}`, `Root ${ALM}`, ["rootEverywhere", "rootCompanions", "rootForms"]],
];

const offered = (page: Page) =>
  page.locator(".thread .thread-step").evaluateAll((buttons) => buttons.map((button) => button.getAttribute("data-testid")!.replace("thread-step-", "")));

const stops = (page: Page) => page.locator(".thread-stop");
const here = (page: Page) => page.locator('.thread-stop[aria-current="step"]');

async function open(page: Page, link: string) {
  await page.goto(`/en?${link}`);
  await corpusReady(page);
}

const SCREENS = [
  ["a desk", { viewport: { width: 1440, height: 900 } }],
  ["a phone", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
] as const;

for (const [screen, options] of SCREENS) {
  test.describe(`the thread on ${screen}`, () => {
    test.use(options);
    test.beforeEach(async ({ page }) => {
      await skipWelcome(page);
    });

    test("every view is covered by the table of offers", () => {
      const covered = new Set(OFFERS.map(([link]) => new URLSearchParams(link).get("viz")));
      expect(VIZ_CATALOG.map((entry) => entry.mode).filter((mode) => !covered.has(mode))).toEqual([]);
    });

    test("each view offers its steps: few, in plain words, and never the view one is in", async ({ page }) => {
      test.setTimeout(240_000);
      const modeOf = Object.fromEntries(
        (["rootEverywhere:corpus-architecture", "rootCompanions:collocation-network", "rootForms:sankey-flow", "rootInSurah:radial-sura", "ayahRead:dependency-tree",
          "ayahInSurah:radial-sura", "surahRing:radial-sura", "surahRoots:root-network", "surahFirstAyah:dependency-tree"]).map((pair) => pair.split(":")),
      );
      for (const [link, thing, steps] of OFFERS) {
        await open(page, link);
        if (thing === null) {
          // At rest the line says what the picture is and what to press.
          await expect(page.locator(".thread-hint"), link).not.toBeEmpty();
          await expect(page.locator(".thread .thread-step"), link).toHaveCount(0);
          continue;
        }
        await expect(page.getByTestId("thread-thing"), link).toHaveText(thing);
        await expect.poll(() => offered(page), { message: link }).toEqual(steps);
        const view = new URLSearchParams(link).get("viz");
        for (const step of steps) expect(modeOf[step], `${link}: ${step}`).not.toBe(view);
        expect(steps.length).toBeLessThanOrEqual(3);
      }
    });

    test("a press selects as before, brings its steps, and they do not cover what was pressed", async ({ page }) => {
      await open(page, "viz=root-network&surah=36");
      const root = page.locator(".rf-group").nth(3);
      await root.click();
      await expect.poll(() => new URL(page.url()).searchParams.get("root")).not.toBeNull();
      await expect(page.getByTestId("thread-thing")).toContainText("Root");
      await expect.poll(() => offered(page)).toEqual(["rootInSurah", "rootEverywhere", "rootCompanions"]);
      const chosen = (await page.locator(".rf-group.is-selected").first().boundingBox())!;
      for (const step of await page.locator(".thread .thread-step").all()) {
        const box = (await step.boundingBox())!;
        const apart = box.x + box.width <= chosen.x || chosen.x + chosen.width <= box.x || box.y + box.height <= chosen.y || chosen.y + chosen.height <= box.y;
        expect(apart).toBe(true);
      }
    });

    test("a walk of four stops, back along the trail, and Back and Forward agree with it", async ({ page }) => {
      test.setTimeout(120_000);
      await open(page, "viz=radial-sura&surah=36&ayah=1");
      await expect(stops(page)).toHaveCount(0);
      await expect(page.getByTestId("thread-thing")).toHaveText("Ayah 36:1");
      // The shell writes its own state to the address first; a change made in
      // that instant joins that write and makes no entry (any chart click does the same).
      await page.waitForTimeout(800);

      await page.getByTestId("thread-step-surahRoots").click();
      await expectParams(page, { viz: "root-network", surah: "36", root: null });
      await expect(stops(page)).toHaveCount(2);

      await page.locator(".rf-group").nth(3).click();
      await expect.poll(() => new URL(page.url()).searchParams.get("root")).not.toBeNull();
      const root = new URL(page.url()).searchParams.get("root")!;
      await expect(stops(page)).toHaveCount(3);

      await page.getByTestId("thread-step-rootCompanions").click();
      await expectParams(page, { viz: "collocation-network", root });
      await expect(page.getByTestId("thread-thing")).toHaveText(`Root ${root}`);
      await expect(stops(page)).toHaveCount(4);

      await page.getByTestId("thread-step-rootEverywhere").click();
      await expectParams(page, { viz: "corpus-architecture", root });
      await expect(stops(page)).toHaveCount(5);
      await expect(here(page)).toHaveAttribute("data-testid", "thread-stop-4");
      // Each stop says which view it was and what it was opened on.
      await expect(stops(page).nth(3)).toContainText(root);
      await expect(stops(page).nth(0)).toContainText("Ya-Sin");

      // Back along the trail: the stop comes back with its own selection.
      await page.getByTestId("thread-stop-1").click();
      await expectParams(page, { viz: "root-network", surah: "36", root: null });
      await expect(here(page)).toHaveAttribute("data-testid", "thread-stop-1");
      await expect(stops(page)).toHaveCount(5);

      // The browser's own buttons move along the same trail.
      await page.goBack();
      await expectParams(page, { viz: "radial-sura", surah: "36", ayah: "1", root: null });
      await expect(here(page)).toHaveAttribute("data-testid", "thread-stop-0");
      await page.goForward();
      await page.goForward();
      await expectParams(page, { viz: "root-network", root });
      await expect(here(page)).toHaveAttribute("data-testid", "thread-stop-2");
      await page.goForward();
      await expectParams(page, { viz: "collocation-network", root });
      await expect(here(page)).toHaveAttribute("data-testid", "thread-stop-3");

      // A new step from the middle drops what lay ahead, as Back then a link does.
      await page.getByTestId("thread-stop-2").click();
      await expectParams(page, { viz: "root-network", root });
      await page.getByTestId("thread-step-rootInSurah").click();
      await expectParams(page, { viz: "radial-sura", surah: "36", root });
      await expect(stops(page)).toHaveCount(4);
      await expect(here(page)).toHaveAttribute("data-testid", "thread-stop-3");
    });

    test("a step can be taken from the keyboard", async ({ page }) => {
      await open(page, `viz=surah-distribution&root=${ALM}`);
      await page.getByTestId("thread-step-rootCompanions").focus();
      await page.keyboard.press("Enter");
      await expectParams(page, { viz: "collocation-network", root: ALM });
    });

    test("the pressed thing is carried to the next picture, and not at all under reduced motion", async ({ page }) => {
      await open(page, `viz=root-network&surah=2&root=${ALM}`);
      await page.getByTestId("thread-step-rootCompanions").click();
      await expect(page.locator(".thread-ghost")).toBeAttached({ timeout: 2000 });
      await expectParams(page, { viz: "collocation-network", root: ALM });
      await expect(page.locator(".thread-ghost")).toHaveCount(0);

      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.getByTestId("thread-step-rootEverywhere").click();
      await page.waitForTimeout(150);
      await expect(page.locator(".thread-ghost")).toHaveCount(0);
      await expectParams(page, { viz: "corpus-architecture", root: ALM });
    });

    test("a link to the retired root arcs opens the surah's roots with the same surah and root", async ({ page }) => {
      await open(page, `viz=arc-flow&surah=2&root=${ALM}`);
      await expectParams(page, { viz: "root-network", surah: "2", root: ALM });
      await expect(page.locator(".immersive-dashboard")).toHaveAttribute("data-view", "root-network");
      await expect(page.getByTestId("thread-thing")).toHaveText(`Root ${ALM}`);
    });

    test("nobody but the reader changes the view", async ({ page }) => {
      await open(page, "viz=root-network&surah=36");
      await page.locator(".rf-group").nth(3).click();
      await expect(page.getByTestId("thread-thing")).toContainText("Root");
      await page.waitForTimeout(1500);
      await expectParams(page, { viz: "root-network" });
    });
  });
}

test.describe("the thread in the reader on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("stands above the tabs and covers neither them nor itself", async ({ page }) => {
    await skipWelcome(page);
    await open(page, "viz=dependency-tree&surah=2&ayah=255");
    const thread = page.getByTestId("thread");
    await expect(thread).toBeVisible();
    const box = (await thread.boundingBox())!;
    const tabs = (await page.locator(".bottom-tab-bar").boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(tabs.y);
    await page.getByTestId("thread-step-ayahInSurah").click();
    await expectParams(page, { viz: "radial-sura", surah: "2", ayah: "255" });
  });
});
