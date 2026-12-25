import { normalizeArabicForSearch } from "@/lib/search/arabicNormalize";

const SEPARATORS = /[\s،,؛;.:()[\]«»"'“”/\\-]+/;

/** Spellings of one word that change with its grammatical case or place in a name. */
const FOLDS: Record<string, string> = { "ابن": "بن", "ابي": "ابو", "ابا": "ابو" };

/** The words of a name as search compares them. For searching only, never for identity. */
export function nameTokens(value: string): string[] {
  return normalizeArabicForSearch(value)
    // Honorific signs (ؓ ؒ) follow many names, and pasted text carries direction marks.
    .replace(/[\p{M}\p{Cf}]/gu, "")
    .toLowerCase()
    .split(SEPARATORS)
    .filter(Boolean)
    .map((token) => FOLDS[token] ?? token);
}

export function nameKey(value: string): string {
  return nameTokens(value).join(" ");
}

/** Code-unit order: the same on every machine, unlike localeCompare. */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A name after a preposition or a noun: أبو becomes أبي. */
export const ofName = (name: string) => name.replace(/^أبو(?= )/, "أبي");
/** A name as the object of a verb: أبو becomes أبا. */
export const toName = (name: string) => name.replace(/^أبو(?= )/, "أبا");
