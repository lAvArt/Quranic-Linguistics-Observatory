"use client";

import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { usePartLabel, useReadingLabel } from "@/components/search/partLabel";
import { spacedRoot } from "@/components/search/readingLabel";
import { Count } from "@/components/search/results/Count";
import { posTagKey, QAC_TAG_POS } from "@/lib/corpus/posLabel";
import { surahDisplayName } from "@/lib/data/surahData";
import { letterCount, lettersOf } from "@/lib/search/engine/letters";
import { parseQuery } from "@/lib/search/engine/parse";
import type { Interpretation, MeaningCoverage, ResultAyah, SearchFilters, SearchQuery, SearchResult, Tier } from "@/lib/search/engine/types";
import styles from "@/components/search/search.module.css";

interface ResultSummaryProps {
  result: SearchResult;
  first: ResultAyah | undefined;
  coverage: MeaningCoverage;
  onGo: (query: SearchQuery) => void;
  onFilters: (filters: SearchFilters) => void;
}

const TIERS: Tier[] = [1, 2, 3, 4];
const quote = (chunks: ReactNode) => <bdi className={styles.term} lang="ar">{chunks}</bdi>;

/** What was found, in one sentence with exact numbers, and how else to read it. */
export default function ResultSummary({ result, first, coverage, onGo, onFilters }: ResultSummaryProps) {
  const t = useTranslations("SearchPage");
  const locale = useLocale();
  const readingLabel = useReadingLabel();
  const { full: partName } = usePartLabel();
  const { query, kind, tiers, interpretations, facets } = result;
  const filters = query.filters ?? {};
  const typed = query.text.trim();
  const inAyahs = kind === "verse" || kind === "surah" || kind === "topic";

  const numbers = t(result.times === null ? "numbers" : "numbersLetters", {
    times: t("count.times", { n: result.times ?? 0 }),
    words: t(kind === "phrase" ? "count.times" : "count.words", { n: result.total }),
    ayahs: t("count.ayahs", { n: result.ayahs }),
    surahs: t("count.surahs", { n: result.surahs }),
  });

  const missing = result.total === 0;
  const filtered = missing && result.miss === null;
  const miss = filtered ? "filtered" : result.miss ?? "nothing";

  // One reading is already on screen unless it is of another kind, like a surah
  // that shares its name with a word.
  const otherReadings = interpretations.length > 1 || missing || kind === "topic" || interpretations[0]?.kind === "part" || interpretations[0]?.kind === "letter" || (interpretations[0]?.kind === "surah" && !inAyahs)
    ? interpretations
    : [];
  const shownTiers = TIERS.filter((tier) => tiers[tier - 1] > 0);
  const showTiers = shownTiers.length > 1 || Boolean(filters.tier);
  // Only where the result is less than the whole root.
  const wholeRoots = kind === "word" || kind === "lemma" || kind === "name" || kind === "translit" ? result.roots.slice(0, 3) : [];
  const aboutMeaning = kind === "meaning" || miss === "no-meaning";
  // Words typed for themselves may also be a subject: orphans, and the word orphan.
  const offerTopic = query.mode === "all" && ["word", "phrase", "lemma", "name", "translit", "meaning"].includes(kind) && !/[:*"]/.test(typed);
  const nf = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: "percent" });
  const isActive = (reading: Interpretation) => {
    const lemma = reading.query.filters?.lemma;
    return Boolean(lemma && filters.lemma?.length === 1 && filters.lemma[0] === lemma[0]);
  };

  return (
    <div className={styles.summary}>
      <div role="status" aria-live="polite" data-testid="search-summary">
        {missing ? (
          <>
            <h2 className={styles.lead}>{t(`miss.${miss}`, { typed })}</h2>
            <p className={styles.note}>{t(`missHint.${miss}`)}</p>
          </>
        ) : (
          <>
            <h2 className={styles.lead}>{lead()}</h2>
            <p className={styles.numbers} data-testid="search-total" data-total={result.total}>
              {inAyahs ? t("suggestionAyahs", { n: result.ayahs }) : numbers}
            </p>
          </>
        )}
        {kind === "root" || wholeRoots.length ? <p className={styles.note}>{t("rootNote")}</p> : null}
        {kind === "topic" && query.mode === "all" ? <p className={styles.note}>{t("topicInstead")}</p> : null}
        {kind === "topic" || (kind === "verse" && query.mode === "meaning") ? <p className={styles.note} data-testid="search-topic-note">{t("topicNote")}</p> : null}
        {result.loosened && !missing ? <p className={styles.note} data-testid="search-loosened">{t(`loosened.${result.loosened}`)}</p> : null}
      </div>

      {result.elsewhere ? (
        <div className={styles.chipRow}>
          <button type="button" className={`${styles.chip} ${styles.chipLink}`} data-testid="search-all-modes" onClick={() => onGo({ text: query.text })}>
            {t("searchAll")} <Count n={result.elsewhere} />
          </button>
        </div>
      ) : null}

      {offerTopic ? (
        <div className={styles.chipRow}>
          <button type="button" className={`${styles.chip} ${styles.chipLink}`} data-testid="search-by-topic" onClick={() => onGo({ text: typed, mode: "meaning" })}>
            {t("aboutThis")}
          </button>
        </div>
      ) : null}

      {kind === "letter" && result.miss !== "letters-in-arabic" ? (
        <div className={styles.chipRow} role="group" aria-label={t("letters.place")}>
          {([undefined, "start", "end"] as const).map((at) => (
            <button
              key={at ?? "anywhere"}
              type="button"
              className={styles.chip}
              aria-pressed={filters.at === at}
              data-testid={`letter-at-${at ?? "anywhere"}`}
              onClick={() => onFilters({ ...filters, at })}
            >
              {t(`letters.${at ?? "anywhere"}`)}
            </button>
          ))}
        </div>
      ) : null}

      {showTiers || wholeRoots.length ? (
        <div className={styles.chipRow}>
          {showTiers ? shownTiers.map((tier) => (
            <button
              key={tier}
              type="button"
              className={styles.chip}
              aria-pressed={filters.tier === tier}
              title={t("tiers.label")}
              data-testid={`search-tier-${tier}`}
              onClick={() => onFilters({ ...filters, tier: filters.tier === tier ? undefined : tier })}
            >
              {t(`tiers.${tier}`)} <Count n={tiers[tier - 1]} />
            </button>
          )) : null}
          {wholeRoots.map(({ root, count, gloss }) => (
            <button
              key={root}
              type="button"
              className={`${styles.chip} ${styles.chipLink}`}
              data-testid="search-whole-root"
              title={gloss ?? undefined}
              onClick={() => onGo({ text: `root:${root}` })}
            >
              <span>{t.rich("wholeRoot", { root: spacedRoot(root), q: quote })}</span> <Count n={count} />
            </button>
          ))}
        </div>
      ) : null}

      {otherReadings.length ? (
        <div className={styles.readings} data-testid="search-readings">
          <h3 className={styles.smallHead}>{t(missing ? "tryInstead" : "didYouMean")}</h3>
          <div className={styles.chipRow}>
            {otherReadings.map((reading) => {
              const label = readingLabel(reading);
              return (
                <button
                  key={`${reading.kind}:${reading.label}`}
                  type="button"
                  className={styles.chip}
                  aria-pressed={isActive(reading)}
                  onClick={() => (isActive(reading) ? onFilters({ ...filters, lemma: undefined }) : onGo({ sort: query.sort, ...reading.query }))}
                >
                  {reading.kind !== "lemma" ? <span className={styles.chipKind}>{t(`readingKinds.${reading.kind}`)}</span> : null}
                  <bdi className={label.arabic ? styles.arabicLabel : styles.plainLabel} lang={label.arabic ? "ar" : undefined}>{label.text}</bdi>
                  {reading.detail && (reading.kind === "meaning" || reading.kind === "name") ? (
                    locale === "ar" && reading.detailArabic
                      ? <bdi className={styles.chipKind} lang="ar">{reading.detailArabic}</bdi>
                      : <bdi className={styles.chipKind} lang="en">{reading.detail}</bdi>
                  ) : null}
                  <Count n={reading.count} />
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {aboutMeaning ? (
        <p className={styles.coverage} data-testid="search-coverage">
          {t("coverage", { covered: nf.format(coverage.roots), total: nf.format(coverage.totalRoots), share: percent.format(coverage.wordShare) })}
        </p>
      ) : null}
    </div>
  );

  /** The verses the word parts were looked for in, when the box names some. */
  function inRange(): ReactNode {
    const main = typed ? parseQuery(query.text, "all").main : null;
    if (main?.kind !== "verse") return null;
    const { surah, from, to, whole } = main.range;
    return <>{surahDisplayName(surah, locale)}{whole ? null : <> <bdi dir="ltr">{surah}:{from}{to > from ? `–${to}` : ""}</bdi></>}</>;
  }

  function lead(): ReactNode {
    const join = (labels: string[]) => labels.slice(0, 4).join(t("listSeparator")) + (labels.length > 4 ? "…" : "");
    const labelled = (of: Interpretation["kind"]) => interpretations.filter((i) => i.kind === of).map((i) => readingLabel(i).text);
    const rich = (key: string, labels: string[]) => t.rich(`lead.${key}`, { term: join(labels), typed: cleanTyped, n: labels.length, q: quote });
    const cleanTyped = typed.replace(/^\S+:/, "") || typed;

    switch (kind) {
      case "verse":
      case "surah": {
        if (!first) return typed;
        const name = surahDisplayName(first.sura, locale);
        if (kind === "surah") return t("lead.surah", { term: name });
        const main = parseQuery(query.text, query.mode ?? "all").main;
        const to = main?.kind === "verse" ? main.range.from + result.ayahs - 1 : first.ayah;
        const from = main?.kind === "verse" ? main.range.from : first.ayah;
        return <>{name} <bdi dir="ltr">{first.sura}:{from}{to > from ? `–${to}` : ""}</bdi></>;
      }
      case "root":
        return rich("root", labelled("root"));
      case "meaning": {
        const senses = labelled("meaning");
        return senses.length ? rich("meaning", senses) : rich("described", labelled("name"));
      }
      case "topic":
        return t("lead.topic", { typed });
      case "name":
        return rich("name", labelled("name").length ? labelled("name") : facets.lemma.map(([lemma]) => lemma));
      case "lemma":
        return rich("lemma", facets.lemma.map(([lemma]) => lemma));
      case "translit":
        return rich("translit", facets.lemma.map(([lemma]) => lemma));
      case "letter":
        return t.rich("lead.letter", { term: letterCount(typed) ? lettersOf(typed) : typed, n: letterCount(typed), q: quote });
      case "part": {
        const where = inRange();
        return <>{t("lead.part", { term: (filters.parts ?? []).map(partName).join(t("partsAnd")) })}{where ? <> ({where})</> : null}</>;
      }
      case "tag": {
        const tag = facets.tag[0]?.[0];
        const pos = QAC_TAG_POS[tag as keyof typeof QAC_TAG_POS] ?? "P";
        return <TagLead pos={pos} />;
      }
      default:
        return rich(kind === "phrase" ? "phrase" : "word", [cleanTyped.replace(/["«»“”*]/g, "")]);
    }
  }
}

function TagLead({ pos }: { pos: "N" | "V" | "P" | "ADJ" | "PRON" }) {
  const t = useTranslations();
  return t("SearchPage.lead.tag", { term: t(posTagKey({ pos })) });
}

