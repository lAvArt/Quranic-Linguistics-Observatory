import { crc32 } from "node:zlib";
import { compareText, nameKey, nameTokens } from "@/lib/rijal/names";
import { PATH_MAX_DEPTH, PATH_MAX_VISITS, type EgoOptions, type RijalReader } from "@/lib/rijal/repository";
import type {
  Card, Claim, EgoResponse, Id, Link, Narrator, Neighbour, NeighbourPage, Opinion, Prov, Side, Source,
} from "@/lib/rijal/types";

/**
 * Reads the export of the narrator pipeline: one graph file held in memory, and
 * one file of details per group of people, read when somebody asks for them.
 *
 * The pipeline joins mentions in many books to people by their names. That is
 * its work, not this app's, so nothing is joined by name here either; but a link
 * can be a mistaken identity, which the page says.
 */

export interface ExportPerson {
  id: string;
  name: string;
  known?: string;
  en?: string;
  born?: number;
  died?: [number, number];
  books: number;
  teachers?: number;
  students?: number;
  critics?: number;
}

/** [teacher, student, books, dates, mutual]; the first two are positions in `people`. */
export type ExportRelation = [number, number, number, 0 | 1 | null, 0 | 1];

export interface ExportGraph {
  people: ExportPerson[];
  relations: ExportRelation[];
}

interface DetailRelation {
  id: string;
  in_graph: boolean;
  books: number;
  dates: boolean | null;
  /** How the mentioned name was matched to this person, not who states the link. */
  how?: string;
  from: string[];
}

/** One passage, or several. */
type Passages = string | string[] | null;

const listOf = (value: Passages | undefined): string[] => (typeof value === "string" ? [value] : value ?? []);

interface Evidence { entry?: string; ev?: Passages }

export interface ExportDetail extends ExportPerson {
  kunyas?: string[];
  nisbas?: string[];
  bynames?: string[];
  entries?: [string, string][];
  relations?: { teachers?: DetailRelation[]; students?: DetailRelation[] };
  places?: { place: string; rel: string; tier: string; from: Evidence[] }[];
  verdicts?: { critic?: string; critic_id?: string; said: { words: string; quotes: { entry: string; quote: string }[] }[] }[];
  life?: {
    card_ar?: string;
    card_en?: string;
    birth?: { ev?: Passages; src?: string } | null;
    death?: { ev?: Passages; src?: string } | null;
    from?: string[];
  };
}

export type DetailChunk = Record<string, ExportDetail>;

export interface ExportSource {
  title: string;
  title_lat?: string;
  author?: string;
  author_short?: string;
  author_short_lat?: string;
  edition?: string;
  licence?: string;
}

export interface ExportFiles {
  graph: ExportGraph;
  /** People in too few books for the map, but with a life of their own: searched and opened, never drawn. */
  more?: ExportPerson[];
  places: { id: string; name: string }[];
  /** Titles by book code, when the pipeline has supplied them. */
  sources?: Record<string, ExportSource>;
  /** Ids whose record the pipeline marked for a person to look at. */
  review: ReadonlySet<string>;
  chunkCount: number;
  readChunk: (index: number) => Promise<DetailChunk>;
}

/** Cited by the pipeline, but not among its books. */
const NOT_BOOKS: Record<string, ExportSource> = { hkg: { title: "hadith-kg", licence: "CC BY 4.0" } };

const START_SIZE = 12;
const CHUNKS_KEPT = 64;

export const chunkOf = (id: string, count: number) => crc32(id) % count;

const REFERENCE = {
  ar: { join: "، ", volume: "ج ", page: "ص ", number: "رقم ", noVolume: "المجلد غير معروف" },
  en: { join: ", ", volume: "vol. ", page: "p. ", number: "no. ", noVolume: "volume unknown" },
};
/** One volume, so its unmarked pages are still real pages. */
const SINGLE_VOLUME = "khalifa";

/**
 * `siyar-v05-p267-2` is volume 5, page 267 of the book `siyar`. Without the p it
 * is the book's own entry number. The last -2 only counts repeats, and is no
 * part of the reference; v00 means the digital text marks no volume there.
 */
export function provOf(entry: string, locale: "ar" | "en" = "ar"): Prov {
  const match = /^(.+?)-(?:v(\d+)-)?(p?)(\d+)(?:-\d+)?$/.exec(entry);
  if (!match) return { sourceId: entry, recordRef: entry };
  const [, book, volume, page, number] = match;
  const words = REFERENCE[locale];
  const lost = volume !== undefined && Number(volume) === 0 && book !== SINGLE_VOLUME;
  const parts = [
    ...(lost ? [words.noVolume] : Number(volume) > 0 ? [words.volume + Number(volume)] : []),
    ...(lost && page ? [] : [(page ? words.page : words.number) + Number(number)]),
  ];
  return { sourceId: book, locator: parts.join(words.join), recordRef: entry };
}

/** Rules that settled on a person from the name alone. With a single book behind them they are the least sure. */
const BY_NAME_ALONE = new Set(["name", "fuller", "usual", "fame"]);

const yearText = ([from, to]: [number, number]) => (from === to ? String(from) : `${from}–${to}`);

export function createExportReader(files: ExportFiles, locale: "ar" | "en" = "ar"): RijalReader {
  return createIndex(files)(locale);
}

/** Builds the index once; the result makes a cheap reader for either language. */
export function createIndex({ graph, more = [], places, sources, review, chunkCount, readChunk }: ExportFiles) {
  // The map's own people come first, so a position below `drawn` is somebody on the map.
  const people = [...graph.people, ...more];
  const drawn = graph.people.length;
  const positionOf = new Map(people.map((p, i) => [p.id, i]));
  const placeName = new Map(places.map((p) => [p.id, p.name]));

  const postings = new Map<string, Set<number>>();
  const exact = new Map<string, Set<number>>();
  const homonyms = new Map<string, number>();
  const add = (map: Map<string, Set<number>>, key: string, at: number) => {
    const set = map.get(key);
    if (set) set.add(at);
    else map.set(key, new Set([at]));
  };
  const keys = people.map((p) => nameKey(p.name));
  people.forEach((p, at) => {
    homonyms.set(keys[at], (homonyms.get(keys[at]) ?? 0) + 1);
    // «al-Shafi'i» is also typed without its mark.
    const spellings = [p.name, p.known, p.en, p.en?.replace(/['’ʿʾ]/g, "")];
    for (const text of spellings) {
      if (!text) continue;
      add(exact, nameKey(text), at);
      for (const token of nameTokens(text)) add(postings, token, at);
    }
  });
  const words = [...postings.keys()].sort(compareText);

  // A link the recorded years rule out is shown with its warning, but never leads anywhere.
  const down = new Map<number, ExportRelation[]>();
  for (const relation of graph.relations) {
    if (relation[3] === 0) continue;
    const list = down.get(relation[0]);
    if (list) list.push(relation);
    else down.set(relation[0], [relation]);
  }
  for (const list of down.values()) list.sort((a, b) => b[2] - a[2] || a[1] - b[1]);

  // The most recent files stay in memory: moving around a map asks for the same ones.
  const kept = new Map<number, Promise<DetailChunk>>();
  function detail(id: string): Promise<ExportDetail | undefined> {
    const index = chunkOf(id, chunkCount);
    const chunk = kept.get(index) ?? readChunk(index);
    kept.delete(index);
    kept.set(index, chunk);
    chunk.catch(() => kept.delete(index));
    if (kept.size > CHUNKS_KEPT) kept.delete(kept.keys().next().value!);
    return chunk.then((c) => c[id]);
  }

  return function reader(locale: "ar" | "en"): RijalReader {
    const cite = (entry: string) => provOf(entry, locale);

    function card(at: number): Card {
      const p = people[at];
      return {
        id: p.id,
        display: (locale === "en" && p.en) || p.known || p.name,
        kunya: null,
        death: p.died ? [yearText(p.died)] : [],
        tabaqat: [],
        opinionCount: null,
        criticCount: p.critics ?? 0,
        teacherCount: p.teachers ?? 0,
        studentCount: p.students ?? 0,
        homonymCount: homonyms.get(keys[at])! - 1,
        bookCount: p.books,
        ...(at >= drawn ? { offMap: true as const } : {}),
      };
    }

    /** People off the map are named only on the page of somebody who is off it too. */
    function neighbours(d: ExportDetail | undefined, side: Side, reach: number, offset: number, limit: number): NeighbourPage {
      const all = d?.relations?.[side] ?? [];
      const listed = all
        .filter((r) => (positionOf.get(r.id) ?? reach) < reach)
        .sort((a, b) => Number(a.dates === false) - Number(b.dates === false) || b.books - a.books || compareText(a.id, b.id));
      const items: Neighbour[] = listed.slice(offset, offset + limit).map((r) => ({
        card: card(positionOf.get(r.id)!),
        link: {
          statedBy: [],
          books: r.books,
          ...(r.books === 1 && r.how && BY_NAME_ALONE.has(r.how) ? { uncertain: true } : {}),
          ...(r.dates === false ? { datesConflict: true } : {}),
          prov: r.from.map(cite),
        },
      }));
      return { total: listed.length, offset, items, unlisted: all.length - listed.length };
    }

    function walk(from: number, to: number, budget: { visits: number }): ExportRelation[] | "none" | "limit" {
      const cameBy = new Map<number, ExportRelation | null>([[from, null]]);
      let frontier = [from];
      for (let depth = 0; frontier.length > 0; depth++) {
        if (depth === PATH_MAX_DEPTH) return "limit";
        const next: number[] = [];
        for (const at of frontier) {
          if (budget.visits-- <= 0) return "limit";
          for (const relation of down.get(at) ?? []) {
            if (cameBy.has(relation[1])) continue;
            cameBy.set(relation[1], relation);
            if (relation[1] === to) {
              const route: ExportRelation[] = [];
              for (let step = cameBy.get(to); step; step = cameBy.get(step[0])) route.unshift(step);
              return route;
            }
            next.push(relation[1]);
          }
        }
        frontier = next;
      }
      return "none";
    }

    const toLink = ([teacher, student, books]: ExportRelation, prov: Prov[]): Link => ({
      teacherId: people[teacher].id, studentId: people[student].id, statedBy: [], books, prov,
    });

    function narratorOf(d: ExportDetail, at: number): Narrator {
      const from = (d.entries ?? []).map(([entry]) => cite(entry));
      const plain = (raw: string): Claim => ({ raw, prov: [] });
      const dated = (value: string, said?: { ev?: Passages; src?: string } | null): Claim => ({
        raw: value,
        prov: said?.src ? [cite(said.src)] : [],
        ...(said?.ev ? { quotes: listOf(said.ev) } : {}),
      });
      return {
        id: d.id,
        externalId: d.id,
        display: card(at).display,
        names: [
          { kind: "full" as const, ...plain(d.name) },
          ...(d.known && d.known !== d.name ? [{ kind: "shuhra" as const, ...plain(d.known) }] : []),
          ...(d.kunyas ?? []).map((raw) => ({ kind: "kunya" as const, ...plain(raw) })),
          ...(d.bynames ?? []).map((raw) => ({ kind: "laqab" as const, ...plain(raw) })),
          ...(d.nisbas ?? []).map((raw) => ({ kind: "nisba" as const, ...plain(raw) })),
        ],
        birth: d.born === undefined ? [] : [dated(String(d.born), d.life?.birth)],
        death: d.died ? [dated(yearText(d.died), d.life?.death)] : [],
        tabaqat: [],
        places: (d.places ?? []).map((p) => ({
          raw: placeName.get(p.place) ?? p.place.replace(/^region:/, ""),
          rel: p.rel,
          prov: p.from.flatMap((e) => (e.entry ? [cite(e.entry)] : [])),
          quotes: [...new Set(p.from.flatMap((e) => listOf(e.ev)))],
        })),
        notes: [],
        foundIn: from,
        ...(d.life && (d.life.card_ar || d.life.card_en)
          ? {
              summary: {
                raw: (locale === "en" ? d.life.card_en : d.life.card_ar) ?? d.life.card_ar ?? d.life.card_en!,
                prov: (d.life.from ?? []).map(cite),
              },
            }
          : {}),
        ...(review.has(d.id) ? { needsReview: true } : {}),
      };
    }

    const diedBefore = (criticId: string | undefined, born: number | undefined) => {
      const critic = criticId === undefined ? undefined : people[positionOf.get(criticId) ?? -1];
      return born !== undefined && critic?.died !== undefined && critic.died[1] < born;
    };

    const opinionsOf = (d: ExportDetail): Opinion[] =>
      (d.verdicts ?? []).flatMap((v, i) => v.said.map((s, j): Opinion => ({
        id: `${d.id}:${i}:${j}`,
        narratorId: d.id,
        critic: v.critic ?? null,
        text: s.words,
        kind: "opinion",
        prov: s.quotes.map((q) => cite(q.entry)),
        quotes: [...new Set(s.quotes.map((q) => q.quote))],
        ...(v.critic_id === d.id ? { ofSelf: true } : {}),
        ...(diedBefore(v.critic_id, d.born) ? { tooEarly: true } : {}),
      })));

    return {
      meta: () => {
        const listed: Source[] = Object.entries({ ...sources, ...NOT_BOOKS }).map(([id, s]) => ({
          id,
          title: (locale === "en" && s.title_lat) || s.title,
          author: (locale === "en" && s.author_short_lat) || s.author_short || s.author,
          edition: s.edition,
          licence: s.licence ?? null,
        }));
        return {
          dataset: { id: "books", title: locale === "ar" ? "كتب التراجم والرجال" : "Books of narrators and biographies", version: "1", synthetic: false },
          sources: listed,
          schemes: [],
          counts: { narrators: drawn, opinions: 0, links: graph.relations.length, chains: 0, ...(more.length ? { offMap: more.length } : {}) },
          start: graph.people.slice(0, START_SIZE).map((_, at) => card(at)),
          linkMeasure: "books" as const,
        };
      },

      search(query, limit = 20, { onMap = false } = {}) {
        const tokens = [...new Set(nameTokens(query))];
        if (tokens.length === 0) return { total: 0, items: [] };
        let matched: Set<number> | null = null;
        for (const token of tokens) {
          const hits = new Set<number>();
          let lo = 0;
          let hi = words.length;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (words[mid] < token) lo = mid + 1;
            else hi = mid;
          }
          for (let i = lo; i < words.length && words[i].startsWith(token); i++) {
            for (const at of postings.get(words[i])!) if (!matched || matched.has(at)) hits.add(at);
          }
          matched = hits;
          if (hits.size === 0) break;
        }
        // The exact name first, then whoever more books mention: people are already in that order.
        // Those off the map come last, unless the name is exactly theirs.
        const whole = exact.get(nameKey(query));
        const allowed = onMap ? [...matched!].filter((at) => at < drawn) : [...matched!];
        const found = allowed.sort((a, b) => Number(whole?.has(b) ?? false) - Number(whole?.has(a) ?? false) || a - b);
        return { total: found.length, items: found.slice(0, limit).map(card) };
      },

      async ego(id: Id, { side = "both", offset = 0, limit = 10 }: EgoOptions = {}) {
        const at = positionOf.get(id);
        if (at === undefined) return null;
        const d = await detail(id);
        const result: EgoResponse = { center: card(at) };
        const reach = at < drawn ? drawn : people.length;
        if (side !== "students") result.teachers = neighbours(d, "teachers", reach, offset, limit);
        if (side !== "teachers") result.students = neighbours(d, "students", reach, offset, limit);
        return result;
      },

      async narrator(id) {
        const at = positionOf.get(id);
        const d = at === undefined ? undefined : await detail(id);
        return at === undefined || !d ? null : { card: card(at), narrator: narratorOf(d, at), opinions: opinionsOf(d) };
      },

      async path(from, to) {
        const a = positionOf.get(from);
        const b = positionOf.get(to);
        if (a === undefined || b === undefined || a === b || a >= drawn || b >= drawn) return null;
        const budget = { visits: PATH_MAX_VISITS };
        const routes = [walk(a, b, budget), walk(b, a, budget)];
        const found = routes.filter((r): r is ExportRelation[] => Array.isArray(r)).sort((x, y) => x.length - y.length)[0];
        const ends = { from: card(a), to: card(b), chainTotal: 0, chains: [] };
        if (!found) return { ...ends, computed: { status: routes.includes("limit") ? ("limit" as const) : ("none" as const) } };
        const links = await Promise.all(found.map(async (relation) => {
          const d = await detail(people[relation[1]].id);
          const stated = d?.relations?.teachers?.find((r) => r.id === people[relation[0]].id);
          return toLink(relation, (stated?.from ?? []).map(cite));
        }));
        return { ...ends, computed: { status: "found", nodes: [found[0][0], ...found.map((r) => r[1])].map(card), links } };
      },
    };
  };
}
