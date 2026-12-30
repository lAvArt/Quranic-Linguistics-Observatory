import {
  lookupRoot,
  rootPrefixMatches,
  type RootStat,
  type RootStatsIndex,
} from "@/lib/corpus/rootStatsClient";
import {
  lookupName,
  namePrefixMatches,
  type NameStat,
  type NameStatsIndex,
} from "@/lib/corpus/nameStatsClient";
import { lookupFormRoot, type FormIndex } from "@/lib/corpus/formIndexClient";
import { lookupLemma, type LemmaFormStats } from "@/lib/corpus/lemmaFormStatsClient";
import { normalizeArabicForSearch } from "@/lib/search/arabicNormalize";

/** A home search hit is either a root or a root-less name/word. */
export type HomeHit = RootStat | NameStat;

/** NameStat carries a `kind`; RootStat does not — the structural discriminator. */
export function isNameHit(hit: HomeHit): hit is NameStat {
  return "kind" in hit;
}

export interface HomeIndexes {
  roots: RootStatsIndex;
  names: NameStatsIndex;
  /** The remaining two arrive later; ranking works without them. */
  forms: FormIndex | null;
  drill: LemmaFormStats | null;
}

/**
 * All plausible matches for the query — root(s) AND name(s) — so a shared
 * prefix (e.g. اسم → root سمو + name إسماعيل, عمر → root عمر + name عمران)
 * doesn't silently occlude one behind the other. Ranked: exact match first,
 * then by occurrence count. When more than one survives, the UI shows a
 * chooser instead of guessing.
 */
export function rankHomeHits(query: string, { roots, names, forms, drill }: HomeIndexes): HomeHit[] {
  const q = query.trim();
  if (!q) return [];
  const out: HomeHit[] = [];
  const seen = new Set<string>();
  // Hits that answer the query DIRECTLY, recorded at push time rather than
  // re-derived below: a hit's own key can't tell you it was exact. رحم reached
  // from "الرحمن" through the form index IS the answer the user typed, yet its
  // bare form doesn't equal the query — so key comparison would rank it level
  // with a loose prefix guess and let a commoner root outrank it on frequency.
  const direct = new Set<string>();
  const hitKey = (h: HomeHit) => (isNameHit(h) ? `n:${h.key}` : `r:${h.bare}`);
  const push = (hit: HomeHit | null | undefined, isDirect = false) => {
    if (!hit) return;
    const key = hitKey(hit);
    if (seen.has(key)) return;
    seen.add(key);
    if (isDirect) direct.add(key);
    out.push(hit);
  };
  const pushRoot = (bare?: string | null, isDirect = false) =>
    push(bare ? roots.roots[bare] : null, isDirect);

  // Multi-word queries are phrases / compound names; a sub-word's root would
  // just be noise, so only match names (compounds) for them.
  const multiWord = /\s/.test(q);

  // Exact / direct matches.
  push(lookupName(names, q), true);
  if (!multiWord) {
    pushRoot(lookupRoot(roots, q)?.bare, true);
    // Inflected surface word → its root (اسم → سمو, الرحمن → رحم).
    if (forms) pushRoot(lookupFormRoot(forms, q), true);
    // A LEMMA the corpus never writes bare. form-index maps only surface
    // forms, so a dictionary word that occurs solely inflected had no way
    // in: يصف is the lemma of يصفون/تصف (13×) but appears nowhere on its
    // own, and مسلم (39×) only ever as مسلمين/مسلمون. The result card
    // *displays* these — type يَصِفُ back and, before this, the search went
    // blank on a word it had just shown you. 667 of 4,363 lemmas were
    // unreachable this way; see scripts/audit-lemma-search.ts.
    if (drill) pushRoot(lookupLemma(drill, q)?.r, true);
  }
  // Same-prefix alternatives (partial typing).
  for (const e of namePrefixMatches(names, q)) push(e);
  if (!multiWord) for (const r of rootPrefixMatches(roots, q)) push(r);

  // Three tiers, because suggestions now start at the first keystroke and a
  // one-letter query drags in the most common roots in the Qurʾān — without
  // this ordering they bury the word actually typed:
  //   0. the query IS this entry's key (رحم typed, رحم found)
  //   1. resolved from the query (الرحمن → رحم, موس → موسى) — exact in intent,
  //      but its key differs, so key comparison alone would miss it
  //   2. same-prefix suggestions, by frequency
  const qn = normalizeArabicForSearch(q);
  const rank = (h: HomeHit) => {
    const key = isNameHit(h) ? h.key : normalizeArabicForSearch(h.bare);
    if (key === qn) return 0;
    return direct.has(hitKey(h)) ? 1 : 2;
  };
  out.sort((a, b) => rank(a) - rank(b) || b.count - a.count);
  return out.slice(0, 8);
}
