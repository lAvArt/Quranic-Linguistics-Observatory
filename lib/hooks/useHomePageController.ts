"use client";

import { useCallback, useEffect, useMemo, useRef, useState, startTransition } from "react";
import { useCorpusData } from "@/lib/hooks/useCorpusData";
import type { CorpusOverviewData } from "@/lib/corpus/overviewData";
import {
  trackPerformanceMetric,
  trackVizChanged,
} from "@/lib/analytics/events";
import { VizControlProvider, useVizControl } from "@/lib/hooks/VizControlContext";
import { buildRootWordFlows, uniqueRoots } from "@/lib/search/rootFlows";
import {
  DEFAULT_CUSTOM_COLOR_THEME,
  applyColorTheme,
  isValidColorThemeId,
  isValidCustomColorTheme,
  type ColorThemeId,
  type CustomColorTheme,
  type CustomColorThemePalette,
} from "@/lib/theme/colorThemes";
import { isValidLexicalColorMode, type LexicalColorMode } from "@/lib/theme/lexicalColoring";
import { writeRecentExplorationState as persistRecentExplorationState } from "@/lib/hooks/useRecentExplorationState";
import {
  DEFAULT_THEME_PREFERENCE_STATE,
  THEME_COOKIE_NAME,
  serializeThemePreferenceCookie,
  type ThemePreferenceState,
} from "@/lib/theme/themePreferences";
import { useSelectionState } from "@/lib/hooks/useSelectionState";
import { renderableVizMode, useVizModeState } from "@/lib/hooks/useVizModeState";
import { useOnboardingState } from "@/lib/hooks/useOnboardingState";
import { useSearchTracking } from "@/lib/hooks/useSearchTracking";
import { getMissionByIntent, type MissionIntent } from "@/lib/config/missions";
import type { VisualizationMode } from "@/lib/schema/visualizationTypes";
import { SURAH_NAMES } from "@/lib/data/surahData";
import { ayahFocusId, parseAyahFocusId } from "@/lib/viz/focusId";
import type { Step } from "@/lib/thread/steps";
import type { ReaderView } from "@/components/reader/ReaderBar";
import { READER_MODE } from "@/lib/config/siteNav";
import type { SearchResultItem } from "@/lib/search/searchTypes";

const STORAGE_KEY = "quran-corpus-viz-state";

/**
 * Resolve the focused-token id for a search-result / deep-link selection.
 *
 * `selection.tokenId` wins when present. A bare `selection.ayah` (e.g.
 * `?surah=2&ayah=255` with no `token=`) becomes that ayah's focus id, which
 * names no particular word, so a root in the same link stays the one shown.
 * `selection.surahId` is preferred over the currently-selected surah so an
 * explicit deep link always wins.
 *
 * The ayah may not be in `allTokens` yet. That needs no handling here:
 * `focusedToken` (useSelectionState) is recomputed whenever `allTokens`
 * changes, so it resolves as soon as the corpus arrives.
 */
export function resolveFocusedTokenIdForSelection(
  selection: SearchResultItem["actionTarget"]["selection"] | undefined,
  currentSurahId: number
): string | null {
  const sel = selection ?? {};
  if (sel.tokenId) return sel.tokenId;
  if (sel.ayah) return ayahFocusId(sel.surahId ?? currentSurahId, sel.ayah);
  return null;
}

/** A surah number from a link or from storage, or undefined when no surah has it. */
export function validSurahId(value: unknown): number | undefined {
  const id = Number(value);
  return Number.isInteger(id) && SURAH_NAMES[id] ? id : undefined;
}

/** The ayah a focus id lies in, whether it names a word or the whole ayah. */
export function focusIdAyah(focusId: string | null): { sura: number; ayah: number } | null {
  const match = focusId?.match(/^(\d+):(\d+):\d+$/);
  return match ? { sura: Number(match[1]), ayah: Number(match[2]) } : null;
}

export interface UrlSelection {
  vizMode: VisualizationMode;
  surahId: number;
  ayah: number | null;
  root: string | null;
  lemma: string | null;
  focusedTokenId: string | null;
  /** The reader shows one ayah's words, on a wide screen, and not the surah's text. */
  readerWords?: boolean;
  /** A phone, or a tablet held upright: always the text, so losing the words is no step of the reader's. */
  isPhone?: boolean;
}

/** A change to one of these is a step the reader would expect Back to undo. */
const HISTORY_PARAMS = ["viz", "surah", "root", "view"] as const;

/**
 * What the address bar should say for this selection, and whether getting
 * there is a new history entry. Null when it already says it.
 *
 * Ayah and lemma are details of the current view, so stepping through them
 * edits the entry in place. Params the observatory does not own are kept.
 */
export function planUrlSync(
  currentSearch: string,
  selection: UrlSelection,
  isFirstSync: boolean
): { query: string; method: "push" | "replace" } | null {
  const current = new URLSearchParams(currentSearch);
  const next = new URLSearchParams(currentSearch);
  const setOrDelete = (key: string, value: string | number | null) => {
    if (value === null || value === "") next.delete(key);
    else next.set(key, String(value));
  };

  setOrDelete("viz", selection.vizMode);
  setOrDelete("surah", selection.surahId);
  setOrDelete("ayah", selection.ayah);
  setOrDelete("root", selection.root);
  setOrDelete("lemma", selection.lemma);
  setOrDelete("view", selection.vizMode === READER_MODE && selection.readerWords ? "words" : null);
  // A link may name a word. It outranks `ayah` on read, so once the reader
  // moves on it has to go or a reload would jump back to that word.
  if (next.get("token") !== selection.focusedTokenId) next.delete("token");

  const query = next.toString();
  if (query === current.toString()) return null;
  const isStep = HISTORY_PARAMS.some((key) => next.get(key) !== current.get(key) && !(key === "view" && selection.isPhone));
  return { query, method: isStep && !isFirstSync ? "push" : "replace" };
}

export function useHomePageController(
  initialCorpusData?: CorpusOverviewData,
  initialThemePreference: ThemePreferenceState = DEFAULT_THEME_PREFERENCE_STATE,
  // Flips true once AppShell's own deep-link stage/apply chain (?viz=&surah=
  // &ayah=&root=&lemma=&token=, see AppShell.tsx) has settled — either because
  // there was nothing to hydrate, or because the hydration it staged has been
  // applied. Gates the URL-sync effect below so it never fires before then.
  isDeepLinkHydrated: boolean = false,
  // Lets the URL-sync effect below tell AppShell's `lastAppliedParamsRef`
  // "this is a URL *I* just wrote" — see the effect for why that's required
  // to avoid a feedback loop, not just a nicety.
  onUrlSynced?: (search: string, method: "push" | "replace") => void,
  // False when the page was opened by a link to something specific.
  autoOpenOnboarding: boolean = true
) {
  // ---------------------------------------------------------------------------
  // Layout (from VizControlContext)
  // ---------------------------------------------------------------------------
  const { isLeftSidebarOpen, isRightSidebarOpen, setRightSidebarOpen, isMobileViewport } =
    useVizControl();
  const isSidebarOpen = isRightSidebarOpen;
  const setIsSidebarOpen = setRightSidebarOpen;
  const mainVizRef = useRef<HTMLElement>(null);
  const hasTrackedShellRenderRef = useRef(false);

  // ---------------------------------------------------------------------------
  // Corpus data
  // ---------------------------------------------------------------------------
  const {
    allTokens,
    dataStatus,
    readiness,
    overview,
    overviewSource,
    loadingProgress,
    isLoadingCorpus,
    retry: retryCorpus,
  } = useCorpusData(initialCorpusData);
  const flows = useMemo(() => buildRootWordFlows(allTokens), [allTokens]);
  const roots = useMemo(() => uniqueRoots(allTokens), [allTokens]);

  // ---------------------------------------------------------------------------
  // Domain: Selection
  // ---------------------------------------------------------------------------
  const {
    selectedSurahId,
    setSelectedSurahId,
    selectedRoot,
    setSelectedRoot,
    selectedLemma,
    setSelectedLemma,
    focusedTokenId,
    setFocusedTokenId,
    setHoverTokenId,
    setSearchLockedRoot,
    focusedToken,
    selectedAyahInSurah,
    selectedRootValue,
    selectedLemmaValue,
    inspectorTokenFinal,
    inspectorModeFinal,
    tokenById,
  } = useSelectionState(allTokens);

  // The selected ayah as the reader sees it named (chip, URL). Read from the
  // id because `selectedAyahInSurah` needs the ayah's words, which arrive
  // seconds after a deep link does: waiting for them would drop `ayah` from the
  // URL meanwhile. Once the whole text is here, an id that matches nothing
  // (?ayah=999) names no ayah at all.
  const focusedAyah = useMemo(
    () => (focusedToken || !readiness.deepDataReady ? focusIdAyah(focusedTokenId) : null),
    [focusedToken, focusedTokenId, readiness.deepDataReady]
  );

  // ---------------------------------------------------------------------------
  // Domain: Visualization mode
  // ---------------------------------------------------------------------------
  const {
    vizMode,
    setVizMode,
    experienceLevel,
    setExperienceLevel,
    vizSuggestion,
    setVizSuggestion,
    handleExperienceLevelChange,
    handleDismissVizSuggestion,
    suggestVisualization,
  } = useVizModeState();

  // ---------------------------------------------------------------------------
  // The reader on a wide screen: the surah's text, or one ayah's words. Kept
  // here and not in the reader so that the address can say which, and Back and
  // Forward can step between the two.
  // ---------------------------------------------------------------------------
  const isReading = vizMode === READER_MODE;
  // A whole ayah stands for no particular word.
  const readerWord = parseAyahFocusId(focusedTokenId) ? null : (focusedToken?.id ?? null);
  const [reader, setReader] = useState<{ view: ReaderView; on: boolean; surah: number; word: string | null }>({
    view: readerWord ? "words" : "text",
    on: isReading,
    surah: selectedSurahId,
    word: readerWord,
  });
  if (reader.on !== isReading || reader.surah !== selectedSurahId || reader.word !== readerWord) {
    // A word picked anywhere is shown among its words; another surah, and the
    // reader come to from another view, open as text.
    const fresh = !reader.on || reader.surah !== selectedSurahId;
    const view = readerWord && (fresh || readerWord !== reader.word) ? "words" : fresh ? "text" : reader.view;
    setReader({ view, on: isReading, surah: selectedSurahId, word: readerWord });
  }
  const setReaderView = useCallback((view: ReaderView) => setReader((now) => ({ ...now, view })), []);
  /** A link, Back or Forward says what the reader shows: the rules above then have nothing to add. */
  const followReaderLink = useCallback(
    (view: ReaderView, surahId: number | undefined, on: boolean) => setReader((now) => ({ ...now, view, surah: surahId ?? now.surah, on })),
    []
  );
  const readerShowsWords = isReading && !isMobileViewport && reader.view === "words";

  // ---------------------------------------------------------------------------
  // Domain: Onboarding & mission
  // ---------------------------------------------------------------------------
  const {
    firstRunState,
    showOnStartup,
    activeMissionIntent,
    missionProgress,
    handleSelectIntent,
    handleMissionTaskComplete,
    handleMissionComplete,
    handleOnboardingSkip,
    handleOnboardingStartupChange,
    handleReplayExperience,
    markExperienceCompleted,
  } = useOnboardingState(isMobileViewport, { autoOpen: autoOpenOnboarding });

  // ---------------------------------------------------------------------------
  // Domain: Search tracking
  // ---------------------------------------------------------------------------
  const {
    searchStatus,
    showFirstTaskFeedbackPrompt,
    handleSearchOpened,
    handleSearchQuerySubmitted,
    handleSearchResultSelected,
    handleFirstTaskFeedback,
    handleDismissFirstTaskFeedback,
  } = useSearchTracking();

  // ---------------------------------------------------------------------------
  // Theme state (kept in controller — not yet extracted)
  // ---------------------------------------------------------------------------
  const [theme, setTheme] = useState<"light" | "dark">(initialThemePreference.theme);
  const [colorThemeId, setColorThemeId] = useState<ColorThemeId>(
    initialThemePreference.colorThemeId
  );
  const [lexicalColorMode, setLexicalColorMode] = useState<LexicalColorMode>("theme");
  const [customColorTheme, setCustomColorTheme] = useState<CustomColorTheme>(
    initialThemePreference.customColorTheme
  );

  // ---------------------------------------------------------------------------
  // LocalStorage hydration (spans multiple domains)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const saved = JSON.parse(stored);
        const savedMode = renderableVizMode(saved.vizMode);
        if (savedMode) setVizMode(savedMode);
        if (saved.experienceLevel === "beginner" || saved.experienceLevel === "advanced") {
          setExperienceLevel(saved.experienceLevel);
        }
        if (saved.theme) setTheme(saved.theme);
        if (isValidColorThemeId(saved.colorThemeId)) setColorThemeId(saved.colorThemeId);
        if (isValidLexicalColorMode(saved.lexicalColorMode))
          setLexicalColorMode(saved.lexicalColorMode);
        if (isValidCustomColorTheme(saved.customColorTheme))
          setCustomColorTheme(saved.customColorTheme);
        const savedSurah = validSurahId(saved.selectedSurahId);
        if (savedSurah) setSelectedSurahId(savedSurah);
        if (saved.selectedRoot !== undefined) setSelectedRoot(saved.selectedRoot);
        if (saved.selectedLemma !== undefined) setSelectedLemma(saved.selectedLemma);
      }
    } catch {
      // Ignore localStorage errors
    }
  }, []);

  // ---------------------------------------------------------------------------
  // Theme effects
  // ---------------------------------------------------------------------------
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    applyColorTheme(colorThemeId, theme, customColorTheme);
  }, [theme, colorThemeId, customColorTheme]);

  // ---------------------------------------------------------------------------
  // Persist to localStorage
  // ---------------------------------------------------------------------------
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          vizMode,
          experienceLevel,
          theme,
          colorThemeId,
          lexicalColorMode,
          customColorTheme,
          selectedSurahId,
          selectedRoot,
          selectedLemma,
        })
      );
      document.cookie = `${THEME_COOKIE_NAME}=${serializeThemePreferenceCookie({
        theme,
        colorThemeId,
        customColorTheme,
      })}; path=/; max-age=31536000; samesite=lax`;
    } catch {
      // Ignore localStorage errors
    }
  }, [
    vizMode,
    experienceLevel,
    theme,
    colorThemeId,
    lexicalColorMode,
    customColorTheme,
    selectedSurahId,
    selectedRoot,
    selectedLemma,
  ]);

  const handleCustomColorThemeChange = useCallback(
    (appearance: "light" | "dark", field: keyof CustomColorThemePalette, value: string) => {
      setCustomColorTheme((prev) => ({
        ...prev,
        [appearance]: {
          ...prev[appearance],
          [field]: value,
        },
      }));
      setColorThemeId("custom");
    },
    []
  );

  const handleResetCustomColorTheme = useCallback((appearance: "light" | "dark") => {
    setCustomColorTheme((prev) => ({
      ...prev,
      [appearance]: { ...DEFAULT_CUSTOM_COLOR_THEME[appearance] },
    }));
    setColorThemeId("custom");
  }, []);

  // ---------------------------------------------------------------------------
  // Performance tracking
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (hasTrackedShellRenderRef.current) return;
    const navigationEntry = performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    const durationMs = navigationEntry
      ? Math.round(navigationEntry.domContentLoadedEventEnd)
      : Math.round(performance.now());
    trackPerformanceMetric("shell_render", "explore", durationMs, {
      shell_ready: readiness.overviewReady,
      corpus_source: overviewSource,
    });
    hasTrackedShellRenderRef.current = true;
  }, [overviewSource, readiness.overviewReady]);

  // ---------------------------------------------------------------------------
  // Recent exploration persistence
  // ---------------------------------------------------------------------------
  useEffect(() => {
    persistRecentExplorationState({
      lastVisualizationMode: vizMode,
      lastSurahId: selectedSurahId,
      lastAyah: selectedAyahInSurah ?? undefined,
      lastRoot: selectedRootValue ?? undefined,
      lastLemma: selectedLemmaValue ?? undefined,
      updatedAt: new Date().toISOString(),
    });
  }, [vizMode, selectedSurahId, selectedAyahInSurah, selectedRootValue, selectedLemmaValue]);

  // ---------------------------------------------------------------------------
  // URL sync (state -> URL): keep the address bar honest so the current
  // view/selection can always be copied, bookmarked, or reloaded verbatim, and
  // so Back and Forward walk through the views, surahs and roots the reader
  // chose (planUrlSync decides what earns a history entry). Debounced ~300ms so
  // a burst of changes (e.g. stepping through surahs) is one step, not ten.
  // Uses `window.history` directly rather than next/navigation's router: this
  // mirrors state already on screen, and a router call would ask the server to
  // render the page again. Gated on `isDeepLinkHydrated` (see the parameter
  // above) so it can't fire on the very first render with default state and
  // clobber an incoming deep link's params before they're actually applied.
  //
  // Loop guard: Next's App Router patches both history methods to keep its own
  // `useSearchParams()` in sync with whatever changes the URL, including these
  // calls. Without `onUrlSynced`, AppShell would take the echo for a brand new
  // deep link and apply it again, discarding any selection made in between.
  // Announcing the string BEFORE the write lets it recognise the echo; a
  // different URL (Back, a hand-edited address bar) still hydrates normally.
  // ---------------------------------------------------------------------------
  const hasSyncedUrlRef = useRef(false);
  useEffect(() => {
    if (!isDeepLinkHydrated || typeof window === "undefined") return;

    const timeoutId = window.setTimeout(() => {
      // The first sync only completes the URL the page was opened with, so it
      // must not leave an entry Back would have to step over.
      const isFirstSync = !hasSyncedUrlRef.current;
      hasSyncedUrlRef.current = true;

      const plan = planUrlSync(
        window.location.search,
        {
          vizMode,
          surahId: selectedSurahId,
          ayah: focusedAyah?.sura === selectedSurahId ? focusedAyah.ayah : null,
          root: selectedRoot,
          lemma: selectedLemma,
          focusedTokenId,
          readerWords: readerShowsWords,
          isPhone: isMobileViewport,
        },
        isFirstSync
      );
      if (!plan) return;

      const nextUrl = `${window.location.pathname}?${plan.query}${window.location.hash}`;
      onUrlSynced?.(plan.query, plan.method);
      if (plan.method === "push") window.history.pushState(null, "", nextUrl);
      else window.history.replaceState(null, "", nextUrl);
    }, 300);

    return () => window.clearTimeout(timeoutId);
  }, [isDeepLinkHydrated, vizMode, selectedSurahId, focusedAyah, focusedTokenId, selectedRoot, selectedLemma, readerShowsWords, isMobileViewport, onUrlSynced]);

  // ---------------------------------------------------------------------------
  // Cross-cutting handlers (touch multiple domain hooks)
  // ---------------------------------------------------------------------------

  /** Go to a surah. An ayah belongs to its surah, so one from another surah
   *  does not come along; the root does. */
  const selectSurah = useCallback(
    (surahId: number) => {
      setSelectedSurahId(surahId);
      if (focusedAyah && focusedAyah.sura !== surahId) setFocusedTokenId(null);
    },
    [focusedAyah, setSelectedSurahId, setFocusedTokenId]
  );

  const clearAyahFocus = useCallback(() => setFocusedTokenId(null), [setFocusedTokenId]);

  /** A lemma is a branch of its root, so it goes with it. */
  const clearRoot = useCallback(() => {
    setSelectedRoot(null);
    setSelectedLemma(null);
    setSearchLockedRoot(null);
  }, [setSelectedRoot, setSelectedLemma, setSearchLockedRoot]);

  /** A word or ayah picked in the graph itself: the panels stay as they are. */
  const handleGraphFocus = useCallback(
    (tokenId: string | null) => {
      setFocusedTokenId(tokenId);
      if (tokenId && firstRunState === "mission-active") handleMissionTaskComplete("select-token");
    },
    [setFocusedTokenId, firstRunState, handleMissionTaskComplete]
  );

  const handleTokenSelect = useCallback(
    (tokenId: string) => {
      setFocusedTokenId(tokenId);
      const token = tokenById.get(tokenId);
      if (token) {
        setSelectedSurahId(token.sura);
        setSelectedRoot(token.root || null);
        setSelectedLemma(token.lemma || null);
        setSearchLockedRoot(null);
      } else {
        // A whole ayah: go to it and leave the chosen root alone.
        const ayah = parseAyahFocusId(tokenId);
        if (ayah) setSelectedSurahId(ayah.sura);
      }
      if (!isMobileViewport) {
        setIsSidebarOpen(true);
      }
      if (firstRunState === "mission-active") {
        handleMissionTaskComplete("select-token");
      }
    },
    [tokenById, isMobileViewport, setIsSidebarOpen, setFocusedTokenId, setSelectedSurahId, setSelectedRoot, setSelectedLemma, setSearchLockedRoot, firstRunState, handleMissionTaskComplete]
  );

  // Ref-based handleVizModeChange to allow handleAcceptVizSuggestion to call it
  const handleVizModeChangeRef = useRef<((mode: VisualizationMode) => void) | null>(null);

  const handleVizModeChange = useCallback(
    (newMode: VisualizationMode) => {
      if (newMode !== vizMode) {
        trackVizChanged(vizMode, newMode, experienceLevel);
      }
      // Only the preview goes: the selection is the reader's, and every view
      // shows as much of it as it can.
      setVizMode(newMode);
      setHoverTokenId(null);
      setVizSuggestion(null);
      if (firstRunState === "mission-active") {
        handleMissionTaskComplete("switch-viz");
      }
    },
    [
      experienceLevel,
      vizMode,
      setVizMode,
      setHoverTokenId,
      setVizSuggestion,
      firstRunState,
      handleMissionTaskComplete,
    ]
  );

  handleVizModeChangeRef.current = handleVizModeChange;

  /**
   * A step of the thread: the next view, opened on the thing the reader
   * pressed. What the step does not name stays as it is, so the thing is
   * carried and nothing else is lost.
   */
  const takeStep = useCallback(
    (step: Step) => {
      const { surahId, ayah, root } = step.selection;
      if (step.mode !== vizMode) trackVizChanged(vizMode, step.mode, experienceLevel);
      // The next view may be thousands of marks: the press answers at once.
      startTransition(() => {
        const surah = surahId ?? selectedSurahId;
        if (surahId) setSelectedSurahId(surahId);
        if (root && root !== selectedRoot) {
          setSelectedRoot(root);
          setSearchLockedRoot(root);
          setSelectedLemma(null);
        }
        if (ayah) {
          // A pressed word stays the word; otherwise the ayah as a whole.
          if (!(focusedAyah && focusedAyah.sura === surah && focusedAyah.ayah === ayah)) setFocusedTokenId(ayahFocusId(surah, ayah));
        } else if (focusedAyah && focusedAyah.sura !== surah) {
          setFocusedTokenId(null);
        }
        setHoverTokenId(null);
        setVizSuggestion(null);
        setVizMode(step.mode);
      });
    },
    [vizMode, experienceLevel, selectedSurahId, selectedRoot, focusedAyah, setSelectedSurahId, setSelectedRoot, setSearchLockedRoot, setSelectedLemma, setFocusedTokenId, setHoverTokenId, setVizSuggestion, setVizMode]
  );

  const handleAcceptVizSuggestion = useCallback(() => {
    if (vizSuggestion) {
      handleVizModeChangeRef.current?.(vizSuggestion.mode);
      setVizSuggestion(null);
    }
  }, [vizSuggestion, setVizSuggestion]);

  const handleSurahSelect = useCallback(
    (suraId: number, preferredView?: "root-network" | "radial-sura") => {
      // Large surahs re-render thousands of SVG elements — mark the switch as a
      // transition so the click responds instantly instead of freezing the UI.
      startTransition(() => {
        selectSurah(suraId);
        if (preferredView) {
          setVizMode(preferredView);
        }
      });
    },
    [selectSurah, setVizMode]
  );

  const handleRootSelect = useCallback(
    (root: string | null) => {
      // An explicit root selection — a graph click, or a write-back commit;
      // never hover, every onRootSelect call site across the visualisations
      // is gated on onClick/onChange/blur, not onMouseEnter — is the
      // strongest signal of user intent there is, so it's authoritative even
      // while a search/deep-link had locked the session to a different root.
      // Re-point the lock at the new choice instead of rejecting it: the old
      // `if (searchLockedRoot && root && root !== searchLockedRoot) return;`
      // silently no-op'd every explicit click anywhere in the app once a
      // root-bearing deep link had locked the session, which contradicted
      // "a selected root follows the user everywhere". searchLockedRoot has
      // no consumer outside this guard (verified: never exposed to a
      // component prop) —
      // its only real job is "what root did the user most recently,
      // deliberately land on", so repointing it here keeps that meaning
      // intact and matches handleSearchRootSelect's own re-lock-on-select
      // behavior instead of contradicting it. A `null` pick (e.g. clicking
      // empty canvas to clear) is equally explicit and releases the lock the
      // same way.
      setSelectedRoot(root);
      setSearchLockedRoot(root);
      if (root) {
        setFocusedTokenId(null);
        setSelectedLemma(null);
        suggestVisualization({ root });
      }
    },
    [suggestVisualization, setSelectedRoot, setSearchLockedRoot, setFocusedTokenId, setSelectedLemma]
  );

  const handleSearchRootSelect = useCallback(
    (root: string | null) => {
      setSearchLockedRoot(root);
      setSelectedRoot(root);
      if (root) {
        setFocusedTokenId(null);
        setSelectedLemma(null);
      }
    },
    [setSearchLockedRoot, setSelectedRoot, setFocusedTokenId, setSelectedLemma]
  );

  const handleLemmaSelect = useCallback(
    (lemma: string) => {
      setSelectedLemma(lemma);
      setFocusedTokenId(null);
      // A lemma belongs to a root family — highlight that root in the graph so
      // selecting a lemma has the same visible effect as selecting a root.
      const root = lemma ? (allTokens.find((t) => t.lemma === lemma && t.root)?.root ?? null) : null;
      setSelectedRoot(root);
      if (root) suggestVisualization({ root });
    },
    [allTokens, setSelectedLemma, setFocusedTokenId, setSelectedRoot, suggestVisualization]
  );

  const handleSelectMissionIntent = useCallback(
    (intent: MissionIntent) => {
      handleSelectIntent(intent);
      const mission = getMissionByIntent(intent);
      if (mission) {
        handleVizModeChange(mission.vizMode);
        // A preset is a fresh start: what was selected before a replay would
        // leave the panel describing another word than the mission's.
        if (mission.preset) {
          setFocusedTokenId(null);
          setSelectedLemma(null);
          setSelectedRoot(mission.preset.rootValue ?? null);
          setSearchLockedRoot(null);
          if (mission.preset.surahId) setSelectedSurahId(mission.preset.surahId);
        }
      }
    },
    [handleSelectIntent, handleVizModeChange, setSelectedSurahId, setSelectedRoot, setSelectedLemma, setFocusedTokenId, setSearchLockedRoot],
  );

  // ---------------------------------------------------------------------------
  // Mission progress tracking (automatically mark tasks done)
  // ---------------------------------------------------------------------------
  // (Wired into cross-cutting handlers below — no separate effect needed)

  // ---------------------------------------------------------------------------
  // Wrap search result handler to include mission tracking
  // ---------------------------------------------------------------------------
  const handleSearchResultSelectedWrapped = useCallback(
    (matchType: Parameters<typeof handleSearchResultSelected>[0], surface: Parameters<typeof handleSearchResultSelected>[1]) => {
      handleSearchResultSelected(matchType, surface);
      if (firstRunState === "mission-active") {
        handleMissionTaskComplete("search");
      }
    },
    [handleSearchResultSelected, firstRunState, handleMissionTaskComplete]
  );

  // ---------------------------------------------------------------------------
  // Route a chosen search result to its target visualization + selection.
  // Reads the result's actionTarget so picking an ayah/root/lemma/surah lands
  // the user on the right view with the right thing selected.
  // ---------------------------------------------------------------------------
  const handleSearchResultNavigate = useCallback(
    (result: SearchResultItem, { keepPanels = false }: { keepPanels?: boolean } = {}) => {
      const { visualizationMode, selection } = result.actionTarget;
      if (visualizationMode) {
        setVizMode(visualizationMode);
      }
      const sel = selection ?? {};
      // A link may name only a word; the word knows its surah.
      const surahId = focusIdAyah(sel.tokenId ?? null)?.sura ?? sel.surahId;
      if (surahId) setSelectedSurahId(surahId);
      if (sel.root) {
        setSelectedRoot(sel.root);
        setSearchLockedRoot(sel.root);
      } else {
        setSelectedRoot(null);
        setSearchLockedRoot(null);
      }
      setSelectedLemma(sel.lemma ?? null);
      setFocusedTokenId(resolveFocusedTokenIdForSelection(sel, selectedSurahId));
      setHoverTokenId(null);
      // Only pop the inspector open when there's actually something to
      // inspect. A bare `?viz=` deep link (e.g. the minimal home's "skip to
      // app", which carries a mode but no selection) must land on a
      // collapsed drawer, not an empty column — and `surahId` alone doesn't
      // count either: it just switches which surah the active viz scopes
      // to (e.g. `?viz=radial-sura&surah=1`), not something to inspect, so
      // a bare-surah navigation must leave the drawer exactly as it was.
      const hasSelection = Boolean(sel.root || sel.lemma || sel.tokenId || sel.ayah);
      // Calm entry (home → graph first contact) leaves the panels to AppShell.
      // `keepPanels` is for Back and Forward, which restore a selection too.
      // The reader opens no panel by itself, unless a word itself was named.
      const readsText = (visualizationMode ?? vizMode) === READER_MODE && !sel.tokenId;
      if (!keepPanels && !isMobileViewport && hasSelection && !readsText && !result.actionTarget.calmEntry) {
        setIsSidebarOpen(true);
      }
      if (firstRunState === "mission-active") handleMissionTaskComplete("search");
    },
    [
      vizMode,
      selectedSurahId,
      setVizMode,
      setSelectedSurahId,
      setSelectedRoot,
      setSearchLockedRoot,
      setSelectedLemma,
      setFocusedTokenId,
      setHoverTokenId,
      isMobileViewport,
      setIsSidebarOpen,
      firstRunState,
      handleMissionTaskComplete,
    ]
  );

  // ---------------------------------------------------------------------------
  // Return
  // ---------------------------------------------------------------------------
  return {
    mainVizRef,
    allTokens,
    flows,
    roots,
    tokenById,
    vizMode,
    experienceLevel,
    theme,
    colorThemeId,
    lexicalColorMode,
    customColorTheme,
    firstRunState,
    activeMissionIntent,
    missionProgress,
    showOnStartup,
    isMobileViewport,
    dataStatus,
    readiness,
    overview,
    searchStatus,
    showFirstTaskFeedbackPrompt,
    isSidebarOpen,
    isLeftSidebarOpen,
    selectedSurahId,
    selectedRoot,
    selectedLemma,
    focusedToken,
    focusedTokenId,
    selectedAyahInSurah,
    focusedAyah,
    selectedRootValue,
    selectedLemmaValue,
    inspectorTokenFinal,
    inspectorModeFinal,
    loadingProgress,
    isLoadingCorpus,
    retryCorpus,
    setTheme,
    setColorThemeId,
    setLexicalColorMode,
    setIsSidebarOpen,
    setHoverTokenId,
    setFocusedTokenId,
    selectSurah,
    clearAyahFocus,
    clearRoot,
    handleCustomColorThemeChange,
    handleResetCustomColorTheme,
    handleOnboardingStartupChange,
    handleOnboardingSkip,
    handleReplayExperience,
    handleSelectMissionIntent,
    handleMissionTaskComplete,
    handleMissionComplete,
    handleMissionEnd: markExperienceCompleted,
    handleExperienceLevelChange,
    handleTokenSelect,
    handleGraphFocus,
    handleVizModeChange,
    takeStep,
    handleSurahSelect,
    handleRootSelect,
    handleSearchRootSelect,
    handleLemmaSelect,
    handleSearchOpened,
    handleSearchQuerySubmitted,
    handleSearchResultSelected: handleSearchResultSelectedWrapped,
    handleSearchResultNavigate,
    readerView: reader.view,
    setReaderView,
    followReaderLink,
    readerShowsWords,
    handleFirstTaskFeedback,
    handleDismissFirstTaskFeedback,
    vizSuggestion,
    handleAcceptVizSuggestion,
    handleDismissVizSuggestion,
  };
}

export { VizControlProvider };
