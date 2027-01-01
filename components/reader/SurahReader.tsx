"use client";

import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SURAH_NAMES, surahDisplayName } from "@/lib/data/surahData";
import type { CorpusToken } from "@/lib/schema/types";
import { neighbourWord, openingBasmala, TEXT_SIZES, type ReaderAyah } from "@/lib/viz/readerText";
import SurahText, { type SurahTextHandle, type WordPlace } from "./SurahText";
import WordSheet from "./WordSheet";
import { useAyahFacts } from "./useAyahFacts";
import styles from "./reader.module.css";

interface SurahReaderProps {
  tokens: CorpusToken[];
  surahId: number;
  ayahs: ReaderAyah[];
  /** The selected ayah, which the text moves to unless it was reached by reading. */
  ayah: number;
  textSize: number;
  highlightRoot: string | null;
  isPhone: boolean;
  /** The app's own details panel is open and shows the chosen word already. */
  detailsOpen: boolean;
  colorOf: (token: CorpusToken) => string;
  /** The ayah at the reading line, while the text moves. */
  onVisibleAyah: (ayah: number) => void;
  /** The ayah the reader came to rest at. */
  onRead: (ayah: number) => void;
  onWord: (token: CorpusToken) => void;
  /** Where given, a press on the text opens the whole ayah and no word sheet. */
  onAyah?: (ayah: number) => void;
  /** The reader came back from an ayah's words by keyboard: put them on it. */
  focusOnArrival?: boolean;
  onSurahChange?: (surahId: number) => void;
}

/** Space left above an ayah the text is moved to. */
const LEAD = 12;
/** A pause this long is the end of a scroll, momentum included. */
const REST_MS = 220;

export default function SurahReader({
  tokens,
  surahId,
  ayahs,
  ayah,
  textSize,
  highlightRoot,
  isPhone,
  detailsOpen,
  colorOf,
  onVisibleAyah,
  onRead,
  onWord,
  onAyah,
  focusOnArrival,
  onSurahChange,
}: SurahReaderProps) {
  const t = useTranslations("Visualizations.AyahDependency.Reader");
  const locale = useLocale();
  const scrollRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<SurahTextHandle>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const [openWord, setOpenWord] = useState<WordPlace | null>(null);
  const [arrivedAyah, setArrivedAyah] = useState<number | null>(ayah > 1 ? ayah : null);
  const [visible, setVisible] = useState(ayah);
  const basmala = useMemo(() => openingBasmala(tokens, surahId), [tokens, surahId]);
  const fontSize = TEXT_SIZES[textSize];

  // What the reader is looking at: an ayah and how far into it, so a new text
  // size, a turned phone or a late font leaves them on the same line.
  const anchor = useRef<{ ayah: number; into: number }>({ ayah, into: 0 });
  /** The ayah last reported by reading. It comes back as `ayah` and must not move the text. */
  const reported = useRef<number | null>(null);
  /** True while the page moves the text rather than the reader. */
  const placing = useRef(true);
  const placed = useRef(0);

  const restore = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const { ayah: target, into } = anchor.current;
    const box = textRef.current?.ayahBox(target);
    placing.current = true;
    window.clearTimeout(placed.current);
    placed.current = window.setTimeout(() => (placing.current = false), REST_MS);
    if (!box || (target === 1 && into === 0)) scroller.scrollTop = 0;
    else scroller.scrollTop += box.top + into * (box.bottom - box.top) - scroller.getBoundingClientRect().top - LEAD;
  }, []);

  useLayoutEffect(() => {
    if (reported.current === ayah) return;
    reported.current = null;
    anchor.current = { ayah, into: 0 };
    setVisible(ayah);
    onVisibleAyah(ayah);
    setArrivedAyah(ayah > 1 ? ayah : null);
    restore();
  }, [ayah, ayahs, onVisibleAyah, restore]);

  useLayoutEffect(() => {
    const observer = new ResizeObserver(restore);
    observer.observe(bodyRef.current!);
    observer.observe(scrollRef.current!);
    return () => observer.disconnect();
  }, [restore]);

  const arrival = useRef(focusOnArrival ? ayah : null);
  useEffect(() => {
    if (arrival.current !== null) textRef.current?.focusAyah(arrival.current);
  }, []);

  const showSheet = isPhone || !detailsOpen;
  const callbacks = useRef({ onVisibleAyah, onRead, wordOpen: false });
  useEffect(() => {
    callbacks.current = { onVisibleAyah, onRead, wordOpen: openWord !== null && showSheet };
  });

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || ayahs.length === 0) return;
    let frame = 0;
    let rest = 0;

    const look = () => {
      frame = 0;
      const view = scroller.getBoundingClientRect();
      const left = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
      // The reading line sits near the top, and slides down over the last
      // screenful so that the closing ayahs get their turn.
      const slide = Math.max(0, 1 - left / Math.max(1, scroller.clientHeight)) * (scroller.clientHeight - LEAD);
      const line = view.top + LEAD + 24 + slide;
      let low = 0;
      let high = ayahs.length - 1;
      while (low < high) {
        const middle = (low + high + 1) >> 1;
        const box = textRef.current?.ayahBox(ayahs[middle].ayah);
        if (box && box.top <= line) low = middle;
        else high = middle - 1;
      }
      const last = anchor.current.ayah;
      const current = ayahs[low].ayah;
      const box = textRef.current?.ayahBox(current);
      const height = box ? box.bottom - box.top : 0;
      anchor.current = { ayah: current, into: box && height ? (view.top + LEAD - box.top) / height : 0 };
      if (current !== last) {
        setVisible(current);
        callbacks.current.onVisibleAyah(current);
      }
    };
    const onScroll = () => {
      if (placing.current) return;
      frame ||= requestAnimationFrame(look);
      window.clearTimeout(rest);
      rest = window.setTimeout(() => {
        look();
        const { ayah: read } = anchor.current;
        // With a word open, that word is what the address names.
        if (callbacks.current.wordOpen || read === reported.current) return;
        reported.current = read;
        // The shell around the text follows when it can; the scroll does not wait.
        startTransition(() => callbacks.current.onRead(read));
      }, REST_MS);
    };
    const onHand = () => {
      placing.current = false;
      setArrivedAyah(null);
      // Without a sheet to close, moving on is what lets go of the word.
      if (!callbacks.current.wordOpen) setOpenWord(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (/^(Arrow|Page|Home|End| )/.test(event.key)) onHand();
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    for (const type of ["wheel", "touchmove", "pointerdown"]) scroller.addEventListener(type, onHand, { passive: true });
    scroller.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(rest);
      scroller.removeEventListener("scroll", onScroll);
      for (const type of ["wheel", "touchmove", "pointerdown"]) scroller.removeEventListener(type, onHand);
      scroller.removeEventListener("keydown", onKey);
    };
  }, [ayahs]);

  const openAt = useCallback(
    (place: WordPlace | null) => {
      setOpenWord(place);
      const token = place && ayahs.find((entry) => entry.ayah === place.ayah)?.words[place.position - 1];
      if (!token) return;
      setArrivedAyah(null);
      reported.current = token.ayah;
      setVisible(token.ayah);
      onVisibleAyah(token.ayah);
      startTransition(() => onWord(token));
    },
    [ayahs, onVisibleAyah, onWord]
  );

  // The word stays in view above its sheet.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!openWord || !scroller) return;
    const box = textRef.current?.wordBox(openWord);
    const sheet = sheetRef.current;
    if (!box) return;
    const view = scroller.getBoundingClientRect();
    // Its resting place, not its box: the sheet is still on its way up.
    const sheetTop = !sheet ? view.bottom : isPhone ? window.innerHeight - sheet.offsetHeight : sheet.getBoundingClientRect().top;
    // The margin leaves room for a gloss, which arrives later.
    const bottom = Math.min(view.bottom, sheetTop) - 32;
    const by = box.bottom > bottom ? box.bottom - bottom : box.top < view.top + 8 ? box.top - view.top - 8 : 0;
    if (by) scroller.scrollBy({ top: by, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [openWord, isPhone]);

  const closeSheet = () => {
    const from = openWord;
    setOpenWord(null);
    if (from) textRef.current?.focusAyah(from.ayah);
  };

  const openAyah = openWord ? ayahs.find((entry) => entry.ayah === openWord.ayah) : undefined;
  const openToken = openAyah?.words[(openWord?.position ?? 0) - 1];
  const facts = useAyahFacts(surahId, openAyah?.ayah ?? null, openAyah?.words.length ?? 0, locale);
  const openRoot = openToken?.root;
  const rootCount = useMemo(
    () => (openRoot ? tokens.reduce((count, token) => count + (token.root === openRoot ? 1 : 0), 0) : 0),
    [openRoot, tokens]
  );

  const surahLink = (id: number, label: string) =>
    SURAH_NAMES[id] &&
    onSurahChange && (
      <button type="button" className={styles.surahLink} onClick={() => onSurahChange(id)}>
        <small>{label}</small>
        {surahDisplayName(id, locale)}
      </button>
    );

  return (
    <>
      <div ref={scrollRef} className={styles.scroll} role="region" aria-label={t("surahText", { surah: surahDisplayName(surahId, locale) })} tabIndex={0} data-testid="surah-scroll">
        <div ref={bodyRef} className={styles.page}>
          <header className={styles.heading} dir="rtl" lang="ar">
            <h3>{`سورة ${SURAH_NAMES[surahId]?.arabic ?? surahId}`}</h3>
            {basmala && <p style={{ fontSize }} data-testid="reader-basmala">{basmala}</p>}
          </header>
          <SurahText
            ref={textRef}
            ayahs={ayahs}
            highlightRoot={highlightRoot}
            fontSize={fontSize}
            openWord={openWord}
            arrivedAyah={arrivedAyah}
            tabAyah={visible}
            onWord={openAt}
            onAyah={onAyah}
          />
          <nav className={styles.ends} aria-label={t("otherSurahs")}>
            {surahLink(surahId - 1, t("prevSurah"))}
            {surahLink(surahId + 1, t("nextSurah"))}
          </nav>
        </div>
      </div>

      {showSheet && openToken && openWord && (
        <WordSheet
          ref={sheetRef}
          token={openToken}
          color={colorOf(openToken)}
          lemma={facts.hasLemma(openToken.position) ? openToken.lemma || null : null}
          gloss={facts.glossAt(openToken.position)}
          rootCount={rootCount}
          isSheet={isPhone}
          canStep={{ back: neighbourWord(ayahs, openWord, -1) !== null, forward: neighbourWord(ayahs, openWord, 1) !== null }}
          onStep={(step) => openAt(neighbourWord(ayahs, openWord, step))}
          onClose={closeSheet}
        />
      )}
    </>
  );
}
