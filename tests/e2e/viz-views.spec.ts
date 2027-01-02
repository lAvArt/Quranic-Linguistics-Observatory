import { expect, test, type Page } from "@playwright/test";
import { openOptions } from "./shell-helpers";

const ROOT = encodeURIComponent("علم");
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "quran-corpus-onboarding",
      JSON.stringify({ version: "3", showOnStartup: false, completed: true })
    );
  });
});

const total = (page: Page, selector: string, attribute: string) =>
  page
    .locator(selector)
    .evaluateAll((els, name) => els.reduce((sum, el) => sum + Number(el.getAttribute(name)), 0), attribute);

/** Rendered height of one line of text, whatever the zoom does to it. */
const smallestText = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((els) =>
    Math.min(
      ...els
        .filter((el) => el.textContent?.trim() && getComputedStyle(el).visibility !== "hidden")
        .map((el) => {
          const matrix = (el as SVGGraphicsElement).getScreenCTM();
          return parseFloat(getComputedStyle(el).fontSize) * (matrix ? Math.hypot(matrix.a, matrix.b) : 1);
        })
    )
  );

/** The reader opens on the running text; an ayah's words answer a press on it. */
const openWords = (page: Page, ayah: number) => page.locator(`[data-ayah-end="${ayah}"]`).click();

test.describe("words of an ayah", () => {
  test("shows the seven words of 2:2 with their own particle names", async ({ page }) => {
    await page.goto("/ar?viz=dependency-tree&surah=2&ayah=2");
    await openWords(page, 2);
    const words = page.getByTestId("ayah-words").locator(".ayah-word");
    await expect(words).toHaveCount(7);
    await expect(words.nth(2)).toContainText("حرف نفي");
    await expect(words.nth(2)).not.toContainText("حرف جر");
  });

  test("names the opening letters of 2:1", async ({ page }) => {
    await page.goto("/ar?viz=dependency-tree&surah=2&ayah=1");
    await openWords(page, 1);
    await expect(page.getByTestId("ayah-words")).toContainText("حروف مقطعة");
    await page.goto("/en?viz=dependency-tree&surah=2&ayah=1");
    await openWords(page, 1);
    await expect(page.getByTestId("ayah-words")).toContainText("Quranic initials");
  });

  test("steps to the next ayah", async ({ page }) => {
    await page.goto("/en?viz=dependency-tree&surah=2&ayah=2");
    await openWords(page, 2);
    await expect(page.getByTestId("ayah-words").locator(".ayah-word")).toHaveCount(7);
    await page.getByRole("button", { name: "Next ayah" }).click();
    await expect(page.getByRole("heading", { level: 2, name: /ayah 3/ })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

test.describe("what the drawings say", () => {
  test("a short ayah stands on one line, large, with no dashes for missing roots", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/ar?viz=dependency-tree&surah=108&ayah=1");
    await openWords(page, 1);
    const words = page.getByTestId("ayah-words").locator(".ayah-word");
    await expect(words).toHaveCount(3);
    const tops = await words.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    expect(await words.first().locator(".ayah-word-text").evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(48);
    await expect(page.getByTestId("ayah-words")).not.toContainText("—");
  });

  test("the start of root forms splits each root into forms that add up", async ({ page }) => {
    await page.goto("/ar?viz=sankey-flow&surah=2");
    const starters = page.getByTestId("sankey-starter-roots").getByRole("button");
    await expect(starters).toHaveCount(12);
    const bars = await starters.evaluateAll((els) =>
      els.map((el) => ({
        count: Number(el.querySelector(".root-forms-start-count [aria-hidden]")!.textContent!.replace(/\D/g, "")),
        forms: [...el.querySelectorAll<HTMLElement>(".root-forms-bar > span")].reduce((sum, part) => sum + Number(part.style.flexGrow), 0),
        width: el.querySelector(".root-forms-bar")!.getBoundingClientRect().width,
      }))
    );
    for (const bar of bars) {
      expect(bar.forms).toBe(bar.count);
      expect(bar.width / bars[0].width).toBeCloseTo(bar.count / bars[0].count, 1);
    }
  });

  test("companions: a first press shows the shared ayahs, a second moves to that root", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto(`/en?viz=collocation-network&root=${ROOT}`);
    const node = page.locator(".cn-node").first();
    await expect(node).toBeVisible();
    await node.press("Enter");
    await expect(page.locator(".cn-shared-refs button").first()).toBeVisible();
    await expect(page.getByTestId("collocation-target-input")).toHaveValue("علم");
    await node.press("Enter");
    await expect(page.getByTestId("collocation-target-input")).not.toHaveValue("علم");
  });

  test("surah roots: choosing a root ties it to the ones it shares ayahs with", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/en?viz=root-network&surah=2");
    await expect(page.locator(".rn-node").nth(5)).toBeVisible();
    await expect(page.locator(".rf-ties path")).toHaveCount(0);
    await page.locator(".rf-root").nth(1).focus();
    await expect(page.locator(".rf-ties path").first()).toBeAttached();
    await expect(page.locator(".rf-shared text").first()).toHaveText(/^\d+$/);
  });

  test("the Arabic map writes surah names outside their dots", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/ar?viz=corpus-architecture");
    await expect(page.locator(".sm-label--surah").nth(10)).toBeVisible();
    const outward = await page.locator(".sm-label--surah").evaluateAll((els) => {
      const centre = document.querySelector(".sm-centre")!.getBoundingClientRect();
      const [cx, cy] = [centre.left + centre.width / 2, centre.top + centre.height / 2];
      return els.map((el) => {
        const at = (el as SVGGraphicsElement).getScreenCTM()!;
        const box = el.getBoundingClientRect();
        return Math.hypot(box.left + box.width / 2 - cx, box.top + box.height / 2 - cy) - Math.hypot(at.e - cx, at.f - cy);
      });
    });
    for (const distance of outward) expect(distance).toBeGreaterThan(5);
  });

  test("English glosses stay out of the Arabic interface", async ({ page }) => {
    await page.goto(`/ar?viz=concordance-rings&roots=${ROOT}`);
    await expect(page.locator(".cr-centre-roots")).toBeVisible();
    await expect(page.locator(".cr-centre")).not.toContainText(/[A-Za-z]/);
    await page.goto(`/ar?viz=corpus-architecture&root=${ROOT}`);
    await expect(page.locator(".sm-centre")).toContainText("علم");
    await expect(page.locator(".sm-centre")).not.toContainText(/[A-Za-z]/);
    await page.goto(`/en?viz=concordance-rings&roots=${ROOT}`);
    await expect(page.locator(".cr-centre-gloss")).toHaveText("to know");
  });
});

test.describe("phone controls", () => {
  test.use({ viewport: PHONE });
  for (const mode of [
    "corpus-architecture", "surah-distribution", "radial-sura", "root-network",
    "sankey-flow", "collocation-network", "concordance-rings", "knowledge-graph",
  ]) {
    test(`${mode} fills the controls sheet`, async ({ page }) => {
      await page.goto(`/en?viz=${mode}&surah=2`);
      await page.getByTestId("mobile-viz-bar-legend").click();
      await expect(page.locator("#viz-sidebar-portal")).toContainText(/\w{3}/);
    });
  }

  test("the reader has everything between the header and the tab bar to itself", async ({ page }) => {
    await page.goto("/ar?viz=dependency-tree&surah=2&ayah=255");
    await expect(page.getByTestId("surah-scroll")).toBeVisible();
    await expect(page.locator(".status-bar-row")).toBeHidden();
    await expect(page.locator(".context-drawer")).not.toBeInViewport();
    const [header, view, tabs] = await Promise.all(
      [".site-header", ".immersive-viewport", ".bottom-tab-bar"].map((s) => page.locator(s).boundingBox()));
    expect(view!.width).toBe(PHONE.width);
    expect(view!.y).toBeLessThanOrEqual(header!.y + header!.height);
    expect(view!.y + view!.height).toBeGreaterThanOrEqual(tabs!.y);
  });

  test("the tabs go back to the last ayah read and the last chart", async ({ page }) => {
    await page.goto("/en?viz=dependency-tree&surah=2&ayah=255");
    await expect(page.getByTestId("surah-scroll")).toBeVisible();
    await expect(page.getByTestId("tab-quran")).toHaveAttribute("aria-current", "page");
    await page.getByTestId("surah-scroll").hover();
    await page.mouse.wheel(0, 1500);
    const lastRead = () => page.evaluate(() => localStorage.getItem("quran-corpus-last-read"));
    await expect.poll(lastRead).not.toBeNull();
    const { surah, ayah } = JSON.parse((await lastRead())!);
    expect(ayah).toBeGreaterThan(255);
    await page.goto("/en?viz=root-network&surah=2");
    await expect(page.getByTestId("tab-explore")).toHaveAttribute("aria-current", "page");
    await page.getByTestId("tab-study").click();
    await expect(page).toHaveURL(/\/en\/study$/);
    await page.getByTestId("tab-quran").click();
    await expect(page).toHaveURL(new RegExp(`viz=dependency-tree&surah=${surah}&ayah=${ayah}`));
    await expect(page.getByTestId("surah-scroll")).toBeVisible();
    await page.getByTestId("tab-explore").click();
    await expect(page).toHaveURL(/viz=root-network/);
  });
});

test.describe("charts", () => {
  test("surah distribution counts a root across all surahs", async ({ page }) => {
    await page.goto(`/en?viz=surah-distribution&root=${ROOT}`);
    await expect(page.getByTestId("surah-distribution-caption")).toContainText("854 words in 85 surahs");
    await expect(page.locator(".surah-dot")).toHaveCount(114);
    expect(await total(page, "[data-root-count]", "data-root-count")).toBe(854);
    await expect(page.locator('[data-root-count]:not([data-root-count="0"])')).toHaveCount(85);
  });

  test("forms of a root add up over the whole Quran", async ({ page }) => {
    await page.goto(`/en?viz=sankey-flow&root=${ROOT}`);
    await expect(page.getByTestId("root-forms-total")).toHaveText("854 words");
    expect(await total(page, ".root-forms-row", "data-count")).toBe(854);
  });

  for (const delay of [0, 400, 900, 1700]) {
    // The panels slide in while the text loads, so the order they finish in
    // varies from one load to the next. The picture must not depend on it.
    test(`forms of a root fill the free canvas whatever loads last (${delay} ms)`, async ({ page }) => {
      await page.setViewportSize(DESKTOP);
      await page.route(/\/data\/corpus\./, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, delay));
        await route.continue();
      });
      for (let load = 0; load < 3; load++) {
        await page.goto(`/ar?viz=sankey-flow&surah=2&root=${ROOT}`);
        await expect(page.locator(".root-forms-row")).toHaveCount(14);
        // Drawn to size, so it never needs a zoom, not even on the way.
        const scales: number[] = [];
        for (let look = 0; look < 12; look++) {
          scales.push(await page.getByTestId("root-forms").locator("g").first().evaluate((g) => (g as SVGGElement).getCTM()!.a));
          await page.waitForTimeout(150);
        }
        for (const scale of scales) expect(scale).toBeCloseTo(1, 3);
        const rows = await page.locator(".root-forms-row > text:last-child").evaluateAll((els) =>
          els.map((el) => {
            const { top, height } = el.getBoundingClientRect();
            return top + height / 2;
          })
        );
        for (let i = 1; i < rows.length; i++) expect(rows[i] - rows[i - 1]).toBeGreaterThanOrEqual(20);
        // The legend lies along the foot of the picture.
        const legend = (await page.locator(".viz-sidebar-stack .viz-legend").first().boundingBox())!;
        expect(rows.at(-1)!).toBeLessThan(legend.y);
      }
    });
  }

  test("without a root, the surah's commonest ones are offered instead of ribbons", async ({ page }) => {
    await page.goto("/en?viz=sankey-flow&surah=2");
    const starters = page.getByTestId("sankey-starter-roots").getByRole("button");
    await expect(starters).toHaveCount(12);
    await expect(page.locator(".root-forms-ribbon")).toHaveCount(0);
    await starters.first().click();
    await expect(page.locator(".root-forms-ribbon").first()).toBeAttached();
  });

  for (const viewport of [DESKTOP, PHONE]) {
    test(`text is readable at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      for (const [mode, selector] of [
        ["sankey-flow", ".root-forms-svg text"],
        ["surah-distribution", ".surah-distribution-graph text"],
        ["root-network", ".immersive-viewport svg.viz-canvas text"],
      ]) {
        await page.goto(`/en?viz=${mode}&surah=2&root=${ROOT}`);
        await expect(page.locator(selector).nth(4)).toBeAttached();
        await expect.poll(() => smallestText(page, selector), { message: mode }).toBeGreaterThanOrEqual(11);
      }
    });
  }
});

test.describe("roots with nothing to draw", () => {
  test("says when the surah lacks the selected root", async ({ page }) => {
    await page.goto(`/en?viz=root-network&surah=112&root=${ROOT}`);
    await expect(page.getByText("The root علم does not occur in Al-Ikhlas.")).toBeVisible();
    await expect(page.getByTestId("root-network-focus-expand-pill")).toHaveCount(0);
  });

  test("says when a root is too rare for a collocation network", async ({ page }) => {
    await page.goto(`/en?viz=collocation-network&root=${encodeURIComponent("قسور")}`);
    await expect(page.getByText(/قسور does not occur with any other word often enough/)).toBeVisible();
  });
});

test.describe("table view", () => {
  test("a keyboard reader can sort the surahs and open one", async ({ page }) => {
    await page.goto("/en?viz=surah-distribution");
    await expect(page.locator(".surah-dot")).toHaveCount(114);
    // The shell drops a selection made in the moment before it has written its
    // own state to the address (any chart click does the same).
    await expect(page).toHaveURL(/surah=1\b/);
    await openOptions(page);
    const toggle = page.getByRole("button", { name: "Table", exact: true });
    await toggle.focus();
    await page.keyboard.press("Enter");
    const rows = page.locator(".viz-table tbody tr");
    await expect(rows).toHaveCount(50);

    const words = page.getByRole("columnheader", { name: "Words" });
    // The table's own headers are buttons a keyboard reaches and presses.
    await words.getByRole("button").focus();
    await expect(words.getByRole("button")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(words).toHaveAttribute("aria-sort", "descending");
    await expect(rows.first()).toContainText("Al-Baqarah");

    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(rows.nth(1).getByRole("button")).toBeFocused();
    await page.keyboard.press("Enter");
    // The second longest surah by words is An-Nisa, not Aal-E-Imran.
    await expect(page).toHaveURL(/surah=4\b/);
  });

  test("more rows arrive in pages and keep the reader's place", async ({ page }) => {
    await page.goto("/en?viz=surah-distribution");
    await expect(page.locator(".surah-dot")).toHaveCount(114);
    await openOptions(page);
    await page.getByRole("button", { name: "Table", exact: true }).click();
    const rows = page.locator(".viz-table tbody tr");
    await page.getByRole("button", { name: "Show 50 more" }).click();
    await expect(rows.nth(50).getByRole("button")).toBeFocused();
    await page.getByRole("button", { name: "Show 14 more" }).click();
    await expect(rows).toHaveCount(114);
  });

  test("choosing a surah keeps the reader's place in the list", async ({ page }) => {
    await page.goto("/en?viz=corpus-architecture");
    await expect(page).toHaveURL(/surah=1\b/);
    await openOptions(page);
    await page.getByRole("button", { name: "Table", exact: true }).click();
    await page.getByRole("columnheader", { name: "Words" }).getByRole("button").click();
    const row = page.locator(".viz-table tbody tr").nth(40).getByRole("button");
    await row.click();
    await expect(row).toHaveAttribute("aria-current", "true");
    await expect(row).toBeFocused();
    await expect(page.locator('th[aria-sort="descending"]')).toHaveCount(1);
  });

  test("choosing a root moves focus to the table of its forms", async ({ page }) => {
    await page.goto("/en?viz=sankey-flow&surah=2");
    await expect(page.getByTestId("sankey-starter-roots").getByRole("button")).toHaveCount(12);
    await openOptions(page);
    await page.getByRole("button", { name: "Table", exact: true }).click();
    await page.locator(".viz-table tbody tr").nth(3).getByRole("button").press("Enter");
    await expect(page.locator(".viz-table caption")).toContainText("Forms of the root");
    await expect(page.locator(".viz-table caption")).toBeFocused();
  });

  test("the viewport is a named region with one heading", async ({ page }) => {
    await page.goto("/en?viz=dependency-tree&surah=2&ayah=2");
    await expect(page.getByTestId("surah-text")).toBeVisible();
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("main [role=img]:has(button), main > [role=img]")).toHaveCount(0);
    // The table is the way in without a pointer, so it comes before the view.
    await openOptions(page);
    const table = page.getByRole("button", { name: "Table", exact: true });
    expect(await table.evaluate((el) =>
      !!(el.compareDocumentPosition(document.querySelector("main")!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    await table.click();
    await expect(page.locator(".viz-table tbody tr")).toHaveCount(7);
  });
});

test("zooming the surah ring keeps the ayah that is under the mouse", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 860 });
  // Each drawing of the whole-surah picture: where its centre is and how large it is, in CSS px.
  await page.addInitScript(() => {
    const drawn: { x: number; y: number; size: number }[] = [];
    (window as unknown as { __ring: typeof drawn }).__ring = drawn;
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      if (this.canvas.isConnected && args.length === 5 && args[3] === args[4]) {
        const ratio = this.canvas.width / this.canvas.clientWidth;
        const at = this.getTransform();
        drawn.push({ x: at.e / ratio, y: at.f / ratio, size: args[3] as number });
      }
      return (draw as (...a: unknown[]) => void).apply(this, args);
    } as typeof draw;
  });
  await page.goto("/en?viz=radial-sura&surah=2");
  const box = (await page.locator(".viz-canvas-stage canvas, canvas").first().boundingBox())!;
  const title = page.locator(".viz-tooltip-title");
  const y = box.y + box.height * 0.52;
  // Come in from the right, the side the ring used to turn away from, until an ayah answers.
  let x = 0;
  await expect(async () => {
    for (x = box.x + box.width - 40; x > box.x + box.width / 2; x -= 14) {
      await page.mouse.move(x, y);
      await page.waitForTimeout(60);
      if (await title.count()) break;
    }
    expect(await title.count()).toBe(1);
  }).toPass({ timeout: 40_000 });
  await page.mouse.move((x -= 30), y);
  await page.waitForTimeout(400);
  const ayah = await title.innerText();

  // One notch of the wheel is one movement, drawn in small steps, about the mouse.
  const drawings = () => page.evaluate(() => (window as unknown as { __ring: { x: number; y: number; size: number }[] }).__ring.splice(0));
  let rest = { x: 0, y: 0, size: 0 };
  for (const [delta, grows] of [[-100, Math.exp(0.18)], [100, Math.exp(-0.18)]] as const) {
    await page.waitForTimeout(300);
    rest = (await drawings()).pop() ?? rest;
    expect(rest.size).toBeGreaterThan(0);
    await page.mouse.wheel(0, delta);
    await page.waitForTimeout(450);
    const drawn = await drawings();
    // The sharp drawing at rest is a new picture, a pixel or two off in size: it is not a step.
    const steps = drawn.filter((step, i, all) => Math.abs(Math.log(step.size / (all[i - 1] ?? rest).size)) > 0.003);
    expect(steps.length).toBeGreaterThanOrEqual(5);
    let last = rest;
    for (const step of steps) {
      // A few percent a drawing, always the same way, never the notch's fifth in one go.
      expect(Math.abs(Math.log(step.size / last.size))).toBeLessThan(0.07);
      expect(step.size > last.size).toBe(delta < 0);
      // What was under the mouse is still under it.
      const scale = step.size / rest.size;
      expect(Math.abs(step.x + (x - box.x - rest.x) * scale - (x - box.x))).toBeLessThan(1);
      expect(Math.abs(step.y + (y - box.y - rest.y) * scale - (y - box.y))).toBeLessThan(1);
      last = step;
    }
    // And it is the same notch as ever.
    expect(drawn[drawn.length - 1].size / rest.size).toBeCloseTo(grows, 2);
    rest = drawn[drawn.length - 1];
  }
  // Firefox counts a notch in lines, and a screen scaled up gives fewer pixels: eased too. A trackpad's small step is not.
  for (const [deltaY, deltaMode, eased] of [[-3, 1, true], [3, 1, true], [-40, 0, true], [40, 0, true], [-8, 0, false], [8, 0, false]] as const) {
    await page.locator("canvas.radial-sura-map").dispatchEvent("wheel", { deltaY, deltaMode, clientX: x, clientY: y, bubbles: true, cancelable: true });
    await page.waitForTimeout(400);
    const drawn = await drawings();
    const steps = drawn.filter((step, i, all) => Math.abs(Math.log(step.size / (all[i - 1] ?? rest).size)) > 0.003);
    rest = drawn.pop() ?? rest;
    if (eased) expect(steps.length).toBeGreaterThanOrEqual(3);
    else expect(steps.length).toBe(1);
  }

  for (let i = 0; i < 16; i++) await page.mouse.wheel(0, -100);
  await page.waitForTimeout(300);
  await page.mouse.move(x + 1, y);
  await page.mouse.move(x, y);
  await page.waitForTimeout(400);
  await expect(title).toHaveText(ayah);
});

// The card of the view's column stands between the title row and the legend strip, whatever
// their heights are, and a long ayah scrolls inside it. 2:282 is the longest ayah there is.
for (const locale of ["en", "ar"]) {
  test(`the surah ring's card for a long ayah is not covered and scrolls (${locale})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 760 });
    await page.goto(`/${locale}?viz=radial-sura&surah=2&ayah=282`);
    const card = page.getByTestId("ring-ayah-card");
    const title = card.locator(".viz-tooltip-title");
    const lastRoot = card.locator("button").last();
    await expect(card.locator("p")).toBeVisible({ timeout: 60_000 });
    await expect(lastRoot).toBeAttached({ timeout: 60_000 });
    await expect(page.locator(".status-bar .thread")).toBeVisible();
    // The column follows the title row once its height is known.
    await page.waitForTimeout(600);

    // The title is there to be read: nothing lies over it.
    const covered = await title.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const points = [0.04, 0.25, 0.5, 0.75, 0.96].flatMap((x) => [0.2, 0.5, 0.8].map((y) => [box.left + box.width * x, box.top + box.height * y]));
      return points.filter(([x, y]) => !el.closest('[data-testid="ring-ayah-card"]')!.contains(document.elementFromPoint(x, y))).length;
    });
    expect(covered).toBe(0);

    const boxes = async () => ({
      card: (await card.boundingBox())!,
      row: (await page.locator(".status-bar").boundingBox())!,
      legend: (await page.locator(".viz-sidebar-stack .viz-legend").boundingBox())!,
    });
    const { card: at, row, legend } = await boxes();
    expect(at.y).toBeGreaterThanOrEqual(row.y + row.height + 7.5);
    expect(at.y + at.height).toBeLessThanOrEqual(legend.y - 7.5);
    // The legend is at the foot, under the card, not somewhere it cannot be overlapped.
    expect(legend.y).toBeGreaterThan(at.y);

    // Too long for the room it has: the wheel moves the card's text, down to its last root.
    expect(await card.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(100);
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await expect(card).toBeVisible();
    await expect(async () => {
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(150);
      const seen = await lastRoot.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const frame = el.closest('[data-testid="ring-ayah-card"]')!.getBoundingClientRect();
        return box.top >= frame.top && box.bottom <= frame.bottom && el === document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      });
      expect(seen).toBe(true);
    }).toPass({ timeout: 15_000 });
    // It is the same card in the same place, still clear of the strip.
    const after = await boxes();
    expect(after.card.y).toBeCloseTo(at.y, 0);
    expect(after.card.y + after.card.height).toBeLessThanOrEqual(after.legend.y - 7.5);
  });
}
