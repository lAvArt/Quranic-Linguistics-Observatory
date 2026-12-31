import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * What al-ʿAskarī's الفروق اللغوية says about the words of a root: how each differs
 * from its near-synonyms. Read from the scan by tools/lexicon (docs/DATA_SOURCES.md).
 *
 * The edition is in copyright and its use is not settled, so the text stays on the
 * machine it was made on: production is off without exception, a build elsewhere
 * needs NEXT_PUBLIC_LEXICON_LOCAL=1, and next.config.ts keeps the files out of builds.
 */
export function differencesEnabled(env: Record<string, string | undefined> = process.env): boolean {
    if (env.VERCEL_ENV === "production") return false;
    return env.NODE_ENV !== "production" || env.NEXT_PUBLIC_LEXICON_LOCAL === "1";
}

export interface DifferenceTerm {
    word: string;
    /** The root as the corpus writes it, when the Quran has it. */
    root: string | null;
    sense: string | null;
    /** Who says so, when the author only reports it. */
    saidBy: string | null;
}

export interface Difference {
    id: string;
    page: number;
    heading: string;
    /** The statement of the difference, in the book's own words. */
    difference: string[];
    text: string;
    terms: DifferenceTerm[];
}

interface Entry {
    id: string;
    page: number;
    heading: string;
    text: string;
    difference: string[];
    terms: { word: string; root: string | null; sense: string | null; said_by: string | null; quran_count: number | null }[];
}

/** The corpus writes every hamza of a root as a plain alif. */
const siteRoot = (root: string) => root.replace(/[ءأإآؤئ]/g, "ا");

const LOCAL = ".lexicon-cache/furuq";
const loaded = new Map<string, Promise<{ entries: Map<string, Entry>; byRoot: Record<string, string[]> } | null>>();

async function open(folder: string) {
    const read = (file: string) => fs.readFile(path.join(/* turbopackIgnore: true */ process.cwd(), folder, file), "utf8");
    try {
        const [lines, byRoot] = await Promise.all([read("furuq.jsonl"), read("furuq-by-root.json")]);
        const entries = lines.split("\n").filter(Boolean).map((line) => JSON.parse(line) as Entry);
        return { entries: new Map(entries.map((entry) => [entry.id, entry])), byRoot: JSON.parse(byRoot) as Record<string, string[]> };
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
    }
}

/** Null when the book is not on this machine; empty when it says nothing about the root. */
export async function readDifferences(root: string, folder = LOCAL): Promise<Difference[] | null> {
    let book = loaded.get(folder);
    if (!book) {
        book = open(folder);
        loaded.set(folder, book);
        // Not kept when missing or broken: the files may be made while the server runs.
        book.then((found) => found ?? loaded.delete(folder), () => loaded.delete(folder));
    }
    const found = await book;
    if (!found) return null;
    const key = siteRoot(root);
    const ids = Object.hasOwn(found.byRoot, key) ? found.byRoot[key] : [];
    const entries = ids.flatMap((id) => found.entries.get(id) ?? []);
    // Entries that say what this root's word means come before those that only mention it.
    const says = (entry: Entry) => entry.difference.length > 0 && entry.terms.some((term) => term.sense && term.root && siteRoot(term.root) === key);
    return entries.sort((a, b) => Number(says(b)) - Number(says(a))).map((entry) => ({
        id: entry.id, page: entry.page, heading: entry.heading, difference: entry.difference, text: entry.text,
        terms: entry.terms.map((term) => ({
            word: term.word, root: term.root && term.quran_count ? siteRoot(term.root) : null, sense: term.sense, saidBy: term.said_by,
        })),
    }));
}
