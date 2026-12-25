"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { SURAH_NAMES, surahDisplayName } from "@/lib/data/surahData";
import { useAccessibleDialog } from "@/lib/hooks/useAccessibleDialog";
import { findSurahs, readLastRead, type ReadingPlace } from "@/lib/viz/readerText";
import { Icon } from "./icons";
import styles from "./reader.module.css";

interface SurahPickerProps {
  surahId: number;
  ayah: number;
  onPick: (place: { surah: number; ayah: number | null }) => void;
  onClose: () => void;
}

/** "2:255", "٢ ٢٥٥" or, within a surah, just "255". */
function typedPlaces(query: string, surahId: number): ReadingPlace[] {
  const digits = query.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).trim();
  const [, first, second] = digits.match(/^(\d{1,3})(?:\s*[:：\s،,/-]\s*(\d{1,3}))?$/) ?? [];
  if (!first) return [];
  const place = second ? { surah: Number(first), ayah: Number(second) } : { surah: surahId, ayah: Number(first) };
  return place.ayah >= 1 && place.ayah <= (SURAH_NAMES[place.surah]?.verses ?? 0) ? [place] : [];
}

/** Every surah, found by name or number, and a typed ayah such as 2:255. */
export default function SurahPicker({ surahId, ayah, onPick, onClose }: SurahPickerProps) {
  const t = useTranslations("Visualizations.AyahDependency.Reader");
  const tWords = useTranslations("Visualizations.AyahDependency");
  const locale = useLocale();
  const { dialogRef, handleOverlayClick } = useAccessibleDialog(true, onClose);
  const listRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState("");
  const [lastRead] = useState(readLastRead);
  const surahs = findSurahs(SURAH_NAMES, query);
  const places = typedPlaces(query, surahId);
  const resume = !query && lastRead && (lastRead.surah !== surahId || lastRead.ayah !== ayah) ? lastRead : null;
  const number = new Intl.NumberFormat(locale).format;

  useEffect(() => {
    listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "center" });
  }, []);

  const placeName = (place: ReadingPlace) => tWords("heading", { surah: surahDisplayName(place.surah, locale), ayah: place.ayah });

  return createPortal(
    // The dialog's own close button and Escape do the same.
    <div className={styles.pickerBackdrop} onClick={handleOverlayClick}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={t("chooseSurah")} tabIndex={-1} className={styles.picker} dir={locale === "ar" ? "rtl" : "ltr"} data-testid="surah-picker">
        <header>
          <h2>{t("chooseSurah")}</h2>
          <button type="button" className={styles.iconButton} aria-label={t("close")} onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            if (places.length > 0) onPick(places[0]);
            else if (query && surahs.length > 0) onPick({ surah: surahs[0], ayah: null });
          }}
        >
          <Icon name="search" />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("findSurah")} aria-label={t("findSurah")} autoComplete="off" enterKeyHint="go" />
        </form>
        <ul ref={listRef}>
          {(resume ? [resume] : places).map((place) => (
            <li key="place">
              <button type="button" className={styles.place} onClick={() => onPick(place)}>
                {resume ? t("continueAt", { place: placeName(place) }) : placeName(place)}
                <Icon name={locale === "ar" ? "back" : "forward"} />
              </button>
            </li>
          ))}
          {surahs.map((id) => (
            <li key={id}>
              <button type="button" aria-current={id === surahId ? "true" : undefined} onClick={() => onPick({ surah: id, ayah: null })}>
                <span className={styles.pickerNumber}>{number(id)}</span>
                <span className={styles.pickerName}>{surahDisplayName(id, locale)}</span>
                <span className={styles.pickerCount}>{t("ayahCount", { count: SURAH_NAMES[id].verses })}</span>
              </button>
            </li>
          ))}
          {surahs.length + places.length === 0 && <li className={styles.nothing}>{t("noSurah", { query })}</li>}
        </ul>
      </div>
    </div>,
    document.body
  );
}
