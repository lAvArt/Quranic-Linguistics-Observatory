import type { VisualizationMode } from "@/lib/schema/visualizationTypes";

/** What a reader is looking at: the whole text, one surah or ayah, or one root. */
export type VizGroup = "quran" | "surah" | "root";

export interface VizCatalogEntry {
  mode: VisualizationMode;
  group: VizGroup;
  /** The selection the view is about. The picker shows it beside the name; a
   *  view whose need is unmet still opens, on its own example or prompt. */
  needs: "none" | "surah" | "ayah" | "root";
  /** Offered in the picker. The rest keep their links, embeds and stored
   *  state, and appear as the current item while open. */
  listed: boolean;
  /** The picture can be coloured by word type, frequency or root. Where it
   *  cannot, the switch is not offered. */
  colours: boolean;
}

/**
 * Every view the viewport can render, in the order the picker shows them. The
 * picker reads this list, and its wording is `VizCatalog.<mode>.name` / `.question`.
 */
export const VIZ_CATALOG = [
  { mode: "corpus-architecture", group: "quran", needs: "none", listed: true, colours: true },
  { mode: "surah-distribution", group: "quran", needs: "none", listed: true, colours: true },
  { mode: "radial-sura", group: "surah", needs: "surah", listed: true, colours: true },
  { mode: "dependency-tree", group: "surah", needs: "ayah", listed: true, colours: true },
  { mode: "root-network", group: "surah", needs: "surah", listed: true, colours: true },
  { mode: "sankey-flow", group: "root", needs: "root", listed: true, colours: true },
  { mode: "collocation-network", group: "root", needs: "root", listed: true, colours: false },
  { mode: "concordance-rings", group: "root", needs: "root", listed: true, colours: false },
  { mode: "knowledge-graph", group: "root", needs: "none", listed: false, colours: false },
] as const satisfies readonly VizCatalogEntry[];

/**
 * Views that were taken out. A link or stored state that still names one
 * opens the view that took its place, with the same surah and root.
 */
export const RETIRED_VIEWS: Readonly<Record<string, VisualizationMode>> = {
  "arc-flow": "root-network",
};

export type CatalogVizMode = (typeof VIZ_CATALOG)[number]["mode"];

export const VIZ_GROUPS: readonly VizGroup[] = ["quran", "surah", "root"];

export function vizCatalogEntry(mode: VisualizationMode): VizCatalogEntry | undefined {
  return VIZ_CATALOG.find((entry) => entry.mode === mode);
}

export function listedViews(group: VizGroup): VizCatalogEntry[] {
  return VIZ_CATALOG.filter((entry) => entry.listed && entry.group === group);
}
