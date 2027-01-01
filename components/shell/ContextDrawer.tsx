"use client";

import { useState, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import MorphologyInspector from "@/components/inspectors/MorphologyInspector";
import CorpusIndex from "@/components/ui/CorpusIndex";
import SheetHead from "@/components/ui/SheetHead";
import GlossaryChips from "@/components/ui/GlossaryChips";
import VizExplainer from "@/components/ui/VizExplainer";
import type { CorpusToken } from "@/lib/schema/types";
import type { VisualizationMode } from "@/lib/schema/visualizationTypes";

export type DrawerTab = "inspect" | "explain" | "index";

interface ContextDrawerProps {
  isOpen: boolean;
  onToggleOpen: () => void;
  allTokens: CorpusToken[];
  vizMode: VisualizationMode;
  inspectorToken: CorpusToken | null;
  /** Where the chosen thing can take the reader next; shown under its ayahs. */
  nextSteps?: React.ReactNode;
  inspectorMode: "hover" | "focus" | "idle";
  selectedSurahId: number;
  /** Bumped by the title row's question mark to request the Explain tab (mirrors the
   *  token-focus → Inspect auto-switch below). */
  explainRequestId?: number;
  clearFocus: () => void;
  onRootSelect: (root: string | null) => void;
  onSelectSurah: (surahId: number, preferredView?: "root-network" | "radial-sura") => void;
  onSelectAyah: (surahId: number, tokenId: string) => void;
  onLemmaSelect: (lemma: string) => void;
  /** True while the full corpus is still streaming in — lets the inspector
   *  mark click-computed counts as "still counting" instead of silently
   *  showing partial numbers. */
  isCorpusLoading?: boolean;
}

/**
 * Auto-switching contextual drawer.
 * A word chosen in the view shows its details; otherwise the reader's own
 * choice of tab stands.
 */
export default function ContextDrawer({
  isOpen,
  onToggleOpen,
  allTokens,
  vizMode,
  inspectorToken,
  nextSteps,
  inspectorMode,
  selectedSurahId,
  explainRequestId,
  clearFocus,
  onRootSelect,
  onSelectSurah,
  onSelectAyah,
  onLemmaSelect,
  isCorpusLoading,
}: ContextDrawerProps) {
  const t = useTranslations("ContextDrawer");
  const [activeTab, setActiveTab] = useState<DrawerTab>("explain");

  // A viz mode that has just put something in viz-context-portal (a selected
  // ring's card, say) asks for the tab that portal lives on.
  useEffect(() => {
    const show = () => setActiveTab("explain");
    window.addEventListener("viz:context-request", show);
    return () => window.removeEventListener("viz:context-request", show);
  }, []);
  const prevTokenRef = useRef<CorpusToken | null>(null);
  const prevExplainRequestRef = useRef(explainRequestId);

  // Tab behaviour: a deliberate CLICK (focus) on a graph element opens the
  // Inspect tab. HOVER never switches tabs — it only flags a hint on the Inspect
  // tab (see showInspectHint). The user's manually-chosen tab otherwise stays put.
  useEffect(() => {
    if (inspectorToken && inspectorMode === "focus" && inspectorToken !== prevTokenRef.current) {
      setActiveTab("inspect");
    }
    prevTokenRef.current = inspectorToken;
  }, [inspectorToken, inspectorMode]);

  // The title row's question mark requests the Explain tab the same way: the ref
  // starts equal to the initial id (0), so mounting/re-rendering is a no-op —
  // only an actual bump (a real click) flips the tab.
  useEffect(() => {
    if (explainRequestId !== undefined && explainRequestId !== prevExplainRequestRef.current) {
      setActiveTab("explain");
    }
    prevExplainRequestRef.current = explainRequestId;
  }, [explainRequestId]);

  const sheetRef = useRef<HTMLElement>(null);

  // Hovering a graph element while NOT on the Inspect tab → show a hint there,
  // rather than yanking the user to a different section.
  const showInspectHint = Boolean(inspectorToken) && inspectorMode === "hover" && activeTab !== "inspect";

  const tabs: { id: DrawerTab; labelKey: string }[] = [
    { id: "inspect", labelKey: "inspect" },
    { id: "explain", labelKey: "explain" },
    { id: "index", labelKey: "index" },
  ];

  return (
    <>
      {/* Right-edge handle — the open/close affordance lives at the screen edge,
          where users instinctively look for it. Slides to the drawer's edge when open. */}
      <button
        type="button"
        className={`drawer-edge-handle ${isOpen ? "is-open" : ""}`}
        onClick={onToggleOpen}
        aria-label={isOpen ? t("collapse") : t("expand")}
        aria-expanded={isOpen}
        title={isOpen ? t("collapse") : t("expand")}
        data-tour-id="tools-toggle"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="15 18 9 12 15 6" />
        </svg>
      </button>
      <aside
        ref={sheetRef}
        className={`context-drawer ${isOpen ? "open" : ""}`}
        aria-label={t("label")}
        data-tour-id="context-drawer"
      >
      <SheetHead sheetRef={sheetRef} onClose={onToggleOpen} closeLabel={t("collapse")} />
      <div className="drawer-tabs" role="tablist" aria-label={t("panelLabel")}>
        {tabs.map((tab) => {
          const hinted = tab.id === "inspect" && showInspectHint;
          return (
            <button
              key={tab.id}
              className={`drawer-tab ${activeTab === tab.id ? "active" : ""} ${hinted ? "has-hint" : ""}`}
              onClick={() => setActiveTab(tab.id)}
              title={hinted ? t("inspectHint") : undefined}
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`drawer-panel-${tab.id}`}
              id={`drawer-tab-${tab.id}`}
            >
              {t(tab.labelKey)}
              {hinted ? <span className="drawer-tab-hint" aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>

      {/* Explain tab */}
      <div
        className="drawer-content"
        role="tabpanel"
        id="drawer-panel-explain"
        aria-labelledby="drawer-tab-explain"
        style={{ display: activeTab === "explain" ? undefined : "none" }}
      >
        {/* Mode-owned details (a selected item's card, a mode's own lists)
            portal in here, the right-hand counterpart of viz-sidebar-portal.
            Empty for modes that don't use it. */}
        <div id="viz-context-portal" className="viz-context-portal" />
        <VizExplainer vizMode={vizMode} />
        {/* What a view adds about itself (VizHelpNotes). */}
        <div id="viz-help-portal" className="viz-help-portal" />
        <GlossaryChips vizMode={vizMode} />
      </div>

      {/* Inspect tab */}
      <div
        className="drawer-content"
        role="tabpanel"
        id="drawer-panel-inspect"
        aria-labelledby="drawer-tab-inspect"
        style={{ display: activeTab === "inspect" ? undefined : "none" }}
      >
        <MorphologyInspector
          token={inspectorToken}
          mode={inspectorMode}
          onClearFocus={clearFocus}
          allTokens={allTokens}
          onRootSelect={onRootSelect}
          onSelectSurah={onSelectSurah}
          onSelectAyah={onSelectAyah}
          isCorpusLoading={isCorpusLoading}
          active={isOpen && activeTab === "inspect"}
          nextSteps={nextSteps}
        />
      </div>

      {/* Index tab */}
      <div
        className="drawer-content"
        role="tabpanel"
        id="drawer-panel-index"
        aria-labelledby="drawer-tab-index"
        style={{ display: activeTab === "index" ? undefined : "none" }}
      >
        {/* Three long lists: made when the reader asks for them. */}
        {isOpen && activeTab === "index" && (
          <CorpusIndex
            tokens={allTokens}
            onSelectSurah={onSelectSurah}
            onSelectRoot={(root) => onRootSelect(root)}
            onSelectLemma={onLemmaSelect}
            selectedSurahId={selectedSurahId}
          />
        )}
      </div>

      </aside>
    </>
  );
}
