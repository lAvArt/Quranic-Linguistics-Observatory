/**
 * A life as a journey: the one shape the 3D page reads. Any source can fill it
 * by writing these files; see scripts/rijal/build-journey.py for the first one.
 */

export interface Both { ar: string; en: string }

/** A short summary. Empty when there is none, or when it is too hard for young readers: the page then shows nothing. */
export interface About { ar: string | null; en: string | null }

export interface Quote { ar: string; entry: string }

export interface Met {
  id: string;
  ar: string;
  en: string;
  died: number | null;
  /** The latest year any book gives for the death, when that is another. "No later than" must go by this one. */
  diedBy?: number;
  home: string | null;
  relation: "teacher" | "student";
  /** False when the source has them meet and does not say where. */
  placeStated: boolean;
  quote: Quote;
  about: About;
  towns: string[];
}

export type Look = "town" | "open" | "citadel" | "round" | "garrison" | "makka" | "madina" | "village";

/** What the record says someone did in a place. */
export type Kind = "born" | "grew_up" | "studied" | "visited" | "fought" | "ruled" | "judged" | "taught" | "imprisoned" | "settled" | "lived" | "died" | "buried";

/** How a road was travelled. Only when the source says so of that very road. */
export type How = "foot" | "sea" | "donkey" | "mule" | "camel" | "caravan" | "bound";

/** What the source itself says of the hour, the weather or the season on the road. */
export type Sky = "night" | "wind" | "rain" | "snow" | "cold" | "heat" | "winter" | "summer";

export interface Leg {
  km: number;
  /** The likely road, in map pixels: x, y, x, y… Empty when he did not leave the place. */
  line: number[];
  /** Known towns on that road, in order: how far along (0 to 1), and the place. */
  via?: [number, string][];
  /** The source's own words about this journey. */
  words?: Quote;
  how?: How;
  /** The source's words, when they name who was on the road with him. */
  with?: Quote;
  /** Hour, weather or season, only when the source says so of this journey. Nearly always missing. */
  sky?: Sky[];
  /** No road is known to join the two, or the source has him come from elsewhere: a plain arc, not a route. */
  guess?: boolean;
}

export interface Stop {
  place: string;
  look: Look;
  /** Only when the source gives the year. */
  year: number | null;
  /** A birth or death whose year the source leaves in doubt: the year of the life must not be filled in here either. */
  yearOpen?: boolean;
  kind?: Kind;
  /** Written by hand for the first journey; null for the rest, where the kind and the place make the title. */
  title: Both | null;
  /** A note written by a model from the source. Either language may be missing. */
  text: { ar: string | null; en: string | null } | null;
  quotes: Quote[];
  people: Met[];
  leg: Leg | null;
}

export interface Journey { id: string; ar: string; en: string; born: number | null; died: number; female?: boolean; about: About; stops: Stop[] }

/** people.json: everyone who can be travelled with. Years are 0 when unknown; `from` is a position in `places`. */
export type Traveller = [id: string, ar: string, en: string, born: number, died: number, stops: number, km: number, books: number, from: number];

/** at-<n>.json: who is recorded in place n of `places`. `year` is 0 when the source gives none for this place. */
export type Remembered = [id: string, ar: string, en: string, born: number, died: number, kind: Kind, year: number, words: string, entry: string, travels: 0 | 1];

/** Position in `places`, year of birth or 0, year of death. */
type Life = [place: number, born: number, died: number];

export interface World {
  places: { id: string; ar: string; en: string; at: [number, number]; region: boolean; province: string; people: number }[];
  /** Lives laid end to end, three numbers each. */
  lights: number[];
  /** No longer written: people.json has everyone who can be travelled with. */
  people?: [id: string, ar: string, en: string, ...life: Life, books: number][];
}

/** Where no birth is recorded, a person is taken to be alive this long before the recorded death. */
export const ASSUMED_LIFE = 60;

export const aliveIn = (year: number, born: number, died: number) => year <= died && year >= (born || died - ASSUMED_LIFE);

export type StopDate = { kind: "year"; year: number } | { kind: "by"; year: number } | { kind: "none" };

/** He met the teacher alive, so he was there by the earliest of these deaths. The order of a telling proves nothing. */
const latest = (stop: Stop) => Math.min(...stop.people.flatMap((p) => (p.placeStated ? lastYear(p) ?? [] : [])));

/** The latest year someone can have been met: the last that any book gives for the death. */
export const lastYear = (person: Met) => person.diedBy ?? person.died;

/** What can be said about when: the year the source gives, or else the latest it can have been. */
export function dateOf(stop: Stop, died = Infinity): StopDate {
  if (stop.year !== null) return { kind: "year", year: stop.year };
  const by = latest(stop);
  // That he was there before his own death says nothing.
  return by < died ? { kind: "by", year: by } : { kind: "none" };
}

/** From this age on, at the earliest, someone is drawn as travelling, where nothing is known. */
const YOUTH = 12;
/** Two recorded years this close together date what the source puts between them. */
const CLOSE = 20;

/** Whether "about" may be said of a stop: only between two recorded years of his travels, near each other. A birth or a death dates no journey. */
export function datedAbout(stops: Stop[], born: number | null, i: number): boolean {
  if (stops[i].year !== null) return true;
  const real = (s: Stop) => s.year !== null && s.kind !== "born" && s.kind !== "died" && s.kind !== "buried" && (born === null || s.year >= born + YOUTH);
  const before = stops.slice(0, i).reverse().find((s) => s.year !== null), after = stops.slice(i + 1).find((s) => s.year !== null);
  return Boolean(before && after && real(before) && real(after) && after.year! - before.year! <= CLOSE);
}

/**
 * The year that lights the towns at each stop. For the picture only: it may be
 * called "about" only where `datedAbout` allows it. Undated stops are spread
 * between the recorded years around them, never in childhood, and never later
 * than a teacher's death allows.
 */
export function sceneYears(stops: Stop[], born: number | null, died?: number): number[] {
  const known = stops.map((s) => s.year), recorded = known.filter((y) => y !== null);
  const end = died ?? Math.max(...recorded, ...stops.map(latest).filter(Number.isFinite), born ?? 1);
  const grown = born === null ? end - 45 : born + YOUTH;
  const out: number[] = [];
  for (let i = 0; i < stops.length; i++) {
    const year = known[i];
    if (year !== null) { out.push(Math.max(year, out[i - 1] ?? year)); continue; }
    const next = known.findIndex((y, j) => j > i && y !== null), left = (next < 0 ? stops.length : next) - i;
    const before = out[i - 1] ?? -Infinity, high = Math.min(next < 0 ? (recorded.length && before > grown ? before : Math.max(grown, end - 5)) : known[next]!, ...stops.slice(i, next < 0 ? undefined : next).map(latest));
    const low = Math.max(before, Math.min(grown, high));
    out.push(Math.max(low, Math.min(high, Math.round(low + (high - low) / (left + 1)))));
  }
  return out;
}
