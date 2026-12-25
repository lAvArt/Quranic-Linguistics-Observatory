import type { Journey } from "@/lib/rijal/journey";
import { sectors, type Part, type Progress, type Silence } from "@/lib/rijal/game";
import Emblem from "./Emblem";

/**
 * A life as a disc of plaster. Smooth at first; every thing learned is cut into
 * it. Read around, it is the road, one sector a stop; read inwards, it is the
 * stop itself: reached, read, dated, met, remembered. Where the books are
 * silent the plaster is worn, not blank.
 */

const spot = (c: number, r: number, turn: number) => `${(c + Math.cos(turn) * r).toFixed(2)} ${(c + Math.sin(turn) * r).toFixed(2)}`;

function arc(c: number, r: number, from: number, to: number) {
  const [a, b] = from < to ? [from, to] : [to, from];
  return `M${spot(c, r, a)} A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${spot(c, r, b)}`;
}

type Tally = Pick<Part, "key" | "have" | "all">;

/** The small one, for the bar: one groove for each part. With `id` the emblem of the person sits in the middle. */
export function PictureMark({ share, parts, size = 40, id, color = "#9c3a1e" }: { share: number; parts: Tally[]; size?: number; id?: string; color?: string }) {
  const n = parts.length || 1, wide = (Math.PI * 2) / n, gap = n > 1 ? 0.17 : 0.001;
  return (
    <span className={share === 1 ? "jg-mark jg-whole" : "jg-mark"} style={{ inlineSize: size, blockSize: size }} aria-hidden>
      <svg viewBox="0 0 100 100" width={size} height={size}>
        <circle className="jg-face" cx="50" cy="50" r="49" />
        {parts.map((p, i) => {
          const from = -Math.PI / 2 + i * wide + gap / 2, to = from + wide - gap;
          return (
            <g key={p.key}>
              <path className="jg-groove" d={arc(50, 43, from, to)} />
              <path className={`jg-fill jg-${p.key}`} d={arc(50, 43, from, to)} pathLength={1} style={{ strokeDashoffset: 1 - p.have / p.all, visibility: p.have ? "visible" : "hidden" }} />
            </g>
          );
        })}
        {!id && <circle className="jg-dome" cx="50" cy="50" r="27" />}
      </svg>
      {id && <Emblem id={id} color={color} size={Math.round(size * 0.68)} />}
    </span>
  );
}

export default PictureMark;

const C = 160;

export function Plate({ journey, progress, parts, silent, share, next, color, rtl, label }: {
  journey: Journey; progress: Progress; parts: Tally[]; silent: Silence[]; share: number; next: number | null; color: string; rtl: boolean; label: string;
}) {
  const all = sectors(journey, progress), way = rtl ? -1 : 1, wide = (Math.PI * 2) / all.length, gap = Math.min(0.06, wide * 0.12);
  const people = parts.some((p) => p.key === "people"), middle = people ? 84 : 138;
  // One shaft of light falls across the disc from the upper left, and widens as more is known.
  const open = share * 150;
  const placeless = new Set(silent.flatMap((s) => (s.kind === "place" ? [s.person.id] : [])));
  return (
    <svg className="jg-plate" viewBox="0 0 320 320" role="img" aria-label={label}>
      <defs>
        <radialGradient id="jg-plaster" cx="36%" cy="28%" r="82%"><stop offset="0" stopColor="#fbf4e6" /><stop offset=".65" stopColor="#ebdfca" /><stop offset="1" stopColor="#d0bfa3" /></radialGradient>
        <linearGradient id="jg-shade" x1="0" y1="0" x2=".9" y2="1"><stop offset=".12" stopColor="#4b3020" stopOpacity=".04" /><stop offset=".55" stopColor="#4b3020" stopOpacity=".3" /><stop offset="1" stopColor="#3a2417" stopOpacity=".5" /></linearGradient>
        <radialGradient id="jg-sun"><stop offset=".6" stopColor="#ffdf9e" stopOpacity=".75" /><stop offset="1" stopColor="#ffdf9e" stopOpacity="0" /></radialGradient>
        <filter id="jg-soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9" /></filter>
        <clipPath id="jg-round"><circle cx={C} cy={C} r="150" /></clipPath>
        <mask id="jg-gloom"><rect width="320" height="320" fill="#fff" /><path d={`M${-60} ${-20} L${70 + open} ${-60} L${330 + open} 340 L${200 - open} 380 L${-60 - open} 60 Z`} fill="#000" filter="url(#jg-soft)" /></mask>
      </defs>
      {share === 1 && <circle className="jg-halo" cx={C} cy={C} r="186" fill="url(#jg-sun)" />}
      <circle className="jg-disc" cx={C} cy={C} r="150" fill="url(#jg-plaster)" />
      {share < 1 && <g clipPath="url(#jg-round)"><rect width="320" height="320" fill="url(#jg-shade)" mask="url(#jg-gloom)" /></g>}
      <g className="jg-guides">
        <circle cx={C} cy={C} r="147" /><circle cx={C} cy={C} r="133" /><circle cx={C} cy={C} r="112" />{people && <><circle cx={C} cy={C} r="95" /><circle cx={C} cy={C} r="48" /></>}
      </g>
      {all.map((s) => {
        const from = -Math.PI / 2 + way * (s.stop * wide + gap / 2), to = from + way * (wide - gap), mid = (from + to) / 2, edge = -Math.PI / 2 + way * s.stop * wide;
        const cut = (on: boolean | null) => (on ? "jg-cut" : "jg-smooth"), late = { animationDelay: `${120 + (s.stop * 700) / all.length}ms` };
        return (
          <g key={s.stop} style={late} className="jg-sector">
            <path className="jg-edge" d={`M${spot(C, 97, edge)} L${spot(C, 147, edge)}`} />
            <path className={`${cut(s.reached)} jg-road`} d={arc(C, 140, from, to)} />
            {s.read !== null && [117.5, 122.5, 127.5].map((r, i) => <path key={r} className={`${cut(s.read)} jg-script`} d={arc(C, r, from + way * gap * (i === 0 ? 1.6 : 0.4), to - way * gap * 0.4)} strokeDasharray={[`${7 + (s.stop % 3) * 2} 2 4 2.4 11 2`, "13 2.4 5 2 8 2.2", "5 2 10 2.4 3 2 9 2"][i]} />)}
            {s.time === null
              ? <path className="jg-worn" d={arc(C, 104, from, to)} />
              : <path className={`${cut(s.time)} jg-tick`} d={`M${spot(C, 98.5, mid)} L${spot(C, 109.5, mid)} M${spot(C, 104, mid - 0.075)} L${spot(C, 104, mid - 0.035)} M${spot(C, 104, mid + 0.035)} L${spot(C, 104, mid + 0.075)}`} />}
            {s.recalled !== null && <path className={`${cut(s.recalled)} jg-ray`} d={arc(C, people ? 91.5 : 84, from + way * gap, to - way * gap)} />}
            {s.people.map((p, i) => {
              const turn = from + (to - from) * ((i + 0.5) / s.people.length), [x, y] = spot(C, 81, turn).split(" ");
              return (
                <g key={p.id}>
                  {p.placed !== null && <path className={`${cut(p.placed)} jg-ray`} d={`M${spot(C, 50, turn)} L${spot(C, 71, turn)}`} />}
                  <circle className={`${p.met ? "jg-boss" : "jg-seat"}${placeless.has(p.id) ? " jg-loose" : ""}`} cx={x} cy={y} r={Math.min(7, (wide * 81) / s.people.length / 2.4).toFixed(1)} />
                </g>
              );
            })}
            {next === s.stop && <path className="jg-next" d={`M${spot(C, 151, mid)} L${spot(C, 159, mid - 0.035)} L${spot(C, 159, mid + 0.035)} Z`} />}
          </g>
        );
      })}
      <g className="jg-middle" transform={`translate(${C - middle / 2} ${C - middle / 2})`} style={{ opacity: 0.16 + 0.84 * share }}><Emblem id={journey.id} color={color} size={middle} /></g>
    </svg>
  );
}
