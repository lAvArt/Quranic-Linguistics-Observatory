import type { CSSProperties } from "react";

export interface RimLife { from: number; to: number; color: string; /** The first year is not known: the line comes out of nothing. */ open?: boolean }

/** The way round: on a wide screen nearly the whole circle, on a narrow one only what is seen of it, along the bottom. */
const WAYS = { wide: (f: number) => -138 + 276 * f, narrow: (f: number) => 210 - 60 * f };
const FIRST = 107, APART = 4.2;

/** Years round the great disc: lives as arcs, and a scale outside them. The page says the same in words. */
export default function Rim({ from, to, lives, marks = [], dots = [], rtl }: {
  from: number; to: number; lives: RimLife[];
  /** Years that matter here, in large figures. */ marks?: number[]; dots?: number[]; rtl: boolean;
}) {
  const long = to - from > 150, small = long ? 10 : 2, large = long ? 50 : 10;
  const years = Array.from({ length: Math.floor(to / small) - Math.ceil(from / small) + 1 }, (_, i) => (Math.ceil(from / small) + i) * small);
  // Each life takes the innermost ring that is free, so those who overlap lie side by side, as in a woven cord.
  const ends: number[] = [];
  const rings = lives.map((l) => { const free = ends.findIndex((end) => end < l.from), ring = free < 0 ? ends.length : free; ends[ring] = l.to; return ring; });
  const edge = FIRST + (ends.length - 1) * APART + 3.5;
  return Object.entries(WAYS).map(([way, turn]) => {
    const at = (year: number, r: number) => {
      const a = ((rtl ? -1 : 1) * turn((year - from) / (to - from)) * Math.PI) / 180;
      return [Math.sin(a) * r, -Math.cos(a) * r];
    };
    const line = (a: number, b: number, r: number) => Array.from({ length: 49 }, (_, i) => at(a + ((b - a) * i) / 48, r).map((n) => n.toFixed(2)).join(" ")).join("L");
    const put = (year: number, r: number): CSSProperties => { const [x, y] = at(year, r); return { left: `${(50 + x / 2.8).toFixed(2)}%`, top: `${(50 + y / 2.8).toFixed(2)}%` }; };
    return (
      <div key={way} className={`jr-rim jr-rim-${way}`} aria-hidden>
        <svg viewBox="-140 -140 280 280">
          {years.map((y) => { const [a, b] = at(y, edge), [c, d] = at(y, edge + (y % large ? 2 : 4)); return <path key={y} className={y % large ? "" : "jr-rim-large"} d={`M${a.toFixed(2)} ${b.toFixed(2)}L${c.toFixed(2)} ${d.toFixed(2)}`} />; })}
          {lives.map((l, i) => {
            const r = FIRST + rings[i] * APART, solid = l.open ? l.from + (l.to - l.from) * 0.5 : l.from;
            return <g key={i} className="jr-rim-life" style={{ stroke: l.color, animationDelay: `${0.5 + i * 0.22}s` }}>{l.open && <path strokeDasharray=".7 1.3" d={`M${line(l.from, solid, r)}`} />}<path d={`M${line(solid, l.to, r)}`} /></g>;
          })}
          {dots.map((y, i) => { const [x, z] = at(y, FIRST); return <circle key={i} cx={x} cy={z} r="1.5" />; })}
        </svg>
        {years.filter((y) => y % large === 0 && marks.every((m) => Math.abs(m - y) > (to - from) * 0.11)).map((y) => <span key={y} style={put(y, edge + 9)}>{y}</span>)}
        {marks.map((y) => <b key={y} style={put(y, edge + 10.5)}>{y}</b>)}
      </div>
    );
  });
}
