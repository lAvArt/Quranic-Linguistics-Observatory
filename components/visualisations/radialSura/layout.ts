/**
 * The surah written around a circle.
 *
 * Every ayah's words are set on lines that run outwards from the ring, like
 * the lines of a page bent round a hub; a long ayah takes several lines and so
 * a wider slice. The unit is the em of the Quran text (1 = one font size), so
 * the same geometry serves the whole-surah view, where a word is a stroke, and
 * the reading view, where it is a word. Pure: no DOM, no React.
 */
import type { CorpusToken } from "@/lib/schema/types";

export interface RingWord {
  token: CorpusToken;
  /** Distance from the start of its line, in reading order. */
  start: number;
  width: number;
  line: number;
}

export interface RingLine {
  ayah: number;
  /** Position of this line within its ayah, in reading order. */
  order: number;
  from: number;
  to: number;
  length: number;
}

export interface RingAyah {
  ayah: number;
  /**
   * The slice runs from a0 down to a1: anticlockwise from 12 o'clock, so that
   * on the left, where Arabic lines start at the ring, the next ayah is below.
   */
  a0: number;
  a1: number;
  mid: number;
  firstLine: number;
  lineCount: number;
  from: number;
  to: number;
}

export interface Ring {
  words: RingWord[];
  lines: RingLine[];
  ayahs: RingAyah[];
  byAyah: Map<number, RingAyah>;
  /** Angle one line occupies, and the space after each ayah. */
  step: number;
  gap: number;
  /** Where the lines begin, and the furthest a line may reach. */
  inner: number;
  outer: number;
  lineLength: number;
}

export const LINE_PITCH = 1.85;
export const WORD_GAP = 0.34;
/** The least clear space between two ayahs, in lines. */
const AYAH_GAP = 0.55;
/** Up to this many lines the ring is open: a smaller hub buys larger words. */
const OPEN_RING = 14;

const TAU = Math.PI * 2;

type Measure = (text: string) => number;

interface Wrapped {
  lines: RingLine[];
  starts: number[];
  lineOf: number[];
}

function wrap(tokens: CorpusToken[], widths: number[], max: number): Wrapped {
  const lines: RingLine[] = [];
  const starts: number[] = [];
  const lineOf: number[] = [];
  tokens.forEach((token, i) => {
    let line = lines[lines.length - 1];
    if (!line || line.ayah !== token.ayah) {
      line = { ayah: token.ayah, order: 0, from: i, to: i, length: 0 };
      lines.push(line);
    } else if (line.length + WORD_GAP + widths[i] > max) {
      line = { ayah: token.ayah, order: line.order + 1, from: i, to: i, length: 0 };
      lines.push(line);
    }
    const start = line.length === 0 ? 0 : line.length + WORD_GAP;
    starts.push(start);
    lineOf.push(lines.length - 1);
    line.length = start + widths[i];
    line.to = i + 1;
  });
  return { lines, starts, lineOf };
}

/** `maxLine`: the longest line, in ems, that fits across the screen at reading size. */
export function buildRing(source: CorpusToken[], measure: Measure, maxLine = 44): Ring | null {
  if (source.length === 0) return null;
  const tokens = [...source].sort((a, b) => a.ayah - b.ayah || a.position - b.position);
  const cache = new Map<string, number>();
  const widths = tokens.map((token) => {
    let width = cache.get(token.text);
    if (width === undefined) cache.set(token.text, (width = Math.max(0.3, measure(token.text))));
    return width;
  });
  const widest = Math.max(...widths);
  const ayahCount = new Set(tokens.map((token) => token.ayah)).size;

  // The line length that gives the smallest circle, hence the largest words.
  let best: { wrapped: Wrapped; inner: number; outer: number; slots: number } | null = null;
  for (let length = 8; length <= maxLine; length += 2) {
    if (length < widest && length + 2 <= maxLine) continue;
    const wrapped = wrap(tokens, widths, length);
    const reach = Math.max(...wrapped.lines.map((line) => line.length));
    const slots = wrapped.lines.length + ayahCount * AYAH_GAP;
    const isOpen = wrapped.lines.length <= OPEN_RING;
    const inner = Math.max((slots * LINE_PITCH) / (2 * Math.PI), reach * (isOpen ? 0.5 : 0.75), isOpen ? 5.4 : 7);
    const outer = inner + reach;
    if (!best || outer < best.outer) best = { wrapped, inner, outer, slots };
  }
  if (!best) return null;

  const { wrapped, inner, outer, slots } = best;
  // Lines of one ayah stay a line apart; any slack on a sparse ring falls between ayahs.
  const step = Math.min(TAU / slots, (LINE_PITCH * 1.1) / inner);
  const gap = (TAU - wrapped.lines.length * step) / ayahCount;
  const words = tokens.map((token, i) => ({ token, start: wrapped.starts[i], width: widths[i], line: wrapped.lineOf[i] }));
  const ayahs: RingAyah[] = [];
  let angle = -Math.PI / 2;
  wrapped.lines.forEach((line, i) => {
    const current = ayahs[ayahs.length - 1];
    if (current?.ayah === line.ayah) {
      current.lineCount += 1;
      current.to = line.to;
    } else {
      ayahs.push({ ayah: line.ayah, a0: 0, a1: 0, mid: 0, firstLine: i, lineCount: 1, from: line.from, to: line.to });
    }
  });
  for (const ayah of ayahs) {
    ayah.a0 = angle;
    ayah.a1 = angle - ayah.lineCount * step - gap;
    ayah.mid = (ayah.a0 + ayah.a1) / 2;
    angle = ayah.a1;
  }
  return { words, lines: wrapped.lines, ayahs, byAyah: new Map(ayahs.map((a) => [a.ayah, a])), step, gap, inner, outer, lineLength: outer - inner };
}

/** On the left half the lines run towards the reader's left, so they start at the ring. */
export function isLeft(ayah: RingAyah, turn: number): boolean {
  return Math.cos(ayah.mid + turn) < 0;
}

/**
 * A line's unturned angle. Lines read top to bottom: anticlockwise on the left
 * half of the circle, clockwise on the right.
 */
export function lineAngle(ring: Ring, ayah: RingAyah, order: number, left: boolean): number {
  const slot = left ? order : ayah.lineCount - 1 - order;
  return ayah.a0 - ring.gap / 2 - (slot + 0.5) * ring.step;
}

/** Where a word's inner edge sits along its line, measured from the ring. */
export function wordOffset(ring: Ring, word: RingWord, left: boolean): number {
  return left ? word.start : ring.lines[word.line].length - word.start - word.width;
}

/** The ayah, and the word if there is one, at a turned polar position. `slack` widens the band, in ems. */
export function hitRing(ring: Ring, radius: number, screenAngle: number, turn: number, slack = 2): { ayah: RingAyah; word: RingWord | null } | null {
  if (radius < ring.inner - slack || radius > ring.outer + slack) return null;
  const from12 = (((-Math.PI / 2 - screenAngle + turn) % TAU) + TAU) % TAU;
  const angle = -Math.PI / 2 - from12;
  let lo = 0;
  let hi = ring.ayahs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ring.ayahs[mid].a0 >= angle) lo = mid;
    else hi = mid - 1;
  }
  const ayah = ring.ayahs[lo];
  const left = isLeft(ayah, turn);
  const slot = Math.min(ayah.lineCount - 1, Math.max(0, Math.floor((ayah.a0 - angle - ring.gap / 2) / ring.step)));
  const line = ring.lines[ayah.firstLine + (left ? slot : ayah.lineCount - 1 - slot)];
  const at = radius - ring.inner;
  for (let i = line.from; i < line.to; i++) {
    const offset = wordOffset(ring, ring.words[i], left);
    if (at >= offset - WORD_GAP / 2 && at <= offset + ring.words[i].width + WORD_GAP / 2) return { ayah, word: ring.words[i] };
  }
  return { ayah, word: null };
}

export interface RootLink {
  from: number;
  to: number;
  root: string;
}

/** Each root joined from ayah to ayah in the order it returns. */
export function rootLinks(tokens: CorpusToken[]): { links: RootLink[]; ayahsByRoot: Map<string, number[]>; countByRoot: Map<string, number> } {
  const sets = new Map<string, Set<number>>();
  const countByRoot = new Map<string, number>();
  for (const token of tokens) {
    if (!token.root) continue;
    const set = sets.get(token.root) ?? new Set<number>();
    set.add(token.ayah);
    sets.set(token.root, set);
    countByRoot.set(token.root, (countByRoot.get(token.root) ?? 0) + 1);
  }
  const links: RootLink[] = [];
  const ayahsByRoot = new Map<string, number[]>();
  sets.forEach((set, root) => {
    const ayahs = [...set].sort((a, b) => a - b);
    ayahsByRoot.set(root, ayahs);
    for (let i = 1; i < ayahs.length; i++) links.push({ from: ayahs[i - 1], to: ayahs[i], root });
  });
  return { links, ayahsByRoot, countByRoot };
}

/**
 * One faint line per pair of ayahs, the rarest roots first. In a long surah the
 * commonest roots join each ayah to the next and say nothing; a root that comes
 * back only once or twice joins ayahs far apart, which is what is worth seeing.
 */
export function backgroundWeb(links: RootLink[], countByRoot: Map<string, number>, cap: number): RootLink[] {
  const seen = new Set<string>();
  const out: RootLink[] = [];
  for (const link of [...links].sort((a, b) => (countByRoot.get(a.root) ?? 0) - (countByRoot.get(b.root) ?? 0))) {
    const key = `${link.from}-${link.to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(link);
    if (out.length >= cap) break;
  }
  return out;
}
