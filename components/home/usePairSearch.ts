"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { OccurrenceAyah } from "@/lib/corpus/occurrencesClient";
import { lookupLemma, type LemmaFormStats } from "@/lib/corpus/lemmaFormStatsClient";
import { isNameHit, type HomeHit } from "./rankHomeHits";

/** ayah = exact shared ayah · w5 = within ±5 words · adjacent = ayah ±1. */
export type PairWindow = "ayah" | "w5" | "adjacent";

interface PairResult {
  count: number;
  xOccurrences: number;
  surahs: number;
  first: { sura: number; ayah: number } | null;
  top: [number, number, number][];
  hist: number[];
  ayahs: { sura: number; ayah: number; word: number; text: string }[];
}

/**
 * Correlation search — the home half of the الجوار idea. A companion word
 * typed here is answered with the ayahs where it stands WITH the current
 * result. Computed server-side (/api/corpus/cooccurrence): the home page
 * carries no corpus by design, and the offline indexes cap refs at 10 per
 * entry, so client-side intersection would break on any word with more than
 * ten occurrences — إنسان alone has 71.
 */
export function usePairSearch(active: HomeHit | null, drillIdx: LemmaFormStats | null) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  /** The debounced companion word the shown result answers. */
  const [term, setTerm] = useState("");
  const [result, setResult] = useState<PairResult | null>(null);
  const [scope, setScope] = useState<PairWindow>("ayah");
  /** Reach of the adjacent window (± ayahs), 1–10. */
  const [span, setSpan] = useState(1);
  const [busy, setBusy] = useState(false);
  // Kept apart from an empty result: "no ayah holds both" is a statement about
  // the text, and a lookup that never answered cannot make it.
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setTerm(text.trim()), 450);
    return () => clearTimeout(id);
  }, [text]);

  const reset = useCallback(() => {
    setText("");
    setTerm("");
    setResult(null);
    setFailed(false);
  }, []);
  // A new primary result resets the companion; closing the bar clears it.
  useEffect(() => {
    reset();
    setScope("ayah");
    setSpan(1);
  }, [active?.bare, reset]);
  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  useEffect(() => {
    setFailed(false);
    if (!open || !term || !active) {
      setResult(null);
      return;
    }
    // Two spellings travel: the word as typed (the DB normalizes toward
    // full-alif spellings, which is how people type) and the QAC-resolved
    // lemma (rasm), whichever of the two the database actually holds.
    const alternate = drillIdx ? lookupLemma(drillIdx, term)?.d : undefined;
    const params = new URLSearchParams({
      xkind: isNameHit(active) ? "lemma" : "root",
      x: isNameHit(active) ? active.lemma || active.bare : active.bare,
      y: term,
      ...(alternate ? { yalt: alternate } : {}),
      window: scope,
      ...(scope === "adjacent" ? { span: String(span) } : {}),
      limit: "10",
    });
    const ac = new AbortController();
    setBusy(true);
    fetch(`/api/corpus/cooccurrence?${params}`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PairResult | null) => {
        if (ac.signal.aborted) return;
        const ok = typeof d?.count === "number";
        setResult(ok ? d : null);
        setFailed(!ok);
      })
      .catch(() => {
        if (ac.signal.aborted) return;
        setResult(null);
        setFailed(true);
      })
      .finally(() => {
        // A superseded request must not clear the busy state of its successor.
        if (!ac.signal.aborted) setBusy(false);
      });
    return () => ac.abort();
  }, [open, term, active, drillIdx, scope, span]);

  const isActive = open && !!term && !!result && result.count > 0 && !!active;

  // The SAME result card, scoped to the co-occurrence subset. Every field the
  // card renders (headline count, tiles, histogram, top chips, carousel
  // totals) reads the stat, so overriding the stat IS the pair mode.
  const stat = useMemo<HomeHit | null>(() => {
    if (!isActive || !active || !result) return null;
    return {
      ...active,
      count: result.xOccurrences,
      surahs: result.surahs,
      verses: result.count,
      forms: 0,
      first: result.first,
      top: result.top,
      hist: result.hist,
    };
  }, [isActive, active, result]);
  const verses = useMemo<OccurrenceAyah[] | null>(
    () =>
      isActive && result
        ? result.ayahs.map((a) => ({ sura: a.sura, ayah: a.ayah, text: a.text, positions: [a.word] }))
        : null,
    [isActive, result],
  );

  return { open, setOpen, text, setText, term, scope, setScope, span, setSpan, busy, failed, result, isActive, stat, verses };
}

export type PairSearch = ReturnType<typeof usePairSearch>;
