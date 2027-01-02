"use client";

import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import SiteHeader from "@/components/shell/SiteHeader";
import StatusBar from "@/components/shell/StatusBar";
import JourneyRail from "@/components/shell/JourneyRail";
import ContextDrawer from "@/components/shell/ContextDrawer";
import ViewTools, { type VizControlsProps } from "@/components/shell/ViewTools";
import ThreadBar, { ThreadSteps } from "@/components/shell/ThreadBar";
import { useThread } from "@/components/shell/useThread";
import { useChromeClearance } from "@/components/shell/useChromeClearance";
import VisualizationViewport from "@/components/home/VisualizationViewport";
import DisplaySettingsPanel from "@/components/ui/DisplaySettingsPanel";
import CommandBar from "@/components/search/CommandBar";
import SheetHead from "@/components/ui/SheetHead";
import MobileSearchOverlay from "@/components/ui/MobileSearchOverlay";
import FirstRunMission from "@/components/onboarding/FirstRunMission";
import MissionChecklist from "@/components/onboarding/MissionChecklist";
import { deriveCorpusStatusPresentation } from "@/lib/corpus/statusPresentation";
import { surahDisplayName } from "@/lib/data/surahData";
import {
  focusIdAyah,
  useHomePageController,
  validSurahId,
  VizControlProvider,
} from "@/lib/hooks/useHomePageController";
import { READER_MODE, SITE_NAV_EVENT, chartPlace, readingPlace, type SiteNavId } from "@/lib/config/siteNav";
import { readLastPlaces, rememberChart } from "@/lib/hooks/useLastPlaces";
import { useVizControl } from "@/lib/hooks/VizControlContext";
import { renderableVizMode } from "@/lib/hooks/useVizModeState";
import { parseAyahFocusId } from "@/lib/viz/focusId";
import { useEdgeSwipe } from "@/lib/hooks/useEdgeSwipe";
import type { CorpusOverviewData } from "@/lib/corpus/overviewData";
import type { ThemePreferenceState } from "@/lib/theme/themePreferences";

interface AppShellProps {
  initialCorpusData: CorpusOverviewData;
  initialThemePreference: ThemePreferenceState;
}

/** A URL carrying any of these asks for something specific. */
const DEEP_LINK_PARAMS = ["viz", "surah", "ayah", "root", "lemma", "token"] as const;

/** Popovers that Escape closes. Some of them close on `document`, before the
 *  shell's own handler gets to look, hence the early look in its effect. */
const OPEN_POPOVER_SELECTOR = '[role="dialog"], [role="menu"]';

function AppShellContent({ initialCorpusData, initialThemePreference }: AppShellProps) {
  const t = useTranslations("Index");
  const tThread = useTranslations("Thread");
  const locale = useLocale();
  // Flips true once the deep-link stage/apply chain below (searchParams ->
  // pendingDeepLink -> navigateToResult) has settled — either there was
  // nothing to hydrate, or the hydration it staged has been applied. Passed
  // into the controller so its URL-sync effect (state -> URL) never fires
  // before then and clobbers an incoming deep link's params.
  const [isDeepLinkHydrated, setIsDeepLinkHydrated] = useState(false);
  // Tracks the last searchParams string this component has already applied
  // (see the stage/apply effects below) — declared here, ahead of the
  // controller, so `markUrlSynced` can be handed down to it before it mounts.
  // Next's App Router patches `history.replaceState` globally and echoes ANY
  // URL change (even a passive one) back into `useSearchParams()`, so the
  // controller's own URL-sync effect writing the address bar would otherwise
  // look exactly like a fresh incoming deep link and re-trigger
  // `navigateToResult` below — re-running the deep-link selection from
  // whatever was JUST echoed and clobbering any local edit made in between.
  // `markUrlSynced` records the string *as it writes it*, so the echo is
  // recognized as already-applied via the apply effect's own dedupe check
  // instead of being reprocessed.
  //
  // Next publishes params in transitions, so on a heavy view an older string can
  // arrive after a newer write. The address bar is always current: params that
  // no longer match it are stale and are dropped.
  const lastAppliedParamsRef = useRef<string | null>(null);
  const noteUrlWriteRef = useRef<(search: string, method: "push" | "replace") => void>(() => {});
  const markUrlSynced = useCallback((search: string, method: "push" | "replace") => {
    lastAppliedParamsRef.current = search;
    noteUrlWriteRef.current(search, method);
  }, []);
  const searchParams = useSearchParams();
  const [openedByDeepLink] = useState(() => DEEP_LINK_PARAMS.some((key) => searchParams.get(key)));
  const c = useHomePageController(
    initialCorpusData,
    initialThemePreference,
    isDeepLinkHydrated,
    markUrlSynced,
    !openedByDeepLink
  );
  const vizControl = useVizControl();
  // The thread: the thing in hand, its next steps, and the trail of stops.
  const thread = useThread({
    vizMode: c.vizMode,
    selectedSurahId: c.selectedSurahId,
    selectedRoot: c.selectedRoot,
    focusedToken: c.focusedToken,
    focusedTokenId: c.focusedTokenId,
    focusedAyah: c.focusedAyah,
    allTokens: c.allTokens,
    takeStep: c.takeStep,
    viewport: c.mainVizRef,
  });
  const noteArrivalRef = useRef(thread.noteArrival);
  useEffect(() => {
    noteUrlWriteRef.current = thread.noteUrlWrite;
    noteArrivalRef.current = thread.noteArrival;
  }, [thread.noteUrlWrite, thread.noteArrival]);
  // The view's options: a panel beside the rail on a desktop, a sheet on a
  // phone. VizControlContext owns the state and remembers it on a desktop.
  const optionsOpen = c.isLeftSidebarOpen;
  const setOptionsOpen = vizControl.setLeftSidebarOpen;

  // Edge-swipe gestures (touch): swipe in from the left edge to reveal the legend,
  // from the right edge to reveal the inspector; swipe back over a panel to dismiss.
  // Desktop-layout touch screens only. On a phone both panels are sheets that
  // rise from the bottom, so a sideways swipe opening one read as backwards —
  // and a swipe from the screen edge is the browser's own back gesture there.
  // A narrow desktop window has room for one panel beside the picture: the
  // one just opened stays, the other shuts.
  const panelsWere = useRef({ options: optionsOpen, details: c.isSidebarOpen });
  useEffect(() => {
    const were = panelsWere.current;
    panelsWere.current = { options: optionsOpen, details: c.isSidebarOpen };
    if (!optionsOpen || !c.isSidebarOpen || c.isMobileViewport || window.innerWidth >= 1200) return;
    if (!were.details) setOptionsOpen(false);
    else c.setIsSidebarOpen(false);
  }, [optionsOpen, c.isSidebarOpen, c.isMobileViewport, c.setIsSidebarOpen, setOptionsOpen]);

  const handleOpenLeft = useCallback(() => setOptionsOpen(true), [setOptionsOpen]);
  const handleCloseLeft = useCallback(() => setOptionsOpen(false), [setOptionsOpen]);
  const handleOpenRight = useCallback(() => c.setIsSidebarOpen(true), [c.setIsSidebarOpen]);
  const handleCloseRight = useCallback(() => c.setIsSidebarOpen(false), [c.setIsSidebarOpen]);

  // Asks the drawer for its Explain tab; the tab itself is its own state.
  const [explainRequestId, setExplainRequestId] = useState(0);
  const handleOpenExplain = useCallback(() => {
    c.setIsSidebarOpen(true);
    setExplainRequestId((n) => n + 1);
  }, [c.setIsSidebarOpen]);

  useEdgeSwipe({
    leftOpen: optionsOpen,
    rightOpen: c.isSidebarOpen,
    openLeft: handleOpenLeft,
    closeLeft: handleCloseLeft,
    openRight: handleOpenRight,
    closeRight: handleCloseRight,
    enabled: !c.isMobileViewport,
  });

  // Deep-link hydration: ?viz=&surah=&ayah=&root=&lemma=&token= (e.g. from
  // /search or the minimal home's CTAs). Read via useSearchParams — NOT
  // window.location — because during a client-side navigation this effect can
  // run before the browser URL is updated, which used to strand the selection
  // until a hard refresh. useSearchParams is reactive to soft navigations, so
  // changed params re-apply; the ref keeps identical params from re-applying.
  const navigateToResult = c.handleSearchResultNavigate;

  // Stage → apply as a two-commit chain: the controller's own localStorage
  // hydration effect runs in the mount commit and can queue state updates
  // AFTER ours (clobbering the deep link with persisted defaults). Staging the
  // params string first means the apply effect belongs to a later commit,
  // whose updates deterministically flush after the controller's — the deep
  // link always wins, in dev (StrictMode double-invoke) and prod alike.
  const [pendingDeepLink, setPendingDeepLink] = useState<string | null>(null);
  useEffect(() => {
    if (!DEEP_LINK_PARAMS.some((key) => searchParams.get(key))) {
      // Nothing to hydrate — the URL-sync effect is safe to start immediately.
      setIsDeepLinkHydrated(true);
      return;
    }
    // Same string re-sets are no-ops for React, so this can't loop.
    setPendingDeepLink(searchParams.toString());
  }, [searchParams]);

  // Back and Forward read the address bar themselves. Next publishes params in
  // transitions, so going Back before the last write was published leaves
  // `searchParams` where it was, and the view would not follow the address.
  useEffect(() => {
    const { pathname } = window.location;
    const onPopState = () => {
      if (window.location.pathname !== pathname) return;
      noteArrivalRef.current(window.location.search);
      const sp = new URLSearchParams(window.location.search);
      if (DEEP_LINK_PARAMS.some((key) => sp.get(key))) applyParamsRef.current(sp.toString());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const applyParams = (search: string) => {
    // Opening panels is for arriving. Back and Forward come through here too,
    // and the reader asked them for the earlier view, not for a panel.
    const isArrival = lastAppliedParamsRef.current === null;
    if (lastAppliedParamsRef.current === search) return;
    if (new URLSearchParams(window.location.search).toString() !== search) return;
    lastAppliedParamsRef.current = search;
    const sp = new URLSearchParams(search);
    const root = sp.get("root");
    const lemma = sp.get("lemma");
    const surah = sp.get("surah");
    const ayah = sp.get("ayah");
    const token = sp.get("token");
    const vizParam = sp.get("viz");
    const calmEntry = isArrival && sp.get("entry") === "calm";
    // Only honour ?viz= when it names a real, renderable mode — an unknown
    // value must not steer navigation.
    const viz = renderableVizMode(vizParam);
    // The reader shows an ayah's words only where the address says so (or names a word).
    const isReader = (viz ?? c.vizMode) === READER_MODE;
    const showsWords = isReader && sp.get("view") === "words";
    // Back from an ayah's words to the text: the text stands at that ayah,
    // wherever it stood when the words were opened.
    const ayahOfWords =
      !isArrival && isReader && !showsWords && !token && c.readerShowsWords && c.focusedAyah && c.focusedAyah.sura === validSurahId(surah)
        ? c.focusedAyah.ayah
        : undefined;
    c.followReaderLink(showsWords ? "words" : "text", validSurahId(surah), isReader);
    navigateToResult({
      id: "deeplink",
      kind: "ayah",
      title: "",
      actionTarget: {
        routeMode: "explore",
        visualizationMode: viz ?? undefined,
        selection: {
          surahId: validSurahId(surah),
          ayah: ayahOfWords ?? (ayah && /^[1-9]\d*$/.test(ayah) ? Number(ayah) : undefined),
          root: root || undefined,
          lemma: lemma || undefined,
          tokenId: validSurahId(focusIdAyah(token)?.sura) ? token! : undefined,
        },
        calmEntry,
      },
    }, { keepPanels: !isArrival });
    // A calm first contact: on a phone both sheets stay closed; on a desktop
    // the details open only when the link names something to give them of.
    if (calmEntry && viz !== READER_MODE && !c.isMobileViewport && (root || lemma || token || ayah)) c.setIsSidebarOpen(true);
    setIsDeepLinkHydrated(true);
  };
  const applyParamsRef = useRef(applyParams);
  useEffect(() => {
    applyParamsRef.current = applyParams;
  });

  useEffect(() => {
    if (pendingDeepLink) applyParamsRef.current(pendingDeepLink);
  }, [pendingDeepLink]);

  // Picking an occurrence from the inspector's list scopes to its surah and
  // focuses the word, and deliberately touches NOTHING else: not the root
  // (it stays pinned — the occurrence belongs to it) and not the viz mode.
  const handleSelectAyah = useCallback((surahId: number, tokenId: string) => {
    c.selectSurah(surahId);
    c.setFocusedTokenId(tokenId);
  }, [c.selectSurah, c.setFocusedTokenId]);

  const { clearAyahFocus, clearRoot, focusedAyah } = c;
  const clearFocus = useCallback(() => {
    clearAyahFocus();
    clearRoot();
  }, [clearAyahFocus, clearRoot]);

  // Escape steps out one level per press: an open popover, then the view's own
  // drill (both mark the key as handled), then the ayah, then the root.
  const hasAyah = focusedAyah !== null;
  const hasRoot = Boolean(c.selectedRoot || c.selectedLemma);
  useEffect(() => {
    let popoverWasOpen = false;
    const look = (event: KeyboardEvent) => {
      if (event.key === "Escape") popoverWasOpen = document.querySelector(OPEN_POPOVER_SELECTOR) !== null;
    };
    const stepOut = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || popoverWasOpen) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('input, select, textarea, [contenteditable="true"]')) return;
      if (hasAyah) clearAyahFocus();
      else if (hasRoot) clearRoot();
    };
    window.addEventListener("keydown", look, true);
    window.addEventListener("keydown", stepOut);
    return () => {
      window.removeEventListener("keydown", look, true);
      window.removeEventListener("keydown", stepOut);
    };
  }, [hasAyah, hasRoot, clearAyahFocus, clearRoot]);

  // Where the Explore tab leads back to; the reader records its own place.
  useEffect(() => {
    if (isDeepLinkHydrated && c.vizMode !== READER_MODE) rememberChart(c.vizMode);
  }, [isDeepLinkHydrated, c.vizMode]);

  /** Quran, Explore and the phone's Search, without leaving the page. */
  const goTo = (id: SiteNavId): boolean => {
    if (id === "search") {
      vizControl.toggleMobileSearch();
      return true;
    }
    if (id !== "quran" && id !== "explore") return false;
    vizControl.closeMobileSurface();
    const isReading = c.vizMode === READER_MODE;
    if (id === "explore") {
      if (isReading) c.handleVizModeChange(chartPlace(readLastPlaces()));
    } else if (!isReading) {
      // An ayah chosen in a chart is what the reader wants to read; failing
      // that, they go back to where they stopped. The root comes along.
      if (!focusedAyah) {
        const { surah, ayah } = readingPlace(readLastPlaces());
        c.selectSurah(surah);
        c.setFocusedTokenId(ayah ? `${surah}:${ayah}:0` : null);
      }
      c.handleVizModeChange(READER_MODE);
    }
    return true;
  };
  const goToRef = useRef(goTo);
  useEffect(() => {
    goToRef.current = goTo;
  });
  useEffect(() => {
    const onNavigate = (event: Event) => {
      if (goToRef.current((event as CustomEvent<SiteNavId>).detail)) event.preventDefault();
    };
    window.addEventListener(SITE_NAV_EVENT, onNavigate);
    return () => window.removeEventListener(SITE_NAV_EVENT, onNavigate);
  }, []);

  const [wantsTable, setWantsTable] = useState(false);
  const controlsSheetRef = useRef<HTMLElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  useChromeClearance(shellRef);
  const vizControls: VizControlsProps = {
    lexicalColorMode: c.lexicalColorMode,
    setLexicalColorMode: c.setLexicalColorMode,
    mainVizRef: c.mainVizRef,
    vizMode: c.vizMode,
    selectedSurahId: c.selectedSurahId,
    showTable: wantsTable,
    onToggleTable: () => setWantsTable((wants) => !wants),
  };
  const settings: ComponentProps<typeof DisplaySettingsPanel> = {
    theme: c.theme,
    onThemeChange: c.setTheme,
    colorTheme: c.colorThemeId,
    onColorThemeChange: c.setColorThemeId,
    customColorTheme: c.customColorTheme,
    onCustomColorThemeChange: c.handleCustomColorThemeChange,
    onResetCustomColorTheme: c.handleResetCustomColorTheme,
    experienceLevel: c.experienceLevel,
    onExperienceLevelChange: c.handleExperienceLevelChange,
    onReplayExperience: c.handleReplayExperience,
  };

  const statusPresentation = deriveCorpusStatusPresentation(c.readiness, c.dataStatus, c.isLoadingCorpus);

  return (
    <div
      ref={shellRef}
      className="immersive-dashboard"
      data-theme={c.theme}
      data-view={c.vizMode}
      data-dock={optionsOpen && !c.isMobileViewport ? "open" : "closed"}
      data-drawer={c.isSidebarOpen ? "open" : "closed"}
    >
      <div className="neural-bg" aria-hidden />

      <SiteHeader
        onOpenSettings={() => vizControl.setMobileSettingsOpen(true)}
        onMenuOpen={vizControl.closeMobileSurface}
      >
        <div className="shell-topbar-search desktop-only" data-tour-id="global-search">
          <CommandBar
            tokens={c.allTokens}
            variant="bar"
            analyticsSurface="header"
            onTokenSelect={c.handleTokenSelect}
            onTokenHover={c.setHoverTokenId}
            onRootSelect={c.handleRootSelect}
            onSearchOpened={() => c.handleSearchOpened("header")}
            onSearchQuerySubmitted={(q) => c.handleSearchQuerySubmitted(q, "header")}
            onSearchResultSelected={(m) => c.handleSearchResultSelected(m, "header")}
            onResultNavigate={c.handleSearchResultNavigate}
          />
        </div>
      </SiteHeader>

      {/* ── The rail: the site's places. A phone has the tab bar instead. ── */}
      <div className="viz-dock">
        <JourneyRail inDock />
      </div>

      {/* ── What belongs to the view: its options (closed until asked for),
          the card of what the pointer chose, the legend and the zoom. On a
          desktop they float beside the rail and along the bottom edge; on a
          phone they are one sheet. It stands before the view in the document,
          so a keyboard reader who turns the table on is next to it. ── */}
      {(!c.isMobileViewport || optionsOpen) && (
        <aside
          ref={controlsSheetRef}
          id="viz-options"
          className="viz-sidebar-stack"
          data-open={optionsOpen ? "true" : "false"}
          aria-label={t("overlay.viewPanel")}
          data-tour-id="graph-toolbar"
        >
          <SheetHead
            sheetRef={controlsSheetRef}
            onClose={() => setOptionsOpen(false)}
            closeLabel={t("overlay.collapsePanel")}
          />
          {optionsOpen && <ViewTools {...vizControls} settings={c.isMobileViewport ? undefined : settings} />}
          <div id="viz-sidebar-portal" className="viz-sidebar-content" />
        </aside>
      )}

      {/* ── Main visualization area ── */}
      <main ref={c.mainVizRef} className="immersive-viewport viz-fullwidth" data-tour-id="main-viewport">
        <VisualizationViewport
          vizMode={c.vizMode}
          allTokens={c.allTokens}
          experienceLevel={c.experienceLevel}
          selectedSurahId={c.selectedSurahId}
          selectedAyahInSurah={c.selectedAyahInSurah}
          selectedRoot={c.selectedRoot}
          selectedRootValue={c.selectedRootValue}
          selectedLemmaValue={c.selectedLemmaValue}
          flows={c.flows}
          roots={c.roots}
          tokenById={c.tokenById}
          theme={c.theme}
          lexicalColorMode={c.lexicalColorMode}
          setHoverTokenId={c.setHoverTokenId}
          setFocusedTokenId={c.handleGraphFocus}
          focusedToken={c.focusedToken}
          focusedTokenId={c.focusedTokenId}
          setSelectedSurahId={c.selectSurah}
          handleRootSelect={c.handleRootSelect}
          handleSurahSelect={c.handleSurahSelect}
          onExploreRoots={() => c.handleVizModeChange("root-network")}
          wantsTable={wantsTable && !(c.isMobileViewport && c.vizMode === READER_MODE)}
          readerView={c.readerView}
          setReaderView={c.setReaderView}
        />
      </main>

      {/* ── Right context drawer ── */}
      <ContextDrawer
        isOpen={c.isSidebarOpen}
        onToggleOpen={() => c.setIsSidebarOpen(!c.isSidebarOpen)}
        allTokens={c.allTokens}
        vizMode={c.vizMode}
        nextSteps={
          thread.steps.length > 0 && thread.thingKind !== "surah" ? (
            <div className="thread-panel" role="group" aria-label={tThread("inPanel")}>
              <p className="thread-panel-title">{tThread("inPanel")}</p>
              <ThreadSteps steps={thread.steps} onStep={thread.onStep} idPrefix="inspector-step" />
            </div>
          ) : null
        }
        // The reader picks no word of its own for an ayah.
        inspectorToken={c.vizMode === READER_MODE && !c.selectedRoot && parseAyahFocusId(c.focusedTokenId) ? null : c.inspectorTokenFinal}
        inspectorMode={c.inspectorModeFinal}
        selectedSurahId={c.selectedSurahId}
        explainRequestId={explainRequestId}
        clearFocus={clearFocus}
        onRootSelect={c.handleRootSelect}
        onSelectSurah={c.handleSurahSelect}
        onSelectAyah={handleSelectAyah}
        onLemmaSelect={c.handleLemmaSelect}
        isCorpusLoading={c.isLoadingCorpus}
      />

      {/* ── Title row ── */}
      <StatusBar
        isLoading={c.isLoadingCorpus}
        loadingProgress={c.loadingProgress}
        dataStatus={c.dataStatus}
        statusPresentation={statusPresentation}
        searchStatus={c.searchStatus}
        onRetryCorpus={c.retryCorpus}
        vizMode={c.vizMode}
        onVizModeChange={c.handleVizModeChange}
        onOpenExplain={handleOpenExplain}
        selectedSurahId={c.selectedSurahId}
        onSurahChange={c.selectSurah}
        selectedRoot={c.selectedRoot}
        selectedLemma={c.selectedLemma}
        selectedAyah={focusedAyah?.ayah ?? null}
        selectedAyahSurahName={
          focusedAyah && focusedAyah.sura !== c.selectedSurahId ? surahDisplayName(focusedAyah.sura, locale) : null
        }
        onClearRoot={clearRoot}
        onClearAyah={clearAyahFocus}
        showTable={wantsTable}
        onToggleTable={vizControls.onToggleTable}
        isDetailsOpen={c.isSidebarOpen}
        onToggleDetails={() => c.setIsSidebarOpen(!c.isSidebarOpen)}
        isControlsOpen={optionsOpen}
        onToggleControls={vizControl.toggleLeftSidebar}
        thread={
          <ThreadBar stops={thread.stops} index={thread.index} onGoTo={thread.goTo} thing={thread.thing} steps={thread.steps} onStep={thread.onStep} invite={thread.invite} />
        }
      />

      {/* First-task feedback prompt */}
      {c.showFirstTaskFeedbackPrompt && (
        <div className="ui-floating-feedback" role="status" aria-live="polite">
          <p>{t("feedbackPrompt.question")}</p>
          <div className="ui-floating-feedback-actions">
            <button type="button" onClick={() => c.handleFirstTaskFeedback("helpful")}>{t("feedbackPrompt.helpful")}</button>
            <button type="button" onClick={() => c.handleFirstTaskFeedback("not_helpful")}>{t("feedbackPrompt.notHelpful")}</button>
            <button type="button" onClick={c.handleDismissFirstTaskFeedback}>{t("feedbackPrompt.dismiss")}</button>
          </div>
        </div>
      )}

      {/* Phones: the settings sheet the site menu opens. */}
      {c.isMobileViewport && (
        <DisplaySettingsPanel
          {...settings}
          isOpen={vizControl.isMobileSettingsOpen}
          onOpenChange={vizControl.setMobileSettingsOpen}
          hideTrigger
        />
      )}
      <MobileSearchOverlay
        tokens={c.allTokens}
        onTokenSelect={c.handleTokenSelect}
        onTokenHover={c.setHoverTokenId}
        onRootSelect={c.handleRootSelect}
        onSearchOpened={() => c.handleSearchOpened("mobile")}
        onSearchQuerySubmitted={(q) => c.handleSearchQuerySubmitted(q, "mobile")}
        onSearchResultSelected={(m) => c.handleSearchResultSelected(m, "mobile")}
        onResultNavigate={c.handleSearchResultNavigate}
      />

      {/* Onboarding overlays */}
      <FirstRunMission
        isOpen={c.firstRunState === "intent-selection"}
        onSelectIntent={c.handleSelectMissionIntent}
        onSkip={c.handleOnboardingSkip}
        showOnStartup={c.showOnStartup}
        onShowOnStartupChange={c.handleOnboardingStartupChange}
      />
      {c.firstRunState === "mission-active" && c.activeMissionIntent && (
        <MissionChecklist
          isOpen
          missionIntent={c.activeMissionIntent}
          progress={c.missionProgress}
          onDismiss={c.handleMissionEnd}
          onComplete={c.handleMissionComplete}
        />
      )}
    </div>
  );
}

export default function AppShell({ initialCorpusData, initialThemePreference }: AppShellProps) {
  return (
    <VizControlProvider>
      <AppShellContent initialCorpusData={initialCorpusData} initialThemePreference={initialThemePreference} />
    </VizControlProvider>
  );
}
