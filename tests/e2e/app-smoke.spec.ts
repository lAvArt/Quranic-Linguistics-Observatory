import { expect, test, type Page } from "@playwright/test";
import en from "../../messages/en.json";
import {
  OBSERVATORY,
  blockPaidSearch,
  chooseView,
  corpusReady,
  expectParams,
  param,
  skipWelcome,
} from "./shell-helpers";

// Several of these seed state through lib/dev/testOverrides.ts, which production
// builds ignore: run this file against `next dev`.

const HAMD = "حمد";
const study = en.Profile;

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await blockPaidSearch(page);
});

/** Opens the observatory and picks "praise" from the header search: root حمد, ayah 1:2. */
async function selectPraise(page: Page) {
  await page.goto(OBSERVATORY);
  await corpusReady(page);
  await page.locator(".shell-topbar-search input").first().fill("praise");
  await page.locator(".shell-topbar-search .search-result-item").first().click();
  await expectParams(page, { surah: "1", ayah: "2", root: HAMD });
}

async function openDrawerTab(page: Page, tab: "explain" | "inspect" | "index") {
  const shell = page.locator(".immersive-dashboard");
  if ((await shell.getAttribute("data-drawer")) !== "open") await page.locator(".drawer-edge-handle").click();
  await page.locator(`#drawer-tab-${tab}`).click();
  const panel = page.locator(`#drawer-panel-${tab}`);
  await expect(panel).toBeVisible();
  return panel;
}

async function showAdvancedControls(page: Page) {
  await page.getByTestId("display-settings-trigger").click();
  await page.getByTestId("display-experience-toggle").click();
  await expect(page.getByTestId("display-experience-toggle")).toHaveAttribute("aria-checked", "true");
}

type SeedRoot = { root: string; state: "learning" | "learned"; notes: string };

/** A signed-in reader, with the roots they track and any not yet merged from this device. */
async function signInAs(page: Page, email: string, { roots, pending }: { roots?: SeedRoot[]; pending?: SeedRoot[] } = {}) {
  await page.addInitScript(
    ({ email, roots, pending }) => {
      // Init scripts run on every navigation; seeding again would undo the test's own changes.
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      const at = new Date().toISOString();
      const dated = (list: object[]) => list.map((root) => ({ ...root, addedAt: Date.now(), lastReviewedAt: Date.now() }));
      localStorage.setItem(
        "qcv-dev-auth-user",
        JSON.stringify({
          id: "dev-user",
          aud: "authenticated",
          role: "authenticated",
          email,
          email_confirmed_at: at,
          phone: "",
          confirmed_at: at,
          last_sign_in_at: at,
          app_metadata: {},
          user_metadata: {},
          identities: [],
          created_at: at,
          updated_at: at,
          is_anonymous: false,
        })
      );
      if (roots) localStorage.setItem("qcv-dev-knowledge", JSON.stringify(dated(roots)));
      if (pending) localStorage.setItem("qcv-dev-pending-migration", JSON.stringify(dated(pending)));
    },
    { email, roots, pending }
  );
}

const savedRoots = (page: Page) => page.evaluate(() => localStorage.getItem("qcv-dev-knowledge") ?? "");

const studyTab = (page: Page, name: string) => page.locator(".study-panel-tab").filter({ hasText: name });

const metric = (page: Page, label: string) =>
  page.locator(".study-summary-card .study-metric").filter({ hasText: label }).locator("strong");

test.describe("app shell smoke", () => {
  test("loads explore and reaches search workspace from mode nav", async ({ page }) => {
    await page.goto(OBSERVATORY);

    await expect(page.getByTestId("app-mode-nav")).toBeVisible();
    await expect(page.locator('[data-tour-id="main-viewport"]')).toBeVisible();
    await expect(page.getByTestId("app-mode-link-explore")).toHaveAttribute("data-active", "true");

    await page.getByTestId("app-mode-link-search").click();
    await expect(page).toHaveURL(/\/en\/search$/, { timeout: 60_000 });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("app-mode-link-search")).toHaveAttribute("data-active", "true");
  });

  test("arabic explore keeps the panels docked to the viewport edges", async ({ page }) => {
    await page.goto("/ar?viz=radial-sura&surah=1");
    await openDrawerTab(page, "inspect");
    await page.waitForTimeout(500);

    const layout = await page.evaluate(() => {
      const rect = (selector: string) => {
        const { left, right, width } = document.querySelector(selector)!.getBoundingClientRect();
        return { left, right, width };
      };
      return { viewport: window.innerWidth, details: rect(".context-drawer"), dock: rect(".viz-dock") };
    });

    // Mirrored: the dock on the right, the details on the left.
    expect(layout.details.left).toBeGreaterThanOrEqual(0);
    expect(layout.details.left).toBeLessThanOrEqual(24);
    expect(layout.details.width).toBeGreaterThan(300);
    expect(layout.dock.right).toBeLessThanOrEqual(layout.viewport);
    expect(layout.dock.right).toBeGreaterThanOrEqual(layout.viewport - 24);
  });

  test("search workspace finds a word by its meaning", async ({ page }) => {
    await page.goto("/en/search");
    await page.getByRole("combobox").first().fill("praise");
    await expect(page.locator("main")).toContainText(/general sense of root/i);
    await expect(page.locator("main")).toContainText("1:2");
    await expect(page.locator("main mark").first()).toBeVisible();
  });

  test("a search result stays selected across a change of view", async ({ page }) => {
    await selectPraise(page);
    await chooseView(page, "sankey-flow");
    await expectParams(page, { viz: "sankey-flow", surah: "1", ayah: "2", root: HAMD });
    await expect(page.getByTestId("selection-chip-root")).toContainText(HAMD);
    await expect(page.getByTestId("selection-chip-ayah")).toContainText("2");
  });

  test("root network lets beginners choose how many roots it draws", async ({ page }) => {
    test.setTimeout(90000);
    await page.goto(OBSERVATORY);
    await corpusReady(page);
    await chooseView(page, "root-network");
    await expect(page.getByTestId("root-network-root-limit-control")).toBeVisible({ timeout: 60000 });
  });

  test("collocation beginner mode keeps only the target control and reveals advanced controls in advanced mode", async ({ page }) => {
    test.setTimeout(90000);
    await selectPraise(page);
    await chooseView(page, "collocation-network");

    await expect(page.getByTestId("collocation-target-control")).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("collocation-target-input")).not.toHaveValue("");
    await expect(page.getByTestId("collocation-pair-control")).toHaveCount(0);
    await expect(page.getByTestId("collocation-group-filter-control")).toHaveCount(0);
    await expect(page.getByTestId("collocation-window-type-control")).toHaveCount(0);
    await expect(page.getByTestId("collocation-distance-control")).toHaveCount(0);
    await expect(page.getByTestId("collocation-min-frequency-control")).toHaveCount(0);
    await expect(page.getByTestId("collocation-pair-metrics")).toHaveCount(0);

    await showAdvancedControls(page);
    await expect(page.getByTestId("collocation-pair-control")).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("collocation-group-filter-control")).toBeVisible();
    await expect(page.getByTestId("collocation-window-type-control")).toBeVisible();
    await expect(page.getByTestId("collocation-min-frequency-control")).toBeVisible();
  });

  test("concordance rings side panels take clicks and keys", async ({ page, isMobile }) => {
    test.skip(isMobile, "desktop panels; the phone sheets are covered by the mobile flows");
    test.setTimeout(90000);
    await page.goto("/en?viz=concordance-rings");

    // The panels portal out of the rings' stage. As its React children, their
    // clicks reached the stage's pointer handlers, which captured the pointer
    // and ate the click; their keys reached its ring keys, which ate spaces.
    const chosen = page.locator(".cr-chosen .cr-root");
    await expect(chosen).toHaveText(["خلق", "سمو", "ارض"], { timeout: 60000 });

    await page.getByRole("button", { name: "Remove خلق" }).click();
    await expect(chosen).toHaveText(["سمو", "ارض"]);

    const input = page.locator(".cr-input");
    await input.click();
    await page.keyboard.type("ab c");
    await expect(input).toHaveValue("ab c");
    await input.fill("قمر");
    await page.locator(".cr-suggest button").first().click();
    await expect(chosen).toHaveText(["سمو", "ارض", "قمر"]);

    await page.locator(".cr-presets button").first().click();
    await expect(chosen).toHaveText(["خلق", "سمو", "ارض"]);

    // A row of the details panel's meeting list opens its ring's card.
    await page.locator(".drawer-edge-handle").click();
    await page.locator(".cr-meetings button").first().click();
    await expect(page.locator(".cr-drawer-head")).toBeVisible();
  });

  test("arc flow hides grouping controls for beginners and reveals them for advanced users", async ({ page }) => {
    test.setTimeout(90000);
    // Not in the picker, but its links must keep working.
    await page.goto("/en?viz=arc-flow&surah=1");

    await expect(page.getByTestId("arc-flow-control-card")).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("arc-flow-group-controls")).toHaveCount(0);
    await expect(page.getByTestId("arc-flow-root-search")).toHaveCount(0);

    await showAdvancedControls(page);
    await expect(page.getByTestId("arc-flow-group-controls")).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("arc-flow-root-search")).toBeVisible({ timeout: 60000 });
  });

  test("sankey flow hides root filtering for beginners and reveals it for advanced users", async ({ page }) => {
    test.setTimeout(90000);
    await page.goto(OBSERVATORY);
    await corpusReady(page);
    await chooseView(page, "sankey-flow");

    await expect(page.getByTestId("sankey-control-card")).toBeVisible({ timeout: 60000 });
    await expect(page.getByTestId("sankey-root-filter")).toHaveCount(0);

    await showAdvancedControls(page);
    await expect(page.getByTestId("sankey-root-filter")).toBeVisible({ timeout: 60000 });
  });

  test("a signed-in reader can track a root from the details panel and drop it again", async ({ page }) => {
    await signInAs(page, "reader5@example.com", { roots: [] });
    await selectPraise(page);
    const inspect = await openDrawerTab(page, "inspect");

    await inspect.getByRole("button", { name: en.MorphologyInspector.actions.trackRoot }).click();
    await expect.poll(() => savedRoots(page)).toContain(HAMD);
    await inspect.getByRole("button", { name: en.MorphologyInspector.actions.stopTracking }).click();
    await expect.poll(() => savedRoots(page)).not.toContain(HAMD);
  });

  test("explore can clear inspector focus and pick again from the header search", async ({ page }) => {
    await selectPraise(page);
    const inspect = await openDrawerTab(page, "inspect");
    await inspect.getByTestId("inspector-clear-focus").click();
    await expectParams(page, { ayah: null });
    await expect(page.getByTestId("selection-chip-ayah")).toHaveCount(0);

    await page.locator(".shell-topbar-search input").first().fill("1:2");
    await page.locator(".shell-topbar-search .search-result-item").first().click();
    await expectParams(page, { surah: "1", ayah: "2" });
    await expect(page.getByTestId("selection-chip-ayah")).toBeVisible();
  });

  test("explore can change surah from the index in the details panel", async ({ page }) => {
    await page.goto(OBSERVATORY);
    const index = await openDrawerTab(page, "index");
    await index.getByTestId("index-search-input").fill("2.");
    await index.getByTestId("index-item-2").click();
    await expectParams(page, { surah: "2", viz: "radial-sura" });
  });

  test("explore can pick a root from the index in the details panel", async ({ page }) => {
    await page.goto(OBSERVATORY);
    await corpusReady(page);
    const index = await openDrawerTab(page, "index");
    await index.getByTestId("index-tab-root").click();
    await index.locator(".index-item").first().click();
    await expect.poll(() => param(page, "root")).not.toBeNull();
    await expect(page.getByTestId("selection-chip-root")).toBeVisible();
  });

  test("a surah in the root's distribution moves the scope and keeps the root and the view", async ({ page }) => {
    await selectPraise(page);
    const view = param(page, "viz");
    const inspect = await openDrawerTab(page, "inspect");
    const sort = inspect.getByTestId("inspector-root-sort");
    await sort.selectOption("order");
    await expect(sort).toHaveValue("order");

    // In mushaf order the first surah listed is the first that has the root.
    await expect(inspect.locator('[data-testid^="inspector-root-surah-"]').first()).toHaveAttribute(
      "data-testid",
      "inspector-root-surah-1"
    );
    await inspect.getByTestId("inspector-root-surah-2").click();
    await expectParams(page, { surah: "2", root: HAMD, viz: view });
  });
});

test.describe("auth and study access", () => {
  test("login page exposes auth entry points", async ({ page }) => {
    await page.goto("/en/auth/login");

    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
    await expect(page.getByRole("tab", { name: /sign in/i })).toBeVisible();
    await expect(page.getByRole("tab", { name: /sign up/i })).toBeVisible();

    const forgotPasswordLink = page.getByRole("link", { name: /forgot password/i });
    await expect(forgotPasswordLink).toHaveAttribute("href", "/en/auth/reset-password");
    await page.goto("/en/auth/reset-password");
    await expect(page).toHaveURL(/\/en\/auth\/reset-password$/);
    await expect(page.getByRole("heading", { name: /reset password/i })).toBeVisible();
  });

  test("study is open to guests, and offers sign-in without demanding it", async ({ page }) => {
    await page.goto("/en/study");

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const banner = page.getByTestId("study-guest-banner");
    await expect(banner).toContainText(study.guestBannerTitle);
    await expect(metric(page, study.statsTotal)).toHaveText("0");
    await banner.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/en\/auth\/login$/, { timeout: 60_000 });
  });

  test("study shows a signed-in reader their roots and where they left off", async ({ page }) => {
    await signInAs(page, "reader@example.com", {
      roots: [
        { root: HAMD, state: "learning", notes: "Track praise roots" },
        { root: "رحم", state: "learned", notes: "Mercy cluster" },
      ],
    });
    await page.addInitScript(() => {
      localStorage.setItem(
        "quran-corpus-recent-exploration",
        JSON.stringify({
          lastVisualizationMode: "root-network",
          lastSurahId: 1,
          lastRoot: "حمد",
          lastLemma: "حَمْد",
          updatedAt: new Date().toISOString(),
        })
      );
    });
    await page.goto("/en/study");

    await expect(page.getByTestId("profile-identity-card")).toContainText("reader@example.com");
    await expect(metric(page, study.statsTotal)).toHaveText("2");
    await expect(metric(page, study.statsLearned)).toHaveText("1");
    await expect(page.locator(".study-root-pill")).toHaveCount(2);
    const resume = page.locator(".study-panel-block").filter({ hasText: study.resumeExploration });
    await expect(resume).toContainText("root-network");
    await expect(resume).toContainText(HAMD);
  });

  test("study supports resume and sign-out actions", async ({ page }) => {
    await signInAs(page, "reader2@example.com", { roots: [{ root: HAMD, state: "learning", notes: "" }] });
    await page.addInitScript(() => {
      localStorage.setItem(
        "quran-corpus-recent-exploration",
        JSON.stringify({ lastVisualizationMode: "root-network", lastSurahId: 1, lastRoot: "حمد", updatedAt: new Date().toISOString() })
      );
    });

    await page.goto("/en/study");
    await page.getByRole("button", { name: study.resumeInExplore }).click();
    await expect(page).toHaveURL(/\/en\?viz=radial-sura/, { timeout: 60_000 });

    await page.goto("/en/study");
    await studyTab(page, study.dataAndAccount).click();
    await page.locator(".study-tools-card").getByRole("button", { name: /sign out/i }).click();
    await expect(page).toHaveURL(/\/en$/, { timeout: 60_000 });
    expect(await page.evaluate(() => localStorage.getItem("qcv-dev-auth-user"))).toBeNull();
  });

  test("study can edit tracked-root notes and update learning state", async ({ page }) => {
    await signInAs(page, "reader6@example.com", { roots: [{ root: HAMD, state: "learning", notes: "Initial note" }] });
    await page.goto("/en/study");
    await studyTab(page, study.trackedRoots).click();

    const card = page.locator(".study-root-card").filter({ hasText: HAMD });
    await card.getByRole("button", { name: study.editNotes }).click();
    await card.locator("textarea").fill("Updated study note for praise root");
    await card.getByRole("button", { name: study.saveNotes }).click();
    await expect(card.locator(".study-root-notes")).toHaveText("Updated study note for praise root");

    await card.getByRole("button", { name: study.markLearned }).click();
    await expect(card.locator(".ui-state-pill")).toHaveText(study.learned);

    const saved = await savedRoots(page);
    expect(saved).toContain("Updated study note for praise root");
    expect(saved).toContain('"state":"learned"');
  });
});

test.describe("mobile shell flows", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("mobile search overlay selects a result and selection can be inspected", async ({ page }) => {
    await page.goto(OBSERVATORY);
    await corpusReady(page);
    await expect(page.getByTestId("bottom-tab-bar")).toBeVisible();

    await page.getByTestId("tab-search").click();
    const overlay = page.getByTestId("mobile-search-overlay");
    await overlay.getByRole("combobox").fill("praise");
    await overlay.locator(".search-result-item").first().click();
    await expect(overlay).toBeHidden();
    await expect(page.getByTestId("selection-chip-root")).toContainText(HAMD);

    await page.getByTestId("mobile-viz-bar-tools").click();
    await expect(page.locator(".mi-arabic-word")).toHaveText(HAMD);
    await expect(page.locator(".mi-arabic-word")).toBeInViewport();

    const recentExploration = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("quran-corpus-recent-exploration") ?? "null")
    );
    expect(recentExploration.lastSurahId).toBe(1);
    expect(recentExploration.lastRoot).toBe(HAMD);
  });

  test("mobile surfaces stay mutually exclusive", async ({ page }) => {
    await page.goto(OBSERVATORY);
    const details = page.locator(".context-drawer");

    await page.getByTestId("tab-search").click();
    await expect(page.getByTestId("mobile-search-overlay")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("mobile-search-overlay")).toBeHidden();

    await page.getByTestId("mobile-viz-bar-tools").click();
    await expect(details).toBeInViewport();

    await page.getByTestId("mobile-nav-menu-trigger").click();
    await expect(page.getByTestId("mobile-nav-menu-dropdown")).toBeVisible();
    await expect(details).not.toBeInViewport();
  });
});

test.describe("degraded states", () => {
  const force = (page: Page, key: string, value: string) =>
    page.addInitScript(([k, v]) => localStorage.setItem(k, v), [key, value] as const);

  test("explore says when the full data could not be loaded, and offers to try again", async ({ page }) => {
    await force(page, "qcv-dev-corpus-status", "fallback");
    await page.goto(OBSERVATORY);
    const status = page.locator(".status-bar");
    await expect(status).toContainText(en.Index.dataStatus.fallback.title);
    await expect(page.locator('[data-tour-id="main-viewport"]')).toBeVisible();
    await status.getByRole("button", { name: en.Index.overlay.expandNotifications }).click();
    await expect(status).toContainText(en.Index.overlay.fallbackDescription);

    // Whatever broke is mended: the button must load the real thing.
    await page.evaluate(() => localStorage.removeItem("qcv-dev-corpus-status"));
    await page.getByTestId("corpus-retry").click();
    await corpusReady(page);
    await expect(page.getByTestId("corpus-retry")).toHaveCount(0);
  });

  test("explore shell surfaces loading guidance deterministically", async ({ page }) => {
    await force(page, "qcv-dev-corpus-status", "loading");
    await page.goto(OBSERVATORY);
    await expect(page.getByTestId("explore-loading-indicator")).toContainText(en.Index.dataStatus.loading.title);
    const status = page.locator(".status-bar");
    await status.getByRole("button", { name: en.Index.overlay.expandNotifications }).click();
    await expect(status).toContainText(en.SearchWorkspace.loadingMessage);
  });

  test("explore shell surfaces search recovery guidance deterministically", async ({ page }) => {
    await force(page, "qcv-dev-search-status", "unavailable");
    await page.goto(OBSERVATORY);
    const status = page.locator(".status-bar");
    await status.getByRole("button", { name: en.Index.overlay.expandNotifications }).click();
    await expect(status).toContainText(en.Index.overlay.searchUnavailableTitle);
    await expect(page.locator('[data-tour-id="main-viewport"]')).toBeVisible();
  });
});

test.describe("study migration flows", () => {
  const unsynced: SeedRoot[] = [{ root: HAMD, state: "learning", notes: "Unsynced local root" }];

  test("study can decline a pending local migration in dev mode", async ({ page }) => {
    await signInAs(page, "reader3@example.com", { pending: unsynced });
    await page.goto("/en/study");

    await expect(page.getByText(study.migrationTitle)).toBeVisible();
    await page.getByRole("button", { name: study.keepLocalOnly }).click();
    await expect(page.getByText(study.migrationTitle)).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("qcv-dev-pending-migration"))).toBeNull();
  });

  test("study can merge pending local data and run import-export actions in dev mode", async ({ page }) => {
    page.on("dialog", (dialog) => void dialog.accept());
    await signInAs(page, "reader4@example.com", {
      roots: [{ root: "رحم", state: "learned", notes: "Existing tracked root" }],
      pending: unsynced,
    });
    await page.goto("/en/study");

    await page.getByRole("button", { name: study.mergeLocalData }).click();
    await expect(page.getByText(study.migrationTitle)).toHaveCount(0);
    await expect(metric(page, study.statsTotal)).toHaveText("2");

    await studyTab(page, study.dataAndAccount).click();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: study.exportData }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^quran-knowledge-\d{4}-\d{2}-\d{2}\.json$/);

    const importPayload = {
      version: 1,
      exportedAt: Date.now(),
      roots: [{ root: "نور", state: "learning", notes: "Imported root", addedAt: Date.now(), lastReviewedAt: Date.now() }],
    };
    await page.setInputFiles(".study-tools-card input[type=file]", {
      name: "knowledge-import.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(importPayload), "utf8"),
    });

    await studyTab(page, study.studySummary).click();
    await expect(metric(page, study.statsTotal)).toHaveText("3");
    expect(await savedRoots(page)).toContain("نور");
  });
});
