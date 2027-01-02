import { expect, test } from "@playwright/test";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { VIZ_CATALOG } from "../../lib/config/vizCatalog";
import { chooseView, corpusReady, expectParams, openOptions, param, skipWelcome } from "./shell-helpers";

/**
 * What the observatory promises whichever view is open: a link opens what it
 * names, the selection follows the reader, Back and Escape undo one step, and
 * no panel covers another.
 */

const LISTED = VIZ_CATALOG.filter((entry) => entry.listed).map((entry) => entry.mode);
const ALM = "علم";

test("a link to a view opens it with nothing in front, and stores nothing", async ({ page }) => {
  await page.goto("/ar?viz=radial-sura&surah=2");
  await corpusReady(page);
  await expect(page.locator(".first-run-overlay")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("quran-corpus-onboarding"))).toBeNull();
});

test("a beginner keeps whichever listed view they choose", async ({ page }) => {
  await skipWelcome(page);
  await page.goto("/ar?viz=radial-sura&surah=2");
  await corpusReady(page);
  for (const mode of [...LISTED.filter((m) => m !== "radial-sura"), "radial-sura"]) {
    await chooseView(page, mode);
    await page.waitForTimeout(1000);
    expect(param(page, "viz")).toBe(mode);
  }
});

test("the ayah and root survive every change of view", async ({ page }) => {
  await skipWelcome(page);
  await page.goto(`/ar?viz=radial-sura&surah=2&ayah=255&root=${ALM}`);
  await corpusReady(page);
  for (const mode of ["dependency-tree", "sankey-flow", "radial-sura"]) {
    await chooseView(page, mode);
    await expectParams(page, { viz: mode, ayah: "255", root: ALM });
    await expect(page.getByTestId("selection-chip-root")).toContainText(ALM);
    await expect(page.getByTestId("selection-chip-ayah")).toContainText("255");
    await expect(page.locator(".mi-arabic-word")).toHaveText(ALM);
  }
});

test("Back and Forward walk through the views, and a reload stays put", async ({ page }) => {
  await skipWelcome(page);
  await page.goto("/ar?viz=radial-sura&surah=2");
  await corpusReady(page);
  for (const mode of ["root-network", "surah-distribution", "sankey-flow"]) {
    await chooseView(page, mode);
    await expectParams(page, { viz: mode });
  }
  await page.goBack();
  await expectParams(page, { viz: "surah-distribution" });
  await expect(page.locator(".ui-viz-switcher-label").first()).toHaveText(ar.VizCatalog["surah-distribution"].name);
  await page.goBack();
  await expectParams(page, { viz: "root-network", surah: "2" });
  await expect(page.locator(".immersive-dashboard")).toHaveAttribute("data-drawer", "closed");
  expect(new URL(page.url()).pathname).toBe("/ar");
  await page.goForward();
  await expectParams(page, { viz: "surah-distribution" });

  // Restoring an entry must not write a new one, or Forward would be gone.
  await page.waitForTimeout(600);
  await page.goForward();
  await expectParams(page, { viz: "sankey-flow" });
  await page.reload();
  await corpusReady(page);
  await expectParams(page, { viz: "sankey-flow", surah: "2" });
});

test("going Back to a selection does not open the details panel", async ({ page }) => {
  await skipWelcome(page);
  await page.goto(`/en?viz=radial-sura&surah=2&root=${ALM}`);
  await corpusReady(page);
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: en.Index.selection.clearRoot }).click();
  await expectParams(page, { root: null });
  await page.locator(".drawer-edge-handle").click();
  await expect(page.locator(".immersive-dashboard")).toHaveAttribute("data-drawer", "closed");
  await page.goBack();
  await expectParams(page, { root: ALM });
  await expect(page.getByTestId("selection-chip-root")).toBeVisible();
  await expect(page.locator(".immersive-dashboard")).toHaveAttribute("data-drawer", "closed");
  await page.goForward();
  await expect(page.getByTestId("selection-chip-root")).toHaveCount(0);
  await expectParams(page, { root: null });
});

test("Back is honoured in the instant after a change of view", async ({ page }) => {
  await skipWelcome(page);
  await page.goto("/ar?viz=radial-sura&surah=2");
  await corpusReady(page);
  await page.waitForTimeout(500);
  // Before the router has caught up with the address that was just written.
  await page.evaluate(() => {
    const push = history.pushState;
    history.pushState = function (...args) {
      push.apply(this, args);
      history.pushState = push;
      history.back();
    };
  });
  await chooseView(page, "surah-distribution");
  await expectParams(page, { viz: "radial-sura" });
  await expect(page.locator(".ui-viz-switcher-label").first()).toHaveText(ar.VizCatalog["radial-sura"].name);
  await page.waitForTimeout(600);
  await expectParams(page, { viz: "radial-sura" });
});

test("hovering and stepping through ayahs leave the history alone", async ({ page }) => {
  await skipWelcome(page);
  await page.goto(`/en?viz=dependency-tree&surah=2&ayah=255&root=${ALM}`);
  await corpusReady(page);
  await page.waitForTimeout(600);
  const before = await page.evaluate(() => history.length);
  const words = page.locator("svg [role='button'], svg .token-node, svg g[tabindex]");
  if (await words.count()) await words.first().hover({ force: true });
  await page.mouse.move(700, 450, { steps: 10 });
  await page.waitForTimeout(500);

  // The occurrence list in the details panel steps from ayah to ayah. The reader opens none by itself.
  await page.locator(".drawer-edge-handle").click();
  await page.getByTestId("inspector-more-toggle").click();
  await page.getByTestId("inspector-surahs-toggle").click();
  const ayahs = page.locator(".mi-root button").filter({ hasText: /^\d+/ });
  const seen = new Set<string | null>([param(page, "ayah")]);
  const entries: number[] = [];
  for (const at of [0, 1, 2]) {
    await ayahs.nth(at).click();
    await page.waitForTimeout(600);
    seen.add(param(page, "ayah"));
    entries.push(await page.evaluate(() => history.length));
  }
  expect(seen.size).toBeGreaterThan(1);
  expect(param(page, "surah")).toBe("2");
  // Opening the surah's list adds nothing. The first ayah pressed leaves the running
  // text for a word among its ayah's words: one entry, so that Back returns to the
  // text. From ayah to ayah adds none.
  expect(entries).toEqual([before, before + 1, before + 1]);
  expect(param(page, "view")).toBe("words");
});

test("Escape lets go of the ayah, then the root, then nothing", async ({ page }) => {
  await skipWelcome(page);
  await page.goto(`/ar?viz=radial-sura&surah=2&ayah=255&root=${ALM}`);
  await corpusReady(page);
  await expectParams(page, { ayah: "255", root: ALM });

  // The search box's Escape is its own.
  const search = page.locator(".shell-topbar-search input").first();
  await search.click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("selection-chip-ayah")).toBeVisible();
  await expect(page.getByTestId("selection-chip-root")).toBeVisible();
  await search.blur();

  // So is an open popover's.
  await page.getByTestId("viz-switcher-trigger").first().click();
  // The picker opens on its suggestions, the first of them in hand.
  await expect(page.locator(".ui-viz-switcher-option").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".ui-viz-switcher-dropdown")).toHaveCount(0);
  await expect(page.getByTestId("viz-switcher-trigger").first()).toBeFocused();
  await expect(page.getByTestId("selection-chip-ayah")).toBeVisible();
  await openOptions(page);
  await page.getByTestId("display-settings-trigger").click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".display-settings-panel")).toHaveCount(0);
  await expect(page.getByTestId("selection-chip-ayah")).toBeVisible();

  await page.keyboard.press("Escape");
  await expectParams(page, { ayah: null, root: ALM });
  await page.keyboard.press("Escape");
  await expectParams(page, { ayah: null, root: null, surah: "2", viz: "radial-sura" });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await expectParams(page, { surah: "2", viz: "radial-sura" });
});

test("the picker shows all eight views as questions, and the arrows move through them", async ({ page }) => {
  await skipWelcome(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/en?viz=radial-sura&surah=2");
  await corpusReady(page);
  // The tightest case: both side panels open.
  await page.locator(".drawer-edge-handle").click();
  await page.getByTestId("viz-switcher-trigger").first().click();
  const picker = page.getByRole("dialog", { name: en.VisualizationSwitcher.title });
  // Three suggestions and the way to the rest; never the view one is in.
  await expect(picker.locator(".ui-viz-switcher-option")).toHaveCount(4);
  await expect(page.getByTestId("viz-option-radial-sura")).toHaveCount(0);
  await page.getByTestId("viz-all-views").click();
  await expect(picker.locator(".ui-viz-switcher-option")).toHaveCount(8);
  await expect(page.getByTestId("viz-option-radial-sura")).toBeFocused();
  for (const mode of LISTED) {
    const option = page.getByTestId(`viz-option-${mode}`);
    await expect(option).toContainText(en.VizCatalog[mode].question);
    await expect(option).toBeInViewport({ ratio: 1 });
  }
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("viz-option-dependency-tree")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByTestId("viz-option-radial-sura")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expectParams(page, { viz: "dependency-tree" });
});

test("a view that is not listed still opens by link and shows as current", async ({ page }) => {
  await skipWelcome(page);
  await page.goto("/en?viz=knowledge-graph");
  await page.getByTestId("viz-switcher-trigger").first().click();
  await page.getByTestId("viz-all-views").click();
  await expect(page.locator(".ui-viz-switcher-option")).toHaveCount(9);
  await expect(page.getByTestId("viz-option-knowledge-graph")).toHaveAttribute("aria-current", "true");
});

test("a link with an impossible surah falls back, and a word brings its surah", async ({ page }) => {
  await skipWelcome(page);
  await page.goto("/en?viz=radial-sura&surah=999");
  await expectParams(page, { surah: "1" });
  await page.goto("/en?viz=radial-sura&token=2:255:3");
  await corpusReady(page);
  await expectParams(page, { surah: "2", ayah: "255" });
});

test("a mission starts clean", async ({ page }) => {
  // No welcome behind a link, so it is opened again from the settings.
  await page.goto(`/en?viz=radial-sura&surah=2&ayah=255&root=${ALM}`);
  await corpusReady(page);
  await openOptions(page);
  await page.getByTestId("display-settings-trigger").click();
  await page.locator(".display-settings-panel").getByRole("button", { name: en.DisplaySettings.actions.replayExperience }).click();
  const welcome = page.getByRole("dialog", { name: en.FirstRunMission.title });
  await expect(welcome).toBeVisible();
  await page.keyboard.press("Shift+Tab");
  await expect(welcome.getByRole("button", { name: en.FirstRunMission.skip }).last()).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await welcome.evaluate((el) => el.contains(document.activeElement))).toBe(true);

  await welcome.getByRole("button", { name: en.FirstRunMission.intents.inspectVerse.title }).click();
  await expectParams(page, { viz: "dependency-tree", surah: "1", ayah: null, root: null });

  // Its card may cover neither the bar at the bottom nor, as one of its steps is
  // to change the view, the picker at the top.
  for (const [width, height, bar] of [[1440, 900, ".site-footer"], [390, 844, ".bottom-tab-bar"]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    const gaps = await page.evaluate((selector) => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const card = box(".mission-checklist");
      return { below: box(selector).top - card.bottom, above: card.top - box(".status-bar").bottom };
    }, bar);
    expect(gaps.below).toBeGreaterThanOrEqual(0);
    expect(gaps.above).toBeGreaterThanOrEqual(0);
  }
});

test("Escape leaves the welcome and nothing behind it", async ({ page }) => {
  await page.goto("/ar?app=1");
  await expect(page.locator(".first-run-overlay")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".first-run-overlay")).toHaveCount(0);
});

for (const locale of ["ar", "en"]) {
  for (const width of [1024, 1200, 1280]) {
    test(`a small laptop keeps the view picker and the drawer's tabs usable (${locale}, ${width})`, async ({ page }) => {
      await skipWelcome(page);
      await page.setViewportSize({ width, height: 768 });
      await page.goto(`/${locale}?viz=radial-sura&surah=2&ayah=255&root=${ALM}`);
      await corpusReady(page);
      await expect(page.locator(".immersive-dashboard")).toHaveAttribute("data-drawer", "open");
      await page.waitForTimeout(700);
      const measured = await page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        const overlap = (a: DOMRect, b: DOMRect) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        const status = box(".status-bar");
        return {
          picker: box(".status-bar .ui-viz-switcher-current").width,
          covered: overlap(status, box(".context-drawer")) + overlap(status, box(".viz-dock")),
        };
      });
      expect(measured.picker).toBeGreaterThan(120);
      expect(measured.covered).toBe(0);
    });
  }
}

for (const locale of ["ar", "en"]) {
  for (const drawer of ["closed", "open"]) {
    test(`the legend and the zoom buttons sit clear of the rail and the details panel (${locale}, drawer ${drawer})`, async ({ page }) => {
      await skipWelcome(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/${locale}?viz=radial-sura&surah=2`);
      const shell = page.locator(".immersive-dashboard");
      await expect(shell).toHaveAttribute("data-drawer", "closed");
      if (drawer === "open") await page.locator(".drawer-edge-handle").click();
      await expect(shell).toHaveAttribute("data-drawer", drawer);
      await page.waitForTimeout(700);

      const overlaps = await page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        return [".viz-sidebar-stack .viz-legend", ".viz-sidebar-stack .viz-zoom-panel"].flatMap((foot) => {
          const bar = box(foot);
          return [".viz-dock", ".context-drawer", ".drawer-edge-handle"].map((selector) => {
            const panel = box(selector);
            const across = Math.max(0, Math.min(bar.right, panel.right) - Math.max(bar.left, panel.left));
            const down = Math.max(0, Math.min(bar.bottom, panel.bottom) - Math.max(bar.top, panel.top));
            return [`${foot} / ${selector}`, across * down];
          });
        });
      });
      expect(overlaps).toEqual(overlaps.map(([selector]) => [selector, 0]));
    });
  }

  test(`on a phone the details sheet spans the screen (${locale})`, async ({ page }) => {
    await skipWelcome(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/${locale}?viz=radial-sura&surah=2`);
    await page.getByTestId("mobile-viz-bar-tools").click();
    await page.waitForTimeout(700);
    const sheet = await page.locator(".context-drawer").evaluate((el) => {
      const { left, right } = el.getBoundingClientRect();
      return { left, right };
    });
    expect(sheet).toEqual({ left: 0, right: 390 });
  });
}
