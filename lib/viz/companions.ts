import type { PartOfSpeech } from "@/lib/schema/types";
import { separateBoxes, type SpreadBox } from "@/lib/viz/spread";
import { estimateLabelWidth } from "@/lib/viz/labelPlacement";

/**
 * Geometry of the "companions of a root" view: the chosen root in the middle,
 * and around it the words that share its ayahs. Distance is the strength of the
 * tie (PMI), size is how many ayahs they share, and each kind of word has its
 * own side. All in pixels, relative to the centre of the free canvas.
 */

export interface Companion {
  label: string;
  pmi: number;
  count: number;
  /** The kind of word it mostly is; decides its side and its colour. */
  pos: PartOfSpeech;
}

export interface PlacedCompanion extends Companion {
  /** Centre of the disc. */
  x: number;
  y: number;
  r: number;
  /** 0 weakest of those shown, 1 strongest. */
  strength: number;
}

export interface StrengthRing {
  /** How many times more often than chance a companion on this line occurs. */
  times: number;
  rx: number;
  ry: number;
}

export interface CompanionLayout {
  companions: PlacedCompanion[];
  rings: StrengthRing[];
  hubRadius: number;
  labelPx: number;
}

/** Clockwise from the top. */
const POS_ORDER: PartOfSpeech[] = ["N", "ADJ", "V", "PRON", "P"];
const SECTOR_GAP = 0.16;
/** The strongest tie sits this far out, as a share of the way to the edge. */
const NEAREST = 0.42;

export function layoutCompanions(items: readonly Companion[], width: number, height: number): CompanionLayout {
  const compact = Math.min(width, height) < 480;
  const labelPx = compact ? 14 : 17;
  const hubRadius = compact ? 34 : 48;
  if (!items.length || width <= 0 || height <= 0) return { companions: [], rings: [], hubRadius, labelPx };

  const maxCount = Math.max(...items.map((d) => d.count));
  const minRadius = compact ? 5 : 7;
  const maxRadius = compact ? 15 : 24;
  const radius = (count: number) => minRadius + (maxRadius - minRadius) * Math.sqrt(count / maxCount);

  const strongest = Math.max(...items.map((d) => d.pmi));
  const weakest = Math.min(...items.map((d) => d.pmi));
  const span = strongest - weakest;
  // All alike: one ring, far enough out to give each its room.
  const strengthOf = (pmi: number) => (span > 0.05 ? (pmi - weakest) / span : 0.12);
  const edgeX = width / 2 - maxRadius - (compact ? 10 : 26);
  const edgeY = height / 2 - maxRadius - labelPx;
  const reach = (strength: number) => NEAREST + (1 - NEAREST) * (1 - strength);

  const groups = POS_ORDER.map((pos) => items.filter((d) => d.pos === pos)).filter((group) => group.length > 0);
  const gap = groups.length > 1 ? SECTOR_GAP : 0;
  const perItem = (2 * Math.PI - gap * groups.length) / items.length;

  const companions: PlacedCompanion[] = [];
  let from = -Math.PI / 2 + gap / 2;
  for (const group of groups) {
    const sector = perItem * group.length;
    // Strongest first, stepping through the sector by the golden ratio: ties of
    // like strength, which sit equally far out, never land side by side.
    [...group]
      .sort((a, b) => b.pmi - a.pmi || b.count - a.count || a.label.localeCompare(b.label))
      .forEach((item, i) => {
        const strength = strengthOf(item.pmi);
        const angle = from + sector * ((0.5 + i * 0.6180339887) % 1);
        companions.push({
          ...item,
          strength,
          r: radius(item.count),
          x: Math.cos(angle) * edgeX * reach(strength),
          y: Math.sin(angle) * edgeY * reach(strength),
        });
      });
    from += sector + gap;
  }

  // The label hangs under its disc, so the box to keep clear is centred lower.
  const line = labelPx * 1.25;
  const boxes: SpreadBox[] = companions.map((c) => ({
    homeX: c.x,
    homeY: c.y + line / 2,
    x: c.x,
    y: c.y + line / 2,
    halfWidth: Math.max(c.r, estimateLabelWidth(c.label, labelPx) / 2) + 3,
    halfHeight: c.r + line / 2 + 2,
  }));
  const hub: SpreadBox = { homeX: 0, homeY: 0, x: 0, y: 0, halfWidth: hubRadius + 12, halfHeight: hubRadius + 12, fixed: true };
  separateBoxes([hub, ...boxes], { left: -width / 2, right: width / 2, top: -height / 2, bottom: height / 2 });
  companions.forEach((c, i) => {
    c.x = boxes[i].x;
    c.y = boxes[i].y - line / 2;
  });

  // Whole doublings only, and few enough to read.
  const rings: StrengthRing[] = [];
  const step = Math.max(1, Math.ceil(span / 3));
  for (let level = Math.ceil(weakest); level <= strongest && span > 0; level += step) {
    const share = reach(strengthOf(level));
    rings.push({ times: 2 ** level, rx: edgeX * share, ry: edgeY * share });
  }
  return { companions, rings, hubRadius, labelPx };
}

/** The kind of word each root (or lemma) mostly is across the tokens given. */
export function dominantPos(
  tokens: readonly { root: string; lemma: string; pos: PartOfSpeech }[],
  by: "root" | "lemma",
  wanted: ReadonlySet<string>
): Map<string, PartOfSpeech> {
  const counts = new Map<string, Map<PartOfSpeech, number>>();
  for (const token of tokens) {
    const key = token[by];
    if (!key || !wanted.has(key)) continue;
    let byPos = counts.get(key);
    if (!byPos) counts.set(key, (byPos = new Map()));
    byPos.set(token.pos, (byPos.get(token.pos) ?? 0) + 1);
  }
  return new Map([...counts].map(([key, byPos]) => [key, [...byPos].reduce((best, next) => (next[1] > best[1] ? next : best))[0]]));
}
