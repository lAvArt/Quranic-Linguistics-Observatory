/**
 * The trail: the stops of this visit, in order, and which one is on screen.
 *
 * A stop is one browser history entry of the observatory, named by its query
 * string, so the trail and the Back button are the same walk: Back goes one
 * stop back, and going to a stop is `history.go` by the distance to it. Pure:
 * no DOM, no React.
 */

export interface Trail {
  /** The query string of each stop, oldest first. */
  stops: string[];
  /** The stop on screen. */
  index: number;
}

/** What a stop's link says: enough to name it. */
export interface Stop {
  mode: string | null;
  surahId: number | null;
  ayah: number | null;
  root: string | null;
  /** The reader's stop shows one ayah's words, not the surah's text. */
  words: boolean;
}

/** Stops kept; older ones fall off the start, where Back still reaches them. */
export const MAX_STOPS = 12;

const clean = (query: string) => query.replace(/^\?/, "");

export function startTrail(query: string): Trail {
  return { stops: [clean(query)], index: 0 };
}

/** A new entry: whatever lay ahead is gone, as it is in the browser. */
export function pushed(trail: Trail, query: string): Trail {
  const stops = [...trail.stops.slice(0, trail.index + 1), clean(query)].slice(-MAX_STOPS);
  return { stops, index: stops.length - 1 };
}

/** The entry on screen was rewritten in place: an ayah, a lemma, a completed link. */
export function replaced(trail: Trail, query: string): Trail {
  const stops = [...trail.stops];
  stops[trail.index] = clean(query);
  return { stops, index: trail.index };
}

const place = (query: string) => {
  const params = new URLSearchParams(query);
  return `${params.get("viz")}|${params.get("surah")}|${params.get("root")}|${params.get("view")}`;
};

/**
 * The browser moved to another entry (Back, Forward, or a walk along the
 * trail, which knows where it meant to land). An entry the trail does not
 * know starts a new one.
 */
export function arrived(trail: Trail, query: string, expected?: number | null): Trail {
  const target = clean(query);
  const matches = (i: number) => i >= 0 && i < trail.stops.length && (trail.stops[i] === target || place(trail.stops[i]) === place(target));
  if (expected != null && matches(expected)) return { stops: trail.stops, index: expected };
  // Back and Forward are one entry away far more often than not.
  const order = trail.stops.map((_, i) => i).sort((a, b) => Math.abs(a - trail.index) - Math.abs(b - trail.index) || a - b);
  const index = order.find((i) => i !== trail.index && matches(i)) ?? (matches(trail.index) ? trail.index : -1);
  return index === -1 ? startTrail(target) : { stops: trail.stops, index };
}

export function stopOf(query: string): Stop {
  const params = new URLSearchParams(query);
  const number = (key: string) => {
    const value = Number(params.get(key));
    return params.get(key) && Number.isInteger(value) && value > 0 ? value : null;
  };
  return { mode: params.get("viz"), surahId: number("surah"), ayah: number("ayah"), root: params.get("root"), words: params.get("view") === "words" };
}
