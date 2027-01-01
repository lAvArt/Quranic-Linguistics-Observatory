import { expect, test, type Page } from "@playwright/test";
import { VIZ_CATALOG } from "../../lib/config/vizCatalog";
import { DEFAULT_CUSTOM_COLOR_THEME } from "../../lib/theme/colorThemes";
import { corpusReady, skipWelcome } from "./shell-helpers";

/**
 * No control of the observatory may lie under another part of the page, or
 * outside the window: every view, at the sizes people use, in both languages
 * and both themes, with the panels shut and open.
 *
 * A control is tested at nine points, so one that is half covered fails too.
 * LAYOUT_VIEWS and LAYOUT_SIZES narrow a run, e.g. LAYOUT_VIEWS=knowledge-graph.
 */

const SIZES = [
  [1440, 900],
  [1280, 720],
  [1024, 768],
  [848, 726],
  [390, 664],
] as const;

const LOOKS = [
  ["ar", "dark"],
  ["ar", "light"],
  ["en", "dark"],
  ["en", "light"],
] as const;

/** Surah 63 has a long name in both languages; the root keeps the root views full. */
const SELECTION = "surah=63&root=%D8%B1%D8%AD%D9%85";

const onlyViews = process.env.LAYOUT_VIEWS?.split(",");
const onlySizes = process.env.LAYOUT_SIZES?.split(",");

interface Fault {
  control: string;
  fault: string;
}

/** Runs in the page: every visible control that is covered or outside the window. */
function findFaults(): Fault[] {
  const name = (el: Element) => {
    const id = el.getAttribute("data-testid") ?? el.getAttribute("aria-label") ?? (el.textContent ?? "").trim().slice(0, 30);
    const cls = typeof el.className === "string" && el.className ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}` : "";
    return `${el.tagName.toLowerCase()}${cls}${id ? ` "${id}"` : ""}`;
  };
  const width = document.documentElement.clientWidth;
  const height = window.innerHeight;
  // An open sheet on a phone is the page for as long as it is open.
  const phone = width <= 980;
  const sheet = phone ? document.querySelector('.viz-sidebar-stack[data-open="true"], .context-drawer.open, [aria-modal="true"]') : null;

  const faults: Fault[] = [];
  const controls = document.querySelectorAll<HTMLElement>(
    'button, a[href], select, input:not([type="hidden"]), textarea, summary, [role="button"], [role="tab"], [role="switch"], [role="radio"], [role="option"]',
  );
  for (const el of controls) {
    if (!(el instanceof HTMLElement) || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    if (el.closest('[aria-hidden="true"], [inert]')) continue;
    if (sheet && !sheet.contains(el)) continue;
    const style = getComputedStyle(el);
    if (style.pointerEvents === "none") continue;
    const rect = el.getBoundingClientRect();
    // Text for screen readers only, and the skip link until it is focused.
    if (rect.width < 4 || rect.height < 4 || el.matches(".sr-only, .cr-sr, .fq-sr, .skip-link")) continue;

    // The part of it that its scrolling ancestors let through.
    let left = rect.left;
    let top = rect.top;
    let right = rect.right;
    let bottom = rect.bottom;
    let scrolls = false;
    for (let up = el.parentElement; up && up !== document.documentElement; up = up.parentElement) {
      const s = getComputedStyle(up);
      if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      if (up === document.body) continue;
      const box = up.getBoundingClientRect();
      const canScroll = (overflow: string) => overflow === "auto" || overflow === "scroll";
      if ((canScroll(s.overflowY) && up.scrollHeight > up.clientHeight + 1) || (canScroll(s.overflowX) && up.scrollWidth > up.clientWidth + 1)) scrolls = true;
      left = Math.max(left, box.left);
      top = Math.max(top, box.top);
      right = Math.min(right, box.right);
      bottom = Math.min(bottom, box.bottom);
    }
    if (right - left < 4 || bottom - top < 4) continue; // scrolled out of its list

    if (left < -1 || top < -1 || right > width + 1 || bottom > height + 1) {
      faults.push({ control: name(el), fault: `outside the window (${Math.round(left)},${Math.round(top)} to ${Math.round(right)},${Math.round(bottom)} in ${width}x${height})` });
      continue;
    }
    // What scrolls can be scrolled clear of whatever floats over its container.
    if (scrolls) continue;

    const label = el.closest("label");
    // Drawn, in place, and deaf: a press goes through it to what is behind.
    if (getComputedStyle(el).pointerEvents === "none") {
      faults.push({ control: name(el), fault: "does not take presses (pointer-events: none)" });
      continue;
    }
    let covered: Element | null = null;
    for (const fx of [0.12, 0.5, 0.88]) {
      for (const fy of [0.15, 0.5, 0.85]) {
        const x = left + (right - left) * fx;
        const y = top + (bottom - top) * fy;
        const hit = document.elementFromPoint(x, y);
        if (!hit || el.contains(hit) || hit.contains(el) || (label && label.contains(hit))) continue;
        // A label laid over its own field belongs to it.
        if (hit instanceof HTMLLabelElement && hit.control === el) continue;
        covered = hit;
      }
    }
    if (covered) faults.push({ control: name(el), fault: `covered by ${name(covered)}` });
  }
  return faults;
}

async function settle(page: Page) {
  // Panels slide for 300 ms; a camera refit follows them.
  await page.waitForTimeout(700);
}

/** Press a shell button; one that cannot be pressed is itself a fault. */
async function press(page: Page, target: ReturnType<Page["locator"]>, where: string, problems: string[]) {
  try {
    await target.click({ timeout: 5_000 });
  } catch {
    problems.push(`${where}: could not be pressed`);
  }
  await settle(page);
}

async function check(page: Page, where: string, problems: string[]) {
  const faults = await page.evaluate(findFaults);
  for (const fault of faults) problems.push(`${where}: ${fault.control} is ${fault.fault}`);
}

for (const entry of VIZ_CATALOG) {
  if (onlyViews && !onlyViews.includes(entry.mode)) continue;
  for (const [locale, theme] of LOOKS) {
    test(`${entry.mode} ${locale} ${theme}: no control is covered or outside the window`, async ({ page, context, baseURL }) => {
      test.setTimeout(240_000);
      await skipWelcome(page);
      await context.addCookies([
        {
          name: "quran-corpus-theme",
          value: encodeURIComponent(JSON.stringify({ theme, colorThemeId: "teal-amber", customColorTheme: DEFAULT_CUSTOM_COLOR_THEME })),
          url: baseURL!,
        },
      ]);
      await page.addInitScript((chosen) => {
        localStorage.setItem("quran-corpus-viz-state", JSON.stringify({ theme: chosen, colorThemeId: "teal-amber" }));
        localStorage.removeItem("quran-corpus-view-options");
      }, theme);

      const problems: string[] = [];
      for (const [width, height] of SIZES) {
        if (onlySizes && !onlySizes.includes(`${width}x${height}`)) continue;
        const at = `${width}x${height}`;
        await page.setViewportSize({ width, height });
        await page.goto(`/${locale}?viz=${entry.mode}&${SELECTION}`);
        await corpusReady(page);
        await settle(page);
        expect(await page.evaluate(() => document.documentElement.dataset.theme ?? document.documentElement.className), "theme").toContain(theme);

        const options = page.getByTestId("mobile-viz-bar-legend");
        const phone = width <= 980;
        const details = phone ? page.getByTestId("mobile-viz-bar-tools") : page.locator(".drawer-edge-handle");
        const detailsOpen = () => page.locator(".context-drawer.open").count();

        // The reader on a phone has no panels to open: a button not shown is not pressed.
        // A link that names a root opens the details on a desktop: shut them first.
        if (!phone && (await detailsOpen())) await press(page, details, `${at} shutting the details`, problems);
        await check(page, `${at} at rest`, problems);

        if (await options.isVisible()) {
          await press(page, options, `${at} opening the options`, problems);
          await check(page, `${at} options open`, problems);
          if (phone) await page.keyboard.press("Escape");
          else await press(page, options, `${at} shutting the options`, problems);
          await settle(page);
        }

        if (await details.isVisible()) {
          await press(page, details, `${at} opening the details`, problems);
          await check(page, `${at} details open`, problems);
          if (!phone && width >= 1200 && (await options.isVisible())) {
            await press(page, options, `${at} opening the options beside the details`, problems);
            await check(page, `${at} both open`, problems);
          }
        }
      }
      expect(problems, problems.join("\n")).toEqual([]);
    });
  }
}
