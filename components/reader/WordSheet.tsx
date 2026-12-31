"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { posTagKey } from "@/lib/corpus/posLabel";
import type { CorpusToken } from "@/lib/schema/types";
import { searchHref } from "@/lib/search/engine/url";
import { Icon } from "./icons";
import styles from "./reader.module.css";

interface WordSheetProps {
  ref?: Ref<HTMLElement>;
  token: CorpusToken;
  color: string;
  /** Null while the corpus gives none for this word. */
  lemma: string | null;
  gloss: string | undefined;
  /** How often the word's root occurs in the whole Quran. */
  rootCount: number;
  /** A phone's sheet rises from the screen's edge; elsewhere it is a card in the view. */
  isSheet: boolean;
  onStep: (step: 1 | -1) => void;
  canStep: { back: boolean; forward: boolean };
  onClose: () => void;
}

const CLOSE_DRAG = 72;

/** One word of the text: what it is, how often its root occurs, and where to go next. */
export default function WordSheet({ ref, token, color, lemma, gloss, rootCount, isSheet, onStep, canStep, onClose }: WordSheetProps) {
  const t = useTranslations("Visualizations.AyahDependency.Reader");
  const tWords = useTranslations("Visualizations.AyahDependency");
  const tAll = useTranslations();
  const locale = useLocale();
  const sheetRef = useRef<HTMLElement>(null);
  useImperativeHandle(ref, () => sheetRef.current!);
  const [drag, setDrag] = useState<{ from: number; by: number } | null>(null);

  // Not modal: the text stays readable behind it and the next word is one tap away.
  useEffect(() => {
    sheetRef.current?.focus({ preventScroll: true });
  }, []);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      closeRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const endDrag = () => {
    if (drag && drag.by > CLOSE_DRAG) onClose();
    setDrag(null);
  };

  const sheet = (
    <section
      ref={sheetRef}
      role="dialog"
      aria-label={t("wordLabel", { word: token.text, ayah: token.ayah })}
      tabIndex={-1}
      className={`${styles.sheet} ${isSheet ? styles.fromEdge : styles.card}`}
      dir={locale === "ar" ? "rtl" : "ltr"}
      data-testid="word-sheet"
      style={{ transform: drag?.by ? `translateY(${drag.by}px)` : undefined, transition: drag ? "none" : undefined }}
    >
      {isSheet && (
        <div
          className={styles.grip}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            setDrag({ from: event.clientY, by: 0 });
          }}
          onPointerMove={(event) => drag && setDrag({ ...drag, by: Math.max(0, event.clientY - drag.from) })}
          onPointerUp={endDrag}
          onPointerCancel={() => setDrag(null)}
        />
      )}
      <button type="button" className={`${styles.iconButton} ${styles.sheetClose}`} aria-label={t("close")} onClick={onClose}>
        <Icon name="close" />
      </button>

      {/* Laid out as the text runs: the word before on the right, after on the left. */}
      <div className={styles.sheetWord} dir="rtl">
        <button type="button" className={styles.iconButton} aria-label={t("prevWord")} disabled={!canStep.back} onClick={() => onStep(-1)}>
          <Icon name="forward" />
        </button>
        <div aria-live="polite">
          <strong lang="ar">{token.text}</strong>
          {gloss && (
            <span dir="ltr" lang="en">
              {gloss}
            </span>
          )}
        </div>
        <button type="button" className={styles.iconButton} aria-label={t("nextWord")} disabled={!canStep.forward} onClick={() => onStep(1)}>
          <Icon name="back" />
        </button>
      </div>

      <dl className={styles.facts}>
        <div>
          <dt>{t("type")}</dt>
          <dd className={styles.type}>
            <span className={styles.dot} style={{ background: color }} />
            {tAll(posTagKey(token))}
          </dd>
        </div>
        <div>
          <dt>{t("root")}</dt>
          <dd lang="ar">{token.root || "—"}</dd>
        </div>
        <div>
          <dt>{tWords("lemma")}</dt>
          <dd lang="ar">{lemma || "—"}</dd>
        </div>
      </dl>

      <Link
        className={styles.primary}
        href={searchHref(token.root ? { text: token.root, mode: "root" } : { text: token.text, mode: "word" })}
      >
        <Icon name="search" />
        {token.root ? t("allOfRoot", { root: token.root, count: rootCount }) : t("allOfWord")}
      </Link>
    </section>
  );

  return isSheet ? createPortal(sheet, document.body) : sheet;
}
