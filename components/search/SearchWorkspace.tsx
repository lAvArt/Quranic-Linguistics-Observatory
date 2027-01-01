"use client";

import { Suspense, useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import SearchBox from "@/components/search/SearchBox";
import type { ExploreSubject } from "@/components/search/RootExplorer";
import ActiveFilters, { countFilters } from "@/components/search/results/ActiveFilters";
import FacetPanel from "@/components/search/results/FacetPanel";
import FilterSheet from "@/components/search/results/FilterSheet";
import ResultList from "@/components/search/results/ResultList";
import { Count } from "@/components/search/results/Count";
import LetterBoard from "@/components/search/results/LetterBoard";
import PartBoard from "@/components/search/results/PartBoard";
import ResultSummary from "@/components/search/results/ResultSummary";
import SearchExamples from "@/components/search/results/SearchExamples";
import AppWorkspaceShell from "@/components/ui/AppWorkspaceShell";
import { trackPerformanceMetric } from "@/lib/analytics/events";
import { useCorpusSearch } from "@/lib/hooks/useCorpusSearch";
import { parseSearchQuery } from "@/lib/search/queryParser";
import { SEARCH_MODES } from "@/lib/search/engine/url";
import type { SearchMode, SearchResult } from "@/lib/search/engine/types";
import styles from "@/components/search/search.module.css";

const RootExplorer = dynamic(() => import("@/components/search/RootExplorer"), {
  ssr: false,
  loading: () => <ExploreLoading />,
});

function ExploreLoading() {
  const t = useTranslations("SearchPage.explore");
  return <div className={styles.exploreBody}><p className={styles.note} role="status">{t("loading")}</p></div>;
}

/** On its own and in a Suspense, so only this and not the page waits for the browser. */
function AddressWatcher({ onChange }: { onChange: () => void }) {
  const address = useSearchParams().toString();
  useEffect(onChange, [address, onChange]);
  return null;
}

/** What "this root" is for a result: its commonest root, or its word if it has none. */
function subjectOf(result: SearchResult | null): ExploreSubject | null {
  if (!result?.total || ["verse", "surah", "tag", "letter", "part", "topic"].includes(result.kind)) return null;
  const root = result.roots[0]?.root;
  const lemma = result.facets.lemma[0]?.[0];
  return root || lemma ? { root, lemma } : null;
}

export default function SearchWorkspace() {
  const t = useTranslations("SearchWorkspace");
  const tPage = useTranslations("SearchPage");
  const search = useCorpusSearch();
  const { query, engine, result, ayahs, go, setFilters } = search;
  const [sheetOpen, setSheetOpen] = useState(false);
  const closeSheet = useCallback(() => setSheetOpen(false), []);

  useEffect(() => {
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    trackPerformanceMetric("shell_render", "search", Math.round(navigation?.domContentLoadedEventEnd ?? performance.now()));
  }, []);

  const typed = query.text.trim();
  const asked = Boolean(typed || query.filters.parts?.length);
  const near = parseSearchQuery(typed).near ?? null;
  const subject = subjectOf(result);
  // An affix or a phrase has no neighbours of its own; the dictionary word does.
  const nearTerm = near
    ? parseSearchQuery(typed).freeText
    : result?.kind === "word" && !/\s/.test(typed) ? typed : subject?.lemma ?? "";

  // Only the kinds that find something, and only once something has been typed.
  // The one in use stays, or a reader could not see it or leave it.
  const settled = useDeferredValue(typed);
  const found = useMemo(
    () => (engine && settled ? engine.kindsWithHits(settled) : []),
    // A result also arrives when the topics do, and they can add a kind.
    [engine, settled, result],
  );
  const offered = typed && engine
    ? SEARCH_MODES.filter((name) => name === "all" || name === query.mode || (found as readonly SearchMode[]).includes(name))
    : [];
  const kinds = offered.length > 1 || query.mode !== "all" ? offered : [];

  const active = countFilters(query.filters);
  const canFilter = Boolean(result && (active || (result.kind !== "verse" && result.total > 1)));
  const canSort = Boolean(result && result.kind !== "verse" && result.kind !== "surah" && (result.kind === "topic" || result.tiers.filter(Boolean).length > 1));

  const setMode = (mode: SearchMode) => {
    const { surah, place, tag, parts } = query.filters;
    go({ ...query, mode, filters: { surah, place, tag, parts } });
  };

  return (
    <AppWorkspaceShell kicker={t("kicker")} title={t("title")} description="" backgroundVariant="search" compact>
      <Suspense fallback={null}><AddressWatcher onChange={search.syncAddress} /></Suspense>
      <div className={styles.layout}>
        <SearchBox text={query.text} mode={query.mode} kinds={kinds} engine={engine} onType={search.type} onMode={setMode} onPick={go} />

        {!asked && (query.mode === "part" || query.mode === "letter") ? (
          <button type="button" className={`${styles.textButton} ${styles.backLink}`} data-testid="search-back-all" onClick={() => go({ text: "" })}>
            {tPage("backToSearch")}
          </button>
        ) : null}

        {search.failed ? (
          <div className={styles.message} role="alert" data-testid="search-failed">
            <h2 className={styles.lead}>{tPage("failed.title")}</h2>
            <p className={styles.note}>{tPage("failed.body")}</p>
            <button type="button" className={styles.loadMore} onClick={search.retry}>{tPage("failed.retry")}</button>
          </div>
        ) : !asked && query.mode === "part" ? (
          <PartBoard onGo={go} />
        ) : !asked && query.mode === "letter" && engine ? (
          <LetterBoard engine={engine} onGo={go} />
        ) : !asked && query.mode !== "letter" ? (
          <SearchExamples onGo={go} />
        ) : !engine || !result ? (
          <p className={styles.note} role="status" data-testid="search-preparing">{tPage("preparing")}</p>
        ) : (
          <>
            <ResultSummary result={result} first={ayahs[0]} coverage={engine.coverage} onGo={go} onFilters={setFilters} />
            {subject || near ? explore() : null}
            <div className={`${styles.columns} ${canFilter ? styles.hasSide : ""}`}>
              {canFilter ? (
                <aside className={styles.side} aria-label={tPage("filters.title")} data-testid="search-filters">
                  <FacetPanel result={result} onFilters={setFilters} parts={search.parts} />
                </aside>
              ) : null}
              <div className={styles.main}>
                {canFilter ? (
                  <div className={styles.toolbar}>
                    <button
                      type="button"
                      className={`${styles.chip} ${styles.filterButton}`}
                      aria-haspopup="dialog"
                      onClick={() => setSheetOpen(true)}
                      data-testid="search-filter-button"
                    >
                      {tPage("filters.open")} {active ? <Count n={active} /> : null}
                    </button>
                    <ActiveFilters filters={query.filters} onFilters={setFilters} />
                    {canSort ? (
                      <label className={styles.sort}>
                        {tPage("sort.label")}
                        <select value={query.sort} onChange={(event) => go({ ...query, sort: event.target.value === "mushaf" ? "mushaf" : "closest" })}>
                          <option value="closest">{tPage("sort.closest")}</option>
                          <option value="mushaf">{tPage("sort.mushaf")}</option>
                        </select>
                      </label>
                    ) : null}
                  </div>
                ) : null}
                {result.total ? (
                  <ResultList ayahs={ayahs} total={result.ayahs} hasMore={search.hasMore} onMore={search.loadMore} />
                ) : null}
              </div>
            </div>
            {sheetOpen && canFilter ? (
              <FilterSheet onClose={closeSheet} words={result.kind === "topic" ? tPage("suggestionAyahs", { n: result.ayahs }) : tPage("count.words", { n: result.total })}>
                <FacetPanel result={result} onFilters={setFilters} parts={search.parts} />
              </FilterSheet>
            ) : null}
          </>
        )}

        {asked && (subject || near) ? null : explore()}
      </div>
    </AppWorkspaceShell>
  );

  function explore() {
    // A link with a near: partner asks for the panel itself, so it opens there.
    return <Explore key={near ?? ""} startOpen={Boolean(near)} subject={subject} nearTerm={nearTerm} nearPair={near} onGo={go} />;
  }
}

interface ExploreProps extends React.ComponentProps<typeof RootExplorer> {
  startOpen: boolean;
}

function Explore({ startOpen, ...explorer }: ExploreProps) {
  const t = useTranslations("SearchPage.explore");
  const [open, setOpen] = useState(startOpen);
  return (
    <section className={styles.explore}>
      <button type="button" className={styles.exploreToggle} aria-expanded={open} onClick={() => setOpen(!open)} data-testid="search-explore-toggle">
        <span>
          <strong>{t(!explorer.subject ? "titlePlain" : explorer.subject.root ? "title" : "titleWord")}</strong>
          <span>{t(explorer.subject ? "hint" : "hintPlain")}</span>
        </span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open ? <RootExplorer {...explorer} /> : null}
    </section>
  );
}
