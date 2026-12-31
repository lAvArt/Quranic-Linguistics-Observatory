"use client";

import { useLocale, useTranslations } from "next-intl";
import { usePartLabel } from "@/components/search/partLabel";
import { tagLabelKey } from "@/components/search/results/FacetPanel";
import { surahDisplayName } from "@/lib/data/surahData";
import type { SearchFilters } from "@/lib/search/engine/types";
import styles from "@/components/search/search.module.css";

interface ActiveFiltersProps {
  filters: SearchFilters;
  onFilters: (filters: SearchFilters) => void;
}

export function countFilters(filters: SearchFilters): number {
  const { surah = [], tag = [], lemma = [], parts = [], place, tier } = filters;
  return surah.length + tag.length + lemma.length + parts.length + (place ? 1 : 0) + (tier ? 1 : 0);
}

/** Every filter in force, each removable with one press. */
export default function ActiveFilters({ filters, onFilters }: ActiveFiltersProps) {
  const t = useTranslations("SearchPage");
  const tAll = useTranslations();
  const locale = useLocale();
  const { full: partName } = usePartLabel();
  const { surah = [], tag = [], lemma = [], parts = [], place, tier } = filters;
  const without = <T,>(list: T[], value: T) => (list.length > 1 ? list.filter((item) => item !== value) : undefined);

  const chips: { key: string; name: string; arabic?: boolean; next: SearchFilters }[] = [];
  if (tier) chips.push({ key: "tier", name: t(`tiers.${tier}`), next: { ...filters, tier: undefined } });
  if (place) chips.push({ key: "place", name: t(`filters.${place}`), next: { ...filters, place: undefined } });
  for (const value of surah) {
    chips.push({ key: `surah:${value}`, name: surahDisplayName(value, locale), next: { ...filters, surah: without(surah, value) } });
  }
  for (const value of tag) {
    chips.push({ key: `tag:${value}`, name: tAll(tagLabelKey(value)), next: { ...filters, tag: without(tag, value) } });
  }
  for (const value of lemma) {
    chips.push({ key: `lemma:${value}`, name: value, arabic: true, next: { ...filters, lemma: without(lemma, value) } });
  }
  for (const value of parts) {
    chips.push({ key: `part:${value}`, name: partName(value), next: { ...filters, parts: without(parts, value) } });
  }
  if (!chips.length) return null;

  return (
    <div className={styles.chipRow} role="group" aria-label={t("filters.active")} data-testid="search-active-filters">
      {chips.map(({ key, name, arabic, next }) => (
        <button key={key} type="button" className={`${styles.chip} ${styles.removable}`} aria-label={t("filters.remove", { name })} onClick={() => onFilters(next)}>
          <bdi className={arabic ? styles.arabicLabel : undefined} lang={arabic ? "ar" : undefined}>{name}</bdi>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      ))}
      {chips.length > 1 ? (
        <button type="button" className={styles.textButton} onClick={() => onFilters({})}>{t("filters.clear")}</button>
      ) : null}
    </div>
  );
}
