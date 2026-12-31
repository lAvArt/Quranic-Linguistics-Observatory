"use client";

import { useCallback } from "react";

/**
 * Chevron pointing along the reading order asked for. `back` means "toward the
 * start of the reading order" — left in LTR, right in RTL — so the glyph always
 * agrees with the swipe gesture and the arrow key that triggers it.
 */
export function Chevron({ back, isRtl }: { back: boolean; isRtl: boolean }) {
  const pointsLeft = back !== isRtl;
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={pointsLeft ? undefined : { transform: "scaleX(-1)" }}
    >
      <path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Pointer controls for a verse carousel, rendered INSIDE the viewport (which
 * clips, so they cannot hang outside the card). Dots stay for narrow screens —
 * a thumb finds a dot row faster than a 34px target, and side arrows would
 * crowd the ayah — while wider viewports get arrows plus a position counter;
 * see the breakpoint swap in the stylesheet.
 */
export function CarouselArrows({
  isRtl,
  backLabel,
  forwardLabel,
  onBack,
  onForward,
}: {
  isRtl: boolean;
  backLabel: string;
  forwardLabel: string;
  onBack: () => void;
  onForward: () => void;
}) {
  return (
    <>
      <button type="button" className="mhome-nav mhome-nav-back" aria-label={backLabel} onClick={onBack}>
        <Chevron back isRtl={isRtl} />
      </button>
      <button type="button" className="mhome-nav mhome-nav-fwd" aria-label={forwardLabel} onClick={onForward}>
        <Chevron back={false} isRtl={isRtl} />
      </button>
    </>
  );
}

/**
 * ← / → step through a carousel in READING order: under RTL, ArrowLeft
 * advances. Scoped to the carousel (it is focusable) rather than bound to
 * window — the search box owns the arrow keys for caret movement, and this page
 * is a search box first.
 */
export function useCarouselKeys(isRtl: boolean, onBack: () => void, onForward: () => void) {
  return useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault(); // otherwise the page scrolls sideways under the card
      const forward = isRtl ? e.key === "ArrowLeft" : e.key === "ArrowRight";
      (forward ? onForward : onBack)();
    },
    [isRtl, onBack, onForward]
  );
}
