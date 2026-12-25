"use client";

import { useState } from "react";
import { formatCount, useSurahName } from "./homeFormat";

/** 114-bar per-sūrah occurrence histogram. */
export function SurahStrip({
  hist,
  color,
  height = 84,
  activeSura = null,
}: {
  hist: number[];
  color: string;
  height?: number;
  /** Sūrah whose bar to spotlight — tracks the verse shown in the carousel. */
  activeSura?: number | null;
}) {
  const [hover, setHover] = useState<{ sura: number; count: number } | null>(null);
  const surahName = useSurahName();
  const W = 720;
  const H = height;
  const n = 114;
  const gap = W / n;
  const max = Math.max(1, ...hist);
  const activeC = activeSura != null ? hist[activeSura - 1] ?? 0 : 0;
  const activeBH = activeC ? 3 + (activeC / max) * (H - 12) : 0;
  const activeX = activeSura != null ? (activeSura - 1) * gap + gap * 0.5 : 0;
  return (
    <div className="mhome-strip">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" style={{ display: "block", overflow: "visible" }}>
        <line x1={0} y1={H - 0.5} x2={W} y2={H - 0.5} style={{ stroke: "rgba(var(--mh-ink-rgb), 0.12)" }} strokeWidth={1} />
        {hist.map((c, i) => {
          if (!c) return null;
          const v = c / max;
          const bh = 3 + v * (H - 12);
          const isActive = i + 1 === activeSura;
          const wide = isActive ? gap * 0.72 : gap * 0.6;
          const x = i * gap + (gap - Math.max(1.4, wide)) / 2;
          const faint = v <= 0.26;
          const isHover = hover?.sura === i + 1;
          const base = isActive || isHover ? 1 : v > 0.6 ? 1 : faint ? 1 : 0.55;
          // When a verse is spotlighted, fade the rest so the active bar pops —
          // the distribution shape stays readable, just quieter.
          const spotlight = activeSura != null && !isActive && !isHover;
          return (
            <rect
              key={i}
              x={x}
              y={H - bh}
              width={Math.max(1.4, wide)}
              height={bh}
              rx={1}
              style={{ fill: isActive || isHover || !faint ? color : "rgba(var(--mh-ink-rgb), 0.18)" }}
              opacity={spotlight ? Math.min(base, 0.32) : base}
            />
          );
        })}
        {/* Spotlight the carousel's current verse: a marker dot above its bar. */}
        {activeSura != null && activeC > 0 && (
          <circle cx={activeX} cy={H - activeBH - 6} r={3} style={{ fill: color, stroke: "var(--mh-canvas)", strokeWidth: 1 }} />
        )}
        {/* full-height hover targets so thin bars are easy to catch */}
        {hist.map((c, i) =>
          c ? (
            <rect
              key={`h${i}`}
              x={i * gap}
              y={0}
              width={gap}
              height={H}
              fill="transparent"
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setHover({ sura: i + 1, count: c })}
              onMouseLeave={() => setHover((h) => (h?.sura === i + 1 ? null : h))}
            />
          ) : null
        )}
      </svg>
      {hover && (
        <div className="mhome-strip-tip" style={{ left: `clamp(70px, ${((hover.sura - 0.5) / n) * 100}%, calc(100% - 70px))` }}>
          <span className="mhome-strip-tip-name">{surahName(hover.sura)}</span>
          <span className="mhome-strip-tip-count" style={{ color }}>
            {formatCount(hover.count)}×
          </span>
        </div>
      )}
    </div>
  );
}
