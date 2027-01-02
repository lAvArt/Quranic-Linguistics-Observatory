import { useEffect, useState, type RefObject } from "react";
import { getVisibleArea, watchShellPanels } from "@/lib/viz/fitToView";

export interface VisibleArea {
  /** The element's own box, in CSS pixels. */
  boxWidth: number;
  boxHeight: number;
  /** The part of that box no shell chrome covers, relative to the element. */
  x: number;
  y: number;
  width: number;
  height: number;
}

const EMPTY: VisibleArea = { boxWidth: 0, boxHeight: 0, x: 0, y: 0, width: 0, height: 0 };
const CHROME = ".viz-dock, .viz-sidebar-stack, .context-drawer, .status-bar, .bottom-tab-bar";

/**
 * Tracks the part of an element the shell's floating chrome leaves free, for
 * views that lay out in real pixels. The panels slide over the canvas without
 * resizing it, so a ResizeObserver on the element alone would miss them.
 */
export function useVisibleArea(ref: RefObject<HTMLElement | null>): VisibleArea {
  const [area, setArea] = useState<VisibleArea>(EMPTY);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const free = getVisibleArea(el);
      const next: VisibleArea = {
        boxWidth: Math.round(el.clientWidth),
        boxHeight: Math.round(el.clientHeight),
        x: Math.round(free.x),
        y: Math.round(free.y),
        width: Math.round(free.width),
        height: Math.round(free.height),
      };
      setArea((prev) =>
        (Object.keys(next) as (keyof VisibleArea)[]).every((key) => prev[key] === next[key]) ? prev : next
      );
    };

    const observer = new ResizeObserver(measure);
    observer.observe(el);
    const onTransition = (event: Event) => {
      if ((event.target as Element | null)?.closest?.(CHROME)) measure();
    };
    // framer-motion fades the intro chip without a CSS transition, so nothing
    // announces its end. A click is what dismisses it; look again afterwards.
    let afterClick: number | undefined;
    const onClick = () => {
      window.clearTimeout(afterClick);
      afterClick = window.setTimeout(measure, 450);
    };
    document.addEventListener("transitionend", onTransition);
    document.addEventListener("click", onClick);
    const unwatch = watchShellPanels(measure);
    // The chrome mounts after the canvas; measure again once it has settled.
    const late = [600, 1600].map((ms) => window.setTimeout(measure, ms));

    return () => {
      observer.disconnect();
      unwatch();
      document.removeEventListener("transitionend", onTransition);
      document.removeEventListener("click", onClick);
      window.clearTimeout(afterClick);
      late.forEach((id) => window.clearTimeout(id));
    };
  }, [ref]);

  return area;
}
