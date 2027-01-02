"use client";

import { useEffect, type RefObject } from "react";

const TITLE_ROW = ".status-bar";
const LEGEND = ".viz-sidebar-stack .viz-legend";
/** The space kept between a card and the strip under it. */
const GAP = 8;

/**
 * Tells the stylesheet how tall the title row and the legend strip really
 * are, so that the cards of the view's column (styles/chrome.css,
 * `.viz-sidebar-stack`) start under the one and end over the other. Both
 * change height: the row with its second line and with wrapping, the strip
 * with the view. Written straight to the shell's style, so nothing renders
 * again for it:
 *   --title-row-h           the title row's height
 *   --viz-legend-clearance  the legend's height and the gap over it, or 0
 */
export function useChromeClearance(shellRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || typeof ResizeObserver === "undefined") return;
    let watched: (Element | null)[] = [null, null];
    const publish = (name: string, px: number) => {
      const value = `${px}px`;
      if (shell.style.getPropertyValue(name) !== value) shell.style.setProperty(name, value);
    };
    const measure = () => {
      const [row, legend] = watched.map((el) => (el ? Math.ceil(el.getBoundingClientRect().height) : 0));
      publish("--title-row-h", row);
      publish("--viz-legend-clearance", legend > 0 ? legend + GAP : 0);
    };
    const sizes = new ResizeObserver(measure);
    // The views bring their own legend, and take it away again.
    const find = () => {
      const next = [shell.querySelector(TITLE_ROW), shell.querySelector(LEGEND)];
      if (next.every((el, i) => el === watched[i])) return;
      sizes.disconnect();
      watched = next;
      for (const el of next) if (el) sizes.observe(el);
      measure();
    };
    const nodes = new MutationObserver(find);
    nodes.observe(shell, { childList: true, subtree: true });
    find();
    return () => {
      nodes.disconnect();
      sizes.disconnect();
      shell.style.removeProperty("--title-row-h");
      shell.style.removeProperty("--viz-legend-clearance");
    };
  }, [shellRef]);
}
