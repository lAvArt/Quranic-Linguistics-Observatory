"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import NearbyPanel from "@/components/search/NearbyPanel";
import { spacedRoot } from "@/components/search/readingLabel";
import { Count } from "@/components/search/results/ResultSummary";
import CorpusIndex from "@/components/ui/CorpusIndex";
import { posTagKey } from "@/lib/corpus/posLabel";
import { SURAH_NAMES, surahDisplayName } from "@/lib/data/surahData";
import { useCorpusData } from "@/lib/hooks/useCorpusData";
import type { CorpusToken } from "@/lib/schema/types";
import { rootSense } from "@/lib/search/engine/rootSenses";
import type { SearchQuery } from "@/lib/search/engine/types";
import styles from "@/components/search/search.module.css";

const SURAH_PAGE_SIZE = 8;

export interface ExploreSubject {
  /** Set for a root; words without one, like most names, have only a lemma. */
  root?: string;
  lemma?: string;
}

interface RootExplorerProps {
  subject: ExploreSubject | null;
  /** The word whose neighbours are asked for, and the `near:` partner if any. */
  nearTerm: string;
  nearPair: string | null;
  onGo: (query: SearchQuery) => void;
}

function tally<T>(tokens: CorpusToken[], valueOf: (token: CorpusToken) => T | ""): [T, number][] {
  const counts = new Map<T, number>();
  for (const token of tokens) {
    const value = valueOf(token);
    if (value !== "") counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

/**
 * The slower, wider look at a root: its spread over the surahs, what stands near
 * it, and the index of everything. It needs every word as an object, which the
 * search itself does not, so it is mounted only when a reader opens it.
 */
export default function RootExplorer({ subject, nearTerm, nearPair, onGo }: RootExplorerProps) {
  const t = useTranslations("SearchWorkspace");
  const tPage = useTranslations("SearchPage");
  const { allTokens, dataStatus, isLoadingCorpus, retry } = useCorpusData();
  const [surahId, setSurahId] = useState<number | null>(null);

  if (dataStatus === "fallback" && !allTokens.length) {
    return (
      <div className={styles.exploreBody}>
        <div className={styles.message} role="alert">
          <p className={styles.note}>{tPage("failed.body")}</p>
          <button type="button" className={styles.loadMore} onClick={retry}>{tPage("failed.retry")}</button>
        </div>
      </div>
    );
  }
  if (!allTokens.length) {
    return <div className={styles.exploreBody}><p className={styles.note} role="status">{tPage("explore.loading")}</p></div>;
  }

  return (
    <div className={styles.exploreBody} data-testid="root-explorer">
      <div className={styles.exploreMain}>
        {surahId ? <SurahDossier tokens={allTokens} surahId={surahId} onGo={onGo} /> : null}
        {subject ? <RootDossier tokens={allTokens} subject={subject} /> : null}
        {nearTerm ? (
          <NearbyPanel tokens={allTokens} term={nearTerm} pairValue={nearPair} isCorpusLoading={isLoadingCorpus} />
        ) : null}
      </div>
      <section>
        <h3 className={styles.smallHead}>{t("corpusIndex")}</h3>
        <CorpusIndex
          tokens={allTokens}
          selectedSurahId={surahId ?? undefined}
          onClearSurah={() => setSurahId(null)}
          onSelectSurah={setSurahId}
          onSelectRoot={(root) => onGo({ text: `root:${root}` })}
          onSelectLemma={(lemma) => onGo({ text: lemma, filters: { lemma: [lemma] } })}
        />
      </section>
    </div>
  );
}

function RootDossier({ tokens, subject }: { tokens: CorpusToken[]; subject: ExploreSubject }) {
  const t = useTranslations("SearchWorkspace");
  const tAll = useTranslations();
  const tInfo = useTranslations("SemanticSearchPanel.rootInfo");
  const tStats = useTranslations("MorphologyInspector.rootDistribution.stats");
  const tCount = useTranslations("SearchPage.count");
  const locale = useLocale();
  const { root, lemma } = subject;
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [root, lemma]);

  const insight = useMemo(() => {
    const matching = tokens.filter((token) => (root ? token.root === root : token.lemma === lemma));
    const ayahs = new Map<number, Set<number>>();
    for (const token of matching) {
      const seen = ayahs.get(token.sura);
      if (seen) seen.add(token.ayah);
      else ayahs.set(token.sura, new Set([token.ayah]));
    }
    return {
      total: matching.length,
      ayahCount: [...ayahs.values()].reduce((sum, set) => sum + set.size, 0),
      lemmas: tally(matching, (token) => token.lemma),
      forms: tally(matching, (token) => token.text),
      kinds: tally(matching, (token) => posTagKey(token)),
      surahs: tally(matching, (token) => token.sura).map(([id, count]) => ({ id, count, ayahs: ayahs.get(id)!.size })),
    };
  }, [tokens, root, lemma]);

  if (!insight.total) return null;
  const title = root ? spacedRoot(root) : lemma;
  const gloss = root ? rootSense(root) : null;
  const from = page * SURAH_PAGE_SIZE;
  const shown = insight.surahs.slice(from, from + SURAH_PAGE_SIZE);
  const pairs = (values: [string, number][], arabic: boolean) => (
    <div className={styles.pairs}>
      {values.map(([value, count]) => (
        <span key={value}>
          {arabic ? <bdi className={styles.arabicLabel} lang="ar">{value}</bdi> : value} <Count n={count} />
        </span>
      ))}
    </div>
  );

  return (
    <article className="workspace-root-card" data-testid="search-root-dossier">
      <div className={styles.dossierHead}>
        <h3><bdi className={styles.arabicLabel} lang="ar">{title}</bdi></h3>
        {gloss ? <p lang="en" dir="ltr">{gloss}</p> : null}
      </div>
      <dl className={styles.metrics}>
        <div><dt>{tStats("occurrences")}</dt><dd><Number n={insight.total} /></dd></div>
        <div><dt>{tInfo("stats.surahs")}</dt><dd><Number n={insight.surahs.length} /></dd></div>
        <div><dt>{tStats("ayahs")}</dt><dd><Number n={insight.ayahCount} /></dd></div>
        <div><dt>{tInfo("stats.lemmas")}</dt><dd><Number n={insight.lemmas.length} /></dd></div>
      </dl>
      <div className={styles.dossierSection}>
        <h4 className={styles.smallHead}>{t("rootInsight.posMix")}</h4>
        {pairs(insight.kinds.map(([key, n]) => [tAll(key), n]), false)}
      </div>
      <div className={styles.dossierSection}>
        <h4 className={styles.smallHead}>{t("rootInsight.topLemmas")}</h4>
        {pairs(insight.lemmas.slice(0, 8), true)}
      </div>
      <div className={styles.dossierSection}>
        <h4 className={styles.smallHead}>{tInfo("formsLabel")}</h4>
        {pairs(insight.forms.slice(0, 8), true)}
      </div>
      <div className={styles.dossierSection}>
        <h4 className={styles.smallHead}>{tInfo("surahDistribution")}</h4>
        <ul className={styles.bars}>
          {shown.map(({ id, count, ayahs }) => (
            <li key={id}>
              <span><Number n={id} />. {surahDisplayName(id, locale)}</span>
              <span>{tCount("times", { n: count })} · {tAll("SearchPage.suggestionAyahs", { n: ayahs })}</span>
              <span className={styles.bar} aria-hidden><i style={{ width: `${(count / insight.surahs[0].count) * 100}%` }} /></span>
            </li>
          ))}
        </ul>
        {insight.surahs.length > SURAH_PAGE_SIZE ? (
          <div className={styles.pager} data-testid="root-dossier-surah-pager">
            <button type="button" className={styles.textButton} disabled={page === 0} onClick={() => setPage(page - 1)}>{t("surahPagePrev")}</button>
            <span>{t("surahPageStatus", { from: from + 1, to: from + shown.length, total: insight.surahs.length })}</span>
            <button
              type="button"
              className={styles.textButton}
              disabled={from + SURAH_PAGE_SIZE >= insight.surahs.length}
              onClick={() => setPage(page + 1)}
            >
              {t("surahPageNext")}
            </button>
          </div>
        ) : null}
      </div>
    </article>
  );
}

function SurahDossier({ tokens, surahId, onGo }: { tokens: CorpusToken[]; surahId: number; onGo: (query: SearchQuery) => void }) {
  const t = useTranslations("SearchWorkspace.surahInsight");
  const locale = useLocale();
  const { words, roots, lemmas } = useMemo(() => {
    const inSurah = tokens.filter((token) => token.sura === surahId);
    return { words: inSurah.length, roots: tally(inSurah, (token) => token.root), lemmas: tally(inSurah, (token) => token.lemma) };
  }, [tokens, surahId]);
  const filters = { surah: [surahId] };

  return (
    <article className="workspace-root-card" data-testid="search-surah-dossier">
      <div className={styles.dossierHead}>
        <h3><Number n={surahId} />. {surahDisplayName(surahId, locale)}</h3>
      </div>
      <dl className={styles.metrics}>
        <div><dt>{t("verses")}</dt><dd><Number n={SURAH_NAMES[surahId].verses} /></dd></div>
        <div><dt>{t("words")}</dt><dd><Number n={words} /></dd></div>
        <div><dt>{t("roots")}</dt><dd><Number n={roots.length} /></dd></div>
        <div><dt>{t("lemmas")}</dt><dd><Number n={lemmas.length} /></dd></div>
      </dl>
      <div className={styles.dossierSection}>
        <h4 className={styles.smallHead}>{t("topRoots")}</h4>
        <div className={styles.chipRow}>
          {roots.slice(0, 12).map(([root, count]) => (
            <button key={root} type="button" className={styles.chip} onClick={() => onGo({ text: `root:${root}`, filters })}>
              <bdi className={styles.arabicLabel} lang="ar">{spacedRoot(root)}</bdi> <Count n={count} />
            </button>
          ))}
        </div>
      </div>
      <div className={styles.dossierSection}>
        <h4 className={styles.smallHead}>{t("topLemmas")}</h4>
        <div className={styles.chipRow}>
          {lemmas.slice(0, 12).map(([lemma, count]) => (
            <button key={lemma} type="button" className={styles.chip} onClick={() => onGo({ text: lemma, filters: { ...filters, lemma: [lemma] } })}>
              <bdi className={styles.arabicLabel} lang="ar">{lemma}</bdi> <Count n={count} />
            </button>
          ))}
        </div>
      </div>
    </article>
  );
}

function Number({ n }: { n: number }) {
  const locale = useLocale();
  return <>{new Intl.NumberFormat(locale).format(n)}</>;
}
