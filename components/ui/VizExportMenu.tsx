"use client";

import { useCallback, useEffect, useId, useRef, useState, type RefObject } from "react";
import { useTranslations } from "next-intl";
import type { VisualizationMode } from "@/lib/schema/visualizationTypes";
import { exportVisualization, type ExportFormat, type ExportScope } from "@/lib/export/visualizationExport";
import Icon from "@/components/ui/Icon";
import EmbedCodeModal from "@/components/embed/EmbedCodeModal";

interface VizExportMenuProps {
  targetRef: RefObject<HTMLElement | null>;
  vizMode: VisualizationMode;
  selectedSurahId: number;
}

const EXPORT_FORMATS: ExportFormat[] = ["svg", "png", "jpeg", "pdf"];
const EXPORT_SCOPES: ExportScope[] = ["full-graph", "current-view"];
const SCOPE_LABEL_KEY: Record<ExportScope, "fullGraph" | "currentView"> = {
  "full-graph": "fullGraph",
  "current-view": "currentView",
};

function timestampForFileName(): string {
  return new Date().toISOString().replace(/\..+$/, "").replace(/[:T]/g, "-");
}

function fileBaseName(vizMode: VisualizationMode, selectedSurahId: number, scope: ExportScope): string {
  const mode = vizMode.replace(/[^a-z0-9-]+/gi, "-").toLowerCase();
  const scopeSuffix = scope === "full-graph" ? "full" : "view";
  return `quran-corpus-${mode}-${scopeSuffix}-surah-${selectedSurahId}-${timestampForFileName()}`;
}

export default function VizExportMenu({ targetRef, vizMode, selectedSurahId }: VizExportMenuProps) {
  const t = useTranslations("VizExport");
  const [isExpanded, setIsExpanded] = useState(false);
  const [isExporting, setIsExporting] = useState<ExportFormat | null>(null);
  const [exportScope, setExportScope] = useState<ExportScope>("full-graph");
  const [status, setStatus] = useState<string | null>(null);
  const [showEmbedModal, setShowEmbedModal] = useState(false);
  const dropdownId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const statusTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isExpanded) return;

    const closeIfOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsExpanded(false);
      }
    };

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsExpanded(false);
      }
    };

    document.addEventListener("mousedown", closeIfOutside);
    document.addEventListener("touchstart", closeIfOutside, { passive: true });
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("mousedown", closeIfOutside);
      document.removeEventListener("touchstart", closeIfOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isExpanded]);

  useEffect(
    () => () => {
      if (statusTimerRef.current) {
        window.clearTimeout(statusTimerRef.current);
      }
    },
    []
  );

  const clearStatusLater = useCallback(() => {
    if (statusTimerRef.current) {
      window.clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = window.setTimeout(() => {
      setStatus(null);
    }, 2800);
  }, []);

  const onExport = useCallback(
    async (format: ExportFormat) => {
      const target = targetRef.current;
      if (!target) {
        setStatus(t("status.noTarget"));
        clearStatusLater();
        setIsExpanded(false);
        return;
      }

      setIsExporting(format);
      try {
        await exportVisualization({
          container: target,
          format,
          scope: exportScope,
          fileBaseName: fileBaseName(vizMode, selectedSurahId, exportScope),
          scale: format === "pdf" ? 2.4 : 2,
        });
        setStatus(t("status.success", { format: t(`formats.${format}`) }));
      } catch {
        setStatus(t("status.failed"));
      } finally {
        setIsExpanded(false);
        setIsExporting(null);
        clearStatusLater();
      }
    },
    [targetRef, t, clearStatusLater, vizMode, selectedSurahId, exportScope]
  );

  return (
    <div className="viz-export" ref={containerRef}>
      <button
        type="button"
        className="ui-control viz-export-trigger"
        aria-expanded={isExpanded}
        aria-controls={dropdownId}
        aria-label={t("menuLabel")}
        onClick={() => setIsExpanded((prev) => !prev)}
        disabled={isExporting !== null}
      >
        <Icon name="share" size={18} />
        {isExporting ? t("exporting") : t("button")}
      </button>

      {isExpanded && (
        <div className="ui-popover viz-export-menu" id={dropdownId} role="menu" aria-label={t("menuLabel")}>
          <div className="ui-segment" role="group" aria-label={t("scopeLabel")}>
            {EXPORT_SCOPES.map((scope) => (
              <button
                key={scope}
                type="button"
                aria-pressed={exportScope === scope}
                onClick={() => setExportScope(scope)}
                disabled={isExporting !== null}
              >
                {t(`scopes.${SCOPE_LABEL_KEY[scope]}`)}
              </button>
            ))}
          </div>

          {EXPORT_FORMATS.map((format) => (
            <button
              key={format}
              type="button"
              role="menuitem"
              className="ui-menu-item"
              onClick={() => onExport(format)}
              disabled={isExporting !== null}
            >
              {t(`formats.${format}`)}
            </button>
          ))}

          <button
            type="button"
            role="menuitem"
            className="ui-menu-item"
            onClick={() => { setIsExpanded(false); setShowEmbedModal(true); }}
          >
            {t("embed")}
          </button>
        </div>
      )}

      <div className="viz-export-status" aria-live="polite">
        {status}
      </div>

      {showEmbedModal && (
        <EmbedCodeModal
          vizMode={vizMode}
          selectedSurahId={selectedSurahId}
          onClose={() => setShowEmbedModal(false)}
        />
      )}

    </div>
  );
}
