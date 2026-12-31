"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import PartPicker from "@/components/search/PartPicker";
import { Count } from "@/components/search/results/Count";
import { isQacTag, posTagKey, QAC_TAG_POS } from "@/lib/corpus/posLabel";
import { surahDisplayName } from "@/lib/data/surahData";
import type { EngineStatus } from "@/lib/hooks/useCorpusSearch";
import type { SearchFilters, SearchResult } from "@/lib/search/engine/types";
import styles from "@/components/search/search.module.css";

/** How many values a list shows before "show all". */
const SHORT_LIST = 6;

export function tagLabelKey(tag: string) {
  return posTagKey({ tag, pos: isQacTag(tag) ? QAC_TAG_POS[tag] : "P" });
}

interface FacetPanelProps {
  result: SearchResult;
  onFilters: (filters: SearchFilters) => void;
  /** The index of word parts is its own download, fetched when this is opened. */
  parts: { status: EngineStatus; load: () => void };
}

export default function FacetPanel({ result, onFilters, parts }: FacetPanelProps) {
  const t = useTranslations("SearchPage.filters");
  const tAll = useTranslations();
  const locale = useLocale();
  const filters = result.query.filters ?? {};
  const { facets } = result;
  const toggle = <T,>(list: T[] | undefined, value: T): T[] | undefined => {
    const next = list?.includes(value) ? list.filter((item) => item !== value) : [...(list ?? []), value];
    return next.length ? next : undefined;
  };

  return (
    <div className={styles.facets}>
      <fieldset className={styles.facet}>
        <legend>{t("place")}</legend>
        <div className={styles.chipRow}>
          {(["makkah", "madinah"] as const).map((place, i) => (
            <button
              key={place}
              type="button"
              className={styles.chip}
              aria-pressed={filters.place === place}
              disabled={!facets.place[i] && filters.place !== place}
              data-testid={`facet-place-${place}`}
              onClick={() => onFilters({ ...filters, place: filters.place === place ? undefined : place })}
            >
              {t(place)} <Count n={facets.place[i]} />
            </button>
          ))}
        </div>
      </fieldset>

      <FacetList
        name="pos"
        title={t("pos")}
        values={facets.tag}
        chosen={filters.tag}
        label={(tag) => tAll(tagLabelKey(tag))}
        onToggle={(tag) => onFilters({ ...filters, tag: toggle(filters.tag, tag) })}
      />
      {result.kind === "phrase" || result.kind === "topic" ? null : (
        <PartsFacet
          key={filters.parts?.length || result.query.mode === "part" ? "open" : "closed"}
          startOpen={Boolean(filters.parts?.length) || result.query.mode === "part"}
          counts={facets.parts}
          chosen={filters.parts ?? []}
          status={parts.status}
          onOpen={parts.load}
          onChange={(codes) => onFilters({ ...filters, parts: codes.length ? codes : undefined })}
        />
      )}
      <FacetList
        name="lemma"
        title={t("lemma")}
        values={facets.lemma}
        chosen={filters.lemma}
        arabic
        label={(lemma) => lemma}
        onToggle={(lemma) => onFilters({ ...filters, lemma: toggle(filters.lemma, lemma) })}
      />
      <FacetList
        name="surah"
        title={t("surah")}
        values={facets.surah}
        chosen={filters.surah}
        label={(surah) => `${new Intl.NumberFormat(locale).format(surah)}. ${surahDisplayName(surah, locale)}`}
        onToggle={(surah) => onFilters({ ...filters, surah: toggle(filters.surah, surah) })}
      />
    </div>
  );
}

interface PartsFacetProps {
  startOpen: boolean;
  counts: [string, number][];
  chosen: string[];
  status: EngineStatus;
  onOpen: () => void;
  onChange: (codes: string[]) => void;
}

function PartsFacet({ startOpen, counts, chosen, status, onOpen, onChange }: PartsFacetProps) {
  const t = useTranslations("SearchPage.parts");
  const [open, setOpen] = useState(startOpen);
  const byCode = useMemo(() => Object.fromEntries(counts), [counts]);
  useEffect(() => { if (open && status === "idle") onOpen(); }, [open, status, onOpen]);

  return (
    <section className={styles.facet} data-testid="facet-parts">
      <button type="button" className={styles.partToggle} aria-expanded={open} onClick={() => setOpen(!open)} data-testid="facet-parts-toggle">
        <span>{t("open")}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {!open ? null : status === "ready" ? <PartPicker counts={byCode} chosen={chosen} onChange={onChange} folded /> : (
        <p className={styles.note} role="status">{t(status === "failed" ? "failed" : "loading")}</p>
      )}
    </section>
  );
}

interface FacetListProps<T extends string | number> {
  name: string;
  title: string;
  values: [T, number][];
  chosen: T[] | undefined;
  arabic?: boolean;
  label: (value: T) => string;
  onToggle: (value: T) => void;
}

function FacetList<T extends string | number>({ name, title, values, chosen = [], arabic, label, onToggle }: FacetListProps<T>) {
  const t = useTranslations("SearchPage.filters");
  const [all, setAll] = useState(false);
  // A chosen value stays listed at zero, or there would be no way to undo it here.
  const gone = chosen.filter((value) => !values.some(([v]) => v === value)).map((value): [T, number] => [value, 0]);
  const listed = [...gone, ...values];
  // One value that everything shares narrows nothing.
  if (listed.length < 2 && !chosen.length) return null;
  const short = listed.filter(([value], i) => i < SHORT_LIST || chosen.includes(value));

  return (
    <fieldset className={styles.facet} data-testid={`facet-${name}`}>
      <legend>{title}</legend>
      <div className={`${styles.facetValues} ${all ? styles.facetScroll : ""}`}>
        {(all ? listed : short).map(([value, count]) => (
          <label key={value} className={styles.facetValue}>
            <input type="checkbox" checked={chosen.includes(value)} onChange={() => onToggle(value)} value={value} />
            <span><bdi className={arabic ? styles.arabicLabel : undefined} lang={arabic ? "ar" : undefined}>{label(value)}</bdi></span>
            <Count n={count} />
          </label>
        ))}
      </div>
      {listed.length > short.length || all ? (
        <button type="button" className={styles.textButton} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t("less") : t("more", { n: listed.length })}
        </button>
      ) : null}
    </fieldset>
  );
}
