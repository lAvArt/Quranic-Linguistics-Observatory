import { posTagKey } from "@/lib/corpus/posLabel";
import type { ConcordanceSelection } from "@/lib/corpus/concordanceClient";
import { SURAH_NAMES, surahDisplayName } from "@/lib/data/surahData";
import type { CorpusToken, RootWordFlow } from "@/lib/schema/types";
import type { VisualizationMode } from "@/lib/schema/visualizationTypes";
import { wordsOfAyah } from "@/lib/viz/ayahWords";
import { ayahFocusId } from "@/lib/viz/focusId";
import { formsOfRoot } from "@/lib/viz/rootForms";

/**
 * What a picture shows, as rows a reader can sort, search and step through
 * with a keyboard. Pure, so every number can be checked without a browser.
 */

export type TableAction =
  | { type: "surah"; value: number }
  | { type: "root"; value: string }
  | { type: "token"; value: string };

export interface TableColumn {
  id: string;
  /** Key under `VizTable.columns`. */
  label: string;
  /** Fills `{root}` in the label. */
  root?: string;
  /** "message" cells hold a full message key, translated where they are drawn. */
  kind: "number" | "text" | "arabic" | "message";
}

export interface TableRow {
  id: string;
  /** One per column; the first names the row and becomes its button. */
  cells: (string | number)[];
  action: TableAction;
}

export interface VizTable {
  columns: TableColumn[];
  rows: TableRow[];
}

export interface CollocateRow {
  label: string;
  count: number;
  pmi: number;
}

export interface Collocates {
  groupBy: "root" | "lemma";
  rows: CollocateRow[];
}

export interface VizTableContext {
  tokens: readonly CorpusToken[];
  flows: readonly RootWordFlow[];
  surah: number;
  /** The ayah whose words the word-by-word view shows. */
  ayah: number;
  root: string | null;
  locale: string;
  /** Handed up by the views that compute their own data. */
  concordance?: ConcordanceSelection | null;
  collocates?: Collocates | null;
}

const TABLE_MODES = [
  "corpus-architecture",
  "surah-distribution",
  "radial-sura",
  "dependency-tree",
  "root-network",
  "sankey-flow",
  "collocation-network",
  "concordance-rings",
] as const satisfies readonly VisualizationMode[];

export function hasVizTable(mode: VisualizationMode): boolean {
  return (TABLE_MODES as readonly VisualizationMode[]).includes(mode);
}

const SURAH_COLUMN: TableColumn = { id: "surah", label: "surah", kind: "text" };
const NUMBER_COLUMN: TableColumn = { id: "number", label: "number", kind: "number" };

function surahTable({ tokens, root, locale }: VizTableContext): VizTable {
  const words = new Map<number, number>();
  const hits = new Map<number, number>();
  for (const token of tokens) {
    words.set(token.sura, (words.get(token.sura) ?? 0) + 1);
    if (root && token.root === root) hits.set(token.sura, (hits.get(token.sura) ?? 0) + 1);
  }
  return {
    columns: [
      SURAH_COLUMN,
      NUMBER_COLUMN,
      { id: "place", label: "place", kind: "message" },
      { id: "ayahs", label: "ayahs", kind: "number" },
      { id: "words", label: "words", kind: "number" },
      ...(root ? [{ id: "occurrences", label: "occurrences", root, kind: "number" } as const] : []),
    ],
    rows: Object.entries(SURAH_NAMES).map(([key, surah]) => {
      const id = Number(key);
      return {
        id: key,
        cells: [
          surahDisplayName(id, locale),
          id,
          `Visualizations.Shared.${surah.revelationPlace === "makkah" ? "makki" : "madani"}`,
          surah.verses,
          words.get(id) ?? 0,
          ...(root ? [hits.get(id) ?? 0] : []),
        ],
        action: { type: "surah", value: id },
      };
    }),
  };
}

function wordTable({ tokens, surah, ayah }: VizTableContext): VizTable {
  return {
    columns: [
      { id: "word", label: "word", kind: "arabic" },
      { id: "position", label: "position", kind: "number" },
      { id: "type", label: "type", kind: "message" },
      { id: "root", label: "root", kind: "arabic" },
    ],
    rows: wordsOfAyah(tokens, surah, ayah).map((token) => ({
      id: token.id,
      cells: [token.text, token.position, posTagKey(token), token.root],
      action: { type: "token", value: token.id },
    })),
  };
}

function ayahTable({ tokens, surah, root }: VizTableContext): VizTable {
  const ayahs = new Map<number, { words: number; hits: number }>();
  for (const token of tokens) {
    if (token.sura !== surah) continue;
    const entry = ayahs.get(token.ayah) ?? { words: 0, hits: 0 };
    entry.words += 1;
    if (root && token.root === root) entry.hits += 1;
    ayahs.set(token.ayah, entry);
  }
  return {
    columns: [
      { id: "ayah", label: "ayah", kind: "number" },
      { id: "words", label: "words", kind: "number" },
      ...(root ? [{ id: "occurrences", label: "occurrences", root, kind: "number" } as const] : []),
    ],
    rows: [...ayahs]
      .sort((a, b) => a[0] - b[0])
      .map(([number, { words, hits }]) => ({
        id: String(number),
        cells: [number, words, ...(root ? [hits] : [])],
        action: { type: "token", value: ayahFocusId(surah, number) },
      })),
  };
}

function rootTable({ tokens, surah }: VizTableContext): VizTable {
  const roots = new Map<string, { count: number; forms: Set<string> }>();
  for (const token of tokens) {
    if (token.sura !== surah || !token.root) continue;
    const entry = roots.get(token.root) ?? { count: 0, forms: new Set<string>() };
    entry.count += 1;
    entry.forms.add(token.lemma);
    roots.set(token.root, entry);
  }
  return {
    columns: [
      { id: "root", label: "root", kind: "arabic" },
      { id: "words", label: "wordsInSurah", kind: "number" },
      { id: "forms", label: "formsInSurah", kind: "number" },
    ],
    rows: [...roots]
      .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
      .map(([root, { count, forms }]) => ({
        id: root,
        cells: [root, count, forms.size],
        action: { type: "root", value: root },
      })),
  };
}

function formTable({ flows, root, surah }: VizTableContext): VizTable {
  const inSurah = new Map(formsOfRoot(flows, root!, surah).map((form) => [form.lemma, form.tokenIds.length]));
  return {
    columns: [
      { id: "form", label: "form", kind: "arabic" },
      { id: "quran", label: "wordsInQuran", kind: "number" },
      { id: "surah", label: "wordsInSurah", kind: "number" },
    ],
    rows: formsOfRoot(flows, root!).map((form) => ({
      id: form.lemma,
      cells: [form.lemma, form.tokenIds.length, inSurah.get(form.lemma) ?? 0],
      action: { type: "token", value: form.tokenIds[0] },
    })),
  };
}

function collocateTable({ tokens, collocates }: VizTableContext): VizTable {
  const byLemma = collocates?.groupBy === "lemma";
  const columns: TableColumn[] = [
    { id: "collocate", label: byLemma ? "form" : "root", kind: "arabic" },
    { id: "count", label: "together", kind: "number" },
    { id: "pmi", label: "pmi", kind: "number" },
  ];
  const rows = (collocates?.rows ?? []).flatMap((row): TableRow[] => {
    const cells = [row.label, row.count, Math.round(row.pmi * 100) / 100];
    if (!byLemma) return [{ id: row.label, cells, action: { type: "root", value: row.label } }];
    const first = tokens.find((token) => token.lemma === row.label);
    return first ? [{ id: row.label, cells, action: { type: "token", value: first.id } }] : [];
  });
  return { columns, rows };
}

function concordanceTable({ concordance, locale }: VizTableContext): VizTable {
  const roots = concordance?.roots ?? [];
  return {
    columns: [
      SURAH_COLUMN,
      NUMBER_COLUMN,
      ...roots.map((root, i): TableColumn => ({ id: `root-${i}`, label: "ayahsWithRoot", root: root.bare, kind: "number" })),
      // With one root every one of its ayahs "meets", which says nothing new.
      ...(roots.length > 1 ? [{ id: "meetings", label: "meetings", kind: "number" } as const] : []),
    ],
    rows: (concordance?.qualifying ?? []).map((surah) => ({
      id: String(surah.n),
      cells: [
        surahDisplayName(surah.n, locale),
        surah.n,
        ...surah.perRoot,
        ...(roots.length > 1 ? [surah.meetings.length] : []),
      ],
      action: { type: "surah", value: surah.n },
    })),
  };
}

export function buildVizTable(mode: VisualizationMode, ctx: VizTableContext): VizTable | null {
  switch (mode) {
    case "corpus-architecture":
    case "surah-distribution":
      return surahTable(ctx);
    case "radial-sura":
      return ayahTable(ctx);
    case "dependency-tree":
      return wordTable(ctx);
    case "root-network":
      return rootTable(ctx);
    case "sankey-flow":
      return ctx.root ? formTable(ctx) : rootTable(ctx);
    case "collocation-network":
      return collocateTable(ctx);
    case "concordance-rings":
      return concordanceTable(ctx);
    default:
      return null;
  }
}

/** Sorts by one column. Numbers count, words follow the alphabet; ties keep their order. */
export function sortRows(rows: readonly TableRow[], column: number, ascending: boolean, locale: string): TableRow[] {
  const collator = new Intl.Collator(locale);
  const sign = ascending ? 1 : -1;
  return [...rows].sort((a, b) => {
    const [x, y] = [a.cells[column], b.cells[column]];
    return sign * (typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y)));
  });
}
