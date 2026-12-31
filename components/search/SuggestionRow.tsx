"use client";

import { useTranslations } from "next-intl";
import { useReadingLabel } from "@/components/search/partLabel";
import { spacedRoot } from "@/components/search/readingLabel";
import type { Suggestion } from "@/lib/search/engine/types";
import styles from "@/components/search/search.module.css";

interface SuggestionRowProps {
  id: string;
  suggestion: Suggestion;
  active: boolean;
  onActive: () => void;
  onPick: () => void;
}

/** One engine suggestion with its exact count, as every search box shows it. */
export default function SuggestionRow({ id, suggestion, active, onActive, onPick }: SuggestionRowProps) {
  const t = useTranslations("SearchPage");
  const { text, arabic } = useReadingLabel()(suggestion);
  const inAyahs = suggestion.kind === "surah" || suggestion.kind === "verse";
  const kind = suggestion.kind === "word" ? "lemma" : suggestion.kind === "verse" ? "surah" : suggestion.kind;
  // A lemma's detail is its root; a gloss is English and must not flip direction.
  const detail = suggestion.kind === "verse" ? null : suggestion.detail;
  const detailIsRoot = suggestion.kind === "lemma" || suggestion.kind === "translit";

  return (
    <button
      id={id}
      type="button"
      role="option"
      aria-selected={active}
      tabIndex={-1}
      className={`${styles.suggestion} ${active ? styles.suggestionActive : ""}`}
      data-testid="search-suggestion"
      // Not on enter: a list opening under a resting pointer would take over Enter.
      onMouseMove={onActive}
      // Keeps focus in the input, so its blur does not close the list first.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPick}
    >
      <span className={styles.suggestionText}>
        <bdi className={arabic ? styles.arabicLabel : styles.plainLabel} lang={arabic ? "ar" : undefined}>{text}</bdi>
      </span>
      <span className={styles.suggestionKind}>
        {t(`readingKinds.${kind}`)}
        {detail ? <> · <bdi lang={detailIsRoot ? "ar" : "en"}>{detailIsRoot ? spacedRoot(detail) : detail}</bdi></> : null}
      </span>
      <span className={styles.suggestionCount}>
        {t(inAyahs ? "suggestionAyahs" : "count.words", { n: suggestion.count })}
      </span>
    </button>
  );
}
