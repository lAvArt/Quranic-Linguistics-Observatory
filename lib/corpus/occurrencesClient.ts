/**
 * Client for /api/corpus/occurrences — the first N ayahs that contain a root or
 * lemma, for the home search result's verse carousel. Best-effort: the count
 * card stands on its own, so a failure is reported as `null` rather than
 * thrown. It is never reported as an empty list — "no ayahs" would be a claim
 * about the text, made because a server did not answer.
 */

export interface OccurrenceAyah {
  sura: number;
  ayah: number;
  /** Uthmani ayah text. */
  text: string;
  /** 1-indexed word positions of the searched word in this ayah (for highlight). */
  positions: number[];
}

/** Long enough for a cold server, short enough that the reader is still there.
 *  With its database unreachable the route was seen to hold on for 48 seconds. */
const TIMEOUT_MS = 8_000;

async function get(params: URLSearchParams, signal?: AbortSignal): Promise<OccurrenceAyah[] | null> {
  // One controller for both reasons to stop. AbortSignal.any would say this
  // directly, but it is missing from Safari before 17.4.
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, TIMEOUT_MS);
  try {
    const res = await fetch(`/api/corpus/occurrences?${params.toString()}`, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as { ayahs?: OccurrenceAyah[] };
    return data.ayahs ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

/** The ayahs, an empty list when there are none, or null when the lookup failed. */
export async function fetchOccurrences(
  kind: "root" | "lemma",
  term: string,
  limit = 10,
  signal?: AbortSignal,
): Promise<OccurrenceAyah[] | null> {
  return get(new URLSearchParams({ kind, term, limit: String(limit) }), signal);
}

/** Fetch specific occurrences by ref (compound names). refs = [sura,ayah,wordStart,len][]. */
export async function fetchOccurrencesByRefs(
  refs: [number, number, number, number][],
  limit = 10,
  signal?: AbortSignal,
): Promise<OccurrenceAyah[] | null> {
  if (!refs.length) return [];
  const refsParam = refs.map((r) => r.join(":")).join(",");
  return get(new URLSearchParams({ refs: refsParam, limit: String(limit) }), signal);
}
