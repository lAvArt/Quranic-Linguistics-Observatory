"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { useDebounce } from "@/lib/hooks/useDebounce";
import type { Card, Id, SearchResponse } from "@/lib/rijal/types";
import { useRijal } from "@/components/rijal/useRijal";

interface NarratorSearchProps {
  label: string;
  /** Left out of the results: the other end of a connection. */
  exclude?: Id;
  autoFocus?: boolean;
  /** Only people who are on the map: no path leads to the others. */
  onMapOnly?: boolean;
  onSelect: (card: Card) => void;
}

/** Fences off a source's words (FSI…PDI) so an Arabic date keeps its order inside an English line. */
export const isolate = (raw: string) => `\u2068${raw}\u2069`;

/** What tells two narrators of one name apart, in the words the data uses. */
export function useCardFacts() {
  const t = useTranslations("Rijal");
  return (card: Card): string[] => [
    ...(card.kunya ? [isolate(card.kunya)] : []),
    t("card.death", { value: card.death.map(isolate).join(t("listJoin")) || t("notStated") }),
    ...(card.tabaqat.length ? [t("card.tabaqa", { value: card.tabaqat.map((x) => isolate(x.raw)).join(t("listJoin")) })] : []),
  ];
}

export default function NarratorSearch({ label, exclude, autoFocus, onMapOnly, onSelect }: NarratorSearchProps) {
  const t = useTranslations("Rijal");
  const facts = useCardFacts();
  const id = useId();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const typed = text.trim();
  const query = useDebounce(typed, 200);
  const { data, error } = useRijal<SearchResponse>("search", query ? { q: query, map: onMapOnly ? "1" : undefined } : null);
  // Only the answer to what is in the box now may be chosen with Enter.
  const answered = typed === query ? data : null;
  const items = answered?.items.filter((c) => c.id !== exclude) ?? [];
  const total = answered ? answered.total - (answered.items.length - items.length) : 0;
  const expanded = open && items.length > 0;
  const current = Math.min(active, items.length - 1);

  // The list scrolls and focus stays in the box, so the browser will not follow the choice.
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (expanded) listRef.current?.children[current]?.scrollIntoView({ block: "nearest" });
  }, [expanded, current]);

  const choose = (card: Card) => {
    setText("");
    setOpen(false);
    onSelect(card);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && expanded) {
      // One Escape closes the list; only the next one reaches whatever holds this box.
      event.stopPropagation();
      setOpen(false);
    }
    if (event.key === "Enter" && expanded) {
      event.preventDefault();
      choose(items[current]);
    }
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && items.length > 0) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(open ? (active + step + items.length) % items.length : 0);
      setOpen(true);
    }
  };

  let status = "";
  if (typed && error && query === typed) status = t("search.failed");
  else if (answered && total === 0) status = t("search.none", { query });
  else if (answered && total > items.length) status = t("search.more", { shown: items.length, total });
  else if (answered) status = t("search.found", { count: total });

  return (
    <div className="rj-search">
      <label htmlFor={`${id}-input`}>{label}</label>
      <div className="rj-search-box">
        <input
          id={`${id}-input`}
          className="ui-input"
          type="text"
          // An empty box would resolve "auto" to ltr and send the Arabic placeholder left.
          dir={text ? "auto" : undefined}
          autoComplete="off"
          // Only for the box a person has just asked to open.
          autoFocus={autoFocus}
          maxLength={200}
          role="combobox"
          aria-expanded={expanded}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={expanded ? `${id}-${current}` : undefined}
          aria-describedby={`${id}-hint`}
          placeholder={t("search.placeholder")}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
        />
        <ul ref={listRef} id={`${id}-list`} role="listbox" aria-label={label} className="rj-results" hidden={!expanded}>
          {items.map((card, index) => (
            <li
              key={card.id}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === current}
              // Keeps focus in the box, so blur does not close the list before the click.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(card)}
            >
              <span className="rj-name" dir="auto">{card.display}</span>
              <span className="rj-facts">{facts(card).join(" · ")}</span>
              {card.homonymCount > 0 && <span className="rj-homonym">{t("card.homonyms", { count: card.homonymCount })}</span>}
              {card.offMap && <span className="rj-note">{t("card.offMap")}</span>}
            </li>
          ))}
        </ul>
      </div>
      <p className="rj-note" role="status">{status}</p>
      <p className="rj-note rj-search-hint" id={`${id}-hint`}>{t("search.hint")}</p>
    </div>
  );
}
