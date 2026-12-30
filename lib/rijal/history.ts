import { ofName } from "./names";
import { ASSUMED_LIFE, type Both, type Journey, type Traveller, type World } from "./journey";

/**
 * The world around a life: what happened in those years, and who held which lands.
 * Public history from open sources, made by scripts/rijal/build-history.py; no narrator data.
 */

export type EventKind = "battle" | "conquest" | "fall" | "rule" | "city" | "trial" | "plague" | "work";

export interface HistoryEvent {
  id: string;
  /** AH, as are all years here. */
  year: number;
  to?: number;
  kind: EventKind;
  /** Map pixels. */
  at?: [number, number];
  title: Both;
  note: Both;
  source: { name: string; ref: string; url?: string };
  /** Where good sources give another year. */
  disputed?: Both;
  /** 3: everyone should know it. */
  weight: 1 | 2 | 3;
}

/** One approximate shape for a span of years, in map pixels. A ring inside another is a hole. */
export interface Realm { id: string; name: Both; from: number; to: number; rings: [number, number][][] }

export interface History { events: HistoryEvent[]; realms: Realm[] }

export interface Mark {
  id: string;
  year: number;
  to?: number;
  kind: EventKind | "born" | "died";
  label: Both;
  weight: 1 | 2 | 3;
  at?: [number, number];
  person?: string;
  met?: boolean;
}

const held = new Map<string, Promise<unknown>>();

/** Fetched once; a failure is not kept, so a later try can succeed. */
function once<R, T>(name: string, read: (raw: R) => T): Promise<T> {
  let file = held.get(name) as Promise<T> | undefined;
  if (!file) {
    file = fetch(`/rijal/history/${name}.json`)
      .then((r) => { if (!r.ok) throw new Error(`${name} ${r.status}`); return r.json() as Promise<R>; })
      .then(read);
    file.catch(() => held.delete(name));
    held.set(name, file);
  }
  return file;
}

/** The file keeps x, y and then the steps from point to point. */
export function unfold(flat: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0, x = 0, y = 0; i + 1 < flat.length; i += 2) out.push([x += flat[i], y += flat[i + 1]]);
  return out;
}

export const loadEvents = (): Promise<HistoryEvent[]> => once("events", (raw: HistoryEvent[]) => raw);

/** Large: ask for it only when the lands are to be shown. */
export const loadRealms = (): Promise<Realm[]> =>
  once("realms", (raw: (Omit<Realm, "rings"> & { rings: number[][] })[]) => raw.map((r) => ({ ...r, rings: r.rings.map(unfold) })));

export async function loadHistory(): Promise<History> {
  const [events, realms] = await Promise.all([loadEvents(), loadRealms()]);
  return { events, realms };
}

/** What a timeline can hold. */
const MOST = 40;
const PEOPLE = 16;
const FAMED = 6;
/** Map pixels: within this of one of his places, an event was close to him. */
const NEAR = 420;

interface Choice { mark: Mark; worth: number }

/** Best first, but each choice makes its neighbours in time worth less, so that they spread out. */
function choose(from: Choice[], count: number, reach: number, taken: Mark[]): Mark[] {
  const crowd = from.map((c) => taken.reduce((sum, t) => sum + Math.max(0, 1 - Math.abs(t.year - c.mark.year) / reach), 0));
  const left = new Set(from.keys());
  const out: Mark[] = [];
  while (out.length < count && left.size) {
    let best = -1;
    for (const i of left) if (best < 0 || from[i].worth - crowd[i] > from[best].worth - crowd[best]) best = i;
    left.delete(best);
    out.push(from[best].mark);
    for (const i of left) crowd[i] += Math.max(0, 1 - Math.abs(from[best].mark.year - from[i].mark.year) / reach);
  }
  return out;
}

const passing = (kind: "born" | "died", id: string, name: Both, year: number, weight: 1 | 2, met: boolean): Mark => ({
  id: `${kind}:${id}`, year, kind, weight, person: id, met,
  label: kind === "born" ? { ar: `مولد ${ofName(name.ar)}`, en: `Birth of ${name.en}` } : { ar: `وفاة ${ofName(name.ar)}`, en: `Death of ${name.en}` },
});

/**
 * The events of a lifetime, and the births and deaths of people he met and of the best known of the age, in order of year.
 * Give `places` when it is at hand: without it, his places are only known where a road leads to them.
 */
export function marksFor(journey: Journey, events: HistoryEvent[], people: Traveller[], places?: World["places"]): Mark[] {
  const last = journey.died;
  const first = journey.born ?? last - ASSUMED_LIFE;
  const reach = Math.max(4, (last - first) / 14);
  const within = (year: number) => year > 0 && year >= first && year <= last;

  const at = new Map(places?.map((p) => [p.id, p.at]));
  const his = journey.stops.flatMap((s): [number, number][] => {
    const known = at.get(s.place);
    if (known) return [known];
    const line = s.leg?.line ?? [];
    return line.length > 3 ? [[line[0], line[1]], [line[line.length - 2], line[line.length - 1]]] : [];
  });
  const closeness = (p?: [number, number]) => {
    if (!p || !his.length) return 0;
    return Math.max(0, 1 - Math.min(...his.map((h) => Math.hypot(h[0] - p[0], h[1] - p[1]))) / NEAR);
  };

  const lived = events
    .filter((e) => (e.to ?? e.year) >= first && e.year <= last)
    .map((e): Choice => ({
      mark: { id: e.id, year: e.year, ...(e.to ? { to: e.to } : {}), kind: e.kind, label: e.title, weight: e.weight, ...(e.at ? { at: e.at } : {}) },
      worth: e.weight + 1.5 * closeness(e.at),
    }));
  const great = lived.filter((c) => c.mark.weight === 3).map((c) => c.mark);

  const known = new Map(people.map((t) => [t[0], t]));
  const met = new Map(journey.stops.flatMap((s) => s.people).filter((p) => p.id !== journey.id).map((p) => [p.id, p]));
  const friends: Choice[] = [];
  for (const [id, p] of met) {
    const row = known.get(id);
    const worth = 2 + Math.min(1, (row?.[7] ?? 0) / 20);
    const died = p.died ?? row?.[4] ?? 0;
    if (within(died)) friends.push({ mark: passing("died", id, p, died, 2, true), worth });
    // A teacher's birth is before his own time as a rule; a student's falls inside it, and tells less than a death.
    if (row && within(row[3])) friends.push({ mark: passing("born", id, p, row[3], 1, true), worth: worth - 0.8 });
  }
  const famed = people
    .filter((t) => t[0] !== journey.id && !met.has(t[0]) && (within(t[3]) || within(t[4])))
    .sort((a, b) => b[7] - a[7])
    .slice(0, FAMED * 4)
    .flatMap((t, i): Choice[] => {
      const name = { ar: t[1], en: t[2] };
      const worth = 2 - i / (FAMED * 4);
      return [
        ...(within(t[4]) ? [{ mark: passing("died", t[0], name, t[4], 1, false), worth }] : []),
        ...(within(t[3]) ? [{ mark: passing("born", t[0], name, t[3], 1, false), worth: worth - 0.4 }] : []),
      ];
    });

  const out = great.slice(0, MOST);
  const room = () => Math.max(0, MOST - out.length);
  out.push(...choose(friends, Math.min(PEOPLE - FAMED, room()), reach, []));
  out.push(...choose(famed, Math.min(FAMED, room()), reach, out.filter((m) => m.person)));
  out.push(...choose(lived.filter((c) => c.mark.weight < 3), room(), reach, out.filter((m) => !m.person)));
  return out.sort((a, b) => a.year - b.year || b.weight - a.weight || (a.id < b.id ? -1 : 1));
}
