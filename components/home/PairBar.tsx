"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { searchHref } from "./homeFormat";
import type { HomeHit } from "./rankHomeHits";
import type { PairSearch } from "./usePairSearch";

/** The companion-word field, the window it searches in, and what it found. */
export function PairBar({
  pair,
  active,
  query,
  locale,
}: {
  pair: PairSearch;
  active: HomeHit;
  query: string;
  locale: string;
}) {
  const t = useTranslations("Home");
  const router = useRouter();
  const { text, term, scope, span, result } = pair;

  return (
    <div className="mhome-pair">
      <div className="mhome-pair-bar">
        <input
          value={text}
          onChange={(e) => pair.setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape") pair.setOpen(false); }}
          placeholder={t("pairPlaceholder", { word: active.root })}
          aria-label={t("pairButton")}
          autoComplete="off"
          spellCheck={false}
          dir="rtl"
        />
        <button type="button" className="mhome-pair-x" aria-label={t("closeVerse")} onClick={() => pair.setOpen(false)}>×</button>
      </div>
      {term && (
        <div className="mhome-pair-windows ui-segment" role="group" aria-label={t("pairWindowLabel")}>
          {(["ayah", "w5", "adjacent"] as const).map((w) => (
            <button
              key={w}
              type="button"
              aria-pressed={scope === w}
              onClick={() => pair.setScope(w)}
            >
              {w === "ayah"
                ? t("pairWinAyah")
                : w === "w5"
                  ? t("pairWinW5")
                  : t("pairWinAdjacent", { n: span })}
            </button>
          ))}
          {scope === "adjacent" && (
            <span className="mhome-pair-span" role="group" aria-label={t("pairSpanLabel")}>
              <button
                type="button"
                aria-label={t("pairSpanLess")}
                disabled={span <= 1}
                onClick={() => pair.setSpan((n) => Math.max(1, n - 1))}
              >
                −
              </button>
              <span className="mhome-pair-span-n" dir="ltr">± {span}</span>
              <button
                type="button"
                aria-label={t("pairSpanMore")}
                disabled={span >= 10}
                onClick={() => pair.setSpan((n) => Math.min(10, n + 1))}
              >
                +
              </button>
            </span>
          )}
        </div>
      )}
      {term && (
        pair.busy && !result ? (
          <p className="mhome-pair-note">{t("pairSearching")}</p>
        ) : result && result.count > 0 ? (
          <div className="mhome-pair-notewrap">
            <p className="mhome-pair-note">
              {t("pairCount", { n: result.count, x: active.root, y: term })}
            </p>
            {/* The card shows ten ayahs at most; the full set lives in the
                search workspace, which runs the SAME question through the
                قرب: operator — client-side, uncapped, previewable. */}
            <button
              type="button"
              className="mhome-rv-more"
              onClick={() =>
                router.push(searchHref(locale, `${query || active.bare} قرب:${term}`))
              }
            >
              {t("pairSeeAll", { n: result.count })} <span className="mhome-arrow" aria-hidden="true">→</span>
            </button>
          </div>
        ) : pair.failed ? (
          <p className="mhome-pair-note" role="status">{t("versesFailed")}</p>
        ) : result ? (
          <p className="mhome-pair-note">{t("pairNone", { x: active.root, y: term })}</p>
        ) : null
      )}
    </div>
  );
}
