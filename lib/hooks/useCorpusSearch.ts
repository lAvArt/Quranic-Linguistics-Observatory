"use client";

import { startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { loadSearchEngine, readySearchEngine } from "@/lib/search/engine/client";
import { searchFromParams, searchToParams } from "@/lib/search/engine/url";
import type { ResultAyah, SearchEngine, SearchFilters, SearchQuery, SearchResult } from "@/lib/search/engine/types";

export type EngineStatus = "idle" | "loading" | "ready" | "failed";

/** The engine, built when a box is first used. `load` is safe to call on every focus. */
export function useSearchEngine() {
  const [engine, setEngine] = useState<SearchEngine | null>(null);
  const [status, setStatus] = useState<EngineStatus>("idle");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const load = useCallback(() => {
    const ready = readySearchEngine();
    if (ready) {
      setEngine(ready);
      setStatus("ready");
      return;
    }
    setStatus("loading");
    loadSearchEngine().then(
      (built) => {
        if (!mounted.current) return;
        // The first fifty results render with this; a transition lets the page
        // answer taps and keys meanwhile.
        startTransition(() => {
          setEngine(built);
          setStatus("ready");
        });
      },
      () => {
        if (mounted.current) setStatus("failed");
      },
    );
  }, []);

  return { engine, status, load };
}

const PAGE_SIZE = 50;
/** Typing rewrites the address once it pauses, not on every letter. */
const TYPING_PAUSE_MS = 300;

const EMPTY: Required<SearchQuery> = { text: "", mode: "all", filters: {}, sort: "closest" };

export interface CorpusSearchState {
  query: Required<SearchQuery>;
  engine: SearchEngine | null;
  status: EngineStatus;
  retry: () => void;
  /** Null until there is both a query and an engine. */
  result: SearchResult | null;
  ayahs: ResultAyah[];
  hasMore: boolean;
  loadMore: () => void;
  /** Change the words while typing: replaces the current history entry. */
  type: (text: string) => void;
  /** Go to another search: a new history entry, so Back returns here. */
  go: (query: SearchQuery) => void;
  setFilters: (filters: SearchFilters) => void;
  /** Call when the router reports a new address; does nothing if it is this page's own. */
  syncAddress: () => void;
}

/**
 * The search page's state, kept in its address: a reload, a shared link and the
 * Back button all give the same results.
 */
export function useCorpusSearch(): CorpusSearchState {
  const [query, setQuery] = useState<Required<SearchQuery>>(EMPTY);
  const [pages, setPages] = useState(1);
  const { engine, status, load } = useSearchEngine();
  const pendingWrite = useRef<number | undefined>(undefined);
  const latest = useRef(query);
  /** The address this page last wrote or read, to tell others' changes from its own. */
  const known = useRef<string | null>(null);

  const show = useCallback((next: SearchQuery) => {
    const full = { ...EMPTY, ...next, filters: next.filters ?? {} };
    latest.current = full;
    setQuery(full);
    setPages(1);
  }, []);

  const read = useCallback(() => {
    window.clearTimeout(pendingWrite.current);
    known.current = window.location.search;
    show(searchFromParams(new URLSearchParams(window.location.search)));
  }, [show]);

  // A link to this same page (Search in the navigation) changes the address and
  // nothing else: no reload and no popstate.
  const syncAddress = useCallback(() => {
    if (known.current !== null && known.current !== window.location.search) read();
  }, [read]);

  // window.location rather than useSearchParams, which would take the page out
  // of static prerendering.
  useEffect(() => {
    // Text typed before the page was ready is newer than an address without any.
    if (!latest.current.text || new URLSearchParams(window.location.search).has("q")) read();
    else known.current = window.location.search;
    load();
    window.addEventListener("popstate", read);
    return () => {
      window.removeEventListener("popstate", read);
      window.clearTimeout(pendingWrite.current);
    };
  }, [load, read]);

  const write = useCallback((how: "push" | "replace") => {
    window.clearTimeout(pendingWrite.current);
    const params = searchToParams(latest.current).toString();
    const url = `${window.location.pathname}${params ? `?${params}` : ""}`;
    if (url === `${window.location.pathname}${window.location.search}`) return;
    if (how === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
    known.current = window.location.search;
  }, []);

  const type = useCallback((text: string) => {
    // A chosen lemma or closeness belongs to the word it was chosen for; the
    // surah, place and part of speech say where to look and stay.
    const { surah, place, tag } = latest.current.filters;
    show({ ...latest.current, text, filters: { surah, place, tag } });
    window.clearTimeout(pendingWrite.current);
    pendingWrite.current = window.setTimeout(() => write("replace"), TYPING_PAUSE_MS);
  }, [show, write]);

  const go = useCallback((next: SearchQuery) => {
    // What was typed a moment ago deserves its own entry to come Back to.
    write("replace");
    show(next);
    write("push");
  }, [show, write]);

  const setFilters = useCallback((filters: SearchFilters) => go({ ...latest.current, filters }), [go]);

  const deferred = useDeferredValue(query);
  const result = useMemo(() => (engine && deferred.text.trim() ? engine.search(deferred) : null), [engine, deferred]);
  const ayahs = useMemo(() => (engine && result ? engine.page(result, 0, pages * PAGE_SIZE) : []), [engine, result, pages]);
  const loadMore = useCallback(() => setPages((n) => n + 1), []);

  return {
    query,
    engine,
    status,
    retry: load,
    result,
    ayahs,
    hasMore: result !== null && ayahs.length < result.ayahs,
    loadMore,
    type,
    go,
    setFilters,
    syncAddress,
  };
}
