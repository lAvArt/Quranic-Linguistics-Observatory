"use client";

import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import SiteHeader from "@/components/shell/SiteHeader";
import type { NameStat } from "@/lib/corpus/nameStatsClient";
import { HomeSearchBox } from "./HomeSearchBox";
import { PairBar } from "./PairBar";
import { RestingHome } from "./RestingHome";
import { ResultChooser } from "./ResultChooser";
import { ResultPanel } from "./ResultPanel";
import { rootColor, searchHref } from "./homeFormat";
import { isNameHit, type HomeHit } from "./rankHomeHits";
import type { TodaysRoot } from "./todaysRoot";
import { useHomeSearch } from "./useHomeSearch";
import { usePairSearch } from "./usePairSearch";
import "./home.css";

/**
 * `children` is the crawlable tail — the page's prose and the site's internal
 * link map, handed in from the server page.
 *
 * It has to render INSIDE `.mhome`, not after it. `.mhome` is
 * `position: fixed; inset: 0` with its own `overflow-y: auto`, so anything
 * following it in the document sits underneath a full-viewport overlay: laid
 * out at y=0 and never reachable by scrolling. Text a reader cannot reach is
 * cloaking — a worse problem than the thin page it would be fixing. Inside
 * this container it scrolls with everything else and is just the page's end.
 */
export default function MinimalHome({
  initialQuery = "",
  days,
  serverDay,
  children,
}: {
  initialQuery?: string;
  /** Today's root for every calendar day a reader can currently be in. */
  days: TodaysRoot[];
  /** The one of them the server rendered. */
  serverDay: number;
  children?: ReactNode;
}) {
  const t = useTranslations("Home");
  const tFooter = useTranslations("Footer");
  const router = useRouter();
  const locale = useLocale();

  const search = useHomeSearch(initialQuery, locale);
  const { term, active, candidates, showChooser, submitted, settleSubmit, noMatch, indexFailed } = search;
  const pair = usePairSearch(active, search.drillIdx);

  const inputRef = useRef<HTMLInputElement>(null);
  const chooserRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const focusInput = useCallback(() => inputRef.current?.focus(), []);
  const enterChooser = useCallback(() => {
    const first = chooserRef.current?.querySelector("button");
    first?.focus();
    return Boolean(first);
  }, []);

  // Enter (or the button) asks for an answer now. Typing alone never moves the
  // reader, so what Enter adds is the next step: into the list of choices, out
  // of the keyboard's way, or on to the full search when nothing is here.
  useEffect(() => {
    if (submitted === null) return;
    if (submitted !== search.q.trim()) {
      settleSubmit(); // edited since; that Enter no longer applies
    } else if (showChooser) {
      settleSubmit();
      enterChooser();
    } else if (active) {
      settleSubmit();
      // Off the input, which also lowers a phone's keyboard, and onto the
      // answer: a plain blur left keyboard and screen reader users nowhere.
      resultRef.current?.focus({ preventScroll: true });
    } else if (noMatch || indexFailed) {
      settleSubmit();
      router.push(searchHref(locale, submitted));
    }
  }, [submitted, search.q, showChooser, active, noMatch, indexFailed, settleSubmit, enterChooser, router, locale]);

  const goHome = useCallback(() => {
    pair.setOpen(false);
    search.clear();
  }, [pair, search]);

  // Choosing a row removes the row that had focus, so it is handed on: to the
  // card on the way in, to the box on the way back.
  const choose = (hit: HomeHit) => {
    search.choose(hit);
    requestAnimationFrame(() => resultRef.current?.focus({ preventScroll: true }));
  };
  const back = () => {
    if (search.selected && candidates.length > 1) search.choose(null);
    else goHome();
    // Not on touch screens, where focus alone would raise the keyboard over
    // the page the reader just asked to see again.
    if (window.matchMedia("(hover: hover)").matches) focusInput();
  };

  const enterApp = useCallback(
    (root?: string, viz = "root-network", surah?: number) => {
      const sp = new URLSearchParams({ viz });
      if (root) {
        sp.set("root", root);
        // First contact from home lands calm: dock collapsed, drawer closed,
        // focused constellation only — chrome reveals as the user reaches
        // for it (see AppShell's deep-link hydration).
        sp.set("entry", "calm");
      }
      // Surah-scoped views should land where the root actually occurs.
      if (surah) sp.set("surah", String(surah));
      router.push(`/${locale}?${sp.toString()}`);
    },
    [locale, router],
  );

  // Names have no root, so they can't use enterApp (?root=… is meaningless
  // downstream). Focus the name's first occurrence via ?token — the inspector
  // groups by that token's lemma (the name) and shows its full occurrence card.
  const enterName = useCallback(
    (stat: NameStat) => {
      const sp = new URLSearchParams({ viz: "radial-sura", entry: "calm" });
      if (stat.rep) {
        sp.set("surah", String(stat.rep.sura));
        sp.set("ayah", String(stat.rep.ayah));
        sp.set("token", `${stat.rep.sura}:${stat.rep.ayah}:${stat.rep.word}`);
      }
      if (stat.lemma) sp.set("lemma", stat.lemma);
      router.push(`/${locale}?${sp.toString()}`);
    },
    [locale, router],
  );

  // Open one specific ayah (from the result verse carousel) in the observatory.
  const openAyah = useCallback(
    // `word` is the 1-indexed matched word position (from the occurrence API):
    // deep-link it as the focused token so the graph highlights that exact
    // ayah + the inspector shows the SEARCHED word — not the ayah's first
    // proclitic (a bare ?ayah= resolves to word 1, e.g. the "وَ" conjunction).
    (s: number, a: number, word?: number) => {
      const sp = new URLSearchParams({ viz: "radial-sura", surah: String(s), ayah: String(a), entry: "calm" });
      if (word && word > 0) sp.set("token", `${s}:${a}:${word}`);
      router.push(`/${locale}?${sp.toString()}`);
    },
    [locale, router],
  );

  return (
    <div className={`mhome ${search.hasResult ? "has-result" : ""}`}>
      <div className="mhome-atmos" aria-hidden="true" />
      <SiteHeader onBrandClick={goHome} />

      <main className={`mhome-stack ${search.searching ? "is-active" : ""}`}>
        {/* Gives up its height while searching; the h1 stays in the document
            so the page keeps its heading for anyone listening to it. */}
        <div className="mhome-intro">
          <div className="mhome-intro-in">
            {/* The ayah (Fussilat 41:3) is Arabic in BOTH locales, so it pins
                its own lang/dir instead of inheriting the page's. */}
            <p className="mhome-headline" lang="ar" dir="rtl">{t("headline")}</p>
            <p className="mhome-headline-ref">{t("headlineRef")}</p>
            <h1 className="mhome-purpose">{t("purpose")}</h1>
          </div>
        </div>

        <HomeSearchBox
          value={search.q}
          locale={locale}
          inputRef={inputRef}
          onChange={search.setQ}
          onSubmit={search.submit}
          onPrepare={search.prepare}
          onEnterChooser={enterChooser}
          onEscape={goHome}
        >
          {active ? (
            <>
              <span className="mhome-matched">
                <span className="mhome-match-dot" style={{ background: rootColor(active) }} />
                {isNameHit(active) ? t("matchedName", { name: active.root }) : t("matched", { root: active.root })}
              </span>
              <button
                type="button"
                className={`mhome-pair-btn ${pair.open ? "is-on" : ""}`}
                title={t("pairButton")}
                aria-label={t("pairButton")}
                aria-expanded={pair.open}
                onClick={() => pair.setOpen((o) => !o)}
              >
                ⇄
              </button>
            </>
          ) : showChooser ? (
            <span className="mhome-matched">{t("matchesCount", { n: candidates.length })}</span>
          ) : null}
        </HomeSearchBox>

        {/* correlation bar — a second, smaller question under the first */}
        {pair.open && active && <PairBar pair={pair} active={active} query={term} locale={locale} />}

        <div className="mhome-reveal">
          {active ? (
            <ResultPanel
              cardRef={resultRef}
              stat={pair.stat ?? active}
              pairWith={pair.isActive ? pair.term : null}
              onClearPair={() => pair.setOpen(false)}
              pairVerses={pair.verses}
              drill={pair.isActive ? null : search.drill}
              query={term}
              formIdx={search.formIdx}
              drillIdx={search.drillIdx}
              onExplore={enterApp}
              onExploreName={enterName}
              onOpenAyah={openAyah}
              onBack={back}
            />
          ) : showChooser ? (
            <>
              <ResultChooser candidates={candidates} listRef={chooserRef} onPick={choose} onLeave={focusInput} />
              <Link className="mhome-all" href={searchHref(locale, term)}>{t("allInSearch")}</Link>
            </>
          ) : noMatch ? (
            <div className="mhome-nomatch">
              <p role="status">{t("noMatch", { q: term })}</p>
              <Link className="mhome-cta-p" href={searchHref(locale, term)}>
                {t("noMatchCta")} <span className="mhome-arrow" aria-hidden="true">→</span>
              </Link>
            </div>
          ) : indexFailed ? (
            <div className="mhome-nomatch">
              <p role="status">{t("indexFailed")}</p>
              {/* A full load: the index clients keep their first answer, a
                  failure included, for the life of the page. */}
              <button type="button" className="mhome-retry" onClick={() => window.location.reload()}>{t("retry")}</button>
            </div>
          ) : search.loading ? (
            <p className="mhome-loading" role="status">{t("loadingIndex")}</p>
          ) : search.searching ? null : (
            <RestingHome days={days} serverDay={serverDay} onPick={search.pick} />
          )}
        </div>

        {/* The minimal home hides the site footer, but the Kais Dukes /
            Quranic Arabic Corpus credit is a standing rule on EVERY page. It
            closes the column: fixed to the window, it was printed over
            whatever happened to be scrolled beneath it. */}
        <a
          className="mhome-credit"
          href="https://corpus.quran.com/"
          target="_blank"
          rel="noopener noreferrer"
          title={tFooter("creditTitle")}
        >
          {tFooter("credit")}
        </a>
      </main>

      {children}
    </div>
  );
}
