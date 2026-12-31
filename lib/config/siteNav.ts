import type { IconName } from "@/components/ui/Icon";
import { SURAH_NAMES } from "@/lib/data/surahData";
import type { LastPlaces } from "@/lib/hooks/useLastPlaces";
import { renderableVizMode } from "@/lib/hooks/useVizModeState";

export type SiteNavId = "quran" | "search" | "explore" | "study" | "quiz";

/** The reader's view id. Every other view is a chart. */
export const READER_MODE = "dependency-tree";
export const FIRST_CHART = "surah-distribution";

/** The site's destinations: the phone tab bar and the desktop rail. */
export const SITE_NAV: readonly { id: SiteNavId; icon: IconName; path?: string; phone: boolean }[] = [
  { id: "quran", icon: "quran", phone: true },
  { id: "search", icon: "search", path: "/search", phone: true },
  { id: "explore", icon: "explore", phone: true },
  { id: "study", icon: "study", path: "/study", phone: true },
  { id: "quiz", icon: "quiz", path: "/quiz", phone: false },
];

/** Storage may hold anything; a place that does not exist is no place. */
export function readingPlace({ read }: LastPlaces): { surah: number; ayah?: number } {
  const verses = read && SURAH_NAMES[read.surah]?.verses;
  if (!read || !verses) return { surah: 1 };
  const ayah = read.ayah;
  return ayah && Number.isInteger(ayah) && ayah >= 1 && ayah <= verses ? { surah: read.surah, ayah } : { surah: read.surah };
}

export function chartPlace({ chart }: LastPlaces) {
  const view = renderableVizMode(chart);
  return view && view !== READER_MODE ? view : FIRST_CHART;
}

export function siteNavHref(id: SiteNavId, places: LastPlaces): string {
  if (id === "quran") {
    const { surah, ayah } = readingPlace(places);
    return `/?viz=${READER_MODE}&surah=${surah}${ayah ? `&ayah=${ayah}` : ""}`;
  }
  if (id === "explore") return `/?viz=${chartPlace(places)}`;
  return SITE_NAV.find((item) => item.id === id)?.path ?? "/";
}

/** Which destination an address belongs to. The landing page is none of them. */
export function siteNavAt(pathname: string, viz: string | null): SiteNavId | null {
  if (pathname === "/") return viz === null ? null : viz === READER_MODE ? "quran" : "explore";
  return SITE_NAV.find(({ path }) => path && (pathname === path || pathname.startsWith(`${path}/`)))?.id ?? null;
}

/**
 * Asks the observatory, when it is on screen, to go somewhere without leaving
 * the page, so what is selected comes along. It cancels the event if it does.
 */
export const SITE_NAV_EVENT = "site:navigate";
