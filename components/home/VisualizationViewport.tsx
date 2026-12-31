"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { VizErrorBoundary } from "@/components/ErrorBoundary";
import VizDataTable from "@/components/viz/VizDataTable";
import type { ConcordanceSelection } from "@/lib/corpus/concordanceClient";
import { SURAH_NAMES, surahDisplayName } from "@/lib/data/surahData";
import { ayahFocusId } from "@/lib/viz/focusId";
import { buildVizTable, hasVizTable, type Collocates, type TableAction } from "@/lib/viz/tableModel";
import { useVisibleArea } from "@/lib/viz/useVisibleArea";
import type { ExperienceLevel } from "@/lib/schema/experience";
import type { VisualizationMode } from "@/lib/schema/visualizationTypes";
import type { CorpusToken, RootWordFlow } from "@/lib/schema/types";
import type { LexicalColorMode } from "@/lib/theme/lexicalColoring";

function VizFallback() {
  const t = useTranslations("VizTable");
  return (
    <div role="status" style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", height: "100%", minHeight: 200 }}>
      <div style={{ textAlign: "center", color: "var(--ink-muted)" }}>
        <div style={{ width: 32, height: 32, border: "3px solid var(--line)", borderTopColor: "var(--accent)", borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 0.5rem" }} />
        <span style={{ fontSize: "0.85rem" }}>{t("loading")}</span>
      </div>
    </div>
  );
}

function buildVizComponent<T>(loader: Parameters<typeof dynamic<T>>[0]) {
  return dynamic(loader, { loading: () => <VizFallback />, ssr: false });
}

const RadialSuraMap = buildVizComponent(() => import("@/components/visualisations/RadialSuraMap"));
const RootNetworkGraph = buildVizComponent(() => import("@/components/visualisations/RootNetworkGraph"));
const SurahDistributionGraph = buildVizComponent(() => import("@/components/visualisations/SurahDistributionGraph"));
const ArcFlowDiagram = buildVizComponent(() => import("@/components/visualisations/ArcFlowDiagram"));
const AyahDependencyGraph = buildVizComponent(() => import("@/components/visualisations/AyahDependencyGraph"));
const RootFlowSankey = buildVizComponent(() => import("@/components/visualisations/RootFlowSankey"));
const CorpusArchitectureMap = buildVizComponent(() => import("@/components/visualisations/CorpusArchitectureMap"));
const KnowledgeGraphViz = buildVizComponent(() => import("@/components/visualisations/KnowledgeGraphViz"));
const CollocationNetworkGraph = buildVizComponent(() => import("@/components/visualisations/CollocationNetworkGraph"));
const ConcordanceRings = buildVizComponent(() => import("@/components/visualisations/ConcordanceRings"));

/** Room between the title row and the table. */
const TABLE_GAP = 12;

interface VisualizationViewportProps {
  vizMode: VisualizationMode;
  allTokens: CorpusToken[];
  experienceLevel: ExperienceLevel;
  selectedSurahId: number;
  selectedAyahInSurah: number | null;
  /** The globally focused token — the structure map lights its occurrence
   *  wire from this, wherever the ayah was picked. */
  focusedToken: CorpusToken | null;
  selectedRoot: string | null;
  selectedRootValue: string | null;
  selectedLemmaValue: string | null;
  flows: RootWordFlow[];
  roots: string[];
  tokenById: Map<string, CorpusToken>;
  theme: "light" | "dark";
  lexicalColorMode: LexicalColorMode;
  setHoverTokenId: (tokenId: string | null) => void;
  setFocusedTokenId: (tokenId: string | null) => void;
  setSelectedSurahId: (surahId: number) => void;
  handleRootSelect: (root: string | null) => void;
  handleSurahSelect: (surahId: number, nextMode?: "radial-sura" | "root-network") => void;
  /** Knowledge graph empty state: "Browse roots" CTA switches to root-network. */
  onExploreRoots?: () => void;
  /** The reader asked for the numbers instead of the picture. */
  wantsTable: boolean;
}

export default function VisualizationViewport({
  vizMode,
  allTokens,
  experienceLevel,
  selectedSurahId,
  selectedAyahInSurah,
  focusedToken,
  selectedRoot,
  selectedRootValue,
  selectedLemmaValue,
  flows,
  roots,
  tokenById,
  theme,
  lexicalColorMode,
  setHoverTokenId,
  setFocusedTokenId,
  setSelectedSurahId,
  handleRootSelect,
  handleSurahSelect,
  onExploreRoots,
  wantsTable,
}: VisualizationViewportProps) {
  const t = useTranslations("VizTable");
  const tm = useTranslations("VizCatalog");
  const locale = useLocale();
  const regionRef = useRef<HTMLElement>(null);
  const area = useVisibleArea(regionRef);
  // These two views work out their own numbers; the table shows the same ones.
  const [concordance, setConcordance] = useState<ConcordanceSelection | null>(null);
  const [collocates, setCollocates] = useState<Collocates | null>(null);
  const [shownAyah, setShownAyah] = useState(selectedAyahInSurah ?? 1);

  const vizContent = (() => {
    switch (vizMode) {
      case "radial-sura":
        return (
          <RadialSuraMap
            tokens={allTokens}
            suraId={selectedSurahId}
            suraNameArabic={SURAH_NAMES[selectedSurahId]?.arabic || ""}
            onTokenHover={setHoverTokenId}
            onTokenFocus={setFocusedTokenId}
            onRootSelect={handleRootSelect}
            highlightRoot={selectedRoot}
            focusAyah={selectedAyahInSurah}
            theme={theme}
            lexicalColorMode={lexicalColorMode}
          />
        );
      case "root-network":
        return (
          <RootNetworkGraph
            tokens={allTokens}
            onTokenHover={setHoverTokenId}
            onTokenFocus={setFocusedTokenId}
            onRootSelect={handleRootSelect}
            highlightRoot={selectedRoot}
            selectedSurahId={selectedSurahId}
            theme={theme}
            lexicalColorMode={lexicalColorMode}
          />
        );
      case "surah-distribution":
        return (
          <SurahDistributionGraph
            tokens={allTokens}
            onTokenHover={setHoverTokenId}
            onTokenFocus={setFocusedTokenId}
            onSurahSelect={(surahId) => handleSurahSelect(surahId, "radial-sura")}
            highlightRoot={selectedRoot}
            theme={theme}
            lexicalColorMode={lexicalColorMode}
          />
        );
      case "corpus-architecture":
        return (
          <CorpusArchitectureMap
            tokens={allTokens}
            selectedSurahId={selectedSurahId}
            highlightRoot={selectedRoot}
            onNodeSelect={(type, id) => {
              if (type === "surah") setSelectedSurahId(id as number);
              if (type === "root") handleRootSelect(id as string);
            }}
            onTokenFocus={setFocusedTokenId}
            onTokenHover={setHoverTokenId}
            focusedSura={focusedToken?.sura ?? null}
            focusedAyah={focusedToken?.ayah ?? null}
            theme={theme}
            lexicalColorMode={lexicalColorMode}
          />
        );
      case "arc-flow":
        return (
          <ArcFlowDiagram
            tokens={allTokens}
            groupBy="root"
            onTokenHover={setHoverTokenId}
            onTokenFocus={setFocusedTokenId}
            selectedSurahId={selectedSurahId}
            selectedAyah={selectedAyahInSurah}
            selectedRoot={selectedRootValue}
            selectedLemma={selectedLemmaValue}
            experienceLevel={experienceLevel}
            theme={theme}
            lexicalColorMode={lexicalColorMode}
          />
        );
      case "dependency-tree":
        return (
          <AyahDependencyGraph
            tokens={allTokens}
            selectedSurahId={selectedSurahId}
            selectedAyah={selectedAyahInSurah}
            onTokenHover={setHoverTokenId}
            onTokenFocus={setFocusedTokenId}
            onSurahChange={setSelectedSurahId}
            onAyahShown={setShownAyah}
            focusedTokenId={focusedToken?.id ?? null}
            highlightRoot={selectedRoot}
            theme={theme}
            lexicalColorMode={lexicalColorMode}
          />
        );
      case "knowledge-graph":
        return (
          <KnowledgeGraphViz
            tokens={allTokens}
            onRootSelect={handleRootSelect}
            highlightRoot={selectedRoot}
            theme={theme}
            onExploreRoots={onExploreRoots}
          />
        );
      case "sankey-flow":
        return (
          <RootFlowSankey
            flows={flows}
            roots={roots}
            tokenById={tokenById}
            onTokenHover={setHoverTokenId}
            onTokenFocus={setFocusedTokenId}
            selectedSurahId={selectedSurahId}
            experienceLevel={experienceLevel}
            theme={theme}
            lexicalColorMode={lexicalColorMode}
            highlightRoot={selectedRoot}
            onRootSelect={handleRootSelect}
            onSurahChange={setSelectedSurahId}
          />
        );
      case "collocation-network":
        return (
          <CollocationNetworkGraph
            tokens={allTokens}
            onTokenHover={setHoverTokenId}
            onTokenFocus={setFocusedTokenId}
            onRootSelect={handleRootSelect}
            experienceLevel={experienceLevel}
            highlightRoot={selectedRoot}
            selectedSurahId={selectedSurahId}
            theme={theme}
            onDataReady={setCollocates}
          />
        );
      case "concordance-rings":
        return (
          <ConcordanceRings
            theme={theme}
            highlightRoot={selectedRoot}
            onRootSelect={handleRootSelect}
            onSelectionChange={setConcordance}
          />
        );
      default:
        return null;
    }
  })();

  const showTable = wantsTable && hasVizTable(vizMode);
  const table = useMemo(
    () =>
      showTable
        ? buildVizTable(vizMode, {
            tokens: allTokens,
            flows,
            surah: selectedSurahId,
            ayah: shownAyah,
            root: selectedRoot,
            locale,
            concordance,
            collocates,
          })
        : null,
    [showTable, vizMode, allTokens, flows, selectedSurahId, shownAyah, selectedRoot, locale, concordance, collocates]
  );

  const handleTableAction = useCallback(
    (action: TableAction) => {
      if (action.type === "root") handleRootSelect(action.value);
      else if (action.type === "token") setFocusedTokenId(action.value);
      else if (vizMode === "surah-distribution") handleSurahSelect(action.value, "radial-sura");
      else setSelectedSurahId(action.value);
    },
    [vizMode, handleRootSelect, setFocusedTokenId, handleSurahSelect, setSelectedSurahId]
  );

  const isCurrent = (action: TableAction) => {
    if (action.type === "surah") return action.value === selectedSurahId;
    if (action.type === "root") return action.value === selectedRoot;
    return (
      action.value === focusedToken?.id ||
      (selectedAyahInSurah !== null && action.value === ayahFocusId(selectedSurahId, selectedAyahInSurah))
    );
  };

  const modeLabel = tm(`${vizMode}.name` as Parameters<typeof tm>[0]);
  const surahLabel = surahDisplayName(selectedSurahId, locale);
  const subject = selectedRoot
    ? t("headingWithRoot", { view: modeLabel, surah: surahLabel, root: selectedRoot })
    : t("heading", { view: modeLabel, surah: surahLabel });

  const caption = (() => {
    const values = { surah: surahLabel, ayah: shownAyah, root: selectedRoot ?? "" };
    switch (vizMode) {
      case "radial-sura":
        return t("captions.ayahs", values);
      case "dependency-tree":
        return t("captions.words", values);
      case "root-network":
        return t("captions.roots", values);
      case "sankey-flow":
        return t(selectedRoot ? "captions.forms" : "captions.roots", values);
      case "collocation-network":
        return t("captions.collocates");
      case "concordance-rings":
        return t("captions.concordance");
      default:
        return t("captions.surahs");
    }
  })();

  // What the table is about. Only a change of subject sends the reader back to
  // its top: choosing a surah in a list of surahs must not.
  const tableSubject = (() => {
    switch (vizMode) {
      case "radial-sura":
      case "root-network":
        return selectedSurahId;
      case "dependency-tree":
        return `${selectedSurahId}:${shownAyah}`;
      case "sankey-flow":
        return selectedRoot ?? selectedSurahId;
      case "collocation-network":
        return selectedRoot;
      default:
        return "all";
    }
  })();

  return (
    <section ref={regionRef} aria-label={modeLabel} className="viz-region">
      <h1>{subject}</h1>
      {/* The picture stays mounted behind the table: its controls keep working
          in the side panel, and its zoom is there when the reader returns. */}
      <div className="viz-picture" inert={showTable} style={{ visibility: showTable ? "hidden" : undefined }}>
        <VizErrorBoundary name={vizMode}>{vizContent ?? <VizFallback />}</VizErrorBoundary>
      </div>
      {table && (
        <div
          key={`${vizMode}:${tableSubject}`}
          className="viz-table-panel"
          style={area.width > 0 ? { top: area.y + TABLE_GAP, left: area.x, width: area.width, height: Math.max(0, area.height - TABLE_GAP) }
              : { inset: 0, top: TABLE_GAP }}
        >
          <VizDataTable
            table={table}
            caption={caption}
            note={vizMode === "collocation-network" ? t("estimateNote") : undefined}
            isCurrent={isCurrent}
            onAction={handleTableAction}
          />
        </div>
      )}
      <style jsx>{`
        .viz-region,
        .viz-picture {
          position: relative;
          width: 100%;
          height: 100%;
        }
        h1 {
          position: absolute;
          width: 1px;
          height: 1px;
          margin: -1px;
          overflow: hidden;
          clip-path: inset(50%);
          white-space: nowrap;
        }
        .viz-table-panel {
          position: absolute;
          z-index: 5;
          overflow-y: auto;
          padding: 0 16px 24px;
        }
        /* Clear of the pull-tabs on the inner edges of both side panels. */
        @media (min-width: 981px) {
          .viz-table-panel {
            padding-inline: 36px;
          }
        }
      `}</style>
    </section>
  );
}
