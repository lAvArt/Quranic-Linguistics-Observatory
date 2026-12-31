import { differencesEnabled, readDifferences } from "@/lib/lexicon/differences";

/** GET /api/lexicon/differences/<root>: how the root's words differ from near-synonyms. Off on the public site. */
export async function GET(_request: Request, { params }: { params: Promise<{ root: string }> }) {
    const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
    const found = differencesEnabled() ? await readDifferences((await params).root) : null;
    return found ? Response.json(found, { headers }) : Response.json({ error: "Not found" }, { status: 404, headers });
}
