"use client";

import { useTranslations } from "next-intl";
import type { LexicalColorMode } from "@/lib/theme/lexicalColoring";

interface LexicalColorSwitchProps {
  mode: LexicalColorMode;
  onChange: (mode: LexicalColorMode) => void;
}

/** Short segment labels; the full descriptive label is the tooltip/aria-label. */
const MODES: LexicalColorMode[] = ["theme", "frequency", "identity"];

/**
 * Surfaced color-encoding switch — the three analytical lenses (by part of
 * speech / by root frequency / by root family) that recolor the graph. Lives
 * in the graph toolbar so the encoding is one click away, not buried in ⚙.
 */
export default function LexicalColorSwitch({ mode, onChange }: LexicalColorSwitchProps) {
  const t = useTranslations("DisplaySettings");

  return (
    <div className="ui-segment lex-switch" role="group" aria-label={t("coloring.title")}>
      <span className="lex-switch-dots" aria-hidden="true">
        {/* Three hues of the data spectrum (CATEGORY_COLORS) — the old app's
            blue / green / pink before. */}
        <i style={{ background: "#e8924a" }} />
        <i style={{ background: "#56a697" }} />
        <i style={{ background: "#d06a86" }} />
      </span>
      {MODES.map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          title={t(`coloring.options.${id}`)}
          aria-label={t(`coloring.options.${id}`)}
          aria-pressed={mode === id}
        >
          {t(`coloring.short.${id}`)}
        </button>
      ))}
    </div>
  );
}
