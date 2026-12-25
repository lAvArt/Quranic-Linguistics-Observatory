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
}

/**
 * Every view the viewport can render, in the order the picker shows them. The
 * picker reads this list, and its wording is `VizCatalog.<mode>.name` / `.question`.
 */
export const VIZ_CATALOG = [
  { mode: "corpus-architecture", group: "quran", needs: "none", listed: true },
  { mode: "surah-distribution", group: "quran", needs: "none", listed: true },
  { mode: "radial-sura", group: "surah", needs: "surah", listed: true },
  { mode: "dependency-tree", group: "surah", needs: "ayah", listed: true },
  { mode: "root-network", group: "surah", needs: "surah", listed: true },
  { mode: "sankey-flow", group: "root", needs: "root", listed: true },
  { mode: "collocation-network", group: "root", needs: "root", listed: true },
  { mode: "concordance-rings", group: "root", needs: "root", listed: true },
  { mode: "arc-flow", group: "surah", needs: "surah", listed: false },
  { mode: "knowledge-graph", group: "root", needs: "none", listed: false },
] as const satisfies readonly VizCatalogEntry[];

export type CatalogVizMode = (typeof VIZ_CATALOG)[number]["mode"];

export const VIZ_GROUPS: readonly VizGroup[] = ["quran", "surah", "root"];

export function vizCatalogEntry(mode: VisualizationMode): VizCatalogEntry | undefined {
  return VIZ_CATALOG.find((entry) => entry.mode === mode);
}

export function listedViews(group: VizGroup): VizCatalogEntry[] {
  return VIZ_CATALOG.filter((entry) => entry.listed && entry.group === group);
}
