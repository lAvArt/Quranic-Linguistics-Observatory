"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { READER_MODE } from "@/lib/config/siteNav";
import { vizCatalogEntry } from "@/lib/config/vizCatalog";
import { surahDisplayName } from "@/lib/data/surahData";
import { renderableVizMode } from "@/lib/hooks/useVizModeState";
import type { CorpusToken } from "@/lib/schema/types";
import type { VisualizationMode } from "@/lib/schema/visualizationTypes";
import { carry, lastPress, notePress } from "@/lib/thread/carry";
import { stepsFor, type Step, type Thing } from "@/lib/thread/steps";
import { arrived, pushed, replaced, startTrail, stopOf, type Trail } from "@/lib/thread/trail";
import { getVisibleArea } from "@/lib/viz/fitToView";
import { parseAyahFocusId } from "@/lib/viz/focusId";
import type { ThreadStop } from "./ThreadBar";

interface ThreadInput {
  vizMode: VisualizationMode;
  selectedSurahId: number;
  selectedRoot: string | null;
  /** The focused word; for a whole ayah, the word that stands for it. */
  focusedToken: CorpusToken | null;
  /** `S:A:W` for a word, `S:A:0` for a whole ayah. */
  focusedTokenId: string | null;
  focusedAyah: { sura: number; ayah: number } | null;
  allTokens: CorpusToken[];
  takeStep: (step: Step) => void;
  /** The picture: presses in it are remembered, and the next one is looked for in it. */
  viewport: React.RefObject<HTMLElement | null>;
}

type Pressed = "focus" | "root" | "surah";

/**
 * The thread through the views: which thing the reader holds, the steps it
 * offers, and the trail of stops, kept in step with the browser's history.
 */
export function useThread({ vizMode, selectedSurahId, selectedRoot, focusedToken, focusedTokenId, focusedAyah, allTokens, takeStep, viewport }: ThreadInput) {
  const t = useTranslations("Thread");
  const tCatalog = useTranslations("VizCatalog");
  const tReader = useTranslations("Visualizations.AyahDependency.Reader");
  const locale = useLocale();

  /* ── The thing: whatever was pressed last ── */

  const focusKey = focusedAyah ? focusedTokenId : null;
  const wholeAyah = parseAyahFocusId(focusedTokenId) !== null;
  const [pressed, setPressed] = useState<Pressed | null>(null);
  const seen = useRef({ focusKey, root: selectedRoot, surah: selectedSurahId });
  // What changes while the link is being read was pressed by nobody.
  const touched = useRef(false);
  useEffect(() => {
    const touch = () => {
      touched.current = true;
    };
    document.addEventListener("pointerdown", touch, true);
    document.addEventListener("keydown", touch, true);
    return () => {
      document.removeEventListener("pointerdown", touch, true);
      document.removeEventListener("keydown", touch, true);
    };
  }, []);
  useEffect(() => {
    const was = seen.current;
    seen.current = { focusKey, root: selectedRoot, surah: selectedSurahId };
    if (!touched.current) return;
    // A word brings its root along; the word is what was pressed.
    if (focusKey && focusKey !== was.focusKey) setPressed("focus");
    else if (selectedRoot && selectedRoot !== was.root) setPressed("root");
    // A surah counts as pressed only where the picture is about one; elsewhere
    // it changes as the link is read, with nobody pressing.
    else if (selectedSurahId !== was.surah && vizCatalogEntry(vizMode)?.group === "surah") setPressed("surah");
  }, [focusKey, selectedRoot, selectedSurahId, vizMode]);

  const thing = useMemo<Thing | null>(() => {
    const focus: Thing | null = !focusedAyah
      ? null
      : focusedToken && !wholeAyah
        ? { kind: "word", tokenId: focusedToken.id, root: focusedToken.root || null, sura: focusedToken.sura, ayah: focusedToken.ayah }
        : { kind: "ayah", sura: focusedAyah.sura, ayah: focusedAyah.ayah };
    const root: Thing | null = selectedRoot ? { kind: "root", root: selectedRoot } : null;
    const surah: Thing = { kind: "surah", sura: selectedSurahId };
    if (pressed === "focus" && focus) return focus;
    if (pressed === "root" && root) return root;
    if (pressed === "surah") return surah;
    // Nothing pressed yet, or what was pressed has been let go: what the link
    // names, else nothing, and the line says what the picture is.
    return root ?? focus;
  }, [pressed, focusedToken, wholeAyah, focusedAyah, selectedRoot, selectedSurahId]);

  const surahsOfRoot = useMemo(() => {
    const map = new Map<string, Set<number>>();
    for (const token of allTokens) {
      if (!token.root) continue;
      let surahs = map.get(token.root);
      if (!surahs) map.set(token.root, (surahs = new Set()));
      surahs.add(token.sura);
    }
    return map;
  }, [allTokens]);

  const steps = useMemo(
    () => stepsFor(thing, { mode: vizMode, surahId: selectedSurahId, rootInSurah: (root, surah) => surahsOfRoot.get(root)?.has(surah) ?? false }),
    [thing, vizMode, selectedSurahId, surahsOfRoot],
  );

  /** The thing in a few words, and shorter still for its flight. */
  const [thingLabel, thingShort] = useMemo<[string | null, string]>(() => {
    if (!thing) return [null, ""];
    if (thing.kind === "root") return [t("thing.root", { root: thing.root }), thing.root];
    if (thing.kind === "word") return [t("thing.word", { word: focusedToken?.text ?? "" }), focusedToken?.text ?? ""];
    if (thing.kind === "ayah") {
      const ref = `${thing.sura}:${thing.ayah}`;
      return [t("thing.ayah", { ref }), ref];
    }
    const name = surahDisplayName(thing.sura, locale);
    return [t("thing.surah", { surah: name }), name];
  }, [thing, focusedToken, locale, t]);

  /* ── Carrying the eye ── */

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onDown = (event: PointerEvent) => notePress(event.clientX, event.clientY);
    el.addEventListener("pointerdown", onDown, true);
    return () => el.removeEventListener("pointerdown", onDown, true);
  }, [viewport]);

  const stopCarry = useRef<() => void>(() => {});
  useEffect(() => () => stopCarry.current(), []);

  const onStep = useCallback(
    (step: Step, from?: { x: number; y: number }) => {
      const el = viewport.current;
      const start = lastPress() ?? from;
      if (el && start && thingShort) {
        const area = getVisibleArea(el);
        const box = el.getBoundingClientRect();
        stopCarry.current();
        const shell = el.closest("[data-view]");
        stopCarry.current = carry(
          thingShort,
          start,
          { x: box.left + area.x + area.width / 2, y: box.top + area.y + area.height / 2 },
          el,
          () => shell?.getAttribute("data-view") === step.mode,
        );
      }
      takeStep(step);
    },
    [takeStep, thingShort, viewport],
  );

  /* ── The trail: one stop a history entry ── */

  const [trail, setTrail] = useState<Trail>(() => startTrail(typeof window === "undefined" ? "" : window.location.search));
  const trailRef = useRef(trail);
  useEffect(() => {
    trailRef.current = trail;
  }, [trail]);
  const awaited = useRef<number | null>(null);

  /** The address bar was written: a new entry, or the current one completed. */
  const noteUrlWrite = useCallback((query: string, method: "push" | "replace") => {
    setTrail((now) => (method === "push" ? pushed(now, query) : replaced(now, query)));
  }, []);

  /** Back, Forward, or a walk along the trail landed on another entry. */
  const noteArrival = useCallback((query: string) => {
    const expected = awaited.current;
    awaited.current = null;
    setTrail((now) => arrived(now, query, expected));
  }, []);

  const goTo = useCallback((index: number) => {
    const distance = index - trailRef.current.index;
    if (!distance) return;
    awaited.current = index;
    window.history.go(distance);
  }, []);

  const stops = useMemo<ThreadStop[]>(
    () =>
      trail.stops.map((query) => {
        const stop = stopOf(query);
        const mode = renderableVizMode(stop.mode);
        const entry = mode ? vizCatalogEntry(mode) : undefined;
        if (!mode || !entry) return { label: t("stopUnknown") };
        // The reader has two faces, each a stop of its own: they are named as its own switch names them.
        const view = mode === READER_MODE ? tReader(stop.words ? "showWords" : "showText") : tCatalog(`${mode}.name` as "radial-sura.name");
        const place =
          entry.group === "surah" && stop.surahId
            ? entry.needs === "ayah" && stop.ayah
              ? `${surahDisplayName(stop.surahId, locale)} ${stop.ayah}`
              : surahDisplayName(stop.surahId, locale)
            : null;
        // Two stops in one surah differ by the root chosen there: name it too.
        const about = [place, stop.root].filter(Boolean).join(" · ") || null;
        return { label: about ? t("stop", { view, about }) : view };
      }),
    [trail.stops, locale, t, tCatalog, tReader],
  );

  const invite = t(`invite.${vizMode}` as "invite.radial-sura");

  return { thing: thingLabel, thingKind: thing?.kind ?? null, steps, onStep, invite, stops, index: trail.index, goTo, noteUrlWrite, noteArrival };
}
