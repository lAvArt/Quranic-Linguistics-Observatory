import { NextRequest, NextResponse } from "next/server";
import { getServerCorpus, normalizeTerm } from "@/lib/corpus/corpusServer";

/**
 * GET /api/corpus/cooccurrence?xkind=root|lemma&x=…&y=…&limit=10
 *
 * Ayahs where X and Y stand together — the home page's correlation search.
 *
 * Exists because the home page deliberately has no corpus in memory, and the
 * offline indexes cannot answer a pair: lemma-form-stats caps refs at 10 per
 * entry, so intersecting ref lists breaks for any word with more than ten
 * occurrences (إنسان alone has 71).
 *
 * X arrives pre-resolved (the home result already knows its bare root or
 * corpus-spelled lemma). Y is a user-typed companion; it matches by lemma OR
 * root, so قنوط (a lemma) and يأس (a root) both work.
 */

interface TokenRow {
    sura: number;
    ayah: number;
    position: number;
}

export async function GET(request: NextRequest) {
    const { searchParams } = new URL(request.url);
    const xkind = searchParams.get("xkind") === "lemma" ? "lemma" : "root";
    const x = searchParams.get("x") ?? "";
    const y = searchParams.get("y") ?? "";
    // Alternate spelling of Y: the caller's own index may know the word by the
    // corpus spelling when the reader typed another, so both are matched.
    const yalt = searchParams.get("yalt") ?? "";
    const limit = Math.min(Math.max(Number(searchParams.get("limit") ?? "10") || 10, 1), 20);
    // ayah      — both words share the ayah (exact).
    // w5        — same ayah AND within ±5 word positions.
    // adjacent  — Y stands in the same ayah or the one before/after it. This is
    //             the إذ قال لأبيه pattern (speaker named in the previous ayah).
    const windowParam = searchParams.get("window");
    const window = windowParam === "w5" || windowParam === "adjacent" ? windowParam : "ayah";
    // Reach of the adjacent window, in ayahs each side (±1 by default, up to
    // ±10). The cap is interpretive, not computational: wider windows inflate
    // counts, and past ~10 ayahs "nearby" stops meaning anything.
    const span = Math.min(Math.max(Number(searchParams.get("span") ?? "1") || 1, 1), 10);

    if (!normalizeTerm(x) || !normalizeTerm(y)) {
        return NextResponse.json({ error: "x and y params are required" }, { status: 400 });
    }

    try {
        const corpus = await getServerCorpus();
        const xRows = xkind === "lemma" ? corpus.byLemma(x) : corpus.byRoot(x);

        const yPositions = new Map<string, Set<number>>();
        for (const term of new Set([y, yalt])) {
            for (const r of [...corpus.byLemma(term), ...corpus.byRoot(term)]) {
                const key = `${r.sura}:${r.ayah}`;
                const set = yPositions.get(key);
                if (set) set.add(r.position);
                else yPositions.set(key, new Set([r.position]));
            }
        }
        const matches = (r: TokenRow): boolean => {
            const key = `${r.sura}:${r.ayah}`;
            if (window === "w5") {
                const ps = yPositions.get(key);
                return !!ps && [...ps].some((py) => Math.abs(py - r.position) <= 5);
            }
            if (window === "adjacent") {
                if (yPositions.has(key)) return true;
                for (let k = 1; k <= span; k++) {
                    if (r.ayah - k >= 1 && yPositions.has(`${r.sura}:${r.ayah - k}`)) return true;
                    if (yPositions.has(`${r.sura}:${r.ayah + k}`)) return true;
                }
                return false;
            }
            return yPositions.has(key);
        };
        const seen = new Set<string>();
        // One entry per co-occurrence ayah, carrying X's first position in it
        // (the carousel deep-links that word; highlighting is content-based).
        const shared: { sura: number; ayah: number; word: number }[] = [];
        // X's token count inside the shared ayahs — the pair card reuses the
        // regular result card, whose headline number means OCCURRENCES, so the
        // subset must be counted in the same unit or the card would silently
        // change what its own biggest number means.
        let xOccurrences = 0;
        for (const r of xRows) {
            const key = `${r.sura}:${r.ayah}`;
            if (!matches(r)) continue;
            xOccurrences += 1;
            if (seen.has(key)) continue;
            seen.add(key);
            shared.push({ sura: r.sura, ayah: r.ayah, word: r.position });
        }
        shared.sort((a, b) => a.sura - b.sura || a.ayah - b.ayah);

        // The rest of the card's furniture, in the exact shapes RootStat uses:
        // per-sūrah histogram, top-sūrah chips [suraId, count, firstAyah], and
        // the first shared occurrence.
        const hist = new Array<number>(114).fill(0);
        const firstAyahInSura = new Map<number, number>();
        for (const r of shared) {
            hist[r.sura - 1] += 1;
            if (!firstAyahInSura.has(r.sura)) firstAyahInSura.set(r.sura, r.ayah);
        }
        const top = [...firstAyahInSura.keys()]
            .map((su) => [su, hist[su - 1], firstAyahInSura.get(su)!] as [number, number, number])
            .sort((a, b) => b[1] - a[1] || a[0] - b[0])
            .slice(0, 5);
        const surahs = firstAyahInSura.size;
        const first = shared.length ? { sura: shared[0].sura, ayah: shared[0].ayah } : null;

        const ayahs = shared.slice(0, limit).map((r) => ({ ...r, text: corpus.ayahText(r.sura, r.ayah) }));

        return NextResponse.json({ count: shared.length, xOccurrences, surahs, first, top, hist, ayahs });
    } catch (err) {
        console.error("[/api/corpus/cooccurrence]", err);
        return NextResponse.json({ error: "Lookup failed" }, { status: 500 });
    }
}
