"use client";

import { useTranslations } from "next-intl";
import PartPicker from "@/components/search/PartPicker";
import type { SearchQuery } from "@/lib/search/engine/types";
import { PART_COUNTS } from "@/lib/search/parts/partCounts";
import styles from "@/components/search/search.module.css";

/** Every word part with how many words have it, to start from when nothing is chosen. */
export default function PartBoard({ onGo }: { onGo: (query: SearchQuery) => void }) {
  const t = useTranslations("SearchPage.parts");
  return (
    <section className={styles.start} data-testid="part-board">
      <div>
        <h2 className={styles.lead}>{t("title")}</h2>
        <p className={styles.note}>{t("hint")}</p>
      </div>
      <PartPicker counts={PART_COUNTS} chosen={[]} onChange={(parts) => onGo({ text: "", mode: "part", filters: { parts } })} />
      <p className={styles.note}><a href="https://corpus.quran.com" target="_blank" rel="noopener noreferrer">{t("credit")}</a></p>
    </section>
  );
}
