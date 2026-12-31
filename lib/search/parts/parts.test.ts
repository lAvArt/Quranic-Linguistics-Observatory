import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { readSegments, type Segment } from "@/lib/corpus/morphologyLoader";
import { engineFromDisk, readPartsFile } from "@/lib/search/engine/testEngine";
import type { SearchEngine, SearchQuery } from "@/lib/search/engine/types";
import { groupOf, PART_GROUPS, valueOf } from "@/lib/search/parts/codes";
import { partCodes } from "@/lib/search/parts/extract";
import { PART_COUNTS } from "@/lib/search/parts/partCounts";
import { partsCalled, partsWritten } from "@/lib/search/parts/words";

let engine: SearchEngine;
let source: Map<string, Segment[]>;

beforeAll(async () => {
  ({ engine } = await engineFromDisk());
  engine.useParts(readPartsFile());
  source = readSegments(readFileSync(path.resolve("public/data/quranic-corpus-morphology-0.4.txt"), "utf8"));
});

const having = (parts: string[], extra: Partial<SearchQuery> = {}) => engine.search({ text: "", ...extra, filters: { ...extra.filters, parts } });
const inSource = (test: (segments: Segment[]) => boolean) => [...source.values()].filter(test).length;
const codes = (id: string) => partCodes(source.get(id)!, id).map((part) => part.filter((code) => !code.startsWith("part.")));

describe("word parts", () => {
  it("every code finds exactly the words it promises", () => {
    for (const [code, count] of Object.entries(PART_COUNTS)) expect(having([code]).total, code).toBe(count);
  });

  it("agrees with the source file read another way", () => {
    expect(having(["pre.w"]).total).toBe(inSource((s) => s.some((p) => /^w:/.test(p.features[1]) && p.features[0] === "PREFIX")));
    expect(having(["voice.PASS"]).total).toBe(inSource((s) => s.some((p) => p.tag === "V" && p.features.includes("PASS"))));
    expect(having(["pre.w", "pre.al"]).total).toBe(inSource((s) => s.some((p) => /^w:/.test(p.features[1])) && s.some((p) => p.features[1] === "Al+")));
    expect(having(["form.IV", "form.X"]).total).toBe(inSource((s) => s.some((p) => p.features.includes("(IV)") || p.features.includes("(X)"))));
  });

  it("tells who does from whom it is done to", () => {
    // رَزَقْنَٰهُمْ: We provided, them.
    expect(codes("2:3:7").slice(1)).toEqual([["subj.1P"], ["att.3MP", "on.V"]]);
    // ٱهْدِنَا: guide us. The same نا is the object here.
    expect(codes("1:6:1")[1]).toEqual(["att.1P", "on.V"]);
    // لَهُمْ: joined to a particle, though the source calls it a stem.
    expect(codes("2:10:7").at(-1)).toEqual(["att.3MP", "on.P"]);
    // هُمْ on its own.
    expect(codes("2:4:11")).toEqual([["sep.3MP"]]);
  });

  it("marks the letters of the part", () => {
    const result = having(["att.3MP"], { filters: { surah: [1] } });
    const [ayah] = engine.page(result, 0, 1);
    const [{ position, marks }] = ayah.hits;
    expect(ayah.words[position - 1].slice(...marks![0]).replace(/[\u064B-\u0652]/g, "")).toBe("هم");
    // A verb form is the whole word.
    expect(engine.page(having(["form.IV"]), 0, 1)[0].hits[0].marks).toBeUndefined();
  });

  it("every number beside a choice is what choosing it lists", () => {
    const start: SearchQuery[] = [
      { text: "", filters: { parts: ["att.3MP"] } },
      { text: "", filters: { parts: ["pre.w", "aspect.PERF"], place: "madinah" } },
      { text: "كتب", filters: {} },
      { text: "root:قول", filters: { parts: ["aspect.IMPV", "aspect.PERF"] } },
    ];
    for (const query of start) {
      const chosen = query.filters!.parts ?? [];
      for (const [code, count] of engine.search(query).facets.parts) {
        const group = groupOf(code);
        const together = group === "pre" || group === "part";
        const parts = [...chosen.filter((other) => together || groupOf(other) !== group), code];
        expect(engine.search({ ...query, filters: { ...query.filters, parts } }).total, `${query.text} ${chosen} + ${code}`).toBe(count);
      }
    }
  });

  it("looks inside a verse, a surah or a word when one is typed", () => {
    expect(having(["att.3MP"], { text: "2" }).total).toBe(having(["att.3MP"], { filters: { surah: [2] } }).total);
    expect(having(["att.3MP"], { text: "1:7" })).toMatchObject({ kind: "part", total: 2, ayahs: 1 });
    expect(having(["voice.PASS"], { text: "root:كتب" }).total).toBe(inSource((s) => s.some((p) => p.tag === "V" && p.features.includes("ROOT:ktb") && p.features.includes("PASS"))));
  });

  it("a code that does not exist finds nothing", () => {
    expect(having(["att.9ZZ"]).total).toBe(0);
  });

  it("is offered to whoever types the sign or the term", () => {
    expect(partsWritten("هم")).toEqual(["att.3MP", "sep.3MP"]);
    expect(partsWritten("كِ")).toEqual(["att.2FS"]);
    expect(partsCalled("اسم الفاعل")).toEqual(["derived.act"]);
    expect(partsCalled("Passive")).toEqual(["voice.PASS"]);
    expect(engine.search({ text: "اسم الفاعل" }).interpretations[0]).toMatchObject({ kind: "part", label: "derived.act" });
    expect(engine.suggest("impera")[0]).toMatchObject({ kind: "part", label: "aspect.IMPV" });
  });

  it("has a name for every code in both languages", () => {
    for (const messages of [ar, en]) {
      const names = messages.SearchPage.parts as unknown as Record<string, Record<string, string>>;
      for (const group of PART_GROUPS) expect(names.groups[group], group).toBeTruthy();
      for (const code of Object.keys(PART_COUNTS)) {
        const group = groupOf(code);
        const value = valueOf(code);
        if (group === "form") continue;
        if (group === "part") expect((messages.PosTag as unknown as Record<string, string>)[value], code).toBeTruthy();
        else if (group === "pre") {
          const [, letter, use] = /^([a-z]+)([A-Z]*)$/.exec(value)!;
          expect(names.pre[letter], code).toBeTruthy();
          if (use) expect((messages.PosTag as unknown as Record<string, string>)[use], code).toBeTruthy();
        } else expect(names[group === "att" || group === "sep" || group === "subj" ? "pron" : group][value], code).toBeTruthy();
      }
    }
  });
});
