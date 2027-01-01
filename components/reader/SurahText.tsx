"use client";

import { Fragment, memo, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { useTranslations } from "next-intl";
import type { CorpusToken } from "@/lib/schema/types";
import { wordIndexAt, type ReaderAyah } from "@/lib/viz/readerText";
import styles from "./reader.module.css";

export interface WordPlace {
  ayah: number;
  position: number;
}

export interface SurahTextHandle {
  /** The ayah's first and last line on screen, or null before the text is set. */
  ayahBox: (ayah: number) => { top: number; bottom: number } | null;
  wordBox: (place: WordPlace) => DOMRect | null;
  focusAyah: (ayah: number) => void;
}

interface SurahTextProps {
  ref?: Ref<SurahTextHandle>;
  ayahs: ReaderAyah[];
  highlightRoot: string | null;
  fontSize: number;
  /** The word whose sheet is open. */
  openWord: WordPlace | null;
  /** The ayah a link or a list led to: tinted, so it can be found in the text. */
  arrivedAyah: number | null;
  /** The one ayah number the Tab key stops at. */
  tabAyah: number;
  onWord: (place: WordPlace | null) => void;
  /** Where a press means the whole ayah and not one word of it. */
  onAyah?: (ayah: number) => void;
}

/** How far beside a word a tap still means it, in pixels. */
const GAP_REACH = 24;

const arabicNumber = new Intl.NumberFormat("ar-EG", { useGrouping: false }).format;

/**
 * A surah as running text.
 *
 * One paragraph holds it all, so lines fill as they do in a mushaf. Words are
 * not elements: Al-Baqarah has six thousand, and a tap says where it fell, from
 * which the word is worked out. A box drawn behind the text marks the chosen
 * word, so choosing one never sets the paragraph again.
 */
const SurahText = memo(function SurahText({ ref, ayahs, highlightRoot, fontSize, openWord, arrivedAyah, tabAyah, onWord, onAyah }: SurahTextProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [mark, setMark] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const byNumber = useRef(new Map<number, ReaderAyah>());

  useLayoutEffect(() => {
    byNumber.current = new Map(ayahs.map((entry) => [entry.ayah, entry]));
  }, [ayahs]);

  const ayahElement = (ayah: number) => rootRef.current?.querySelector<HTMLElement>(`[data-ayah="${ayah}"]`) ?? null;

  const wordBox = ({ ayah, position }: WordPlace): DOMRect | null => {
    const element = ayahElement(ayah);
    const entry = byNumber.current.get(ayah);
    const start = entry?.starts[position - 1];
    if (!element || !entry || start === undefined) return null;
    const from = textPoint(element, start, false);
    const to = textPoint(element, start + entry.words[position - 1].text.length, true);
    if (!from || !to) return null;
    const range = document.createRange();
    range.setStart(from.node, from.offset);
    range.setEnd(to.node, to.offset);
    return range.getBoundingClientRect();
  };

  useImperativeHandle(ref, () => ({
    ayahBox: (ayah) => {
      const element = ayahElement(ayah);
      if (!element) return null;
      const { top, bottom } = element.getBoundingClientRect();
      return { top, bottom };
    },
    wordBox,
    focusAyah: (ayah) => rootRef.current?.querySelector<HTMLElement>(`[data-ayah-end="${ayah}"]`)?.focus({ preventScroll: true }),
  }));

  // Follows the word when a turned phone or a new text size moves it.
  const place = useRef(() => {});
  useLayoutEffect(() => {
    place.current = () => {
      const box = openWord && wordBox(openWord);
      const origin = rootRef.current?.getBoundingClientRect();
      setMark(box && origin ? { left: box.left - origin.left, top: box.top - origin.top, width: box.width, height: box.height } : null);
    };
    place.current();
    // `wordBox` reads the page, not state.
  }, [openWord, ayahs, fontSize, highlightRoot]);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => place.current());
    observer.observe(rootRef.current!);
    return () => observer.disconnect();
  }, []);

  // Set by hand: as a prop it would render every ayah again on each change.
  useLayoutEffect(() => {
    const stop = rootRef.current?.querySelector<HTMLElement>(`[data-ayah-end="${tabAyah}"]`);
    stop?.setAttribute("tabindex", "0");
    return () => stop?.setAttribute("tabindex", "-1");
  }, [tabAyah, ayahs]);

  const handleClick = (event: React.MouseEvent) => {
    if (onAyah) {
      const pressed = (event.target as Element).closest<HTMLElement>("[data-ayah-end], [data-ayah]");
      if (!pressed) return;
      const { ayahEnd, ayah } = pressed.dataset;
      // A drag selects text to copy, and opens nothing.
      if (ayahEnd || window.getSelection()?.isCollapsed !== false) onAyah(Number(ayahEnd ?? ayah));
      return;
    }
    const end = (event.target as Element).closest<HTMLElement>("[data-ayah-end]");
    if (end) {
      onWord({ ayah: Number(end.dataset.ayahEnd), position: 1 });
      return;
    }
    // A long press or a drag selects text to copy, and opens nothing.
    if (window.getSelection()?.isCollapsed === false) return;
    onWord(wordAtPoint(event.clientX, event.clientY));
  };

  const wordAtPoint = (x: number, y: number): WordPlace | null => {
    const caret = caretAt(x, y);
    const element = caret && (caret.node.parentElement?.closest<HTMLElement>("[data-ayah]") ?? null);
    if (!caret || !element || !rootRef.current?.contains(element)) return null;
    const entry = byNumber.current.get(Number(element.dataset.ayah));
    if (!entry) return null;
    const before = document.createRange();
    before.selectNodeContents(element);
    before.setEnd(caret.node, caret.offset);
    const index = wordIndexAt(entry, before.toString().length);
    // Justified lines have wide gaps, where the nearer word is the one meant.
    // The caret snaps from an empty margin too, which means none.
    let nearest: { position: number; distance: number } | null = null;
    for (const position of [index, index + 1, index + 2]) {
      const box = wordBox({ ayah: entry.ayah, position });
      if (!box || y < box.top - 8 || y > box.bottom + 8) continue;
      const distance = Math.max(box.left - x, x - box.right, 0);
      if (distance <= GAP_REACH && (!nearest || distance < nearest.distance)) nearest = { position, distance };
    }
    return nearest && { ayah: entry.ayah, position: nearest.position };
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    const from = (event.target as Element).closest<HTMLElement>("[data-ayah-end]");
    // The text runs right to left, so the next ayah is down or to the left.
    const step = { ArrowDown: 1, ArrowLeft: 1, ArrowUp: -1, ArrowRight: -1 }[event.key];
    if (!from || !step) return;
    const next = rootRef.current?.querySelector<HTMLElement>(`[data-ayah-end="${Number(from.dataset.ayahEnd) + step}"]`);
    if (!next) return;
    event.preventDefault();
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: "nearest" });
  };

  return (
    // Keyboard and screen readers use the ayah numbers, which are real buttons.
    <div ref={rootRef} className={onAyah ? `${styles.text} ${styles.byAyah}` : styles.text} dir="rtl" lang="ar" style={{ fontSize }} data-testid="surah-text" onClick={handleClick} onKeyDown={handleKeyDown}>
      {mark && <span className={styles.wordMark} data-testid="reader-word-mark" style={mark} aria-hidden="true" />}
      <p>
        {ayahs.map((entry) => (
          <Ayah
            key={entry.ayah}
            entry={entry}
            root={highlightRoot && entry.words.some((word) => word.root === highlightRoot) ? highlightRoot : null}
            arrived={arrivedAyah === entry.ayah}
          />
        ))}
      </p>
    </div>
  );
});

export default SurahText;

const Ayah = memo(function Ayah({ entry, root, arrived }: { entry: ReaderAyah; root: string | null; arrived: boolean }) {
  const t = useTranslations("Visualizations.AyahDependency.Reader");
  return (
    <>
      <span data-ayah={entry.ayah} className={arrived ? styles.arrived : undefined}>
        {root ? <MarkedText words={entry.words} root={root} /> : entry.text}
        {/* Keeps the ayah's number on the line of its last word. */}
        {"\u00a0"}
      </span>
      <button type="button" className={styles.ayahEnd} data-ayah-end={entry.ayah} tabIndex={-1} aria-label={t("ayahWords", { ayah: entry.ayah })}>
        {arabicNumber(entry.ayah)}
      </button>{" "}
    </>
  );
});

function MarkedText({ words, root }: { words: CorpusToken[]; root: string }) {
  return words.map((word, index) => (
    <Fragment key={word.id}>
      {index > 0 && " "}
      {word.root === root ? <mark className={styles.rootWord}>{word.text}</mark> : word.text}
    </Fragment>
  ));
}

/** The text node and offset that lie `offset` characters into an element. */
function textPoint(element: HTMLElement, offset: number, isEnd: boolean): { node: Text; offset: number } | null {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let left = offset;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    // A start on a boundary belongs to the node after it, an end to the one before.
    if (isEnd ? left <= node.length : left < node.length) return { node, offset: left };
    left -= node.length;
  }
  return null;
}

function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const page = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  if (page.caretPositionFromPoint) {
    const caret = page.caretPositionFromPoint(x, y);
    return caret && { node: caret.offsetNode, offset: caret.offset };
  }
  // Safari before 26 and older Chrome.
  const range = page.caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}
