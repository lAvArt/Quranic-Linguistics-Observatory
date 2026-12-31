"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { useCenterChange, type NarratorViewProps } from "@/components/rijal/NarratorMap";
import { useCardFacts } from "@/components/rijal/NarratorSearch";
import { layoutEgo, outwardSide, tabaqaOf, type Expansion } from "@/lib/rijal/layout";
import type { Neighbour, Side } from "@/lib/rijal/types";

/** The map as headings and nested lists: the same people, the same state, the same actions. */
export default function NarratorList({ center, graph, scheme, onRecenter, onToggle, onDetails, onMore, focusCenter }: NarratorViewProps) {
  const t = useTranslations("Rijal");
  const facts = useCardFacts();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useCenterChange(center.id, focusCenter, () => headingRef.current?.focus());

  const more = layoutEgo(graph, "ltr").more;

  const renderItem = ({ card }: Neighbour, parent: Expansion) => {
    const node = graph.nodes.get(card.id);
    if (!node) return null;
    const outward = outwardSide(node);
    // Someone met twice is opened where they first appear, as on the map.
    const isHere = node.parentId === parent.parentId && node.side === parent.side;
    const opened = isHere ? graph.expansions.find((e) => e.parentId === card.id && node.step > 0) : undefined;
    return (
      <li key={card.id}>
        <div className="rj-item">
          <button type="button" className="rj-item-name" onClick={() => onRecenter(card.id)} aria-label={`${card.display}${t("listJoin")}${t("list.center")}`}>
            <span dir="auto">{card.display}</span>
          </button>
          <span className="rj-facts">{facts(card).join(" · ")}</span>
          {!isHere && <span className="rj-note">{t("list.elsewhere")}</span>}
          <span className="rj-item-actions">
            {isHere && outward && (
              <button
                type="button"
                className="rj-chip"
                aria-expanded={Boolean(opened)}
                aria-label={t(opened ? "map.collapse" : outward === "teachers" ? "map.expandTeachers" : "map.expandStudents", { name: card.display })}
                onClick={() => onToggle(node)}
              >
                {opened ? t("list.collapse") : t(outward === "teachers" ? "list.expandTeachers" : "list.expandStudents")}
              </button>
            )}
            <button type="button" className="rj-chip" aria-label={t("map.details", { name: card.display })} onClick={() => onDetails(card.id)}>
              {t("list.details")}
            </button>
          </span>
        </div>
        {opened && renderBranch(opened)}
      </li>
    );
  };

  const renderBranch = (branch: Expansion) => {
    const rest = more.find((m) => m.parentId === branch.parentId && m.side === branch.side);
    const groups = new Map<number | null, Neighbour[]>();
    for (const item of branch.items) {
      const ordinal = scheme ? tabaqaOf(item.card, scheme.id)?.ordinal ?? null : null;
      groups.set(ordinal, [...(groups.get(ordinal) ?? []), item]);
    }
    const ordered = [...groups].sort(([a], [b]) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a - b));
    return (
      <>
        {ordered.map(([ordinal, items]) => (
          <div key={String(ordinal)}>
            {scheme && (
              <p className="rj-group">
                {ordinal === null ? t("view.noClass") : scheme.classes.find((c) => c.ordinal === ordinal)?.label ?? ordinal}
              </p>
            )}
            <ul className="rj-list">{items.map((item) => renderItem(item, branch))}</ul>
          </div>
        ))}
        {rest && (
          <button type="button" className="rj-chip" onClick={() => onMore(branch.parentId, branch.side)}>
            {t("map.more", { count: rest.remaining })}
          </button>
        )}
      </>
    );
  };

  return (
    <div className="rj-tree">
      <div className="rj-item is-center">
        <h2 ref={headingRef} tabIndex={-1} dir="auto">{center.display}</h2>
        <span className="rj-facts">{facts(center).join(" · ")}</span>
        <span className="rj-item-actions">
          <button type="button" className="rj-chip" aria-label={t("map.details", { name: center.display })} onClick={() => onDetails(center.id)}>
            {t("list.details")}
          </button>
        </span>
      </div>
      {(["teachers", "students"] as Side[]).map((side) => {
        const branch = graph.expansions.find((e) => e.parentId === center.id && e.side === side);
        return (
          <section key={side}>
            <h3>{t(`side.${side}`)} <span className="rj-count">{branch?.total ?? 0}</span></h3>
            {branch?.items.length ? renderBranch(branch) : <p className="rj-missing">{t("list.none")}</p>}
          </section>
        );
      })}
    </div>
  );
}
