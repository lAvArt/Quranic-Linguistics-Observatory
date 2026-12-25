import type { How, Journey, Kind, Met, Quote, Stop } from "./journey";
import { ASSUMED_LIFE } from "./journey";

/**
 * What the player knows of a life, what is still to be found in it, and what
 * the books themselves do not tell. Those last two are never mixed: a piece
 * the books are silent on is not counted, and is never called missing.
 */

export interface Progress {
  /** The furthest stop reached; -1 before setting out. */
  reached: number;
  /** People met, and people placed from memory. */
  met: string[];
  placed: string[];
  /** Stops where the words of the source were opened. */
  read: number[];
  /** Places whose years were looked into. */
  dived: string[];
  /** The other questions answered from memory, by key, the longest ago first. */
  recalled: string[];
}

export const NEW: Progress = { reached: -1, met: [], placed: [], read: [], dived: [], recalled: [] };

const listOf = <T>(raw: unknown, ok: (x: unknown) => x is T): T[] => (Array.isArray(raw) ? [...new Set(raw.filter(ok))] : []);
const isText = (x: unknown): x is string => typeof x === "string";
const isStop = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;

/** Anything found in storage made safe; older saves lack the newer fields. */
export function toProgress(raw: unknown): Progress {
  const from = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    reached: isStop(from.reached) ? from.reached : -1,
    met: listOf(from.met, isText), placed: listOf(from.placed, isText), read: listOf(from.read, isStop), dived: listOf(from.dived, isText),
    recalled: listOf(from.recalled, isText),
  };
}

/** Years without a single recorded one before it is called a silence. */
export const LONG = 10;

type Person = Met & { stop: number };

export const everyoneIn = (journey: Journey): Person[] => journey.stops.flatMap((s, i) => s.people.map((p) => ({ ...p, stop: i })));

/** The year of a stop. A birth or a death has the year of the life even where that line of the source leaves it out, unless its words disagree with that year. */
export const yearOf = (journey: Journey, stop: Stop): number | null =>
  stop.year ?? (stop.yearOpen ? null : stop.kind === "born" ? journey.born : stop.kind === "died" ? journey.died : null);

export interface Name { id: string; ar: string; en: string }

export type PartKey = "places" | "people" | "words" | "times" | "memory";

/** Something still to be found, never with its answer. `place` is null further along the road, and where naming it would tell. */
export interface Open { stop: number; place: string | null; count: number; question?: Question }

export interface Part { key: PartKey; have: number; all: number; open: Open[]; /** How many wait at stops not reached yet. */ ahead: number }

export interface Hint { kind: "start" | "person" | "words" | "time" | "road" | "memory"; stop: number; place: string; count: number }

export type Silence =
  | { kind: "birth"; seen: boolean }
  | { kind: "year"; seen: boolean; stop: number; place: string }
  | { kind: "place"; seen: boolean; stop: number; person: Name }
  | { kind: "gap"; seen: boolean; from: number; to: number; loose: number };

export interface Picture { parts: Part[]; share: number; next: Hint | null; silent: Silence[] }

/** One stop as a sector of the plate. Null means there is nothing of that kind to find there. */
export interface Sector { stop: number; reached: boolean; read: boolean | null; time: boolean | null; /** The questions about the stop itself, all answered from memory. */ recalled: boolean | null; people: { id: string; met: boolean; placed: boolean | null }[] }

const named = ({ id, ar, en }: Name): Name => ({ id, ar, en });

export function sectors(journey: Journey, progress: Progress): Sector[] {
  const met = new Set(progress.met), placed = new Set(progress.placed), read = new Set(progress.read), dived = new Set(progress.dived), all = questions(journey);
  const asked = new Set(all.flatMap((q) => (q.kind === "who" ? [q.person.id] : [])));
  return journey.stops.map((s, i) => {
    const reached = i <= progress.reached, about = all.filter((q) => q.stop === i && q.kind !== "who");
    return {
      stop: i, reached,
      read: s.quotes.length ? reached && read.has(i) : null,
      time: yearOf(journey, s) === null ? null : reached && dived.has(s.place),
      recalled: about.length ? about.every((q) => remembers(progress, q.key)) : null,
      people: s.people.map((p) => ({ id: p.id, met: met.has(p.id), placed: asked.has(p.id) ? placed.has(p.id) : null })),
    };
  });
}

/** One line for each place, at the first stop there where something is left. */
function byPlace(journey: Journey, left: { stop: number; count: number }[]): Open[] {
  const out = new Map<string, Open>();
  for (const { stop, count } of left) {
    const { place } = journey.stops[stop], old = out.get(place);
    if (old) old.count += count; else out.set(place, { stop, place, count });
  }
  return [...out.values()];
}

export function picture(journey: Journey, progress: Progress): Picture {
  const all = sectors(journey, progress), { stops } = journey, last = stops.length - 1, reached = Math.min(progress.reached, last);
  const parts: Part[] = [];
  const count = (key: PartKey, pieces: { stop: number; have: boolean }[]) => {
    if (!pieces.length) return;
    const left = pieces.filter((p) => !p.have);
    parts.push({
      key, have: pieces.length - left.length, all: pieces.length,
      open: byPlace(journey, left.filter((p) => p.stop <= reached).map((p) => ({ stop: p.stop, count: 1 }))),
      ahead: left.filter((p) => p.stop > reached).length,
    });
  };
  count("places", all.map((s) => ({ stop: s.stop, have: s.reached })));
  count("people", all.flatMap((s) => s.people.map((p) => ({ stop: s.stop, have: p.met }))));
  count("words", all.flatMap((s) => (s.read === null ? [] : [{ stop: s.stop, have: s.read }])));
  // The years of a place open together, so a place counts once, at the first dated stop there.
  const dated = new Map<string, { stop: number; have: boolean }>();
  for (const s of all) if (s.time !== null && !dated.has(stops[s.stop].place)) dated.set(stops[s.stop].place, { stop: s.stop, have: s.time });
  count("times", [...dated.values()]);
  const asked = questions(journey);
  if (asked.length) {
    const left = asked.filter((q) => !remembers(progress, q.key)), ready = left.filter((q) => mayAsk(journey, progress, q));
    // The question itself and not the place: the place is often the answer.
    parts.push({ key: "memory", have: asked.length - left.length, all: asked.length, open: ready.map((question) => ({ stop: question.stop, place: null, count: 1, question })), ahead: left.length - ready.length });
  }
  const share = parts.reduce((sum, p) => sum + p.have / p.all, 0) / (parts.length || 1);
  return { parts, share, next: nextOf(journey, parts, reached), silent: silences(journey, progress) };
}

/** First what is left where the player stands, then the road, then what was passed by, and memory last. */
function nextOf(journey: Journey, parts: Part[], reached: number): Hint | null {
  const { stops } = journey;
  if (!stops.length) return null;
  if (reached < 0) return { kind: "start", stop: 0, place: stops[0].place, count: 1 };
  const kinds = [["people", "person"], ["words", "words"], ["times", "time"]] as const;
  const openIn = (key: PartKey) => parts.find((p) => p.key === key)?.open ?? [];
  const find = (ok: (o: Open) => boolean): Hint | null => {
    for (const [key, kind] of kinds) {
      const open = openIn(key).filter(ok).at(-1);
      if (open) return { kind, stop: open.stop, place: open.place!, count: open.count };
    }
    return null;
  };
  const here = find((o) => o.place === stops[reached].place);
  if (here) return here;
  if (reached < stops.length - 1) return { kind: "road", stop: reached + 1, place: stops[reached + 1].place, count: stops.length - 1 - reached };
  const behind = find(() => true);
  if (behind) return behind;
  const recall = openIn("memory");
  return recall.length ? { kind: "memory", stop: reached, place: stops[reached].place, count: recall.length } : null;
}

function silences(journey: Journey, progress: Progress): Silence[] {
  const { stops, born, died } = journey, out: Silence[] = [], met = new Set(progress.met), last = stops.length - 1;
  if (born === null) out.push({ kind: "birth", seen: progress.reached >= 0 });
  stops.forEach((s, i) => { if (yearOf(journey, s) === null) out.push({ kind: "year", seen: i <= progress.reached, stop: i, place: s.place }); });
  for (const p of everyoneIn(journey)) if (!p.placeStated) out.push({ kind: "place", seen: met.has(p.id), stop: p.stop, person: named(p) });
  let from = { year: born, stop: -1 };
  for (const to of [...stops.map((s, i) => ({ year: yearOf(journey, s), stop: i })), { year: died, stop: stops.length }]) {
    if (to.year === null) continue;
    if (from.year !== null && to.year - from.year >= LONG) {
      out.push({ kind: "gap", seen: Math.min(to.stop, last) <= progress.reached, from: from.year, to: to.year, loose: to.stop - from.stop - 1 });
    }
    from = to;
  }
  return out;
}

/* Questions for the memory, each made only from what the record states. */

interface Asked {
  /** Named by what it asks, not by its number, so that it outlives a change in the data. */
  key: string;
  /** The last stop one must have reached to be asked. */
  stop: number;
  /** Shown on the map once answered. */
  place: string;
  /** The words of the source, which teach the answer. */
  quotes: Quote[];
}

export type Deed = Exclude<Kind, "visited" | "lived">;

export type Question = Asked & (
  | { kind: "who"; person: Met }
  | { kind: "deed"; deed: Deed }
  | { kind: "words" }
  | { kind: "order"; places: [first: string, second: string]; years: [number, number] }
  | { kind: "when"; year: number; years: number[] }
  | { kind: "how"; how: How; hows: How[] }
);

/** Not asked: every stop is a visit, and someone lives wherever he stays. */
const DEEDS: Deed[] = ["born", "grew_up", "studied", "fought", "ruled", "judged", "taught", "imprisoned", "settled", "died", "buried"];
/** What else would answer the same question. */
const LIKE: Partial<Record<Deed, Kind[]>> = { settled: ["lived", "grew_up"] };
/** Other ways that could not be meant by the same words. */
const OTHER_WAYS: Record<How, How[]> = { foot: ["sea", "camel"], sea: ["foot", "mule"], donkey: ["foot", "sea"], mule: ["foot", "sea"], camel: ["foot", "sea"], caravan: ["sea"], bound: ["foot", "sea"] };
/** Lands that lie in one another, or were named for one another. */
const LANDS = [["مصر", "الديار المصريه", "ارض مصر", "الصعيد", "صعيد مصر"], ["الشام", "بلاد الشام", "فلسطين"], ["المغرب", "بلاد المغرب", "افريقيه"], ["فارس", "بلاد فارس", "خوزستان"], ["العراق", "السواد", "الجزيره"], ["صقليه", "جزيره صقليه"], ["خراسان", "ما وراء النهر", "خوارزم", "سجستان", "طبرستان"], ["اذربيجان", "ارمينيه"]];
/** Of questions about years and roads, no more than this of each kind. */
const FEW = 2;
export const ROUND = 4;

const landOf = (place: string) => (place.startsWith("region:") ? place.slice(7) : null);

/** A land is not a wrong answer to a town that may lie in it, so towns stand against towns and lands against lands. */
function apart(a: string, b: string): boolean {
  const one = landOf(a), other = landOf(b);
  if (one === null || other === null) return a !== b && one === other;
  return one !== other && !LANDS.some((l) => l.includes(one) && l.includes(other));
}

function hash(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
}
const mixed = <T>(items: T[], seed: string, name: (x: T) => string): T[] => [...items].sort((a, b) => hash(seed + name(a)) - hash(seed + name(b)));

/** Three years well apart with the true one among them, or two, all within the life; null when the life is too short for it. */
function yearsAround(year: number, low: number, high: number, seed: string): number[] | null {
  for (const many of [3, 2]) for (const step of [20, 15, 10]) for (let i = 0; i < many; i++) {
    const at = (hash(seed) + i) % many, years = Array.from({ length: many }, (_, k) => year + (k - at) * step);
    if (years[0] >= low && years[many - 1] <= high) return years;
  }
  return null;
}

const plain = (text: string) => text.normalize("NFD").replace(/[\u0610-\u061a\u064b-\u065f\u0670\u0640]/g, "").replace(/ٱ/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ذ/g, "د");

/** Other names and spellings the books use, in the plain form. */
const ALSO: Record<string, string> = { "بيت المقدس": "قدس", "سر من راي": "سامرا", "المغرب": "الغرب", "بغداد": "السلام", "المدينه": "الهجره" };

/** Whether words name a place, also as an adjective or with a letter joined to it. */
function names(words: string, place: string): boolean {
  const parts = [plain(place), ALSO[plain(place)] ?? ""].join(" ").split(/\s+/).map((w) => w.replace(/^ال/, "")).filter((w) => w.length > 2);
  const said = plain(words);
  // Without its last letter, so that "Basra" is found in "Basran" too.
  return !parts.length || parts.some((w) => said.includes(w.length > 3 && /[هاي]$/.test(w) ? w.slice(0, -1) : w));
}

const longest = (quotes: Quote[]): Quote[] => quotes.slice().sort((a, b) => b.ar.length - a.ar.length).slice(0, 1);

const made = new WeakMap<Journey, Question[]>();

/** What can be asked of a life. `picture` counts these. */
export function questions(journey: Journey): Question[] {
  let all = made.get(journey);
  if (!all) made.set(journey, (all = make(journey)));
  return all;
}

function make(journey: Journey): Question[] {
  const { stops } = journey, out: Question[] = [], people = everyoneIn(journey);
  const others = (place: string) => stops.some((s) => apart(s.place, place));
  const stated = people.filter((p) => p.placeStated);

  const who = new Set<string>();
  for (const person of stated) {
    const { place } = stops[person.stop];
    // Met in two places, there is no one answer.
    if (who.has(person.id) || !others(place) || people.some((p) => p.id === person.id && stops[p.stop].place !== place)) continue;
    who.add(person.id);
    out.push({ key: `who:${person.id}`, kind: "who", stop: person.stop, place, person, quotes: [person.quote] });
  }

  const told = new Set(out.map((q) => q.stop)), deeds = new Set<Kind>();
  stops.forEach(({ kind, place, quotes }, i) => {
    const deed = DEEDS.find((d) => d === kind);
    if (!deed || deeds.has(deed) || told.has(i) || !quotes.length || !others(place)) return;
    const same = [deed, ...(LIKE[deed] ?? [])], relation = deed === "studied" ? "teacher" : deed === "taught" ? "student" : null;
    if (stops.some((s) => s.place !== place && s.kind && same.includes(s.kind)) || stated.some((p) => p.relation === relation && stops[p.stop].place !== place)) return;
    deeds.add(deed);
    out.push({ key: `deed:${deed}`, kind: "deed", deed, stop: i, place, quotes: longest(quotes) });
  });

  const low = journey.born ?? journey.died - ASSUMED_LIFE;
  const dated = stops.flatMap((s, stop) => { const year = yearOf(journey, s); return year !== null && year >= low && year <= journey.died ? [{ ...s, stop, year }] : []; });
  const ends = (s: Stop & { year: number }) => s.kind === "born" || s.kind === "died" || s.kind === "buried" || s.year === journey.born || s.year === journey.died;

  // Only places he was in once, so that "first" has one meaning.
  const once = dated.filter((s) => stops.filter((o) => o.place === s.place).length === 1).sort((a, b) => a.year - b.year);
  const pairs = once.slice(1).map((b, i) => [once[i], b] as const).filter(([a, b]) => a.year < b.year && apart(a.place, b.place) && !(ends(a) && ends(b)));
  pairs.sort((a, b) => Number(ends(a[0]) || ends(a[1])) - Number(ends(b[0]) || ends(b[1])) || b[1].year - b[0].year - (a[1].year - a[0].year));
  for (const [a, b] of pairs.slice(0, FEW)) {
    out.push({ key: `order:${a.place}>${b.place}`, kind: "order", stop: Math.max(a.stop, b.stop), place: a.place, places: [a.place, b.place], years: [a.year, b.year], quotes: [...longest(a.quotes), ...longest(b.quotes)] });
  }

  // Years of birth and death stand on every page, so they are not asked.
  const whens = dated.flatMap((s) => {
    if (ends(s) || s.year !== stops[s.stop].year || dated.some((o) => o.place === s.place && o.year !== s.year)) return [];
    const key = `when:${s.place}:${s.year}`, years = yearsAround(s.year, low, journey.died, key);
    return years ? [{ key, kind: "when" as const, stop: s.stop, place: s.place, year: s.year, years, quotes: longest(s.quotes) }] : [];
  }).filter((q, i, all) => all.findIndex((o) => o.key === q.key) === i);
  out.push(...(whens.length > FEW ? [whens[0], whens[whens.length - 1]] : whens));

  const roads = stops.flatMap(({ leg, place }, stop) => {
    // The same words on two roads do not say which of them is meant.
    if (!leg?.how || !leg.words || stops.some((s, j) => j !== stop && s.leg?.words?.ar === leg.words!.ar)) return [];
    return [{ key: `how:${place}:${leg.how}`, kind: "how" as const, stop, place, how: leg.how, hows: [leg.how, ...OTHER_WAYS[leg.how]], quotes: [leg.words] }];
  });
  out.push(...roads.slice(0, FEW));
  return out;
}

/**
 * Words whose place is not named in them. To know that takes the Arabic names,
 * which a journey does not carry, so these are asked and not counted.
 */
export function wordQuestions(journey: Journey, arabic: (place: string) => string): Question[] {
  const { stops } = journey, told = new Set(questions(journey).filter((q) => q.kind === "who" || q.kind === "deed").map((q) => q.stop)), all = [...new Set(stops.map((s) => arabic(s.place)))];
  const out = new Map<string, Question>();
  stops.forEach(({ place, quotes }, stop) => {
    if (told.has(stop) || out.has(place) || !stops.some((s) => apart(s.place, place))) return;
    const fit = quotes.filter((q) => q.ar.length < 220 && q.ar.split(/\s+/).length > 3 && !all.some((name) => names(q.ar, name)) && !stops.some((s) => s.place !== place && s.quotes.some((o) => o.ar === q.ar)));
    if (fit.length) out.set(place, { key: `words:${place}`, kind: "words", stop, place, quotes: longest(fit) });
  });
  return [...out.values()];
}


export const answerOf = (q: Question): string => (q.kind === "when" ? String(q.year) : q.kind === "how" ? q.how : q.place);

/** The answers to choose from. Places are only those already reached. */
export function choicesFor(journey: Journey, progress: Progress, q: Question): string[] {
  if (q.kind === "when") return q.years.map(String);
  if (q.kind === "how") return mixed(q.hows, q.key, String);
  if (q.kind === "order") return mixed(q.places, q.key, String);
  const reached = journey.stops.slice(0, progress.reached + 1).map((s) => s.place);
  return mixed([...new Set(reached)].filter((p) => p === q.place || apart(p, q.place)), q.key, String);
}

const mayAsk = (journey: Journey, progress: Progress, q: Question) =>
  q.stop <= progress.reached && (q.kind !== "who" || progress.met.includes(q.person.id)) && choicesFor(journey, progress, q).length > 1;

const personIn = (key: string) => (key.startsWith("who:") ? key.slice(4) : null);
export const remembers = (progress: Progress, key: string) => { const id = personIn(key); return id === null ? progress.recalled.includes(key) : progress.placed.includes(id); };

/** A question answered right. It goes to the end, so that the longest ago comes up again first. */
export function remember(progress: Progress, key: string): Progress {
  const id = personIn(key), last = (list: string[], item: string) => [...list.filter((x) => x !== item), item];
  return id === null ? { ...progress, recalled: last(progress.recalled, key) } : { ...progress, placed: last(progress.placed, id) };
}

/** The next few to ask: those never answered first, of as many kinds as there are, then those answered longest ago. */
export function nextRound(journey: Journey, progress: Progress, arabic?: (place: string) => string): Question[] {
  const all = [...questions(journey), ...(arabic ? wordQuestions(journey, arabic) : [])].filter((q) => mayAsk(journey, progress, q));
  const open = mixed(all.filter((q) => !remembers(progress, q.key)), journey.id, (q) => q.key), kinds = new Map<string, number>();
  const turn = new Map(open.map((q) => { const n = kinds.get(q.kind) ?? 0; kinds.set(q.kind, n + 1); return [q, n]; }));
  open.sort((a, b) => turn.get(a)! - turn.get(b)!);
  const age = (q: Question) => { const id = personIn(q.key); return id === null ? progress.recalled.indexOf(q.key) / progress.recalled.length : progress.placed.indexOf(id) / progress.placed.length; };
  const old = all.filter((q) => remembers(progress, q.key)).sort((a, b) => age(a) - age(b));
  // The years of one place are not asked twice in a round: one would answer the other.
  const out: Question[] = [], years = new Set<string>();
  for (const q of [...open, ...old]) {
    const dated = q.kind === "order" ? q.places : q.kind === "when" ? [q.place] : [];
    if (out.length < ROUND && !dated.some((p) => years.has(p))) { out.push(q); dated.forEach((p) => years.add(p)); }
  }
  return out;
}

/* Rewards: each one is a thing the player now knows. */

export type Reward =
  | { id: string; kind: "company"; place: string; people: Name[] }
  | { id: string; kind: "town"; place: string; people: Name[] }
  | { id: string; kind: "road"; from: string; to: string; km: number; stops: number; people: Name[] }
  | { id: string; kind: "teachers"; people: Name[] }
  | { id: string; kind: "recall"; people: Name[] }
  | { id: string; kind: "life"; people: Name[] }
  | { id: string; kind: "meeting"; place: string | null; relation: "teacher" | "student"; people: Name[] }
  | { id: string; kind: "shared"; place: string; people: Name[] }
  | { id: string; kind: "generation"; from: number; to: number; people: Name[] };

/** Everything earned in one life so far, the smallest first. */
export function earned(journey: Journey, progress: Progress): Reward[] {
  const { stops } = journey, { parts, share } = picture(journey, progress), out: Reward[] = [];
  const met = new Set(progress.met), people = everyoneIn(journey), self = named(journey);
  for (const place of new Set(stops.map((s) => s.place))) {
    const at = stops.flatMap((s, i) => (s.place === place ? [i] : [])), there = people.filter((p) => at.includes(p.stop));
    if (!there.length || at.some((i) => i > progress.reached) || there.some((p) => !met.has(p.id))) continue;
    const whole = !parts.some((part) => part.key !== "memory" && part.open.some((o) => o.place === place));
    if (whole) out.push({ id: `town:${place}`, kind: "town", place, people: there.map(named) });
    else if (there.length > 1) out.push({ id: `company:${place}`, kind: "company", place, people: there.map(named) });
  }
  const teachers = people.filter((p) => p.relation === "teacher");
  if (teachers.length > 2 && teachers.every((p) => met.has(p.id))) out.push({ id: "teachers", kind: "teachers", people: teachers.map(named) });
  const memory = parts.find((p) => p.key === "memory");
  if (memory && memory.have === memory.all) out.push({ id: "recall", kind: "recall", people: [self] });
  if (stops.length > 1 && progress.reached >= stops.length - 1) {
    out.push({ id: "road", kind: "road", from: stops[0].place, to: stops[stops.length - 1].place, km: stops.reduce((sum, s) => sum + (s.leg?.km ?? 0), 0), stops: stops.length, people: [self] });
  }
  if (parts.length && share === 1) out.push({ id: "life", kind: "life", people: [self] });
  return out;
}

const fresh = (before: Reward[], after: Reward[]) => {
  const old = new Set(before.map((r) => r.id));
  return after.filter((r) => !old.has(r.id));
};

export const rewards = (before: Progress, after: Progress, journey: Journey): Reward[] => fresh(earned(journey, before), earned(journey, after));

/* Across lives. A life begun leaves a short note of itself, so the lives can be compared without loading them again. */

export interface Life extends Name {
  born: number | null;
  died: number;
  /** The last stop was reached. */
  whole: boolean;
  share: number;
  parts: { key: PartKey; have: number; all: number }[];
  first: string;
  places: string[];
  met: (Name & { place: string | null; relation: "teacher" | "student" })[];
}

export function lifeOf(journey: Journey, progress: Progress): Life {
  const { parts, share } = picture(journey, progress), met = new Set(progress.met), { stops } = journey;
  return {
    ...named(journey), born: journey.born, died: journey.died, whole: stops.length > 0 && progress.reached >= stops.length - 1, share,
    parts: parts.map(({ key, have, all }) => ({ key, have, all })), first: stops[0]?.place ?? "",
    places: [...new Set(stops.slice(0, progress.reached + 1).map((s) => s.place))],
    met: everyoneIn(journey).filter((p) => met.has(p.id)).map((p) => ({ ...named(p), relation: p.relation, place: p.placeStated ? stops[p.stop].place : null })),
  };
}

/** A note read back from storage, or null when it is not one. */
export function toLife(raw: unknown): Life | null {
  const l = raw as Life | null;
  return l && typeof l === "object" && isText(l.id) && isText(l.ar) && isText(l.en) && Number.isFinite(l.died) && Number.isFinite(l.share) && isText(l.first)
    && Array.isArray(l.parts) && Array.isArray(l.places) && Array.isArray(l.met) ? l : null;
}

/** People known in one town before it is worth saying, and lives that make a generation. */
const SEVERAL = 3;

/** What two or more lives show together. */
export function across(lives: Life[]): Reward[] {
  const out: Reward[] = [];
  const pairs = new Set<string>();
  for (const life of lives) for (const p of life.met) {
    const other = lives.find((l) => l.id === p.id && l.id !== life.id && l.whole);
    const pair = [life.id, p.id].sort().join("+");
    if (!other || pairs.has(pair)) continue;
    pairs.add(pair);
    out.push({ id: `meeting:${pair}`, kind: "meeting", place: p.place, relation: p.relation, people: [named(life), named(p)] });
  }
  const towns = new Map<string, Map<string, Name>>(), from = new Map<string, Set<string>>();
  for (const life of lives) {
    const add = (place: string, who: Name) => {
      if (!towns.has(place)) { towns.set(place, new Map()); from.set(place, new Set()); }
      towns.get(place)!.set(who.id, named(who)); from.get(place)!.add(life.id);
    };
    for (const place of life.places) add(place, life);
    for (const p of life.met) if (p.place) add(p.place, p);
  }
  for (const [place, who] of towns) if (who.size >= SEVERAL && from.get(place)!.size > 1) out.push({ id: `shared:${place}`, kind: "shared", place, people: [...who.values()] });
  // Only recorded births count here: an assumed one would make up a meeting of lives.
  const dated = lives.filter((l): l is Life & { born: number } => l.whole && l.born !== null).sort((a, b) => a.born - b.born || a.id.localeCompare(b.id));
  const sets = dated.map((l) => dated.filter((o) => (o.born < l.born || (o.born === l.born && o.id.localeCompare(l.id) <= 0)) && o.died >= l.born));
  sets.forEach((set, i) => {
    if (set.length < SEVERAL || sets.some((o, j) => j > i && set.every((l) => o.includes(l)))) return;
    out.push({ id: `generation:${dated[i].id}`, kind: "generation", from: dated[i].born, to: Math.min(...set.map((l) => l.died)), people: set.map(named) });
  });
  return out;
}

export const rewardsAcross = (before: Life[], after: Life[]): Reward[] => fresh(across(before), across(after));
