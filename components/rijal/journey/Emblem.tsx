import type { ReactNode } from "react";

/**
 * A mark of one's own for each person, drawn from their id and the colour of
 * the province. It stands where a portrait would: nobody is pictured.
 */

function numbers(seed: string) {
  let s = 2166136261;
  for (const c of seed) s = Math.imul(s ^ c.charCodeAt(0), 16777619) >>> 0;
  return (below: number) => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % below;
  };
}

const at = (r: number, turn: number) => `${(50 + Math.cos(turn) * r).toFixed(1)},${(50 + Math.sin(turn) * r).toFixed(1)}`;

const PAPER = "#f4ecdc", BLACK = "#2e2822";

/** Eight ways to fill the middle, all from the same few cuts of paper. */
function Figure({ kind, turn, count, }: { kind: number; turn: number; count: number }) {
  const degrees = (turn * 180) / Math.PI;
  const around = (n: number, draw: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => <g key={i} transform={`rotate(${degrees + (i * 360) / n} 50 50)`}>{draw(i)}</g>);
  switch (kind) {
    case 0: return <>{around(count + 2, () => <ellipse cx="50" cy="31" rx="8" ry="17" fill={PAPER} />)}<circle cx="50" cy="50" r="8" fill={BLACK} /></>;
    case 1: return <g transform={`rotate(${degrees} 50 50)`}>{[0, 1, 2].map((i) => <rect key={i} x={24 + i * 7} y={24 + i * 7} width={52 - i * 14} height={52 - i * 14} rx="6" fill={i % 2 ? BLACK : PAPER} />)}</g>;
    case 2: return <g transform={`rotate(${degrees} 50 50)`}><path d="M20 50 A30 30 0 0 1 80 50 Z" fill={PAPER} /><path d="M32 56 A18 18 0 0 0 68 56 Z" fill={BLACK} /></g>;
    case 3: return <g transform={`rotate(${degrees} 50 50)`}>{[0, 1, 2, 3].map((i) => <rect key={i} x={26 + i * 13} y={30 + ((i * count * 5) % 18)} width="9" height={40 - ((i * count * 5) % 18)} rx="4.5" fill={i % 2 ? BLACK : PAPER} />)}</g>;
    case 4: return <>{around(4, (i) => <rect x="27" y="27" width="20" height="20" rx={i % 2 ? 10 : 3} fill={i % 2 ? BLACK : PAPER} />)}</>;
    case 5: return <>{around(count, () => <path d="M50 50 L40 22 L60 22 Z" fill={PAPER} stroke={PAPER} strokeWidth="4" strokeLinejoin="round" />)}</>;
    case 6: return <g transform={`rotate(${degrees} 50 50)`}>{[0, 1, 2].map((i) => <path key={i} d={`M26 ${36 + i * 15} L50 ${24 + i * 15} L74 ${36 + i * 15}`} fill="none" stroke={i === 1 ? BLACK : PAPER} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />)}</g>;
    default: return <>{around(count + 1, (i) => <circle cx="50" cy="28" r={i % 2 ? 6 : 9} fill={i % 2 ? BLACK : PAPER} />)}<circle cx="50" cy="50" r="10" fill={PAPER} /></>;
  }
}

export default function Emblem({ id, color, size = 48 }: { id: string; color: string; size?: number }) {
  const roll = numbers(id);
  const kind = roll(8), turn = (roll(24) * Math.PI) / 12, count = 3 + roll(4), slice = (roll(8) * Math.PI) / 4, long = 1 + roll(20) / 10;
  // A seal: one colour of ink pressed on the paper, with the figure cut out of it.
  return (
    <svg className="jr-emblem" viewBox="0 0 100 100" width={size} height={size} aria-hidden>
      <circle cx="50" cy="50" r="49" fill={PAPER} />
      <circle cx="50" cy="50" r="47.5" fill="none" stroke={BLACK} strokeWidth="2" />
      <circle cx="50" cy="50" r="42" fill={color} fillOpacity=".86" />
      <path d={`M${at(44.8, slice)} A44.8 44.8 0 0 1 ${at(44.8, slice + long)}`} fill="none" stroke={BLACK} strokeWidth="3" />
      <g transform="translate(50 50) scale(.8) translate(-50 -50)"><Figure kind={kind} turn={turn} count={count} /></g>
    </svg>
  );
}
