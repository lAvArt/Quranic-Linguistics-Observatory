import * as d3 from "@/lib/viz/d3";
import { motionSafeDuration } from "@/lib/viz/motionPrefs";

export interface ViewBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface FitOptions {
  padding?: number;
  duration?: number;
  minScale?: number;
  maxScale?: number;
}

/** The rail of the site's places (components/shell/AppShell.tsx, `.viz-dock`),
 *  fixed to the start edge on a desktop. On a phone it is `display: contents`
 *  and has no box. */
const DOCK_SELECTOR = ".viz-dock";

/** The view's own panel (`.viz-sidebar-stack`) while its options are open: a
 *  column beside the rail on a desktop, a sheet on a phone, and the whole
 *  panel in an embed. Closed, it lets the picture through and takes nothing. */
const FLOATING_PANEL_SELECTOR = '.viz-sidebar-stack[data-open="true"]';

/** The legend strip and the zoom, which a desktop lays along the bottom of the
 *  view. They count only where they are fixed there: in a phone's sheet they
 *  are ordinary content. */
const BOTTOM_STRIP_SELECTORS = [".viz-sidebar-stack .viz-legend", ".viz-sidebar-stack .viz-zoom-panel"];

/** Class name of the right-edge contextual drawer (see
 *  components/shell/ContextDrawer.tsx, `.context-drawer`) — an inline
 *  occluder on the OPPOSITE edge from the dock/floating-panel pair above:
 *  it docks via `inset-inline-end`, so screen-right in LTR / screen-left in
 *  RTL. Measured independently rather than folded into the same
 *  "whichever is present" pair, because a dock AND the drawer can both be
 *  open at once (e.g. a root deep link opens the drawer while the dock
 *  stays put), occluding opposite edges simultaneously. */
const DRAWER_SELECTOR = ".context-drawer";

/** Class name of the floating breadcrumb/status pill (see
 *  components/shell/StatusBar.tsx, `.status-bar`) — always centred at the
 *  TOP of the canvas, so unlike the inline pair above it occludes a
 *  horizontal band measured from the SVG's own top edge rather than either
 *  inline edge. */
const STATUS_BAR_SELECTOR = ".status-bar";

/** The site's tab bar on phones (components/shell/BottomTabBar.tsx), shown
 *  exactly where the graph toolbar is hidden, so the two are combined with
 *  `Math.max` rather than summed. */
const TAB_BAR_SELECTOR = ".bottom-tab-bar";

/** Horizontal inline occlusion (dock + drawer combined, see
 *  `getInlineOcclusionInset`) never eats more than this fraction of the
 *  canvas width — keeps at least 40% free even with both open at once on a
 *  narrow viewport, instead of an extreme, unusable squeeze. Matches the
 *  ratio the original single-panel clamp used. */
const MAX_INLINE_INSET_FRACTION = 0.6;

/** Vertical edge occlusion (status pill + toolbar combined, see
 *  `getVerticalOcclusionInset`) never eats more than this fraction of the
 *  canvas height — keeps at least 55% free between them. */
const MAX_VERTICAL_INSET_FRACTION = 0.45;

/** First element matching `selector` that actually occupies space on
 *  screen. Elements that are absent, `display: none`/zero-size, or
 *  `display: contents` (no box of its own — e.g. the mobile `.viz-dock`)
 *  all report a zero-size `getBoundingClientRect()` and none of them should
 *  count as an occluding panel. */
function getOccludingElement(selector: string): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? el : null;
}

interface ElementOverlap {
  /** The occluding element's own on-screen rect (not clipped to the SVG). */
  rect: DOMRect;
  /** Overlap with the SVG's on-screen rect, in CSS pixels, per axis. */
  overlapX: number;
  overlapY: number;
}

/** An occluding element's own on-screen rect, plus how much of it overlaps
 *  the SVG's own on-screen rect (in CSS pixels, per axis) — the shared
 *  arithmetic behind every occlusion measurement below. `null` when the two
 *  don't overlap at all: an absent element, or one that's off-screen (e.g.
 *  collapsed/closed via a CSS transform), contributes no occlusion. */
function getElementOverlap(el: HTMLElement | null, svgRect: DOMRect): ElementOverlap | null {
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  const overlapX = Math.min(rect.right, svgRect.right) - Math.max(rect.left, svgRect.left);
  const overlapY = Math.min(rect.bottom, svgRect.bottom) - Math.max(rect.top, svgRect.top);
  if (overlapX <= 0 || overlapY <= 0) return null;
  return { rect, overlapX, overlapY };
}

/** Turn one panel's overlap into a `start`/`end` inline inset, deciding
 *  which side from the panel's on-screen position relative to the viewport
 *  centre rather than `dir`/locale — side-agnostic on purpose, since a panel
 *  can dock via `inset-inline-start` OR `inset-inline-end`, either of which
 *  flips visual side under RTL. Shared by every inline (left/right) occluder
 *  below. Measured to the panel's inner edge: panels float a few pixels off
 *  the canvas edge, and their width alone would leave that gap uncounted. */
function sideInsetFromOverlap(overlap: ElementOverlap, svgRect: DOMRect, pxToUser: number): { start: number; end: number } {
  const viewportCenter = window.innerWidth / 2;
  const panelCenter = overlap.rect.left + overlap.rect.width / 2;
  return panelCenter < viewportCenter
    ? { start: (overlap.rect.right - svgRect.left) * pxToUser, end: 0 } // occluder sits on the screen-left edge
    : { start: 0, end: (svgRect.right - overlap.rect.left) * pxToUser }; // occluder sits on the screen-right edge (RTL)
}

/**
 * How much of the SVG's own on-screen width is covered by the two inline
 * (left/right) occluders — the left dock/legend stack and the right context
 * drawer — expressed in the SVG's user-space units (the same space `bounds`
 * is in) and split into a `start` (screen-left) and `end` (screen-right)
 * inset so a caller can shrink the "visible" width from whichever side(s)
 * are occluded. Both are measured and summed independently: unlike the
 * dock/floating-panel pair (only one of which is EVER mounted at once), the
 * dock and the drawer are two separate panels that can both be open at the
 * same time, occluding opposite edges simultaneously.
 *
 * The drawer only counts while it's actually acting as a side column (its
 * on-screen box covers more of the SVG's height than its width) — below its
 * own ~980px breakpoint it becomes a full-width BOTTOM sheet instead (see
 * ContextDrawer's mobile stylesheet), and treating that shape as an inline
 * inset would claim most of the canvas width for a panel that's really
 * occluding the bottom edge, not either side. A closed drawer (translated
 * fully off-screen on both breakpoints) already reports no overlap with the
 * SVG via `getElementOverlap`, so "closed" falls out of this for free.
 *
 * Returns zero on a given side when nothing occludes it there — every
 * candidate absent, hidden (zero-size), collapsed/closed off-screen, or
 * simply not overlapping this particular SVG (e.g. an embed rendered
 * without the app shell).
 */
function getInlineOcclusionInset(svg: Element, vw: number): { start: number; end: number } {
  const svgRect = svg.getBoundingClientRect();
  if (svgRect.width <= 0 || svgRect.height <= 0) return { start: 0, end: 0 };
  const pxToUser = vw / svgRect.width;

  // A panel spanning most of the canvas is a phone's overlay sheet, not a side
  // column: fitting beside it squeezed the graph into the sliver next to it
  // (the rings' centre jumped to x≈78 on a 390px screen) and, since the sheet
  // unmounts without a transition, the graph could stay squeezed after it closed.
  const column = (selector: string) => {
    const overlap = getElementOverlap(getOccludingElement(selector), svgRect);
    return overlap && overlap.overlapX / svgRect.width < 0.6 ? sideInsetFromOverlap(overlap, svgRect, pxToUser) : { start: 0, end: 0 };
  };
  // The rail and the open options stand on the same side, one beside the
  // other: the farther inner edge is what the picture has to clear.
  const rail = column(DOCK_SELECTOR);
  const options = column(FLOATING_PANEL_SELECTOR);
  const dockInset = { start: Math.max(rail.start, options.start), end: Math.max(rail.end, options.end) };

  const drawerOverlap = getElementOverlap(getOccludingElement(DRAWER_SELECTOR), svgRect);
  const drawerInset =
    drawerOverlap && drawerOverlap.overlapX / svgRect.width < drawerOverlap.overlapY / svgRect.height
      ? sideInsetFromOverlap(drawerOverlap, svgRect, pxToUser) // taller than wide → a side column
      : { start: 0, end: 0 }; // wider than tall → the mobile bottom sheet, not a side column

  return { start: dockInset.start + drawerInset.start, end: dockInset.end + drawerInset.end };
}

/**
 * How much of the SVG's own on-screen height is covered by the two
 * edge-docked (top/bottom) occluders — the status/breadcrumb pill and the
 * legend strip with the zoom — expressed in the SVG's user-space units and
 * split into a `top` and `bottom` inset. Unlike the inline pair above,
 * neither of these ever changes which edge it docks to (both are always
 * centred horizontally, one pinned top, one pinned bottom), so there's no
 * side to "decide" — the inset is simply the band from the SVG's own edge
 * to the occluder's near edge.
 */
function getVerticalOcclusionInset(svg: Element, vh: number): { top: number; bottom: number } {
  const svgRect = svg.getBoundingClientRect();
  if (svgRect.width <= 0 || svgRect.height <= 0) return { top: 0, bottom: 0 };
  const pxToUser = vh / svgRect.height;

  const statusOverlap = getElementOverlap(getOccludingElement(STATUS_BAR_SELECTOR), svgRect);
  // On a phone the reader keeps this bar at its foot, above the tabs: there it takes room from below.
  const statusAtFoot = !!statusOverlap && statusOverlap.rect.top > svgRect.top + svgRect.height / 2;
  const top = statusOverlap && !statusAtFoot ? Math.max(0, statusOverlap.rect.bottom - svgRect.top) * pxToUser : 0;

  let stripBottom = statusOverlap && statusAtFoot ? (svgRect.bottom - statusOverlap.rect.top) * pxToUser : 0;
  for (const selector of BOTTOM_STRIP_SELECTORS) {
    const el = getOccludingElement(selector);
    if (!el || getComputedStyle(el).position !== "fixed") continue;
    const overlap = getElementOverlap(el, svgRect);
    if (overlap) stripBottom = Math.max(stripBottom, (svgRect.bottom - overlap.rect.top) * pxToUser);
  }

  const tabBarOverlap = getElementOverlap(getOccludingElement(TAB_BAR_SELECTOR), svgRect);
  const tabBarBottom = tabBarOverlap
    ? Math.max(0, svgRect.bottom - tabBarOverlap.rect.top) * pxToUser
    : 0;

  const bottom = Math.max(stripBottom, tabBarBottom);

  return { top, bottom };
}

/**
 * Scale a pair of opposite-edge insets down (preserving their ratio) so
 * their sum never exceeds `maxTotal` — the two-sided generalisation of a
 * simple `Math.min(inset, cap)` clamp. Needed now that opposite edges can
 * each be occluded by a DIFFERENT piece of chrome at once (the left dock and
 * the right drawer; the top status pill and the bottom toolbar), so a
 * single-sided clamp alone could no longer guarantee any free space left in
 * between. Reduces to the original single-sided clamp whenever only one side
 * of the pair is non-zero.
 */
function clampInsetPair(a: number, b: number, maxTotal: number): { a: number; b: number } {
  const total = a + b;
  if (total <= maxTotal || total <= 0) return { a, b };
  const scale = maxTotal / total;
  return { a: a * scale, b: b * scale };
}

/**
 * Raw inline occlusion inset (see `getInlineOcclusionInset`), clamped so the
 * free band between the dock and the drawer can never collapse below 40% of
 * `vw` (see `MAX_INLINE_INSET_FRACTION`) — on a narrow viewport with both
 * pinned open, that keeps whatever consults this landing a legible (if
 * tighter) result instead of an extreme, unusable squeeze.
 *
 * Exported separately from `fitBoundsToView` so call sites that position
 * content WITHOUT going through a zoom-to-fit — e.g. a fixed-scale initial
 * centering that only translates, never scales, like
 * AyahDependencyGraph's default tree layout — can still steer clear of the
 * floating chrome using the exact same measurement + clamp `fitBoundsToView`
 * itself relies on.
 */
/**
 * The part of an element's own box that shell chrome does not cover, in CSS
 * pixels relative to that element — the dock, the context drawer, the status
 * pill and the graph toolbar, measured and clamped exactly as fitGraphToView
 * does. The canvas counterpart of that function, for modes that draw to a
 * <canvas> instead of a zoomable SVG and so have no viewBox to fit.
 */
export function getVisibleArea(el: Element): { x: number; y: number; width: number; height: number } {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0, width: rect.width, height: rect.height };
  const inline = getInlineOcclusionInset(el, rect.width);
  const vertical = getVerticalOcclusionInset(el, rect.height);
  const h = clampInsetPair(inline.start, inline.end, rect.width * MAX_INLINE_INSET_FRACTION);
  const v = clampInsetPair(vertical.top, vertical.bottom, rect.height * MAX_VERTICAL_INSET_FRACTION);
  return { x: h.a, y: v.a, width: rect.width - h.a - h.b, height: rect.height - v.a - v.b };
}

/**
 * Calls back when the shell opens or closes the view's options or the details
 * (AppShell's `data-dock` / `data-drawer`), now and once the layout has
 * followed. The options appear without a transition, so nothing else says so.
 */
export function watchShellPanels(onChange: () => void): () => void {
  const shell = document.querySelector(".immersive-dashboard");
  if (!shell || typeof MutationObserver === "undefined") return () => {};
  let frame = 0;
  const observer = new MutationObserver(() => {
    onChange();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(onChange);
  });
  observer.observe(shell, { attributes: true, attributeFilter: ["data-dock", "data-drawer"] });
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}

export function getPanelAdjustedWidth(
  svg: SVGSVGElement | null,
  vw: number
): { insetStart: number; insetEnd: number; availableWidth: number } {
  if (!svg || !vw) return { insetStart: 0, insetEnd: 0, availableWidth: vw };
  const rawInset = getInlineOcclusionInset(svg, vw);
  const { a: insetStart, b: insetEnd } = clampInsetPair(rawInset.start, rawInset.end, vw * MAX_INLINE_INSET_FRACTION);
  return { insetStart, insetEnd, availableWidth: vw - insetStart - insetEnd };
}

/**
 * Frame an explicit region (in the graph's own user-space coordinates) within
 * an SVG's viewport, centring it with a little breathing room instead of
 * resetting to the identity transform.
 *
 * This is the primitive `fitGraphToView` builds on: that function always
 * measures the *entire* rendered graph via `getBBox()`, while this one lets a
 * caller pass a specific region to frame instead — e.g. just the content
 * relevant to an initial deep-linked focus, so some unrelated far-flung part
 * of the graph can't drag the shot wide and leave the interesting bit cropped.
 */
export function fitBoundsToView(
  svg: SVGSVGElement | null,
  bounds: ViewBounds | null | undefined,
  // d3's ZoomBehavior is generic over the element type; callers pass their own.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  zoom: d3.ZoomBehavior<any, unknown> | null | undefined,
  opts: FitOptions = {}
): void {
  const { padding = 0.88, minScale = 0.1, maxScale = 8 } = opts;
  // Reduced motion wins even over an explicit caller duration — callers pass
  // *intent* ("animated glide"), but the user preference decides whether that
  // intent renders as a glide or an instant jump. Non-reduced behavior is
  // unchanged (motionSafeDuration is the identity there).
  const duration = motionSafeDuration(opts.duration ?? 750);
  if (!svg || !zoom || !bounds || bounds.width === 0 || bounds.height === 0) return;

  // Prefer the SVG's user-space viewBox; fall back to its pixel size (assume 1:1).
  const vb = svg.viewBox?.baseVal;
  const vw = vb && vb.width ? vb.width : svg.clientWidth;
  const vh = vb && vb.height ? vb.height : svg.clientHeight;
  if (!vw || !vh) return;
  // The viewBox ORIGIN, which is not always 0,0. Every viz here draws with a
  // top-left origin except the corpus structure map, which centres its own
  // coordinate system ("-r -r 2r 2r") so polar geometry can be written around
  // 0,0. `bounds` and `getBBox()` are in that same user space, and the
  // translate computed below has to land the framed centre at a user-space
  // coordinate — so the target point must be measured FROM the viewBox origin,
  // not from zero. Omitting these shifted that map's every fit by `r`, which
  // pushed the graph almost entirely off-screen. A no-op for the 0,0 cases.
  const vbx = vb && vb.width ? vb.x : 0;
  const vby = vb && vb.height ? vb.y : 0;

  // Floating chrome sits ON TOP of the canvas (fixed, docked to an edge), not
  // beside it — a fit centred on the FULL canvas can seat content half-hidden
  // underneath it. Frame within whatever rectangle is actually free of all of
  // it instead; zero on a given side when the chrome occluding it is absent,
  // hidden, or collapsed/closed off-screen (mobile, embeds).
  const { insetStart, availableWidth } = getPanelAdjustedWidth(svg, vw);

  // Same treatment on the vertical axis — the status pill (top) and the
  // graph toolbar (bottom) — clamped jointly the same way (see
  // `clampInsetPair`) since both are mounted essentially all the time and
  // would otherwise be free to eat an unbounded amount of height between them.
  const rawVerticalInset = getVerticalOcclusionInset(svg, vh);
  const { a: insetTop, b: insetBottom } = clampInsetPair(
    rawVerticalInset.top,
    rawVerticalInset.bottom,
    vh * MAX_VERTICAL_INSET_FRACTION
  );
  const availableHeight = vh - insetTop - insetBottom;

  const scale = Math.max(
    minScale,
    Math.min(maxScale, padding * Math.min(availableWidth / bounds.width, availableHeight / bounds.height))
  );
  const visibleCenterX = insetStart + availableWidth / 2;
  const visibleCenterY = insetTop + availableHeight / 2;
  const tx = vbx + visibleCenterX - scale * (bounds.x + bounds.width / 2);
  const ty = vby + visibleCenterY - scale * (bounds.y + bounds.height / 2);
  const transform = d3.zoomIdentity.translate(tx, ty).scale(scale);

  d3.select<SVGSVGElement, unknown>(svg)
    .transition()
    .duration(duration)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .call((zoom as any).transform, transform);
}

/**
 * Frame an ENTIRE D3 graph within its SVG viewport — a true zoom-to-fit.
 *
 * Works for any visualization that drives pan/zoom through a `d3.zoom` behavior
 * applied to `svg`, transforming the inner `g`. It measures the rendered
 * content's bounding box and centres it with a little breathing room, instead of
 * resetting to the identity transform (which can crop the graph or zoom into its
 * middle when the drawing is larger than the viewport).
 *
 * Shared by the `useZoom` hook and the force-directed graphs that manage their
 * own zoom behavior, so every "Focus" control behaves identically.
 */
export function fitGraphToView(
  svg: SVGSVGElement | null,
  g: SVGGElement | null,
  // d3's ZoomBehavior is generic over the element type; callers pass their own.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  zoom: d3.ZoomBehavior<any, unknown> | null | undefined,
  opts: FitOptions = {}
): void {
  if (!svg || !g || !zoom) return;

  let bbox: DOMRect;
  try {
    bbox = g.getBBox();
  } catch {
    return;
  }
  if (!bbox || bbox.width === 0 || bbox.height === 0) return;

  fitBoundsToView(svg, bbox, zoom, opts);
}
