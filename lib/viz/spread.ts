/**
 * Even, repeatable placement for views that used to scatter their marks with a
 * random or time-stepped force layout. Everything here is a pure function of
 * its input: the same root always gives the same picture, and it is ready
 * before the first paint.
 */

/** Turns by this much and no two neighbours in a sequence ever line up. */
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export interface SpreadBox {
  /** Where the mark wants to be, and where it is; both are its box's centre. */
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
  /** Stays where it is; the others make way. */
  fixed?: boolean;
}

export interface SpreadBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Moves overlapping boxes apart, in place, each as little as it can: every pass
 * separates overlapping pairs along the shorter way out and then draws every
 * box a little back towards home. Boxes never leave the bounds.
 */
export function separateBoxes(boxes: SpreadBox[], bounds: SpreadBounds, passes = 160): void {
  const clamp = (box: SpreadBox) => {
    box.x = Math.min(Math.max(box.x, bounds.left + box.halfWidth), Math.max(bounds.left + box.halfWidth, bounds.right - box.halfWidth));
    box.y = Math.min(Math.max(box.y, bounds.top + box.halfHeight), Math.max(bounds.top + box.halfHeight, bounds.bottom - box.halfHeight));
  };
  for (const box of boxes) if (!box.fixed) clamp(box);
  for (let pass = 0; pass < passes; pass++) {
    // The pull home fades out, so the last passes only separate.
    const pull = 0.08 * Math.max(0, 1 - pass / (passes * 0.75));
    let touching = false;
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i];
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        const overlapX = a.halfWidth + b.halfWidth - Math.abs(a.x - b.x);
        const overlapY = a.halfHeight + b.halfHeight - Math.abs(a.y - b.y);
        if (overlapX <= 0.01 || overlapY <= 0.01 || (a.fixed && b.fixed)) continue;
        touching = true;
        const share = a.fixed || b.fixed ? 1 : 0.5;
        // Boxes on the very same spot part by their order.
        if (overlapX < overlapY) {
          const way = (a.x === b.x ? 1 : Math.sign(b.x - a.x)) * overlapX * share;
          if (!a.fixed) a.x -= way;
          if (!b.fixed) b.x += way;
        } else {
          const way = (a.y === b.y ? 1 : Math.sign(b.y - a.y)) * overlapY * share;
          if (!a.fixed) a.y -= way;
          if (!b.fixed) b.y += way;
        }
      }
    }
    for (const box of boxes) {
      if (box.fixed) continue;
      box.x += (box.homeX - box.x) * pull;
      box.y += (box.homeY - box.y) * pull;
      clamp(box);
    }
    if (!touching && pull === 0) break;
  }
}
