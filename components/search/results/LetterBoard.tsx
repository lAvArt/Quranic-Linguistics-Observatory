"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { Count } from "@/components/search/results/Count";
import { LETTER_BOARD, LETTER_BOARD_FORMS, LETTER_BOARD_MARKS } from "@/lib/search/engine/letters";
import type { SearchEngine, SearchQuery } from "@/lib/search/engine/types";
import styles from "@/components/search/search.module.css";

/** Every letter with how often it is written, to pick from when none is typed. */
export default function LetterBoard({ engine, onGo }: { engine: SearchEngine; onGo: (query: SearchQuery) => void }) {
  const t = useTranslations("SearchPage.letters");
  const counts = useMemo(() => engine.letterCounts(), [engine]);

  const board = (title: string, letters: readonly string[], marks = false) => (
    <fieldset className={styles.facet}>
      <legend>{title}</legend>
      <div className={marks ? styles.chipRow : styles.letters}>
        {letters.map((letter) => {
          const name = t.has(`names.${letter}` as never) ? t(`names.${letter}` as never) : null;
          return (
            <button key={letter} type="button" className={marks ? styles.chip : styles.letter} data-testid={`letter-${letter}`} onClick={() => onGo({ text: letter, mode: "letter" })}>
              {/* A mark needs something to sit on; the small letters stand by themselves. */}
              <bdi className={styles.arabicLabel} lang="ar">{/[\u06E5\u06E6]/.test(letter) ? letter : marks ? `\u25CC${letter}` : letter}</bdi>
              {name ? <span className={styles.chipKind}>{name}</span> : null}
              <Count n={counts.get(letter)?.times ?? 0} />
            </button>
          );
        })}
      </div>
    </fieldset>
  );

  return (
    <section className={styles.start} data-testid="letter-board">
      <div>
        <h2 className={styles.lead}>{t("title")}</h2>
        <p className={styles.note}>{t("hint")}</p>
      </div>
      {board(t("letters"), LETTER_BOARD)}
      {board(t("forms"), LETTER_BOARD_FORMS)}
      {board(t("marks"), LETTER_BOARD_MARKS, true)}
      <p className={styles.note}>{t("note")}</p>
    </section>
  );
}
