import type { Journey, World } from "@/lib/rijal/journey";

const WIDE = 320, HIGH = 150, PAD = 14;

/**
 * The whole road of a life on a slip of paper: what has been walked in rust, what lies ahead in dots.
 * Straight strokes from town to town. The land shows how the road really ran.
 */
export default function Route({ journey, places, stop, reached, label, note, name, onStop }: {
  journey: Journey; places: Map<string, World["places"][number]>; stop: number; reached: number; label: string; note: string; name: (i: number) => string; onStop: (i: number) => void;
}) {
  const spots = journey.stops.map((s) => places.get(s.place)?.at ?? null);
  const known = spots.filter((p) => p !== null);
  if (new Set(journey.stops.map((s) => s.place)).size < 2 || known.length < 2) return null;
  // At these latitudes a degree east is shorter than a degree north.
  const narrow = Math.cos((known.reduce((sum, p) => sum + p[1], 0) / known.length) * (Math.PI / 180));
  const xs = known.map((p) => p[0] * narrow), ys = known.map((p) => -p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((WIDE - PAD * 2) / Math.max(x1 - x0, 0.5), (HIGH - PAD * 2) / Math.max(y1 - y0, 0.5));
  const at = spots.map((p) => (p ? [WIDE / 2 + (p[0] * narrow - (x0 + x1) / 2) * scale, HIGH / 2 + (-p[1] - (y0 + y1) / 2) * scale] : null));
  const path = (from: number, to: number) => at.slice(from, to + 1).filter((p) => p !== null).map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  // One dot to a town, for the last time he was there.
  const towns = new Map(journey.stops.map((s, i) => [s.place, i]).filter(([, i]) => at[i as number]) as [string, number][]);
  return (
    <section className="jr-route" aria-label={label}>
      <h2 className="jr-sub"><span>{label}</span><span>{note}</span></h2>
      <svg viewBox={`0 0 ${WIDE} ${HIGH}`}>
        <path className="ahead" d={path(reached, journey.stops.length - 1)} />
        <path className="walked" d={path(0, reached)} />
        {[...towns].map(([place, i]) => {
          const [x, y] = at[i]!, first = journey.stops.findIndex((s) => s.place === place), open = first <= reached, here = journey.stops[stop].place === place;
          const last = journey.stops.reduce((found, s, k) => (s.place === place && k <= reached ? k : found), i);
          return (
            <g key={place} className={here ? "here" : open ? "open" : ""} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} onClick={open && !here ? () => onStop(last) : undefined}>
              {open && <title>{name(last)}</title>}
              <circle className="hit" r="11" />
              {here ? <path d="M0-7.4L2.2-5.2H5.2V-2.2L7.4 0L5.2 2.2V5.2H2.2L0 7.4L-2.2 5.2H-5.2V2.2L-7.4 0L-5.2-2.2V-5.2H-2.2Z" /> : <circle r="3.2" />}
            </g>
          );
        })}
      </svg>
    </section>
  );
}
