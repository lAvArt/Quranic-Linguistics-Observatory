"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { loadRootStats, type RootStatsIndex } from "@/lib/corpus/rootStatsClient";
import { loadNameStats, type NameStatsIndex } from "@/lib/corpus/nameStatsClient";
import { loadFormIndex, type FormIndex } from "@/lib/corpus/formIndexClient";
import {
  loadLemmaFormStats,
  lookupForm,
  lookupLemma,
  type DrillEntry,
  type LemmaFormStats,
} from "@/lib/corpus/lemmaFormStatsClient";
import { isNameHit, rankHomeHits, type HomeHit } from "./rankHomeHits";

const filled = (s: string) => s.trim().length > 0;

/** The home search: the query, the indexes behind it and what it resolves to. */
export function useHomeSearch(initialQuery: string, locale: string) {
  const router = useRouter();

  // Seeded (server-side) from ?q= so returning to the home page — e.g. browser
  // Back out of the graph — restores the last search instead of a blank box.
  const [q, setQ] = useState(initialQuery);
  /** The debounced query: what the results on screen answer. */
  const [dq, setDq] = useState(initialQuery);
  const [searching, setSearching] = useState(filled(initialQuery));

  // The indexes are over half a megabyte compressed, and a reader who came for
  // the graphs never needs them — so they wait for the search box to be used.
  const [wanted, setWanted] = useState(filled(initialQuery));
  const prepare = useCallback(() => setWanted(true), []);
  const [idx, setIdx] = useState<RootStatsIndex | null>(null);
  const [nameIdx, setNameIdx] = useState<NameStatsIndex | null>(null);
  const [indexFailed, setIndexFailed] = useState(false);
  // The two smaller helpers only widen what resolves, so losing one must not
  // stop a search. `ready` means "arrived or never will".
  const [formIdx, setFormIdx] = useState<FormIndex | null>(null);
  const [formReady, setFormReady] = useState(false);
  const [drillIdx, setDrillIdx] = useState<LemmaFormStats | null>(null);
  const [drillReady, setDrillReady] = useState(false);

  // The candidate the reader picked from the chooser, kept with the query it
  // answered so that a new query drops it without an extra render.
  const [picked, setPicked] = useState<{ term: string; hit: HomeHit } | null>(null);
  /** The query submitted with Enter or the button, until it has been acted on. */
  const [submitted, setSubmitted] = useState<string | null>(null);

  const term = dq.trim();
  const hasQuery = term.length > 0;

  useEffect(() => {
    if (!wanted) return;
    let on = true;
    // Root-less names/words (Moses, Mary, من, حتى…) live in a parallel index so
    // typing a name resolves to its own occurrence card instead of "no match".
    // Neither can stand in for the other, so losing either is a failure.
    Promise.all([loadRootStats(), loadNameStats()])
      .then(([roots, names]) => {
        if (!on) return;
        setIdx(roots);
        setNameIdx(names);
      })
      .catch(() => on && setIndexFailed(true));
    // Surface-form → root index: lets an inflected word (اسم, اسماء) resolve to
    // its root so the chooser can offer it beside same-prefix names.
    loadFormIndex()
      .then((d) => on && setFormIdx(d))
      .catch(() => {})
      .finally(() => on && setFormReady(true));
    return () => {
      on = false;
    };
  }, [wanted]);

  // Drill-down stats (root → lemma → form): the largest file, so it waits for
  // an actual query. Loaded then, not once a root result renders, so the smart
  // default (lead with Word for a specific typed word) applies without a
  // visible Root→Word flip. Cached after the first load.
  useEffect(() => {
    if (!hasQuery || drillReady) return;
    let on = true;
    loadLemmaFormStats()
      .then((d) => on && setDrillIdx(d))
      .catch(() => {})
      .finally(() => on && setDrillReady(true));
    return () => {
      on = false;
    };
  }, [hasQuery, drillReady]);

  // Debounce the query that drives the panel — the view settles once you pause,
  // instead of flickering result/no-match on every keystroke.
  useEffect(() => {
    const timer = setTimeout(() => setDq(q), 200);
    return () => clearTimeout(timer);
  }, [q]);

  // The box rides up as soon as it holds text, and lingers a moment after being
  // emptied: select-all-and-retype would otherwise drop it and lift it again.
  useEffect(() => {
    if (filled(q)) {
      setSearching(true);
      setWanted(true);
      return;
    }
    const timer = setTimeout(() => setSearching(false), 900);
    return () => clearTimeout(timer);
  }, [q]);

  // Mirror the committed query into the URL (?q=) through Next's router so it
  // OWNS the entry. PUSH a new entry on the resting→search transition (so Back
  // lands on the resting home instead of leaving the site), REPLACE for every
  // later edit/clear (no history spam). Opening a result pushes a ?viz= entry,
  // so Back from the graph returns here with ?q= intact (see initialQuery).
  useEffect(() => {
    const current = new URLSearchParams(window.location.search).get("q") ?? "";
    if (current === term) return;
    const url = term ? `/${locale}?q=${encodeURIComponent(term)}` : `/${locale}`;
    if (current === "" && term !== "") router.push(url, { scroll: false });
    else router.replace(url, { scroll: false });
  }, [term, locale, router]);

  // /en and /en?q= both render this component (no remount), so Back/Forward
  // between them must reconcile React state to the URL — otherwise a stale
  // query lingers. Restores the resting home on Back out of a search.
  useEffect(() => {
    const onPop = () => {
      const urlQ = new URLSearchParams(window.location.search).get("q") ?? "";
      setQ(urlQ);
      setDq(urlQ);
      setSearching(filled(urlQ));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Deliberate picks (examples / today's root) resolve immediately.
  const pick = useCallback((v: string) => {
    setQ(v);
    setDq(v);
    setSearching(filled(v));
  }, []);
  const clear = useCallback(() => pick(""), [pick]);
  const submit = useCallback(() => {
    if (!filled(q)) return;
    setDq(q);
    setSubmitted(q.trim());
  }, [q]);
  /** Call once the submitted query has been acted on. */
  const settleSubmit = useCallback(() => setSubmitted(null), []);

  const candidates = useMemo<HomeHit[]>(
    // drillIdx arrives a beat after the first keystroke, so this re-runs and a
    // lemma-only query fills in then.
    () => (idx && nameIdx ? rankHomeHits(dq, { roots: idx, names: nameIdx, forms: formIdx, drill: drillIdx }) : []),
    [idx, nameIdx, formIdx, drillIdx, dq],
  );

  // The single result to render: an explicit chooser pick, or the sole
  // candidate. More than one (and no pick) → show the chooser.
  const selected = picked && picked.term === term ? picked.hit : null;
  const active = selected ?? (candidates.length === 1 ? candidates[0] : null);
  const showChooser = !selected && candidates.length > 1;
  const choose = useCallback((hit: HomeHit | null) => setPicked(hit ? { term, hit } : null), [term]);

  const drill = useMemo<{ lemma: DrillEntry | null; form: DrillEntry | null } | null>(() => {
    if (!active || isNameHit(active) || !drillIdx || !term) return null;
    // A drill entry must belong to the root being displayed. lookupLemma /
    // lookupForm match the TYPED TEXT against a global index, so "أب" returns
    // أَبٌ (47×, root ابو) whichever root the chooser picked — which is how
    // choosing ا-ب-ب (أَبًّا "fodder", 1×) rendered father's 47 occurrences and
    // father's verses under a correct "الجذر 1" tile. An entry with no root of
    // its own belongs to no root, so it cannot belong to this one either.
    const bare = active.bare;
    const ofRoot = (e: DrillEntry | null) => (e && e.r === bare ? e : null);
    return { lemma: ofRoot(lookupLemma(drillIdx, term)), form: ofRoot(lookupForm(drillIdx, term)) };
  }, [active, drillIdx, term]);

  // "No match" is said once every index has had its say; until then an empty
  // list only means the answer is still on its way.
  const settled = indexFailed || (!!idx && !!nameIdx && formReady && drillReady);
  const empty = hasQuery && candidates.length === 0;

  return {
    q,
    setQ,
    term,
    searching,
    prepare,
    pick,
    clear,
    submit,
    submitted,
    settleSubmit,
    candidates,
    active,
    selected,
    choose,
    showChooser,
    drill,
    formIdx,
    drillIdx,
    hasResult: active !== null || showChooser,
    loading: empty && !settled,
    noMatch: empty && settled && !indexFailed,
    indexFailed: empty && indexFailed,
  };
}
