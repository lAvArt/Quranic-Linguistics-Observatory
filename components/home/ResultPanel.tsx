"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { resolveGloss } from "@/lib/data/rootGloss";
import type { NameStat } from "@/lib/corpus/nameStatsClient";
import { lookupFormRoot, type FormIndex } from "@/lib/corpus/formIndexClient";
import { lemmaKeyOf, lookupLemma, type DrillEntry, type LemmaFormStats } from "@/lib/corpus/lemmaFormStatsClient";
import { fetchOccurrences, fetchOccurrencesByRefs, type OccurrenceAyah } from "@/lib/corpus/occurrencesClient";
import { normalizeArabicForSearch, foldRasmAlef } from "@/lib/search/arabicNormalize";
import { ResultVerses } from "./ResultVerses";
import { SurahStrip } from "./SurahStrip";
import { formatCount, rootColor, searchHref, useSurahName } from "./homeFormat";
import { isNameHit, type HomeHit } from "./rankHomeHits";

/** lemma-form-stats.json lists at most this many ayahs per lemma or form. */
const DRILL_REF_CAP = 10;

export function ResultPanel({
  cardRef,
  stat,
  pairWith = null,
  pairVerses = null,
  onClearPair,
  drill,
  query,
  formIdx,
  drillIdx,
  onExplore,
  onExploreName,
  onOpenAyah,
  onBack,
}: {
  /** Receives focus when the card replaces the list it was chosen from. */
  cardRef: RefObject<HTMLDivElement | null>;
  stat: HomeHit;
  /** Correlation mode: the companion word. The SAME card renders, scoped to
      the ayahs both words share — the caller pre-scopes `stat` and supplies
      the shared verses; here it only reshapes highlighting and hides the
      drill/forms furniture, whose subset counts the pair API does not know. */
  pairWith?: string | null;
  pairVerses?: OccurrenceAyah[] | null;
  /** Clears correlation mode (the ⇄ chip doubles as the exit). */
  onClearPair?: () => void;
  drill: { lemma: DrillEntry | null; form: DrillEntry | null } | null;
  query: string;
  formIdx: FormIndex | null;
  drillIdx: LemmaFormStats | null;
  onExplore: (root?: string, viz?: string, surah?: number) => void;
  onExploreName: (stat: NameStat) => void;
  onOpenAyah: (sura: number, ayah: number, word?: number) => void;
  onBack: () => void;
}) {
  const t = useTranslations("Home");
  const color = rootColor(stat);
  const surahName = useSurahName();
  const locale = useLocale();
  const isName = isNameHit(stat);
  const resultGloss = resolveGloss(locale, stat.bare, stat.gloss);
  const maxTop = Math.max(1, ...stat.top.map((x) => x[1]));
  // External classical-dictionary lookup word. Roots use the hamza-citation
  // form (corpus writes hamza as plain alif, e.g. امن → أمن) that Almaany/Doha
  // index by; names/words go as-is.
  const dictWord = isName ? stat.bare : stat.bare.replace(/[اأإآٱئؤء]/g, "أ");

  const statId = isName ? stat.key : stat.bare;

  // Exact-match drill-down: narrow a root result to its specific lemma (word +
  // inflections) or exact surface form. Only offered for roots that actually
  // resolve to a lemma/form.
  const [gran, setGran] = useState<"root" | "lemma" | "form">("root");
  // Smart default: if the user typed a SPECIFIC word (its normalized form isn't
  // the bare root — e.g. قرآن, whose root قرا also covers the unrelated قروء)
  // and that word has a lemma, lead with the Word view so they see just that
  // word, not the whole root family. A bare-root query (قرا) stays on Root, and
  // once the user picks a tab their choice sticks (no snap-back on data load).
  const typedSpecificWord =
    !isName && !!query && normalizeArabicForSearch(query) !== stat.bare;
  const userChoseGranRef = useRef(false);
  // The query is part of this: رحمة then رحيم are one root but two words, and a
  // tab picked for the first says nothing about the second.
  useEffect(() => {
    userChoseGranRef.current = false;
    setGran("root");
  }, [statId, query]);
  useEffect(() => {
    if (userChoseGranRef.current) return;
    setGran(typedSpecificWord && drill?.lemma ? "lemma" : "root");
  }, [typedSpecificWord, drill]);
  const chooseGran = (g: "root" | "lemma" | "form") => {
    userChoseGranRef.current = true;
    setGran(g);
  };

  // Sūrah of the verse currently shown in the carousel → the strip spotlights it.
  const [activeSura, setActiveSura] = useState<number | null>(null);
  useEffect(() => setActiveSura(null), [statId]);
  const showDrill = !pairWith && !isName && !!drill && !!(drill.lemma || drill.form);
  const drillEntry: DrillEntry | null =
    gran === "lemma" ? drill?.lemma ?? null : gran === "form" ? drill?.form ?? null : null;
  const drilling = drillEntry !== null;

  // Preview ayahs that contain the searched word — lazily fetched (best-effort).
  // Drill-down views fetch by precomputed refs; compound (multi-word) names
  // carry explicit occurrence refs (no single lemma); everything else fetches
  // by lemma (names) or bare root.
  const occ = isName ? (stat as NameStat).occ : undefined;
  const fetchTerm = isName ? stat.lemma : stat.bare;
  const canFetchVerses =
    drilling || (occ != null && occ.length > 0) || (Boolean(fetchTerm) && !/\s/.test(fetchTerm));
  // null = on its way; "failed" is its own state, because an empty list would
  // say the word has no ayahs.
  const [verses, setVerses] = useState<OccurrenceAyah[] | "failed" | null>(canFetchVerses ? null : []);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (pairVerses) {
      setVerses(pairVerses);
      return;
    }
    if (!canFetchVerses) {
      setVerses([]);
      return;
    }
    setVerses(null);
    const ac = new AbortController();
    const request = drillEntry
      ? fetchOccurrencesByRefs(
          drillEntry.refs.map(([s, a, w]) => [s, a, w, 1] as [number, number, number, number]),
          10,
          ac.signal,
        )
      : occ != null && occ.length > 0
        ? fetchOccurrencesByRefs(occ, 10, ac.signal)
        : fetchOccurrences(isName ? "lemma" : "root", fetchTerm, 10, ac.signal);
    request.then((found) => {
      // An abandoned lookup also comes back as null; it must not be shown as a
      // failure of the one that replaced it.
      if (!ac.signal.aborted) setVerses(found ?? "failed");
    });
    return () => ac.abort();
    // statId identifies the result and drillEntry the word or form inside it.
    // The granularity alone is not enough: going from رحمة to رحيم keeps both the
    // root and the Word tab, and left the first word's ayahs under the second.
  }, [statId, isName, drillEntry, pairVerses, attempt]);

  // What the count card + carousel reflect: the drilled lemma/form, else root.
  const displayCount = drilling ? drillEntry!.c : stat.count;
  const displayArabic = drilling ? drillEntry!.d : stat.root;
  // A drill entry counts occurrences, and lists one ref per ayah up to
  // DRILL_REF_CAP. Below the cap that list is the ayah total; at the cap the
  // total is not known, and the occurrence count must not stand in for it.
  const versesTotal = !drilling ? stat.verses : drillEntry!.refs.length < DRILL_REF_CAP ? drillEntry!.refs.length : null;

  // Does a normalized word belong to the current search target, by spelling?
  // Root → the word's root; lemma → the word's lemma;
  // form → exact spelling; name → the name's surface (proclitic-tolerant).
  const pairKeys = useMemo(() => {
    if (!pairWith) return null;
    const keys = new Set<string>();
    const add = (v?: string | null) => {
      if (!v) return;
      const k = foldRasmAlef(normalizeArabicForSearch(v));
      if (k.length >= 2) keys.add(k);
    };
    add(pairWith);
    if (drillIdx) {
      const lem = lookupLemma(drillIdx, pairWith);
      add(lem?.d);
      if (lem?.r) add(lem.r);
    }
    return keys;
  }, [pairWith, drillIdx]);

  const formKey = drill?.form ? normalizeArabicForSearch(drill.form.d) : null;
  const lemmaKey = drill?.lemma ? lemmaKeyOf(drill.lemma.d) : null;
  const isHit = useCallback(
    (w: string): boolean => {
      if (!w) return false;
      if (pairKeys) {
        const folded = foldRasmAlef(w);
        for (const k of pairKeys) {
          if (folded === k || folded.includes(k)) return true;
        }
        // fall through: X's own match rules apply as usual
      }
      if (gran === "form") return !!formKey && (w === formKey || foldRasmAlef(w) === formKey);
      if (gran === "lemma") {
        if (!lemmaKey || !drillIdx) return false;
        const e = drillIdx.forms[w] ?? drillIdx.forms[foldRasmAlef(w)];
        return e?.l === lemmaKey;
      }
      if (isName) {
        const target = normalizeArabicForSearch((stat as NameStat).lemma || stat.bare);
        if (!target) return false;
        const stripped = w.replace(/^(وال|فال|بال|كال|لل|ال|و|ف|ب|ك|ل)/, "");
        return w === target || stripped === target || foldRasmAlef(w) === target;
      }
      return !!formIdx && lookupFormRoot(formIdx, w) === stat.bare;
    },
    [gran, formKey, lemmaKey, drillIdx, isName, stat, formIdx],
  );

  const openInContext = () =>
    isName ? onExploreName(stat) : onExplore(stat.bare, "radial-sura", stat.first?.sura ?? stat.top[0]?.[0]);

  return (
    <div ref={cardRef} tabIndex={-1} role="group" aria-labelledby="mhome-result-head" className={`mhome-result ${pairWith ? "is-paired" : ""}`}>
      <button type="button" className="mhome-back" onClick={onBack}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="15 18 9 12 15 6" />
        </svg>
        {t("back")}
      </button>
      <div className="mhome-result-head" id="mhome-result-head">
        <div className="mhome-count">{formatCount(displayCount)}</div>
        <div className="mhome-count-lab">
          <div className="mhome-occ">
            {pairWith ? t("pairOccurrencesWith", { n: displayCount, y: pairWith }) : t("occurrences", { n: displayCount })}
          </div>
          <div className="mhome-ident">
            {pairWith && (
              <button
                type="button"
                className="mhome-pair-with"
                dir="rtl"
                lang="ar"
                title={t("pairClear")}
                onClick={onClearPair}
              >
                ⇄ {pairWith} ×
              </button>
            )}
            <span dir="rtl" lang="ar" className="mhome-ident-ar" style={{ color }}>
              {displayArabic}
            </span>
            {!drilling && locale !== "ar" && <span className="mhome-ident-tr">{stat.translit}</span>}
            {!drilling && resultGloss && (
              <span
                className={`mhome-ident-gl ${resultGloss.isAr ? "mhome-gloss-ar" : ""}`}
                dir={resultGloss.isAr ? "rtl" : "ltr"}
                lang={resultGloss.isAr ? "ar" : undefined}
              >
                {resultGloss.isAr ? `«${resultGloss.text}»` : `“${resultGloss.text}”`}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Straight under the count, so the way onward is on the first screen
          whatever the rest of the card turns out to hold. */}
      <div className="mhome-ctas">
        {/* Lands on the radial surah view — one surah, the root's words in
            context — the gentlest first graph; the network is the explicit
            next step up in density. Scoped to the SAME surah the verses below
            start in (the first occurrence) rather than the highest-frequency
            one, so the view that opens matches the verse on screen. A name has
            no root, so it opens at its first occurrence instead. */}
        <button type="button" className="mhome-cta-p" onClick={openInContext}>
          {isName ? t("exploreName") : t("exploreRoot")} <span className="mhome-arrow" aria-hidden="true">→</span>
        </button>
        <div className="mhome-ctas-sub">
          <Link className="mhome-cta-s" href={searchHref(locale, query)}>{t("allInSearch")}</Link>
          {/* Both emit ?root=…, which a name does not have. */}
          {!isName && (
            <button type="button" className="mhome-cta-s" onClick={() => onExplore(stat.bare, "root-network")}>
              {t("seeNetwork")}
            </button>
          )}
          {!isName && !pairWith && (
            <button type="button" className="mhome-cta-s" onClick={() => onExplore(stat.bare, "sankey-flow", stat.top[0]?.[0])}>
              {t("compareForms", { n: stat.forms })}
            </button>
          )}
        </div>
      </div>

      {showDrill && (
        <>
          <div className="mhome-drill" role="tablist" aria-label={t("exactLabel")}>
            {(["root", "lemma", "form"] as const).map((g) => {
              const e = g === "root" ? null : g === "lemma" ? drill!.lemma : drill!.form;
              const n = g === "root" ? stat.count : e?.c;
              const label = g === "root" ? t("granRoot") : g === "lemma" ? t("granWord") : t("granForm");
              return (
                <button
                  key={g}
                  type="button"
                  role="tab"
                  aria-selected={gran === g}
                  className={`mhome-drill-tab ${gran === g ? "is-active" : ""}`}
                  style={gran === g ? { borderColor: color, color } : undefined}
                  disabled={g !== "root" && !e}
                  onClick={() => chooseGran(g)}
                >
                  <span className="mhome-drill-lab">{label}</span>
                  {typeof n === "number" && <span className="mhome-drill-n">{formatCount(n)}</span>}
                </button>
              );
            })}
          </div>
          <div className="mhome-drill-hint">
            {gran === "lemma" ? t("granHintWord") : gran === "form" ? t("granHintForm") : t("granHintRoot")}
          </div>
        </>
      )}

      {verses === null ? (
        <div className="mhome-rv-wait" role="status">{t("versesLoading")}</div>
      ) : verses === "failed" ? (
        <div className="mhome-rv-failed" role="status">
          <span>{t("versesFailed")}</span>
          <button type="button" className="mhome-retry" onClick={() => setAttempt((n) => n + 1)}>{t("retry")}</button>
        </div>
      ) : verses.length > 0 ? (
        <ResultVerses
          verses={verses}
          color={color}
          total={versesTotal}
          positionsComplete={!drilling && !pairWith}
          isHit={isHit}
          onActiveVerse={drilling ? undefined : setActiveSura}
          onOpenAyah={onOpenAyah}
          // The same question the pair bar's own link asks.
          allHref={searchHref(locale, pairWith ? `${query} قرب:${pairWith}` : query)}
        />
      ) : null}

      {!drilling && (
        <>
          <div className="mhome-where">
            <span className="mhome-where-lab">{t("whereLabel")}</span>
            <span className="mhome-where-of">{t("ofSurahs", { n: stat.surahs })}</span>
          </div>
          <SurahStrip hist={stat.hist} color={color} height={74} activeSura={activeSura} />
          {/* The SVG bars always run sūrah 1 → 114 left-to-right, so the axis
              labels must too — even in RTL. */}
          <div className="mhome-ticks" dir="ltr">
            {["1", "30", "60", "90", "114"].map((tk) => (
              <span key={tk}>{tk}</span>
            ))}
          </div>

          <div className="mhome-top">
            {stat.top.map(([sura, c, ayah]) => (
              <div
                key={sura}
                className={`mhome-top-chip ${sura === activeSura ? "is-active" : ""}`}
                style={sura === activeSura ? { borderColor: color } : undefined}
              >
                <span className="mhome-top-name">{surahName(sura)}</span>
                {/* When the word occurs in this sūrah just once, show its verse ref
                    instead of "1×" — more useful than a count of one. */}
                {c === 1 && ayah ? (
                  <span className="mhome-top-ref">{sura}:{ayah}</span>
                ) : (
                  <>
                    <span className="mhome-top-bar">
                      <span style={{ width: `${Math.round((c / maxTop) * 100)}%`, background: color }} />
                    </span>
                    <span className="mhome-top-c" style={{ color }}>
                      {c}×
                    </span>
                  </>
                )}
              </div>
            ))}
          </div>

          <div className="mhome-stats">
            <div className="mhome-stat">
              <span className="mhome-stat-n">
                {stat.surahs}
                <span className="mhome-stat-of"> / 114</span>
              </span>
              <span className="mhome-stat-l">{t("statSurahs", { n: stat.surahs })}</span>
            </div>
            <div className="mhome-stat">
              <span className="mhome-stat-n">{formatCount(stat.verses)}</span>
              <span className="mhome-stat-l">{t("statVerses", { n: stat.verses })}</span>
            </div>
            {!pairWith && (
              <div className="mhome-stat">
                <span className="mhome-stat-n">{stat.forms}</span>
                <span className="mhome-stat-l">{t("statForms", { n: stat.forms })}</span>
              </div>
            )}
            {stat.first && (
              <div className="mhome-stat">
                <span className="mhome-stat-n mhome-stat-ref">{surahName(stat.first.sura)}</span>
                <span className="mhome-stat-l">
                  {t("statFirst")} · {stat.first.sura}:{stat.first.ayah}
                </span>
              </div>
            )}
          </div>
        </>
      )}

      {/* Classical-dictionary lookups (Almaany · لسان العرب, Doha) — small
          external links for deeper etymology. */}
      <div className="mhome-dict">
        <DictLink href={`https://www.almaany.com/ar/dict/ar-ar/${dictWord}/?c=${encodeURIComponent("لسان العرب")}`} label={t("dictAlmaany", { word: dictWord })}>
          المعاني
        </DictLink>
        <DictLink href={`https://www.dohadictionary.org/dictionary/${encodeURIComponent(dictWord)}`} label={t("dictDoha", { word: dictWord })}>
          معجم الدوحة
        </DictLink>
      </div>
    </div>
  );
}

function DictLink({ href, label, children }: { href: string; label: string; children: string }) {
  return (
    <a className="mhome-dict-badge" href={href} target="_blank" rel="noopener noreferrer" title={label} aria-label={label}>
      <span lang="ar" dir="rtl">{children}</span>
      <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
        <polyline points="15 3 21 3 21 9" />
        <line x1="10" y1="14" x2="21" y2="3" />
      </svg>
    </a>
  );
}
