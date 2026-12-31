"use client";

import { useLocale, useTranslations } from "next-intl";
import type { SearchQuery } from "@/lib/search/engine/types";
import styles from "@/components/search/search.module.css";

/** One of each kind of search, so the box explains itself by example. */
const EXAMPLES: { kind: "word" | "root" | "name" | "meaning" | "phrase" | "verse" | "letter" | "part"; query: SearchQuery }[] = [
  { kind: "word", query: { text: "كتاب" } },
  { kind: "root", query: { text: "ر ح م" } },
  { kind: "name", query: { text: "موسى" } },
  { kind: "meaning", query: { text: "kindness to parents", mode: "meaning" } },
  { kind: "phrase", query: { text: "الحمد لله رب العالمين" } },
  { kind: "verse", query: { text: "2:255" } },
  { kind: "letter", query: { text: "ق", mode: "letter" } },
  { kind: "part", query: { text: "", mode: "part", filters: { parts: ["att.3MP"] } } },
];

export default function SearchExamples({ onGo }: { onGo: (query: SearchQuery) => void }) {
  const t = useTranslations("SearchPage.examples");
  const inArabic = useLocale() === "ar";
  return (
    <section className={styles.start} data-testid="search-examples">
      <div>
        <h2 className={styles.lead}>{t("title")}</h2>
        <p className={styles.note}>{t("hint")}</p>
      </div>
      <div className={styles.examples}>
        {EXAMPLES.map(({ kind, query: example }) => {
          const query = kind === "meaning" && inArabic ? { ...example, text: "بر الوالدين" } : example;
          const arabic = kind !== "verse" && (kind !== "meaning" || inArabic);
          return (
            <button key={kind} type="button" className={styles.example} onClick={() => onGo(query)}>
              <strong><bdi className={arabic ? styles.arabicLabel : undefined} lang={arabic ? "ar" : "en"}>{query.text || "ـهم"}</bdi></strong>
              <span>{t(kind)}</span>
            </button>
          );
        })}
      </div>
      {/* The two boards, for picking instead of typing. */}
      <div className={styles.chipRow}>
        <button type="button" className={styles.textButton} data-testid="search-browse-letters" onClick={() => onGo({ text: "", mode: "letter" })}>
          {t("browseLetters")}
        </button>
        <button type="button" className={styles.textButton} data-testid="search-browse-parts" onClick={() => onGo({ text: "", mode: "part" })}>
          {t("browseParts")}
        </button>
      </div>
    </section>
  );
}
