"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import SheetHead from "@/components/ui/SheetHead";
import Icon from "@/components/ui/Icon";
import { VIZ_GROUPS, listedViews, vizCatalogEntry } from "@/lib/config/vizCatalog";
import type { VisualizationMode } from "@/lib/schema/visualizationTypes";

interface VisualizationSwitcherProps {
  currentMode: VisualizationMode;
  onModeChange: (mode: VisualizationMode) => void;
  /** A root is chosen: the views about a root are the ones to suggest. */
  hasRoot?: boolean;
}

/** The few views offered first; the rest wait under "All views". */
const SUGGESTED: Record<"root" | "surah", VisualizationMode[]> = {
  root: ["collocation-network", "sankey-flow", "corpus-architecture", "radial-sura"],
  surah: ["radial-sura", "root-network", "dependency-tree", "corpus-architecture"],
};


/**
 * The view picker. It asks what the reader wants to see and lists the question
 * each view answers, with the view's name beneath for those who know it.
 */
export default function VisualizationSwitcher({ currentMode, onModeChange, hasRoot = false }: VisualizationSwitcherProps) {
  const t = useTranslations("VisualizationSwitcher");
  const tCatalog = useTranslations("VizCatalog");
  const [isExpanded, setIsExpanded] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const suggested = SUGGESTED[hasRoot ? "root" : "surah"].filter((mode) => mode !== currentMode).slice(0, 3);
  const dropdownId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const current = vizCatalogEntry(currentMode);
  const nameOf = (mode: VisualizationMode) => tCatalog(`${mode}.name` as never);
  const questionOf = (mode: VisualizationMode) => tCatalog(`${mode}.question` as never);

  useEffect(() => {
    if (!isExpanded) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (!triggerRef.current?.contains(target) && !dropdownRef.current?.contains(target)) {
        setIsExpanded(false);
      }
    };

    // preventDefault marks the key as spent, so the same press doesn't also
    // clear the selection (AppShell's Escape handler).
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setIsExpanded(false);
      triggerRef.current?.focus();
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isExpanded]);

  // Start the reader on the view they are in, so the arrows move from there.
  useEffect(() => {
    if (!isExpanded) return;
    (dropdownRef.current?.querySelector<HTMLElement>("[aria-current]") ?? dropdownRef.current?.querySelector<HTMLElement>(".ui-viz-switcher-option"))?.focus();
  }, [isExpanded, showAll]);

  const close = () => {
    setIsExpanded(false);
    setShowAll(false);
    triggerRef.current?.focus();
  };

  const handleModeSelect = useCallback(
    (mode: VisualizationMode) => {
      onModeChange(mode);
      setIsExpanded(false);
      setShowAll(false);
      triggerRef.current?.focus();
    },
    [onModeChange]
  );

  const handleArrowKeys = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const options = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(".ui-viz-switcher-option"));
    const at = options.indexOf(document.activeElement as HTMLElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    event.preventDefault();
    options[(at + step + options.length) % options.length]?.focus();
  };

  return (
    <div className="ui-viz-switcher" data-tour-id="viz-switcher-root">
      <button
        ref={triggerRef}
        type="button"
        className="ui-viz-switcher-current"
        data-testid="viz-switcher-trigger"
        aria-haspopup="dialog"
        aria-expanded={isExpanded}
        aria-controls={isExpanded ? dropdownId : undefined}
        onClick={() => setIsExpanded(!isExpanded)}
      >
        <span className="ui-viz-switcher-label">{nameOf(currentMode)}</span>
        <Icon name="chevron" size={16} />
      </button>

      {isExpanded && (
        <div
          ref={dropdownRef}
          className="ui-popover ui-viz-switcher-dropdown"
          id={dropdownId}
          role="dialog"
          aria-label={t("title")}
          onKeyDown={handleArrowKeys}
        >
          <SheetHead sheetRef={dropdownRef} onClose={close} closeLabel={t("close")} />
          <p className="ui-viz-switcher-title" aria-hidden="true">{t("title")}</p>
          {!showAll && (
            <div className="ui-viz-switcher-section" role="group" aria-label={t("suggested")}>
              <strong className="ui-viz-switcher-section-head" aria-hidden="true">{t("suggested")}</strong>
              {suggested.map((mode) => (
                <button type="button" key={mode} className="ui-viz-switcher-option" data-mode={mode} data-testid={`viz-option-${mode}`} onClick={() => handleModeSelect(mode)}>
                  <span className="ui-viz-switcher-question">{questionOf(mode)}</span>
                  <span className="ui-viz-switcher-name">{nameOf(mode)}</span>
                </button>
              ))}
              <button type="button" className="ui-viz-switcher-option ui-viz-switcher-all" data-testid="viz-all-views" aria-expanded={false} onClick={() => setShowAll(true)}>
                <span className="ui-viz-switcher-question">{t("allViews")}</span>
                <Icon name="chevron" size={16} />
              </button>
            </div>
          )}
          {showAll && VIZ_GROUPS.map((group) => {
            // An unlisted view is reached by a link; while open it still has
            // to appear, or the list would show the reader nowhere.
            const modes = listedViews(group).map((entry) => entry.mode);
            if (current && !current.listed && current.group === group) modes.push(current.mode);
            return (
              <div key={group} className="ui-viz-switcher-section" role="group" aria-label={tCatalog(`group.${group}`)}>
                <strong className="ui-viz-switcher-section-head" aria-hidden="true">{tCatalog(`group.${group}`)}</strong>
                {modes.map((mode) => (
                  <button
                    type="button"
                    key={mode}
                    className={`ui-viz-switcher-option ${currentMode === mode ? "active" : ""}`}
                    data-mode={mode}
                    data-testid={`viz-option-${mode}`}
                    aria-current={currentMode === mode ? "true" : undefined}
                    onClick={() => handleModeSelect(mode)}
                  >
                    <span className="ui-viz-switcher-question">{questionOf(mode)}</span>
                    <span className="ui-viz-switcher-name">{nameOf(mode)}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
