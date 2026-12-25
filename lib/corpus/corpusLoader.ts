/**
 * Corpus loader: the word tokens every view works on, plus single ayah records.
 *
 * Tokens come from one static file (see corpusStatic.ts). Ayah records with the
 * Quran.com spelling are fetched one at a time and kept in IndexedDB.
 */

import { quranApi } from '@/lib/api/quranApi';
import { corpusCache } from '@/lib/cache/corpusCache';
import { loadStaticCorpus } from '@/lib/corpus/corpusStatic';
import { SAMPLE_MORPHOLOGY_DATA } from '@/lib/corpus/morphologyData';
import type { CorpusToken, AyahRecord } from '@/lib/schema/types';

export interface LoadingProgress {
    currentSura: number;
    totalSuras: number;
    currentTokens: number;
    totalTokens: number;
    status: 'idle' | 'loading' | 'caching' | 'complete' | 'error';
    message: string;
}

export type ProgressCallback = (progress: LoadingProgress) => void;

export interface CorpusBatchMeta {
    /** Surah IDs fully represented in `tokensSoFar`, ascending, cumulative since this load started. */
    completedSurahs: number[];
    /** True on the final call — its token array is the complete, final result (same array `loadFullCorpus` itself resolves with). */
    done: boolean;
}

/**
 * Called as whole surahs become available. The corpus now arrives in one piece,
 * so it fires once, with everything and `done: true`.
 */
export type BatchCallback = (tokensSoFar: CorpusToken[], meta: CorpusBatchMeta) => void;

const SURAH_COUNT = 114;
let cachePolicyInFlight: Promise<void> | null = null;

/**
 * Stored ayahs are dropped when CORPUS_CACHE_POLICY_VERSION changes, never by
 * age: the text is fixed, so a visitor downloads an ayah once.
 */
async function ensureQuranComCachePolicy(): Promise<void> {
    if (!cachePolicyInFlight) {
        cachePolicyInFlight = (async () => {
            await corpusCache.ensureCachePolicyVersion();
        })().catch((error) => {
            cachePolicyInFlight = null;
            throw error;
        }).finally(() => {
            cachePolicyInFlight = null;
        });
    }

    await cachePolicyInFlight;
}

/**
 * All 77,429 words of the Quran, in mushaf order. Rejects when the file cannot
 * be loaded in full; it never resolves with part of the corpus. Calling again
 * after a failure tries again.
 */
export async function loadFullCorpus(onProgress?: ProgressCallback, onBatch?: BatchCallback): Promise<CorpusToken[]> {
    const report = (status: LoadingProgress['status'], tokens: number, message: string) =>
        onProgress?.({
            currentSura: tokens > 0 ? SURAH_COUNT : 0,
            totalSuras: SURAH_COUNT,
            currentTokens: tokens,
            totalTokens: tokens,
            status,
            message,
        });

    report('loading', 0, 'Loading the corpus...');
    try {
        const tokens = await loadStaticCorpus();
        onBatch?.(tokens, { completedSurahs: Array.from({ length: SURAH_COUNT }, (_, i) => i + 1), done: true });
        report('complete', tokens.length, `Loaded ${tokens.length.toLocaleString()} tokens`);
        return tokens;
    } catch (error) {
        report('error', 0, error instanceof Error ? error.message : 'Failed to load corpus');
        throw error;
    }
}

/** One surah's words, or an empty list when the corpus could not be loaded. */
export async function loadSurahContext(suraId: number): Promise<CorpusToken[]> {
    try {
        return (await loadStaticCorpus()).filter((token) => token.sura === suraId);
    } catch (err) {
        console.warn('[CorpusLoader] Loading surah %o failed:', suraId, err);
        return [];
    }
}

/** The words of the given surahs, in the order asked for. Rejects like loadFullCorpus. */
export async function loadSurahs(
    suraIds: number[],
    onProgress?: ProgressCallback
): Promise<CorpusToken[]> {
    const corpus = await loadStaticCorpus();
    const tokens = suraIds.flatMap((suraId) => corpus.filter((token) => token.sura === suraId));
    onProgress?.({
        currentSura: suraIds.length,
        totalSuras: suraIds.length,
        currentTokens: tokens.length,
        totalTokens: tokens.length,
        status: 'complete',
        message: `Loaded ${tokens.length.toLocaleString()} tokens`,
    });
    return tokens;
}

/**
 * Get full ayah record from cache
 */
export async function getAyah(sura: number, ayah: number): Promise<AyahRecord | null> {
    const id = `${sura}:${ayah}`;
    try {
        await ensureQuranComCachePolicy();
        const record = (await corpusCache.getVerse(id)) as AyahRecord | null;
        const cachedText = record?.textSimple?.trim() || record?.textUthmani?.trim();
        if (record && cachedText) {
            return record;
        }
    } catch (err) {
        console.warn(`[CorpusLoader] Failed to fetch ayah ${id}`, err);
    }

    try {
        const verse = await quranApi.getVerse(id);
        const fetchedRecord: AyahRecord = {
            id,
            suraId: sura,
            ayahNumber: ayah,
            textUthmani: verse.text_uthmani || verse.text_uthmani_simple || verse.text_imlaei || verse.text_imlaei_simple || verse.text_simple || "",
            textSimple: verse.text_imlaei_simple || verse.text_imlaei || verse.text_simple || undefined,
            tokenIds: verse.words
                ? verse.words
                    .filter((word) => word.char_type_name === 'word')
                    .map((word) => `${sura}:${ayah}:${word.position}`)
                : [],
        };

        try {
            await corpusCache.storeVerses([fetchedRecord]);
        } catch (cacheErr) {
            console.warn(`[CorpusLoader] Failed to cache ayah ${id}`, cacheErr);
        }

        return fetchedRecord;
    } catch (err) {
        console.warn(`[CorpusLoader] Failed to fetch ayah ${id} from API`, err);
        return null;
    }
}
export function getSampleData(): CorpusToken[] {
    return [...SAMPLE_MORPHOLOGY_DATA];
}

/**
 * Clear all cached data
 */
export async function clearCache(): Promise<void> {
    await corpusCache.clearAll();
}
