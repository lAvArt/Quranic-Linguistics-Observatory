"use client";

import { useEffect, useState } from "react";
import { renderableVizMode } from "@/lib/hooks/useVizModeState";
import { SURAH_NAMES } from "@/lib/data/surahData";
import type { RecentExplorationState } from "@/lib/schema/appShell";

export const RECENT_EXPLORATION_KEY = "quran-corpus-recent-exploration";

export function readRecentExplorationState(): RecentExplorationState | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(RECENT_EXPLORATION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as RecentExplorationState;
  } catch {
    return null;
  }
}

/** Where the reader last was, as the address that opens it again. Storage may name a view or a surah that does not exist. */
export function lastPlace(state: RecentExplorationState | null) {
  const view = renderableVizMode(state?.lastVisualizationMode);
  if (!state || !view) return null;
  const surah = state.lastSurahId && SURAH_NAMES[state.lastSurahId] ? state.lastSurahId : undefined;
  const ayah = surah && state.lastAyah && state.lastAyah <= SURAH_NAMES[surah].verses ? state.lastAyah : undefined;
  const root = state.lastRoot || undefined;
  const query = [`viz=${view}`, surah && `surah=${surah}`, ayah && `ayah=${ayah}`, root && `root=${encodeURIComponent(root)}`].filter(Boolean);
  return { view, surah, root, href: `/?${query.join("&")}` };
}

export function writeRecentExplorationState(state: RecentExplorationState) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(RECENT_EXPLORATION_KEY, JSON.stringify(state));
  } catch {
    // Ignore localStorage errors.
  }
}

export function useRecentExplorationState() {
  const [recentExploration, setRecentExploration] = useState<RecentExplorationState | null>(null);

  useEffect(() => {
    setRecentExploration(readRecentExplorationState());

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== RECENT_EXPLORATION_KEY) return;
      setRecentExploration(readRecentExplorationState());
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  return recentExploration;
}
