import { NextRequest, NextResponse } from "next/server";
import { getServerCorpus, normalizeTerm } from "@/lib/corpus/corpusServer";

/**
 * GET /api/corpus/occurrences?kind=root|lemma&term=<arabic>&limit=10
 *
 * Returns the FIRST `limit` distinct ayahs (sūrah order) that contain the given
 * root or lemma, each with its Uthmani text and the 1-indexed WORD POSITIONS
 * that matched. Powers the home search result's verse carousel; the total
 * occurrence count comes from the precomputed stats.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const limit = Math.min(Math.max(Number(searchParams.get("limit") ?? "10") || 10, 1), 20);

  // Explicit-refs mode: `?refs=sura:ayah:wordStart:len,…` — used by multi-word
  // compound names, which have no single root/lemma to query the corpus by. The
  // build precomputes the occurrence refs; here we just add the ayah texts and
  // expand each span into positions.
  const refsParam = searchParams.get("refs");
  if (refsParam) {
    try {
      const refs = refsParam
        .split(",")
        .map((r) => r.split(":").map(Number))
        .filter((p) => p.length === 4 && p.every((n) => Number.isFinite(n)))
        .slice(0, limit);
      if (refs.length === 0) return NextResponse.json({ ayahs: [] });
      const corpus = await getServerCorpus();
      const ayahs = refs.map(([sura, ayah, word, len]) => ({
        sura,
        ayah,
        text: corpus.ayahText(sura, ayah),
        // No ayah has more than 128 words, so a longer span is not a real ref.
        positions: Array.from({ length: Math.min(Math.max(1, len), 128) }, (_, i) => word + i),
      }));
      return NextResponse.json({ ayahs });
    } catch (err) {
      console.error("[/api/corpus/occurrences refs]", err);
      return NextResponse.json({ error: "Lookup failed" }, { status: 500 });
    }
  }

  const kind = searchParams.get("kind") === "lemma" ? "lemma" : "root";
  const term = searchParams.get("term")?.trim();

  if (!term) {
    return NextResponse.json({ error: "term or refs param is required" }, { status: 400 });
  }
  if (!normalizeTerm(term)) return NextResponse.json({ ayahs: [] });

  try {
    const corpus = await getServerCorpus();
    const tokens = kind === "lemma" ? corpus.byLemma(term) : corpus.byRoot(term);

    const ayahs: { sura: number; ayah: number; text: string; positions: number[] }[] = [];
    for (const { sura, ayah, position } of tokens) {
      const last = ayahs[ayahs.length - 1];
      if (last?.sura === sura && last.ayah === ayah) {
        last.positions.push(position);
        continue;
      }
      if (ayahs.length >= limit) break;
      ayahs.push({ sura, ayah, text: corpus.ayahText(sura, ayah), positions: [position] });
    }

    return NextResponse.json({ ayahs });
  } catch (err) {
    console.error("[/api/corpus/occurrences]", err);
    return NextResponse.json({ error: "Lookup failed" }, { status: 500 });
  }
}
