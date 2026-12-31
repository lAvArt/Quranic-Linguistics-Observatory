import { groupOf, pointsAtPart, type PartGroup } from "@/lib/search/parts/codes";
import type { PartsFile } from "@/lib/search/parts/partsFile";

/** A word can carry several of these at once (و and ال), so all chosen ones must be there. */
const TOGETHER: ReadonlySet<PartGroup> = new Set<PartGroup>(["pre", "part"]);

const PASSES = 0;
const FAILS = -1;

export interface PartsFilter {
  /** Per pattern: 0 passes, -1 fails, g > 0 fails only in the group numbered g. */
  verdict: Int16Array;
}

export interface PreparedParts {
  /** Pattern of a word, by its place in the mushaf. */
  patternOf: readonly number[];
  patternCount: number;
  filter(codes: readonly string[]): PartsFilter;
  /** Words per code, from words per pattern. Counts what a group's own choice hides. */
  countCodes(perPattern: Uint32Array, filter: PartsFilter | null): [code: string, count: number][];
  /** Letters of the word that make up the chosen parts, as [start, end) pairs. */
  ranges(word: number, codes: readonly string[]): [number, number][];
}

export function prepareParts(file: PartsFile): PreparedParts {
  const { codes, sets, patterns, words } = file;
  const groupNames = [...new Set(codes.map(groupOf))];
  /** From 1, so that 0 can mean "passes". */
  const groupId = codes.map((code) => groupNames.indexOf(groupOf(code)) + 1);
  const codeIds = new Map(codes.map((code, id) => [code, id]));
  const patternCodes = patterns.map((pattern) => {
    const found = new Set<number>();
    for (let i = 1; i < pattern.length; i += 2) for (const code of sets[pattern[i]]) found.add(code);
    return found;
  });

  return {
    patternOf: words,
    patternCount: patterns.length,

    filter(chosen) {
      const tests = new Map<PartGroup, number[]>();
      for (const code of chosen) {
        const group = groupOf(code);
        // A code from an old link that no longer exists matches nothing.
        tests.set(group, [...(tests.get(group) ?? []), codeIds.get(code) ?? -1]);
      }
      const verdict = new Int16Array(patterns.length);
      patternCodes.forEach((has, p) => {
        for (const [group, wanted] of tests) {
          const together = TOGETHER.has(group);
          if (together ? wanted.every((id) => has.has(id)) : wanted.some((id) => has.has(id))) continue;
          verdict[p] = together || verdict[p] !== PASSES ? FAILS : groupNames.indexOf(group) + 1 || FAILS;
          if (verdict[p] === FAILS) return;
        }
      });
      return { verdict };
    },

    countCodes(perPattern, filter) {
      const counts = new Uint32Array(codes.length);
      perPattern.forEach((n, p) => {
        const verdict = filter?.verdict[p] ?? PASSES;
        if (!n || verdict === FAILS) return;
        for (const code of patternCodes[p]) if (verdict === PASSES || groupId[code] === verdict) counts[code] += n;
      });
      return codes.flatMap((code, id): [string, number][] => (counts[id] ? [[code, counts[id]]] : []));
    },

    ranges(word, chosen) {
      const wanted = new Set(chosen.filter(pointsAtPart).map((code) => codeIds.get(code)));
      const out: [number, number][] = [];
      if (!wanted.size) return out;
      const pattern = patterns[words[word]];
      let at = 0;
      for (let i = 0; i < pattern.length; i += 2) {
        if (sets[pattern[i + 1]].some((code) => wanted.has(code))) out.push([at, at + pattern[i]]);
        at += pattern[i];
      }
      return out;
    },
  };
}
