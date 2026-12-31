"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import SelectionChip from "@/components/shell/SelectionChip";
import Icon from "@/components/ui/Icon";
import VisualizationSwitcher from "@/components/ui/VisualizationSwitcher";
import { vizCatalogEntry } from "@/lib/config/vizCatalog";
import { SURAH_NAMES, surahDisplayName } from "@/lib/data/surahData";
import type { CorpusStatusPresentation } from "@/lib/corpus/statusPresentation";
import type { VisualizationMode } from "@/lib/schema/visualizationTypes";

interface StatusBarProps {
  isLoading: boolean;
  loadingProgress: { currentSura: number; totalSuras: number } | null;
  dataStatus: string;
  statusPresentation: CorpusStatusPresentation;
  searchStatus: string;
  /** Load the corpus again after it failed. */
  onRetryCorpus: () => void;

  vizMode: VisualizationMode;
  onVizModeChange: (mode: VisualizationMode) => void;
  onOpenExplain: () => void;
  selectedSurahId: number;
  onSurahChange: (surahId: number) => void;

  selectedRoot: string | null;
  selectedLemma: string | null;
  selectedAyah: number | null;
  /** The ayah's surah, when it is not the one on screen. */
  selectedAyahSurahName: string | null;
  onClearRoot: () => void;
  onClearAyah: () => void;

  /** Phones, where the toolbar's controls and the panels are sheets. */
  showTable: boolean;
  onToggleTable: () => void;
  isDetailsOpen: boolean;
  onToggleDetails: () => void;
  isControlsOpen: boolean;
  onToggleControls: () => void;
  /** The thread: the trail and the next steps, under the title row. */
  thread?: React.ReactNode;
}

/**
 * The title row: which view this is, of what, and what is selected. The state
 * of the data shows only while it is loading or when something went wrong.
 */
export default function StatusBar({
  isLoading,
  loadingProgress,
  dataStatus,
  statusPresentation,
  searchStatus,
  onRetryCorpus,
  vizMode,
  onVizModeChange,
  onOpenExplain,
  selectedSurahId,
  onSurahChange,
  selectedRoot,
  selectedLemma,
  selectedAyah,
  selectedAyahSurahName,
  onClearRoot,
  onClearAyah,
  showTable,
  onToggleTable,
  isDetailsOpen,
  onToggleDetails,
  isControlsOpen,
  onToggleControls,
  thread,
}: StatusBarProps) {
  const t = useTranslations("Index");
  const tSearch = useTranslations("SearchWorkspace");
  const tBar = useTranslations("MobileBottomBar");
  const tTable = useTranslations("VizTable");
  const tHelp = useTranslations("VizIntroCard");
  const locale = useLocale();
  const [isExpanded, setIsExpanded] = useState(false);

  const needs = vizCatalogEntry(vizMode)?.needs;
  const isAboutASurah = needs === "surah" || needs === "ayah";
  const title = t(`dataStatus.${dataStatus}.title`);
  const failed = dataStatus === "fallback";
  const progress = loadingProgress ? Math.round((loadingProgress.currentSura / loadingProgress.totalSuras) * 100) : null;

  const notices: { key: string; title: string; description: string }[] = [];
  if (statusPresentation.showFallbackMessage) {
    notices.push({ key: "fallback", title: t("overlay.fallbackTitle"), description: t("overlay.fallbackDescription") });
  }
  if (statusPresentation.showLoadingMessage) {
    notices.push({ key: "loading", title: t("overlay.loadingTitle"), description: tSearch("loadingMessage") });
  }
  if (searchStatus === "unavailable") {
    notices.push({ key: "search", title: t("overlay.searchUnavailableTitle"), description: t("overlay.searchUnavailableDescription") });
  }

  return (
    <div className="status-bar" data-state={failed ? "failed" : isLoading ? "loading" : "ready"}>
      {isLoading && (
        <div className="status-bar-progress" aria-hidden="true">
          <div style={{ width: `${progress ?? 28}%` }} />
        </div>
      )}

      <div className="status-bar-row">
        <VisualizationSwitcher currentMode={vizMode} onModeChange={onVizModeChange} hasRoot={Boolean(selectedRoot)} />
        {isAboutASurah && (
          <label className="surah-picker">
            <span className="sr-only">{t("surahPicker")}</span>
            <select value={selectedSurahId} onChange={(event) => onSurahChange(Number(event.target.value))}>
              {Object.keys(SURAH_NAMES).map((id) => (
                <option key={id} value={id}>
                  {id}. {surahDisplayName(Number(id), locale)}
                </option>
              ))}
            </select>
            <Icon name="chevron" size={16} />
          </label>
        )}
        {/* What the reader can ask for: how to read the view (the one place
            for help), its details on a phone, and its options. */}
        <div className="status-bar-sheets">
          {showTable && (
            <button type="button" className="ui-icon-btn mobile-only" aria-pressed onClick={onToggleTable} aria-label={tTable("toggle")}>
              <Icon name="table" />
            </button>
          )}
          <button type="button" className="ui-icon-btn desktop-only" data-testid="viz-help" onClick={onOpenExplain} aria-label={tHelp("chipLabel")} title={tHelp("chipLabel")}>
            <Icon name="quiz" />
            <span className="status-bar-btn-label" aria-hidden="true">{t("overlay.helpShort")}</span>
          </button>
          <button
            type="button"
            className="ui-icon-btn mobile-only"
            data-testid="mobile-viz-bar-tools"
            aria-pressed={isDetailsOpen}
            onClick={onToggleDetails}
            aria-label={isDetailsOpen ? tBar("hideTools") : tBar("showTools")}
          >
            <Icon name="details" />
            <span className="status-bar-btn-label" aria-hidden="true">{t("overlay.detailsShort")}</span>
          </button>
          <button
            type="button"
            className="ui-icon-btn status-bar-options"
            data-testid="mobile-viz-bar-legend"
            aria-expanded={isControlsOpen}
            aria-controls="viz-options"
            onClick={onToggleControls}
            aria-label={isControlsOpen ? t("overlay.hideOptions") : t("overlay.showOptions")}
            title={isControlsOpen ? t("overlay.hideOptions") : t("overlay.showOptions")}
          >
            <Icon name="sliders" />
            <span className="status-bar-btn-label" aria-hidden="true">{t("overlay.optionsShort")}</span>
            <span className="status-bar-options-label" aria-hidden="true">{t("overlay.showOptions")}</span>
          </button>
        </div>
      </div>

      <SelectionChip
        root={selectedRoot}
        lemma={selectedLemma}
        ayah={selectedAyah}
        ayahSurahName={selectedAyahSurahName}
        onClearRoot={onClearRoot}
        onClearAyah={onClearAyah}
      />

      {thread}

      <span
        className={`status-bar-label ${failed ? "" : "sr-only"}`}
        data-status={dataStatus}
        data-testid={isLoading ? "explore-loading-indicator" : undefined}
      >
        {title}
      </span>
      {failed && (
        <button type="button" className="ui-control" data-testid="corpus-retry" onClick={onRetryCorpus}>
          {t("overlay.retry")}
        </button>
      )}
      {notices.length > 0 && (
        <button
          type="button"
          className="ui-text-btn status-bar-toggle"
          onClick={() => setIsExpanded(!isExpanded)}
          aria-expanded={isExpanded}
          aria-label={isExpanded ? t("overlay.collapseNotifications") : t("overlay.expandNotifications")}
        >
          {isLoading && progress !== null ? `${progress}%` : <Icon name="details" />}
        </button>
      )}

      {isExpanded && notices.length > 0 && (
        <div className="status-bar-notices">
          {notices.map((notice) => (
            <div key={notice.key} role="status" aria-live="polite">
              <strong>{notice.title}</strong>
              <span>{notice.description}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
