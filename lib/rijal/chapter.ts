import raw from "./chapter.json";
import type { Both, Journey, Look, World } from "./journey";

/**
 * A chapter: a chain of teachers and students, rebuilt link by link. It is
 * never the chain of one hadith. Everything in chapter.json stands in a printed
 * book that is named beside it; nothing in it comes from the narrator data.
 */

export interface Life extends Both { id: string; born: number | null; died: number }
/** The Arabic is the source's; the English is ours. */
export interface Quoted extends Both { from: Both }
export interface Clue { id: string; proof?: boolean; text: Both; quotes: Quoted[]; why: Both }
export interface Known { what: string; /** Null where the books are silent. */ text: Both | null }
export interface Link { younger: string; older: string; stop: number; sealAt: number; scene: Both; among: string[]; clues: Clue[]; known: Known[] }
export interface Voice { id: string; side: string; who: Both; text: Both; quote: Quoted }
export interface Choice { id: string; right?: boolean; why: Both }
interface Last {
  younger: string; older: string; through: string; stop: number; sealAt: number; scene: Both; voices: Voice[];
  verdicts: (Choice & { text: Both })[];
  passage: { text: Both; quote: Quoted; among: (Choice & Both)[]; seal: Quoted; sealText: Both };
}
interface Chapter { people: Record<string, Life>; stops: { place: string; look: Look; year: number }[]; links: Link[]; last: Last }

export const chapter = raw as Chapter;
export const LINKS = chapter.links.length + 1;

/** From the youngest to the eldest. */
export const CHAIN = [...chapter.links.map((l) => l.younger), chapter.last.younger, chapter.last.through, chapter.last.older];

/** Years both were alive, or below zero the years between them. */
export function overlap(younger: Life, older: Life): number {
  const start = Math.max(younger.born ?? -Infinity, older.born ?? -Infinity);
  return Math.min(younger.died, older.died) - start;
}

export type Phase = "who" | "proof" | "sealed" | "voices" | "passage";
/** `at` is the link: -1 before the start, LINKS when the chain is whole. */
export interface Case { at: number; phase: Phase; begun: boolean }
export const OPENING: Case = { at: -1, phase: "who", begun: false };

export function toCase(saved: unknown): Case {
  const from = (saved && typeof saved === "object" ? saved : {}) as Partial<Case>, { at } = from;
  if (!Number.isInteger(at) || at! < 0 || at! > LINKS) return OPENING;
  const allowed: Phase[] = at! < LINKS - 1 ? ["who", "proof", "sealed"] : ["voices", "passage", "sealed"];
  return { at: at!, phase: allowed.includes(from.phase!) ? from.phase! : allowed[0], begun: true };
}

/** How many of the chain are proven: the first is given, and a name that only might be right does not count. */
export const knownOf = ({ at, phase }: Case): number =>
  at < 0 ? 1 : at >= LINKS ? CHAIN.length : at === LINKS - 1 ? (phase === "sealed" ? CHAIN.length : at + 1) : at + (phase === "sealed" ? 2 : 1);

/** The places of the chapter in the shape the land is drawn from. Null when this world does not have them. */
export function landOf(world: World): { journey: Journey; world: World; years: number[] } | null {
  const there = new Set(world.places.map((p) => p.id)), { stops } = chapter, first = chapter.people[CHAIN[0]];
  if (!stops.every((s) => there.has(s.place))) return null;
  return {
    world, years: stops.map((s) => s.year),
    journey: { ...first, about: { ar: null, en: null }, stops: stops.map((s) => ({ place: s.place, look: s.look, year: null, title: null, text: null, quotes: [], people: [], leg: null })) },
  };
}
