import type { CorpusToken } from "@/lib/schema/types";
import {
    calculateRootFrequencies,
    getCollocations,
    type CollocationOptions,
    type CollocationResult,
    type CollocationTerm,
    type RootFrequencyData,
} from "@/lib/search/collocation";

/**
 * The counts behind the "words near a root" drawing, without the long pause.
 *
 * Both functions give exactly what their lib/search counterparts give (the unit
 * tests compare them); they only skip work. The corpus arrives in reading
 * order, so an ayah is counted for a root when it differs from the last ayah
 * that root was seen in — no set of ayah names per root. And a question about
 * shared ayahs only has to read the ayahs that hold the root.
 */

const DIACRITICS = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL = /\u0640/g;
const WEAK_FINAL = /[اىيو]$/;

/** The same root written with any weak last letter; mirrors lib/search/collocation. */
function rootFamily(value: string): string {
    return value.normalize("NFKC").replace(TATWEEL, "").replace(DIACRITICS, "").trim().replace(WEAK_FINAL, "ى");
}

interface Tally {
    words: number;
    ayahs: number;
    surahs: number;
    lastAyah: number;
    lastSurah: number;
}

function tally(into: Map<string, Tally>, key: string, ayah: number, surah: number) {
    let entry = into.get(key);
    if (!entry) into.set(key, (entry = { words: 0, ayahs: 0, surahs: 0, lastAyah: -1, lastSurah: -1 }));
    entry.words++;
    if (entry.lastAyah !== ayah) {
        entry.lastAyah = ayah;
        entry.ayahs++;
    }
    if (entry.lastSurah !== surah) {
        entry.lastSurah = surah;
        entry.surahs++;
    }
}

function column(from: Map<string, Tally>, field: "words" | "ayahs" | "surahs"): Map<string, number> {
    const out = new Map<string, number>();
    for (const [key, entry] of from) out.set(key, entry[field]);
    return out;
}

export function corpusFrequencies(tokens: CorpusToken[]): RootFrequencyData {
    const roots = new Map<string, Tally>();
    const lemmas = new Map<string, Tally>();
    let ayahs = 0;
    let surahs = 0;
    let lastAyah = -1;
    let lastSurah = -1;

    for (const token of tokens) {
        const ayah = token.sura * 1000 + token.ayah;
        // Out of reading order: the shortcut does not hold.
        if (ayah < lastAyah) return calculateRootFrequencies(tokens);
        if (ayah !== lastAyah) ayahs++;
        if (token.sura !== lastSurah) surahs++;
        lastAyah = ayah;
        lastSurah = token.sura;
        if (token.root) tally(roots, token.root, ayah, token.sura);
        if (token.lemma) tally(lemmas, token.lemma, ayah, token.sura);
    }

    return {
        totalTokens: tokens.length,
        totalAyahs: ayahs,
        totalSurahs: surahs,
        rootFrequencies: column(roots, "words"),
        rootAyahFrequencies: column(roots, "ayahs"),
        rootSurahFrequencies: column(roots, "surahs"),
        lemmaFrequencies: column(lemmas, "words"),
        lemmaAyahFrequencies: column(lemmas, "ayahs"),
        lemmaSurahFrequencies: column(lemmas, "surahs"),
    };
}

/** The words of every ayah that holds the root, in reading order. */
export function ayahsWithRoot(tokens: CorpusToken[], root: string): CorpusToken[] {
    const wanted = rootFamily(root);
    const verdicts = new Map<string, boolean>();
    const kept: CorpusToken[] = [];
    let start = 0;
    let holds = false;
    for (let i = 0; i <= tokens.length; i++) {
        const token = tokens[i];
        const first = tokens[start];
        if (!token || token.sura !== first.sura || token.ayah !== first.ayah) {
            if (holds) for (let j = start; j < i; j++) kept.push(tokens[j]);
            if (!token) break;
            start = i;
            holds = false;
        }
        if (holds || !token.root) continue;
        let verdict = verdicts.get(token.root);
        if (verdict === undefined) verdicts.set(token.root, (verdict = rootFamily(token.root) === wanted));
        holds = verdict;
    }
    return kept;
}

export function findCollocates(
    term: CollocationTerm,
    tokens: CorpusToken[],
    frequencies: RootFrequencyData,
    options: CollocationOptions
): CollocationResult[] {
    const narrow = term.kind === "root" && options.windowType === "ayah" && !options.anchorRefs?.length;
    return getCollocations(term, narrow ? ayahsWithRoot(tokens, term.value) : tokens, frequencies, options);
}
