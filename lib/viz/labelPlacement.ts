export interface LabelBox {
  id: string;
  /** Centre and size, in one coordinate space for every box. */
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Rough advance width of a label, good enough to keep neighbours apart. */
export function estimateLabelWidth(text: string, fontSize: number): number {
  return [...text].length * fontSize * 0.58 + 4;
}

/**
 * Ids of the labels that fit without touching one another. Earlier boxes win,
 * so callers pass them most important first.
 */
export function fitLabels(boxes: readonly LabelBox[]): Set<string> {
  const placed: LabelBox[] = [];
  for (const box of boxes) {
    const clear = placed.every(
      (other) =>
        Math.abs(box.x - other.x) * 2 >= box.width + other.width ||
        Math.abs(box.y - other.y) * 2 >= box.height + other.height
    );
    if (clear) placed.push(box);
  }
  return new Set(placed.map((box) => box.id));
}

/** Pushes sorted positions apart until each is at least `gap` below the last. */
export function spreadDown(positions: readonly number[], gap: number): number[] {
  const out: number[] = [];
  for (const y of positions) out.push(out.length ? Math.max(y, out[out.length - 1] + gap) : y);
  return out;
}
