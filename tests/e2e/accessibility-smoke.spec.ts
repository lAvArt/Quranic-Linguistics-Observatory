import { expect, test } from "@playwright/test";
import en from "../../messages/en.json";
import { OBSERVATORY, skipWelcome } from "./shell-helpers";

test.describe("accessibility smoke", () => {
  test.beforeEach(async ({ page }) => {
    await skipWelcome(page);
  });

  test("explore exposes landmarks and keyboard-reachable mode navigation", async ({ page }) => {
    // Bare /en is the minimal search-first landing (no shell); the
    // observatory shell mounts when a viz is requested.
    await page.goto(OBSERVATORY);

    const modeNav = page.getByRole("navigation", { name: en.JourneyRail.label });
    const exploreLink = page.getByTestId("app-mode-link-explore").filter({ visible: true });

    await expect(modeNav).toBeVisible();
    // Only what is shown: while a page streams in, Next keeps a second, hidden copy for a moment.
    await expect(page.locator("main[data-tour-id='main-viewport']").filter({ visible: true })).toHaveCount(1);
    await exploreLink.focus();
    await expect(exploreLink).toBeFocused();
  });

  test("search exposes a labeled search input and primary heading", async ({ page }) => {
    await page.goto("/en/search");

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("combobox", { name: /search roots, words, meanings/i }).first()).toBeVisible();
    const modeNav = page.getByTestId("app-mode-nav").filter({ visible: true });
    await expect(modeNav).toHaveCount(1);
    await expect(modeNav).toHaveAttribute("aria-label", en.JourneyRail.label);
  });

  test("auth login exposes labeled inputs and tabbed auth navigation", async ({ page }) => {
    await page.goto("/en/auth/login");

    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
    await expect(page.getByRole("tab", { name: /sign in/i })).toBeVisible();
    await expect(page.getByRole("tab", { name: /sign up/i })).toBeVisible();
    await expect(page.getByLabel(/email address/i)).toBeVisible();
    await expect(page.getByLabel(/^password$/i)).toBeVisible();
  });
});
