/**
 * scripts/seed-corpus.ts
 *
 * Fills the `ayahs` table in Supabase with the text of every verse from the
 * Quran.com API. The words, their parts and the topics come from the site's own
 * files: scripts/load-search-index.ts writes those, and needs the verses first.
 *
 *   npm run db:seed
 *
 * Safe to repeat: rows are replaced by primary key.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
 */

import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

// ── config ────────────────────────────────────────────────────────────────────

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!SUPABASE_URL || !SERVICE_KEY) {
    console.error("❌  Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
}

const API_BASE = "https://api.quran.com/api/v4";
const UPSERT_CHUNK = 500;    // rows per Supabase upsert call
const DELAY_MS     = 120;    // between API requests to avoid rate-limits

// ── Supabase client (service-role, bypasses RLS) ──────────────────────────────

const supabase = createClient<Database>(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false },
});

// ── Quran.com API helpers ─────────────────────────────────────────────────────

async function apiGet<T>(path: string): Promise<T> {
    const res = await fetch(`${API_BASE}${path}`);
    if (!res.ok) throw new Error(`API ${path} → ${res.status} ${res.statusText}`);
    return res.json() as Promise<T>;
}

interface QChapter { id: number; name_simple: string; verses_count: number; }
interface QVerse  {
    verse_number: number; verse_key: string;
    text_uthmani?: string; text_imlaei_simple?: string; text_simple?: string;
}

async function fetchChapters(): Promise<QChapter[]> {
    const data = await apiGet<{ chapters: QChapter[] }>("/chapters?language=en");
    return data.chapters;
}

async function fetchAllVerses(chapterId: number): Promise<QVerse[]> {
    const all: QVerse[] = [];
    let page = 1;
    while (true) {
        const data = await apiGet<{ verses: QVerse[]; pagination: { next_page: number | null } }>(
            `/verses/by_chapter/${chapterId}?per_page=50&page=${page}` +
            `&fields=${["text_uthmani", "text_imlaei_simple", "text_simple"].join(",")}`
        );
        all.push(...data.verses);
        if (!data.pagination.next_page) break;
        page = data.pagination.next_page;
    }
    return all;
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
    console.log("🌿  Corpus seeding started\n");

    console.log("\n📡  Fetching chapter list from Quran.com …");
    const chapters = await fetchChapters();
    console.log(`   ✓  ${chapters.length} chapters\n`);

    let totalAyahs  = 0;

    for (const chapter of chapters) {
        process.stdout.write(`   Surah ${String(chapter.id).padStart(3)} ${chapter.name_simple.padEnd(20)} `);

        const verses = await fetchAllVerses(chapter.id);

        const ayahRows:  Database["public"]["Tables"]["ayahs"]["Insert"][] = [];

        for (const verse of verses) {
            ayahRows.push({
                id:           `${chapter.id}:${verse.verse_number}`,
                sura_id:      chapter.id,
                ayah_number:  verse.verse_number,
                text_uthmani: verse.text_uthmani ?? "",
                text_simple:  verse.text_imlaei_simple ?? verse.text_simple ?? null,
            });
        }

        // Upsert ayahs
        for (let i = 0; i < ayahRows.length; i += UPSERT_CHUNK) {
            const { error } = await supabase.from("ayahs").upsert(
                ayahRows.slice(i, i + UPSERT_CHUNK),
                { onConflict: "id" }
            );
            if (error) { console.error("\nAyah upsert error:", error); process.exit(1); }
        }

        process.stdout.write(`${ayahRows.length} ayahs\n`);
        totalAyahs  += ayahRows.length;

        if (chapter.id < chapters.length) await new Promise(r => setTimeout(r, DELAY_MS));
    }

    console.log(`\n✅  Done!  ${totalAyahs.toLocaleString()} ayahs`);
}

main().catch(err => { console.error(err); process.exit(1); });
