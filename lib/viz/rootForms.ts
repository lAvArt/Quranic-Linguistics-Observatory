import type { RootWordFlow } from "@/lib/schema/types";

export interface RootForm {
  lemma: string;
  /** The form's words within the scope, in mushaf order. */
  tokenIds: string[];
}

/** The forms of one root, commonest first; `surah` narrows them to one surah. */
export function formsOfRoot(flows: readonly RootWordFlow[], root: string, surah: number | null = null): RootForm[] {
  const inScope = surah === null ? null : `${surah}:`;
  return flows
    .filter((flow) => flow.root === root)
    .map((flow) => ({
      lemma: flow.lemma,
      tokenIds: inScope ? flow.tokenIds.filter((id) => id.startsWith(inScope)) : flow.tokenIds,
    }))
    .filter((form) => form.tokenIds.length > 0)
    .sort((a, b) => b.tokenIds.length - a.tokenIds.length || a.lemma.localeCompare(b.lemma));
}

/** The commonest roots of a surah with their word counts there. */
export function commonestRoots(flows: readonly RootWordFlow[], surah: number, limit: number): { root: string; count: number }[] {
  const prefix = `${surah}:`;
  const counts = new Map<string, number>();
  for (const flow of flows) {
    if (!flow.root) continue;
    const count = flow.tokenIds.reduce((sum, id) => sum + (id.startsWith(prefix) ? 1 : 0), 0);
    if (count) counts.set(flow.root, (counts.get(flow.root) ?? 0) + count);
  }
  return [...counts]
    .map(([root, count]) => ({ root, count }))
    .sort((a, b) => b.count - a.count || a.root.localeCompare(b.root))
    .slice(0, limit);
}
