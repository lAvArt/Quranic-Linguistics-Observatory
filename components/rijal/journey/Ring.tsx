"use client";

import { useLayoutEffect, useRef } from "react";
import { band, RIM } from "./dial";

/** The engraved rim by itself: round a whole circle, or along the top of a disc of which only the head is seen. */
export default function Ring({ cap = false }: { cap?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), disc = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const node = canvas.current, ctx = node?.getContext("2d");
    if (!node || !ctx) return;
    const draw = () => {
      const w = node.clientWidth, h = node.clientHeight, dots = Math.min(3, window.devicePixelRatio || 1);
      if (!w || !h) return;
      node.width = Math.round(w * dots); node.height = Math.round(h * dots);
      const outer = cap ? Math.max(700, w * 2.1) : w / 2 - 1, most = cap ? Math.asin(Math.min(1, (w / 2 + 20) / outer)) : Math.PI;
      if (disc.current) disc.current.style.inlineSize = `${2 * outer}px`;
      band(ctx, { dots, cx: w / 2, cy: outer + 1, outer, from: -most, to: most });
    };
    const watch = new ResizeObserver(draw);
    watch.observe(node);
    draw();
    return () => watch.disconnect();
  }, [cap]);
  return <>{cap && <i className="jr-cap" ref={disc} aria-hidden />}<canvas className={cap ? "jr-ring jr-ring-cap" : "jr-ring"} ref={canvas} style={cap ? { blockSize: RIM * 8 } : undefined} aria-hidden /></>;
}
