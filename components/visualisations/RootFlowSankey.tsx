"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import VizHelpNotes from "@/components/ui/VizHelpNotes";

import type { CorpusToken, RootWordFlow } from "@/lib/schema/types";
import type { ExperienceLevel } from "@/lib/schema/experience";
import { getNodeColor } from "@/lib/schema/visualizationTypes";
import { SURAH_NAMES, surahDisplayName } from "@/lib/data/surahData";
import Icon from "@/components/ui/Icon";
import { usePortalTarget } from "@/lib/hooks/usePortalTarget";
import { useZoom } from "@/lib/hooks/useZoom";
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
  /** The reader picked the surah to narrow the root to. */
  onSurahChange?: (surahId: number) => void;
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
const LABEL_PX = 17;
/** A form that takes much of the root is also written larger, up to this. */
const LABEL_PX_MAX = 28;
const COUNT_PX = 12;
/** Room beside the bars of the start list: the root's name and its count. */
const START_NAME = 72;
const START_COUNT = 44;
const START_WIDTH = 860;
/** The heading above the start list, with the padding round both. */
const START_HEAD = 104;

function ribbonPath(x1: number, x2: number, y1: number, y2: number, thickness: number): string {
  const half = thickness / 2;
  const mid = (x1 + x2) / 2;
  return `M${x1},${y1 - half} C${mid},${y1 - half} ${mid},${y2 - half} ${x2},${y2 - half} L${x2},${y2 + half} C${mid},${y2 + half} ${mid},${y1 + half} ${x1},${y1 + half} Z`;
}

/** Whether a form's name has room inside its part of the bar. */
function fitsInBar(lemma: string, width: number): boolean {
  const letters = lemma.replace(/\p{M}/gu, "").length;
  return width >= letters * 9 + 14;
}

/**
 * One root and the forms it takes, as ribbons sized by how often each occurs.
 *
 * Without a root it draws the surah's commonest ones instead, each as a bar
 * split into its forms: every root at once is hundreds of crossing ribbons that
 * answer no question.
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
  onSurahChange,
}: RootFlowSankeyProps) {
  const t = useTranslations("Visualizations.RootFlow");
  const ts = useTranslations("Visualizations.Shared");
  const locale = useLocale();
  const rtl = locale === "ar";
  const fmt = useMemo(() => new Intl.NumberFormat(locale).format, [locale]);
  const wrapperRef = useRef<HTMLElement>(null);
  const portalTarget = usePortalTarget("viz-sidebar-portal");
  const area = useVisibleArea(wrapperRef);
  const [scope, setScope] = useState<Scope>("quran");
  const [hoveredLemma, setHoveredLemma] = useState<string | null>(null);

  const root = highlightRoot || null;
  const surahName = surahDisplayName(selectedSurahId, locale);
  const forms = useMemo(
    () => (root ? formsOfRoot(flows, root, scope === "surah" ? selectedSurahId : null) : []),
    [flows, root, scope, selectedSurahId]
  );
  const total = forms.reduce((sum, form) => sum + form.tokenIds.length, 0);
  const starters = useMemo(
    () =>
      root
        ? []
        : commonestRoots(flows, selectedSurahId, STARTER_ROOTS).map((starter) => ({
            ...starter,
            forms: formsOfRoot(flows, starter.root, selectedSurahId),
          })),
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
    const rootWidth = compact ? 78 : 130;
    const labelWidth = compact ? 112 : 180;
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

    const width = Math.min(area.width, 1040);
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
        labelPx: Math.min(compact ? 22 : LABEL_PX_MAX, Math.max(LABEL_PX, thickness[i] * 0.34)),
        path: ribbonPath(place(rootEdge), place(formEdge), from, y, thickness[i]),
      };
    });
    const stem = Math.max(stack, 24);
    return {
      rows,
      root: {
        edge: place(rootEdge),
        top: middle - stem / 2,
        height: stem,
        labelX: place(rootEdge - 16),
        labelPx: compact ? 30 : 42,
        y: middle,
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
  // One gradient a colour: a ribbon leaves the root in the root's own light and
  // arrives in the colour of its word type.
  const ribbonColors = [...new Set(layout.rows.map((row) => colorOf(row.lemma, row.tokenIds)))];
  const startTrack = Math.max(0, Math.min(area.width - 32, START_WIDTH) - START_NAME - START_COUNT);
  // All the rows in one view where they fit, and never too small to press.
  const startRow = Math.min(54, Math.max(40, (area.height - START_HEAD) / Math.max(starters.length, 1)));
  const startMax = Math.max(1, ...starters.map((starter) => starter.count));

  const scopeSwitch = (
    <div className="root-forms-scope" role="group" aria-label={ts("scope")}>
      {(["quran", "surah"] as const).map((value) => (
        <button key={value} type="button" aria-pressed={scope === value} onClick={() => setScope(value)}>
          {value === "quran" ? t("scopeQuran") : t("scopeOneSurah")}
        </button>
      ))}
      {/* Which surah is asked only of a reader who asked for one surah. */}
      {scope === "surah" && (
        <label className="surah-picker root-forms-surah">
          <span className="sr-only">{t("chooseSurah")}</span>
          <select
            data-testid="sankey-surah"
            value={selectedSurahId}
            onChange={(event) => onSurahChange?.(Number(event.target.value))}
          >
            {Object.keys(SURAH_NAMES).map((id) => (
              <option key={id} value={id}>
                {id}. {surahDisplayName(Number(id), locale)}
              </option>
            ))}
          </select>
          <Icon name="chevron" size={16} />
        </label>
      )}
    </div>
  );

  const sidebar = (
    <div className="viz-left-stack">
      {root && (
        <div className="viz-left-panel viz-zoom-panel">
          <div className="viz-zoom-row">
            <button type="button" className="viz-zoom-reset-btn" onClick={resetZoom}>
              {ts("focus")}
            </button>
          </div>
        </div>
      )}
      {experienceLevel !== "beginner" && (
        <div className="viz-left-panel viz-option root-forms-card" data-testid="sankey-control-card">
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
        </div>
      )}
      {lexicalColorMode === "theme" && (
        <div className="viz-legend" data-tour-id="viz-legend">
          <span className="viz-legend-title">{ts("legend")}</span>
          {(["N", "V", "ADJ"] as const).map((pos) => (
            <div key={pos} className="viz-legend-item">
              <div className="viz-legend-dot" style={{ background: getNodeColor(pos) }} />
              <span>{ts(pos === "N" ? "noun" : pos === "V" ? "verb" : "adjective")}</span>
            </div>
          ))}
          <p className="viz-legend-note">{t("widthNote")}</p>
        </div>
      )}
      <VizHelpNotes content={{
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
            <ol data-testid="sankey-starter-roots" style={{ "--bar-start": rtl ? "0 0 0 100%" : "0 100% 0 0", "--row": `${startRow}px` } as React.CSSProperties}>
              {starters.map((starter) => (
                <li key={starter.root}>
                  <button type="button" onClick={() => onRootSelect?.(starter.root)}>
                    <span className="root-forms-start-root" lang="ar">{starter.root}</span>
                    <span className="root-forms-bar" aria-hidden="true" style={{ width: (startTrack * starter.count) / startMax }}>
                      {starter.forms.map((form) => (
                        <span
                          key={form.lemma}
                          lang="ar"
                          style={{
                            flexGrow: form.tokenIds.length,
                            "--form": colorOf(form.lemma, form.tokenIds),
                          } as React.CSSProperties}
                        >
                          {fitsInBar(form.lemma, (startTrack * form.tokenIds.length) / startMax) && form.lemma}
                        </span>
                      ))}
                    </span>
                    <span className="root-forms-start-count">
                      <span aria-hidden="true">{fmt(starter.count)}</span>
                      <span className="sr-only">{t("wordCount", { count: starter.count })}</span>
                    </span>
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
              <defs>
                {ribbonColors.map((color, i) => (
                  <linearGradient
                    key={color}
                    id={`root-forms-flow-${i}`}
                    gradientUnits="userSpaceOnUse"
                    x1={layout.root.edge}
                    x2={layout.formX}
                    y1={0}
                    y2={0}
                  >
                    <stop offset="0" className="root-forms-flow-start" />
                    <stop offset="0.45" stopColor={color} stopOpacity={0.42} />
                    <stop offset="1" stopColor={color} stopOpacity={0.88} />
                  </linearGradient>
                ))}
              </defs>
              <g ref={gRef}>
                <g key={pictureKey} className="root-forms-flow" style={{ transformOrigin: `${layout.root.edge}px 0px` }}>
                  {layout.rows.map((row) => (
                    <path
                      key={row.lemma}
                      className="root-forms-ribbon"
                      d={row.path}
                      fill={`url(#root-forms-flow-${ribbonColors.indexOf(colorOf(row.lemma, row.tokenIds))})`}
                      opacity={hoveredLemma === null || hoveredLemma === row.lemma ? 1 : 0.22}
                    />
                  ))}
                </g>
                <rect className="root-forms-root" x={layout.root.edge - 3} y={layout.root.top} width={6} height={layout.root.height} rx={3} />
                <text
                  className="root-forms-label"
                  x={layout.root.labelX}
                  y={layout.root.y}
                  textAnchor={rtl ? "start" : "end"}
                  direction="ltr"
                  style={{ fontSize: `calc(${layout.root.labelPx} * var(--label-unit, 1px))` }}
                >
                  {root}
                </text>
                <text className="root-forms-count" x={layout.root.labelX} y={layout.root.y} dy={`${(layout.root.labelPx * 0.72) / COUNT_PX + 0.8}em`} textAnchor="end" data-testid="root-forms-total">
                  {t("wordCount", { count: total })}
                </text>
                {layout.rows.map((row) => (
                  <g
                    key={row.lemma}
                    className="root-forms-row"
                    data-count={row.tokenIds.length}
                    role="button"
                    tabIndex={0}
                    aria-label={`${row.lemma}: ${t("wordCount", { count: row.tokenIds.length })}`}
                    opacity={hoveredLemma === null || hoveredLemma === row.lemma ? 1 : 0.4}
                    onMouseEnter={() => {
                      setHoveredLemma(row.lemma);
                      onTokenHover(row.tokenIds[0]);
                    }}
                    onMouseLeave={() => {
                      setHoveredLemma(null);
                      onTokenHover(null);
                    }}
                    onFocus={() => setHoveredLemma(row.lemma)}
                    onBlur={() => setHoveredLemma(null)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" && event.key !== " ") return;
                      event.preventDefault();
                      onTokenFocus(row.tokenIds[0]);
                    }}
                    onClick={() => onTokenFocus(row.tokenIds[0])}
                  >
                    <rect x={layout.rowX} y={row.y - row.height / 2} width={layout.rowWidth} height={row.height} fill="transparent" />
                    <path d={row.path} fill="transparent" />
                    <rect x={layout.formX - 3} y={row.y - Math.max(row.thickness, 8) / 2} width={6} height={Math.max(row.thickness, 8)} rx={3} fill={colorOf(row.lemma, row.tokenIds)} />
                    <text className="root-forms-count" x={layout.countX} y={row.y} dy="0.35em" textAnchor="middle">
                      {fmt(row.tokenIds.length)}
                    </text>
                    <text
                      className="root-forms-label"
                      x={layout.labelX}
                      y={row.y}
                      dy="0.35em"
                      textAnchor={rtl ? "end" : "start"}
                      direction="ltr"
                      style={{ fontSize: `calc(${row.labelPx} * var(--label-unit, 1px))` }}
                    >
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
          fill: var(--selection);
        }
        .root-forms-flow-start {
          stop-color: var(--selection);
          stop-opacity: 0.3;
        }
        .root-forms-row {
          cursor: pointer;
          transition: opacity 0.12s ease;
        }
        .root-forms-row:focus-visible {
          outline: none;
        }
        .root-forms-row:focus-visible > rect:first-child {
          stroke: var(--selection);
          stroke-width: 2;
        }
        @media (prefers-reduced-motion: no-preference) {
          .root-forms-flow {
            animation: root-forms-pour 0.5s cubic-bezier(0.22, 1, 0.36, 1);
          }
          .root-forms-bar {
            animation: root-forms-fill 0.5s cubic-bezier(0.22, 1, 0.36, 1);
          }
        }
        @keyframes root-forms-pour {
          from {
            opacity: 0;
            transform: scaleX(0.7);
          }
        }
        @keyframes root-forms-fill {
          from {
            clip-path: inset(var(--bar-start));
          }
        }
        .root-forms-label {
          fill: var(--ink);
          font-family: var(--font-arabic, "Amiri"), serif;
          font-size: calc(${LABEL_PX} * var(--label-unit, 1px));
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
        .root-forms-surah {
          margin-inline-start: 4px;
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
          width: min(100%, ${START_WIDTH}px);
          margin: auto;
        }
        .root-forms-start h2 {
          margin: 0 0 4px;
          font-size: 1.2rem;
          color: var(--ink);
        }
        .root-forms-start p {
          margin: 0 0 14px;
          font-size: 0.9rem;
          color: var(--ink-secondary);
        }
        .root-forms-start ol {
          display: grid;
          margin: 0;
          padding: 0;
          list-style: none;
        }
        .root-forms-start li button {
          display: flex;
          align-items: center;
          width: 100%;
          height: var(--row);
          padding: 0;
          border: 0;
          border-radius: 10px;
          background: transparent;
          color: var(--ink-secondary);
          font: inherit;
          text-align: start;
          cursor: pointer;
        }
        .root-forms-start li button:hover {
          background: color-mix(in srgb, var(--selection) 7%, transparent);
        }
        .root-forms-start-root {
          flex: 0 0 ${START_NAME}px;
          padding-inline: 8px 12px;
          font-family: var(--font-arabic, "Amiri"), serif;
          font-size: 1.45rem;
          line-height: 1;
          color: var(--ink);
          text-align: end;
        }
        .root-forms-bar {
          display: flex;
          flex: none;
          gap: 2px;
          height: 68%;
        }
        .root-forms-bar > span {
          flex-basis: 0;
          min-width: 2px;
          display: grid;
          place-items: center;
          overflow: hidden;
          border-radius: 3px;
          background: color-mix(in srgb, var(--form) 42%, var(--bg-1));
          box-shadow: inset 0 -3px 0 var(--form);
          color: var(--ink);
          font-family: var(--font-arabic, "Amiri"), serif;
          font-size: 1.05rem;
          line-height: 1;
          white-space: nowrap;
          transition: background-color 0.12s ease;
        }
        .root-forms-start li button:hover .root-forms-bar > span {
          background: color-mix(in srgb, var(--form) 64%, var(--bg-1));
        }
        .root-forms-start-count {
          padding-inline-start: 10px;
          font-size: 0.85rem;
          font-variant-numeric: tabular-nums;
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
