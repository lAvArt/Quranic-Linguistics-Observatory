import type { VisualizationMode } from "@/lib/schema/visualizationTypes";
import { readLastRead } from "@/lib/viz/readerText";

export const LAST_PLACES_KEY = "quran-corpus-last-places";

/** Where the reader stopped reading (the reader itself records that), and the
 *  last chart they had open. */
export interface LastPlaces {
  read?: { surah: number; ayah?: number };
  chart?: VisualizationMode;
}

export function readLastPlaces(): LastPlaces {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(LAST_PLACES_KEY) ?? "{}");
    const chart = stored && typeof stored === "object" ? (stored as LastPlaces).chart : undefined;
    return { chart, read: readLastRead() ?? undefined };
  } catch {
    return { read: readLastRead() ?? undefined };
  }
}

export function rememberChart(chart: VisualizationMode) {
  try {
    window.localStorage.setItem(LAST_PLACES_KEY, JSON.stringify({ chart }));
  } catch {
    // Private mode or full storage: the tabs fall back to their first page.
  }
}
