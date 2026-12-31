"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as d3 from "@/lib/viz/d3";
import type { CorpusToken } from "@/lib/schema/types";
import { getFrequencyColor, getIdentityColor, type LexicalColorMode } from "@/lib/theme/lexicalColoring";
import { useZoom } from "@/lib/hooks/useZoom";
import { usePortalTarget } from "@/lib/hooks/usePortalTarget";
import { SURAH_NAMES, surahDisplayName } from "@/lib/data/surahData";
import { useLocale, useTranslations } from "next-intl";
import { useVizControl } from "@/lib/hooks/VizControlContext";
import { VizExplainerDialog, HelpIcon } from "@/components/ui/VizExplainerDialog";
import { estimateLabelWidth, fitLabels, spreadDown, type LabelBox } from "@/lib/viz/labelPlacement";
import { useVisibleArea, type VisibleArea } from "@/lib/viz/useVisibleArea";

interface SurahDistributionGraphProps {
    tokens: CorpusToken[];
    onTokenHover: (tokenId: string | null) => void;
    onTokenFocus: (tokenId: string) => void;
    onSurahSelect?: (suraId: number) => void;
    highlightRoot?: string | null;
    theme?: "light" | "dark";
    lexicalColorMode?: LexicalColorMode;
}

interface SurahNode {
    id: number;
    name: string;
    tokenCount: number;
    ayahCount: number;
    x: number;
    y: number;
    radius: number;
    color: string;
    firstTokenId: string;
    /** Words of the selected root; 0 when none is selected. */
    rootCount: number;
}

/** Screen pixels: labels keep this size at every zoom. */
const LABEL_PX = 13;
const AXIS_PX = 12;
/** A dot answers to a pointer this far from its edge or closer. */
const HIT_SLACK_PX = 12;
const NAMED_SURAHS = 5;
/** Zoomed in this far, every surah with room beside its dot is named. */
const NAME_ALL_FROM = 1.8;
/** A disc this large carries its count inside. */
const COUNT_INSIDE_FROM = 10;
/** Names closer than this share one column. */
const NAME_COLUMN_PX = 120;
/** Height of that row; the hover card must not slide under it. */
const TOP_ROW_SPACE = 60;
/** Below this width the chart gives up side space to the dots. */
const COMPACT_WIDTH = 560;

export default function SurahDistributionGraph({
    tokens,
    onTokenHover,
    onTokenFocus: _onTokenFocus,
    onSurahSelect,
    highlightRoot,
    theme = "dark",
    lexicalColorMode = "theme",
}: SurahDistributionGraphProps) {
    const t = useTranslations("Visualizations.SurahDistribution");
    const ts = useTranslations("Visualizations.Shared");
    const locale = useLocale();
    const fmt = useMemo(() => new Intl.NumberFormat(locale).format, [locale]);
    const containerRef = useRef<HTMLDivElement>(null);
    const portalTarget = usePortalTarget("viz-sidebar-portal");
    const area = useVisibleArea(containerRef);
    const [zoomScale, setZoomScale] = useState(1);
    const { svgRef, gRef, resetZoom } = useZoom<SVGSVGElement>({
        minScale: 0.6,
        maxScale: 12,
        // Text is sized in this unit, so zooming spreads the dots apart instead
        // of magnifying their labels.
        onZoom: (transform) => gRef.current?.style.setProperty("--label-unit", `${1 / transform.k}px`),
        onZoomEnd: (transform) => setZoomScale(transform.k),
    });
    const [showHelp, setShowHelp] = useState(false);
    const [hoveredSurah, setHoveredSurah] = useState<number | null>(null);
    const { isLeftSidebarOpen } = useVizControl();

    const surahs = useMemo(() => {
        const bySurah = new Map<number, { words: number; ayahs: Set<number>; firstTokenId: string; firstRootTokenId: string | null; roots: Map<string, number> }>();
        for (const token of tokens) {
            let data = bySurah.get(token.sura);
            if (!data) {
                data = { words: 0, ayahs: new Set(), firstTokenId: token.id, firstRootTokenId: null, roots: new Map() };
                bySurah.set(token.sura, data);
            }
            data.words++;
            data.ayahs.add(token.ayah);
            if (token.root) data.roots.set(token.root, (data.roots.get(token.root) ?? 0) + 1);
            if (highlightRoot && token.root === highlightRoot) data.firstRootTokenId ??= token.id;
        }
        return [...bySurah.entries()].sort((a, b) => a[0] - b[0]);
    }, [tokens, highlightRoot]);

    const layout = useMemo(() => {
        const compact = area.width < COMPACT_WIDTH;
        const margin = { top: 84, bottom: 48, left: compact ? 44 : 84, right: compact ? 14 : 28 };
        const left = area.x + margin.left;
        const right = area.x + Math.max(area.width - margin.right, margin.left + 1);
        const top = area.y + margin.top;
        const bottom = area.y + Math.max(area.height - margin.bottom, margin.top + 1);

        const maxWords = Math.max(1, ...surahs.map(([, d]) => d.words));
        const maxAyahs = Math.max(1, ...surahs.map(([, d]) => d.ayahs.size));
        // Height is the labelled quantity (words). Radius is a second, quieter
        // one (ayahs), kept in a small range so the two don't compete.
        const yScale = d3.scaleSqrt().domain([0, maxWords]).nice().range([bottom, top]);
        const radiusScale = d3.scaleSqrt().domain([1, maxAyahs]).range(compact ? [2.5, 6.5] : [3, 9]);
        // With a root chosen the question is where that root is, so a disc's
        // area becomes the root's words there and ayahs give the size up.
        const rootCounts = new Map(surahs.map(([id, d]) => [id, highlightRoot ? d.roots.get(highlightRoot) ?? 0 : 0]));
        const maxRoot = Math.max(...rootCounts.values(), 0);
        const largest = compact ? 17 : 24;
        const rootScale = d3.scaleSqrt().domain([0, Math.max(maxRoot, 12)]).range([0, largest]);
        // The first surahs are often the largest discs: keep them off the scale's numbers.
        const xScale = d3.scaleLinear().domain([1, 114]).range([left + (maxRoot ? largest : 8), right]);
        const radiusOf = (id: number, ayahs: number) => {
            if (!maxRoot) return radiusScale(ayahs);
            const count = rootCounts.get(id) ?? 0;
            return count ? Math.max(3, rootScale(count)) : 2;
        };

        const nodes: SurahNode[] = surahs.map(([id, data]) => {
            let dominantRoot = `surah-${id}`;
            let dominantCount = 0;
            data.roots.forEach((count, root) => {
                if (count > dominantCount) [dominantRoot, dominantCount] = [root, count];
            });
            return {
                id,
                name: surahDisplayName(id, locale),
                tokenCount: data.words,
                ayahCount: data.ayahs.size,
                x: xScale(id),
                y: yScale(data.words),
                radius: radiusOf(id, data.ayahs.size),
                // Revelation place uses the theme-stable --viz-cat-* tokens, not
                // --accent/--accent-2, which swap hues between light and dark.
                color:
                    lexicalColorMode === "frequency"
                        ? getFrequencyColor(Math.sqrt(dominantCount / Math.max(1, data.words)), theme)
                        : lexicalColorMode === "identity"
                            ? getIdentityColor(dominantRoot, theme)
                            : SURAH_NAMES[id]?.revelationPlace === "madinah" ? "var(--viz-cat-madani)" : "var(--viz-cat-makki)",
                firstTokenId: data.firstRootTokenId ?? data.firstTokenId,
                rootCount: rootCounts.get(id) ?? 0,
            };
        });

        return {
            nodes, xScale, yScale, left, right, top, bottom, compact,
            xTicks: compact ? [1, 30, 60, 90, 114] : [1, 20, 40, 60, 80, 100, 114],
            yTicks: yScale.ticks(5).filter((tick) => tick > 0),
        };
    }, [area, highlightRoot, lexicalColorMode, locale, surahs, theme]);

    const { nodes, xScale, yScale, left, right, top, bottom, xTicks, yTicks } = layout;
    const rootTotal = nodes.reduce((sum, node) => sum + node.rootCount, 0);
    const rootSurahs = nodes.filter((node) => node.rootCount > 0).length;
    // A root that is absent here should not grey the whole chart out.
    const filtering = rootTotal > 0;
    const byRoot = useMemo(() => nodes.filter((node) => node.rootCount > 0).sort((a, b) => b.rootCount - a.rootCount), [nodes]);
    // Small discs are drawn last: a large one must not hide them.
    const drawn = useMemo(() => [...nodes].sort((a, b) => b.radius - a.radius || a.id - b.id), [nodes]);

    // The surahs that matter most (the longest, or the richest in the root) and
    // as many other names or counts as fit, in user units.
    const labels = useMemo(() => {
        const unit = 1 / zoomScale;
        const ranked = filtering ? byRoot : [...nodes].sort((a, b) => b.tokenCount - a.tokenCount);
        const longest = ranked.slice(0, NAMED_SURAHS).sort((a, b) => a.y - b.y);
        const rows = spreadDown(longest.map((node) => node.y), (LABEL_PX + 4) * unit);
        // Neighbouring names share one left edge past all their dots: a name
        // beside its own dot alone would read as belonging to the next one.
        const starts = longest.map((node) => node.x + node.radius + 26 * unit);
        let group: number[] = [];
        rows.forEach((y, i) => {
            const isApart = i > 0 && (y - rows[i - 1] > 2 * LABEL_PX * unit || Math.abs(starts[i] - starts[i - 1]) > NAME_COLUMN_PX * unit);
            if (isApart) group = [];
            group.push(i);
            const edge = Math.max(...group.map((j) => starts[j]));
            for (const j of group) starts[j] = edge;
        });
        const names = longest.map((node, i) => {
            const text = filtering && node.rootCount ? `${node.name} (${fmt(node.rootCount)})` : node.name;
            // Near the right edge the name turns to the dot's left.
            const width = estimateLabelWidth(text, LABEL_PX) * unit;
            const flipped = starts[i] + width > right;
            return { node, text, x: flipped ? node.x - node.radius - 26 * unit - width : starts[i], y: rows[i], width, flipped };
        });
        const nameBoxes: LabelBox[] = names.map(({ node, x, y, width }) => ({ id: `name-${node.id}`, x: x + width / 2, y, width, height: LABEL_PX * unit }));
        const named = new Set(longest.map((node) => node.id));
        const others = filtering
            ? byRoot.filter((node) => !named.has(node.id)).map((node) => ({ node, text: fmt(node.rootCount) }))
            : zoomScale >= NAME_ALL_FROM
                ? ranked.filter((node) => !named.has(node.id)).map((node) => ({ node, text: node.name }))
                : [];
        const placed = others.map(({ node, text }) => ({
            node,
            text,
            // The root's discs grow with the zoom, so more counts move inside.
            y: filtering && node.radius * zoomScale >= COUNT_INSIDE_FROM ? node.y : node.y - node.radius - 9 * unit,
        }));
        const fitted = fitLabels([
            ...nameBoxes,
            ...placed.map(({ node, text, y }) => ({
                id: String(node.id),
                x: node.x,
                y,
                width: estimateLabelWidth(text, LABEL_PX) * unit,
                height: LABEL_PX * unit,
            })),
        ]);
        return { names, counts: placed.filter(({ node }) => fitted.has(String(node.id))) };
    }, [byRoot, filtering, fmt, nodes, right, zoomScale]);

    const hovered = nodes.find((node) => node.id === hoveredSurah) ?? null;

    // Dots are small and crowded, so the nearest one answers rather than the
    // one exactly under the pointer.
    const nearest = useCallback(
        (clientX: number, clientY: number): SurahNode | null => {
            const matrix = gRef.current?.getScreenCTM();
            if (!matrix) return null;
            const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
            let best: SurahNode | null = null;
            let bestDistance = Infinity;
            for (const node of nodes) {
                // Discs overlap, so the nearest centre in reach wins, not the
                // nearest edge: a large disc would swallow its neighbours.
                const distance = Math.hypot(node.x - point.x, node.y - point.y) * matrix.a;
                if (distance - node.radius * matrix.a > HIT_SLACK_PX) continue;
                if (distance < bestDistance) [best, bestDistance] = [node, distance];
            }
            return best;
        },
        [gRef, nodes]
    );

    const hover = useCallback(
        (node: SurahNode | null) => {
            if ((node?.id ?? null) === hoveredSurah) return;
            setHoveredSurah(node?.id ?? null);
            onTokenHover(node?.firstTokenId ?? null);
        },
        [hoveredSurah, onTokenHover]
    );

    const handleClick = (event: React.MouseEvent<SVGSVGElement>) => {
        const node = nearest(event.clientX, event.clientY);
        // A finger cannot hover, so its first tap names the surah and its
        // second opens it.
        const touch = (event.nativeEvent as PointerEvent).pointerType === "touch";
        if (!node || (touch && node.id !== hoveredSurah)) {
            hover(node);
            return;
        }
        onSurahSelect?.(node.id);
    };

    const labelFont = (px: number) => ({ fontSize: `calc(${px} * var(--label-unit, 1px))` });

    return (
        <section className="immersive-viz" data-theme={theme} style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden" }}>
            <div
                ref={containerRef}
                className="viz-container"
                style={{ width: "100%", height: "100%", position: "absolute", top: 0, left: 0 }}
            >
                <p className="viz-caption" style={{ top: area.y + (layout.compact ? 12 : 20), left: area.x + 12, width: Math.max(0, area.width - 24) }} data-testid="surah-distribution-caption">
                    {highlightRoot && nodes.length > 0
                        ? t("rootSummary", { root: `\u2068${highlightRoot}\u2069`, count: rootTotal, surahs: rootSurahs }) +
                          (byRoot.length > 1 && byRoot[0].rootCount > byRoot[1].rootCount
                              ? t("rootMost", { surah: `\u2068${byRoot[0].name}\u2069`, count: fmt(byRoot[0].rootCount) })
                              : "")
                        : t("caption")}
                </p>
                <svg
                    ref={svgRef}
                    // Not shown until measured: a stand-in size would blow the first frame up.
                    viewBox={area.boxWidth ? `0 0 ${area.boxWidth} ${area.boxHeight || 1}` : undefined}
                    visibility={area.boxWidth ? undefined : "hidden"}
                    className="surah-distribution-graph viz-canvas"
                    style={{ width: "100%", height: "100%", cursor: hovered ? "pointer" : "grab" }}
                    onPointerMove={(event) => {
                        if (event.pointerType !== "touch") hover(nearest(event.clientX, event.clientY));
                    }}
                    onPointerLeave={(event) => {
                        if (event.pointerType !== "touch") hover(null);
                    }}
                    onClick={handleClick}
                >
                    <g ref={gRef}>
                        <g className="axis-grid">
                            {yTicks.map((tick) => (
                                <line key={tick} x1={left} x2={right} y1={yScale(tick)} y2={yScale(tick)} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
                            ))}
                            <line x1={left} x2={right} y1={bottom} y2={bottom} stroke="var(--ink-muted)" vectorEffect="non-scaling-stroke" />
                        </g>
                        <g className="axes" fill="var(--ink-secondary)" style={labelFont(AXIS_PX)}>
                            {xTicks.map((tick) => (
                                <text key={tick} x={xScale(tick)} y={bottom + 18} textAnchor="middle">
                                    {fmt(tick)}
                                </text>
                            ))}
                            {yTicks.map((tick) => (
                                <text key={tick} x={left - 6} y={yScale(tick)} dy="0.35em" textAnchor="end" direction="ltr">
                                    {fmt(tick)}
                                </text>
                            ))}
                            <text x={(left + right) / 2} y={bottom + 38} textAnchor="middle">
                                {t("xAxis")}
                            </text>
                            <text x={left} y={top - 12} textAnchor={locale === "ar" ? "end" : "start"}>
                                {t("yAxis")}
                            </text>
                        </g>

                        {/* A stem down to the axis makes the height a length to compare. */}
                        <g className="surah-stems">
                            {nodes.map((node) => (
                                <line
                                    key={node.id}
                                    x1={node.x}
                                    x2={node.x}
                                    y1={node.y}
                                    y2={bottom}
                                    stroke={node.color}
                                    strokeWidth={hoveredSurah === node.id ? 2.5 : 1.25}
                                    opacity={hoveredSurah === node.id ? 0.9 : filtering ? (node.rootCount ? 0.26 : 0.1) : 0.34}
                                    vectorEffect="non-scaling-stroke"
                                />
                            ))}
                        </g>

                        <g className="surah-nodes">
                            {drawn.map((node) => (
                                <g
                                    key={node.id}
                                    className="surah-node-group"
                                    data-surah={node.id}
                                    data-root-count={node.rootCount}
                                    opacity={filtering && node.rootCount === 0 ? 0.45 : 1}
                                >
                                    <circle
                                        className="surah-dot"
                                        cx={node.x}
                                        cy={node.y}
                                        r={node.radius}
                                        fill={node.color}
                                        fillOpacity={node.rootCount > 0 ? 0.55 : 1}
                                        stroke={node.rootCount > 0 ? "var(--selection)" : "none"}
                                        strokeWidth={1.25}
                                        vectorEffect="non-scaling-stroke"
                                    />
                                </g>
                            ))}
                        </g>

                        <g className="surah-labels" style={labelFont(LABEL_PX)}>
                            {labels.names.map(({ node, text, x, y, width, flipped }) => (
                                <g key={node.id}>
                                    {/* Outlined, so a line stays visible where it crosses another dot. */}
                                    {["var(--bg-0)", "var(--ink-secondary)"].map((stroke, i) => (
                                        <path
                                            key={stroke}
                                            d={
                                                flipped
                                                    ? `M${node.x - node.radius - 3 / zoomScale},${node.y} L${x + width + 2 / zoomScale},${y}`
                                                    : `M${node.x + node.radius + 3 / zoomScale},${node.y} L${x - 4 / zoomScale},${y}`
                                            }
                                            stroke={stroke}
                                            strokeWidth={i === 0 ? 4 : 1.5}
                                            fill="none"
                                            vectorEffect="non-scaling-stroke"
                                        />
                                    ))}
                                    <text x={x} y={y} dy="0.35em" direction="ltr">
                                        {text}
                                    </text>
                                </g>
                            ))}
                            {labels.counts.map(({ node, text, y }) => (
                                <text key={node.id} className="surah-count" x={node.x} y={y} dy="0.35em" textAnchor="middle">
                                    {text}
                                </text>
                            ))}
                        </g>

                        {hovered && (
                            <circle cx={hovered.x} cy={hovered.y} r={hovered.radius + 5} fill="none" stroke="var(--ink)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
                        )}
                    </g>
                </svg>

                {hovered && <HoverCard node={hovered} gRef={gRef} area={area} zoomScale={zoomScale}>
                    <strong>{fmt(hovered.id)}. {hovered.name}</strong>
                    <span>{t("wordsAndAyahs", { words: hovered.tokenCount, ayahs: hovered.ayahCount })}</span>
                    {highlightRoot && <span>{t("rootHere", { root: highlightRoot, count: hovered.rootCount })}</span>}
                </HoverCard>}
            </div>

            {portalTarget && createPortal(
                <div className={`viz-left-stack ${!isLeftSidebarOpen ? 'collapsed' : ''}`}>
                    <div className="viz-left-panel viz-zoom-panel">
                        <span className="eyebrow" style={{ fontSize: "0.7em" }}>{ts("zoom")}</span>
                        <div className="viz-zoom-row">
                            <button type="button" className="viz-zoom-reset-btn" onClick={resetZoom}>
                                {ts("focus")}
                            </button>
                        </div>
                    </div>

                    <div className="viz-legend" style={{ marginTop: 'auto' }}>
                        <div style={{ display: 'flex', alignItems: 'center', marginBottom: '8px', justifyContent: 'space-between', width: '100%' }}>
                            <span className="eyebrow" style={{ fontSize: '0.7em' }}>{ts("legend")}</span>
                            <HelpIcon onClick={() => setShowHelp(true)} />
                        </div>
                        {lexicalColorMode === "theme" ? (
                            <>
                                <LegendDot color="var(--viz-cat-makki)" label={ts("makki")} />
                                <LegendDot color="var(--viz-cat-madani)" label={ts("madani")} />
                            </>
                        ) : lexicalColorMode === "frequency" ? (
                            <>
                                <LegendDot color={getFrequencyColor(0.2, theme)} label={ts("lowerRootFrequency")} />
                                <LegendDot color={getFrequencyColor(0.9, theme)} label={ts("higherRootFrequency")} />
                            </>
                        ) : (
                            <LegendDot color={getIdentityColor("surah-identity", theme)} label={ts("dominantRootIdentity")} />
                        )}
                        {highlightRoot && (
                            <div className="viz-legend-item">
                                <div className="viz-legend-dot" style={{ width: 12, height: 12, border: "1.5px solid var(--selection)" }} />
                                <span>{t("selectedRoot", { root: highlightRoot })}</span>
                            </div>
                        )}
                        {/* Encoding notes, not categories, so no swatch dot. */}
                        <p className="viz-legend-note">{t(filtering ? "sizeRoot" : "sizeAyahs")}</p>
                        <p className="viz-legend-note">{t("heightWords")}</p>
                    </div>
                </div>,
                portalTarget
            )}

            <VizExplainerDialog
                isOpen={showHelp}
                onClose={() => setShowHelp(false)}
                content={{
                    title: t("Help.title"),
                    description: t("Help.description"),
                    sections: [
                        { label: t("Help.yAxisLabel"), text: t("Help.yAxisText") },
                        { label: t("Help.xAxisLabel"), text: t("Help.xAxisText") },
                        { label: t("Help.highlightsLabel"), text: t("Help.highlightsText") },
                    ]
                }}
                theme={theme}
            />

            <style jsx global>{`
                .surah-labels text {
                    fill: var(--ink);
                    font-weight: 600;
                    paint-order: stroke;
                    stroke: var(--bg-0);
                    stroke-width: 3px;
                    stroke-linejoin: round;
                    vector-effect: non-scaling-stroke;
                    pointer-events: none;
                }
                .surah-hover-card {
                    position: absolute;
                    z-index: 3;
                    display: grid;
                    gap: 2px;
                    padding: 8px 12px;
                    border: 1px solid var(--line);
                    border-radius: 10px;
                    background: var(--bg-1);
                    color: var(--ink);
                    font-size: 0.8rem;
                    white-space: nowrap;
                    pointer-events: none;
                }
                .surah-hover-card span {
                    color: var(--ink-secondary);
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

interface HoverCardProps {
    node: SurahNode;
    gRef: React.RefObject<SVGGElement | null>;
    area: VisibleArea;
    /** Re-places the card when a zoom ends under a resting pointer. */
    zoomScale: number;
    children: React.ReactNode;
}

/** Details of the hovered surah, kept beside its dot and inside the free canvas. */
function HoverCard({ node, gRef, area, children }: HoverCardProps) {
    const [size, setSize] = useState({ width: 0, height: 0 });
    const measure = useCallback((el: HTMLDivElement | null) => {
        if (el) setSize({ width: el.offsetWidth, height: el.offsetHeight });
    }, []);
    const matrix = gRef.current?.getCTM();
    const point = new DOMPoint(node.x, node.y).matrixTransform(matrix ?? undefined);
    const x = Math.min(Math.max(point.x - size.width / 2, area.x + 4), area.x + area.width - size.width - 4);
    const above = point.y - size.height - node.radius * (matrix?.a ?? 1) - 12;
    return (
        <div
            ref={measure}
            key={node.id}
            className="surah-hover-card"
            role="status"
            style={{ left: x, top: above > area.y + TOP_ROW_SPACE ? above : point.y + node.radius * (matrix?.a ?? 1) + 12, visibility: size.width ? "visible" : "hidden" }}
        >
            {children}
        </div>
    );
}
