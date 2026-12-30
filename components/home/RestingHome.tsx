"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { resolveGloss } from "@/lib/data/rootGloss";
import type { TodaysRoot } from "./todaysRoot";

const EXAMPLES = ["first", "second", "third"] as const;

const isArabic = (s: string) => /[؀-ۿ]/.test(s);

/** The reader's own calendar day, as days since 1970-01-01. */
const localEpochDay = () =>
  Math.floor((Date.now() - new Date().getTimezoneOffset() * 60_000) / 86_400_000);
const never = () => () => {};

/**
 * What sits under the search box before it is used: something to try, today's
 * root, and the other ways in. One line each — the box above is the page.
 */
export function RestingHome({
  days,
  serverDay,
  onPick,
}: {
  days: TodaysRoot[];
  serverDay: number;
  onPick: (query: string) => void;
}) {
  const t = useTranslations("Home");
  const locale = useLocale();
  // The server can only render its own day. The root changes at the reader's
  // midnight, so theirs replaces it after hydration when the two differ.
  const day = useSyncExternalStore(never, localEpochDay, () => serverDay);
  const today = days.find((d) => d.epochDay === day) ?? days.find((d) => d.epochDay === serverDay);
  const gloss = today && resolveGloss(locale, today.bare, today.gloss);

  return (
    <div className="mhome-resting">
      <div className="mhome-try">
        <span className="mhome-try-lab">{t("tryLabel")}</span>
        {EXAMPLES.map((key) => {
          const term = t(`examples.${key}.term`);
          const arabic = isArabic(term);
          return (
            <button key={key} type="button" className="mhome-chip" onClick={() => onPick(term)}>
              <span className={arabic ? "mhome-chip-ar" : undefined} lang={arabic ? "ar" : undefined} dir={arabic ? "rtl" : undefined}>
                {term}
              </span>
              <span className="mhome-chip-gloss">{t(`examples.${key}.kind`)}</span>
            </button>
          );
        })}
      </div>

      {today && gloss && (
        <button type="button" className="mhome-today" onClick={() => onPick(today.bare)}>
          {t.rich("todayLine", {
            root: today.root,
            gloss: gloss.text,
            r: (chunks) => <span className="mhome-today-ar" lang="ar" dir="rtl">{chunks}</span>,
            g: (chunks) => (
              <span className={gloss.isAr ? "mhome-gloss-ar" : undefined} dir={gloss.isAr ? "rtl" : "ltr"} lang={gloss.isAr ? "ar" : "en"}>
                {chunks}
              </span>
            ),
          })}
        </button>
      )}

      <nav className="mhome-ways" aria-label={t("waysLabel")}>
        <Link href={`/${locale}?viz=radial-sura`}>{t("wayGraphs")}</Link>
        <Link href={`/${locale}/search`}>{t("waySearch")}</Link>
        <Link href={`/${locale}/quiz`}>{t("wayQuiz")}</Link>
      </nav>
    </div>
  );
}
