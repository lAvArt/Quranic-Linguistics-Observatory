import { expect, test, type Page } from "@playwright/test";
import { corpusReady, expectParams, param, skipWelcome } from "./shell-helpers";

const ring = (page: Page) => page.locator("canvas.radial-sura-map");

async function open(page: Page, url: string) {
  await skipWelcome(page);
  await page.goto(url);
  await corpusReady(page);
  await expect(ring(page)).toHaveAttribute("data-ayahs", /[1-9]/);
}

/** How much of the canvas has been drawn on, 0 to 1. */
const inked = (page: Page) =>
  ring(page).evaluate((el) => {
    const canvas = el as HTMLCanvasElement;
    const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    let on = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 20) on++;
    return on / (data.length / 4);
  });

test("draws all 286 ayahs of Al-Baqarah, and never empties while zooming", async ({ page }) => {
  await open(page, "/ar?viz=radial-sura&surah=2");
  await expect(ring(page)).toHaveAttribute("data-ayahs", "286");
  await expect.poll(() => inked(page)).toBeGreaterThan(0.01);
  // Aimed at the corner, beside the ring: it must still land on words.
  const box = (await ring(page).boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.25);
  for (let i = 0; i < 24; i++) await page.mouse.wheel(0, -100);
  await expect.poll(() => inked(page)).toBeGreaterThan(0.01);
});

test("the arrow keys step through the ayahs and a press on a word selects it", async ({ page }) => {
  await open(page, "/en?viz=radial-sura&surah=2");
  await ring(page).focus();
  await page.keyboard.press("ArrowDown");
  await expectParams(page, { ayah: "1" });
  await page.keyboard.press("ArrowDown");
  await expectParams(page, { ayah: "2" });
  await page.waitForTimeout(1200);
  // Words sit side by side along the level line; press until one with a root is met.
  const box = (await ring(page).boundingBox())!;
  for (let dx = 560; dx >= -200 && !param(page, "root"); dx -= 50) {
    await page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2);
    await page.waitForTimeout(300);
  }
  expect(param(page, "root")).toBeTruthy();
  await expect(page.getByTestId("selection-chip-root")).toBeVisible();
});

test("an ayah named in the address opens at reading size", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/ar?viz=radial-sura&surah=2&ayah=255");
  await expect.poll(() => inked(page)).toBeGreaterThan(0.04);
  await expectParams(page, { ayah: "255" });
});
