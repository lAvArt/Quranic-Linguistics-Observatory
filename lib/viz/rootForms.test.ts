import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeCorpus, type CorpusFile } from "@/lib/corpus/corpusStatic";
import { buildRootWordFlows } from "@/lib/search/rootFlows";
import { commonestRoots, formsOfRoot } from "./rootForms";

const name = readdirSync("public/data").find((file) => /^corpus\.\w+\.json$/.test(file))!;
const flows = buildRootWordFlows(decodeCorpus(JSON.parse(readFileSync(`public/data/${name}`, "utf8")) as CorpusFile));
const words = (forms: { tokenIds: string[] }[]) => forms.reduce((sum, form) => sum + form.tokenIds.length, 0);

describe("forms of a root", () => {
  it("accounts for every word of علم across the Quran", () => {
    expect(words(formsOfRoot(flows, "علم"))).toBe(854);
  });

  it("counts only the chosen surah when narrowed", () => {
    const forms = formsOfRoot(flows, "علم", 2);
    expect(words(forms)).toBe(102);
    expect(forms.every((form) => form.tokenIds.every((id) => id.startsWith("2:")))).toBe(true);
  });

  it("lists the commonest roots of a surah, never the rootless words", () => {
    const roots = commonestRoots(flows, 2, 12);
    expect(roots).toHaveLength(12);
    expect(roots[0].count).toBeGreaterThanOrEqual(roots[11].count);
    expect(roots.every(({ root }) => root !== "")).toBe(true);
  });
});
