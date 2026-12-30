"use client";

import type { KeyboardEvent, RefObject } from "react";
import { useLocale, useTranslations } from "next-intl";
import { resolveGloss } from "@/lib/data/rootGloss";
import { formatCount, rootColor } from "./homeFormat";
import { isNameHit, type HomeHit } from "./rankHomeHits";

/**
 * Disambiguation list — shown when a query matches more than one entity (a root
 * and a same-prefix name, several names, …). The user picks; that choice then
 * renders as the full result card.
 */
export function ResultChooser({
  candidates,
  listRef,
  onPick,
  onLeave,
}: {
  candidates: HomeHit[];
  listRef: RefObject<HTMLDivElement | null>;
  onPick: (hit: HomeHit) => void;
  /** Focus goes back to the search box. */
  onLeave: () => void;
}) {
  const t = useTranslations("Home");
  const locale = useLocale();

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onLeave();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault(); // otherwise the page scrolls under the list
    const rows = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
    const next = rows.indexOf(document.activeElement as HTMLButtonElement) + (e.key === "ArrowDown" ? 1 : -1);
    if (next < 0) onLeave();
    else rows[Math.min(next, rows.length - 1)].focus();
  };

  return (
    <div className="mhome-chooser">
      <div className="mhome-chooser-lab" id="mhome-chooser-lab">{t("chooserTitle")}</div>
      <div ref={listRef} className="mhome-chooser-list" role="group" aria-labelledby="mhome-chooser-lab" onKeyDown={onKeyDown}>
        {candidates.map((c) => {
          const isName = isNameHit(c);
          const ar = isName ? c.root : c.bare;
          const gloss = resolveGloss(locale, c.bare, c.gloss);
          const color = rootColor(c);
          return (
            <button
              key={`${isName ? "n" : "r"}:${isName ? c.key : c.bare}`}
              type="button"
              className="mhome-chooser-row"
              onClick={() => onPick(c)}
            >
              <span className="mhome-chooser-dot" style={{ background: color }} />
              <span className="mhome-chooser-ar" dir="rtl" lang="ar">{ar}</span>
              <span className="mhome-chooser-meta">
                <span className="mhome-chooser-kind">{!isName ? t("kindRoot") : c.kind === "name" ? t("kindName") : t("kindWord")}</span>
                {gloss && (
                  <span
                    className={gloss.isAr ? "mhome-gloss-ar" : undefined}
                    dir={gloss.isAr ? "rtl" : undefined}
                    lang={gloss.isAr ? "ar" : undefined}
                  >
                    {gloss.text.split(/[/·]/)[0].trim()}
                  </span>
                )}
              </span>
              <span className="mhome-chooser-count" style={{ color }}>
                {formatCount(c.count)}
                <span className="mhome-chooser-x">×</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
