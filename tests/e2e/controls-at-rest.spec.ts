import { expect, test } from "@playwright/test";
import { VIZ_CATALOG } from "../../lib/config/vizCatalog";
import { countControls } from "./controls";
import { corpusReady, skipWelcome } from "./shell-helpers";

/**
 * A newcomer's first look: a graph page at rest shows a handful of controls
 * and one sentence saying what to press. Everything else waits behind
 * "view options" or comes with a press. The site's own header, navigation
 * and footer are not counted, nor is what the picture itself draws.
 */

const SCREENS = [
  ["a desk", { viewport: { width: 1366, height: 768 } }, 8],
  ["a phone", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, 5],
] as const;

for (const [screen, options, most] of SCREENS) {
  test.describe(`controls at rest on ${screen}`, () => {
    test.use(options);

    test(`every graph page shows at most ${most}, and says what to press`, async ({ page }) => {
      test.setTimeout(240_000);
      await skipWelcome(page);
      const counts: Record<string, number> = {};
      for (const { mode } of VIZ_CATALOG) {
        await page.goto(`/ar?viz=${mode}&surah=2`);
        await corpusReady(page);
        await expect(page.locator(`.immersive-dashboard[data-view="${mode}"]`).last()).toBeVisible();
        await page.waitForTimeout(1500);
        const { chrome, names } = await countControls(page);
        counts[mode] = chrome;
        expect(chrome, `${mode}: ${names.join(" | ")}`).toBeLessThanOrEqual(most);
        // The reader on a phone has its own bar and says it there.
        if (mode !== "dependency-tree" || screen === "a desk") await expect(page.getByTestId("thread-invite"), mode).not.toBeEmpty();
      }
      console.log(screen, JSON.stringify(counts));
    });
  });
}
