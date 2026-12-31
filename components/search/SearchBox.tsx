"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import SuggestionRow from "@/components/search/SuggestionRow";
import type { SearchEngine, SearchMode, SearchQuery } from "@/lib/search/engine/types";
import styles from "@/components/search/search.module.css";

interface SearchBoxProps {
  text: string;
  mode: SearchMode;
  /** The kinds to offer: none until something has been found. */
  kinds: readonly SearchMode[];
  engine: SearchEngine | null;
  onType: (text: string) => void;
  onMode: (mode: SearchMode) => void;
  onPick: (query: SearchQuery) => void;
}

const LIST_ID = "search-suggestions";

export default function SearchBox({ text, mode, kinds, engine, onType, onMode, onPick }: SearchBoxProps) {
  const t = useTranslations("SearchPage");
  const tGlobal = useTranslations("GlobalSearch");
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  // The results below already answer what was typed; the list only offers what
  // else it could be or become.
  const typed = useDeferredValue(text);
  const suggestions = useMemo(
    () => (open && engine && (mode === "all" || mode === "part")
      ? engine.suggest(typed, 8).filter((item) => item.kind !== "word" && item.kind !== "verse").slice(0, 5)
      : []),
    [open, engine, mode, typed],
  );
  const shown = open && suggestions.length > 0;

  // Typing replaces the list, and Enter must not pick from the previous one.
  useEffect(() => setActive(-1), [typed]);

  // The page is readable before it is interactive. Whatever was typed in between
  // is in the field but was never heard about.
  const onMount = useRef(onType);
  useEffect(() => {
    const early = inputRef.current?.value;
    if (early) onMount.current(early);
  }, []);

  const pick = (query: SearchQuery) => {
    setOpen(false);
    onPick(query);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!open) setOpen(true);
      if (!suggestions.length) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      // One stop past either end returns to the text as typed.
      setActive((index) => {
        const next = index + step;
        return next >= suggestions.length ? -1 : next < -1 ? suggestions.length - 1 : next;
      });
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (shown && suggestions[active]) pick(suggestions[active].query);
      else {
        setOpen(false);
        // On a phone the keyboard covers the results Enter asked for.
        if (window.matchMedia("(pointer: coarse)").matches) inputRef.current?.blur();
      }
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div className={styles.box} role="search">
      <div className={styles.inputRow}>
        <svg className={styles.inputIcon} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="8" />
          <path d="M21 21l-4.35-4.35" />
        </svg>
        <input
          ref={inputRef}
          type="text"
          className={styles.input}
          // The text decides its own direction: Arabic in the English page and
          // the other way round. Empty, it follows the page and its placeholder.
          dir={text ? "auto" : undefined}
          value={text}
          placeholder={t("placeholder")}
          onChange={(event) => { onType(event.target.value); setOpen(true); }}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-label={tGlobal("ariaLabel")}
          aria-expanded={shown}
          aria-controls={LIST_ID}
          aria-autocomplete="list"
          aria-activedescendant={shown && active >= 0 ? `${LIST_ID}-${active}` : undefined}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="search"
          data-testid="search-page-input"
        />
        {text ? (
          <button
            type="button"
            className={styles.clear}
            aria-label={t("clear")}
            onClick={() => { onType(""); setOpen(false); inputRef.current?.focus(); }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        ) : null}
      </div>
      {kinds.length ? (
      <div className={styles.modes} role="group" aria-label={t("modesLabel")} data-testid="search-modes">
        {kinds.map((name) => (
          <button
            key={name}
            type="button"
            className={styles.chip}
            aria-pressed={mode === name}
            title={t(`modeHints.${name}`)}
            data-testid={`search-mode-${name}`}
            onClick={() => onMode(name)}
          >
            {t(`modes.${name}`)}
          </button>
        ))}
        {mode === "all" ? null : <p className={styles.modeHint}>{t(`modeHints.${mode}`)}</p>}
      </div>
      ) : null}
      {/* Under the modes, not over them: they are what a reader reaches for next. */}
      <div id={LIST_ID} className={styles.suggestions} role="listbox" aria-label={t("suggestions")} hidden={!shown}>
        {suggestions.map((item, index) => (
          <SuggestionRow
            key={`${item.kind}:${item.label}`}
            id={`${LIST_ID}-${index}`}
            suggestion={item}
            active={index === active}
            onActive={() => setActive(index)}
            onPick={() => pick(item.query)}
          />
        ))}
      </div>
    </div>
  );
}
