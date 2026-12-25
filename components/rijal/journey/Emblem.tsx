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

const PAPER = "#fcf6ea";

/** Eight ways to fill the middle, all from the same few cuts of paper. */
function Figure({ kind, turn, count, color: INK }: { kind: number; turn: number; count: number; color: string }) {
  const degrees = (turn * 180) / Math.PI;
  const around = (n: number, draw: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => <g key={i} transform={`rotate(${degrees + (i * 360) / n} 50 50)`}>{draw(i)}</g>);
  switch (kind) {
    case 0: return <>{around(count + 2, () => <ellipse cx="50" cy="31" rx="8" ry="17" fill={PAPER} />)}<circle cx="50" cy="50" r="8" fill={INK} /></>;
    case 1: return <g transform={`rotate(${degrees} 50 50)`}>{[0, 1, 2].map((i) => <rect key={i} x={24 + i * 7} y={24 + i * 7} width={52 - i * 14} height={52 - i * 14} rx="6" fill={i % 2 ? INK : PAPER} />)}</g>;
    case 2: return <g transform={`rotate(${degrees} 50 50)`}><path d="M20 50 A30 30 0 0 1 80 50 Z" fill={PAPER} /><path d="M32 56 A18 18 0 0 0 68 56 Z" fill={INK} /></g>;
    case 3: return <g transform={`rotate(${degrees} 50 50)`}>{[0, 1, 2, 3].map((i) => <rect key={i} x={26 + i * 13} y={30 + ((i * count * 5) % 18)} width="9" height={40 - ((i * count * 5) % 18)} rx="4.5" fill={i % 2 ? INK : PAPER} />)}</g>;
    case 4: return <>{around(4, (i) => <rect x="27" y="27" width="20" height="20" rx={i % 2 ? 10 : 3} fill={i % 2 ? INK : PAPER} />)}</>;
    case 5: return <>{around(count, () => <path d="M50 50 L40 22 L60 22 Z" fill={PAPER} stroke={PAPER} strokeWidth="4" strokeLinejoin="round" />)}</>;
    case 6: return <g transform={`rotate(${degrees} 50 50)`}>{[0, 1, 2].map((i) => <path key={i} d={`M26 ${36 + i * 15} L50 ${24 + i * 15} L74 ${36 + i * 15}`} fill="none" stroke={i === 1 ? INK : PAPER} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />)}</g>;
    default: return <>{around(count + 1, (i) => <circle cx="50" cy="28" r={i % 2 ? 6 : 9} fill={i % 2 ? INK : PAPER} />)}<circle cx="50" cy="50" r="10" fill={PAPER} /></>;
  }
}

export default function Emblem({ id, color, size = 48 }: { id: string; color: string; size?: number }) {
  const roll = numbers(id);
  const kind = roll(8), turn = (roll(24) * Math.PI) / 12, count = 3 + roll(4), slice = (roll(8) * Math.PI) / 4, long = 1 + roll(20) / 10;
  // A plaster medal, lit from the same side as the land.
  return (
    <svg className="jr-emblem" viewBox="0 0 100 100" width={size} height={size} aria-hidden>
      <radialGradient id={`jr-${id}`} cx="36%" cy="30%" r="80%"><stop offset="0" stopColor="#f8f0e0" /><stop offset=".7" stopColor="#e3d5bd" /><stop offset="1" stopColor="#c9b698" /></radialGradient>
      <circle cx="50" cy="50" r="49" fill={`url(#jr-${id})`} />
      <circle cx="50" cy="50" r="44.5" fill="none" stroke={color} strokeOpacity=".55" strokeWidth=".9" />
      <path d={`M${at(44.5, slice)} A44.5 44.5 0 0 1 ${at(44.5, slice + long)}`} fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
      <g className="jr-raised" transform="translate(50 50) scale(.86) translate(-50 -50)"><Figure kind={kind} turn={turn} count={count} color={color} /></g>
    </svg>
  );
}
