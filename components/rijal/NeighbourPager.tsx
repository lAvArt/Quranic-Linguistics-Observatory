"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useCardFacts } from "@/components/rijal/NarratorSearch";
import { useRijal } from "@/components/rijal/useRijal";
import type { EgoResponse, Id, Neighbour, Side } from "@/lib/rijal/types";

const PAGE = 50;

interface NeighbourPagerProps {
  parentId: Id;
  side: Side;
  scheme?: Id;
  /** Both left out where there is no map to add to. */
  isAdded?: (id: Id) => boolean;
  onAdd?: (item: Neighbour) => void;
  onRecenter: (id: Id) => void;
}

/** Every teacher or student of one narrator, for when there are more than the map can show. */
export default function NeighbourPager({ parentId, side, scheme, isAdded = () => false, onAdd, onRecenter }: NeighbourPagerProps) {
  const t = useTranslations("Rijal");
  const facts = useCardFacts();
  const [offset, setOffset] = useState(0);
  const { data, error, retry } = useRijal<EgoResponse>("ego", {
    id: parentId, side, scheme, offset: String(offset), limit: String(PAGE),
  });
  const page = data?.[side];
  if (error) {
    return <p role="alert">{t("loadFailed")} <button type="button" className="rj-chip" onClick={retry}>{t("retry")}</button></p>;
  }
  if (!page) return <p role="status">{t("loading")}</p>;
  return (
    <>
      <p className="rj-note" role="status">
        {t("pager.range", { from: offset + 1, to: offset + page.items.length, total: page.total })}
      </p>
      {page.unlisted ? <p className="rj-note">{t("pager.unlisted", { count: page.unlisted })}</p> : null}
      <ul className="rj-list">
        {page.items.map((item) => (
          <li key={item.card.id}>
            <div className="rj-item">
              <button type="button" className="rj-item-name" aria-label={onAdd ? `${item.card.display}${t("listJoin")}${t("list.center")}` : undefined} onClick={() => onRecenter(item.card.id)}>
                <span dir="auto">{item.card.display}</span>
              </button>
              <span className="rj-facts">{[...(item.link.books ? [t("details.books", { count: item.link.books })] : []), ...facts(item.card)].join(" · ")}</span>
              {onAdd && (
                <span className="rj-item-actions">
                  {/* Stays a button once used, or a keyboard user would lose their place in the list. */}
                  <button
                    type="button"
                    className="rj-chip"
                    aria-disabled={isAdded(item.card.id)}
                    aria-label={`${t(isAdded(item.card.id) ? "pager.added" : "pager.add")}${t("listJoin")}${item.card.display}`}
                    onClick={() => !isAdded(item.card.id) && onAdd(item)}
                  >
                    {t(isAdded(item.card.id) ? "pager.added" : "pager.add")}
                  </button>
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
      {page.total > PAGE && (
        <div className="rj-actions">
          <button type="button" className="rj-chip" disabled={offset === 0} onClick={() => setOffset(offset - PAGE)}>{t("pager.previous")}</button>
          <button type="button" className="rj-chip" disabled={offset + PAGE >= page.total} onClick={() => setOffset(offset + PAGE)}>{t("pager.next")}</button>
        </div>
      )}
    </>
  );
}
