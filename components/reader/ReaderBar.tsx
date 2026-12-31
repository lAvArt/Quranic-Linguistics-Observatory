"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { TEXT_SIZES } from "@/lib/viz/readerText";
import { Icon } from "./icons";
import styles from "./reader.module.css";

export type ReaderView = "words" | "text";

interface ReaderBarProps {
  surahName: string;
  ayah: number;
  ayahCount: number;
  /** Shown beside the ayah where the view is one ayah. */
  wordCount: number | null;
  view: ReaderView;
  /** Absent where there is only one view to offer. */
  onViewChange?: (view: ReaderView) => void;
  onPickSurah?: () => void;
  onAyah: (ayah: number) => void;
  textSize: number;
  onTextSize: (step: number) => void;
}

/** Where the reader is, and the few things to change about it. */
export default function ReaderBar({
  surahName,
  ayah,
  ayahCount,
  wordCount,
  view,
  onViewChange,
  onPickSurah,
  onAyah,
  textSize,
  onTextSize,
}: ReaderBarProps) {
  const t = useTranslations("Visualizations.AyahDependency");
  const locale = useLocale();
  const other: ReaderView = view === "text" ? "words" : "text";

  return (
    <div className={styles.bar} dir={locale === "ar" ? "rtl" : "ltr"}>
      <h2>
        <button type="button" className={styles.title} disabled={!onPickSurah} onClick={onPickSurah} aria-haspopup="dialog">
          <span>
            {t("heading", { surah: surahName, ayah })}
            {/* Isolated, or its number runs into the ayah's in Arabic. */}
            {wordCount ? <small><bdi>{t("wordCount", { count: wordCount })}</bdi></small> : null}
          </span>
          {onPickSurah && <Icon name="down" size={16} />}
        </button>
      </h2>

      {view === "words" && (
        <>
          <button type="button" className={styles.iconButton} aria-label={t("prevAyah")} title={t("prevAyah")} disabled={ayah <= 1} onClick={() => onAyah(ayah - 1)}>
            <Icon name={locale === "ar" ? "forward" : "back"} />
          </button>
          <button type="button" className={styles.iconButton} aria-label={t("nextAyah")} title={t("nextAyah")} disabled={ayah >= ayahCount} onClick={() => onAyah(ayah + 1)}>
            <Icon name={locale === "ar" ? "back" : "forward"} />
          </button>
        </>
      )}
      {view === "text" && <TextSize step={textSize} onChange={onTextSize} />}
      {onViewChange && (
        <button type="button" className={styles.control} onClick={() => onViewChange(other)}>
          <Icon name={other === "text" ? "text" : "cards"} />
          {t(other === "text" ? "Reader.showText" : "Reader.showWords")}
        </button>
      )}
    </div>
  );
}

function TextSize({ step, onChange }: { step: number; onChange: (step: number) => void }) {
  const t = useTranslations("Visualizations.AyahDependency.Reader");
  const locale = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={ref} className={styles.sizer}>
      <button ref={triggerRef} type="button" className={styles.iconButton} aria-label={t("textSize")} title={t("textSize")} aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        <svg width="22" height="18" viewBox="0 0 28 22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 19L9 3l7 16M4.4 13.5h9.2M18 19l4-9.5L26 19M19.4 15.8h5.2" />
        </svg>
      </button>
      {isOpen && (
        <div className={styles.sizes} role="group" aria-label={t("textSize")}>
          <button type="button" className={styles.iconButton} aria-label={t("smaller")} disabled={step === 0} onClick={() => onChange(step - 1)}>
            <Icon name="minus" />
          </button>
          <output>{t("sizeOf", { step: new Intl.NumberFormat(locale).format(step + 1), count: TEXT_SIZES.length })}</output>
          <button type="button" className={styles.iconButton} aria-label={t("larger")} disabled={step === TEXT_SIZES.length - 1} onClick={() => onChange(step + 1)}>
            <Icon name="plus" />
          </button>
        </div>
      )}
    </div>
  );
}
