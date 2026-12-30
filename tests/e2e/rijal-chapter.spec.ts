import { expect, test, type Page } from "@playwright/test";

// Same gate as rijal.spec.ts: these pages exist only when the data mode is on.
test.skip(process.env.RIJAL_DATA_MODE !== "fixture", "Needs a server started with RIJAL_DATA_MODE=fixture");
test.use({ contextOptions: { reducedMotion: "reduce" } });

const onward = (page: Page) => page.locator(".jr-row .jr-main").click();
const known = (page: Page) => page.locator(".ch-chain .ch-lit");

test("a chain is found link by link, and kept when one comes back", async ({ page }) => {
  await page.goto("/en/rijal/chapter");
  await page.getByRole("button", { name: "Begin the case" }).click();

  // The wrong person is answered with the years, and can be followed by another.
  await page.getByRole("button", { name: /al-Layth/ }).click();
  await expect(page.getByText("19 years apart")).toBeVisible();
  await page.getByRole("button", { name: /Qutayba/ }).click();
  await expect(page.getByText("46 years together")).toBeVisible();
  await onward(page);

  await page.getByRole("button", { name: "Both of them came to Baghdad." }).click();
  await expect(page.getByText("True, but not proof")).toBeVisible();
  await expect(page.locator(".jr-row .jr-main")).toHaveCount(0);
  await expect(known(page)).toHaveCount(1);
  await page.getByRole("button", { name: /question he himself put/ }).click();
  await expect(page.locator(".ch-right")).toHaveText(/question he himself put/);
  await onward(page);
  await expect(known(page)).toHaveCount(2);
  await expect(page.locator(".ch-silent")).toHaveCount(2);

  await page.reload();
  await page.getByRole("button", { name: "Continue the case" }).click();
  await expect(page.getByRole("heading", { name: /heard from/ })).toBeVisible();
  await onward(page);

  for (const [who, proof] of [[/al-Layth/, /A book tells/], [/al-Zuhri/, /names the town, the year/]] as const) {
    await page.locator(".ch-people").getByRole("button", { name: who }).click();
    await onward(page);
    await page.getByRole("button", { name: proof }).click();
    await onward(page);
    await onward(page);
  }

  // Nobody may judge before all have been heard.
  await expect(page.getByRole("button", { name: "The scholars differ" })).toHaveCount(0);
  for (let i = 0; i < 4; i++) await page.locator(".ch-voices button").first().click();
  await page.getByRole("button", { name: "He certainly heard from him" }).click();
  await expect(page.getByText("Not quite")).toBeVisible();
  await page.getByRole("button", { name: "The scholars differ" }).click();
  await onward(page);
  await page.getByRole("button", { name: "Salim", exact: true }).click();
  await onward(page);
  await expect(known(page)).toHaveCount(6);
  await onward(page);
  await expect(page.getByRole("heading", { name: "This is how it arrived" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Dare a friend" })).toBeVisible();
});

test("starting over asks first", async ({ page }) => {
  await page.goto("/ar/rijal/chapter");
  await page.evaluate(() => localStorage.setItem("rijal-chapter:bukhari", JSON.stringify({ at: 2, phase: "who" })));
  await page.reload();
  await page.getByRole("button", { name: "ابدأ من جديد" }).click();
  await page.getByRole("button", { name: "اضغط ثانية لمحو التحقيق" }).click();
  await expect(page.locator(".jr-kicker")).toHaveText("الحلقة 1 من 4");
});

for (const [name, width, height] of [["a phone", 360, 740], ["a phone held sideways", 780, 360]] as const) {
  test(`everything fits on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/en/rijal/chapter");
    await page.getByRole("button", { name: "Begin the case" }).click();
    await page.getByRole("button", { name: /Qutayba/ }).click();
    const button = page.locator(".jr-row .jr-main");
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport();
    expect(await page.evaluate(() => [...document.querySelectorAll(".jr-body, .ch-chain")].filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className))).toEqual([]);
  });
}

for (const [width, height] of [[1440, 860], [1366, 650], [1024, 700]] as const) {
  test(`question, choices and evidence are all in sight at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/en/rijal/chapter");
    await page.getByRole("button", { name: "Begin the case" }).click();
    await page.getByRole("button", { name: /Qutayba/ }).click();
    await expect(page.locator(".ch-people button").last()).toBeInViewport({ ratio: 1 });
    await onward(page);
    await page.getByRole("button", { name: /question he himself put/ }).click();
    await expect(page.getByText("That is the proof")).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".jr-row .jr-main")).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".ch-choices button").last()).toBeInViewport({ ratio: 1 });
  });
}
