"use client";

import { useCallback, useState } from "react";
import { trackModeSwitched } from "@/lib/analytics/events";
import { RETIRED_VIEWS, VIZ_CATALOG, vizCatalogEntry } from "@/lib/config/vizCatalog";
import type { ExperienceLevel } from "@/lib/schema/experience";
import type { VisualizationMode } from "@/lib/schema/visualizationTypes";

/**
 * Every mode the viewport can actually render. Deep links (AppShell) and
 * stored state are checked against it, so an old or misspelt mode can never
 * leave the reader on an empty canvas.
 */
export const ALL_VIZ_MODES: VisualizationMode[] = VIZ_CATALOG.map((entry) => entry.mode);

export function isRenderableVizMode(value: unknown): value is VisualizationMode {
  return ALL_VIZ_MODES.includes(value as VisualizationMode);
}

/** The view a link or stored state names: itself, the view that replaced it, or none. */
export function renderableVizMode(value: unknown): VisualizationMode | null {
  if (isRenderableVizMode(value)) return value;
  return typeof value === "string" && Object.hasOwn(RETIRED_VIEWS, value) ? RETIRED_VIEWS[value] : null;
}

export interface VizModeState {
  vizMode: VisualizationMode;
  /** Gates the advanced controls inside a view, never which views exist. */
  experienceLevel: ExperienceLevel;
  vizSuggestion: { mode: VisualizationMode; reason: string } | null;

  setVizMode: (mode: VisualizationMode) => void;
  setExperienceLevel: (level: ExperienceLevel) => void;
  setVizSuggestion: (suggestion: { mode: VisualizationMode; reason: string } | null) => void;

  handleExperienceLevelChange: (level: ExperienceLevel) => void;
  handleDismissVizSuggestion: () => void;
  suggestVisualization: (context: {
    root?: string | null;
    surahId?: number;
    ayah?: number | null;
  }) => void;
}

/**
 * Manages visualization mode, experience level and viz suggestion state.
 * Cross-cutting handlers (handleVizModeChange, handleAcceptVizSuggestion) stay
 * in the composing controller since they touch selection state.
 */
export function useVizModeState(): VizModeState {
  const [vizMode, setVizMode] = useState<VisualizationMode>("radial-sura");
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>("beginner");
  const [vizSuggestion, setVizSuggestion] = useState<{
    mode: VisualizationMode;
    reason: string;
  } | null>(null);

  const suggestVisualization = useCallback(
    (context: { root?: string | null; surahId?: number; ayah?: number | null }) => {
      const group = vizCatalogEntry(vizMode)?.group;
      // The surah's root network already answers "what about this root?".
      if (context.root && group !== "root" && vizMode !== "root-network") {
        setVizSuggestion({ mode: "sankey-flow", reason: "vizSuggestion.traceRoot" });
        return;
      }
      if (context.surahId && group !== "surah") {
        setVizSuggestion({ mode: "radial-sura", reason: "vizSuggestion.exploreSurah" });
        return;
      }
      if (context.ayah && group !== "surah") {
        setVizSuggestion({ mode: "dependency-tree", reason: "vizSuggestion.analyzeAyah" });
        return;
      }
      setVizSuggestion(null);
    },
    [vizMode]
  );

  const handleExperienceLevelChange = useCallback(
    (level: ExperienceLevel) => {
      if (level !== experienceLevel) {
        trackModeSwitched(experienceLevel, level);
      }
      setExperienceLevel(level);
    },
    [experienceLevel]
  );

  const handleDismissVizSuggestion = useCallback(() => {
    setVizSuggestion(null);
  }, []);

  return {
    vizMode,
    experienceLevel,
    vizSuggestion,
    setVizMode,
    setExperienceLevel,
    setVizSuggestion,
    handleExperienceLevelChange,
    handleDismissVizSuggestion,
    suggestVisualization,
  };
}
