"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { VizExplainerDialog, HelpIcon } from "@/components/ui/VizExplainerDialog";

import type { CorpusToken, RootWordFlow } from "@/lib/schema/types";
import type { ExperienceLevel } from "@/lib/schema/experience";
import { getNodeColor } from "@/lib/schema/visualizationTypes";
import { surahDisplayName } from "@/lib/data/surahData";
import { usePortalTarget } from "@/lib/hooks/usePortalTarget";
import { useZoom } from "@/lib/hooks/useZoom";
import { useVizControl } from "@/lib/hooks/VizControlContext";
import { getFrequencyColor, getIdentityColor, type LexicalColorMode } from "@/lib/theme/lexicalColoring";
import { commonestRoots, formsOfRoot } from "@/lib/viz/rootForms";
import { useVisibleArea } from "@/lib/viz/useVisibleArea";

interface RootFlowSankeyProps {
  flows: RootWordFlow[];
  roots: string[];
  tokenById: Map<string, CorpusToken>;
  onTokenHover: (tokenId: string | null) => void;
  onTokenFocus: (tokenId: string) => void;
  selectedSurahId?: number;
  experienceLevel?: ExperienceLevel;
  theme?: "light" | "dark";
  lexicalColorMode?: LexicalColorMode;
  /** Shared selected root (survives mode switches, search, deep links). */
  highlightRoot?: string | null;
  /** A root picked here follows the reader to every other view. */
  onRootSelect?: (root: string | null) => void;
}

type Scope = "quran" | "surah";

const STARTER_ROOTS = 12;
const COMPACT_WIDTH = 560;
/** A row's height, down to what still keeps two labels apart. */
const MIN_ROW = 26;
const TIGHT_ROW = 21;
const MIN_RIBBON = 1.5;
/** Space above the ribbons for the scope switch. */
const HEAD_SPACE = 68;
/** Screen pixels: labels keep this size at every zoom. */
const LABEL_PX = 15;
const COUNT_PX = 12;

function ribbonPath(x1: number, x2: number, y1: number, y2: number, thickness: number): string {
  const half = thickness / 2;
  const mid = (x1 + x2) / 2;
  return `M${x1},${y1 - half} C${mid},${y1 - half} ${mid},${y2 - half} ${x2},${y2 - half} L${x2},${y2 + half} C${mid},${y2 + half} ${mid},${y1 + half} ${x1},${y1 + half} Z`;
}

/**
 * One root and the forms it takes, as ribbons sized by how often each occurs.
 *
 * Without a root it lists the surah's commonest ones instead: every root at
 * once is hundreds of crossing ribbons that answer no question.
 */
export default function RootFlowSankey({
  flows,
  roots,
  tokenById,
  onTokenHover,
  onTokenFocus,
  selectedSurahId = 1,
  experienceLevel = "advanced",
  theme = "dark",
  lexicalColorMode = "theme",
  highlightRoot,
  onRootSelect,
}: RootFlowSankeyProps) {
  const t = useTranslations("Visualizations.RootFlow");
  const ts = useTranslations("Visualizations.Shared");
  const locale = useLocale();
  const rtl = locale === "ar";
  const fmt = useMemo(() => new Intl.NumberFormat(locale).format, [locale]);
  const wrapperRef = useRef<HTMLElement>(null);
  const portalTarget = usePortalTarget("viz-sidebar-portal");
  const area = useVisibleArea(wrapperRef);
  const { isLeftSidebarOpen } = useVizControl();
  const [scope, setScope] = useState<Scope>("quran");
  const [showHelp, setShowHelp] = useState(false);
  const [hoveredLemma, setHoveredLemma] = useState<string | null>(null);

  const root = highlightRoot || null;
  const surahName = surahDisplayName(selectedSurahId, locale);
  const forms = useMemo(
    () => (root ? formsOfRoot(flows, root, scope === "surah" ? selectedSurahId : null) : []),
    [flows, root, scope, selectedSurahId]
  );
  const total = forms.reduce((sum, form) => sum + form.tokenIds.length, 0);
  const starters = useMemo(
    () => (root ? [] : commonestRoots(flows, selectedSurahId, STARTER_ROOTS)),
    [flows, root, selectedSurahId]
  );
  const pickableRoots = useMemo(() => roots.filter(Boolean), [roots]);

  // The layout is drawn in screen pixels inside the free canvas, so the resting
  // camera is no zoom at all. Fitting the drawing instead measured the panels at
  // another moment than the layout did: a load that caught one still sliding in
  // squeezed the picture into a corner, and its labels, which keep their size
  // while everything else shrinks, ran into each other.
  const { svgRef, gRef, resetZoom } = useZoom<SVGSVGElement>({
    minScale: 0.3,
    maxScale: 8,
    ready: forms.length > 0,
    onZoom: (transform) => gRef.current?.style.setProperty("--label-unit", `${1 / transform.k}px`),
  });
  const resetZoomRef = useRef(resetZoom);
  useEffect(() => {
    resetZoomRef.current = resetZoom;
  });

  const layout = useMemo(() => {
    const compact = area.width < COMPACT_WIDTH;
    const side = compact ? 12 : 32;
    const rootWidth = compact ? 76 : 120;
    const labelWidth = compact ? 112 : 170;
    const top = area.y + HEAD_SPACE;
    const height = Math.max(area.height - HEAD_SPACE - 16, 160);
    // Each row first gets its minimum; the ribbons share what is left, so the
    // picture fills the free canvas without outgrowing it.
    const minRow = Math.min(MIN_ROW, Math.max(TIGHT_ROW, (height - 60) / Math.max(forms.length, 1)));
    const perWord = Math.min(Math.max(height - forms.length * minRow, 60) / Math.max(total, 1), 24);
    const heights = forms.map((form) => Math.max(minRow, form.tokenIds.length * perWord + 10));
    const thickness = forms.map((form) => Math.max(MIN_RIBBON, form.tokenIds.length * perWord));
    const content = heights.reduce((sum, h) => sum + h, 0);
    const stack = thickness.reduce((sum, h) => sum + h, 0);
    const startY = top + Math.max(0, (height - content) / 2);
    const middle = startY + content / 2;

    const width = Math.min(area.width, 940);
    const left = area.x + (area.width - width) / 2;
    // Arabic reads from the right, so there the root stands on the right.
    const place = (offset: number) => (rtl ? left + width - offset : left + offset);
    const rootEdge = side + rootWidth;
    const formEdge = width - side - labelWidth;

    let rowY = startY;
    let ribbonY = middle - stack / 2;
    const rows = forms.map((form, i) => {
      const y = rowY + heights[i] / 2;
      const from = ribbonY + thickness[i] / 2;
      rowY += heights[i];
      ribbonY += thickness[i];
      return {
        ...form,
        y,
        height: heights[i],
        thickness: thickness[i],
        path: ribbonPath(place(rootEdge), place(formEdge), from, y, thickness[i]),
      };
    });
    const boxHeight = Math.max(stack, 58);
    return {
      rows,
      rootBox: {
        x: rtl ? place(rootEdge) : place(side),
        y: middle - boxHeight / 2,
        width: rootWidth,
        height: boxHeight,
        cx: place(side + rootWidth / 2),
        cy: middle,
      },
      formX: place(formEdge),
      countX: place(formEdge + 24),
      labelX: place(formEdge + 46),
      rowX: rtl ? place(width - side) : place(formEdge),
      rowWidth: labelWidth,
    };
  }, [area, forms, rtl, total]);

  // Another root or scope is another picture, and starts unzoomed.
  const pictureKey = `${root}:${scope}:${scope === "surah" ? selectedSurahId : ""}`;
  const shownPictureRef = useRef(pictureKey);
  useEffect(() => {
    if (shownPictureRef.current === pictureKey) return;
    shownPictureRef.current = pictureKey;
    resetZoomRef.current();
  }, [pictureKey]);

  const maxCount = Math.max(1, ...forms.map((form) => form.tokenIds.length));
  const colorOf = (lemma: string, tokenIds: string[]) => {
    if (lexicalColorMode === "identity") return getIdentityColor(lemma, theme);
    if (lexicalColorMode === "frequency") return getFrequencyColor(Math.log1p(tokenIds.length) / Math.log1p(maxCount), theme);
    return getNodeColor(tokenById.get(tokenIds[0])?.pos ?? "N");
  };

  const scopeSwitch = (
    <div className="root-forms-scope" role="group" aria-label={ts("scope")}>
      {(["quran", "surah"] as const).map((value) => (
        <button key={value} type="button" aria-pressed={scope === value} onClick={() => setScope(value)}>
          {value === "quran" ? t("scopeQuran") : t("scopeSurah", { surah: surahName })}
        </button>
      ))}
    </div>
  );

  const sidebar = (
    <div className={`viz-left-stack ${!isLeftSidebarOpen ? "collapsed" : ""}`}>
      <div className="viz-left-panel root-forms-card" data-testid="sankey-control-card">
        <div className="root-forms-card-head">
          <strong>{t("title")}</strong>
          <HelpIcon onClick={() => setShowHelp(true)} />
        </div>
        {experienceLevel !== "beginner" && (
          <label className="root-forms-filter" data-testid="sankey-root-filter">
            {t("chooseRoot")}
            <select value={root ?? ""} onChange={(event) => onRootSelect?.(event.target.value || null)}>
              <option value="">{t("noRoot")}</option>
              {pickableRoots.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        )}
        {root && (
          <button type="button" className="viz-zoom-reset-btn" onClick={resetZoom}>
            {ts("focus")}
          </button>
        )}
      </div>
      {root && lexicalColorMode === "theme" && (
        <div className="viz-legend" data-tour-id="viz-legend">
          <span className="eyebrow" style={{ fontSize: "0.7em" }}>{ts("legend")}</span>
          {(["N", "V", "ADJ"] as const).map((pos) => (
            <div key={pos} className="viz-legend-item">
              <div className="viz-legend-dot" style={{ background: getNodeColor(pos) }} />
              <span>{ts(pos === "N" ? "noun" : pos === "V" ? "verb" : "adjective")}</span>
            </div>
          ))}
          <p className="viz-legend-note">{t("widthNote")}</p>
        </div>
      )}
      <VizExplainerDialog
        isOpen={showHelp}
        onClose={() => setShowHelp(false)}
        theme={theme}
        content={{
          title: t("Help.title"),
          description: t("Help.description"),
          sections: [
            { label: t("Help.widthLabel"), text: t("Help.widthText") },
            { label: t("Help.scopeLabel"), text: t("Help.scopeText") },
          ],
        }}
      />
    </div>
  );

  const freeBox = area.width > 0 ? { left: area.x, top: area.y, width: area.width } : { inset: 0 };

  return (
    <section ref={wrapperRef} className="immersive-viz root-forms" data-theme={theme}>
      {portalTarget && createPortal(sidebar, portalTarget)}

      {!root ? (
        <div className="root-forms-start" style={{ ...freeBox, height: area.height || undefined }}>
          <div className="root-forms-start-inner">
            <h2>{t("startTitle")}</h2>
            <p>{starters.length > 0 ? t("startBody", { surah: surahName }) : t("loading")}</p>
            <ol data-testid="sankey-starter-roots">
              {starters.map((starter) => (
                <li key={starter.root}>
                  <button type="button" onClick={() => onRootSelect?.(starter.root)}>
                    <span className="root-forms-start-root" lang="ar">{starter.root}</span>
                    <span>{t("wordCount", { count: starter.count })}</span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </div>
      ) : (
        <>
          <div
            className="root-forms-head"
            style={freeBox}
          >
            {scopeSwitch}
          </div>
          {forms.length === 0 ? (
            <div className="root-forms-empty" style={{ ...freeBox, height: area.height || undefined }}>
              <p>{scope === "surah" ? t("notInSurah", { root, surah: surahName }) : t("notFound", { root })}</p>
              {scope === "surah" && (
                <button type="button" className="root-forms-action" onClick={() => setScope("quran")}>
                  {t("scopeQuran")}
                </button>
              )}
            </div>
          ) : (
            <svg
              ref={svgRef}
              // Not shown until measured: a stand-in size would blow the first frame up.
              viewBox={area.boxWidth ? `0 0 ${area.boxWidth} ${area.boxHeight || 1}` : undefined}
              visibility={area.boxWidth ? undefined : "hidden"}
              className="viz-canvas root-forms-svg"
              data-testid="root-forms"
            >
              <g ref={gRef}>
                {layout.rows.map((row) => (
                  <path
                    key={row.lemma}
                    className="root-forms-ribbon"
                    d={row.path}
                    fill={colorOf(row.lemma, row.tokenIds)}
                    opacity={hoveredLemma === null ? 0.5 : hoveredLemma === row.lemma ? 0.85 : 0.18}
                  />
                ))}
                <rect className="root-forms-root" x={layout.rootBox.x} y={layout.rootBox.y} width={layout.rootBox.width} height={layout.rootBox.height} rx={10} />
                <text className="root-forms-label" x={layout.rootBox.cx} y={layout.rootBox.cy} dy="-0.05em" textAnchor="middle" style={{ fontSize: `calc(22 * var(--label-unit, 1px))` }}>
                  {root}
                </text>
                <text className="root-forms-count" x={layout.rootBox.cx} y={layout.rootBox.cy} dy="1.6em" textAnchor="middle" data-testid="root-forms-total">
                  {t("wordCount", { count: total })}
                </text>
                {layout.rows.map((row) => (
                  <g
                    key={row.lemma}
                    className="root-forms-row"
                    data-count={row.tokenIds.length}
                    onMouseEnter={() => {
                      setHoveredLemma(row.lemma);
                      onTokenHover(row.tokenIds[0]);
                    }}
                    onMouseLeave={() => {
                      setHoveredLemma(null);
                      onTokenHover(null);
                    }}
                    onClick={() => onTokenFocus(row.tokenIds[0])}
                  >
                    <rect x={layout.rowX} y={row.y - row.height / 2} width={layout.rowWidth} height={row.height} fill="transparent" />
                    <path d={row.path} fill="transparent" />
                    <rect x={layout.formX - 3} y={row.y - Math.max(row.thickness, 8) / 2} width={6} height={Math.max(row.thickness, 8)} rx={3} fill={colorOf(row.lemma, row.tokenIds)} />
                    <text className="root-forms-count" x={layout.countX} y={row.y} dy="0.35em" textAnchor="middle">
                      {fmt(row.tokenIds.length)}
                    </text>
                    <text className="root-forms-label" x={layout.labelX} y={row.y} dy="0.35em" textAnchor={rtl ? "end" : "start"} direction="ltr">
                      {row.lemma}
                    </text>
                  </g>
                ))}
              </g>
            </svg>
          )}
        </>
      )}

      {/* Global because the controls are portalled out of this section. */}
      <style jsx global>{`
        .root-forms {
          position: relative;
          width: 100%;
          height: 100%;
          overflow: hidden;
        }
        .root-forms-svg {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          cursor: grab;
        }
        .root-forms-ribbon {
          pointer-events: none;
          transition: opacity 0.12s ease;
        }
        .root-forms-root {
          fill: var(--bg-1);
          stroke: var(--selection);
          stroke-width: 1.5;
        }
        .root-forms-row {
          cursor: pointer;
        }
        .root-forms-label {
          fill: var(--ink);
          font-family: var(--font-arabic, "Amiri"), serif;
          font-size: calc(${LABEL_PX + 2} * var(--label-unit, 1px));
          pointer-events: none;
        }
        .root-forms-count {
          fill: var(--ink-secondary);
          font-family: var(--font-sans, "Space Grotesk"), sans-serif;
          font-size: calc(${COUNT_PX} * var(--label-unit, 1px));
          pointer-events: none;
        }
        .root-forms-head {
          position: absolute;
          z-index: 2;
          display: flex;
          justify-content: center;
          padding: 12px 12px 0;
          pointer-events: none;
        }
        .root-forms-scope {
          display: inline-flex;
          max-width: 100%;
          padding: 3px;
          border: 1px solid var(--line);
          border-radius: 12px;
          background: var(--bg-1);
          pointer-events: auto;
        }
        .root-forms-scope button {
          flex: 1 1 auto;
          min-width: 0;
          min-height: 38px;
          padding: 0 10px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          border: 0;
          border-radius: 9px;
          background: transparent;
          color: var(--ink-secondary);
          font: inherit;
          font-size: 0.82rem;
          font-weight: 600;
          cursor: pointer;
        }
        .root-forms-scope button[aria-pressed="true"] {
          background: color-mix(in srgb, var(--selection) 16%, transparent);
          color: var(--ink);
        }
        .root-forms button:focus-visible,
        .root-forms-card button:focus-visible {
          outline: 2px solid var(--selection);
          outline-offset: 2px;
        }
        .root-forms-start,
        .root-forms-empty {
          position: absolute;
          display: flex;
          overflow-y: auto;
          padding: 16px;
        }
        .root-forms-empty {
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 12px;
          color: var(--ink-secondary);
          text-align: center;
        }
        .root-forms-start-inner {
          width: min(100%, 640px);
          margin: auto;
          text-align: center;
        }
        .root-forms-start h2 {
          margin: 0 0 6px;
          font-size: 1.2rem;
          color: var(--ink);
        }
        .root-forms-start p {
          margin: 0 0 18px;
          font-size: 0.9rem;
          color: var(--ink-secondary);
        }
        .root-forms-start ol {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
          gap: 10px;
          margin: 0;
          padding: 0;
          list-style: none;
        }
        .root-forms-start li button {
          display: grid;
          gap: 2px;
          width: 100%;
          padding: 10px 8px;
          border: 1px solid var(--line);
          border-radius: 12px;
          background: var(--bg-1);
          color: var(--ink-secondary);
          font: inherit;
          font-size: 0.78rem;
          cursor: pointer;
        }
        .root-forms-start li button:hover {
          border-color: var(--selection);
        }
        .root-forms-start-root {
          font-family: var(--font-arabic, "Amiri"), serif;
          font-size: 1.5rem;
          line-height: 1.6;
          color: var(--ink);
        }
        .root-forms-action {
          min-height: 44px;
          padding: 0 18px;
          border: 1px solid var(--selection);
          border-radius: 10px;
          background: transparent;
          color: var(--ink);
          font: inherit;
          font-weight: 600;
          cursor: pointer;
        }
        .root-forms-card {
          display: grid;
          gap: 12px;
        }
        .root-forms-card-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          color: var(--ink);
          font-size: 0.95rem;
        }
        .root-forms-filter {
          display: grid;
          gap: 6px;
          color: var(--ink-secondary);
        }
        .root-forms-filter select {
          min-height: 42px;
          padding: 0 10px;
          border: 1px solid var(--line);
          border-radius: 10px;
          background: var(--bg-1);
          color: var(--ink);
          font: inherit;
          font-size: 0.95rem;
        }
      `}</style>
    </section>
  );
}
