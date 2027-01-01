import type { Page } from "@playwright/test";

/**
 * How many controls a page shows: everything a reader can press that is in
 * the window and visible, left aside what every page has (the header, the
 * site's navigation, the footer). `picture` are those inside the picture
 * itself (an HTML button a view draws); `chrome` is all the rest.
 */
export async function countControls(page: Page): Promise<{ chrome: number; picture: number; names: string[] }> {
  return page.evaluate(() => {
    const SITE = ".site-header, .site-footer, .bottom-tab-bar, .journey-rail, [data-testid='site-nav'], .skip-link, [data-sonner-toaster], nextjs-portal";
    const found = Array.from(document.querySelectorAll<HTMLElement>("button, a[href], select, input, textarea, summary, [role='button'], [role='tab'], [role='switch'], [role='slider']"));
    const names: string[] = [];
    let chrome = 0;
    let picture = 0;
    for (const el of found) {
      if (el.closest(SITE)) continue;
      if (el instanceof SVGElement) continue;
      if ((el as HTMLButtonElement).disabled) continue;
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      const box = el.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) continue;
      if (box.bottom <= 0 || box.right <= 0 || box.top >= window.innerHeight || box.left >= window.innerWidth) continue;
      // A control nested in another (a link inside a row that is itself a button) counts once.
      if (el.parentElement?.closest("button, a[href], [role='button']")) continue;
      if (el.closest("main.immersive-viewport")) picture++;
      else {
        chrome++;
        names.push((el.getAttribute("data-testid") || el.getAttribute("aria-label") || el.textContent || el.className.toString()).trim().slice(0, 30));
      }
    }
    return { chrome, picture, names };
  });
}
