"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { isolate } from "@/components/rijal/NarratorSearch";
import { useZoom } from "@/lib/hooks/useZoom";
import {
  CARD_H, CARD_W, columnX, fitText, layoutEgo, nextStop, outwardSide,
  type Arrow, type Dir, type EgoGraph, type GraphNode, type PlacedCard, type PlacedMore,
} from "@/lib/rijal/layout";
import type { Card, Id, Scheme, Side } from "@/lib/rijal/types";

export interface NarratorViewProps {
  center: Card;
  graph: EgoGraph;
  scheme: Scheme | null;
  onRecenter: (id: Id) => void;
  onToggle: (node: GraphNode) => void;
  onDetails: (id: Id) => void;
  onMore: (parentId: Id, side: Side) => void;
  /** The centre a person has just asked for; see useCenterChange. */
  focusCenter: RefObject<Id | null>;
}

/**
 * Moves focus to the new centre, whose old card may be gone. That covers a choice
 * made before this view existed (`asked`) and Back or Forward, which only show up
 * as a different centre. A page load leaves focus alone.
 */
export function useCenterChange(centerId: Id, asked: RefObject<Id | null>, focus: () => void) {
  const shown = useRef(centerId);
  const focusRef = useRef(focus);
  useEffect(() => {
    focusRef.current = focus;
  });
  useEffect(() => {
    if (asked.current !== centerId && shown.current === centerId) return;
    asked.current = null;
    shown.current = centerId;
    focusRef.current();
  }, [centerId, asked]);
}

const HALF_W = CARD_W / 2;
const HALF_H = CARD_H / 2;
const FIT_PADDING = 0.92;
/** Below this the names are too small to read, so the first view pans instead of shrinking. */
const MIN_READABLE = 0.7;
const FAR = 0.6;
const ARROWS = new Set<string>(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

const cardKey = (id: Id) => `card:${id}`;

export default function NarratorMap({
  center, graph, scheme, dir, onRecenter, onToggle, onDetails, onMore, focusCenter,
}: NarratorViewProps & { dir: Dir }) {
  const t = useTranslations("Rijal");
  const keysId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const camera = useRef({ k: 1, x: 0, y: 0 });
  const [isFar, setIsFar] = useState(false);
  const { svgRef, gRef, zoomBy, fitBounds } = useZoom<SVGSVGElement>({
    minScale: 0.4,
    maxScale: 2.5,
    doubleClickZoom: false,
    onZoom: (transform) => {
      camera.current = transform;
      setIsFar(transform.k < FAR);
    },
  });

  const layout = useMemo(() => layoutEgo(graph, dir, scheme?.id), [graph, dir, scheme]);
  const stops = useMemo(
    () => [
      ...layout.cards.map((c) => ({ key: cardKey(c.card.id), x: c.x, y: c.y })),
      ...layout.more.map((m) => ({ key: m.key, x: m.x, y: m.y })),
    ],
    [layout],
  );
  const [stop, setStop] = useState(cardKey(center.id));
  // The remembered stop can leave the map when a branch is closed.
  const tabStop = stops.some((s) => s.key === stop) ? stop : cardKey(center.id);

  const elementOf = useCallback(
    (key: string) => gRef.current?.querySelector<SVGGElement>(`[data-stop="${CSS.escape(key)}"]`) ?? null,
    [gRef],
  );

  /** Pan, without changing the zoom, until this part of the map is on screen. */
  const reveal = useCallback((x0: number, x1: number, y: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const { k, x: tx, y: ty } = camera.current;
    const inside =
      Math.min(x0, x1) * k + tx > 0 && Math.max(x0, x1) * k + tx < svg.clientWidth &&
      (y - HALF_H) * k + ty > 0 && (y + HALF_H) * k + ty < svg.clientHeight;
    if (inside) return;
    // fitBounds picks the scale from the box, so a box of the current view size keeps it.
    const width = (svg.clientWidth * FIT_PADDING) / k;
    const height = (svg.clientHeight * FIT_PADDING) / k;
    fitBounds({ x: (x0 + x1) / 2 - width / 2, y: y - height / 2, width, height }, { padding: FIT_PADDING, duration: 250 });
  }, [fitBounds, svgRef]);

  const core = useRef(layout.core);
  useEffect(() => {
    core.current = layout.core;
  }, [layout]);
  const fit = useCallback((duration: number) => {
    const svg = svgRef.current;
    if (!svg?.clientWidth) return;
    const box = core.current;
    const width = Math.min(box.width, (svg.clientWidth * FIT_PADDING) / MIN_READABLE);
    const height = Math.min(box.height, (svg.clientHeight * FIT_PADDING) / MIN_READABLE);
    fitBounds({ x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height }, { padding: FIT_PADDING, duration });
  }, [fitBounds, svgRef]);

  const fitted = useRef(false);
  useEffect(() => {
    fit(fitted.current ? 350 : 0);
    fitted.current = true;
  }, [fit, center.id, scheme]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    let width = wrap.clientWidth;
    const observer = new ResizeObserver(() => {
      if (wrap.clientWidth === width) return;
      width = wrap.clientWidth;
      fit(0);
    });
    observer.observe(wrap);
    // The map sits in a scrolling page. A plain wheel must scroll the page past
    // it, so only Ctrl or Command with the wheel (and pinch) reaches the zoom.
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) event.stopPropagation();
    };
    wrap.addEventListener("wheel", onWheel, { capture: true, passive: true });
    return () => {
      observer.disconnect();
      wrap.removeEventListener("wheel", onWheel, { capture: true });
    };
  }, [fit]);

  useCenterChange(center.id, focusCenter, () => {
    setStop(cardKey(center.id));
    elementOf(cardKey(center.id))?.focus({ preventScroll: true });
  });

  // A branch opens one column further out, often off screen.
  const openCount = useRef(graph.expansions.length);
  useEffect(() => {
    const opened = graph.expansions.length > openCount.current ? graph.expansions.at(-1) : undefined;
    openCount.current = graph.expansions.length;
    const parent = opened && layout.cards.find((c) => c.card.id === opened.parentId);
    if (!parent || parent.step === 0) return;
    const outer = columnX(opened.side, parent.step + 1, dir);
    reveal(parent.x - Math.sign(outer) * HALF_W, outer + Math.sign(outer) * HALF_W, parent.y);
  }, [graph, layout, dir, reveal]);

  const move = (event: KeyboardEvent, from: { x: number; y: number }) => {
    if (!ARROWS.has(event.key)) return false;
    event.preventDefault();
    const target = nextStop(stops, stops.find((s) => s.x === from.x && s.y === from.y)!, event.key as Arrow);
    if (target) {
      setStop(target.key);
      elementOf(target.key)?.focus({ preventScroll: true });
      reveal(target.x - HALF_W, target.x + HALF_W, target.y);
    }
    return true;
  };

  const isOpen = (node: GraphNode) => node.step > 0 && graph.expansions.some((e) => e.parentId === node.card.id);

  const onCardKey = (event: KeyboardEvent, placed: PlacedCard) => {
    if (event.ctrlKey || event.metaKey || event.altKey || move(event, placed)) return;
    // `code` as well: on an Arabic keyboard the D key types ي.
    if (event.key === "Enter") onRecenter(placed.card.id);
    else if (event.key === " ") onToggle(placed);
    else if (event.key === "d" || event.key === "D" || event.code === "KeyD") onDetails(placed.card.id);
    else return;
    event.preventDefault();
  };

  const onMoreKey = (event: KeyboardEvent, placed: PlacedMore) => {
    if (move(event, placed) || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    onMore(placed.parentId, placed.side);
  };

  const subtitle = (card: Card) =>
    card.id === center.id
      ? [...(card.opinionCount === null ? [] : [t("card.opinions", { count: card.opinionCount })]), ...(card.opinionCount !== 0 ? [t("card.critics", { count: card.criticCount })] : [])].join(" · ")
      : card.death.length
        ? t("card.death", { value: card.death.map(isolate).join(t("listJoin")) })
        : card.tabaqat.map((x) => isolate(x.raw)).join(t("listJoin"));

  const accessibleName = (node: PlacedCard) => {
    const { card, step, side } = node;
    return [
      card.display,
      side ? t(side === "teachers" ? "card.teacherOf" : "card.studentOf", { step }) : t("card.center"),
      t("card.teachers", { count: card.teacherCount }),
      t("card.students", { count: card.studentCount }),
      ...(card.homonymCount ? [t("card.homonyms", { count: card.homonymCount })] : []),
      ...(outwardSide(node) ? [t(isOpen(node) ? "map.collapsible" : "map.expandable")] : []),
    ].join(t("listJoin"));
  };

  // The SVG itself is ltr so x grows to the right; each text sets its own direction.
  const textStart = dir === "rtl" ? 1 : -1;

  const renderCard = (placed: PlacedCard) => {
    const { card, side, x, y } = placed;
    const outward = outwardSide(placed);
    const open = isOpen(placed);
    const outer = x === 0 ? textStart * -1 : Math.sign(x);
    const line2 = subtitle(card);
    // The details button takes the outer end; text keeps clear of it on whichever side that is.
    const startPad = outer === textStart ? 40 : 12;
    const room = CARD_W - 52;
    const textX = textStart * (HALF_W - startPad);
    const isArabic = /[\u0600-\u06ff]/.test(card.display);
    return (
      <g
        key={card.id}
        data-stop={cardKey(card.id)}
        className={`rj-card${side ? "" : " is-center"}`}
        transform={`translate(${x},${y})`}
        role="button"
        tabIndex={tabStop === cardKey(card.id) ? 0 : -1}
        aria-label={accessibleName(placed)}
        aria-expanded={outward ? open : undefined}
        onClick={() => (side ? onRecenter(card.id) : onDetails(card.id))}
        onFocus={() => setStop(cardKey(card.id))}
        onKeyDown={(event) => onCardKey(event, placed)}
      >
        <title>{card.display}</title>
        <rect className="rj-card-box" x={-HALF_W} y={-HALF_H} width={CARD_W} height={CARD_H} rx={10} />
        <text
          className="rj-card-name"
          x={textX}
          y={line2 ? -6 : 6}
          direction={isArabic ? "rtl" : "ltr"}
          textAnchor={isArabic === (dir === "rtl") ? "start" : "end"}
        >
          {fitText(card.display, 17, room)}
        </text>
        {line2 && (
          <text className="rj-card-sub" x={textX} y={17} direction={dir} textAnchor="start">
            {/* Set at 12px; the estimate runs wide for this face, so it is given less. */}
            {fitText(line2, 10.5, room)}
          </text>
        )}
        {/* For a pointer. The keyboard has D and Space on the card itself. */}
        <g
          className="rj-card-tool"
          aria-hidden="true"
          transform={`translate(${outer * (HALF_W - 24)},0)`}
          onClick={(event) => {
            event.stopPropagation();
            onDetails(card.id);
          }}
        >
          <title>{t("map.details", { name: card.display })}</title>
          <circle r={12} />
          <text textAnchor="middle" y={4.5} direction="ltr">i</text>
        </g>
        {outward && (
          <g
            className="rj-card-tool is-expand"
            aria-hidden="true"
            transform={`translate(${outer * (HALF_W + 4)},0)`}
            onClick={(event) => {
              event.stopPropagation();
              onToggle(placed);
            }}
          >
            <title>{t(open ? "map.collapse" : outward === "teachers" ? "map.expandTeachers" : "map.expandStudents", { name: card.display })}</title>
            <circle r={12} />
            <path d={open ? "M-5,0H5" : "M-5,0H5M0,-5V5"} />
          </g>
        )}
      </g>
    );
  };

  const placedAt = [...layout.cards, ...layout.more, ...layout.headers];

  return (
    <div className="rj-map" ref={wrapRef}>
      <svg
        ref={svgRef}
        className={isFar ? "is-far" : undefined}
        role="group"
        aria-label={t("map.label", { name: center.display })}
        aria-describedby={keysId}
      >
        <g ref={gRef}>
          <g aria-hidden="true">
            {layout.edges.map((edge) => <path key={edge.key} className={edge.weak ? "rj-edge is-weak" : "rj-edge"} d={edge.d} />)}
            {(["teachers", "students"] as const).map((side) => {
              const x = columnX(side, 1, dir);
              const ys = placedAt.filter((p) => p.x === x).map((p) => p.y);
              const count = side === "teachers" ? center.teacherCount : center.studentCount;
              return (
                <text key={side} className="rj-side" x={x} y={ys.length ? Math.min(...ys) - HALF_H - 14 : 5} textAnchor="middle" direction={dir}>
                  {ys.length ? t(`side.${side}`) : t(`card.${side}`, { count })}
                </text>
              );
            })}
            {layout.headers.map((header) => (
              <text key={header.key} className="rj-band" x={header.x + textStart * HALF_W} y={header.y + 7} direction={dir} textAnchor="start">
                {header.ordinal === null
                  ? t("view.noClass")
                  : scheme?.classes.find((c) => c.ordinal === header.ordinal)?.label ?? header.ordinal}
              </text>
            ))}
          </g>
          {layout.cards.map(renderCard)}
          {layout.more.map((placed) => {
            const more = t("map.more", { count: placed.remaining });
            return (
              <g
                key={placed.key}
                data-stop={placed.key}
                className="rj-more"
                transform={`translate(${placed.x},${placed.y})`}
                role="button"
                tabIndex={tabStop === placed.key ? 0 : -1}
                aria-label={t("map.moreLabel", {
                  more, side: t(`side.${placed.side}`), name: graph.nodes.get(placed.parentId)!.card.display,
                })}
                onClick={() => onMore(placed.parentId, placed.side)}
                onFocus={() => setStop(placed.key)}
                onKeyDown={(event) => onMoreKey(event, placed)}
              >
                <rect x={-HALF_W} y={-17} width={CARD_W} height={34} rx={17} />
                <text textAnchor="middle" y={5} direction={dir}>{more}</text>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="rj-zoom">
        <button type="button" aria-label={t("map.zoomIn")} title={t("map.zoomIn")} onClick={() => zoomBy(1.3)}>+</button>
        <button type="button" aria-label={t("map.zoomOut")} title={t("map.zoomOut")} onClick={() => zoomBy(1 / 1.3)}>−</button>
        <button type="button" aria-label={t("map.fit")} title={t("map.fit")} onClick={() => fit(350)}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" /></svg>
        </button>
      </div>
      <p className="rj-note rj-keys" id={keysId}>{t("map.keys")}</p>
    </div>
  );
}

