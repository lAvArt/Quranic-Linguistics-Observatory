"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import Icon from "@/components/ui/Icon";
import SheetHead from "@/components/ui/SheetHead";
import ThemeSwitcher from "@/components/ui/ThemeSwitcher";
import { usePwaInstall } from "@/components/providers/PwaProvider";
import { useKnowledge } from "@/lib/context/KnowledgeContext";
import { type ExperienceLevel } from "@/lib/schema/experience";
import {
  COLOR_THEME_PRESETS,
  type CustomColorTheme,
  type CustomColorThemePalette,
  type ColorThemeId,
} from "@/lib/theme/colorThemes";

interface DisplaySettingsPanelProps {
  theme: "light" | "dark";
  onThemeChange: (theme: "light" | "dark") => void;
  colorTheme: ColorThemeId;
  onColorThemeChange: (themeId: ColorThemeId) => void;
  customColorTheme: CustomColorTheme;
  onCustomColorThemeChange: (appearance: "light" | "dark", field: keyof CustomColorThemePalette, value: string) => void;
  onResetCustomColorTheme: (appearance: "light" | "dark") => void;
  experienceLevel: ExperienceLevel;
  onExperienceLevelChange: (level: ExperienceLevel) => void;
  onReplayExperience: () => void;
  /** Controlled open state — when provided, overrides internal state and
   *  every close path (outside click, Escape, trigger click) routes through
   *  `onOpenChange` instead of a local setter. Omitted (uncontrolled)
   *  preserves the self-managed behaviour the toolbar uses. */
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** For a caller that drives `isOpen` from a control of its own. */
  hideTrigger?: boolean;
  /** The trigger says what it is, where there is room for words. */
  labelled?: boolean;
}

export default function DisplaySettingsPanel({
  theme,
  onThemeChange,
  colorTheme,
  onColorThemeChange,
  customColorTheme,
  onCustomColorThemeChange,
  onResetCustomColorTheme,
  experienceLevel,
  onExperienceLevelChange,
  onReplayExperience,
  isOpen: controlledOpen,
  onOpenChange,
  hideTrigger,
  labelled,
}: DisplaySettingsPanelProps) {
  const t = useTranslations("DisplaySettings");
  const [internalOpen, setInternalOpen] = useState(false);
  // Controlled/uncontrolled split: an external `isOpen` prop takes over
  // entirely (every setter below routes through `onOpenChange` instead of
  // the internal state), same pattern as a controlled <input>.
  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : internalOpen;
  const setIsOpen = useCallback(
    (value: boolean | ((prev: boolean) => boolean)) => {
      const next = typeof value === "function" ? (value as (prev: boolean) => boolean)(isOpen) : value;
      if (isControlled) {
        onOpenChange?.(next);
      } else {
        setInternalOpen(next);
      }
    },
    [isControlled, isOpen, onOpenChange]
  );
  const [isInstalling, setIsInstalling] = useState(false);
  const [fontScale, setFontScale] = useState(1);
  const [highContrast, setHighContrast] = useState(false);
  const [semanticEnabled, setSemanticEnabled] = useState(() => {
    if (typeof window === "undefined") return true;
    try { return JSON.parse(localStorage.getItem("qcv-semantic-search-enabled") ?? "true"); } catch { return true; }
  });
  const { canInstall, isInstalled, isInstallSupported, promptInstall } = usePwaInstall();
  const panelId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activePalette = customColorTheme[theme];
  const { exportKnowledge, importKnowledge, stats } = useKnowledge();

  const handleImport = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const count = await importKnowledge(text, true);
      alert(`Imported ${count} roots successfully.`);
    } catch {
      alert('Failed to import. Please check the file format.');
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [importKnowledge]);

  useEffect(() => {
    if (!isOpen) return;

    const closeOnOutside = (event: PointerEvent) => {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    // Capture phase makes outside taps reliable on mobile before other handlers run.
    document.addEventListener("pointerdown", closeOnOutside, true);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("pointerdown", closeOnOutside, true);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  const handleInstallApp = async () => {
    if (!canInstall || isInstalling) return;
    setIsInstalling(true);
    try {
      await promptInstall();
    } finally {
      setIsInstalling(false);
    }
  };

  return (
    <div className="display-settings" ref={containerRef}>
      {!hideTrigger && (
        <button
          type="button"
          className={`${labelled ? "ui-control" : "ui-icon-btn"} display-settings-trigger`}
          data-testid="display-settings-trigger"
          aria-expanded={isOpen}
          aria-controls={panelId}
          aria-label={labelled ? undefined : t("panelLabel")}
          data-tour-id="display-settings-trigger"
          onClick={() => setIsOpen((prev) => !prev)}
        >
          <Icon name="settings" size={labelled ? 18 : undefined} />
          {labelled && t("panelLabel")}
        </button>
      )}

      {isOpen && (
        <div ref={panelRef} className="ui-popover display-settings-panel" id={panelId} role="dialog" aria-label={t("panelLabel")}>
          <SheetHead sheetRef={panelRef} onClose={() => setIsOpen(false)} closeLabel={t("close")}>{t("panelLabel")}</SheetHead>
          <div className="display-settings-section">
            <div className="display-settings-title">{t("appearance")}</div>
            <ThemeSwitcher theme={theme} onThemeChange={onThemeChange} />
          </div>

          <div className="display-settings-section">
            <div className="display-settings-title">{t("accessibility.title")}</div>
            <label className="display-settings-row">
              <span className="display-settings-row-label">{t("accessibility.textSize")}</span>
              <input
                type="range"
                className="display-settings-slider"
                min={0.8}
                max={1.4}
                step={0.05}
                value={fontScale}
                onChange={(e) => {
                  const scale = parseFloat(e.target.value);
                  setFontScale(scale);
                  document.documentElement.style.setProperty("--user-font-scale", String(scale));
                }}
              />
              <span className="display-settings-scale-label">{Math.round(fontScale * 100)}%</span>
            </label>
            <label className="display-settings-row">
              <span className="display-settings-row-label">{t("accessibility.highContrast")}</span>
              <button
                type="button"
                role="switch"
                aria-checked={highContrast}
                className={`toggle-switch ${highContrast ? "on" : ""}`}
                onClick={() => {
                  const next = !highContrast;
                  setHighContrast(next);
                  document.documentElement.setAttribute("data-high-contrast", next ? "true" : "false");
                }}
              >
                <span className="toggle-thumb" />
              </button>
            </label>
          </div>

          <div className="display-settings-section">
            <div className="display-settings-title">{t("palette")}</div>
            <div className="display-settings-select-row">
              <span className="display-theme-swatches">
                {colorTheme === "custom"
                  ? [activePalette.accent, activePalette.accent2, activePalette.bg0].map((color, i) => (
                      <span key={`custom-${i}-${color}`} className="display-theme-swatch" style={{ background: color }} />
                    ))
                  : (COLOR_THEME_PRESETS.find((p) => p.id === colorTheme)?.preview ?? []).map((color) => (
                      <span key={`${colorTheme}-${color}`} className="display-theme-swatch" style={{ background: color }} />
                    ))
                }
              </span>
              <select
                className="display-settings-select"
                value={colorTheme}
                onChange={(e) => onColorThemeChange(e.target.value as ColorThemeId)}
              >
                {COLOR_THEME_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {t(`themes.${preset.labelKey}`)}
                  </option>
                ))}
                <option value="custom">{t("themes.custom")}</option>
              </select>
            </div>
          </div>

          {colorTheme === "custom" && (
            <div className="display-settings-section">
              <div className="display-settings-title">{t("custom.title")}</div>
              <div className="display-settings-subtitle">
                {t("custom.editing", { mode: t(`modes.${theme}`) })}
              </div>

              <div className="custom-color-grid">
                <label className="custom-color-row">
                  <span>{t("fields.accent")}</span>
                  <input
                    type="color"
                    value={activePalette.accent}
                    onChange={(event) => onCustomColorThemeChange(theme, "accent", event.target.value)}
                  />
                </label>
                <label className="custom-color-row">
                  <span>{t("fields.accent2")}</span>
                  <input
                    type="color"
                    value={activePalette.accent2}
                    onChange={(event) => onCustomColorThemeChange(theme, "accent2", event.target.value)}
                  />
                </label>
                <label className="custom-color-row">
                  <span>{t("fields.accent3")}</span>
                  <input
                    type="color"
                    value={activePalette.accent3}
                    onChange={(event) => onCustomColorThemeChange(theme, "accent3", event.target.value)}
                  />
                </label>
                <label className="custom-color-row">
                  <span>{t("fields.bg0")}</span>
                  <input
                    type="color"
                    value={activePalette.bg0}
                    onChange={(event) => onCustomColorThemeChange(theme, "bg0", event.target.value)}
                  />
                </label>
                <label className="custom-color-row">
                  <span>{t("fields.bg1")}</span>
                  <input
                    type="color"
                    value={activePalette.bg1}
                    onChange={(event) => onCustomColorThemeChange(theme, "bg1", event.target.value)}
                  />
                </label>
                <label className="custom-color-row">
                  <span>{t("fields.bg2")}</span>
                  <input
                    type="color"
                    value={activePalette.bg2}
                    onChange={(event) => onCustomColorThemeChange(theme, "bg2", event.target.value)}
                  />
                </label>
              </div>

              <button
                type="button"
                className="ui-control"
                onClick={() => onResetCustomColorTheme(theme)}
              >
                {t("actions.resetCurrent", { mode: t(`modes.${theme}`) })}
              </button>
            </div>
          )}

          <div className="display-settings-section">
            <div className="display-settings-title">{t("experienceLevel.title")}</div>
            <label className="display-settings-row">
              <span className="display-settings-row-label">
                {t(`experienceLevel.options.${experienceLevel}`)}
              </span>
              <button
                type="button"
                role="switch"
                data-testid="display-experience-toggle"
                aria-checked={experienceLevel === "advanced"}
                className={`toggle-switch ${experienceLevel === "advanced" ? "on" : ""}`}
                onClick={() =>
                  onExperienceLevelChange(experienceLevel === "beginner" ? "advanced" : "beginner")
                }
              >
                <span className="toggle-thumb" />
              </button>
            </label>
          </div>

          <div className="display-settings-section">
            <div className="display-settings-title">{t("search.title")}</div>
            <label className="display-settings-row">
              <span className="display-settings-row-label">{t("search.semanticSearch")}</span>
              <button
                type="button"
                role="switch"
                aria-checked={semanticEnabled}
                className={`toggle-switch ${semanticEnabled ? "on" : ""}`}
                onClick={() => {
                  const next = !semanticEnabled;
                  setSemanticEnabled(next);
                  try {
                    localStorage.setItem("qcv-semantic-search-enabled", JSON.stringify(next));
                  } catch {
                    // Ignore storage write failures.
                  }
                }}
              >
                <span className="toggle-thumb" />
              </button>
            </label>
            <p className="display-settings-note">{t("search.semanticHint")}</p>
          </div>

          <div className="display-settings-section">
            <div className="display-settings-title">{t("actions.title")}</div>
            <button type="button" className="ui-control" onClick={onReplayExperience}>
              {t("actions.replayExperience")}
            </button>
            {(canInstall || isInstalled || isInstallSupported) && (
              <>
                <button
                  type="button"
                  className="ui-control"
                  onClick={handleInstallApp}
                  disabled={!canInstall || isInstalling || isInstalled}
                >
                  {isInstalled
                    ? t("actions.installed")
                    : isInstalling
                      ? t("actions.installing")
                      : t("actions.installApp")}
                </button>
                {!isInstalled && !canInstall && (
                  <p className="display-settings-note">{t("actions.installHint")}</p>
                )}
              </>
            )}
          </div>

          <div className="display-settings-section">
            <div className="display-settings-title">{t("knowledge.title")}</div>
            <p className="display-settings-note">
              {t("knowledge.stats", { total: stats.total, learning: stats.learning, learned: stats.learned })}
            </p>
            <button type="button" className="ui-control" onClick={exportKnowledge}>
              {t("knowledge.export")}
            </button>
            <button type="button" className="ui-control" onClick={() => fileInputRef.current?.click()}>
              {t("knowledge.import")}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              style={{ display: 'none' }}
              onChange={handleImport}
            />
          </div>
        </div>
      )}
    </div>
  );
}
