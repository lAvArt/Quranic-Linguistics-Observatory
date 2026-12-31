"use client";

import { useTranslations } from "next-intl";
import Icon from "@/components/ui/Icon";

interface SelectionChipProps {
  root: string | null;
  /** Shown only when no root is chosen: a lemma is a branch of its root. */
  lemma: string | null;
  ayah: number | null;
  /** Named when the ayah lies outside the surah on screen. */
  ayahSurahName: string | null;
  onClearRoot: () => void;
  onClearAyah: () => void;
}

/**
 * What is selected, and the way to let go of it. The selection follows the
 * reader from view to view, so it is always named here even when the current
 * view has no mark for it.
 */
export default function SelectionChip({ root, lemma, ayah, ayahSurahName, onClearRoot, onClearAyah }: SelectionChipProps) {
  const t = useTranslations("Index.selection");
  const word = root ?? lemma;
  if (!word && !ayah) return null;

  return (
    <span className="selection-chips" role="group" aria-label={t("label")} data-testid="selection-chips">
      {word && (
        <span className="selection-chip" data-testid="selection-chip-root">
          <bdi className="selection-chip-word" lang="ar">{word}</bdi>
          <button type="button" onClick={onClearRoot} aria-label={root ? t("clearRoot") : t("clearLemma")} title={root ? t("clearRoot") : t("clearLemma")}>
            <Icon name="close" size={14} />
          </button>
        </span>
      )}
      {ayah && (
        <span className="selection-chip" data-testid="selection-chip-ayah">
          <span>{ayahSurahName ? t("ayahElsewhere", { surah: ayahSurahName, ayah }) : t("ayah", { ayah })}</span>
          <button type="button" onClick={onClearAyah} aria-label={t("clearAyah")} title={t("clearAyah")}>
            <Icon name="close" size={14} />
          </button>
        </span>
      )}
    </span>
  );
}
