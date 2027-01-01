"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { CorpusToken, PartOfSpeech } from "@/lib/schema/types";
import { getNodeColor } from "@/lib/schema/visualizationTypes";
import { getFrequencyColor, getIdentityColor, type LexicalColorMode } from "@/lib/theme/lexicalColoring";
import { useZoom } from "@/lib/hooks/useZoom";
import { useVisibleArea } from "@/lib/viz/useVisibleArea";
import { MARK_LEAVE, MARK_REST, useRestingHover } from "@/lib/hooks/useRestingHover";
import { usePortalTarget } from "@/lib/hooks/usePortalTarget";
import { useLocale, useTranslations } from "next-intl";
import { FULL_CORPUS_TOKEN_FLOOR } from "@/lib/corpus/corpusExpectations";
import { surahDisplayName } from "@/lib/data/surahData";
import { layoutRootField, sharedAyahs, type PlacedForm, type PlacedRoot } from "@/lib/viz/rootField";

interface RootNetworkGraphProps {
  tokens: CorpusToken[];
  onTokenHover: (tokenId: string | null) => void;
  onTokenFocus: (tokenId: string) => void;
  onRootSelect?: (root: string | null) => void;
  highlightRoot?: string | null;
  selectedSurahId?: number;
  theme?: "light" | "dark";
  lexicalColorMode?: LexicalColorMode;
}

interface RootInfo {
  root: string;
  count: number;
  tokens: CorpusToken[];
  ayahs: Set<string>;
  /** Commonest first, no more than FORMS_PER_ROOT. */
  forms: { lemma: string; count: number; tokens: CorpusToken[] }[];
  /** Shares of the disc's rim, in the order of POS_ORDER. */
  rim: { color: string; share: number }[];
  color: string;
}

type Mark = { root: string; lemma?: string };

const FORMS_PER_ROOT = 3;
/** A searched root arrives among this many of the roots it shares most ayahs with. */
const FOCUS_COMPANION_COUNT = 8;
/** Lines drawn from a root under the pointer. */
const TIES_SHOWN = 8;
const DEFAULT_ROOT_LIMIT = 30;
const COMPACT_ROOT_LIMIT = 12;
const COMPACT_WIDTH = 600;
/** Room under the drawing for the "Show full network" pill. */
const EXPAND_PILL_SPACE = 66;
const CAPTION_SPACE = 40;
/** Every form answers within this radius, however small its dot. */
const FORM_HIT_RADIUS = 14;
/** Names smaller than this on screen are left out until the reader zooms in. */
const READABLE_PX = 10;
const POS_ORDER: PartOfSpeech[] = ["N", "ADJ", "V", "PRON", "P"];

export default function RootNetworkGraph({
  tokens,
  onTokenHover,
  onTokenFocus,
  onRootSelect,
  highlightRoot,
  selectedSurahId,
  theme = "dark",
  lexicalColorMode = "theme",
}: RootNetworkGraphProps) {
  const t = useTranslations("Visualizations.RootNetwork");
  const ts = useTranslations("Visualizations.Shared");
  const tf = useTranslations("Visualizations.RootFlow");
  const locale = useLocale();
  const fmt = useMemo(() => new Intl.NumberFormat(locale).format, [locale]);
  const containerRef = useRef<HTMLDivElement>(null);
  const portalTarget = usePortalTarget("viz-sidebar-portal");
  const area = useVisibleArea(containerRef);
  const [zoomScale, setZoomScale] = useState(1);
  // Once the reader has moved the camera, a new layout leaves it alone.
  const movedRef = useRef(false);
  const { svgRef, gRef, resetZoom, fitBounds } = useZoom<SVGSVGElement>({
    minScale: 0.15,
    maxScale: 6,
    onZoom: (_transform, event) => {
      if (event?.sourceEvent) movedRef.current = true;
    },
    onZoomEnd: (transform) => setZoomScale(transform.k),
  });
  const [hovered, setHovered] = useState<Mark | null>(null);
  const [selectedForm, setSelectedForm] = useState<Mark | null>(null);
  // Null until the reader moves the slider, so the default can follow the width.
  const [chosenRootLimit, setRootLimit] = useState<number | null>(null);
  const rootLimit = chosenRootLimit ?? (area.width > 0 && area.width < COMPACT_WIDTH ? COMPACT_ROOT_LIMIT : DEFAULT_ROOT_LIMIT);
  // A search lands on the root and its closest companions instead of the whole
  // field; "Show full network" opens it up. Every new root starts focused.
  const [focusExpanded, setFocusExpanded] = useState(false);
  const prevHighlightRootRef = useRef<string | null | undefined>(highlightRoot);
  useEffect(() => {
    if (prevHighlightRootRef.current !== highlightRoot) {
      prevHighlightRootRef.current = highlightRoot;
      setFocusExpanded(false);
      setHovered(null);
      setSelectedForm((form) => (form && form.root !== highlightRoot ? null : form));
    }
  }, [highlightRoot]);

  /** Every root of the surah, commonest first. */
  const roots = useMemo(() => {
    const byRoot = new Map<string, CorpusToken[]>();
    for (const token of tokens) {
      if (!token.root || (selectedSurahId && token.sura !== selectedSurahId)) continue;
      const list = byRoot.get(token.root);
      if (list) list.push(token);
      else byRoot.set(token.root, [token]);
    }
    return [...byRoot].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  }, [tokens, selectedSurahId]);
  const totalRoots = roots.length;

  // A selected root this surah lacks has no neighbourhood to focus on.
  const rootIsHere = useMemo(() => Boolean(highlightRoot) && roots.some(([root]) => root === highlightRoot), [roots, highlightRoot]);
  const isFocusEntry = rootIsHere && !focusExpanded;
  const rootIsMissing = Boolean(highlightRoot) && !rootIsHere && tokens.length >= FULL_CORPUS_TOKEN_FLOOR;

  // The limit actually used to build nodes below — clamped at USE time
  // against totalRoots, never written back into `rootLimit` state itself.
  // A previous version instead clamped by mutating rootLimit in an effect
  // keyed on totalRoots; since the corpus streams in per-surah batches
  // (docs/VIZ_ARCHITECTURE.md), totalRoots for the scoped surah passes
  // through small transient values (the sample-corpus stub, then whichever
  // batch has landed) before settling on the real count, and that effect
  // permanently ratcheted the user's chosen limit down to whatever tiny
  // number happened to be current the moment it fired — it never recovered
  // once the full corpus arrived, because by then rootLimit was no longer
  // greater than totalRoots. Deriving the effective limit here instead means
  // rootLimit is only ever what the user picked (default 30), and more
  // roots simply appear as batches land, up to that choice. The slider is
  // available in BOTH experience levels — hiding the graph's most intuitive
  // control behind the advanced toggle made it undiscoverable.
  const effectiveRootLimit = Math.min(rootLimit, totalRoots || rootLimit);

  const shown = useMemo<RootInfo[]>(() => {
    const ayahsOf = (list: CorpusToken[]) => new Set(list.map((token) => `${token.sura}:${token.ayah}`));
    let picked = roots.slice(0, effectiveRootLimit);
    if (isFocusEntry && highlightRoot) {
      const ayahs = new Map(roots.map(([root, list]) => [root, ayahsOf(list)]));
      const near = sharedAyahs(ayahs, highlightRoot, roots.map(([root]) => root)).slice(0, FOCUS_COMPANION_COUNT);
      const wanted = new Set([highlightRoot, ...near.map((tie) => tie.root)]);
      picked = roots.filter(([root]) => wanted.has(root));
    } else if (rootIsHere && !picked.some(([root]) => root === highlightRoot)) {
      // A selected root too rare for the list still has to be in the picture.
      picked = [...picked.slice(0, -1), roots.find(([root]) => root === highlightRoot)!];
    }
    const maxCount = Math.max(1, ...picked.map(([, list]) => list.length));
    return picked.map(([root, list]) => {
      const byLemma = new Map<string, CorpusToken[]>();
      const byPos = new Map<PartOfSpeech, number>();
      for (const token of list) {
        const same = byLemma.get(token.lemma);
        if (same) same.push(token);
        else byLemma.set(token.lemma, [token]);
        byPos.set(token.pos, (byPos.get(token.pos) ?? 0) + 1);
      }
      const plain =
        lexicalColorMode === "frequency"
          ? getFrequencyColor(list.length / maxCount, theme)
          : lexicalColorMode === "identity"
            ? getIdentityColor(root, theme)
            : null;
      const mostly = [...byPos].reduce((best, next) => (next[1] > best[1] ? next : best))[0];
      return {
        root,
        count: list.length,
        tokens: list,
        ayahs: ayahsOf(list),
        forms: [...byLemma]
          .sort((a, b) => b[1].length - a[1].length)
          .slice(0, FORMS_PER_ROOT)
          .map(([lemma, words]) => ({ lemma, count: words.length, tokens: words })),
        rim: plain
          ? [{ color: plain, share: 1 }]
          : POS_ORDER.filter((pos) => byPos.has(pos)).map((pos) => ({ color: getNodeColor(pos), share: byPos.get(pos)! / list.length })),
        color: plain ?? getNodeColor(mostly),
      };
    });
  }, [roots, effectiveRootLimit, isFocusEntry, rootIsHere, highlightRoot, lexicalColorMode, theme]);
  const infoOf = useMemo(() => new Map(shown.map((info) => [info.root, info])), [shown]);

  const pillSpace = isFocusEntry || rootIsMissing ? EXPAND_PILL_SPACE : 0;
  // The sentence about a chosen root takes two lines on a phone.
  const captionSpace = CAPTION_SPACE + (isFocusEntry && area.width < COMPACT_WIDTH ? 20 : 0);
  const fieldHeight = Math.max(0, area.height - captionSpace - pillSpace);
  const centre = { x: area.x + area.width / 2, y: area.y + captionSpace + fieldHeight / 2 };
  const middle = rootIsHere ? highlightRoot : null;
  const field = useMemo(() => layoutRootField(shown, area.width - 16, fieldHeight, middle), [shown, area.width, fieldHeight, middle]);
  const placedOf = useMemo(() => new Map(field.roots.map((placed) => [placed.root, placed])), [field]);

  // More roots than fit at reading size make a larger field: step back to see
  // it whole. At the usual limits it fits, and the camera stays where it is.
  const frame = useCallback(
    (duration?: number) => {
      const [width, height] = [area.width * field.scale, (fieldHeight + captionSpace + pillSpace) * field.scale];
      if (field.scale > 1) fitBounds({ x: centre.x - width / 2, y: centre.y - height / 2, width, height }, { padding: 1, duration });
      else resetZoom();
    },
    // resetZoom only reads refs.
    [area.width, fieldHeight, captionSpace, pillSpace, centre.x, centre.y, field.scale, fitBounds]
  );
  const framedScale = useRef(1);
  useEffect(() => {
    if (movedRef.current || framedScale.current === field.scale) return;
    framedScale.current = field.scale;
    frame(0);
  }, [field.scale, frame]);

  const active = hovered ?? selectedForm ?? (rootIsHere && highlightRoot ? { root: highlightRoot } : null);
  const activeRoot = active?.root ?? null;
  // The lines of the network: which of the roots shown share ayahs with this one.
  const ties = useMemo(() => {
    if (!activeRoot || !infoOf.has(activeRoot)) return [];
    return sharedAyahs(new Map(shown.map((info) => [info.root, info.ayahs])), activeRoot, shown.map((info) => info.root)).slice(0, TIES_SHOWN);
  }, [activeRoot, infoOf, shown]);
  const tied = useMemo(() => new Set(ties.map((tie) => tie.root)), [ties]);

  const emitTokenHover = useRestingHover(onTokenHover);
  const hover = useCallback(
    (mark: Mark | null) => {
      setHovered(mark);
      const info = mark ? infoOf.get(mark.root) : undefined;
      const words = mark?.lemma ? info?.forms.find((form) => form.lemma === mark.lemma)?.tokens : info?.tokens;
      emitTokenHover(words?.[0]?.id ?? null);
    },
    [infoOf, emitTokenHover]
  );
  const aim = useRestingHover<Mark>(hover, MARK_REST, MARK_LEAVE);
  const pick = useCallback(
    (mark: Mark) => {
      if (!mark.lemma) {
        setSelectedForm(null);
        onRootSelect?.(mark.root);
        return;
      }
      setSelectedForm(mark);
      // Root first: selecting a root clears the focused word, and a form must
      // never be shown under some other root that happened to be selected.
      if (mark.root !== highlightRoot) onRootSelect?.(mark.root);
      const word = infoOf.get(mark.root)?.forms.find((form) => form.lemma === mark.lemma)?.tokens[0];
      if (word) onTokenFocus(word.id);
    },
    [highlightRoot, infoOf, onRootSelect, onTokenFocus]
  );

  const card = hovered ?? selectedForm;
  const cardRoot = card ? infoOf.get(card.root) : undefined;
  const cardWords = card?.lemma ? cardRoot?.forms.find((form) => form.lemma === card.lemma)?.tokens : cardRoot?.tokens;
  const renderedRootCount = shown.length;
  const place = selectedSurahId ? surahDisplayName(selectedSurahId, locale) : null;
  const from = activeRoot ? placedOf.get(activeRoot) : undefined;
  const mostShared = ties[0]?.shared ?? 1;

  return (
    <section className="immersive-viz" data-theme={theme}>
      <div ref={containerRef} className="viz-container" style={{ width: "100%", height: "100%", position: "absolute", top: 0, left: 0 }}>
        <svg
          ref={svgRef}
          // Not shown until measured: a stand-in size would blow the first frame up.
          viewBox={area.boxWidth ? `0 0 ${area.boxWidth} ${area.boxHeight || 1}` : undefined}
          visibility={area.boxWidth ? undefined : "hidden"}
          className="viz-canvas root-field"
          style={{ width: "100%", height: "100%", cursor: "grab" }}
          role="group"
          aria-label={t("Help.description")}
        >
          <g ref={gRef}>
            <g
              key={`${selectedSurahId ?? "all"}|${isFocusEntry ? highlightRoot : ""}`}
              transform={`translate(${centre.x},${centre.y})`}
              className="rf-field"
              data-active={hovered ? "" : undefined}
            >
              {from && (
                <g key={`ties-${from.root}`} className="rf-ties" pointerEvents="none">
                  {ties.map((tie) => {
                    const to = placedOf.get(tie.root);
                    if (!to) return null;
                    return <path key={tie.root} d={tiePath(from, to)} strokeWidth={1 + 5 * (tie.shared / mostShared)} />;
                  })}
                </g>
              )}
              {field.roots.map((placed, i) => {
                const info = infoOf.get(placed.root);
                if (!info) return null;
                return (
                  <RootGroup
                    key={placed.root}
                    placed={placed}
                    info={info}
                    index={i}
                    countLabel={fmt(info.count)}
                    readable={zoomScale}
                    isActive={activeRoot === placed.root}
                    isSelected={highlightRoot === placed.root}
                    isDim={Boolean(hovered) && activeRoot !== placed.root && !tied.has(placed.root)}
                    activeLemma={active?.root === placed.root ? active.lemma ?? null : null}
                    onHover={aim}
                    onFocusChange={hover}
                    onPick={pick}
                  />
                );
              })}
              {from && (
                <g className="rf-shared" pointerEvents="none">
                  {ties.map((tie) => {
                    const to = placedOf.get(tie.root);
                    if (!to) return null;
                    const at = tieMiddle(from, to);
                    return (
                      <text key={tie.root} x={at.x} y={at.y} dy="0.35em" textAnchor="middle">
                        {fmt(tie.shared)}
                      </text>
                    );
                  })}
                </g>
              )}
            </g>
          </g>
        </svg>
      </div>

      {renderedRootCount > 0 && (
        <p className="viz-caption" aria-live="polite" style={{ top: area.y + 10, left: area.x + 8, width: Math.max(0, area.width - 16) }}>
          {hovered && cardRoot
            ? t(ties.length ? "captionTies" : "captionAlone", {
                root: `\u2068${cardRoot.root}\u2069`,
                count: cardRoot.count,
                near: ties.slice(0, 3).map((tie) => `\u2068${tie.root}\u2069`).join(locale === "ar" ? "، " : ", "),
              })
            : isFocusEntry && highlightRoot
              ? t("captionFocus", { root: `\u2068${highlightRoot}\u2069`, place: place ?? "", scope: place ? "surah" : "quran" })
              : t("caption", { shown: renderedRootCount, total: totalRoots, place: place ?? "", scope: place ? "surah" : "quran" })}
        </p>
      )}

      {rootIsMissing && highlightRoot && selectedSurahId && (
        <p
          role="status"
          style={{
            position: "absolute",
            zIndex: 2,
            bottom: `calc(100% - ${area.y + area.height - 8}px)`,
            left: area.x,
            width: area.width,
            margin: 0,
            paddingInline: 16,
            textAlign: "center",
            fontSize: "0.85rem",
            color: "var(--ink-secondary)",
            pointerEvents: "none",
          }}
        >
          {tf("notInSurah", { root: highlightRoot, surah: surahDisplayName(selectedSurahId, locale) })}
        </p>
      )}

      {/* Focused-entry escalation: always-visible affordance to the next
          cognitive level (the full field), independent of whether the left
          dock is expanded — calm entry collapses the dock, which would
          otherwise hide the sidebar focus card's expand button entirely. */}
      {isFocusEntry && highlightRoot && (
        <button
          type="button"
          className="qcv-attention-pulse"
          data-testid="root-network-focus-expand-pill"
          onClick={() => setFocusExpanded(true)}
          style={{
            position: "absolute",
            top: area.y + area.height - EXPAND_PILL_SPACE + 4,
            whiteSpace: "nowrap",
            left: area.x + area.width / 2,
            transform: "translateX(-50%)",
            zIndex: 30,
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "9px 18px",
            borderRadius: 999,
            border: "1px solid color-mix(in srgb, var(--accent) 45%, transparent)",
            background: "color-mix(in srgb, var(--accent) 12%, var(--panel))",
            color: "var(--ink)",
            font: "inherit",
            fontSize: "0.82rem",
            fontWeight: 600,
            cursor: "pointer",
            backdropFilter: "blur(10px)",
            WebkitBackdropFilter: "blur(10px)",
            boxShadow: "0 4px 18px rgba(0, 0, 0, 0.25)",
          }}
        >
          {t("focusEntryExpand")}
          <span style={{ color: "var(--ink-muted)", fontWeight: 500 }}>
            {renderedRootCount}/{totalRoots}
          </span>
        </button>
      )}

      {portalTarget && createPortal(
        <div className="viz-left-stack">
          <div className="viz-left-panel viz-zoom-panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="eyebrow" style={{ fontSize: "0.7em" }}>{ts("zoom")}</span>
            </div>
            <div className="viz-zoom-row">
              <button type="button" className="viz-zoom-reset-btn" onClick={() => frame()}>
                {ts("focus")}
              </button>
            </div>
          </div>

          {isFocusEntry && highlightRoot ? (
            <div className="viz-left-panel viz-option" data-testid="root-network-focus-card">
              <div className="viz-tooltip-title">{t("focusEntryTitle")}</div>
              <div className="viz-tooltip-subtitle arabic-text">{highlightRoot}</div>
              <p style={{ margin: '6px 0 10px', fontSize: '0.72rem', color: 'var(--ink-muted)', lineHeight: 1.45 }}>
                {t("focusEntryDescription", { count: Math.max(renderedRootCount - 1, 0) })}
              </p>
              <button
                type="button"
                className="viz-zoom-reset-btn"
                data-testid="root-network-focus-expand"
                onClick={() => setFocusExpanded(true)}
              >
                {t("focusEntryExpand")}
              </button>
            </div>
          ) : (
            <div
              className="viz-left-panel viz-option root-limit-control"
              data-testid="root-network-root-limit-control"
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <label style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', whiteSpace: 'nowrap' }}>{t("rootLimit")}</label>
                <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', minWidth: 44, textAlign: 'right' }}>{Math.min(rootLimit, totalRoots)}/{totalRoots}</span>
              </div>
              <input
                type="range"
                min={5}
                max={Math.max(5, totalRoots)}
                step={5}
                value={Math.min(rootLimit, totalRoots || 100)}
                onChange={(e) => setRootLimit(Number(e.target.value))}
                aria-label={t("rootLimit")}
                style={{ width: '100%', accentColor: 'var(--accent)', cursor: 'pointer' }}
              />
            </div>
          )}

          {card && cardWords?.[0] && (
            <div className="viz-left-panel">
              <div className="viz-tooltip-title arabic-text">{card.lemma ?? card.root}</div>
              <div className="viz-tooltip-subtitle">{card.lemma ? ts("lemma") : ts("root")}</div>
              <div className="viz-tooltip-row">
                <span className="viz-tooltip-label">{ts("occurrences")}</span>
                <span className="viz-tooltip-value">{fmt(cardWords.length)}</span>
              </div>
              <div className="viz-tooltip-row">
                <span className="viz-tooltip-label">{ts("example")}</span>
                <span className="viz-tooltip-value arabic-text">{cardWords[0].text}</span>
              </div>
            </div>
          )}

          <div className="viz-legend" data-tour-id="viz-legend">
            <span className="viz-legend-title">{ts("legend")}</span>
            {lexicalColorMode === "theme" ? (
              (["N", "V", "ADJ"] as const).map((pos) => (
                <LegendDot key={pos} color={getNodeColor(pos)} label={ts(pos === "N" ? "noun" : pos === "V" ? "verb" : "adjective")} />
              ))
            ) : lexicalColorMode === "frequency" ? (
              <>
                <LegendDot color={getFrequencyColor(0.2, theme)} label={ts("lowerFrequency")} />
                <LegendDot color={getFrequencyColor(0.9, theme)} label={ts("higherFrequency")} />
              </>
            ) : (
              <LegendDot color={getIdentityColor("root-color-seed", theme)} label={ts("uniqueLexicalIdentity")} />
            )}
            <p className="viz-legend-note">{t(lexicalColorMode === "theme" ? "legendDisc" : "legendDiscPlain")}</p>
            <p className="viz-legend-note">{t("legendTies")}</p>
          </div>
        </div>,
        portalTarget
      )}

      <style jsx global>{`
        /* No transitions on single discs or lines here: a hover changes most of
           them at once, and one transition each is what made it stutter. */
        .rf-group.is-dim {
          opacity: 0.25;
        }
        .rf-enter {
          animation: rf-enter 460ms cubic-bezier(0.2, 0.8, 0.2, 1) backwards;
          animation-delay: calc(min(var(--i), 40) * 9ms);
        }
        @keyframes rf-enter {
          from {
            opacity: 0;
            transform: translate(var(--dx), var(--dy)) scale(0.6);
          }
        }
        .rf-root,
        .rf-form {
          cursor: pointer;
          outline: none;
        }
        .rf-disc {
          stroke: var(--bg-0);
          stroke-width: 1;
        }
        .rf-rim {
          fill: none;
        }
        .rf-halo {
          fill: none;
          stroke: transparent;
          stroke-width: 2;
        }
        .rf-root:hover .rf-halo {
          stroke: var(--ink-secondary);
        }
        .rf-group.is-selected .rf-halo,
        .rf-root:focus-visible .rf-halo {
          stroke: var(--selection);
        }
        .rf-root text {
          fill: var(--ink);
          font-weight: 700;
          pointer-events: none;
        }
        .rf-root .rf-count {
          font-size: 11.5px;
          font-weight: 500;
          fill: var(--ink-secondary);
        }
        .root-field .edge {
          fill: none;
          stroke-width: 1.4;
          opacity: 0.55;
        }
        .rf-form text {
          fill: var(--ink-secondary);
          paint-order: stroke;
          stroke: var(--bg-0);
          stroke-width: 3px;
          stroke-linejoin: round;
          pointer-events: none;
        }
        .rf-group.is-active .rf-form text {
          fill: var(--ink);
        }
        .rf-form.is-on circle:last-of-type,
        .rf-form:focus-visible circle:last-of-type {
          stroke: var(--selection);
          stroke-width: 2.5;
        }
        .rf-ties {
          animation: rf-tie 220ms ease-out backwards;
        }
        .rf-ties path {
          fill: none;
          stroke: var(--selection);
          stroke-linecap: round;
          opacity: 0.32;
        }
        @keyframes rf-tie {
          from {
            opacity: 0;
          }
        }
        .rf-shared text {
          fill: var(--ink);
          font-size: 12px;
          font-weight: 600;
          paint-order: stroke;
          stroke: var(--bg-0);
          stroke-width: 5px;
          stroke-linejoin: round;
        }
      `}</style>
    </section>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <div className="viz-legend-item">
      <div className="viz-legend-dot" style={{ background: color, width: 12, height: 12 }} />
      <span>{label}</span>
    </div>
  );
}

/** The control point both the line and its number are placed by. */
function tieBend(from: PlacedRoot, to: PlacedRoot) {
  return { x: (from.x + to.x) / 2 - (to.y - from.y) * 0.1, y: (from.y + to.y) / 2 + (to.x - from.x) * 0.1 };
}
function tiePath(from: PlacedRoot, to: PlacedRoot): string {
  const bend = tieBend(from, to);
  return `M${from.x.toFixed(1)},${from.y.toFixed(1)}Q${bend.x.toFixed(1)},${bend.y.toFixed(1)} ${to.x.toFixed(1)},${to.y.toFixed(1)}`;
}
/** Where the visible part of the line, between the two rims, has its middle. */
function tieMiddle(from: PlacedRoot, to: PlacedRoot) {
  const distance = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const s = Math.min(0.9, Math.max(0.1, (from.r + (distance - to.r)) / 2 / distance));
  const bend = tieBend(from, to);
  const at = (a: number, b: number, c: number) => (1 - s) ** 2 * a + 2 * s * (1 - s) * b + s ** 2 * c;
  return { x: at(from.x, bend.x, to.x), y: at(from.y, bend.y, to.y) };
}

function rimPath(r: number, start: number, share: number): string {
  if (share > 0.999) return `M0,${-r}A${r},${r} 0 1 1 -0.01,${-r}Z`;
  const [a, b] = [start * 2 * Math.PI, (start + share) * 2 * Math.PI];
  const point = (angle: number) => `${(Math.sin(angle) * r).toFixed(2)},${(-Math.cos(angle) * r).toFixed(2)}`;
  return `M${point(a)}A${r},${r} 0 ${share > 0.5 ? 1 : 0} 1 ${point(b)}`;
}

interface RootGroupProps {
  placed: PlacedRoot;
  info: RootInfo;
  index: number;
  countLabel: string;
  /** The camera's scale, which decides what is large enough to read. */
  readable: number;
  isActive: boolean;
  isSelected: boolean;
  isDim: boolean;
  activeLemma: string | null;
  onHover: (mark: Mark | null) => void;
  onFocusChange: (mark: Mark | null) => void;
  onPick: (mark: Mark) => void;
}

/** One root with its forms. Memoised: a hover redraws only the discs it changes. */
const RootGroup = memo(function RootGroup({ placed, info, index, countLabel, readable, isActive, isSelected, isDim, activeLemma, onHover, onFocusChange, onPick }: RootGroupProps) {
  const { root, x, y, r, fontSize, countInside } = placed;
  const rimWidth = Math.max(2.5, Math.min(6, r * 0.12));
  const showForms = isActive || placed.formPx * readable >= READABLE_PX;
  let turned = 0;
  const bind = (mark: Mark) => ({
    onPointerEnter: (event: React.PointerEvent) => {
      if (event.pointerType !== "touch") onHover(mark);
    },
    onPointerLeave: () => onHover(null),
    onClick: () => onPick(mark),
  });
  return (
    <g className={`rf-group${isActive ? " is-active" : ""}${isSelected ? " is-selected" : ""}${isDim ? " is-dim" : ""}`}>
      <g className="rf-enter" style={{ "--i": index, "--dx": `${-x * 0.25}px`, "--dy": `${-y * 0.25}px`, transformOrigin: `${x}px ${y}px` } as CSSProperties}>
        {placed.forms.map((form) => (
          <path
            key={form.lemma}
            className="edge"
            d={`M${x.toFixed(1)},${y.toFixed(1)}L${form.x.toFixed(1)},${form.y.toFixed(1)}`}
            stroke={info.color}
          />
        ))}
        <g
          className="rf-root rn-node"
          data-node-id={`root-${root}`}
          transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`}
          role="button"
          tabIndex={0}
          aria-label={`${root} ${countLabel}`}
          onKeyDown={(event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            onPick({ root });
          }}
          // The keyboard shows a root's ties as the pointer does.
          onFocus={(event) => {
            if (event.currentTarget.matches(":focus-visible")) onFocusChange({ root });
          }}
          onBlur={() => onFocusChange(null)}
          {...bind({ root })}
        >
          <circle className="rf-halo" r={r + 4} />
          <circle className="rf-disc" r={r} fill={`color-mix(in srgb, ${info.color} 24%, var(--bg-1))`} />
          {info.rim.map((part) => {
            const d = rimPath(r - rimWidth / 2, turned, part.share);
            turned += part.share;
            return <path key={part.color} className="rf-rim" d={d} stroke={part.color} strokeWidth={rimWidth} />;
          })}
          {fontSize * readable >= READABLE_PX && (
            <text className="arabic-text" y={countInside ? -r * 0.22 : 0} dy="0.35em" textAnchor="middle" style={{ fontSize }}>
              {root}
            </text>
          )}
          {countInside && 11.5 * readable >= READABLE_PX && (
            <text className="rf-count" y={r * 0.56} dy="0.35em" textAnchor="middle">
              {countLabel}
            </text>
          )}
        </g>
        {placed.forms.map((form, i) => (
          <FormDot key={form.lemma} form={form} labelPx={placed.formPx} color={formColor(info, i)} isOn={activeLemma === form.lemma} named={isActive || (showForms && form.named)} {...bind({ root, lemma: form.lemma })} />
        ))}
      </g>
    </g>
  );
});

/** In the plain colour modes a form takes its root's colour. */
function formColor(info: RootInfo, index: number): string {
  if (info.rim.length === 1) return info.color;
  return getNodeColor(info.forms[index]?.tokens[0]?.pos ?? "N");
}

/** The direction is set inline: .arabic-text is rtl, which would turn the anchors round. */
function FormDot({ form, labelPx, color, isOn, named, ...events }: { form: PlacedForm; labelPx: number; color: string; isOn: boolean; named: boolean } & React.SVGProps<SVGGElement>) {
  return (
    <g className={`rf-form rn-node${isOn ? " is-on" : ""}`} {...events}>
      <circle cx={form.x} cy={form.y} r={FORM_HIT_RADIUS} fill="transparent" />
      <circle cx={form.x} cy={form.y} r={form.r} fill={color} />
      {named && (
        <text className="arabic-text" x={form.labelX} y={form.labelY} dy="0.35em" textAnchor={form.anchor} style={{ fontSize: labelPx, direction: "ltr" }}>
          {form.lemma}
        </text>
      )}
    </g>
  );
}
