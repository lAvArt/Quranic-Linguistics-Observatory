import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { selectConcordance, findRootIndex, type ConcordancePayload } from "@/lib/corpus/concordanceClient";
import { decodeCorpus, type CorpusFile } from "@/lib/corpus/corpusStatic";
import { buildRootWordFlows } from "@/lib/search/rootFlows";
import type { VisualizationMode } from "@/lib/schema/visualizationTypes";
import { buildVizTable, hasVizTable, sortRows, type VizTableContext } from "./tableModel";

const name = readdirSync("public/data").find((file) => /^corpus\.\w+\.json$/.test(file))!;
const tokens = decodeCorpus(JSON.parse(readFileSync(`public/data/${name}`, "utf8")) as CorpusFile);
const ids = new Set(tokens.map((token) => token.id));
const roots = new Set(tokens.map((token) => token.root));
const concordance = JSON.parse(readFileSync("public/data/concordance.json", "utf8")) as ConcordancePayload;

const base: VizTableContext = {
  tokens,
  flows: buildRootWordFlows(tokens),
  surah: 2,
  ayah: 2,
  root: "علم",
  locale: "en",
  concordance: selectConcordance(concordance, [findRootIndex(concordance, "علم")], "ayah"),
  collocates: { groupBy: "root", rows: [{ label: "حكم", count: 40, pmi: 1.234 }] },
};
const table = (mode: VisualizationMode, ctx: Partial<VizTableContext> = {}) => buildVizTable(mode, { ...base, ...ctx })!;
const sum = (rows: { cells: (string | number)[] }[], column: number) =>
  rows.reduce((total, row) => total + Number(row.cells[column]), 0);

const MODES: VisualizationMode[] = [
  "corpus-architecture", "surah-distribution", "radial-sura", "dependency-tree",
  "root-network", "sankey-flow", "collocation-network", "concordance-rings",
];

describe("table model", () => {
  it.each(MODES)("%s: every row fills its columns and names something that exists", (mode) => {
    expect(hasVizTable(mode)).toBe(true);
    const variants = [{}, { root: null }, { collocates: { groupBy: "lemma" as const, rows: [{ label: tokens[0].lemma, count: 1, pmi: 1 }] } }];
    for (const { columns, rows } of variants.map((ctx) => table(mode, ctx))) {
      expect(rows.length).toBeGreaterThan(0);
      expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
      for (const { cells, action } of rows) {
        expect(cells).toHaveLength(columns.length);
        if (action.type === "surah") expect(action.value >= 1 && action.value <= 114).toBe(true);
        else if (action.type === "root") expect(roots.has(action.value)).toBe(true);
        else expect(ids.has(action.value.replace(/:0$/, ":1"))).toBe(true);
      }
    }
  });

  it("lists all surahs, and the root's 854 words among them", () => {
    const { columns, rows } = table("surah-distribution");
    expect(rows).toHaveLength(114);
    expect(sum(rows, 4)).toBe(tokens.length);
    expect(columns[5].root).toBe("علم");
    expect(sum(rows, 5)).toBe(854);
    expect(table("surah-distribution", { root: null }).columns).toHaveLength(5);
  });

  it("lists the words of an ayah, or the ayahs of a surah and where the root falls in them", () => {
    expect(table("dependency-tree").rows).toHaveLength(7);
    expect(table("radial-sura", { root: null }).columns).toHaveLength(2);
    const { rows } = table("radial-sura");
    expect(rows).toHaveLength(286);
    expect(sum(rows, 1)).toBe(6116);
    expect(sum(rows, 2)).toBe(102);
  });

  it("counts a root's forms over the whole Quran", () => {
    expect(sum(table("sankey-flow").rows, 1)).toBe(854);
  });

  it("offers no table for the views without one", () => {
    expect(hasVizTable("knowledge-graph")).toBe(false);
    expect(buildVizTable("knowledge-graph", base)).toBeNull();
  });

  it("sorts numbers by size, not by their digits", () => {
    const { rows } = table("surah-distribution");
    expect(sortRows(rows, 4, false, "en")[0].id).toBe("2");
    expect(sortRows(rows, 1, true, "en").slice(0, 3).map((row) => row.id)).toEqual(["1", "2", "3"]);
  });
});
