"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { useAccessibleDialog } from "@/lib/hooks/useAccessibleDialog";
import styles from "@/components/search/search.module.css";

interface FilterSheetProps {
  onClose: () => void;
  /** The count the filters leave, on the button that closes the sheet. */
  words: string;
  children: ReactNode;
}

/** The filters on a phone: a sheet over the results, which update behind it. */
export default function FilterSheet({ onClose, words, children }: FilterSheetProps) {
  const t = useTranslations("SearchPage.filters");
  const locale = useLocale();
  const { dialogRef, handleOverlayClick } = useAccessibleDialog(true, onClose);

  // Into <body>: the page panel has a backdrop filter, which would trap a fixed
  // child inside it. The page's direction sits on a wrapper, so repeat it here.
  return createPortal(
    <div className={styles.sheetBackdrop} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} onClick={handleOverlayClick}>
      <div ref={dialogRef} className={styles.sheet} role="dialog" aria-modal="true" aria-label={t("title")} tabIndex={-1} data-testid="search-filter-sheet">
        <div className={styles.sheetHead}>
          <h2>{t("title")}</h2>
          <button type="button" className={styles.clear} aria-label={t("close")} onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className={styles.sheetBody}>{children}</div>
        <button type="button" className={styles.sheetApply} onClick={onClose}>{t("apply", { words })}</button>
      </div>
    </div>,
    document.body,
  );
}
