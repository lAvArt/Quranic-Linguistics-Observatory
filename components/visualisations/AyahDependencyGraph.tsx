"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";

import ReaderBar, { type ReaderView } from "@/components/reader/ReaderBar";
import SurahPicker from "@/components/reader/SurahPicker";
import SurahReader from "@/components/reader/SurahReader";
import readerStyles from "@/components/reader/reader.module.css";
import { useAyahFacts } from "@/components/reader/useAyahFacts";
import { Icon } from "@/components/reader/icons";
import VizHelpNotes from "@/components/ui/VizHelpNotes";
import { Link } from "@/i18n/navigation";
import { FULL_CORPUS_TOKEN_FLOOR } from "@/lib/corpus/corpusExpectations";
import { posTagKey } from "@/lib/corpus/posLabel";
import { SURAH_NAMES, surahDisplayName } from "@/lib/data/surahData";
import { usePortalTarget } from "@/lib/hooks/usePortalTarget";
import { useVizControl } from "@/lib/hooks/VizControlContext";
import type { CorpusToken, PartOfSpeech } from "@/lib/schema/types";
import { searchHref } from "@/lib/search/engine/url";
import { getNodeColor } from "@/lib/schema/visualizationTypes";
import { getFrequencyColor, getIdentityColor, type LexicalColorMode } from "@/lib/theme/lexicalColoring";
import { wordSizeFor } from "@/lib/viz/ayahWords";
import { ayahFocusId } from "@/lib/viz/focusId";
import { ayahsOfSurah, readTextSize, writeLastRead, writeTextSize } from "@/lib/viz/readerText";
import { useVisibleArea } from "@/lib/viz/useVisibleArea";

interface AyahDependencyGraphProps {
  tokens: CorpusToken[];
  selectedSurahId: number;
  selectedAyah?: number | null;
  /** The word the reader picked, here or elsewhere. Null for a whole ayah. */
  focusedTokenId?: string | null;
  /** A wide screen starts on the running text, and a press on an ayah opens its words. */
  opensAsText?: boolean;
  /** Text or words on a wide screen, when the app keeps it (for the address and Back); an embed keeps its own. */
  wideView?: ReaderView;
  onWideView?: (view: ReaderView) => void;
  highlightRoot?: string | null;
  onTokenHover: (tokenId: string | null) => void;
  onTokenFocus: (tokenId: string) => void;
  onSurahChange?: (surahId: number) => void;
  /** Hands up the ayah on screen, which outlives a cleared selection. */
  onAyahShown?: (ayah: number) => void;
  theme?: "light" | "dark";
  lexicalColorMode?: LexicalColorMode;
}

const LEGEND_CLASSES: PartOfSpeech[] = ["N", "V", "ADJ", "PRON", "P"];

/** A step of TEXT_SIZES: larger where the screen is held further away. */
const PHONE_TEXT = 2;
const DESKTOP_TEXT = 3;
/** From this size on there is room to say what the root and the lemma are. */
const LABELLED_FROM = 52;
/** What stands under a word: type, root and lemma, and in English its gloss. */
const FOOT_PX = 78;
const GLOSS_PX = 20;
const BAR_PX = 60;
const LEAD_PX = 30;

/**
 * The Quran to read, and the words of each ayah with their root, type and lemma.
 *
 * Every screen opens on the surah as running text, as a Quran app does, with
 * nothing chosen. On a phone a tapped word opens its details. A wider screen
 * answers a press on an ayah with its words, set as a line of the mushaf would
 * be, each with its facts under it; a press on a word selects it. An embed
 * starts on the words.
 *
 * The mode is still called `dependency-tree` in URLs and saved state, but it
 * draws no tree: the corpus holds no syntax, and the links once shown here were
 * guessed from word order.
 */
export default function AyahDependencyGraph({
  tokens,
  selectedSurahId,
  selectedAyah,
  focusedTokenId = null,
  opensAsText = false,
  wideView: givenView,
  onWideView,
  highlightRoot = null,
  onTokenHover,
  onTokenFocus,
  onSurahChange,
  onAyahShown,
  theme = "dark",
  lexicalColorMode = "theme",
}: AyahDependencyGraphProps) {
  const t = useTranslations("Visualizations.AyahDependency");
  const ts = useTranslations("Visualizations.Shared");
  const tAll = useTranslations();
  const locale = useLocale();
  const wrapperRef = useRef<HTMLElement>(null);
  const portalTarget = usePortalTarget("viz-sidebar-portal");
  const area = useVisibleArea(wrapperRef);
  const { isMobileViewport: isPhone, isRightSidebarOpen, setRightSidebarOpen } = useVizControl();
  const [ownView, setOwnView] = useState<ReaderView>(opensAsText && !focusedTokenId ? "text" : "words");
  const wideView = givenView ?? ownView;
  const setWideView = onWideView ?? setOwnView;
  // A word picked elsewhere (search, the details panel, a link naming it) is
  // shown among its words; another surah opens as its text.
  const [seen, setSeen] = useState({ surah: selectedSurahId, word: focusedTokenId });
  if (seen.surah !== selectedSurahId || seen.word !== focusedTokenId) {
    setSeen({ surah: selectedSurahId, word: focusedTokenId });
    if (focusedTokenId && focusedTokenId !== seen.word) setOwnView("words");
    else if (opensAsText && seen.surah !== selectedSurahId) setOwnView("text");
  }
  const view = isPhone ? "text" : wideView;
  const [isPicking, setIsPicking] = useState(false);
  const [escapedToText, setEscapedToText] = useState(false);
  const listRef = useRef<HTMLOListElement>(null);
  /** The words were just opened by a press: put the keyboard among them. */
  const enterWords = useRef(false);
  const [hoveredRoot, setHoveredRoot] = useState<string | null>(null);
  const [textSize, setTextSize] = useState(() => readTextSize(isPhone ? PHONE_TEXT : DESKTOP_TEXT));

  // The app owns the selected ayah. A copy lives here because an embed has no
  // one to own it, and because clearing the selection must not jump to ayah 1.
  const [ayah, setAyah] = useState(selectedAyah ?? 1);
  // Where the running text is while it moves; `ayah` follows when it rests.
  const [visibleAyah, setVisibleAyah] = useState(ayah);
  const [source, setSource] = useState({ surah: selectedSurahId, ayah: selectedAyah });
  if (source.surah !== selectedSurahId || source.ayah !== selectedAyah) {
    setSource({ surah: selectedSurahId, ayah: selectedAyah });
    if (selectedAyah) setAyah(selectedAyah);
    else if (source.surah !== selectedSurahId) setAyah(1);
  }

  useEffect(() => onAyahShown?.(ayah), [ayah, onAyahShown]);

  const ayahCount = SURAH_NAMES[selectedSurahId]?.verses ?? 1;
  const surahName = surahDisplayName(selectedSurahId, locale);
  const ayahs = useMemo(() => ayahsOfSurah(tokens, selectedSurahId), [tokens, selectedSurahId]);
  const words = useMemo(() => ayahs.find((entry) => entry.ayah === ayah)?.words ?? [], [ayahs, ayah]);
  // Until the corpus is here a small sample stands in for it, with ayahs missing
  // and some words spelled otherwise. That must not pass for the surah's text.
  const isReady = view === "text" ? tokens.length >= FULL_CORPUS_TOKEN_FLOOR : words.length > 0;
  const ayahKey = `${selectedSurahId}:${ayah}`;
  const facts = useAyahFacts(selectedSurahId, view === "words" ? ayah : null, words.length, locale);

  const wordPx = useMemo(
    () =>
      wordSizeFor(
        words.map((token) => token.text),
        area.width - 32,
        area.height - BAR_PX - (opensAsText ? LEAD_PX : 0) - 24,
        FOOT_PX + (locale === "en" ? GLOSS_PX : 0)
      ),
    [area.height, area.width, locale, opensAsText, words]
  );
  const labelled = wordPx >= LABELLED_FROM;

  const goToAyah = useCallback(
    (next: number) => {
      if (next < 1 || next > ayahCount) return;
      setAyah(next);
      writeLastRead({ surah: selectedSurahId, ayah: next });
      onTokenHover(null);
      onTokenFocus(ayahFocusId(selectedSurahId, next));
    },
    [ayahCount, onTokenFocus, onTokenHover, selectedSurahId]
  );

  const openWord = useCallback(
    (token: CorpusToken) => {
      setAyah(token.ayah);
      writeLastRead({ surah: token.sura, ayah: token.ayah });
      onTokenFocus(token.id);
    },
    [onTokenFocus]
  );

  const pressAyah = useCallback(
    (next: number) => {
      enterWords.current = true;
      setWideView("words");
      goToAyah(next);
    },
    [goToAyah, setWideView]
  );

  const changeView = (next: ReaderView) => {
    setEscapedToText(false);
    setWideView(next);
  };

  useEffect(() => {
    if (view !== "words" || !enterWords.current || !listRef.current) return;
    enterWords.current = false;
    listRef.current.focus({ preventScroll: true });
  }, [view, ayah]);

  // Escape steps from an ayah's words back to the text. A picked word is let go
  // of first, by the shell; this takes the next press.
  const closesOnEscape = opensAsText && !isPhone && view === "words" && !focusedTokenId && !isPicking;
  useEffect(() => {
    if (!closesOnEscape) return;
    // Some popovers close before the key reaches the listener below.
    let popoverWasOpen = false;
    const look = (event: KeyboardEvent) => {
      if (event.key === "Escape") popoverWasOpen = document.querySelector('[role="dialog"], [role="menu"]') !== null;
    };
    const back = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || popoverWasOpen) return;
      if ((event.target as Element | null)?.closest?.('input, select, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
      setEscapedToText(true);
      setWideView("text");
    };
    window.addEventListener("keydown", look, true);
    document.addEventListener("keydown", back);
    return () => {
      window.removeEventListener("keydown", look, true);
      document.removeEventListener("keydown", back);
    };
  }, [closesOnEscape, setWideView]);

  const pickPlace = ({ surah, ayah: picked }: { surah: number; ayah: number | null }) => {
    setIsPicking(false);
    if (surah === selectedSurahId) {
      goToAyah(picked ?? 1);
      return;
    }
    onSurahChange?.(surah);
    if (picked !== null) onTokenFocus(ayahFocusId(surah, picked));
    writeLastRead({ surah, ayah: picked ?? 1 });
  };

  const changeTextSize = (step: number) => {
    setTextSize(step);
    writeTextSize(step);
  };

  const rootCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (lexicalColorMode !== "frequency") return counts;
    for (const token of tokens) {
      const key = token.root || token.lemma;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [lexicalColorMode, tokens]);
  const maxRootCount = useMemo(() => Math.max(1, ...rootCounts.values()), [rootCounts]);

  const colorOf = (token: CorpusToken) => {
    const key = token.root || token.lemma;
    if (lexicalColorMode === "frequency") return getFrequencyColor((rootCounts.get(key) ?? 0) / maxRootCount, theme);
    if (lexicalColorMode === "identity") return getIdentityColor(key, theme);
    return getNodeColor(token.pos);
  };

  const picked = opensAsText && view === "words" && !isPhone ? words.find((token) => token.id === focusedTokenId) : undefined;
  const pickedRootCount = useMemo(
    () => (picked?.root ? tokens.reduce((count, token) => count + (token.root === picked.root ? 1 : 0), 0) : 0),
    [picked?.root, tokens]
  );

  // Arriving at a word far down a long ayah must bring it into view.
  useEffect(() => {
    if (!focusedTokenId || view !== "words") return;
    wrapperRef.current
      ?.querySelector(`[data-token-id="${CSS.escape(focusedTokenId)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [focusedTokenId, view, words, wordPx]);

  const sidebar = (
    <div className="viz-left-stack ayah-words-controls" dir={locale === "ar" ? "rtl" : "ltr"}>
      {lexicalColorMode === "theme" && view === "words" && (
        <div className="viz-legend" data-tour-id="viz-legend">
          <span className="viz-legend-title">{ts("legend")}</span>
          {LEGEND_CLASSES.map((pos) => (
            <div key={pos} className="viz-legend-item">
              <div className="viz-legend-dot" style={{ background: getNodeColor(pos) }} />
              <span>{tAll(`PosTag.group.${pos}`)}</span>
            </div>
          ))}
          {highlightRoot && (
            <div className="viz-legend-item">
              <span className="ayah-words-outline-key" />
              <span>{t("outlined", { root: highlightRoot })}</span>
            </div>
          )}
        </div>
      )}

      <VizHelpNotes content={{
          title: t("Help.title"),
          description: view === "words" ? t("Help.description") : t(opensAsText && !isPhone ? "Reader.pressAyah" : "Reader.hint"),
          sections: [
            { label: t("Help.cardLabel"), text: t("Help.cardText") },
            { label: t("Help.stepLabel"), text: t("Help.stepText") },
          ],
        }}
      />
    </div>
  );

  const foot = Math.max(0, area.boxHeight - area.y - area.height);
  const phoneFrame = { bottom: 0, "--reader-foot": `max(var(--bottom-bar-h, 72px), ${foot}px)` } as React.CSSProperties;

  return (
    <section ref={wrapperRef} className="immersive-viz ayah-words" data-theme={theme}>
      {portalTarget && createPortal(sidebar, portalTarget)}

      <div
        className={readerStyles.frame}
        // On a phone the text runs on under the bar at the foot of the screen.
        style={
          area.width > 0
            ? { left: area.x, top: area.y, width: area.width, ...(isPhone ? phoneFrame : { height: area.height }) }
            : { inset: 0 }
        }
      >
        <ReaderBar
          surahName={surahName}
          ayah={view === "text" ? visibleAyah : ayah}
          ayahCount={ayahCount}
          wordCount={view === "words" ? words.length : null}
          view={view}
          onViewChange={isPhone ? undefined : changeView}
          onPickSurah={onSurahChange && (() => setIsPicking(true))}
          onAyah={goToAyah}
          textSize={textSize}
          onTextSize={changeTextSize}
        />

        {opensAsText && !isPhone && isReady && (
          <p className={readerStyles.lead} data-testid="reader-lead">
            {t(view === "text" ? "Reader.pressAyah" : "Reader.pressWord")}
          </p>
        )}

        {!isReady ? (
          <p className="ayah-words-empty">{t("noTokens", { surah: surahName })}</p>
        ) : view === "text" ? (
          <SurahReader
            key={selectedSurahId}
            tokens={tokens}
            surahId={selectedSurahId}
            ayahs={ayahs}
            ayah={ayah}
            textSize={textSize}
            highlightRoot={highlightRoot}
            isPhone={isPhone}
            detailsOpen={isRightSidebarOpen}
            colorOf={colorOf}
            onVisibleAyah={setVisibleAyah}
            onRead={goToAyah}
            onWord={openWord}
            onAyah={opensAsText && !isPhone ? pressAyah : undefined}
            focusOnArrival={escapedToText}
            onSurahChange={onSurahChange && ((surah) => pickPlace({ surah, ayah: null }))}
          />
        ) : (
          // Keyed by ayah so each one starts at its first word, not wherever the
          // last one was scrolled to.
          <div key={ayahKey} className="ayah-words-scroll">
            <ol
              ref={listRef}
              tabIndex={-1}
              aria-label={t("Reader.wordsLabel", { ayah })}
              className={`ayah-words-list${labelled ? " is-labelled" : ""}`}
              dir="rtl"
              data-testid="ayah-words"
              style={{ "--word-px": `${wordPx}px` } as React.CSSProperties}
            >
              {words.map((token) => {
                const gloss = facts.glossAt(token.position);
                const inRoot = Boolean(highlightRoot) && token.root === highlightRoot;
                const isKin = Boolean(hoveredRoot) && token.root === hoveredRoot;
                const lemma = facts.hasLemma(token.position) ? token.lemma : "";
                return (
                  <li key={token.id}>
                    <button
                      type="button"
                      className={`ayah-word${inRoot ? " in-root" : ""}${isKin ? " is-kin" : ""}`}
                      data-token-id={token.id}
                      aria-pressed={focusedTokenId === token.id}
                      style={{ "--word-type": colorOf(token) } as React.CSSProperties}
                      onMouseEnter={() => {
                        setHoveredRoot(token.root || null);
                        onTokenHover(token.id);
                      }}
                      onMouseLeave={() => {
                        setHoveredRoot(null);
                        onTokenHover(null);
                      }}
                      onClick={() => {
                        onTokenFocus(token.id);
                        // The details are the answer to this press; they never open by themselves.
                        if (opensAsText && !isPhone) setRightSidebarOpen(true);
                      }}
                    >
                      <span className="ayah-word-text" lang="ar">
                        {token.text}
                      </span>
                      <span className="ayah-word-type" dir={locale === "ar" ? "rtl" : "ltr"}>
                        {tAll(posTagKey(token))}
                      </span>
                      <span className="ayah-word-facts" dir={locale === "ar" ? "rtl" : "ltr"}>
                        {token.root && (
                          <span>
                            <span className={labelled ? "ayah-word-key" : "sr-only"}>{t("Reader.root")}</span>
                            <bdi className="ayah-word-root" lang="ar">
                              <span aria-hidden="true">{[...token.root].join("\u2009·\u2009")}</span>
                              <span className="sr-only">{token.root}</span>
                            </bdi>
                          </span>
                        )}
                        {lemma && (
                          <span>
                            <span className={labelled ? "ayah-word-key" : "sr-only"}>{t("lemma")}</span>
                            <bdi className="ayah-word-lemma" lang="ar">
                              {lemma}
                            </bdi>
                          </span>
                        )}
                      </span>
                      {gloss && (
                        <span className="ayah-word-gloss" dir="ltr" lang="en">
                          {gloss}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {picked && (
          <div className={readerStyles.foot}>
            <Link
              className={readerStyles.control}
              data-testid="reader-all-of-word"
              href={searchHref(picked.root ? { text: picked.root, mode: "root" } : { text: picked.text, mode: "word" })}
            >
              <Icon name="search" />
              {picked.root ? t("Reader.allOfRoot", { root: picked.root, count: pickedRootCount }) : t("Reader.allOfWord")}
            </Link>
          </div>
        )}
      </div>

      {isPicking && <SurahPicker surahId={selectedSurahId} ayah={view === "text" ? visibleAyah : ayah} onPick={pickPlace} onClose={() => setIsPicking(false)} />}

      {/* Global because the controls are portalled out of this section. */}
      <style jsx global>{`
        .ayah-words {
          position: relative;
          width: 100%;
          height: 100%;
          overflow: hidden;
        }
        .ayah-words-scroll {
          flex: 1;
          display: flex;
          min-height: 0;
          overflow-y: auto;
          overscroll-behavior: contain;
          padding: 8px 16px 24px;
        }
        .ayah-words-list {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          row-gap: 14px;
          /* Centres a short ayah yet lets a long one scroll from its top. */
          margin: auto;
          padding: 0;
          list-style: none;
        }
        .ayah-words-list li {
          display: flex;
        }
        .ayah-word {
          display: flex;
          flex-direction: column;
          align-items: center;
          min-width: 76px;
          padding: 2px 14px 8px;
          border: 0;
          border-radius: 14px;
          background: transparent;
          color: var(--ink);
          font: inherit;
          text-align: center;
          cursor: pointer;
          transition: background-color 0.12s ease;
        }
        .ayah-word:hover,
        .ayah-word.is-kin {
          background: color-mix(in srgb, var(--word-type) 14%, transparent);
        }
        .ayah-word.in-root {
          background: color-mix(in srgb, var(--accent) 14%, transparent);
          box-shadow: inset 0 0 0 1px var(--accent);
        }
        .ayah-word[aria-pressed="true"] {
          background: color-mix(in srgb, var(--selection) 12%, transparent);
          box-shadow: inset 0 0 0 1.5px var(--selection);
        }
        .ayah-words-list:focus {
          outline: none;
        }
        .ayah-words-list:focus-visible {
          outline: 2px solid var(--selection);
          outline-offset: 4px;
          border-radius: 14px;
        }
        .ayah-word:focus-visible {
          outline: 2px solid var(--selection);
          outline-offset: 2px;
        }
        .ayah-word-text {
          font-family: var(--font-arabic, "Amiri"), serif;
          font-size: var(--word-px);
          line-height: 1.7;
          white-space: nowrap;
        }
        .ayah-word-type {
          align-self: stretch;
          padding-top: 6px;
          border-top: 3px solid var(--word-type);
          font-size: 0.78rem;
          line-height: 1.35;
          color: var(--ink-secondary);
        }
        .ayah-word-facts {
          display: grid;
          justify-items: center;
          font-family: var(--font-arabic, "Amiri"), serif;
          font-size: 1.05rem;
          line-height: 1.45;
        }
        .is-labelled .ayah-word-facts {
          margin-top: 6px;
          font-size: 1.3rem;
        }
        .ayah-word-key {
          margin-inline-end: 8px;
          font-family: var(--font-sans, "Space Grotesk"), sans-serif;
          font-size: 0.75rem;
          color: var(--ink-muted);
        }
        .ayah-word-root {
          color: var(--ink);
        }
        .ayah-word-lemma {
          color: var(--ink-secondary);
        }
        .ayah-word-gloss {
          max-width: 16ch;
          margin-top: 4px;
          font-size: 0.8rem;
          line-height: 1.3;
          color: var(--ink-secondary);
        }
        .is-labelled .ayah-word-gloss {
          font-size: 0.95rem;
        }
        .ayah-words-empty {
          margin: auto;
          text-align: center;
          color: var(--ink-secondary);
        }
        .ayah-words-panel {
          display: grid;
          gap: 12px;
        }
        .ayah-words-panel h3 {
          margin: 0;
          font-size: 0.95rem;
          color: var(--ink);
        }
        .ayah-words-panel-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .ayah-words-panel p {
          margin: 0;
          font-size: 0.875rem;
          line-height: 1.6;
          color: var(--ink-secondary);
        }
        .ayah-words-legend {
          display: grid;
          gap: 6px;
          margin: 0;
          padding: 0;
          list-style: none;
          font-size: 0.82rem;
          color: var(--ink-secondary);
        }
        .ayah-words-legend li {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .ayah-word-dot {
          flex: none;
          width: 8px;
          height: 8px;
          border-radius: 50%;
        }
        .ayah-words-outline-key {
          width: 12px;
          height: 12px;
          border: 2px solid var(--accent);
          border-radius: 4px;
        }
      `}</style>
    </section>
  );
}
