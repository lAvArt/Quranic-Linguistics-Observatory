import { compareText, nameKey, nameTokens } from "@/lib/rijal/names";
import type {
  Card, Chain, ComputedPath, EgoResponse, Id, Link, MetaResponse, Narrator, NarratorResponse,
  Neighbour, NeighbourPage, Opinion, PathResponse, RijalBundle, SearchResponse, Side,
} from "@/lib/rijal/types";

export const PATH_MAX_DEPTH = 12;
export const PATH_MAX_VISITS = 50_000;
const MAX_CHAINS = 20;

export interface RijalRepository {
  meta(): MetaResponse;
  search(query: string, limit?: number, options?: SearchOptions): SearchResponse;
  ego(id: Id, options?: EgoOptions): EgoResponse | null;
  narrator(id: Id): NarratorResponse | null;
  path(from: Id, to: Id, limits?: PathLimits): PathResponse | null;
}

type Async<F> = F extends (...args: infer A) => infer R ? (...args: A) => R | Promise<R> : never;

/** What the API needs; a large dataset answers from files, so it may take a moment. */
export type RijalReader = { [K in keyof RijalRepository]: Async<RijalRepository[K]> };

export interface SearchOptions {
  /** Leave out people who can be searched but are not on the map. */
  onMap?: boolean;
}

export interface EgoOptions {
  side?: Side | "both";
  offset?: number;
  limit?: number;
  scheme?: Id;
}

export interface PathLimits {
  maxDepth?: number;
  maxVisits?: number;
}

interface NameEntry {
  narrator: Narrator;
  /** Position by name then id, so sorting a big hub never compares strings twice. */
  order: number;
  fullKeys: Set<string>;
  shortKeys: Set<string>;
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** First index in sorted `words` that is not before `prefix`. */
function lowerBound(words: string[], prefix: string): number {
  let lo = 0;
  let hi = words.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (words[mid] < prefix) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function createRepository(bundle: RijalBundle): RijalRepository {
  const entries = new Map<Id, NameEntry>();
  const byDisplay = new Map<string, number>();
  const postings = new Map<string, Set<Id>>();

  const displayKeys = new Map(bundle.narrators.map((n) => [n.id, nameKey(n.display)]));
  const inNameOrder = [...bundle.narrators].sort(
    (a, b) => compareText(displayKeys.get(a.id)!, displayKeys.get(b.id)!) || compareText(a.id, b.id),
  );
  inNameOrder.forEach((narrator, order) => {
    const fullKeys = new Set([displayKeys.get(narrator.id)!]);
    const shortKeys = new Set<string>();
    for (const name of narrator.names) {
      const key = nameKey(name.raw);
      if (name.kind === "full") fullKeys.add(key);
      else if (name.kind === "kunya" || name.kind === "laqab" || name.kind === "shuhra") shortKeys.add(key);
    }
    entries.set(narrator.id, { narrator, order, fullKeys, shortKeys });
    const displayKey = displayKeys.get(narrator.id)!;
    byDisplay.set(displayKey, (byDisplay.get(displayKey) ?? 0) + 1);
    for (const text of [narrator.display, ...narrator.names.map((n) => n.raw)]) {
      for (const token of nameTokens(text)) {
        let ids = postings.get(token);
        if (!ids) postings.set(token, (ids = new Set()));
        ids.add(narrator.id);
      }
    }
  });
  const words = [...postings.keys()].sort(compareText);

  const teachersOf = new Map<Id, Link[]>();
  const studentsOf = new Map<Id, Link[]>();
  for (const link of bundle.links) {
    push(teachersOf, link.studentId, link);
    push(studentsOf, link.teacherId, link);
  }
  // Path search breaks ties by id; sorting once here keeps it deterministic.
  for (const list of studentsOf.values()) list.sort((a, b) => compareText(a.studentId, b.studentId));

  const opinionsOf = new Map<Id, Opinion[]>();
  for (const opinion of bundle.opinions) push(opinionsOf, opinion.narratorId, opinion);
  const chainsOf = new Map<Id, Chain[]>();
  for (const chain of bundle.chains) {
    for (const id of new Set(chain.order)) push(chainsOf, id, chain);
  }

  function card(id: Id): Card {
    const { narrator } = entries.get(id)!;
    const opinions = opinionsOf.get(id) ?? [];
    return {
      id,
      display: narrator.display,
      kunya: narrator.names.find((n) => n.kind === "kunya")?.raw ?? null,
      death: narrator.death.map((c) => c.raw),
      tabaqat: narrator.tabaqat.map(({ schemeId, ordinal, raw }) => ({ schemeId, ordinal, raw })),
      opinionCount: opinions.length,
      criticCount: new Set(opinions.flatMap((o) => (o.critic ? [o.critic] : []))).size,
      teacherCount: teachersOf.get(id)?.length ?? 0,
      studentCount: studentsOf.get(id)?.length ?? 0,
      homonymCount: (byDisplay.get(displayKeys.get(id)!) ?? 1) - 1,
    };
  }

  function neighbours(id: Id, side: Side, offset: number, limit: number, scheme?: Id): NeighbourPage {
    const links = (side === "teachers" ? teachersOf : studentsOf).get(id) ?? [];
    const rows = links.map((link) => {
      const other = side === "teachers" ? link.teacherId : link.studentId;
      const entry = entries.get(other)!;
      const ordinal = scheme
        ? entry.narrator.tabaqat.find((t) => t.schemeId === scheme && t.ordinal !== null)?.ordinal
        : undefined;
      return { link, other, order: entry.order, ordinal: ordinal ?? Infinity, count: link.count ?? -1 };
    });
    // Tabaqa, recorded count, name, id. Opinions must never influence who is shown first.
    rows.sort((a, b) =>
      (a.ordinal === b.ordinal ? 0 : a.ordinal - b.ordinal) || b.count - a.count || a.order - b.order);
    const items: Neighbour[] = rows.slice(offset, offset + limit).map(({ link, other }) => ({
      card: card(other),
      link: { statedBy: link.statedBy, count: link.count, prov: link.prov },
    }));
    return { total: rows.length, offset, items };
  }

  /** Shortest route from `from` down through students to `to`. */
  function walk(from: Id, to: Id, budget: { visits: number }, maxDepth: number): Link[] | "none" | "limit" {
    const cameBy = new Map<Id, Link | null>([[from, null]]);
    let frontier: Id[] = [from];
    for (let depth = 0; frontier.length > 0; depth++) {
      if (depth === maxDepth) {
        // Reaching the depth limit only hides something if there was somewhere new to go.
        const more = frontier.some((id) => (studentsOf.get(id) ?? []).some((l) => !cameBy.has(l.studentId)));
        return more ? "limit" : "none";
      }
      const next: Id[] = [];
      for (const id of frontier) {
        if (budget.visits-- <= 0) return "limit";
        for (const link of studentsOf.get(id) ?? []) {
          // The data has cycles and mutual pairs, so a narrator is entered once only.
          if (cameBy.has(link.studentId)) continue;
          cameBy.set(link.studentId, link);
          if (link.studentId === to) {
            const route: Link[] = [];
            for (let at = cameBy.get(to); at; at = cameBy.get(at.teacherId)) route.unshift(at);
            return route;
          }
          next.push(link.studentId);
        }
      }
      frontier = next;
    }
    return "none";
  }

  function computePath(from: Id, to: Id, limits: PathLimits): ComputedPath {
    const budget = { visits: limits.maxVisits ?? PATH_MAX_VISITS };
    const maxDepth = limits.maxDepth ?? PATH_MAX_DEPTH;
    const down = walk(from, to, budget, maxDepth);
    const up = walk(to, from, budget, maxDepth);
    const routes = [down, up].filter((r): r is Link[] => Array.isArray(r));
    if (routes.length === 0) return { status: down === "limit" || up === "limit" ? "limit" : "none" };
    const links = routes.length === 2 && routes[1].length < routes[0].length ? routes[1] : routes[0];
    return {
      status: "found",
      nodes: [links[0].teacherId, ...links.map((l) => l.studentId)].map(card),
      links,
    };
  }

  return {
    meta: () => ({
      dataset: bundle.dataset,
      sources: bundle.sources,
      schemes: bundle.schemes,
      counts: {
        narrators: bundle.narrators.length,
        opinions: bundle.opinions.length,
        links: bundle.links.length,
        chains: bundle.chains.length,
      },
    }),

    search(query, limit = 20) {
      const tokens = [...new Set(nameTokens(query))];
      if (tokens.length === 0) return { total: 0, items: [] };
      let matched: Set<Id> | null = null;
      for (const token of tokens) {
        const hits = new Set<Id>();
        for (let i = lowerBound(words, token); i < words.length && words[i].startsWith(token); i++) {
          for (const id of postings.get(words[i])!) if (!matched || matched.has(id)) hits.add(id);
        }
        matched = hits;
        if (hits.size === 0) break;
      }
      const key = nameKey(query);
      const rank = (e: NameEntry) => (e.fullKeys.has(key) ? 0 : e.shortKeys.has(key) ? 1 : 2);
      const found = [...matched!]
        .map((id) => ({ id, rank: rank(entries.get(id)!), order: entries.get(id)!.order }))
        .sort((a, b) => a.rank - b.rank || a.order - b.order);
      return { total: found.length, items: found.slice(0, limit).map((f) => card(f.id)) };
    },

    ego(id, { side = "both", offset = 0, limit = 10, scheme } = {}) {
      if (!entries.has(id)) return null;
      const result: EgoResponse = { center: card(id) };
      if (side !== "students") result.teachers = neighbours(id, "teachers", offset, limit, scheme);
      if (side !== "teachers") result.students = neighbours(id, "students", offset, limit, scheme);
      return result;
    },

    narrator(id) {
      const entry = entries.get(id);
      return entry ? { card: card(id), narrator: entry.narrator, opinions: opinionsOf.get(id) ?? [] } : null;
    },

    path(from, to, limits = {}) {
      if (!entries.has(from) || !entries.has(to) || from === to) return null;
      const recorded = (chainsOf.get(from) ?? []).filter((c) => c.order.includes(to));
      return {
        from: card(from),
        to: card(to),
        chainTotal: recorded.length,
        chains: recorded.slice(0, MAX_CHAINS).map((c) => ({
          id: c.id, nodes: c.order.map(card), gapsAfter: c.gapsAfter, prov: c.prov,
        })),
        computed: recorded.length > 0 ? null : computePath(from, to, limits),
      };
    },
  };
}
