"use client";

import { useMemo, useState } from "react";
import type { CorpusToken } from "@/lib/schema/types";
import { parseAyahFocusId } from "@/lib/viz/focusId";

export interface SelectionState {
  selectedSurahId: number;
  selectedRoot: string | null;
  selectedLemma: string | null;
  focusedTokenId: string | null;
  hoverTokenId: string | null;
  searchLockedRoot: string | null;

  // Computed
  focusedToken: CorpusToken | null;
  inspectorToken: CorpusToken | null;
  inspectorMode: "hover" | "focus" | "idle";
  selectedAyahInSurah: number | null;
  selectedRootValue: string | null;
  selectedLemmaValue: string | null;
  representativeToken: CorpusToken | null;
  inspectorTokenFinal: CorpusToken | null;
  inspectorModeFinal: "hover" | "focus" | "idle";
  tokenById: Map<string, CorpusToken>;

  // Setters
  setSelectedSurahId: (id: number) => void;
  setSelectedRoot: (root: string | null) => void;
  setSelectedLemma: (lemma: string | null) => void;
  setFocusedTokenId: (id: string | null) => void;
  setHoverTokenId: (id: string | null) => void;
  setSearchLockedRoot: (root: string | null) => void;
}

/**
 * The token a focus id stands for. An ayah id (`S:A:0`) names no word, so it
 * shows the first word carrying the pinned root, or the ayah's first word when
 * the root is not in it. Null until the ayah's words are loaded.
 */
export function resolveFocusedToken(
  focusId: string | null,
  tokenById: ReadonlyMap<string, CorpusToken>,
  pinnedRoot: string | null
): CorpusToken | null {
  if (!focusId) return null;
  const ayah = parseAyahFocusId(focusId);
  if (!ayah) return tokenById.get(focusId) ?? null;

  const wordAt = (position: number) => tokenById.get(`${ayah.sura}:${ayah.ayah}:${position}`);
  const first = wordAt(1) ?? null;
  if (!pinnedRoot) return first;
  for (let position = 1, word = first; word; word = wordAt(++position) ?? null) {
    if (word.root === pinnedRoot) return word;
  }
  return first;
}

export function useSelectionState(allTokens: CorpusToken[]): SelectionState {
  const [selectedSurahId, setSelectedSurahId] = useState<number>(1);
  const [selectedRoot, setSelectedRoot] = useState<string | null>(null);
  const [selectedLemma, setSelectedLemma] = useState<string | null>(null);
  const [focusedTokenId, setFocusedTokenId] = useState<string | null>(null);
  const [hoverTokenId, setHoverTokenId] = useState<string | null>(null);
  const [searchLockedRoot, setSearchLockedRoot] = useState<string | null>(null);

  const tokenById = useMemo(
    () => new Map(allTokens.map((token) => [token.id, token])),
    [allTokens]
  );

  const focusedToken = useMemo(
    () => resolveFocusedToken(focusedTokenId, tokenById, selectedRoot),
    [focusedTokenId, tokenById, selectedRoot]
  );

  // Views hover the same ids they focus, so an ayah id must resolve here too.
  const inspectorToken = focusedToken || resolveFocusedToken(hoverTokenId, tokenById, selectedRoot);
  const inspectorMode: "hover" | "focus" | "idle" =
    focusedTokenId ? "focus" : hoverTokenId ? "hover" : "idle";

  const selectedAyahInSurah =
    focusedToken && focusedToken.sura === selectedSurahId
      ? focusedToken.ayah
      : null;

  // The explicitly chosen root (search, root click) is PINNED: focusing a
  // token — e.g. clicking an ayah bar, which focuses a word of that ayah so
  // the inspector has content — must not swap the selected root to that
  // word's root. The token's root only fills in when nothing is pinned. Same
  // for the lemma: a focused token's lemma is only adopted when it belongs
  // to the pinned root (or nothing is pinned), so root and lemma never
  // disagree in the breadcrumb.
  const selectedRootValue = selectedRoot || focusedToken?.root || null;
  const focusedTokenInPinnedRoot = !selectedRoot || focusedToken?.root === selectedRoot;
  const selectedLemmaValue =
    selectedLemma || (focusedTokenInPinnedRoot ? focusedToken?.lemma : null) || null;

  const representativeToken = useMemo(() => {
    if (focusedToken) return null;
    if (!selectedRoot) return null;
    const inSurah = allTokens.find(
      (token) => token.root === selectedRoot && token.sura === selectedSurahId
    );
    if (inSurah) return inSurah;
    return allTokens.find((token) => token.root === selectedRoot) ?? null;
  }, [focusedToken, selectedRoot, allTokens, selectedSurahId]);

  const inspectorTokenFinal = inspectorToken || representativeToken;
  const inspectorModeFinal: "hover" | "focus" | "idle" = inspectorToken
    ? inspectorMode
    : representativeToken
      ? "focus"
      : "idle";

  return {
    selectedSurahId,
    selectedRoot,
    selectedLemma,
    focusedTokenId,
    hoverTokenId,
    searchLockedRoot,
    focusedToken,
    inspectorToken,
    inspectorMode,
    selectedAyahInSurah,
    selectedRootValue,
    selectedLemmaValue,
    representativeToken,
    inspectorTokenFinal,
    inspectorModeFinal,
    tokenById,
    setSelectedSurahId,
    setSelectedRoot,
    setSelectedLemma,
    setFocusedTokenId,
    setHoverTokenId,
    setSearchLockedRoot,
  };
}
