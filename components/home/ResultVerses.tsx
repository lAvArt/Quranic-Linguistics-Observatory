"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { OccurrenceAyah } from "@/lib/corpus/occurrencesClient";
import { normalizeArabicForSearch } from "@/lib/search/arabicNormalize";
import { CarouselArrows, useCarouselKeys } from "./CarouselControls";
import { useSurahName } from "./homeFormat";

/**
 * Search-result verse carousel: cycles through the ayahs that contain the
 * searched word (collapsed), and on click expands to a list of up to 10. When
 * the word occurs in more ayahs than shown, a CTA sends the user to the full
 * corpus.
 */
export function ResultVerses({
  verses,
  color,
  total,
  positionsComplete,
  isHit,
  onActiveVerse,
  onOpenAyah,
  allHref,
}: {
  verses: OccurrenceAyah[];
  color: string;
  /** Ayahs there are in all, or null when only "at least these" is known. */
  total: number | null;
  /** True when `positions` lists every match. The word and form views know one
      position per ayah, so there the spelling finds the others. */
  positionsComplete: boolean;
  /** Whether a normalized word belongs to the searched word, by its spelling. */
  isHit: (normalizedWord: string) => boolean;
  /** The sūrah of the verse currently on screen (null while the full list is
      expanded), so the sūrah strip above can highlight the matching bar. */
  onActiveVerse?: (sura: number | null) => void;
  onOpenAyah: (sura: number, ayah: number, word?: number) => void;
  /** Where the whole list is. */
  allHref: string;
}) {
  const t = useTranslations("Home");
  const surahName = useSurahName();
  const isRtl = useLocale() === "ar";
  const n = verses.length;
  const [idx, setIdx] = useState(0);
  const [dir, setDir] = useState(1);
  // The verses array can be SWAPPED under a mounted carousel (the correlation
  // mode hands in the shared ayahs directly, with no unmount in between). A
  // stale index into a shorter array read undefined and crashed the whole
  // result card; clamp at the read site and snap back on shrink.
  useEffect(() => {
    if (idx >= n && n > 0) setIdx(0);
  }, [idx, n]);
  const [open, setOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (paused || open || n <= 1) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => {
      setDir(1);
      setIdx((i) => (i + 1) % n);
    }, 5500);
    return () => clearTimeout(timer);
  }, [idx, paused, open, n]);

  // Tell the sūrah strip which bar to highlight: the verse on screen (collapsed
  // carousel), or none while the full list is open. Clear on unmount.
  useEffect(() => {
    onActiveVerse?.(open ? null : verses[idx]?.sura ?? null);
  }, [idx, open, verses, onActiveVerse]);
  useEffect(() => () => onActiveVerse?.(null), [onActiveVerse]);

  const go = useCallback((i: number, d: number) => {
    setDir(d);
    setIdx(((i % n) + n) % n);
  }, [n]);

  const onKeyDown = useCarouselKeys(
    isRtl,
    useCallback(() => go(idx - 1, -1), [go, idx]),
    useCallback(() => go(idx + 1, 1), [go, idx])
  );

  const onTouchStart = (e: React.TouchEvent) => {
    const p = e.touches[0];
    touch.current = { x: p.clientX, y: p.clientY };
    setPaused(true);
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touch.current;
    touch.current = null;
    setPaused(false);
    if (!start) return;
    const p = e.changedTouches[0];
    const dx = p.clientX - start.x;
    if (Math.abs(dx) > 40) {
      const forward = isRtl ? dx > 0 : dx < 0;
      go(idx + (forward ? 1 : -1), forward ? 1 : -1);
    }
  };

  // The Uthmani rasm writes some letters as COMBINING small letters — 2:133
  // spells the name إِبْرَٰهِـۧمَ with a small high yeh (U+06E7) — and the
  // shared normalizer strips those as diacritics, so the word normalizes to
  // ابرهم and no key can match it. Restore them to real letters BEFORE
  // normalizing, here in the highlight path only: the shared normalizer keys
  // every shipped index, and changing it would desync them all.
  const restoreSmallLetters = (tok: string) =>
    tok.replace(/\u06E5|\u06E6|\u06E7|\u06E8/g, (m) =>
      m === "\u06E5" ? "و" : m === "\u06E8" ? "ن" : "ي");
  // Both readings are tried. A small wāw or yāʾ after a final hāʾ only marks a
  // long vowel (وَرَحْمَتُهُۥ), and restoring that one made a word no index holds.
  const isHitWord = (tok: string) =>
    [tok, restoreSmallLetters(tok)].some((form) => {
      const norm = normalizeArabicForSearch(form);
      return norm.length >= 2 && isHit(norm);
    });

  // Positions count the words of this same text, so they are exact. Spelling
  // alone misses words the mushaf writes differently (إِبْرَٰهِۦمَ for ابراهيم).
  const renderText = (ayah: OccurrenceAyah) =>
    ayah.text.split(" ").map((tok, j) => {
      const hl = ayah.positions.includes(j + 1) || (!positionsComplete && isHitWord(tok));
      return (
        <span key={j} className={hl ? "mhome-verse-hl" : undefined} style={hl ? { color } : undefined}>
          {tok}{" "}
        </span>
      );
    });

  const ex = verses[Math.min(idx, Math.max(0, n - 1))];
  const hasMore = total === null || total > n;
  const shownLabel = total === null ? t("versesFirst", { shown: n }) : t("versesCount", { shown: n, total });

  return (
    <div className="mhome-rv">
      <div className="mhome-rv-lab">
        <span className="mhome-where-lab">{t("versesTitle")}</span>
        <span className="mhome-where-of">{shownLabel}</span>
      </div>

      {!open ? (
        <div
          className="mhome-carousel"
          role="group"
          aria-label={t("versesTitle")}
          // The container holds focus, not the card: the card is keyed by index
          // so it REMOUNTS on every step (that is what drives the slide
          // animation), which destroys focus and would leave a keyboard user
          // stuck after a single press. The container survives every step.
          tabIndex={n > 1 ? 0 : undefined}
          onKeyDown={onKeyDown}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={(e) => {
            // Resume only once focus leaves the carousel entirely — stepping
            // between the arrows and the card is still "the user is here".
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setPaused(false);
          }}
        >
          <div className="mhome-carousel-viewport" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            <button
              key={idx}
              type="button"
              className={`mhome-verse ${dir >= 0 ? "is-next" : "is-prev"}`}
              onClick={() => setOpen(true)}
              title={`${surahName(ex.sura)} ${ex.sura}:${ex.ayah}`}
              aria-expanded={false}
            >
              <p dir="rtl" lang="ar" className="mhome-verse-ar">{renderText(ex)}</p>
              <span className="mhome-verse-ref">
                <span className="mhome-verse-name">{surahName(ex.sura)}</span>
                <span className="mhome-verse-num">{ex.sura}:{ex.ayah}</span>
              </span>
            </button>
            {n > 1 && (
              <CarouselArrows
                isRtl={isRtl}
                backLabel={t("versePrev")}
                forwardLabel={t("verseNext")}
                onBack={() => go(idx - 1, -1)}
                onForward={() => go(idx + 1, 1)}
              />
            )}
          </div>
          {n > 1 && (
            <div className="mhome-nav-row">
              <div className="mhome-dots" role="tablist" aria-label={t("versesTitle")}>
                {verses.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    role="tab"
                    aria-selected={i === idx}
                    aria-label={`${i + 1} / ${n}`}
                    className={`mhome-dot ${i === idx ? "is-active" : ""}`}
                    style={i === idx ? { color } : undefined}
                    onClick={() => go(i, i > idx ? 1 : -1)}
                  />
                ))}
              </div>
              {/* Takes the dots' place above the breakpoint: across ten verses a
                  dot row reads as decoration, a counter as position. */}
              <span className="mhome-nav-count" dir="ltr">{idx + 1} / {n}</span>
            </div>
          )}
          <div className="mhome-rv-hint">{t("versesOpenHint")}</div>
        </div>
      ) : (
        <div className="mhome-rv-open">
          <div className="mhome-bd-head">
            <span className="mhome-bd-eyebrow">{shownLabel}</span>
            <button type="button" className="mhome-bd-close" onClick={() => setOpen(false)} aria-label={t("closeVerse")}>×</button>
          </div>
          <div className="mhome-rv-list">
            {verses.map((v, i) => (
              <button key={i} type="button" className="mhome-rv-row" onClick={() => onOpenAyah(v.sura, v.ayah, v.positions[0])}>
                <p dir="rtl" lang="ar" className="mhome-rv-ar">{renderText(v)}</p>
                <span className="mhome-rv-ref">
                  <span className="mhome-verse-name">{surahName(v.sura)}</span>
                  <span className="mhome-verse-num">{v.sura}:{v.ayah}</span>
                </span>
              </button>
            ))}
          </div>
          {hasMore && (
            <Link className="mhome-rv-more" href={allHref}>
              {total === null ? t("allInSearch") : t("seeAllVerses", { total })} <span className="mhome-arrow" aria-hidden="true">→</span>
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
