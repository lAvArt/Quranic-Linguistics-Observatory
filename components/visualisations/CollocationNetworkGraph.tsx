"use client";

import { useEffect, useRef, useMemo, useState, useCallback, type CSSProperties, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import type { CorpusToken, PartOfSpeech } from "@/lib/schema/types";
import type { ExperienceLevel } from "@/lib/schema/experience";
import { getNodeColor } from "@/lib/schema/visualizationTypes";
import type { Collocates } from "@/lib/viz/tableModel";
import { useLocale, useTranslations } from "next-intl";
import { usePortalTarget } from "@/lib/hooks/usePortalTarget";
import { useZoom } from "@/lib/hooks/useZoom";
import { getAyah } from "@/lib/corpus/corpusLoader";
import { FULL_CORPUS_TOKEN_FLOOR } from "@/lib/corpus/corpusExpectations";
import {
    getPairCooccurrence,
    type CollocationOptions,
    type CollocationGroupKind,
    type CollocationTermKind,
    type RootFrequencyData,
} from "@/lib/search/collocation";
import { HelpIcon, VizExplainerDialog } from "@/components/ui/VizExplainerDialog";
import { prefersReducedMotion } from "@/lib/viz/motionPrefs";
import { useVisibleArea } from "@/lib/viz/useVisibleArea";
import { MARK_LEAVE, MARK_REST, useRestingHover } from "@/lib/hooks/useRestingHover";
import { corpusFrequencies, findCollocates } from "@/lib/viz/collocates";
import { dominantPos, layoutCompanions, type PlacedCompanion } from "@/lib/viz/companions";

interface CollocationNetworkGraphProps {
    tokens: CorpusToken[];
    onTokenHover: (tokenId: string | null) => void;
    onTokenFocus: (tokenId: string) => void;
    onRootSelect?: (root: string | null) => void;
    experienceLevel?: ExperienceLevel;
    highlightRoot?: string | null;
    selectedSurahId?: number;
    theme?: "light" | "dark";
    /** Hands up every collocate, including those beyond the drawn ones, for the table. */
    onDataReady?: (collocates: Collocates) => void;
}

const POS_OPTIONS: Array<PartOfSpeech> = ["N", "V", "P", "ADJ", "PRON"];
const POS_LABEL = { N: "noun", V: "verb", ADJ: "adjective", PRON: "pronoun", P: "particle" } as const;
const ARABIC_DIACRITICS_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL_REGEX = /\u0640/g;

function normalizeArabicForMatch(value: string): string {
    if (!value) return "";
    return value
        .normalize("NFKC")
        .replace(TATWEEL_REGEX, "")
        .replace(ARABIC_DIACRITICS_REGEX, "")
        .trim();
}

function parseAyahRef(value: string): { sura: number; ayah: number } | null {
    const match = value.match(/^(\d+):(\d+)(?::\d+)?$/);
    if (!match) return null;
    return { sura: Number(match[1]), ayah: Number(match[2]) };
}

/** How many companions are drawn; the table lists the rest. */
const COMPANION_CAP = 34;
const COMPANION_CAP_COMPACT = 20;
const COMPACT_WIDTH = 560;
/** Room above the drawing for its caption. */
const CAPTION_SPACE = 62;
/** A disc this wide holds its own count. */
const COUNT_IN_DISC = 11;
/** Dark ink for text on the word-type colours, which are the same in both themes. */
const ON_COLOR = "#12191c";

// Root used to seed a neighborhood preview when nothing is selected yet
// (e.g. the bare `?viz=collocation-network` deep link). رحم ("mercy/womb")
// is chosen for thematic resonance (Ar-Rahman/Ar-Raheem) and is reliably
// dense in co-occurrences.
const SEEDED_EXAMPLE_ROOT = "رحم";

/**
 * Picks the root used for the seeded "no selection yet" example neighborhood.
 * Prefers SEEDED_EXAMPLE_ROOT when it is actually present in the loaded
 * corpus; otherwise falls back to the most frequent root present so the
 * example never renders empty.
 */
function pickSeededExampleRoot(freqData: RootFrequencyData): string {
    const normalizedSeed = normalizeArabicForMatch(SEEDED_EXAMPLE_ROOT);
    let seedPresent = false;
    let fallbackKey = "";
    let fallbackCount = -1;

    for (const [key, count] of freqData.rootFrequencies.entries()) {
        if (normalizeArabicForMatch(key) === normalizedSeed) {
            seedPresent = true;
        }
        if (count > fallbackCount) {
            fallbackCount = count;
            fallbackKey = key;
        }
    }

    return seedPresent ? SEEDED_EXAMPLE_ROOT : fallbackKey;
}

export default function CollocationNetworkGraph({
    tokens,
    onTokenHover: _onTokenHover,
    onTokenFocus: _onTokenFocus,
    onRootSelect,
    experienceLevel = "advanced",
    highlightRoot,
    selectedSurahId: _selectedSurahId,
    theme = "dark",
    onDataReady,
}: CollocationNetworkGraphProps) {
    const t = useTranslations("Visualizations.CollocationNetwork");
    const ts = useTranslations("Visualizations.Shared");
    const locale = useLocale();
    const fmt = useMemo(() => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format, [locale]);
    const containerRef = useRef<HTMLDivElement>(null);
    const area = useVisibleArea(containerRef);
    const { svgRef, gRef, resetZoom } = useZoom<SVGSVGElement>({ minScale: 0.5, maxScale: 6, doubleClickZoom: false });
    const portalTarget = usePortalTarget("viz-sidebar-portal");
    const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
    const aim = useRestingHover(setHoveredLabel, MARK_REST, MARK_LEAVE);
    const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
    /** A shared ayah the reader opened from the selected companion. */
    const [openRef, setOpenRef] = useState<string | null>(null);
    const [openText, setOpenText] = useState<string | null>(null);

    // Controls
    const [windowType, setWindowType] = useState<CollocationOptions["windowType"]>("ayah");
    const [distance, setDistance] = useState<number>(3);
    const [minFrequency, setMinFrequency] = useState<number>(2);
    const [targetKind, setTargetKind] = useState<CollocationTermKind>("root");
    const [targetValue, setTargetValue] = useState<string>(highlightRoot ?? "");
    const [groupBy, setGroupBy] = useState<CollocationGroupKind>("root");
    const [filterPos, setFilterPos] = useState<PartOfSpeech | "">("");
    const [pairKind, setPairKind] = useState<CollocationTermKind>("lemma");
    const [pairValue, setPairValue] = useState<string>("");
    const [showHelp, setShowHelp] = useState(false);
    const isBeginner = experienceLevel === "beginner";
    const reduceMotion = prefersReducedMotion();
    const controlRow: CSSProperties = { padding: "7px 8px", borderRadius: 8, background: "var(--bg-1)", border: "1px solid var(--line)" };
    const controlFieldStyle: CSSProperties = {
        background: "var(--bg-2)",
        color: "var(--ink)",
        border: "1px solid var(--line)",
        borderRadius: 7,
        padding: "4px 8px",
        fontSize: "0.76rem",
        lineHeight: 1.25,
        minHeight: 28,
    };
    const controlLabelStyle: CSSProperties = { fontSize: "0.72rem", color: "var(--ink-secondary)", letterSpacing: "0.01em", minWidth: 82 };

    const freqData = useMemo(() => corpusFrequencies(tokens), [tokens]);
    const seededExampleRoot = useMemo(() => pickSeededExampleRoot(freqData), [freqData]);

    const normalizedTargetValue = useMemo(() => targetValue.trim(), [targetValue]);
    const normalizedPairValue = useMemo(() => pairValue.trim(), [pairValue]);
    // No root selected yet (no manual input, no highlighted root): seed the
    // view with a real neighborhood instead of the empty state, framed as an
    // "Example" — see isSeededExample usage below.
    const isSeededExample = targetKind === "root" && !normalizedTargetValue && !highlightRoot && Boolean(seededExampleRoot);
    const activeTargetValue = normalizedTargetValue
        || (targetKind === "root" ? (highlightRoot || (isSeededExample ? seededExampleRoot : "")) : "");
    const activePairValue = normalizedPairValue;
    const targetTerm = useMemo(
        () => (activeTargetValue ? { kind: targetKind, value: activeTargetValue } : null),
        [activeTargetValue, targetKind]
    );
    const pairTerm = useMemo(
        () => (activePairValue ? { kind: pairKind, value: activePairValue } : null),
        [activePairValue, pairKind]
    );

    // Adopt an incoming shared-root change (another graph, search, or a deep
    // link) into the target field. Tracks the previous prop value in a ref so
    // a genuine prop CHANGE always wins over a stale local edit — the old
    // `current.trim() ? current : highlightRoot` guard only ever adopted
    // before the field had any text (i.e. once, near mount); later prop
    // changes were silently ignored while the field stayed non-empty. This
    // never calls `onRootSelect` itself (see `commitTargetRoot` below for the
    // write-back direction), so the two can't loop.
    const prevHighlightRootRef = useRef(highlightRoot);
    useEffect(() => {
        const previous = prevHighlightRootRef.current;
        prevHighlightRootRef.current = highlightRoot;
        if (targetKind !== "root") return;
        if (!highlightRoot || highlightRoot === previous) return;
        setTargetValue(highlightRoot);
    }, [highlightRoot, targetKind]);

    useEffect(() => {
        if (!isBeginner) return;

        setTargetKind("root");
        setWindowType("ayah");
        setDistance(3);
        setMinFrequency(2);
        setGroupBy("root");
        setFilterPos("");
        setPairKind("lemma");
        setPairValue("");
        if (highlightRoot) {
            setTargetValue(highlightRoot);
        }
    }, [highlightRoot, isBeginner]);

    // Write-back: tell the shared selection about a root the user explicitly
    // commits to in THIS graph by typing into the target field (wired to the
    // input's blur/Enter below — not every keystroke, so mid-typing values
    // never round-trip out). Node clicks (handleNodeClick below) call
    // `onRootSelect` directly at the click site. Guarded against firing for a
    // value that already matches the shared root, so adopting an incoming
    // prop change (the effect above) can never echo back out as a write.
    const commitTargetRoot = useCallback(() => {
        if (targetKind !== "root" || !onRootSelect) return;
        const trimmed = targetValue.trim();
        if (!trimmed || trimmed === highlightRoot) return;
        onRootSelect(trimmed);
    }, [targetKind, targetValue, onRootSelect, highlightRoot]);

    const targetCount = useMemo(() => {
        if (!targetTerm) return 0;
        const wanted = normalizeArabicForMatch(targetTerm.value);
        if (!wanted) return 0;
        // The corpus has far fewer spellings than words: compare each one once.
        const verdicts = new Map<string, boolean>();
        const matches = (value: string) => {
            let verdict = verdicts.get(value);
            if (verdict === undefined) verdicts.set(value, (verdict = normalizeArabicForMatch(value) === wanted));
            return verdict;
        };
        const ayahs = new Set<string>();
        let words = 0;
        for (const token of tokens) {
            if (!matches(targetTerm.kind === "lemma" ? token.lemma : token.root)) continue;
            words++;
            ayahs.add(`${token.sura}:${token.ayah}`);
        }
        return windowType === "ayah" ? ayahs.size : words;
    }, [targetTerm, windowType, tokens]);

    const pairMetrics = useMemo(() => {
        if (!targetTerm || !pairTerm) return null;
        return getPairCooccurrence(targetTerm, pairTerm, tokens, { windowType, distance });
    }, [targetTerm, pairTerm, tokens, windowType, distance]);

    const results = useMemo(() => {
        if (!targetTerm) return [];
        return findCollocates(targetTerm, tokens, freqData, {
            windowType,
            distance,
            minFrequency,
            groupBy,
            filter: {
                pos: filterPos ? [filterPos] : undefined,
            },
            pairTerm,
        });
    }, [targetTerm, tokens, freqData, windowType, distance, minFrequency, groupBy, filterPos, pairTerm]);

    useEffect(() => {
        onDataReady?.({ groupBy: groupBy === "lemma" ? "lemma" : "root", rows: results });
    }, [results, groupBy, onDataReady]);

    const compact = area.width > 0 && area.width < COMPACT_WIDTH;
    const cap = compact ? COMPANION_CAP_COMPACT : COMPANION_CAP;
    const fieldHeight = Math.max(0, area.height - CAPTION_SPACE);
    const centre = { x: area.x + area.width / 2, y: area.y + CAPTION_SPACE + fieldHeight / 2 };

    const layout = useMemo(() => {
        const drawn = results.slice(0, cap);
        const kinds = dominantPos(tokens, groupBy, new Set(drawn.map((row) => row.label)));
        return layoutCompanions(
            drawn.map((row) => ({ label: row.label, pmi: row.pmi, count: row.count, pos: kinds.get(row.label) ?? "N" })),
            area.width,
            fieldHeight
        );
    }, [results, cap, tokens, groupBy, area.width, fieldHeight]);
    const kindsShown = useMemo(
        () => POS_OPTIONS.filter((pos) => layout.companions.some((c) => c.pos === pos)),
        [layout]
    );

    // A companion picked for one root means nothing for the next.
    const pictureKey = `${targetKind}:${activeTargetValue}:${groupBy}:${windowType}`;
    useEffect(() => {
        setHoveredLabel(null);
        setSelectedLabel(null);
    }, [pictureKey]);
    useEffect(() => setOpenRef(null), [selectedLabel]);

    const rowOf = useCallback((label: string | null) => (label ? results.find((row) => row.label === label) ?? null : null), [results]);
    const active = rowOf(hoveredLabel) ?? rowOf(selectedLabel);
    const activePlaced = active ? layout.companions.find((c) => c.label === active.label) : undefined;
    const selected = rowOf(selectedLabel);

    useEffect(() => {
        const parsed = openRef ? parseAyahRef(openRef) : null;
        setOpenText(null);
        if (!parsed) return;
        let cancelled = false;
        void getAyah(parsed.sura, parsed.ayah).then((record) => {
            if (!cancelled) setOpenText(record?.textUthmani || record?.textSimple || null);
        });
        return () => {
            cancelled = true;
        };
    }, [openRef]);

    // The first press picks a companion and shows the ayahs it shares; the
    // second makes it the root in the middle.
    const pick = useCallback(
        (label: string) => {
            if (selectedLabel !== label) {
                setSelectedLabel(label);
                return;
            }
            if (groupBy === "root") onRootSelect?.(label);
        },
        [selectedLabel, groupBy, onRootSelect]
    );

    const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key !== "Escape" || !selectedLabel) return;
        // Handled here: the shell must not also clear the root.
        event.preventDefault();
        setSelectedLabel(null);
    };

    /** "How much more often than chance", which is what PMI is the logarithm of. */
    const sentence = useCallback(
        (row: { label: string; count: number; pmi: number }) =>
            t(windowType === "ayah" ? "captionAyah" : windowType === "surah" ? "captionSurah" : "captionDistance", {
                word: `\u2068${row.label}\u2069`,
                term: `\u2068${activeTargetValue}\u2069`,
                count: row.count,
                times: fmt(2 ** row.pmi),
            }),
        [t, windowType, activeTargetValue, fmt]
    );

    // Kept between hovers, which only add the chosen companion on top.
    const ties = useMemo(
        () =>
            layout.companions.map((c, i) => (
                <path
                    key={c.label}
                    d={tiePath(c, layout.hubRadius)}
                    stroke={`url(#cn-tie-${c.pos})`}
                    strokeWidth={1 + (c.r / 24) * 3.2}
                    style={{ "--rest": 0.2 + 0.5 * c.strength, "--i": i } as CSSProperties}
                />
            )),
        [layout]
    );
    const nodes = useMemo(
        () =>
            layout.companions.map((c, i) => (
                <g
                    key={c.label}
                    className={`cn-node${selectedLabel === c.label ? " is-selected" : ""}`}
                    transform={`translate(${c.x},${c.y})`}
                    role="button"
                    tabIndex={0}
                    aria-pressed={selectedLabel === c.label}
                    aria-label={sentence(c)}
                    onPointerEnter={(event) => {
                        if (event.pointerType !== "touch") aim(c.label);
                    }}
                    onPointerLeave={() => aim(null)}
                    onClick={() => pick(c.label)}
                    onKeyDown={(event) => {
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault();
                        pick(c.label);
                    }}
                >
                    <g className="cn-enter" style={{ "--dx": `${-c.x * 0.3}px`, "--dy": `${-c.y * 0.3}px`, "--i": i } as CSSProperties}>
                        <rect x={-Math.max(c.r, 20) - 2} y={-c.r - 4} width={2 * Math.max(c.r, 20) + 4} height={2 * c.r + layout.labelPx * 1.4 + 6} fill="transparent" />
                        <CompanionMark companion={c} labelPx={layout.labelPx} count={fmt(c.count)} />
                    </g>
                </g>
            )),
        [layout, selectedLabel, pick, sentence, fmt, aim]
    );

    const hasPicture = Boolean(targetTerm) && layout.companions.length > 0;
    const isEmpty = !targetTerm || (results.length === 0 && tokens.length >= FULL_CORPUS_TOKEN_FLOOR);

    return (
        <section
            className="immersive-viz"
            data-theme={theme}
            style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden" }}
            onKeyDown={handleKeyDown}
        >
            <VizExplainerDialog
                isOpen={showHelp}
                onClose={() => setShowHelp(false)}
                content={{
                    title: t("Help.title"),
                    description: t("Help.description"),
                    sections: [
                        { label: t("Help.graphLabel"), text: t("Help.graphText") },
                        { label: t("Help.pmiLabel"), text: t("Help.pmiText") },
                        { label: t("Help.windowLabel"), text: t("Help.windowText") },
                    ],
                }}
                theme={theme}
            />

            <div ref={containerRef} className="viz-container" style={{ width: "100%", height: "100%", position: "absolute", top: 0, left: 0 }}>
                <svg
                    ref={svgRef}
                    // Not shown until measured: a stand-in size would blow the first frame up.
                    viewBox={area.boxWidth ? `0 0 ${area.boxWidth} ${area.boxHeight || 1}` : undefined}
                    visibility={area.boxWidth ? undefined : "hidden"}
                    className="viz-canvas companions"
                    style={{ width: "100%", height: "100%", cursor: "grab" }}
                    role="group"
                    aria-label={targetTerm ? t("caption", { term: targetTerm.value }) : t("title")}
                    onClick={(event) => {
                        if (event.target === event.currentTarget) setSelectedLabel(null);
                    }}
                >
                    <defs>
                        {kindsShown.map((pos) => (
                            <radialGradient
                                key={pos}
                                id={`cn-tie-${pos}`}
                                gradientUnits="userSpaceOnUse"
                                cx={0}
                                cy={0}
                                r={Math.max(area.width, fieldHeight) / 2 || 1}
                            >
                                <stop offset="0%" stopColor="var(--ink)" stopOpacity={0.12} />
                                <stop offset="45%" stopColor={getNodeColor(pos)} />
                                <stop offset="100%" stopColor={getNodeColor(pos)} />
                            </radialGradient>
                        ))}
                        <radialGradient id="cn-hub-glow">
                            <stop offset="0%" stopColor="var(--ink)" stopOpacity={0.16} />
                            <stop offset="100%" stopColor="var(--ink)" stopOpacity={0} />
                        </radialGradient>
                    </defs>
                    <g ref={gRef}>
                        {hasPicture && (
                            <g
                                key={pictureKey}
                                transform={`translate(${centre.x},${centre.y})`}
                                className="cn-field"
                                data-active={active ? "" : undefined}
                            >
                                <g className="cn-rings" pointerEvents="none">
                                    {layout.rings.map((ring) => (
                                        <g key={ring.times}>
                                            <ellipse rx={ring.rx} ry={ring.ry} />
                                            <text y={-ring.ry} dy="0.35em" textAnchor="middle" direction="ltr">
                                                ×{fmt(ring.times)}
                                            </text>
                                        </g>
                                    ))}
                                </g>
                                <circle r={layout.hubRadius * 2.6} fill="url(#cn-hub-glow)" pointerEvents="none" />
                                <g className="cn-ties" pointerEvents="none">
                                    {ties}
                                </g>
                                {activePlaced && (
                                    <path className="cn-tie-on" d={tiePath(activePlaced, layout.hubRadius)} stroke={`url(#cn-tie-${activePlaced.pos})`} strokeWidth={1 + (activePlaced.r / 24) * 3.2} pointerEvents="none" />
                                )}
                                <g className="cn-hub" pointerEvents="none">
                                    <circle r={layout.hubRadius} />
                                    <text className="arabic-text" y={targetCount ? -layout.hubRadius * 0.24 : 0} dy="0.35em" textAnchor="middle" style={{ fontSize: layout.hubRadius * 0.66 }}>
                                        {activeTargetValue}
                                    </text>
                                    {targetCount > 0 && (
                                        <text className="cn-hub-count" y={layout.hubRadius * 0.6} dy="0.35em" textAnchor="middle">
                                            {fmt(targetCount)}
                                        </text>
                                    )}
                                </g>
                                <g className="cn-nodes">{nodes}</g>
                                {/* The chosen one again, over the dimmed rest: the rest dims as one group. */}
                                {activePlaced && (
                                    <g className={`cn-node-on${selectedLabel === activePlaced.label ? " is-selected" : ""}`} transform={`translate(${activePlaced.x},${activePlaced.y})`} pointerEvents="none" aria-hidden="true">
                                        <CompanionMark companion={activePlaced} labelPx={layout.labelPx} count={fmt(activePlaced.count)} />
                                    </g>
                                )}
                            </g>
                        )}
                    </g>
                </svg>
            </div>

            {hasPicture && targetTerm && (
                <div className="cn-caption" style={{ top: area.y + 8, left: area.x + 8, width: Math.max(0, area.width - 16) }}>
                    <p className="viz-caption" aria-live="polite">
                        {active
                            ? sentence(active)
                            : isSeededExample
                                ? t("SeededExample.title", { root: targetTerm.value })
                                : t("caption", { term: `\u2068${targetTerm.value}\u2069` })}
                    </p>
                    <span
                        className="collocation-heuristic-badge"
                        title={t("HeuristicBadge.tooltip", { n: minFrequency })}
                        aria-label={`${t("HeuristicBadge.label")} — ${t("HeuristicBadge.tooltip", { n: minFrequency })}`}
                        tabIndex={0}
                    >
                        {t("HeuristicBadge.label")}
                    </span>
                </div>
            )}

            {selected && selected.sampleWindows.length > 0 && windowType !== "surah" && (
                <div
                    className="cn-shared"
                    style={{ bottom: `calc(100% - ${area.y + area.height - 8}px)`, left: area.x + 12, width: Math.max(0, area.width - 24) }}
                >
                    <div className="cn-shared-card">
                        <div className="cn-shared-refs">
                            <span>{t("sharedAyahs", { shown: selected.sampleWindows.length, total: selected.count })}</span>
                            {selected.sampleWindows.map((ref) => {
                                const parsed = parseAyahRef(ref);
                                return (
                                    <button
                                        key={ref}
                                        type="button"
                                        dir="ltr"
                                        aria-pressed={openRef === ref}
                                        onClick={() => setOpenRef((current) => (current === ref ? null : ref))}
                                    >
                                        {parsed ? `${fmt(parsed.sura)}:${fmt(parsed.ayah)}` : ref}
                                    </button>
                                );
                            })}
                        </div>
                        {openText && (
                            <p className="arabic-text" lang="ar" dir="rtl">
                                {openText}
                            </p>
                        )}
                    </div>
                </div>
            )}

            {isEmpty && (
                <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
                    <p style={{ color: "var(--ink-secondary)", textAlign: "center", maxWidth: 420, paddingInline: 16 }}>
                        {targetTerm ? t("noneFound", { term: targetTerm.value }) : t("noData")}
                    </p>
                </div>
            )}

            {portalTarget && createPortal(
                <div className="viz-left-stack">
                    <div className="viz-left-panel viz-zoom-panel">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span className="eyebrow" style={{ fontSize: "0.7em" }}>{ts("zoom")}</span>
                        </div>
                        <div className="viz-zoom-row">
                            <button type="button" className="viz-zoom-reset-btn" onClick={resetZoom}>
                                {ts("focus")}
                            </button>
                        </div>
                    </div>
                    <div className="viz-left-panel">
                        {targetTerm ? (
                            <>
                                <div className="viz-tooltip-title arabic-text">{active?.label ?? targetTerm.value}</div>
                                <div className="viz-tooltip-subtitle">{active ? t("collocateNode") : t("targetNode")}</div>
                                <div className="viz-tooltip-row">
                                    <span className="viz-tooltip-label">
                                        {active ? t("rawCount") : windowType === "ayah" ? ts("ayahs") : ts("occurrences")}
                                    </span>
                                    <span className="viz-tooltip-value">{fmt(active?.count ?? targetCount)}</span>
                                </div>
                                {active && (
                                    <>
                                        <div className="viz-tooltip-row">
                                            <span className="viz-tooltip-label">{t("Help.pmiLabel")}</span>
                                            <span className="viz-tooltip-value">{active.pmi.toFixed(2)}</span>
                                        </div>
                                        {active.sampleLemmas.length > 0 && (
                                            <div className="viz-tooltip-row" style={{ marginTop: 8 }}>
                                                <span className="viz-tooltip-label" style={{ display: "block", marginBottom: 4 }}>{t("lemmasLabel")}</span>
                                                <span className="viz-tooltip-value arabic-text cn-lemmas">
                                                    {active.sampleLemmas.map((lemma) => (
                                                        <span key={lemma}>{lemma}</span>
                                                    ))}
                                                </span>
                                            </div>
                                        )}
                                    </>
                                )}
                            </>
                        ) : (
                            <>
                                <div className="viz-tooltip-title">{t("title")}</div>
                                <div className="viz-tooltip-subtitle">{t("noData")}</div>
                            </>
                        )}
                    </div>

                    <div className="viz-left-panel">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                            <div style={{ fontSize: "0.75rem", color: "var(--ink-secondary)", letterSpacing: "0.03em" }}>
                                {t("proximityControls")}
                            </div>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                            <div
                                data-testid="collocation-target-control"
                                style={controlRow}
                            >
                                <div style={{ ...controlLabelStyle, marginBottom: 6 }}>{t("targetTerm")}</div>
                                <div style={{ display: "flex", gap: 8 }}>
                                    <select
                                        data-testid="collocation-target-kind"
                                        value={targetKind}
                                        onChange={e => setTargetKind(e.target.value as CollocationTermKind)}
                                        style={{ ...controlFieldStyle, flexShrink: 0, width: 86 }}
                                    >
                                        <option value="root">{t("groupByRoot")}</option>
                                        <option value="lemma">{t("groupByLemma")}</option>
                                    </select>
                                    <input
                                        data-testid="collocation-target-input"
                                        value={targetValue}
                                        onChange={(e) => setTargetValue(e.target.value)}
                                        onBlur={commitTargetRoot}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") e.currentTarget.blur();
                                        }}
                                        placeholder={targetKind === "root" ? t("targetRootPlaceholder") : t("targetLemmaPlaceholder")}
                                        style={{ ...controlFieldStyle, flex: 1, minWidth: 0 }}
                                    />
                                </div>
                            </div>
                            {!isBeginner ? (
                            <div
                                data-testid="collocation-pair-control"
                                style={controlRow}
                            >
                                <div style={{ ...controlLabelStyle, marginBottom: 6 }}>{t("pairTerm")}</div>
                                <div style={{ display: "flex", gap: 8 }}>
                                    <select
                                        value={pairKind}
                                        onChange={e => setPairKind(e.target.value as CollocationTermKind)}
                                        style={{ ...controlFieldStyle, flexShrink: 0, width: 86 }}
                                    >
                                        <option value="root">{t("groupByRoot")}</option>
                                        <option value="lemma">{t("groupByLemma")}</option>
                                    </select>
                                    <input
                                        value={pairValue}
                                        onChange={(e) => setPairValue(e.target.value)}
                                        placeholder={pairKind === "root" ? t("pairRootPlaceholder") : t("pairLemmaPlaceholder")}
                                        style={{ ...controlFieldStyle, flex: 1, minWidth: 0 }}
                                    />
                                </div>
                            </div>
                            ) : null}
                            {!isBeginner ? (
                            <div
                                data-testid="collocation-group-filter-control"
                                style={controlRow}
                            >
                                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 8, alignItems: "start" }}>
                                    <div>
                                        <div style={{ ...controlLabelStyle, marginBottom: 6, minHeight: 34, display: "flex", alignItems: "flex-end" }}>{t("groupBy")}</div>
                                        <select
                                            value={groupBy}
                                            onChange={e => setGroupBy(e.target.value as CollocationGroupKind)}
                                            style={{ ...controlFieldStyle, width: "100%" }}
                                        >
                                            <option value="root">{t("groupByRoot")}</option>
                                            <option value="lemma">{t("groupByLemma")}</option>
                                        </select>
                                    </div>
                                    <div>
                                        <div style={{ ...controlLabelStyle, marginBottom: 6, minHeight: 34, display: "flex", alignItems: "flex-end" }}>{t("posFilter")}</div>
                                        <select
                                            value={filterPos}
                                            onChange={e => setFilterPos(e.target.value as PartOfSpeech | "")}
                                            style={{ ...controlFieldStyle, width: "100%" }}
                                        >
                                            <option value="">{t("posAll")}</option>
                                            {POS_OPTIONS.map((pos) => (
                                                <option key={pos} value={pos}>{ts(POS_LABEL[pos])}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            </div>
                            ) : null}
                            {!isBeginner ? (
                            <div
                                data-testid="collocation-window-type-control"
                                style={controlRow}
                            >
                                <div style={{ ...controlLabelStyle, marginBottom: 6 }}>{t("windowType")}</div>
                                <select
                                    value={windowType}
                                    onChange={e => setWindowType(e.target.value as "ayah" | "distance" | "surah")}
                                    style={{ ...controlFieldStyle, width: "100%" }}
                                >
                                    <option value="ayah">{t("ayahWindow")}</option>
                                    <option value="surah">{t("surahWindow")}</option>
                                    <option value="distance">{t("distanceWindow")}</option>
                                </select>
                            </div>
                            ) : null}
                            {!isBeginner ? (
                            <div
                                data-testid="collocation-window-hint"
                                style={{ fontSize: "0.73rem", color: "var(--ink-muted)", lineHeight: 1.35, padding: "0 3px", marginTop: -2 }}
                            >
                                {windowType === "ayah"
                                    ? t("windowTypeHintAyah")
                                    : windowType === "surah"
                                        ? t("windowTypeHintSurah")
                                        : t("windowTypeHintDistance")}
                            </div>
                            ) : null}
                            <AnimatePresence>
                                {!isBeginner && windowType === "distance" && (
                                    <motion.div
                                        data-testid="collocation-distance-control"
                                        initial={{ height: 0, opacity: 0 }}
                                        animate={{ height: "auto", opacity: 1 }}
                                        exit={{ height: 0, opacity: 0 }}
                                        transition={reduceMotion ? { duration: 0 } : undefined}
                                        style={{ overflow: "hidden", display: "flex", alignItems: "center", gap: 8, ...controlRow }}
                                    >
                                        <span style={{ ...controlLabelStyle, minWidth: "auto" }}>
                                            {t("distanceRange", { distance })}
                                        </span>
                                        <input type="range" min={1} max={50} value={distance} onChange={e => setDistance(parseInt(e.target.value, 10))} style={{ flex: 1, accentColor: "var(--accent-2)" }} />
                                    </motion.div>
                                )}
                            </AnimatePresence>
                            {!isBeginner ? (
                            <div
                                data-testid="collocation-min-frequency-control"
                                style={{ marginTop: 2, ...controlRow }}
                            >
                                <div style={{ ...controlLabelStyle, marginBottom: 6 }}>{t("minFrequency")} ({minFrequency})</div>
                                <input type="range" min={1} max={20} value={minFrequency} onChange={e => setMinFrequency(parseInt(e.target.value, 10))} style={{ width: "100%", accentColor: "var(--accent-2)" }} />
                            </div>
                            ) : null}
                            {!isBeginner && pairMetrics && (
                                <div data-testid="collocation-pair-metrics" style={{ marginTop: 4, display: "grid", gridTemplateColumns: "1fr", gap: 6 }}>
                                    <div style={{ ...controlRow, fontSize: "0.73rem", color: "var(--ink-muted)" }}>
                                        {t("pairWindowsA", { count: pairMetrics.countA })}
                                    </div>
                                    <div style={{ ...controlRow, fontSize: "0.73rem", color: "var(--ink-muted)" }}>
                                        {t("pairWindowsB", { count: pairMetrics.countB })}
                                    </div>
                                    <div style={{ ...controlRow, fontSize: "0.74rem", fontWeight: 600, color: "var(--ink)" }}>
                                        {t("pairSharedWindows", { count: pairMetrics.cooccurrenceCount })}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="viz-legend">
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                            <span style={{ fontSize: "0.75rem", color: "var(--ink-secondary)", letterSpacing: "0.03em" }}>{t("legendTitle")}</span>
                            <HelpIcon onClick={() => setShowHelp(true)} />
                        </div>
                        {kindsShown.map((pos) => (
                            <div key={pos} className="viz-legend-item">
                                <div className="viz-legend-dot" style={{ background: getNodeColor(pos), width: 12, height: 12 }} />
                                <span>{ts(POS_LABEL[pos])}</span>
                            </div>
                        ))}
                        {/* Encoding notes, not categories, so no swatch dot. */}
                        <p className="viz-legend-note">{t("nearerNote")}</p>
                        <p className="viz-legend-note">{t(windowType === "ayah" ? "sizeNoteAyah" : "sizeNote")}</p>
                        {results.length > cap && (
                            <p className="viz-legend-note" data-testid="collocation-node-cap-disclosure">
                                {t("nodeCapDisclosure", { n: cap })}
                            </p>
                        )}
                    </div>
                </div>,
                portalTarget
            )}

            <style jsx global>{`
                .cn-rings ellipse {
                    fill: none;
                    stroke: var(--line);
                    stroke-dasharray: 2 5;
                }
                .cn-rings text {
                    font-size: 11.5px;
                    fill: var(--ink-muted);
                    paint-order: stroke;
                    stroke: var(--bg-0);
                    stroke-width: 6px;
                }
                .cn-hub circle {
                    fill: var(--bg-1);
                    stroke: var(--selection);
                    stroke-width: 2;
                }
                .cn-hub text {
                    fill: var(--ink);
                    font-weight: 700;
                }
                .cn-hub .cn-hub-count {
                    font-size: 12px;
                    font-weight: 500;
                    fill: var(--ink-secondary);
                }
                .cn-ties path {
                    fill: none;
                    stroke-linecap: round;
                    opacity: var(--rest);
                    animation: cn-tie 420ms ease-out backwards;
                    animation-delay: calc(var(--i) * 9ms);
                }
                /* Whole groups fade, never single marks: one transition a mark is
                   what makes a sweep of the pointer stutter. */
                .cn-ties,
                .cn-nodes {
                    transition: opacity 160ms ease;
                }
                .cn-field[data-active] .cn-ties {
                    opacity: 0.16;
                }
                .cn-field[data-active] .cn-nodes {
                    opacity: 0.32;
                }
                .cn-tie-on {
                    fill: none;
                    stroke-linecap: round;
                }
                .cn-node {
                    cursor: pointer;
                    outline: none;
                }
                .cn-enter {
                    animation: cn-enter 420ms cubic-bezier(0.2, 0.8, 0.2, 1) backwards;
                    animation-delay: calc(var(--i) * 9ms);
                }
                .cn-disc {
                    stroke: var(--bg-0);
                    stroke-width: 1.5;
                }
                .cn-node-on .cn-disc {
                    stroke: var(--ink);
                }
                .cn-node.is-selected .cn-disc,
                .cn-node-on.is-selected .cn-disc,
                .cn-node:focus-visible .cn-disc {
                    stroke: var(--selection);
                    stroke-width: 3;
                }
                .cn-count {
                    font-size: 11.5px;
                    font-weight: 700;
                    pointer-events: none;
                }
                .cn-label {
                    fill: var(--ink);
                    font-weight: 600;
                    paint-order: stroke;
                    stroke: var(--bg-0);
                    stroke-width: 4px;
                    stroke-linejoin: round;
                    pointer-events: none;
                }
                @keyframes cn-enter {
                    from {
                        opacity: 0;
                        transform: translate(var(--dx), var(--dy)) scale(0.5);
                    }
                }
                @keyframes cn-tie {
                    from {
                        opacity: 0;
                    }
                }
                .cn-caption {
                    position: absolute;
                    z-index: 2;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 4px;
                    text-align: center;
                    pointer-events: none;
                }
                .cn-caption .viz-caption {
                    position: static;
                }
                .collocation-heuristic-badge {
                    padding: 1px 9px;
                    border: 1px solid var(--line);
                    border-radius: 999px;
                    font-size: 0.68rem;
                    line-height: 1.5;
                    color: var(--ink-secondary);
                    cursor: help;
                    pointer-events: auto;
                }
                .cn-shared {
                    position: absolute;
                    z-index: 3;
                    display: flex;
                    justify-content: center;
                    pointer-events: none;
                }
                .cn-shared-card {
                    max-width: 640px;
                    padding: 8px 12px;
                    border: 1px solid var(--line);
                    border-radius: 12px;
                    background: var(--bg-1);
                    pointer-events: auto;
                }
                .cn-shared-refs {
                    display: flex;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: center;
                    gap: 6px;
                    font-size: 0.78rem;
                    color: var(--ink-secondary);
                }
                .cn-shared-refs button {
                    min-height: 28px;
                    padding: 2px 9px;
                    border: 1px solid var(--line);
                    border-radius: 999px;
                    background: var(--bg-2);
                    color: var(--ink);
                    font: inherit;
                    font-variant-numeric: tabular-nums;
                    cursor: pointer;
                }
                .cn-shared-refs button[aria-pressed="true"] {
                    border-color: var(--selection);
                }
                .cn-shared-card p {
                    margin: 8px 0 0;
                    max-height: 7.2em;
                    overflow-y: auto;
                    font-size: 1.1rem;
                    line-height: 1.9;
                    text-align: center;
                    color: var(--ink);
                }
                .cn-lemmas {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 6px;
                    font-size: 1rem;
                }
                .cn-lemmas span {
                    padding: 2px 6px;
                    border: 1px solid var(--line);
                    border-radius: 4px;
                    background: var(--bg-2);
                }
            `}</style>
        </section>
    );
}

/** From the rim of the centre to the rim of a disc, all bending the same way round. */
function tiePath({ x, y, r }: PlacedCompanion, hubRadius: number): string {
    const distance = Math.hypot(x, y) || 1;
    const [ux, uy] = [x / distance, y / distance];
    const [sx, sy] = [ux * hubRadius, uy * hubRadius];
    const [ex, ey] = [x - ux * r, y - uy * r];
    const bend = distance * 0.12;
    return `M${sx.toFixed(1)},${sy.toFixed(1)}Q${((sx + ex) / 2 - uy * bend).toFixed(1)},${((sy + ey) / 2 + ux * bend).toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`;
}

/** A companion's disc, its count where there is room, and its name. */
function CompanionMark({ companion, labelPx, count }: { companion: PlacedCompanion; labelPx: number; count: string }) {
    const { r, pos, label } = companion;
    return (
        <>
            <circle className="cn-disc" r={r} fill={getNodeColor(pos)} />
            {r >= COUNT_IN_DISC && (
                <text className="cn-count" dy="0.35em" textAnchor="middle" fill={ON_COLOR}>
                    {count}
                </text>
            )}
            <text className="cn-label arabic-text" y={r + labelPx * 0.72} dy="0.35em" textAnchor="middle" style={{ fontSize: labelPx }}>
                {label}
            </text>
        </>
    );
}
