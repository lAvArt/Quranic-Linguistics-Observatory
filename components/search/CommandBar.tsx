"use client";

import { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import SuggestionRow from "@/components/search/SuggestionRow";
import type { CorpusToken, PartOfSpeech } from "@/lib/schema/types";
import type { SearchMatchType } from "@/lib/analytics/events";
import type { SearchResultItem } from "@/lib/search/searchTypes";
import { useSearchEngine } from "@/lib/hooks/useCorpusSearch";
import { useSearch, type UseSearchReturn } from "@/lib/hooks/useSearch";
import { searchHref } from "@/lib/search/engine/url";
import type { SearchQuery } from "@/lib/search/engine/types";
import styles from "@/components/search/search.module.css";

// ---------------------------------------------------------------------------
// Public props
// ---------------------------------------------------------------------------

export interface CommandBarProps {
  /** Corpus tokens to search over */
  tokens: CorpusToken[];
  /** Visual variant — controls layout density & filter defaults */
  variant?: "bar" | "panel" | "overlay";
  /** Analytics surface tag */
  analyticsSurface?: "header" | "sidebar" | "mobile" | "workspace" | "unknown";
  /** Result‑selection callback */
  onTokenSelect: (tokenId: string) => void;
  /** Hover callback for live-highlighting tokens in the visualization */
  onTokenHover: (tokenId: string | null) => void;
  /** Root selection callback */
  onRootSelect?: (root: string | null) => void;
  /** Called when the search input receives focus */
  onSearchOpened?: () => void;
  /** Called when a debounced query is submitted */
  onSearchQuerySubmitted?: (query: string) => void;
  /** Called when a result is selected (with match type for analytics) */
  onSearchResultSelected?: (matchType: SearchMatchType) => void;
  /**
   * Optional — route the user to the result's target visualization + selection.
   * When provided, takes over from onTokenSelect/onRootSelect so a result lands
   * the user on the right viz (its actionTarget). Falls back to token selection.
   */
  onResultNavigate?: (result: SearchResultItem) => void;
  /** Optional — pass an externally-created search controller (for shared state) */
  search?: UseSearchReturn;
  /** Called when the box sends the reader to the search page */
  onLeave?: () => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function CommandBar({
  tokens,
  variant = "bar",
  analyticsSurface = "unknown",
  onTokenSelect,
  onTokenHover,
  onRootSelect,
  onSearchOpened,
  onSearchQuerySubmitted,
  onSearchResultSelected,
  onResultNavigate,
  search: externalSearch,
  onLeave,
}: CommandBarProps) {
  const t = useTranslations("GlobalSearch");
  const locale = useLocale();
  const router = useRouter();

  // Use externally-provided search state, or create our own
  const internalSearch = useSearch({
    tokens,
    analyticsSurface,
    initialFiltersExpanded: variant === "panel",
  });
  const search = externalSearch ?? internalSearch;

  const {
    query,
    setQuery,
    isOpen,
    setIsOpen,
    selectedIndex,
    setSelectedIndex,
    filterRoot,
    setFilterRoot,
    filterLemma,
    setFilterLemma,
    filterPos,
    setFilterPos,
    filterAyah,
    setFilterAyah,
    filtersExpanded,
    setFiltersExpanded,
    hasActiveFilters,
    results,
    groupedResults,
    queryIntent,
    inputRef,
    resultsRef,
    selectResult,
    handleKeyDown,
    clearAll,
    warmUp,
  } = search;

  // ---- exact answers, above the ranked results ----
  // The ranked results below open one place in the graph. These say how often a
  // word occurs in the whole Quran and lead to the page that lists every one.
  const { engine, load: loadEngine } = useSearchEngine();
  const suggestionId = useId();
  const [suggestionIndex, setSuggestionIndex] = useState(-1);
  const typed = useDeferredValue(query).trim();
  const suggestions = useMemo(
    () => (engine && isOpen && typed.length >= 2 ? engine.suggest(typed, 4) : []),
    [engine, isOpen, typed],
  );
  const total = useMemo(
    () => (engine && isOpen && typed.length >= 2 ? engine.search({ text: typed }).total : 0),
    [engine, isOpen, typed],
  );
  const hasAnswers = suggestions.length > 0 || total > 0;
  useEffect(() => setSuggestionIndex(-1), [typed]);

  const prepare = () => {
    warmUp();
    loadEngine();
  };
  const leave = () => {
    setIsOpen(false);
    onLeave?.();
  };
  const openSearchPage = (next: SearchQuery) => {
    leave();
    router.push(searchHref(next));
  };

  // ---- debounced query submission callback ----
  const lastSubmittedRef = useRef("");
  const debouncedEffective = search.effectiveQuery;
  useEffect(() => {
    if (!debouncedEffective.trim() || debouncedEffective.trim().length < 2) return;
    if (debouncedEffective === lastSubmittedRef.current) return;
    lastSubmittedRef.current = debouncedEffective;
    onSearchQuerySubmitted?.(debouncedEffective.trim());
  }, [debouncedEffective, onSearchQuerySubmitted]);

  // ---- type label map ----
  const typeLabelMap: Record<SearchMatchType, string> = {
    ayah: "Ayah",
    surah: t("types.surah"),
    token: "Token",
    root: t("types.root"),
    lemma: t("types.lemma"),
    text: t("types.text"),
    gloss: t("types.gloss"),
    translation: t("types.translation"),
    semantic: t("types.semantic"),
  };

  // ---- intent hint ----
  const intentHint = (() => {
    switch (queryIntent) {
      case "arabic-root": return t("intentHints.root");
      case "arabic-text": return t("intentHints.text");
      case "english-gloss": return t("intentHints.gloss");
      case "ayah-ref": return t("intentHints.ayah");
      case "structured": return t("intentHints.structured");
      default: return null;
    }
  })();

  // ---- result selection → fire consumer callbacks ----
  const handleSelect = useCallback(
    (result: SearchResultItem) => {
      const payload = selectResult(result);
      if (!payload) return;
      onSearchResultSelected?.(payload.matchType);
      // Prefer routing to the result's target visualization + selection.
      if (onResultNavigate) {
        onResultNavigate(payload.result);
        return;
      }
      onTokenSelect(payload.tokenId!);
      if (payload.matchedRoot && onRootSelect) {
        onRootSelect(payload.matchedRoot);
      }
    },
    [selectResult, onResultNavigate, onTokenSelect, onSearchResultSelected, onRootSelect],
  );

  // ---- keyboard: delegate nav to hook, intercept Enter ourselves ----
  const onKeyDown = (event: React.KeyboardEvent) => {
    // One list for the arrow keys, though it has two owners: the answers on
    // top, where -1 means none is chosen, then the hook's results.
    const inAnswers = suggestionIndex >= 0;
    if (event.key === "ArrowUp" && suggestions.length && (inAnswers || selectedIndex === 0)) {
      event.preventDefault();
      setSuggestionIndex(inAnswers ? Math.max(0, suggestionIndex - 1) : suggestions.length - 1);
      return;
    }
    if (event.key === "ArrowDown" && suggestions.length && (inAnswers || !results.length)) {
      event.preventDefault();
      const next = suggestionIndex + 1;
      setSuggestionIndex(next < suggestions.length ? next : results.length ? -1 : suggestions.length - 1);
      return;
    }
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      const chosen = suggestions[suggestionIndex];
      if (chosen || (!results.length && query.trim())) {
        event.preventDefault();
        openSearchPage(chosen?.query ?? { text: query });
        return;
      }
    }
    if (event.key === "Enter" && results[selectedIndex]) {
      event.preventDefault();
      handleSelect(results[selectedIndex]);
      return;
    }
    handleKeyDown(event);
  };

  // ---- render ----
  return (
    <div className="global-search" data-tour-id="global-search-root" data-variant={variant}>
      {/* ------- Input ------- */}
      <div className="search-input-wrapper" onClick={() => inputRef.current?.focus()}>
        <svg className="search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="8" />
          <path d="M21 21l-4.35-4.35" />
        </svg>
        <input
          ref={inputRef}
          type="text"
          className="search-input"
          placeholder={t("placeholder")}
          value={query}
          onChange={(e) => { prepare(); setQuery(e.target.value); setIsOpen(true); }}
          onFocus={() => { prepare(); setIsOpen(true); }}
          onFocusCapture={() => onSearchOpened?.()}
          onBlur={() => setTimeout(() => setIsOpen(false), 200)}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded={isOpen && (results.length > 0 || hasAnswers)}
          aria-controls="global-search-results"
          aria-activedescendant={
            !isOpen ? undefined
              : suggestionIndex >= 0 ? `${suggestionId}-${suggestionIndex}`
                : results.length > 0 ? `search-result-${selectedIndex}` : undefined
          }
          aria-autocomplete="list"
          aria-label={t("ariaLabel")}
        />
        {query ? (
          <button
            className="search-clear"
            aria-label={t("clearSearch")}
            onClick={(e) => { e.stopPropagation(); clearAll(); }}
          >
            x
          </button>
        ) : null}
        <button
          type="button"
          className={`search-filters-inline-toggle ${filtersExpanded || hasActiveFilters ? "active" : ""}`}
          onClick={(e) => { e.stopPropagation(); setFiltersExpanded(!filtersExpanded); }}
          aria-label={t("advancedFilters")}
          title={t("advancedFilters")}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="4" y1="6" x2="20" y2="6" />
            <line x1="8" y1="12" x2="16" y2="12" />
            <line x1="11" y1="18" x2="13" y2="18" />
          </svg>
        </button>
      </div>

      {/* ------- Fixed intent hint — floats at bottom-left above graph toolbar ------- */}
      {query.trim().length >= 2 && intentHint ? (
        <div className="search-intent-hint">
          <span className="intent-badge" data-intent={queryIntent}>{intentHint}</span>
        </div>
      ) : null}

      {/* ------- Floating overlay (filters + results) — sits below input, never stretches parent ------- */}
      <div className="search-overlay-container">
        {/* Advanced filters */}
        {filtersExpanded && (
          <div className="search-advanced-filters">
            <div className="search-filters-row">
              <input
                className="search-filter-input"
                type="text"
                value={filterRoot}
                onChange={(e) => { setFilterRoot(e.target.value); setIsOpen(true); }}
                placeholder={t("filters.root")}
                dir="rtl"
                lang="ar"
              />
              <input
                className="search-filter-input"
                type="text"
                value={filterLemma}
                onChange={(e) => { setFilterLemma(e.target.value); setIsOpen(true); }}
                placeholder={t("filters.lemma")}
                dir="rtl"
                lang="ar"
              />
            </div>
            <div className="search-filters-row">
              <select
                className="search-filter-select"
                value={filterPos}
                onChange={(e) => { setFilterPos(e.target.value as PartOfSpeech | ""); setIsOpen(true); }}
              >
                <option value="">{t("filters.allPos")}</option>
                <option value="N">{t("filters.noun")}</option>
                <option value="V">{t("filters.verb")}</option>
                <option value="P">{t("filters.particle")}</option>
                <option value="ADJ">{t("filters.adjective")}</option>
                <option value="PRON">{t("filters.pronoun")}</option>
              </select>
              <input
                className="search-filter-input"
                type="text"
                value={filterAyah}
                onChange={(e) => { setFilterAyah(e.target.value); setIsOpen(true); }}
                placeholder={t("filters.ayah")}
              />
            </div>
            {hasActiveFilters && (
              <div className="search-filters-actions">
                <button type="button" className="search-filter-clear" onClick={() => { setFilterRoot(""); setFilterLemma(""); setFilterPos(""); setFilterAyah(""); }}>
                  {t("filters.clear")}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Results dropdown */}
        {isOpen && (results.length > 0 || hasAnswers) ? (
          <div ref={resultsRef} className="search-results-dropdown" id="global-search-results" role="listbox" aria-label={t("resultsAriaLabel")}>
            {hasAnswers ? (
              <div className={styles.engineGroup} role="group" aria-label={t("engineResults")} data-testid="search-exact-answers">
                <p className={styles.engineHead} aria-hidden>{t("engineResults")}</p>
                {suggestions.map((item, index) => (
                  <SuggestionRow
                    key={`${item.kind}:${item.label}`}
                    id={`${suggestionId}-${index}`}
                    suggestion={item}
                    active={index === suggestionIndex}
                    onActive={() => setSuggestionIndex(index)}
                    onPick={() => openSearchPage(item.query)}
                  />
                ))}
                {total > 0 ? (
                  <Link
                    href={searchHref({ text: typed })}
                    className={styles.seeAll}
                    role="option"
                    aria-selected={false}
                    prefetch={false}
                    data-testid="search-see-all"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={leave}
                  >
                    {t("seeAll", { n: new Intl.NumberFormat(locale).format(total) })}
                  </Link>
                ) : null}
              </div>
            ) : null}
            {groupedResults.map((group) => (
              <div key={group.kind} className="result-group">
                <div className="result-group-label">
                  {typeLabelMap[group.kind as SearchMatchType]}
                  {group.kind === "semantic" && <span className="result-ai-badge">AI</span>}
                </div>
                {group.items.map((result) => {
                  const resultIndex = results.findIndex((entry) => entry.id === result.id);
                  return (
                    <button
                      key={result.id}
                      id={`search-result-${resultIndex}`}
                      role="option"
                      aria-selected={resultIndex === selectedIndex}
                      className={`search-result-item ${resultIndex === selectedIndex && suggestionIndex < 0 ? "selected" : ""}`}
                      onMouseEnter={() => {
                        setSuggestionIndex(-1);
                        setSelectedIndex(resultIndex);
                        onTokenHover(result.location?.tokenId ?? null);
                      }}
                      onMouseLeave={() => onTokenHover(null)}
                      onClick={() => handleSelect(result)}
                    >
                      <span className="result-arabic">{result.arabicText ?? result.title}</span>
                      <span className="result-meta">
                        <span className={`result-type result-type-${result.kind}`}>
                          {typeLabelMap[result.kind as SearchMatchType]}
                        </span>
                        <span className="result-match">{result.subtitle ?? result.title}</span>
                        {result.explanation ? <span className="result-explanation">{result.explanation}</span> : null}
                      </span>
                      <span className="result-location">
                        {result.location?.surah}:{result.location?.ayah}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        ) : null}

        {isOpen && (query.length >= 2 || hasActiveFilters) && results.length === 0 && !hasAnswers ? (
          <div className="search-results-dropdown">
            <div className="search-no-results">{t("noResults")}</div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
