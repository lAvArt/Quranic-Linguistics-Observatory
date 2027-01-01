import type { VisualizationMode } from "@/lib/schema/visualizationTypes";

/**
 * The thread: what a reader can do next with the thing they pressed.
 *
 * A step is one of the views, opened on that same thing. The offer is short,
 * never the view already open, and never a view that would have nothing to
 * show. Pure: no DOM, no React.
 */

/** What was pressed. A word carries its ayah, and its root when it has one. */
export type Thing =
  | { kind: "root"; root: string }
  | { kind: "word"; tokenId: string; root: string | null; sura: number; ayah: number }
  | { kind: "ayah"; sura: number; ayah: number }
  | { kind: "surah"; sura: number };

export type StepId =
  | "rootEverywhere"
  | "rootCompanions"
  | "rootForms"
  | "rootInSurah"
  | "ayahRead"
  | "ayahInSurah"
  | "surahRing"
  | "surahRoots"
  | "surahFirstAyah";

/** The selection a step arrives with. What it leaves out stays as it is. */
export interface StepSelection {
  surahId?: number;
  ayah?: number;
  root?: string;
}

export interface Step {
  id: StepId;
  mode: VisualizationMode;
  selection: StepSelection;
}

export interface StepContext {
  /** The view on screen: a step never leads to it. */
  mode: VisualizationMode;
  /** The surah on screen. */
  surahId: number;
  /** Whether a root occurs in a surah; a step into a surah needs it there. */
  rootInSurah: (root: string, surahId: number) => boolean;
}

/** The most steps offered at once. */
export const MAX_STEPS = 3;

const STEP_MODE: Record<StepId, VisualizationMode> = {
  rootEverywhere: "corpus-architecture",
  rootCompanions: "collocation-network",
  rootForms: "sankey-flow",
  rootInSurah: "radial-sura",
  ayahRead: "dependency-tree",
  ayahInSurah: "radial-sura",
  surahRing: "radial-sura",
  surahRoots: "root-network",
  surahFirstAyah: "dependency-tree",
};

/** Views about one surah: there "in this surah" means something. */
const SURAH_VIEWS: readonly VisualizationMode[] = ["radial-sura", "root-network", "dependency-tree"];

function candidates(thing: Thing, context: StepContext): [StepId, StepSelection][] {
  switch (thing.kind) {
    case "root": {
      const { root } = thing;
      const list: [StepId, StepSelection][] = [
        ["rootEverywhere", { root }],
        ["rootCompanions", { root }],
        ["rootForms", { root }],
      ];
      // Coming from a surah, its own ayahs with the root come first.
      if (context.rootInSurah(root, context.surahId)) {
        const inSurah: [StepId, StepSelection] = ["rootInSurah", { root, surahId: context.surahId }];
        if (SURAH_VIEWS.includes(context.mode)) list.unshift(inSurah);
        else list.push(inSurah);
      }
      return list;
    }
    case "word": {
      const here = { surahId: thing.sura, ayah: thing.ayah };
      if (!thing.root) return [["ayahRead", here], ["ayahInSurah", here]];
      return [
        ["ayahRead", here],
        ["rootCompanions", { root: thing.root }],
        ["rootEverywhere", { root: thing.root }],
        ["rootForms", { root: thing.root }],
      ];
    }
    case "ayah": {
      const here = { surahId: thing.sura, ayah: thing.ayah };
      return [["ayahRead", here], ["ayahInSurah", here], ["surahRoots", { surahId: thing.sura }]];
    }
    case "surah":
      return [
        ["surahRing", { surahId: thing.sura }],
        ["surahRoots", { surahId: thing.sura }],
        ["surahFirstAyah", { surahId: thing.sura, ayah: 1 }],
      ];
  }
}

export function stepsFor(thing: Thing | null, context: StepContext): Step[] {
  if (!thing) return [];
  return candidates(thing, context)
    .map(([id, selection]) => ({ id, mode: STEP_MODE[id], selection }))
    .filter((step) => step.mode !== context.mode)
    .slice(0, MAX_STEPS);
}
