"use client";

import { memo, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { spacedRoot } from "@/components/search/readingLabel";
import { tagLabelKey } from "@/components/search/results/FacetPanel";
import { quranApi } from "@/lib/api/quranApi";
import { surahDisplayName } from "@/lib/data/surahData";
import { graphHref, searchHref } from "@/lib/search/engine/url";
import type { HitWord, ResultAyah } from "@/lib/search/engine/types";
import styles from "@/components/search/search.module.css";

/** How many different matched words a card describes under its ayah. */
const MAX_DESCRIBED = 4;

function AyahResultCard({ entry }: { entry: ResultAyah }) {
  const t = useTranslations("SearchPage.card");
  const tAll = useTranslations();
  const locale = useLocale();
  const { sura, ayah, words, hits, topics } = entry;
  const marked = new Set(hits.map((hit) => hit.position));
  const marksAt = new Map(hits.map((hit) => [hit.position, hit.marks]));
  const reference = `${surahDisplayName(sura, locale)} ${sura}:${ayah}`;
  const lead = hits.find((hit) => hit.lead);

  const described = new Map<string, HitWord>();
  for (const hit of hits) {
    const key = `${hit.lemma}|${hit.root}|${hit.tag}`;
    if (!described.has(key)) described.set(key, hit);
  }

  return (
    <article className={styles.card} data-testid="search-result" data-ref={`${sura}:${ayah}`}>
      <h3 className={styles.reference}>
        {surahDisplayName(sura, locale)} <bdi dir="ltr">{sura}:{ayah}</bdi>
      </h3>
      <p className={styles.ayah} dir="rtl" lang="ar">
        {words.map((word, i) => {
          const hit = marked.has(i + 1);
          return (
            <span key={i}>
              {hit ? <mark>{markLetters(word, marksAt.get(i + 1))}</mark> : word}
              {i < words.length - 1 ? " " : ""}
            </span>
          );
        })}
      </p>

      {described.size ? (
        <ul className={styles.described}>
          {[...described.values()].slice(0, MAX_DESCRIBED).map((hit) => (
            <li key={`${hit.lemma}|${hit.root}|${hit.tag}`}>
              <bdi className={styles.arabicLabel} lang="ar">{hit.lemma || words[hit.position - 1]}</bdi>
              <span>{hit.root ? t.rich("root", { root: spacedRoot(hit.root) }) : t("noRoot")}</span>
              <span>{tAll(tagLabelKey(hit.tag))}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {topics?.length ? (
        <ul className={styles.topics} aria-label={t("topics")} data-testid="card-topics">
          {topics.map(({ english, arabic }) => {
            const text = locale === "ar" ? arabic : english;
            return <li key={text}><Link className={styles.topic} href={searchHref({ text, mode: "meaning" })} prefetch={false}>{text}</Link></li>;
          })}
        </ul>
      ) : null}

      <div className={styles.actions}>
        <Link
          className={styles.action}
          href={graphHref({ sura, ayah, position: lead?.position, root: lead?.root, lemma: lead?.lemma })}
          prefetch={false}
        >
          {t("openGraph")}
        </Link>
        <CopyButton text={reference} />
        <WordMeanings entry={entry} marked={marked} />
      </div>
    </article>
  );
}

/** The asked-for letters stand out from the rest of their word. */
function markLetters(word: string, marks: HitWord["marks"]) {
  if (!marks?.length) return word;
  let at = 0;
  const pieces = marks.flatMap(([start, end]) => {
    const before = word.slice(at, start);
    at = end;
    return [before, <span key={start} className={styles.asked}>{word.slice(start, end)}</span>];
  });
  return <span className={styles.askedIn}>{pieces}{word.slice(at)}</span>;
}

// Loading more appends cards; the ones already there have nothing to redo.
export default memo(AyahResultCard, (a, b) => a.entry === b.entry || JSON.stringify(a.entry) === JSON.stringify(b.entry));

function CopyButton({ text }: { text: string }) {
  const t = useTranslations("SearchPage.card");
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return; // No permission: leaving the label alone is the honest answer.
    }
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1800);
  };
  return (
    <button type="button" className={styles.action} onClick={copy}>
      <span aria-live="polite">{t(copied ? "copied" : "copy")}</span>
    </button>
  );
}

/**
 * English word by word, fetched for this one ayah when asked for. Quran.com's
 * terms do not let the site keep or index these, so they live in memory only.
 */
function WordMeanings({ entry, marked }: { entry: ResultAyah; marked: Set<number> }) {
  const t = useTranslations("SearchPage.card");
  const [open, setOpen] = useState(false);
  const [meanings, setMeanings] = useState<Map<number, string> | null>(null);
  const [failed, setFailed] = useState(false);

  const show = async () => {
    setOpen(!open);
    if (open || meanings) return;
    setFailed(false);
    try {
      const verse = await quranApi.getVerse(`${entry.sura}:${entry.ayah}`, {
        words: true,
        fields: ["text_uthmani"],
        wordFields: ["text_uthmani", "translation"],
      });
      const byPosition = new Map<number, string>();
      for (const word of verse.words ?? []) {
        if (word.char_type_name === "word") byPosition.set(word.position, word.translation?.text ?? "");
      }
      // Positions are what ties a meaning to its word. If the counts differ,
      // showing them would put meanings under the wrong words.
      if (byPosition.size !== entry.words.length) throw new Error("word count differs");
      setMeanings(byPosition);
    } catch {
      setFailed(true);
    }
  };

  return (
    <>
      <button type="button" className={styles.action} aria-expanded={open} onClick={show} data-testid="word-meanings-button">
        {t(open ? "hideMeanings" : "meanings")}
      </button>
      {open ? (
        <div className={styles.meanings} data-testid="word-meanings">
          {meanings ? (
            <>
              <ol dir="rtl">
                {entry.words.map((word, i) => (
                  <li key={i} className={marked.has(i + 1) ? styles.meaningHit : undefined}>
                    <span lang="ar" className={styles.arabicLabel}>{word}</span>
                    <span lang="en" dir="ltr">{meanings.get(i + 1)}</span>
                  </li>
                ))}
              </ol>
              <p className={styles.credit}>
                <a href={`https://quran.com/${entry.sura}/${entry.ayah}`} target="_blank" rel="noopener noreferrer">{t("meaningsCredit")}</a>
              </p>
            </>
          ) : (
            <p role="status">{t(failed ? "meaningsFailed" : "meaningsLoading")}</p>
          )}
        </div>
      ) : null}
    </>
  );
}
