"use client";

import { useRef, type ReactNode, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { useCenterChange } from "@/components/rijal/NarratorMap";
import { useCardFacts } from "@/components/rijal/NarratorSearch";
import NeighbourPager from "@/components/rijal/NeighbourPager";
import type { Expansion } from "@/lib/rijal/layout";
import type { Card, Id, Side } from "@/lib/rijal/types";

interface NarratorRecordProps {
  center: Card;
  /** The teachers and students loaded with the person. */
  branches: Expansion[];
  /** The side whose full list is open. */
  paged: Side | null;
  busy: boolean;
  /** The centre a person has just asked for; see useCenterChange. */
  focusCenter: RefObject<Id | null>;
  /** Takes focus when a full list opens or closes. */
  panelRef: RefObject<HTMLHeadingElement | null>;
  onRecenter: (id: Id) => void;
  onMore: (side: Side) => void;
  onClose: () => void;
  /** The details. */
  children: ReactNode;
}

/** The page of somebody the map does not draw: what the books say, and whoever is linked to them. */
export default function NarratorRecord({
  center, branches, paged, busy, focusCenter, panelRef, onRecenter, onMore, onClose, children,
}: NarratorRecordProps) {
  const t = useTranslations("Rijal");
  const facts = useCardFacts();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useCenterChange(center.id, focusCenter, () => headingRef.current?.focus());

  // Most of these people have nobody, and an empty list would only say so twice.
  const sides = branches.filter((b) => b.items.length > 0);

  return (
    <article className="rj-record" aria-busy={busy}>
      <header>
        <h2 ref={headingRef} tabIndex={-1} dir="auto">{center.display}</h2>
        <p className="rj-note">{t("record.offMap")}</p>
      </header>
      <div className={sides.length > 0 ? "rj-record-body has-sides" : "rj-record-body"}>
        {children}
        {sides.length > 0 && (
          <div className="rj-tree">
            {sides.map((branch) => (
              <section key={branch.side} onKeyDown={(e) => e.key === "Escape" && paged === branch.side && onClose()}>
                <header>
                  <h3 ref={paged === branch.side ? panelRef : undefined} tabIndex={-1}>
                    {t(`side.${branch.side}`)} <span className="rj-count">{branch.total}</span>
                  </h3>
                  {paged === branch.side && <button type="button" className="rj-chip" onClick={onClose}>{t("close")}</button>}
                </header>
                {paged === branch.side ? (
                  <NeighbourPager key={`${center.id} ${branch.side}`} parentId={center.id} side={branch.side} onRecenter={onRecenter} />
                ) : (
                  <>
                    <ul className="rj-list">
                      {branch.items.map(({ card, link }) => (
                        <li key={card.id}>
                          <div className="rj-item">
                            <button type="button" className="rj-item-name" onClick={() => onRecenter(card.id)}>
                              <span dir="auto">{card.display}</span>
                            </button>
                            <span className="rj-facts">{[...(link.books ? [t("details.books", { count: link.books })] : []), ...facts(card)].join(" · ")}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                    {branch.total > branch.items.length && (
                      <button type="button" className="rj-chip" onClick={() => onMore(branch.side)}>
                        {t("map.more", { count: branch.total - branch.items.length })}
                      </button>
                    )}
                  </>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
