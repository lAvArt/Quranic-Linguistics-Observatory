"use client";

import type { ReactNode, RefObject } from "react";
import { useTranslations } from "next-intl";

export function HomeSearchBox({
  value,
  locale,
  inputRef,
  onChange,
  onSubmit,
  onPrepare,
  onEnterChooser,
  onEscape,
  children,
}: {
  value: string;
  locale: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (value: string) => void;
  onSubmit: () => void;
  /** The box is about to be used: time to fetch what answering needs. */
  onPrepare: () => void;
  /** Moves into the list of choices, if one is showing. */
  onEnterChooser: () => boolean;
  onEscape: () => void;
  /** Controls that depend on the current result, between text and button. */
  children?: ReactNode;
}) {
  const t = useTranslations("Home");
  return (
    /* The action is what Enter does before the page has hydrated: the same
       words, answered by the full search instead of being swallowed. */
    <form
      className="mhome-search"
      role="search"
      action={`/${locale}/search`}
      onPointerDown={onPrepare}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <svg className="mhome-search-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <line x1="21" y1="21" x2="16.5" y2="16.5" />
      </svg>
      <input
        ref={inputRef}
        name="q"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onPrepare}
        onKeyDown={(e) => {
          if (e.key === "Escape") onEscape();
          else if (e.key === "ArrowDown" && onEnterChooser()) e.preventDefault();
        }}
        placeholder={t("placeholder")}
        aria-label={t("placeholder")}
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
      />
      {children}
      <button type="submit" className="mhome-submit">{t("submit")}</button>
    </form>
  );
}
