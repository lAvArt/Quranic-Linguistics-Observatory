"use client";

import { startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { loadSearchEngine, loadTopics, loadWordParts, readySearchEngine } from "@/lib/search/engine/client";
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

/** One of the engine's separate downloads, once per page. `holder` is the engine that has it. */
function useExtraIndex(engine: SearchEngine | null, needed: boolean, fetchInto: (engine: SearchEngine) => Promise<void>) {
  const [state, setState] = useState<{ status: EngineStatus; engine: SearchEngine | null }>({ status: "idle", engine: null });
  const started = useRef(false);

  const load = useCallback(() => {
    if (!engine || started.current) return;
    started.current = true;
    setState({ status: "loading", engine: null });
    fetchInto(engine).then(
      () => startTransition(() => setState({ status: "ready", engine })),
      () => {
        started.current = false;
        setState({ status: "failed", engine: null });
      },
    );
  }, [engine, fetchInto]);

  useEffect(() => { if (needed) load(); }, [needed, load]);
  const index = useMemo(() => ({ status: state.status, load }), [state.status, load]);
  return { index, holder: state.engine };
}

/** Whether the words themselves answered poorly, so that what verses are about may do better. */
const isWeak = (result: SearchResult) =>
  result.query.mode === "all" && (result.kind === "topic" || result.loosened === "same-ayah" || result.loosened === "some-words" || result.loosened === "spelling" || result.miss === "nothing" || result.miss === "no-meaning");

const PAGE_SIZE = 50;
/** Typing rewrites the address once it pauses, not on every letter. */
const TYPING_PAUSE_MS = 300;

const EMPTY: Required<SearchQuery> = { text: "", mode: "all", filters: {}, sort: "closest" };

export interface CorpusSearchState {
  query: Required<SearchQuery>;
  engine: SearchEngine | null;
  status: EngineStatus;
  retry: () => void;
  /** The index of word parts: fetched for a search that needs it, or when `load` is called. */
  parts: { status: EngineStatus; load: () => void };
  /** Something this search cannot do without did not load. */
  failed: boolean;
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
    const address = new URLSearchParams(window.location.search);
    if (!latest.current.text || address.has("q") || address.has("part")) read();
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
    const { surah, place, tag, parts, at } = latest.current.filters;
    show({ ...latest.current, text, filters: { surah, place, tag, parts, at } });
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
  const needsParts = Boolean(deferred.filters.parts?.length);
  const { index: parts, holder: partsEngine } = useExtraIndex(engine, needsParts, loadWordParts);
  const byTopic = deferred.mode === "meaning" && Boolean(deferred.text.trim());
  const [weak, setWeak] = useState(false);
  const { index: topics, holder: topicsEngine } = useExtraIndex(engine, byTopic || weak, loadTopics);
  const found = useMemo(() => {
    if (!engine || (needsParts ? partsEngine !== engine : !deferred.text.trim())) return null;
    if (byTopic && topicsEngine !== engine) return null;
    return engine.search(deferred);
    // Once the parts or topics arrive the same search also uses them.
  }, [engine, deferred, needsParts, partsEngine, byTopic, topicsEngine]);
  const nowWeak = found !== null && isWeak(found);
  if (nowWeak && !weak) setWeak(true);
  // Rather than "nothing found" for the moment the topics take.
  const result = found && nowWeak && found.total === 0 && !topicsEngine && topics.status !== "failed" ? null : found;
  const ayahs = useMemo(() => (engine && result ? engine.page(result, 0, pages * PAGE_SIZE) : []), [engine, result, pages]);
  const loadMore = useCallback(() => setPages((n) => n + 1), []);

  return {
    query,
    engine,
    status,
    retry: () => {
      load();
      if (needsParts) parts.load();
      if (byTopic) topics.load();
    },
    parts,
    failed: status === "failed" || (needsParts && parts.status === "failed") || (byTopic && topics.status === "failed"),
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
