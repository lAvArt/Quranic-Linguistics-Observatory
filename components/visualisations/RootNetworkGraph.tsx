"use client";

import { useEffect, useRef, useMemo, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import * as d3 from "@/lib/viz/d3";
import { motion } from "framer-motion";
import type { CorpusToken } from "@/lib/schema/types";
import { getNodeColor, resolveVisualizationTheme } from "@/lib/schema/visualizationTypes";
import { getFrequencyColor, getIdentityColor, type LexicalColorMode } from "@/lib/theme/lexicalColoring";
import { fitGraphToView } from "@/lib/viz/fitToView";
import { motionSafeDuration } from "@/lib/viz/motionPrefs";
import { useVisibleArea } from "@/lib/viz/useVisibleArea";
import { usePortalTarget } from "@/lib/hooks/usePortalTarget";
import { useLocale, useTranslations } from "next-intl";
import { FULL_CORPUS_TOKEN_FLOOR } from "@/lib/corpus/corpusExpectations";
import { surahDisplayName } from "@/lib/data/surahData";

interface RootNetworkGraphProps {
  tokens: CorpusToken[];
  onTokenHover: (tokenId: string | null) => void;
  onTokenFocus: (tokenId: string) => void;
  onRootSelect?: (root: string | null) => void;
  highlightRoot?: string | null;
  selectedSurahId?: number;
  theme?: "light" | "dark";
  showLabels?: boolean;
  lexicalColorMode?: LexicalColorMode;
}

interface NetworkNode {
  id: string;
  label: string;
  type: "root" | "lemma" | "token";
  frequency: number;
  x?: number;
  y?: number;
  fx?: number | null;
  fy?: number | null;
  radius: number;
  color: string;
  tokens: CorpusToken[];
  /** The root a lemma belongs to; a root names itself. */
  root: string;
}

interface NetworkLink {
  source: string | NetworkNode;
  target: string | NetworkNode;
  weight: number;
}

// ---------------------------------------------------------------------------
// Root constellation tuning — a mandala/solar-system, not a free scatter:
// ROOT hubs sit on a gravitational orbit (or two, banded by frequency) around
// one root at the centre; each hub's (<=3) lemma satellites are its close moons,
// pulled in by a short, strong root->lemma link rather than joining any
// shared ring themselves. The previous layout pinned every root to one FIXED
// radius and every lemma to another with no regard for canvas size, which
// produced a cramped two-ring hairball once a surah had 50+ nodes (see
// docs/VIZ_ARCHITECTURE.md UX-debt ledger) — the fix scales the orbit to the
// canvas and gives roots room to space out along it (via mutual repulsion),
// not dropping the radial organization itself. Tuned against
// `scripts/ux-shots.ts` renders of the corpus-wide default (30 roots) and a
// small surah.
// ---------------------------------------------------------------------------
const LINK_HUG_DISTANCE = 16; // gap beyond radius+radius between a hub and its satellite
const LINK_STRENGTH = 0.85;
const ROOT_CHARGE = -320; // hub-hub repulsion — spaces hubs out along their orbit
const LEMMA_CHARGE = -40; // satellite-satellite repulsion — stays local to its hub
const CHARGE_DISTANCE_MAX_RATIO = 0.6; // x the canvas's longer side
const ROOT_COLLIDE_PAD = 10; // extra radius so root labels have breathing room
const LEMMA_COLLIDE_PAD = 3;
// Root orbit: a single ring when there's room, or two frequency-banded rings
// (the most frequent roots inner, the rest outer) once a single ring would be
// crowded.
const ROOT_ORBIT_SINGLE_RATIO = 0.32; // x min(canvasW, canvasH) — single-ring case
const ROOT_ORBIT_INNER_RATIO = 0.2; // x min(canvasW, canvasH) — top roots, two-ring case
const ROOT_ORBIT_OUTER_RATIO = 0.36; // x min(canvasW, canvasH) — the rest, two-ring case
const ROOT_ORBIT_STRENGTH = 0.32;
// "Layout is settled": the pre-tick loop's stop condition, the async
// fallback's edge-reveal gate, and the auto-fit trigger all share this one
// threshold (see the force-simulation effect below) rather than three
// separately-tuned numbers.
const SETTLE_ALPHA_THRESHOLD = 0.03;
const PRE_TICK_MAX_ITERATIONS = 300;
// Settle synchronously (headless, before first paint) up to this many nodes;
// above it, fall back to the old async/animated settle instead, with edges
// hidden until it's nearly done (see the effect below). Measured with
// `scripts/ux-shots.ts`'s target surahs: ~96 nodes (the default 30-root-limit
// view) pre-ticks in ~30ms; ~220 nodes already costs ~68ms — over a 50ms
// jank budget — so this stays comfortably under that crossover. Only
// power users cranking the (advanced-only) root-limit slider on a
// root-dense surah reach it; the default/beginner experience never does.
const SYNC_PRETICK_MAX_NODES = 150;
const AUTO_FIT_DURATION_MS = 600;

const SINGLE_ORBIT_MAX_ROOTS = 24; // <= this many rendered roots share one orbit ring
const INNER_ORBIT_ROOTS = 12; // above it: this many of the commonest on the inner ring
const FOCUS_COMPANION_COUNT = 8; // focused entry: searched root + this many strongest verse-mates
const LEMMA_LABEL_ZOOM_THRESHOLD = 1.8; // lemma labels need either focus or this much zoom
/** Every rendered root is labelled, so a phone starts with as many as fit. */
const DEFAULT_ROOT_LIMIT = 30;
const COMPACT_ROOT_LIMIT = 12;
const COMPACT_WIDTH = 600;
/** Screen pixels. Labels keep these sizes at every zoom (see --label-unit). */
const ROOT_LABEL_PX = 15;
const LEMMA_LABEL_PX = 13;
/** Room for the "Show full network" pill under a focused layout. */
const EXPAND_PILL_SPACE = 56;
const CENTRE_FORM_ANGLE = Math.PI / 3.2;
const CENTRE_FORM_GAP = 34;
/** Radius of a lemma's transparent hit circle: 24px across even when fitted at 0.86. */
const LEMMA_HIT_RADIUS = 14;

export default function RootNetworkGraph({
  tokens,
  onTokenHover,
  onTokenFocus,
  onRootSelect,
  highlightRoot,
  selectedSurahId,
  theme = "dark",
  showLabels = true,
  lexicalColorMode = "theme",
}: RootNetworkGraphProps) {
  const t = useTranslations("Visualizations.RootNetwork");
  const ts = useTranslations("Visualizations.Shared");
  const tf = useTranslations("Visualizations.RootFlow");
  const locale = useLocale();
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const simulationRef = useRef<d3.Simulation<NetworkNode, NetworkLink> | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const gRef = useRef<SVGGElement>(null);

  const portalTarget = usePortalTarget("viz-sidebar-portal");
  const area = useVisibleArea(containerRef);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  // Null until the reader moves the slider, so the default can follow the width.
  const [chosenRootLimit, setRootLimit] = useState<number | null>(null);
  const rootLimit = chosenRootLimit ?? (area.width > 0 && area.width < COMPACT_WIDTH ? COMPACT_ROOT_LIMIT : DEFAULT_ROOT_LIMIT);
  // Cognitive-load mediator: arriving with a searched/selected root starts in
  // a focused neighborhood (that root + its strongest verse-mates) instead of
  // the full root field; "Show full network" expands. Re-arms whenever the
  // highlighted root changes so each new search focuses again.
  const [focusExpanded, setFocusExpanded] = useState(false);
  const prevHighlightRootRef = useRef<string | null | undefined>(highlightRoot);
  useEffect(() => {
    if (prevHighlightRootRef.current !== highlightRoot) {
      prevHighlightRootRef.current = highlightRoot;
      setFocusExpanded(false);
    }
  }, [highlightRoot]);
  const [nodes, setNodes] = useState<NetworkNode[]>([]);
  const [links, setLinks] = useState<NetworkLink[]>([]);
  // A flag (not the raw scale) so re-renders only happen when the threshold is
  // crossed, not on every zoom-event delta.
  const [lemmaLabelsByZoom, setLemmaLabelsByZoom] = useState(false);
  // True only on the large-N async fallback path (see the force-simulation
  // effect / SYNC_PRETICK_MAX_NODES), from the moment the simulation starts
  // until its alpha drops under SETTLE_ALPHA_THRESHOLD — hides edges while
  // true so the "wire tangle" of a live settle never actually paints; nodes
  // are still allowed to visibly move into place. Always false on the
  // (default) synchronous pre-tick path, where positions are already final
  // before the very first render.
  const [isSettlingAsync, setIsSettlingAsync] = useState(false);
  const liveNodesRef = useRef<NetworkNode[]>([]);
  // True once the user has panned/zoomed by hand (a real wheel/drag/touch
  // gesture — see the zoom effect below) — permanently opts this session out
  // of further auto-fit-on-settle passes so the app never yanks the camera
  // away from a view the user framed themselves.
  const userInteractedRef = useRef(false);
  // Latest simulation alpha, refreshed every tick (and once after the
  // synchronous pre-tick loop) — read by the auto-fit effect below so it
  // waits for SETTLE_ALPHA_THRESHOLD on the async fallback path instead of
  // fitting to a still-unsettled bounding box.
  const simulationAlphaRef = useRef(1);
  // Has THIS layout (current topology from the force-sim effect) already
  // received its one auto-fit? Reset alongside the simulation itself.
  const autoFitDoneRef = useRef(false);

  const themeColors = resolveVisualizationTheme(theme);
  // Filter tokens by surah if selected
  const scopedTokens = useMemo(() => {
    if (!selectedSurahId) return tokens;
    return tokens.filter(t => t.sura === selectedSurahId);
  }, [tokens, selectedSurahId]);

  // A selected root this surah lacks has no neighbourhood to focus on.
  const rootIsHere = useMemo(
    () => Boolean(highlightRoot) && scopedTokens.some((token) => token.root === highlightRoot),
    [scopedTokens, highlightRoot]
  );
  const isFocusEntry = rootIsHere && !focusExpanded;
  const rootIsMissing = Boolean(highlightRoot) && !rootIsHere && tokens.length >= FULL_CORPUS_TOKEN_FLOOR;

  // Total unique roots in the scoped tokens
  const totalRoots = useMemo(() => {
    const roots = new Set<string>();
    for (const t of scopedTokens) {
      if (t.root) roots.add(t.root);
    }
    return roots.size;
  }, [scopedTokens]);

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

  // Build network data from tokens
  const { initialNodes, initialLinks, innerOrbitIds, centreId, maxLinkWeight, renderedRootCount } = useMemo(() => {
    const rootMap = new Map<string, { count: number; tokens: CorpusToken[]; lemmas: Set<string> }>();
    // Keyed by root and lemma: a few lemmas (عاد, جواب) occur under two roots.
    const lemmaMap = new Map<string, { count: number; tokens: CorpusToken[] }>();
    const lemmaKey = (root: string, lemma: string) => `${root}|${lemma}`;

    // Aggregate by root and lemma
    for (const token of scopedTokens) {
      if (!token.root) continue;

      if (!rootMap.has(token.root)) {
        rootMap.set(token.root, { count: 0, tokens: [], lemmas: new Set() });
      }
      const rootData = rootMap.get(token.root)!;
      rootData.count++;
      rootData.tokens.push(token);
      rootData.lemmas.add(token.lemma);

      const key = lemmaKey(token.root, token.lemma);
      if (!lemmaMap.has(key)) lemmaMap.set(key, { count: 0, tokens: [] });
      const lemmaData = lemmaMap.get(key)!;
      lemmaData.count++;
      lemmaData.tokens.push(token);
    }

    // Create nodes - limit controlled by slider
    let sortedRoots = [...rootMap.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, effectiveRootLimit);

    if (isFocusEntry && highlightRoot && rootMap.has(highlightRoot)) {
      // Focused entry: only the searched root + the roots that share the
      // most verses with it, so a search lands on a readable neighborhood
      // instead of the full field.
      const rootsByVerse = new Map<string, Set<string>>();
      for (const tk of scopedTokens) {
        if (!tk.root) continue;
        const key = `${tk.sura}:${tk.ayah}`;
        let set = rootsByVerse.get(key);
        if (!set) rootsByVerse.set(key, (set = new Set()));
        set.add(tk.root);
      }
      const sharedVerses = new Map<string, number>();
      for (const set of rootsByVerse.values()) {
        if (!set.has(highlightRoot)) continue;
        for (const r of set) {
          if (r !== highlightRoot) sharedVerses.set(r, (sharedVerses.get(r) ?? 0) + 1);
        }
      }
      const companions = [...sharedVerses.entries()]
        .sort(
          (a, b) =>
            b[1] - a[1] ||
            (rootMap.get(b[0])?.count ?? 0) - (rootMap.get(a[0])?.count ?? 0)
        )
        .slice(0, FOCUS_COMPANION_COUNT)
        .map(([r]) => r);
      const focusSet = new Set([highlightRoot, ...companions]);
      sortedRoots = [...rootMap.entries()]
        .filter(([r]) => focusSet.has(r))
        .sort((a, b) => b[1].count - a[1].count);
    } else if (
      highlightRoot &&
      rootMap.has(highlightRoot) &&
      !sortedRoots.some(([r]) => r === highlightRoot)
    ) {
      // Expanded view: a searched root outside the top-N slice must still be
      // rendered, or the search highlight points at nothing.
      sortedRoots[sortedRoots.length - 1] = [highlightRoot, rootMap.get(highlightRoot)!];
      sortedRoots.sort((a, b) => b[1].count - a[1].count);
    }

    // The selected root, or else the commonest one, holds the centre.
    const centreRoot =
      highlightRoot && sortedRoots.some(([root]) => root === highlightRoot) ? highlightRoot : sortedRoots[0]?.[0];
    const centreId = centreRoot ? `root-${centreRoot}` : null;
    // sortedRoots is frequency-descending, so these are the commonest.
    const innerOrbitIds = new Set(sortedRoots.slice(0, INNER_ORBIT_ROOTS).map(([root]) => `root-${root}`));

    const maxFreq = Math.max(...sortedRoots.map(([, d]) => d.count), 1);
    const nodesResult: NetworkNode[] = [];
    const linksResult: NetworkLink[] = [];

    // Add root nodes — scale radius based on how many roots are shown
    const scaleFactor = effectiveRootLimit <= 20 ? 1 : effectiveRootLimit <= 50 ? 0.7 : 0.45;
    for (const [root, data] of sortedRoots) {
      const radius = (8 + (data.count / maxFreq) * 20) * scaleFactor;
      const rootFrequencyRatio = data.count / maxFreq;
      const rootColor =
        lexicalColorMode === "frequency"
          ? getFrequencyColor(rootFrequencyRatio, theme)
          : lexicalColorMode === "identity"
            ? getIdentityColor(root, theme)
            : themeColors.nodeColors.default;
      const rootNodeId = `root-${root}`;
      nodesResult.push({
        id: rootNodeId,
        label: root,
        type: "root",
        frequency: data.count,
        radius,
        color: rootColor,
        tokens: data.tokens,
        root,
      });

      // Add lemma nodes for this root (limit to top 3 per root)
      const rootLemmas = [...data.lemmas]
        .map((l) => ({ lemma: l, data: lemmaMap.get(lemmaKey(root, l))! }))
        .sort((a, b) => b.data.count - a.data.count)
        .slice(0, 3);

      for (const { lemma, data: lemmaData } of rootLemmas) {
        const lemmaNodeId = `lemma-${lemmaKey(root, lemma)}`;
        const lemmaColor =
          lexicalColorMode === "frequency"
            ? getFrequencyColor(lemmaData.count / maxFreq, theme)
            : lexicalColorMode === "identity"
              ? getIdentityColor(lemma, theme)
              : getNodeColor(lemmaData.tokens[0]?.pos ?? "N");
        nodesResult.push({
          id: lemmaNodeId,
          label: lemma,
          type: "lemma",
          frequency: lemmaData.count,
          radius: Math.max(4, (4 + (lemmaData.count / maxFreq) * 10) * scaleFactor),
          color: lemmaColor,
          tokens: lemmaData.tokens,
          root,
        });

        // Create link from root to lemma
        linksResult.push({
          source: rootNodeId,
          target: lemmaNodeId,
          weight: lemmaData.count,
        });
      }
    }

    const maxLinkWeight = Math.max(...linksResult.map((l) => l.weight), 1);

    return {
      initialNodes: nodesResult,
      initialLinks: linksResult,
      innerOrbitIds,
      centreId,
      maxLinkWeight,
      // Roots actually rendered (post root-limit slider), distinct from the
      // totalRoots memo above (corpus-wide count, used for the slider's max).
      renderedRootCount: sortedRoots.length,
    };
  }, [scopedTokens, themeColors.nodeColors.default, effectiveRootLimit, lexicalColorMode, theme, isFocusEntry, highlightRoot]);

  // The part of the canvas the panels leave free. Laying out inside it keeps
  // the automatic fit near 1:1, which is what lets labels hold a readable size
  // without running into each other.
  const layout = useMemo(() => {
    const height = Math.max(0, area.height - (isFocusEntry || rootIsMissing ? EXPAND_PILL_SPACE : 0));
    return { width: area.width, height, cx: area.x + area.width / 2, cy: area.y + height / 2 };
  }, [area, isFocusEntry, rootIsMissing]);

  // Root orbit radii, shared by the force simulation (below) and the decorative
  // orbital rings (in the render) so the decoration always matches the actual
  // structure. Two frequency-banded rings once one would be crowded;
  // `inner === outer` in the single-ring case.
  const rootOrbitRadii = useMemo(() => {
    const minDim = Math.min(layout.width, layout.height);
    if (renderedRootCount > SINGLE_ORBIT_MAX_ROOTS) {
      return { inner: minDim * ROOT_ORBIT_INNER_RATIO, outer: minDim * ROOT_ORBIT_OUTER_RATIO };
    }
    const single = minDim * ROOT_ORBIT_SINGLE_RATIO;
    return { inner: single, outer: single };
  }, [layout, renderedRootCount]);

  // Initialize D3 force simulation — a mandala/solar-system: ROOT hubs are
  // pulled onto a canvas-scaled orbit (one ring, or two frequency bands —
  // see rootOrbitRadii above) around the centre root, then repel each other
  // (charge) to spread out along it instead of clumping; each hub's lemma
  // satellites are its close moons, pulled in by a short, strong link
  // instead of joining any ring themselves (see the tuning block above).
  useEffect(() => {
    if (!svgRef.current || initialNodes.length === 0 || layout.width <= 0) return;

    const { cx: centerX, cy: centerY } = layout;
    const chargeDistanceMax = Math.max(layout.width, layout.height) * CHARGE_DISTANCE_MAX_RATIO;

    // Clone nodes to avoid mutating original
    // The centre root is pinned, and so is a fan of its forms above it: with
    // nothing pulling them to one side they would settle on top of its label.
    const centre = initialNodes.find((n) => n.id === centreId);
    const centreForms = initialNodes.filter((n) => n.type === "lemma" && n.root === centre?.root);
    const nodesCopy: NetworkNode[] = initialNodes.map((n) => {
      if (n === centre) return { ...n, x: centerX, y: centerY, fx: centerX, fy: centerY };
      const index = centreForms.indexOf(n);
      if (!centre || index < 0) return { ...n };
      const angle = -Math.PI / 2 + (index - (centreForms.length - 1) / 2) * CENTRE_FORM_ANGLE;
      const reach = centre.radius + n.radius + CENTRE_FORM_GAP;
      const x = centerX + Math.cos(angle) * reach;
      const y = centerY + Math.sin(angle) * reach;
      return { ...n, x, y, fx: x, fy: y };
    });
    const linksCopy = initialLinks.map((l) => ({ ...l }));

    // New layout key (topology or canvas size changed) — arm one fresh
    // auto-fit opportunity.
    autoFitDoneRef.current = false;

    // Create force simulation
    const simulation = d3
      .forceSimulation<NetworkNode>(nodesCopy)
      .force(
        "link",
        d3
          .forceLink<NetworkNode, NetworkLink>(linksCopy)
          .id((d) => d.id)
          .distance((d) => {
            // Resolved to NetworkNode objects by the time this runs — forceLink
            // resolves source/target ids against the simulation's own nodes
            // synchronously on initialize, before distance/strength accessors
            // are evaluated. Same cast the render code below already relies on.
            const source = d.source as NetworkNode;
            const target = d.target as NetworkNode;
            return source.radius + target.radius + LINK_HUG_DISTANCE;
          })
          .strength(LINK_STRENGTH)
      )
      .force(
        "charge",
        d3
          .forceManyBody<NetworkNode>()
          .strength((d) => (d.type === "root" ? ROOT_CHARGE : LEMMA_CHARGE))
          .distanceMax(chargeDistanceMax)
      )
      .force(
        "collision",
        d3.forceCollide<NetworkNode>().radius((d) =>
          d.type === "root" ? Math.max(d.radius + ROOT_COLLIDE_PAD, ROOT_LABEL_PX * 1.6) : d.radius + LEMMA_COLLIDE_PAD
        )
      )
      // The gravitational structure: pulls ROOT hubs onto their orbit ring(s)
      // — the most frequent on the inner
      // ring, the rest on the outer one once there are enough to need the
      // split (rootOrbitRadii — inner === outer when a single ring suffices).
      // Lemmas get zero radial pull; they already track their own hub tightly
      // via the link force above and must NOT join a ring of their own.
      .force(
        "radial",
        d3
          .forceRadial<NetworkNode>(
            (d) => (innerOrbitIds.has(d.id) ? rootOrbitRadii.inner : rootOrbitRadii.outer),
            centerX,
            centerY
          )
          .strength((d) => (d.type === "root" && d.id !== centreId ? ROOT_ORBIT_STRENGTH : 0))
      );

    simulationRef.current = simulation;
    liveNodesRef.current = nodesCopy;

    if (nodesCopy.length <= SYNC_PRETICK_MAX_NODES) {
      // Fast path (the default/beginner experience always takes this):
      // settle synchronously, headless, BEFORE anything is ever painted,
      // instead of animating the settle asynchronously across ~150 real
      // frames. Rendering those mid-flight positions (the old behavior) is
      // what produced a "wire tangle": edges stretched between nodes that
      // were still being flung outward by the charge/radial forces. A
      // brand-new forceSimulation auto-starts its own async (rAF-driven)
      // ticking on construction — stop that immediately so it can't race
      // this loop, then step the simulation manually. simulation.tick()
      // (unlike the internal timer's step()) does not dispatch "tick"/"end"
      // events, so this doesn't touch the render-triggering handler below.
      // Measured single-digit-to-tens-of-ms at this node-count ceiling —
      // see SYNC_PRETICK_MAX_NODES.
      simulation.stop();
      let preTickIterations = 0;
      while (simulation.alpha() > SETTLE_ALPHA_THRESHOLD && preTickIterations < PRE_TICK_MAX_ITERATIONS) {
        simulation.tick();
        preTickIterations++;
      }
      simulationAlphaRef.current = simulation.alpha();
      setIsSettlingAsync(false);

      // Only FUTURE ticks reach here — i.e. a drag reheating the simulation
      // (see the drag effect below), never the manual pre-tick loop above.
      simulation.on("tick", () => {
        simulationAlphaRef.current = simulation.alpha();
        setNodes([...nodesCopy]);
        setLinks([...linksCopy]);
      });

      // Render the now-settled layout immediately. Deliberately no
      // `alpha(1).restart()` here — that would resume continuous async
      // ticking and reintroduce the mid-flight motion this pre-tick exists
      // to avoid. The simulation stays frozen (already `.stop()`ped above)
      // until a drag interaction reheats it locally.
      setNodes([...nodesCopy]);
      setLinks([...linksCopy]);
    } else {
      // Large-N fallback (only reachable by manually pushing the
      // advanced-only root-limit slider well past its default on a
      // root-dense surah): pre-ticking this many nodes synchronously
      // measured well past a 50ms jank budget (SYNC_PRETICK_MAX_NODES), so
      // let it settle the old animated way instead — but keep edges hidden
      // (isSettlingAsync, consumed by the edge render below) until it's
      // nearly done, so the "wire tangle" itself never actually paints.
      // Nodes still animate into place live; that's cheap and reads as
      // intentional motion rather than chaos.
      setIsSettlingAsync(true);
      simulation.on("tick", () => {
        const alpha = simulation.alpha();
        simulationAlphaRef.current = alpha;
        if (alpha < SETTLE_ALPHA_THRESHOLD) setIsSettlingAsync(false);
        setNodes([...nodesCopy]);
        setLinks([...linksCopy]);
      });
      simulation.alpha(1).restart();
    }

    return () => {
      simulation.stop();
    };
  }, [initialNodes, initialLinks, layout, innerOrbitIds, centreId, rootOrbitRadii]);

  // Auto-fit once the layout above settles, mirroring the "Focus" button but
  // automatic. On the (default) synchronous pre-tick path, positions are
  // already final the moment `nodes` first updates; on the large-N async
  // fallback, `nodes` updates every tick, so the alpha check below waits for
  // it to actually be settled instead of fitting to a still-moving bounding
  // box. Runs as a separate effect (rather than being called inline from the
  // force-simulation effect) so it only ever reads the DOM AFTER React has
  // committed the corresponding positions — fitGraphToView's getBBox() needs
  // the rendered circles. Fires at most once per layout (autoFitDoneRef,
  // reset alongside the simulation above) and never once the user has taken
  // manual control of the camera (userInteractedRef, set by the zoom effect
  // below).
  useEffect(() => {
    if (autoFitDoneRef.current || userInteractedRef.current) return;
    if (nodes.length === 0 || simulationAlphaRef.current >= SETTLE_ALPHA_THRESHOLD) return;

    autoFitDoneRef.current = true;
    fitGraphToView(svgRef.current, gRef.current, zoomBehaviorRef.current, {
      padding: 0.94,
      maxScale: 1.6,
      duration: motionSafeDuration(AUTO_FIT_DURATION_MS),
    });
  }, [nodes]);

  // Set up zoom/pan behavior
  useEffect(() => {
    if (!svgRef.current || !gRef.current) return;

    const svg = d3.select(svgRef.current);
    const g = d3.select(gRef.current);

    const zoomBehavior = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.2, 5])
      .on("zoom", (event) => {
        g.attr("transform", event.transform.toString());
        // Labels are sized in this unit, so they stay one size on screen and
        // zooming in opens space between them instead of magnifying them.
        g.style("--label-unit", `${1 / event.transform.k}px`);
        setLemmaLabelsByZoom(event.transform.k >= LEMMA_LABEL_ZOOM_THRESHOLD);
        // A real user gesture (wheel/drag/touch) carries a sourceEvent; our
        // own programmatic fits (auto-fit-on-settle above, the Focus button)
        // call `.transform` directly and don't — only an actual user pan/zoom
        // should permanently opt this session out of further auto-fits.
        if (event.sourceEvent) {
          userInteractedRef.current = true;
        }
      });

    zoomBehaviorRef.current = zoomBehavior;
    svg.call(zoomBehavior);

    return () => {
      svg.on(".zoom", null);
    };
  }, []);

  // D3 Drag behavior for nodes. Keyed off the *set* of rendered node ids
  // (a string, not the `nodes` array) so this only rebinds when the
  // topology actually changes (mount, surah/root-limit/experience-level
  // changes) — not on every simulation tick. `nodes` gets a brand-new array
  // identity every tick (see the force-simulation effect above: d3 mutates
  // .x/.y in place, but setNodes([...nodesCopy]) is a fresh array each
  // time, deliberately, so edge/node geometry actually recomputes every
  // render — see the edges' render comment below), so depending on `nodes`
  // directly reran this effect ~60x/second during any drag: tearing down
  // and reconstructing an entire fresh d3.drag() behavior + rebinding
  // listeners across the whole .rn-node selection on the single hottest,
  // most latency-sensitive path in this component. This was chased down
  // while investigating a reported "wire lags behind the dragged node"
  // defect — an instrumented per-frame probe (recording node position vs.
  // connected-edge endpoint every rendered frame across a real continuous
  // drag) found zero desync between a node and its own edges at any frame
  // (framer-motion never takes over the node's plain `transform` attribute
  // here, since no x/y/scale motion values are ever assigned to it — only
  // `opacity` is animated — so both it and the edges' plain `d` are written
  // by React's ordinary synchronous reconciliation in the same commit).
  // This rebind churn was still real waste on the drag path, though, so it's
  // fixed here regardless: a string dependency compares by value, so a
  // same-topology tick (new array, same ids) is a no-op, while an actual
  // topology swap (different ids, even at an unchanged count) still
  // rebinds correctly.
  const nodeIdsKey = nodes.map((n) => n.id).join("|");
  useEffect(() => {
    if (!gRef.current || !simulationRef.current) return;

    const simulation = simulationRef.current;
    const g = d3.select(gRef.current);

    const dragBehavior = d3.drag<SVGGElement, unknown>()
      // Subject must carry the node's CURRENT x/y: d3-drag anchors the
      // pointer offset to subject.x/y, so without them the node's center
      // snapped under the pointer on the first move and the whole drag felt
      // "magnetic"/heavy. Returning null when the hit isn't a node skips the
      // gesture entirely.
      .subject((event) => {
        const el = (event.sourceEvent?.target as Element)?.closest?.(".rn-node");
        const id = el?.getAttribute("data-node-id");
        const node = id ? liveNodesRef.current.find((n) => n.id === id) : null;
        return node ? { id, x: node.x ?? 0, y: node.y ?? 0 } : null;
      })
      .on("start", (event) => {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        const nodeId = event.subject?.id;
        const node = liveNodesRef.current.find((n) => n.id === nodeId);
        if (node) { node.fx = node.x; node.fy = node.y; }
      })
      .on("drag", (event) => {
        const nodeId = event.subject?.id;
        const node = liveNodesRef.current.find((n) => n.id === nodeId);
        if (node) { node.fx = event.x; node.fy = event.y; }
      })
      .on("end", (event) => {
        if (!event.active) simulation.alphaTarget(0);
        // Sticky drop: keep fx/fy so the node STAYS where the user put it
        // instead of being yanked back onto its orbit ring by the radial
        // force (the reported "stuck magnetically" feel). Double-click a
        // node to release it back to the orbit (below).
      });

    g.selectAll<SVGGElement, unknown>(".rn-node").call(dragBehavior);

    // Double-click releases a pinned node back to the simulation's orbit.
    g.selectAll<SVGGElement, unknown>(".rn-node").on("dblclick.unpin", (event) => {
      const el = (event.target as Element)?.closest?.(".rn-node");
      const id = el?.getAttribute("data-node-id");
      const node = id ? liveNodesRef.current.find((n) => n.id === id) : null;
      if (node && (node.fx != null || node.fy != null)) {
        node.fx = null;
        node.fy = null;
        simulation.alpha(0.3).restart();
        event.stopPropagation(); // keep the svg dblclick-zoom from firing
      }
    });

    return () => {
      g.selectAll<SVGGElement, unknown>(".rn-node").on(".drag", null);
      g.selectAll<SVGGElement, unknown>(".rn-node").on("dblclick.unpin", null);
    };
  }, [nodeIdsKey]);

  const handleNodeHover = useCallback(
    (node: NetworkNode | null) => {
      setHoveredNode(node?.id ?? null);
      if (node && node.tokens.length > 0) {
        onTokenHover(node.tokens[0].id);
      } else {
        onTokenHover(null);
      }
    },
    [onTokenHover]
  );

  const handleNodeClick = useCallback(
    (node: NetworkNode) => {
      if (node.type === "root") {
        setSelectedNode(null);
        onRootSelect?.(node.root);
        return;
      }
      setSelectedNode(node.id);
      // Root first: selecting a root clears the focused word, and a lemma must
      // never be shown under some other root that happened to be selected.
      if (node.root !== highlightRoot) onRootSelect?.(node.root);
      if (node.tokens.length > 0) onTokenFocus(node.tokens[0].id);
    },
    [highlightRoot, onRootSelect, onTokenFocus]
  );

  // Derive the highlight node id from the highlightRoot prop
  const highlightRootNodeId = highlightRoot ? `root-${highlightRoot}` : null;

  // The single "focused" node id, however it got that way (hover beats a
  // sticky selection beats a deep-link highlight) — shared by link
  // highlighting below and by the label-hierarchy hub-reveal in the node loop.
  const highlightId = hoveredNode ?? selectedNode ?? highlightRootNodeId;

  // Check if a link is connected to hovered/selected/highlighted node
  const isLinkHighlighted = useCallback(
    (link: NetworkLink) => {
      if (!highlightId) return false;

      const sourceId = typeof link.source === "string" ? link.source : link.source.id;
      const targetId = typeof link.target === "string" ? link.target : link.target.id;

      return sourceId === highlightId || targetId === highlightId;
    },
    [highlightId]
  );

  // Which side of its hub a root's forms settled on: the label takes the other.
  const formsBelow = useMemo(() => {
    const lean = new Map<string, number>();
    for (const link of links) {
      const source = link.source as NetworkNode;
      const target = link.target as NetworkNode;
      lean.set(source.id, (lean.get(source.id) ?? 0) + (target.y ?? 0) - (source.y ?? 0));
    }
    const below = new Set([...lean].filter(([, sum]) => sum > 0).map(([id]) => id));
    // The centre's forms fan out above it, so their own labels go further up.
    for (const node of nodes) if (node.type === "lemma" && node.fx != null) below.add(node.id);
    return below;
  }, [links, nodes]);

  const sidebarNode = useMemo(
    () => nodes.find((n) => n.id === (hoveredNode ?? selectedNode)) ?? null,
    [nodes, hoveredNode, selectedNode]
  );

  return (
    <section className="immersive-viz" data-theme={theme}>
      <div ref={containerRef} className="viz-container" style={{ width: '100vw', height: '100vh', position: 'absolute', top: 0, left: 0 }}>
          <svg
            ref={svgRef}
            // Not shown until measured: a stand-in size would blow the first frame up.
            viewBox={area.boxWidth ? `0 0 ${area.boxWidth} ${area.boxHeight || 1}` : undefined}
            visibility={area.boxWidth ? undefined : "hidden"}
            className="network-graph viz-canvas"
            style={{ width: '100%', height: '100%', cursor: 'grab' }}
          >
            <g ref={gRef}>
              {/* Background orbital ring(s) — decoration aligned to the actual
                  root orbit(s) driving the force simulation (rootOrbitRadii
                  above), so the ring the eye sees matches the ring the hubs
                  actually sit on. One ring, or two when roots are banded by
                  frequency (inner === outer in the single-ring case, so this
                  naturally collapses to one visible circle). */}
              <g className="orbital-rings">
                {Array.from(new Set([rootOrbitRadii.inner, rootOrbitRadii.outer])).map((r) => (
                  <circle
                    key={r}
                    cx={layout.cx}
                    cy={layout.cy}
                    r={r}
                    className="orbital-ring"
                  />
                ))}
              </g>

              {/* Links — ONE layer-level fade (this <motion.g>) instead of a
                  framer-motion wrapper per edge. Previously every edge below
                  was its own <motion.g>: framer-motion reconciles every
                  motion element on every simulation tick, and with up to
                  ~90 edges that per-element overhead contributed to a
                  reported "wire lags behind the dragged node" defect — a
                  per-frame DOM probe had already proven the geometry itself
                  stays glued every frame (0px gap, see the drag-effect
                  comment below), so the remaining issue was frame PACING,
                  not position: updates arrived in bursts rather than every
                  frame, which reads as the wire "waiting". Masked on an
                  idle dev machine but clearly measurable under modest load
                  (2x CPU throttling — a proxy for a busier real machine):
                  the fraction of animation frames where an undragged,
                  force-pushed node's rendered position actually advanced
                  during a held drag averaged ~79% (5 runs) with the old
                  per-element motion wrappers vs. ~94% (5 runs) with the
                  plain elements below. CollocationNetworkGraph's per-tick
                  geometry is plain SVG for exactly this reason and feels
                  smooth. Each edge is now a plain <path>: `d` and `style`
                  are written by React's ordinary reconciliation every
                  render, in lockstep with each node's own plain `transform`
                  string below. Keyed
                  by nodeIdsKey (the same topology key the drag-rebind
                  effect above uses) so this fade replays on a real topology
                  change (new simulation) but never on a positional tick or
                  a drag. */}
              <motion.g
                key={`links-${nodeIdsKey}`}
                className="links"
                initial={{ opacity: 0 }}
                animate={{ opacity: isSettlingAsync ? 0 : 1 }}
                transition={{ duration: motionSafeDuration(250) / 1000 }}
              >
                {links.map((link) => {
                  const source = link.source as NetworkNode;
                  const target = link.target as NetworkNode;

                  if (!source.x || !source.y || !target.x || !target.y) return null;

                  const isHighlighted = isLinkHighlighted(link);

                  // Calculate control point for curved line
                  const midX = (source.x + target.x) / 2;
                  const midY = (source.y + target.y) / 2;
                  const dx = target.x - source.x;
                  const dy = target.y - source.y;
                  const normalX = -dy * 0.15;
                  const normalY = dx * 0.15;

                  // Default stroke takes the hub (root) node's own fill color
                  // — every link is always root->lemma, so `source` is always
                  // the hub — instead of a single near-invisible neutral wash:
                  // spokes now read as belonging to their hub, and heavier
                  // root-lemma links stay visibly thicker via the weight ratio.
                  const defaultStrokeWidth = 1 + (link.weight / maxLinkWeight) * 1.4;
                  // The settling-hidden state now lives entirely on the
                  // layer wrapper above (isSettlingAsync) — this is just the
                  // highlighted/default split, a plain per-render value, not
                  // an animated one. `.edge`'s own CSS transition
                  // (styles/dark-theme.css, unscoped so it applies in both
                  // themes) is what makes this opacity change — and the
                  // stroke/width change below — animate smoothly on hover,
                  // for free, off the main thread. That transition is an
                  // EXPLICIT stroke/stroke-width/opacity/filter list, not
                  // `all` — `all` used to also catch `d` (CSS-animatable in
                  // Chromium), which eased the RENDERED path toward every
                  // new tick's geometry over 300ms even though React wrote
                  // the attribute instantly, so the wire visibly trailed a
                  // dragged node no matter how tight the position data was.
                  const edgeOpacity = isHighlighted ? 0.9 : 0.38;

                  return (
                    <path
                      // Stable identity (which root->lemma pair this IS),
                      // not the array index: with an index key, a topology
                      // change (surah/root-limit/theme swap) can hand THIS
                      // <path> element to a different pair mid-transition —
                      // combined with the `d` transition above, that reads
                      // as a wire morphing into the wrong shape instead of
                      // the old pair's wire simply disappearing and the new
                      // pair's appearing. Every link is root->lemma and a
                      // lemma belongs to exactly one root, so this pair is
                      // always unique.
                      key={`${source.id}-${target.id}`}
                      d={`M ${source.x} ${source.y} Q ${midX + normalX} ${midY + normalY} ${target.x} ${target.y}`}
                      className={`edge ${isHighlighted ? "highlighted" : ""}`}
                      style={{
                        stroke: isHighlighted ? themeColors.accent : source.color,
                        strokeWidth: isHighlighted ? 2 : defaultStrokeWidth,
                        opacity: edgeOpacity,
                        fill: "none",
                      }}
                    />
                  );
                })}
              </motion.g>

              {/* Nodes — ONE layer-level mount fade (this <motion.g>)
                  instead of a framer-motion wrapper per node (see the links
                  layer comment above for the measured pacing cost this
                  removes). Each node's own <g> below is now plain: its
                  `transform` is written by React's ordinary reconciliation
                  every render, exactly like CollocationNetworkGraph's node
                  groups. Keyed by nodeIdsKey so this fade replays
                  on a real topology change, not on positional ticks. */}
              <motion.g
                key={`nodes-${nodeIdsKey}`}
                className="nodes"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: motionSafeDuration(250) / 1000 }}
              >
                {nodes.map((node) => {
                  if (!node.x || !node.y) return null;

                  const isHovered = hoveredNode === node.id;
                  const isSelected = selectedNode === node.id;
                  const isSearchHighlighted = highlightRootNodeId === node.id;
                  const isHighlighted = isHovered || isSelected || isSearchHighlighted;
                  const isRoot = node.type === "root";

                  // Every root is named. A lemma is named with its root (so
                  // pointing at a hub names its satellites) or once zoomed in.
                  const labelVisible =
                    isRoot || isHighlighted || highlightId === `root-${node.root}` || (showLabels && lemmaLabelsByZoom);

                  return (
                    <g
                      key={node.id}
                      className="node-group rn-node"
                      data-node-id={node.id}
                      transform={`translate(${node.x},${node.y})`}
                      style={{ cursor: "grab" }}
                      onMouseEnter={() => handleNodeHover(node)}
                      onMouseLeave={() => handleNodeHover(null)}
                      onClick={() => handleNodeClick(node)}
                    >
                      {isRoot && isHighlighted && (
                        <circle r={node.radius + 6} fill="none" stroke={themeColors.accent} strokeWidth={2} />
                      )}

                      {!isRoot && <circle r={LEMMA_HIT_RADIUS} fill="transparent" />}

                      {/* Node circle */}
                      <circle
                        r={node.radius}
                        className={`node-circle ${isHighlighted ? "highlighted" : ""} ${isRoot ? "hub" : ""}`}
                        style={{
                          fill: isHighlighted ? themeColors.accent : node.color,
                          stroke: "var(--line)",
                          strokeWidth: isRoot ? 2 : 1,
                        }}
                      />

                      {/* Inner highlight for root nodes */}
                      {isRoot && (
                        <circle
                          r={node.radius * 0.3}
                          fill="var(--line)"
                          fillOpacity={0.2}
                        />
                      )}

                      {/* Label */}
                      {labelVisible && (
                        <text
                          className="node-label arabic-text"
                          textAnchor="middle"
                          paintOrder="stroke"
                          stroke="var(--bg-0)"
                          strokeWidth={3}
                          strokeLinejoin="round"
                          style={{
                            opacity: 1,
                            fontSize: `calc(${isRoot ? ROOT_LABEL_PX : LEMMA_LABEL_PX} * var(--label-unit, 1px))`,
                            transform: formsBelow.has(node.id)
                              ? `translateY(calc(${-node.radius - (isHighlighted ? 8 : 2)}px - ${ROOT_LABEL_PX * 0.4} * var(--label-unit, 1px)))`
                              : `translateY(calc(${node.radius + (isRoot && isHighlighted ? 6 : 0)}px + ${isRoot ? ROOT_LABEL_PX : LEMMA_LABEL_PX} * var(--label-unit, 1px)))`,
                            fontWeight: isRoot ? 600 : 400,
                            fill: "var(--ink)",
                          }}
                        >
                          {node.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </motion.g>
            </g>
          </svg>
      </div>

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
              <button
                type="button"
                className="viz-zoom-reset-btn"
                onClick={() => {
                  fitGraphToView(svgRef.current, gRef.current, zoomBehaviorRef.current, {
                    duration: motionSafeDuration(750),
                  });
                }}
              >
                {ts("focus")}
              </button>
            </div>
          </div>

          {isFocusEntry && highlightRoot ? (
            <div className="viz-left-panel" data-testid="root-network-focus-card">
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
              className="viz-left-panel root-limit-control"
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

          {sidebarNode && (
            <div className="viz-left-panel">
              <div className="viz-tooltip-title arabic-text">{sidebarNode.label}</div>
              <div className="viz-tooltip-subtitle">
                {sidebarNode.type === "root" ? ts("root") : ts("lemma")}
              </div>
              <div className="viz-tooltip-row">
                <span className="viz-tooltip-label">{ts("occurrences")}</span>
                <span className="viz-tooltip-value">{sidebarNode.frequency}</span>
              </div>
              {sidebarNode.tokens[0] && (
                <>
                  <div className="viz-tooltip-row">
                    <span className="viz-tooltip-label">{ts("example")}</span>
                    <span className="viz-tooltip-value arabic-text">
                      {sidebarNode.tokens[0].text}
                    </span>
                  </div>
                  <div className="viz-tooltip-row">
                    <span className="viz-tooltip-label">{ts("gloss")}</span>
                    <span className="viz-tooltip-value">
                      {sidebarNode.tokens[0].morphology?.gloss ?? "-"}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="viz-legend" data-tour-id="viz-legend">
            <div className="viz-legend-item">
              <div
                className="viz-legend-dot"
                style={{
                  background: themeColors.nodeColors.default,
                  width: 16,
                  height: 16,
                }}
              />
              <span>{lexicalColorMode === "theme" ? t("rootTrilateral") : t("rootNodes")}</span>
            </div>
            {lexicalColorMode === "theme" ? (
              <>
                <div className="viz-legend-item">
                  <div
                    className="viz-legend-dot"
                    style={{ background: getNodeColor("N"), width: 10, height: 10 }}
                  />
                  <span>{t("nounLemma")}</span>
                </div>
                <div className="viz-legend-item">
                  <div
                    className="viz-legend-dot"
                    style={{ background: getNodeColor("V"), width: 10, height: 10 }}
                  />
                  <span>{t("verbLemma")}</span>
                </div>
              </>
            ) : lexicalColorMode === "frequency" ? (
              <>
                <div className="viz-legend-item">
                  <div
                    className="viz-legend-dot"
                    style={{ background: getFrequencyColor(0.2, theme), width: 10, height: 10 }}
                  />
                  <span>{ts("lowerFrequency")}</span>
                </div>
                <div className="viz-legend-item">
                  <div
                    className="viz-legend-dot"
                    style={{ background: getFrequencyColor(0.9, theme), width: 10, height: 10 }}
                  />
                  <span>{ts("higherFrequency")}</span>
                </div>
              </>
            ) : (
              <div className="viz-legend-item">
                <div
                  className="viz-legend-dot"
                  style={{ background: getIdentityColor("root-color-seed", theme), width: 10, height: 10 }}
                />
                <span>{ts("uniqueLexicalIdentity")}</span>
              </div>
            )}
            <div className="viz-legend-item">
              <div
                className="viz-legend-dot"
                style={{ background: themeColors.accent, width: 12, height: 12 }}
              />
              <span>{ts("highlighted")}</span>
            </div>
          </div>
        </div>,
        portalTarget
      )}
    </section>
  );
}

