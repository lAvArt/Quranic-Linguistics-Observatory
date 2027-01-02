"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import type { CorpusToken } from "@/lib/schema/types";
import { getAyah } from "@/lib/corpus/corpusLoader";
import { SURAH_NAMES, surahDisplayName } from "@/lib/data/surahData";
import { registerCanvasExport } from "@/lib/export/canvasExport";
import { useRestingHover } from "@/lib/hooks/useRestingHover";
import { usePortalTarget } from "@/lib/hooks/usePortalTarget";
import { getNodeColor, resolveVisualizationTheme } from "@/lib/schema/visualizationTypes";
import { getFrequencyColor, getIdentityColor, type LexicalColorMode } from "@/lib/theme/lexicalColoring";
import { ayahFocusId } from "@/lib/viz/focusId";
import { motionSafeDuration, prefersReducedMotion } from "@/lib/viz/motionPrefs";
import { useVisibleArea } from "@/lib/viz/useVisibleArea";
import VizHelpNotes from "@/components/ui/VizHelpNotes";
import { dragBy, easeWheel, EDGE_ROOM, keepInView, mix, nearestTurn, WHEEL_DIRECT, zoomAt, type Camera, type ZoomLimits } from "./radialSura/camera";
import { drawFar, drawRing, keepLines, LANDING_FROM, TEXT_FROM, type FarPicture, type LineImages, type RingScene, type RingState } from "./radialSura/draw";
import { backgroundWeb, buildRing, hitRing, rootLinks, type RingWord, type RootLink } from "./radialSura/layout";

interface RadialSuraMapProps {
  tokens: CorpusToken[];
  suraId: number;
  suraNameArabic: string;
  onTokenHover: (tokenId: string | null) => void;
  onTokenFocus: (tokenId: string) => void;
  onRootSelect?: (root: string | null) => void;
  highlightRoot?: string | null;
  /** The app's selected ayah. Followed as it changes; the camera moves to it once, on entry. */
  focusAyah?: number | null;
  theme?: "light" | "dark";
  lexicalColorMode?: LexicalColorMode;
}

const WEB_CAP = 420;
/** A press that travels less than this is a tap. */
const TAP_SLOP = 6;
const NO_HOVER = { ayah: null, word: null } as { ayah: number | null; word: RingWord | null };

type Mode = "fit" | "focus" | "free";

export default function RadialSuraMap({
  tokens,
  suraId,
  suraNameArabic,
  onTokenHover,
  onTokenFocus,
  onRootSelect,
  highlightRoot = null,
  focusAyah = null,
  theme = "dark",
  lexicalColorMode = "theme",
}: RadialSuraMapProps) {
  const t = useTranslations("Visualizations.RadialSura");
  const ts = useTranslations("Visualizations.Shared");
  const locale = useLocale();
  const portalTarget = usePortalTarget("viz-sidebar-portal");
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const area = useVisibleArea(boxRef);
  const [selectedAyah, setSelectedAyah] = useState<number | null>(focusAyah);
  const [hover, setHover] = useState(NO_HOVER);
  const [fonts, setFonts] = useState<{ quran: string; ui: string } | null>(null);

  /* ── What is drawn ── */

  // `tokens` gets a new reference with every streamed batch, for any surah;
  // rebuild only when this surah's own words, roots or lemmas have changed.
  const own = useMemo(() => tokens.filter((token) => token.sura === suraId), [tokens, suraId]);
  const ownKey = `${suraId}:${own.length}:${own[own.length - 1]?.id ?? ""}:${own.reduce((n, token) => n + (token.root ? 1 : 0), 0)}`;
  const words = useMemo(() => own, [ownKey]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let live = true;
    const quran = getComputedStyle(box.querySelector(".ring-quran-face")!).fontFamily;
    const ui = getComputedStyle(box).fontFamily;
    void Promise.allSettled([document.fonts.load(`20px ${quran}`, "الله"), document.fonts.load(`500 12px ${ui}`)]).then(() => {
      if (live) setFonts({ quran, ui });
    });
    return () => {
      live = false;
    };
  }, []);

  // On a phone the lines are kept short enough to read one across the screen.
  const maxLine = area.width > 0 ? Math.max(14, Math.min(44, Math.floor((area.width * 0.9) / 18 / 2) * 2)) : 0;
  const ring = useMemo(() => {
    if (!fonts || !maxLine) return null;
    const pen = document.createElement("canvas").getContext("2d");
    if (!pen) return null;
    pen.font = `100px ${fonts.quran}`;
    return buildRing(words, (text) => pen.measureText(text).width / 100, maxLine);
  }, [words, fonts, maxLine]);

  const roots = useMemo(() => {
    const { links, ayahsByRoot, countByRoot } = rootLinks(words);
    const linksByRoot = new Map<string, RootLink[]>();
    for (const link of links) {
      const list = linksByRoot.get(link.root);
      if (list) list.push(link);
      else linksByRoot.set(link.root, [link]);
    }
    return { linksByRoot, ayahsByRoot, countByRoot, web: backgroundWeb(links, countByRoot, WEB_CAP), most: Math.max(1, ...countByRoot.values()) };
  }, [words]);

  const ayahCount = ring?.ayahs.length ?? 0;
  const shownRoot = hover.word?.token.root || highlightRoot;
  const hubLines = useMemo(() => {
    const ayahs = shownRoot ? roots.ayahsByRoot.get(shownRoot) : undefined;
    if (!shownRoot || !ayahs) return [t("hubSize", { words: words.length, ayahs: ayahCount })];
    return [shownRoot, t("matchSummary", { matchCount: roots.countByRoot.get(shownRoot) ?? 0, matchAyahCount: ayahs.length })];
  }, [shownRoot, roots, words.length, ayahCount, t]);

  const scene = useMemo<RingScene | null>(() => {
    if (!ring || !fonts) return null;
    const colors = resolveVisualizationTheme(theme);
    const byRoot = new Map<string, string>();
    const quiet = theme === "dark" ? "#6f7d80" : "#8d958f";
    const colorOf = (word: RingWord) => {
      const { root, pos } = word.token;
      if (lexicalColorMode === "theme") return getNodeColor(pos);
      if (!root) return quiet;
      let color = byRoot.get(root);
      if (!color) {
        color =
          lexicalColorMode === "frequency"
            ? getFrequencyColor(Math.log1p(roots.countByRoot.get(root) ?? 1) / Math.log1p(roots.most), theme)
            : getIdentityColor(root, theme);
        byRoot.set(root, color);
      }
      return color;
    };
    return {
      ring,
      web: roots.web,
      linksByRoot: roots.linksByRoot,
      colorOf,
      title: suraNameArabic,
      subtitle: locale === "ar" ? "" : surahDisplayName(suraId, locale),
      lines: hubLines,
      quranFont: fonts.quran,
      uiFont: fonts.ui,
      ink: colors.foreground,
      muted: colors.textColors.secondary,
      accent: colors.accent,
      thread: colors.accentSecondary,
    };
  }, [ring, fonts, theme, lexicalColorMode, roots, suraNameArabic, locale, suraId, hubLines]);

  /* ── Drawing: one frame at a time, outside React ── */

  const camera = useRef<Camera>({ k: 1, x: 0, y: 0, turn: 0 });
  const mode = useRef<Mode>("fit");
  const frame = useRef(0);
  const flight = useRef(0);
  /** The reading-size end of a long flight under way: its text is made once, for that size. */
  const flightK = useRef<number | null>(null);
  /** A wheel notch on its way: `done` of `goal` (logs of the zoom factor) applied to `from`, about the pointer. */
  const glide = useRef<{ from: Camera; x: number; y: number; done: number; goal: number; speed: number; at: number } | null>(null);
  /** Whatever moves the camera next stops a flight, a flick or a wheel notch at once. */
  const halt = useCallback(() => {
    cancelAnimationFrame(flight.current);
    flightK.current = null;
    glide.current = null;
  }, []);
  const sceneRef = useRef<RingScene | null>(null);
  const stateRef = useRef<RingState>({ pinnedRoot: null, hoverRoot: null, selectedAyah: null, hoverAyah: null, hoverWord: null });

  const far = useRef<FarPicture | null>(null);
  const lines = useRef<LineImages | null>(null);
  const settled = useRef<number | undefined>(undefined);
  const lastView = useRef<Camera | null>(null);
  /** The frame to come was asked for by a wheel or a pinch. */
  const zooming = useRef(false);

  const paint = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx || !sceneRef.current) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
      }
      // A changed camera means a gesture or a flight; draw it sharp once it rests.
      const moving = lastView.current !== null && lastView.current !== camera.current;
      // A zoom passes reading size as a flight lands: strokes below it, the text coming in just above.
      const nearing = moving && zooming.current && camera.current.k < TEXT_FROM * 1.15;
      zooming.current = false;
      lastView.current = camera.current;
      far.current = drawFar(far.current, ratio, camera.current, sceneRef.current, stateRef.current, moving, nearing);
      const landing = moving ? flightK.current : null;
      lines.current = keepLines(lines.current, camera.current, sceneRef.current, stateRef.current, moving, landing);
      drawRing(ctx, width, height, ratio, camera.current, sceneRef.current, stateRef.current, far.current, lines.current, landing ?? (nearing ? TEXT_FROM / LANDING_FROM : null));
      if (moving) {
        window.clearTimeout(settled.current);
        settled.current = window.setTimeout(() => paintRef.current(), 90);
      }
    });
  }, []);
  const paintRef = useRef(paint);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      halt();
      window.clearTimeout(settled.current);
      frame.current = 0;
    },
    [halt]
  );
  // A notch still on its way belongs to the surah it was turned on.
  useEffect(() => halt, [halt, suraId]);

  useEffect(() => {
    sceneRef.current = scene;
    stateRef.current = { ...stateRef.current, pinnedRoot: highlightRoot, selectedAyah };
    paint();
  }, [scene, highlightRoot, selectedAyah, area.boxWidth, area.boxHeight, paint]);

  /* ── Camera ── */

  const limits = useMemo(() => {
    if (!ring || !area.width) return null;
    const fitK = Math.min(38, (Math.min(area.width, area.height) / 2 - 10) / (ring.outer + 0.5));
    const read = Math.max(16, Math.min(24, (area.width * 0.9) / Math.min(ring.lineLength, 44)));
    return {
      fit: { k: fitK, x: area.x + area.width / 2, y: area.y + area.height / 2, turn: 0 },
      read: Math.max(read, fitK),
      max: Math.max(40, fitK * 1.6),
      inner: ring.inner,
      outer: ring.outer,
      // Short lines sit in the middle of a wide screen rather than against its side.
      edge: area.x + area.width - Math.max(6, (area.width - (ring.lineLength + EDGE_ROOM) * Math.max(read, fitK)) / 2),
    };
  }, [ring, area]);
  const limitsRef = useRef(limits);
  const ringRef = useRef(ring);
  useEffect(() => {
    limitsRef.current = limits;
    ringRef.current = ring;
  }, [limits, ring]);

  const flyTo = useCallback(
    (to: Camera, ms: number) => {
      halt();
      const from = camera.current;
      const target = { ...to, turn: from.turn + nearestTurn(to.turn - from.turn) };
      const duration = motionSafeDuration(ms);
      if (duration <= 0) {
        camera.current = to;
        paint();
        return;
      }
      // Between the whole ring and one ayah the words change size many times
      // over: they fly as strokes, and are written once, near the reading end.
      const near = Math.max(from.k, to.k);
      if (near >= TEXT_FROM && near / Math.min(from.k, to.k) > 1.6) flightK.current = near;
      const began = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, Math.max(0, (now - began) / duration));
        camera.current = p === 1 ? to : mix(from, target, p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
        if (p === 1) flightK.current = null;
        paint();
        if (p < 1) flight.current = requestAnimationFrame(tick);
      };
      flight.current = requestAnimationFrame(tick);
    },
    [halt, paint]
  );

  const showAll = useCallback(
    (ms: number) => {
      if (!limitsRef.current) return;
      mode.current = "fit";
      flyTo(limitsRef.current.fit, ms);
    },
    [flyTo]
  );

  /** Bring an ayah to reading size with its lines level, starting at the right as Arabic does. */
  const showAyah = useCallback(
    (number: number, ms: number) => {
      const at = limitsRef.current;
      const shape = ringRef.current;
      const ayah = shape?.byAyah.get(number);
      if (!at || !shape || !ayah) return;
      if (at.fit.k >= TEXT_FROM + 2) return showAll(ms); // a short surah is readable whole
      mode.current = "focus";
      const k = at.read;
      flyTo({ k, x: at.edge + (shape.inner - EDGE_ROOM) * k, y: at.fit.y, turn: nearestTurn(Math.PI - ayah.mid) }, ms);
    },
    [flyTo, showAll]
  );

  // Frame the ring on entry, or the ayah a link names; afterwards keep whatever
  // the reader is looking at framed as panels open and close around it.
  const complete = ayahCount >= (SURAH_NAMES[suraId]?.verses ?? 1);
  const framed = useRef<number | null>(null);
  useEffect(() => {
    if (!limits || !complete) return;
    if (framed.current !== suraId) {
      framed.current = suraId;
      if (focusAyah) showAyah(focusAyah, 0);
      else showAll(0);
    } else if (mode.current === "fit") showAll(220);
    else if (mode.current === "focus" && selectedAyah) showAyah(selectedAyah, 220);
    // The selection itself does not move the camera; its own handlers do.
  }, [limits, complete, suraId]);

  useEffect(() => {
    setSelectedAyah(focusAyah);
  }, [focusAyah, suraId]);

  /* ── Selection ── */

  const emitHover = useRestingHover(onTokenHover);
  const settleHover = useRestingHover(
    useCallback((key: string | null) => {
      const shape = ringRef.current;
      if (!key || !shape) return setHover(NO_HOVER);
      const [ayah, id] = key.split("|");
      setHover({ ayah: Number(ayah), word: shape.words.find((word) => word.token.id === id) ?? null });
    }, [])
  );

  const hoverAt = useCallback(
    (x: number, y: number) => {
      const shape = ringRef.current;
      if (!shape) return;
      const { k, x: cx, y: cy, turn } = camera.current;
      const hit = hitRing(shape, Math.hypot(x - cx, y - cy) / k, Math.atan2(y - cy, x - cx), turn, 28 / k);
      const word = hit?.word && k >= TEXT_FROM ? hit.word : null;
      const ayah = hit?.ayah.ayah ?? null;
      const now = stateRef.current;
      if (now.hoverAyah === ayah && now.hoverWord === (word?.token.id ?? null)) return;
      stateRef.current = { ...now, hoverAyah: ayah, hoverWord: word?.token.id ?? null, hoverRoot: word?.token.root || null };
      if (canvasRef.current) canvasRef.current.style.cursor = ayah ? "pointer" : "grab";
      settleHover(ayah ? `${ayah}|${word?.token.id ?? ""}` : null);
      emitHover(ayah ? (word?.token.id ?? ayahFocusId(suraId, ayah)) : null);
      paint();
    },
    [emitHover, settleHover, paint, suraId]
  );

  const clearHover = useCallback(() => {
    const now = stateRef.current;
    if (!now.hoverAyah && !now.hoverWord) return;
    stateRef.current = { ...now, hoverAyah: null, hoverWord: null, hoverRoot: null };
    settleHover(null);
    emitHover(null);
    paint();
  }, [emitHover, settleHover, paint]);

  /** The pointer came onto the card: the ayah it shows stays in hand, whatever the way there passed over. */
  const holdHover = useCallback(
    (ayah: number) => {
      stateRef.current = { ...stateRef.current, hoverAyah: ayah, hoverWord: null, hoverRoot: null };
      settleHover(`${ayah}|`);
      emitHover(ayahFocusId(suraId, ayah));
      paint();
    },
    [emitHover, settleHover, paint, suraId]
  );

  const chooseAyah = useCallback(
    (ayah: number) => {
      setSelectedAyah(ayah);
      onTokenFocus(ayahFocusId(suraId, ayah));
      showAyah(ayah, 650);
    },
    [onTokenFocus, showAyah, suraId]
  );

  const chooseWord = useCallback(
    (word: RingWord) => {
      setSelectedAyah(word.token.ayah);
      if (word.token.root) onRootSelect?.(word.token.root);
      onTokenFocus(word.token.id);
    },
    [onRootSelect, onTokenFocus]
  );

  const tapAt = useCallback(
    (x: number, y: number) => {
      const shape = ringRef.current;
      if (!shape) return;
      const { k, x: cx, y: cy, turn } = camera.current;
      const hit = hitRing(shape, Math.hypot(x - cx, y - cy) / k, Math.atan2(y - cy, x - cx), turn, 40 / k);
      if (!hit) setSelectedAyah(null); // the chosen root stays: only its own chip lets it go
      else if (hit.word && k >= TEXT_FROM) chooseWord(hit.word);
      else chooseAyah(hit.ayah.ayah);
    },
    [chooseAyah, chooseWord]
  );

  /* ── Pointer, wheel and keyboard ── */

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const down = new Map<number, { x: number; y: number }>();
    let travelled = 0;
    let speed = { x: 0, y: 0, at: 0 };
    const place = (event: { clientX: number; clientY: number }) => {
      const rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const reading = () => camera.current.k >= TEXT_FROM && camera.current.k > (limitsRef.current?.fit.k ?? 0) * 1.05;
    const drag = (x: number, y: number, dx: number, dy: number) => {
      const next = dragBy(camera.current, x, y, dx, dy, reading());
      camera.current = limitsRef.current ? keepInView(next, limitsRef.current) : next;
    };
    const zoom = (x: number, y: number, factor: number) => {
      if (!limitsRef.current) return;
      halt();
      zoomed(zoomAt(camera.current, x, y, factor, limitsRef.current), limitsRef.current);
    };
    const zoomed = (to: Camera, at: ZoomLimits) => {
      camera.current = to;
      mode.current = to.k <= at.fit.k * 1.001 ? "fit" : "free";
      zooming.current = true;
      paint();
    };
    const easeOn = (now: number) => {
      const on = glide.current;
      const at = limitsRef.current;
      if (!on || !at) return;
      const { left, speed } = easeWheel(on.goal - on.done, on.speed, Math.min(50, Math.max(0, now - on.at)));
      on.done = on.goal - left;
      on.speed = speed;
      on.at = now;
      // Always one zoom from where the notch began: many small ones could end elsewhere.
      zoomed(zoomAt(on.from, on.x, on.y, Math.exp(on.done), at), at);
      if (left === 0) glide.current = null;
      else flight.current = requestAnimationFrame(easeOn);
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const at = limitsRef.current;
      if (!at) return;
      const unit = event.deltaMode === 1 ? 16 : 1;
      const { x, y } = place(event);
      const step = -Math.max(-240, Math.min(240, event.deltaY * unit)) * (event.ctrlKey ? 0.01 : 0.0018);
      const on = glide.current;
      // A pinch and a trackpad's small steps are smooth as they come; a wheel's notch is
      // eased. Only a wheel counts in lines (Firefox: three a notch).
      if (event.ctrlKey || prefersReducedMotion() || (!on && event.deltaMode === 0 && Math.abs(step) < WHEEL_DIRECT)) return zoom(x, y, Math.exp(step));
      const same = on && Math.hypot(on.x - x, on.y - y) < 1;
      const from = same ? on.from : camera.current;
      const left = (on ? on.goal - on.done : 0) + step;
      // Past either end there is nothing to ease towards.
      const goal = Math.max(Math.log(at.fit.k / from.k), Math.min(Math.log(at.max / from.k), (same ? on.done : 0) + left));
      if (on) {
        glide.current = { ...on, from, x, y, done: same ? on.done : 0, goal };
        return;
      }
      halt();
      glide.current = { from, x, y, done: 0, goal, speed: 0, at: performance.now() };
      flight.current = requestAnimationFrame(easeOn);
    };
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      halt();
      canvas.setPointerCapture(event.pointerId);
      down.set(event.pointerId, place(event));
      travelled = down.size > 1 ? TAP_SLOP + 1 : 0;
      speed = { x: 0, y: 0, at: event.timeStamp };
    };
    const onMove = (event: PointerEvent) => {
      const now = place(event);
      const before = down.get(event.pointerId);
      if (!before) {
        if (event.pointerType === "mouse" || event.pointerType === "pen") hoverAt(now.x, now.y);
        return;
      }
      if (down.size === 1) {
        const dx = now.x - before.x;
        const dy = now.y - before.y;
        travelled += Math.hypot(dx, dy);
        down.set(event.pointerId, now);
        if (travelled <= TAP_SLOP) return;
        clearHover();
        canvas.style.cursor = "grabbing";
        mode.current = "free";
        drag(now.x, now.y, dx, dy);
        const gap = Math.max(1, event.timeStamp - speed.at);
        speed = { x: speed.x * 0.6 + (dx / gap) * 0.4, y: speed.y * 0.6 + (dy / gap) * 0.4, at: event.timeStamp };
        paint();
        return;
      }
      const [first, second] = [...down.keys()];
      if (event.pointerId !== first && event.pointerId !== second) return;
      const a0 = down.get(first)!;
      const b0 = down.get(second)!;
      down.set(event.pointerId, now);
      const a1 = down.get(first)!;
      const b1 = down.get(second)!;
      const x = (a1.x + b1.x) / 2;
      const y = (a1.y + b1.y) / 2;
      camera.current = { ...camera.current, x: camera.current.x + x - (a0.x + b0.x) / 2, y: camera.current.y + y - (a0.y + b0.y) / 2 };
      zoom(x, y, Math.hypot(a1.x - b1.x, a1.y - b1.y) / Math.max(1, Math.hypot(a0.x - b0.x, a0.y - b0.y)));
    };
    const onUp = (event: PointerEvent) => {
      const at = down.get(event.pointerId);
      if (!at) return;
      down.delete(event.pointerId);
      canvas.style.cursor = "grab";
      if (event.type === "pointercancel" || down.size > 0) return;
      if (travelled <= TAP_SLOP) return tapAt(at.x, at.y);
      // Let a flick run on a little, as a dial or a page would.
      if (prefersReducedMotion() || event.timeStamp - speed.at > 60 || Math.hypot(speed.x, speed.y) < 0.15) return;
      let { x: vx, y: vy } = speed;
      let last = performance.now();
      const glide = (time: number) => {
        const dt = Math.min(40, Math.max(0, time - last));
        last = time;
        drag(at.x, at.y, vx * dt, vy * dt);
        paint();
        const slow = Math.exp(-dt / 220);
        vx *= slow;
        vy *= slow;
        if (Math.hypot(vx, vy) > 0.02) flight.current = requestAnimationFrame(glide);
      };
      flight.current = requestAnimationFrame(glide);
    };
    // The card lies over the picture: going onto it keeps the ayah it shows, so that a long one can be scrolled.
    const onLeave = (event: PointerEvent) => {
      if (!(event.relatedTarget as Element | null)?.closest?.('[data-testid="ring-ayah-card"]')) clearHover();
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("pointerleave", onLeave);
    return () => {
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
    };
  }, [clearHover, halt, hoverAt, paint, tapAt]);

  const zoomIn = useCallback(() => {
    const at = limitsRef.current;
    if (!at) return;
    if (camera.current.k < at.read * 0.98) {
      showAyah(selectedAyah ?? (highlightRoot ? roots.ayahsByRoot.get(highlightRoot)?.[0] : undefined) ?? 1, 650);
    } else {
      mode.current = "free";
      flyTo(zoomAt(camera.current, at.fit.x, at.fit.y, 1.3, at), 200);
    }
  }, [flyTo, highlightRoot, roots, selectedAyah, showAyah]);
  const zoomOut = useCallback(() => {
    const at = limitsRef.current;
    if (!at) return;
    if (camera.current.k > at.read * 1.05) {
      mode.current = "free";
      flyTo(zoomAt(camera.current, at.fit.x, at.fit.y, 1 / 1.3, at), 200);
    } else showAll(550);
  }, [flyTo, showAll]);

  const onKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !ayahCount) return;
    const step = { ArrowDown: 1, ArrowLeft: 1, ArrowUp: -1, ArrowRight: -1 }[event.key];
    if (step) chooseAyah(selectedAyah ? ((selectedAyah - 1 + step + ayahCount) % ayahCount) + 1 : step > 0 ? 1 : ayahCount);
    else if (event.key === "Home") chooseAyah(1);
    else if (event.key === "End") chooseAyah(ayahCount);
    else if (event.key === "+" || event.key === "=") zoomIn();
    else if (event.key === "-") zoomOut();
    else if (event.key === "0") showAll(550);
    else return;
    event.preventDefault();
  };

  /* ── Image export ── */

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    return registerCanvasExport(canvas, ({ scope, scale, background }) => {
      const out = document.createElement("canvas");
      const whole = scope === "full-graph";
      const width = whole ? 1200 : canvas.clientWidth;
      const height = whole ? 1200 : canvas.clientHeight;
      out.width = width * scale;
      out.height = height * scale;
      const ctx = out.getContext("2d");
      const drawn = sceneRef.current;
      if (!ctx || !drawn) throw new Error("Nothing to export yet.");
      const view = whole ? { k: 560 / drawn.ring.outer, x: 600, y: 600, turn: 0 } : camera.current;
      drawRing(ctx, width, height, scale, view, drawn, { ...stateRef.current, hoverAyah: null, hoverRoot: null, hoverWord: null });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "destination-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, out.width, out.height);
      return out;
    });
  }, []);

  /* ── The ayah under the pointer, or the chosen one ── */

  const cardAyah = hover.ayah ?? selectedAyah;
  const [ayahText, setAyahText] = useState<{ ayah: number; text: string } | null>(null);
  useEffect(() => {
    if (!cardAyah) return;
    let live = true;
    void getAyah(suraId, cardAyah).then((record) => {
      if (live) setAyahText(record ? { ayah: cardAyah, text: record.textUthmani } : null);
    });
    return () => {
      live = false;
    };
  }, [cardAyah, suraId]);
  const cardRoots = useMemo(() => {
    const seen = new Set<string>();
    for (const word of words) if (word.ayah === cardAyah && word.root) seen.add(word.root);
    return [...seen];
  }, [words, cardAyah]);

  const surahName = surahDisplayName(suraId, locale);
  const legend =
    lexicalColorMode === "theme"
      ? ([["N", ts("noun")], ["V", ts("verb")], ["ADJ", ts("adjective")], ["P", ts("particle")]] as const).map(([pos, label]) => [getNodeColor(pos), label])
      : lexicalColorMode === "frequency"
        ? [[getFrequencyColor(0.2, theme), ts("lowerFrequency")], [getFrequencyColor(0.9, theme), ts("higherFrequency")]]
        : [[getIdentityColor("radial-identity", theme), ts("rootIdentity")]];

  return (
    <section className="ring-view" data-theme={theme}>
      {portalTarget &&
        createPortal(
          <div className="viz-left-stack">
            <div className="viz-left-panel viz-zoom-panel">
              <div className="viz-zoom-row">
                <button type="button" className="viz-zoom-btn" onClick={zoomIn} aria-label={t("zoomIn")}>+</button>
                <button type="button" className="viz-zoom-btn" onClick={zoomOut} aria-label={t("zoomOut")}>&minus;</button>
                <button type="button" className="viz-zoom-reset-btn" onClick={() => showAll(550)}>{t("wholeSurah")}</button>
              </div>
            </div>
            {cardAyah && (
              <div key={cardAyah} className="viz-left-panel" data-testid="ring-ayah-card" onPointerEnter={(event) => event.pointerType === "mouse" && holdHover(cardAyah)} onPointerLeave={clearHover}>
                <div className="viz-tooltip-title">{surahName} {cardAyah}</div>
                {ayahText?.ayah === cardAyah && <p className="arabic-text" lang="ar" dir="rtl" style={{ margin: "8px 0", fontSize: "1.3rem", lineHeight: 1.9 }}>{ayahText.text}</p>}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {cardRoots.map((root) => (
                    <button
                      key={root}
                      type="button"
                      lang="ar"
                      className="arabic-text"
                      aria-pressed={root === highlightRoot}
                      onClick={() => onRootSelect?.(root)}
                      style={{ minHeight: 32, padding: "0 10px", borderRadius: 10, border: `1px solid ${root === highlightRoot ? "var(--accent)" : "var(--line)"}`, background: "transparent", color: "var(--ink)", fontSize: "1rem", cursor: "pointer" }}
                    >
                      {root}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="viz-legend" data-tour-id="viz-legend">
              <span className="viz-legend-title">{ts("legend")}</span>
              {legend.map(([color, label]) => (
                <div key={label} className="viz-legend-item">
                  <div className="viz-legend-dot" style={{ background: color }} />
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </div>,
          portalTarget
        )}
      <VizHelpNotes content={{
          title: t("Help.title"),
          description: t("Help.description"),
          sections: [
            { label: t("Help.wordsLabel"), text: t("Help.wordsText") },
            { label: t("Help.arcsLabel"), text: t("Help.arcsText") },
            { label: t("Help.navLabel"), text: t("Help.navText") },
          ],
        }}
      />
      <div ref={boxRef} className="ring-box">
        <span className="ring-quran-face" aria-hidden />
        <canvas
          ref={canvasRef}
          className="radial-sura-map"
          role="application"
          tabIndex={0}
          aria-label={t("canvasLabel", { surah: surahName, ayahs: ayahCount })}
          data-ayahs={ayahCount}
          onKeyDown={onKeyDown}
        />
        <p className="ring-status" role="status">
          {selectedAyah && ayahText?.ayah === selectedAyah ? `${surahName} ${selectedAyah}. ${ayahText.text}` : ""}
        </p>
      </div>
      <style jsx>{`
        .ring-view,
        .ring-box {
          position: absolute;
          inset: 0;
        }
        .ring-quran-face {
          position: absolute;
          font-family: var(--font-arabic, "Amiri"), "Amiri", serif;
        }
        canvas {
          display: block;
          width: 100%;
          height: 100%;
          cursor: grab;
          touch-action: none;
          user-select: none;
          -webkit-tap-highlight-color: transparent;
        }
        canvas:focus-visible {
          outline: 2px solid var(--selection);
          outline-offset: -4px;
        }
        .ring-status {
          position: absolute;
          width: 1px;
          height: 1px;
          margin: -1px;
          overflow: hidden;
          clip-path: inset(50%);
        }
      `}</style>
    </section>
  );
}
