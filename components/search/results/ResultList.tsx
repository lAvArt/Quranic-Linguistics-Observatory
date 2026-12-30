"use client";

import { useEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import AyahResultCard from "@/components/search/results/AyahResultCard";
import type { ResultAyah } from "@/lib/search/engine/types";
import styles from "@/components/search/search.module.css";

/**
 * Scrolling loads more only up to here. After that the button is the only way,
 * or the text and links under a list of thousands could never be reached.
 */
const AUTO_LOAD_LIMIT = 200;

interface ResultListProps {
  ayahs: ResultAyah[];
  total: number;
  hasMore: boolean;
  onMore: () => void;
}

export default function ResultList({ ayahs, total, hasMore, onMore }: ResultListProps) {
  const t = useTranslations("SearchPage");
  const locale = useLocale();
  const button = useRef<HTMLButtonElement>(null);
  const auto = hasMore && ayahs.length < AUTO_LOAD_LIMIT;

  useEffect(() => {
    const node = button.current;
    if (!auto || !node) return;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && onMore(), { rootMargin: "500px" });
    observer.observe(node);
    return () => observer.disconnect();
    // A new page moves the button away, and it must be observed afresh.
  }, [auto, ayahs.length, onMore]);

  const nf = new Intl.NumberFormat(locale);
  return (
    <section aria-label={t("results")}>
      <ol className={styles.list}>
        {ayahs.map((entry) => (
          <li key={`${entry.sura}:${entry.ayah}`}><AyahResultCard entry={entry} /></li>
        ))}
      </ol>
      <div className={styles.more}>
        {total > 1 ? <span data-testid="search-showing">{t("showing", { shown: nf.format(ayahs.length), total: nf.format(total) })}</span> : null}
        {hasMore ? (
          <button ref={button} type="button" className={styles.loadMore} onClick={onMore} data-testid="search-load-more">{t("loadMore")}</button>
        ) : null}
      </div>
    </section>
  );
}
