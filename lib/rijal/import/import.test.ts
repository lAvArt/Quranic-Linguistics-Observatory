// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildBundle, serializeBundle, type IssueCode } from "@/lib/rijal/import/build";
import { inspectTable } from "@/lib/rijal/import/inspect";
import type { FileMapping, Mapping } from "@/lib/rijal/import/mapping";
import { decodeUtf8, readTable } from "@/lib/rijal/import/readers";

const FIXTURES = path.join(process.cwd(), "tests/fixtures/rijal");

const NARRATORS: FileMapping = {
  path: "n.csv", entity: "narrator", id: "id", defaultSource: "s1", missing: ["-"], listSeparators: ["|"],
  fields: { name: { to: "name.full" }, teachers: { to: "teachers" }, students: { to: "students" } },
};

function mappingFor(files: FileMapping[], extra: Partial<Mapping> = {}): Mapping {
  return {
    confirmed: true,
    dataset: { id: "t", title: "Test", version: "1", synthetic: true },
    sources: [{ id: "s1", title: "مصدر ١", licence: "CC0-1.0" }],
    files,
    ...extra,
  };
}

function run(csv: string, file: Partial<FileMapping> = {}, others: [FileMapping, string][] = [], extra: Partial<Mapping> = {}) {
  const mapping = mappingFor([{ ...NARRATORS, ...file }, ...others.map(([f]) => f)], extra);
  const tables = [csv, ...others.map(([, text]) => text)].map((text) => readTable(text, "csv"));
  const { bundle, report } = buildBundle(mapping, tables);
  const count = (code: IssueCode) => report.issues.find((i) => i.code === code)?.count ?? 0;
  return { bundle, report, count };
}

describe("readTable", () => {
  it("reads CSV with a BOM, quoted commas and quoted newlines", () => {
    const table = readTable('\uFEFFid,text\n1,"a, b\nc"\n', "csv");
    expect(table.columns).toEqual(["id", "text"]);
    expect(table.rows).toEqual([{ number: 1, values: { id: "1", text: "a, b\nc" } }]);
  });

  it("sets aside records whose cells do not line up with the header", () => {
    const table = readTable("id,name\n1,a\n2,b,c\n3,d\n", "csv");
    expect(table.rows.map((r) => r.number)).toEqual([1, 3]);
    expect(table.ragged).toEqual([2]);
  });

  it("refuses two columns with one name", () => {
    expect(() => readTable("id,name,name\n1,a,b\n", "csv")).toThrow(/"name"/);
  });

  it("reads JSON at a path and names nested fields", () => {
    const table = readTable('{"data":{"rows":[{"id":1,"death":{"year":5}}]}}', "json", "data.rows");
    expect(table.rows[0].values).toEqual({ id: 1, "death.year": 5 });
    expect(() => readTable('{"data":1}', "json", "data")).toThrow(/data/);
  });

  it("names the bad line in NDJSON", () => {
    expect(() => readTable('{"id":1}\n{oops\n', "ndjson")).toThrow(/Line 2/);
  });
});

describe("decodeUtf8", () => {
  it("refuses another encoding instead of replacing its letters", () => {
    expect(decodeUtf8(Buffer.from("راوٍ"))).toBe("راوٍ");
    expect(() => decodeUtf8(Buffer.from([0xd1, 0xc7, 0xe6]))).toThrow(/not UTF-8/);
  });
});

describe("buildBundle", () => {
  it("refuses a mapping nobody has confirmed", () => {
    const mapping = { ...mappingFor([NARRATORS]), confirmed: false };
    expect(() => buildBundle(mapping, [readTable("id,name,teachers,students\n", "csv")])).toThrow(/confirmed/);
  });

  it("reports every mapping problem at once, and a mapped column that is not there", () => {
    const bad = mappingFor([{ ...NARRATORS, defaultSource: "nope", fields: { name: { to: "grade" } } }]);
    expect(() => buildBundle(bad, [])).toThrow(/unknown source "nope"[\s\S]*unknown target "grade"/);
    expect(() => run("id,name\n1,a\n")).toThrow(/no column "teachers"/);
  });

  it("keeps two people with one name apart, and reports them", () => {
    const { bundle, count } = run("id,name,teachers,students\n1,راوٍ أ,-,-\n2,راوٍ أ,-,-\n");
    expect(bundle.narrators.map((n) => n.id)).toEqual(["t:1", "t:2"]);
    expect(count("homonyms")).toBe(1);
  });

  it("excludes the later of two records with one id, and records with no id", () => {
    const { bundle, count, report } = run("id,name,teachers,students\n1,first,-,-\n1,second,-,-\n,third,-,-\n");
    expect(bundle.narrators.map((n) => n.display)).toEqual(["first"]);
    expect(count("duplicate-id")).toBe(1);
    expect(count("missing-id")).toBe(1);
    expect(report.issues.find((i) => i.code === "duplicate-id")!.samples[0]).toContain("n.csv#2");
  });

  it("makes one link of a pair stated on both sides, and flags a pair stated on one", () => {
    const { bundle, count } = run("id,name,teachers,students\n1,a,-,2|3\n2,b,1,-\n3,c,-,-\n");
    expect(bundle.links).toHaveLength(2);
    expect(bundle.links[0]).toMatchObject({ teacherId: "t:1", studentId: "t:2", statedBy: ["teacher", "student"] });
    expect(bundle.links[0].prov.map((p) => p.recordRef)).toEqual(["n.csv#1", "n.csv#2"]);
    expect(bundle.links[1].statedBy).toEqual(["teacher"]);
    expect(count("one-sided-link")).toBe(1);
  });

  it("excludes links to nobody and to oneself, and keeps mutual pairs", () => {
    const { bundle, count } = run("id,name,teachers,students\n1,a,1|9|2,-\n2,b,1,-\n");
    expect(bundle.links.map((l) => `${l.teacherId}>${l.studentId}`)).toEqual(["t:1>t:2", "t:2>t:1"]);
    expect(count("self-link")).toBe(1);
    expect(count("dangling-link")).toBe(1);
    expect(count("mutual-link")).toBe(1);
  });

  it("never links by name", () => {
    const { bundle, count } = run("id,name,teachers,students\n1,a,b,-\n2,b,-,-\n");
    expect(bundle.links).toEqual([]);
    expect(count("dangling-link")).toBe(1);
  });

  const OPINIONS: FileMapping = {
    path: "o.csv", entity: "opinion",
    fields: { who: { to: "narratorId" }, critic: { to: "critic" }, text: { to: "text" }, book: { to: "source" } },
  };
  const ONE = "id,name,teachers,students\n1,a,-,-\n";

  it("copies opinion text byte for byte, spaces and marks included", () => {
    const text = "  قَالَ:\u00a0«كذا»،\u200f ثم سكت\n ";
    const { bundle } = run(ONE, {}, [[OPINIONS, `who,critic,text,book\n1,ناقد أ,"${text}",s1\n`]]);
    expect(Buffer.from(bundle.opinions[0].text)).toEqual(Buffer.from(text));
    expect(JSON.parse(serializeBundle(bundle)).opinions[0].text).toBe(text);
  });

  it("keeps an opinion without a critic, and excludes one without a known source", () => {
    const { bundle, count } = run(ONE, {}, [[OPINIONS, "who,critic,text,book\n1,,x,مصدر ١\n1,c,y,\n1,c,z,other\n8,c,w,s1\n1,c,,s1\n"]]);
    expect(bundle.opinions).toHaveLength(1);
    expect(bundle.opinions[0]).toMatchObject({ critic: null, text: "x", prov: [{ sourceId: "t:s1", recordRef: "o.csv#1" }] });
    expect(count("opinion-without-critic")).toBe(1);
    expect(count("no-provenance")).toBe(2);
    expect(count("dangling-opinion")).toBe(1);
    expect(count("empty-text")).toBe(1);
  });

  it("reports columns the mapping does not mention, and licences nobody stated", () => {
    const { count } = run("id,name,teachers,students,extra\n1,a,-,-,x\n", {}, [], { sources: [{ id: "s1", title: "x" }] });
    expect(count("unmapped-column")).toBe(1);
    expect(count("licence-missing")).toBe(1);
  });

  it("keeps a class it cannot order, and never guesses one", () => {
    const { bundle, count } = run("id,name,teachers,students,class\n1,a,-,-,second\n2,b,-,-,2\n", {
      fields: { ...NARRATORS.fields, class: { to: "tabaqa", scheme: "k", values: { second: 2 } } },
    }, [], { schemes: [{ id: "k", label: "K", classes: [{ ordinal: 2, label: "second" }] }] });
    expect(bundle.narrators.map((n) => n.tabaqat[0])).toMatchObject([{ raw: "second", ordinal: 2 }, { raw: "2", ordinal: null }]);
    expect(count("tabaqa-unmapped")).toBe(1);
  });

  const PEOPLE = "id,name,teachers,students\n1,a,-,-\n2,b,-,-\n3,c,-,-\n";
  const CHAINS: FileMapping = {
    path: "c.csv", entity: "chain", id: "id", order: "student-first", defaultSource: "s1", missing: ["-"], listSeparators: ["|"],
    fields: { who: { to: "order" }, gaps: { to: "gaps" } },
  };

  it("turns a student-first chain round together with its stated break", () => {
    const { bundle } = run(PEOPLE, {}, [[CHAINS, 'id,who,gaps\nc1,1|2|3,"[{""index"":0,""text"":""break""}]"\n']]);
    expect(bundle.chains[0].order).toEqual(["t:3", "t:2", "t:1"]);
    expect(bundle.chains[0].gapsAfter).toMatchObject([{ index: 1, claim: { raw: "break" } }]);
  });

  it("drops a chain rather than close it up around a person nobody named", () => {
    const { bundle, count } = run(PEOPLE, {}, [[CHAINS, "id,who,gaps\nc1,1|-|3,-\nc2,1|9|3,-\n"]]);
    expect(bundle.chains).toEqual([]);
    expect(count("dangling-chain")).toBe(2);
  });

  it("builds chains from one record per member", () => {
    const members: FileMapping = {
      path: "m.csv", entity: "chain-member", order: "teacher-first", defaultSource: "s1",
      fields: { chain: { to: "chainId" }, pos: { to: "position" }, who: { to: "narratorId" }, gap: { to: "gap" } },
    };
    const { bundle, count } = run(PEOPLE, {}, [[members, "chain,pos,who,gap\nc1,3,3,\nc1,1,1,break\nc1,2,2,\nc2,1,1,\nc2,2,,\nc2,3,3,\n"]]);
    expect(bundle.chains).toHaveLength(1);
    expect(bundle.chains[0]).toMatchObject({ order: ["t:1", "t:2", "t:3"], gapsAfter: [{ index: 0 }] });
    expect(count("missing-id")).toBe(1);
  });

  it("drops a chain with a member record missing, and keeps every member's source", () => {
    const members: FileMapping = {
      path: "m.csv", entity: "chain-member", order: "teacher-first", defaultSource: "s1",
      fields: { chain: { to: "chainId" }, pos: { to: "position" }, who: { to: "narratorId" }, page: { to: "locator" } },
    };
    // The middle record of c1 has a stray cell, so it never reaches the chain.
    const { bundle, count } = run(PEOPLE, {}, [[members, "chain,pos,who,page\nc1,1,1,p1\nc1,2,2,p1,x\nc1,3,3,p1\nc2,1,1,p1\nc2,2,2,p2\n"]]);
    expect(bundle.chains.map((c) => c.id)).toEqual(["t:c2"]);
    expect(bundle.chains[0].prov.map((p) => p.locator)).toEqual(["p1", "p2"]);
    expect(count("dangling-chain")).toBe(1);
  });

  it("refuses a misspelt chain order, kind, class or format", () => {
    const bad = mappingFor([
      { ...CHAINS, order: "student_first" as never },
      { ...NARRATORS, format: "xlsx" as never, fields: { c: { to: "tabaqa", scheme: "k", values: { x: 7 } }, r: { to: "opinion", kind: "grade" as never } } },
    ], { schemes: [{ id: "k", label: "K", classes: [{ ordinal: 1, label: "x" }] }] });
    expect(() => buildBundle(bad, [])).toThrow(/"order" must be[\s\S]*"xlsx"[\s\S]*class 7[\s\S]*kind "grade"/);
  });

  it("credits no book when two share the title a row gives", () => {
    const sources = ["s1", "s2"].map((id) => ({ id, title: "كتاب", licence: "x" }));
    const { bundle, count } = run(ONE, {}, [[OPINIONS, "who,critic,text,book\n1,c,x,كتاب\n1,c,y,s2\n"]], { sources });
    expect(bundle.opinions.map((o) => o.prov[0].sourceId)).toEqual(["t:s2"]);
    expect(count("no-provenance")).toBe(1);
  });

  it("does not give one book's page to a column from another book", () => {
    const { bundle } = run("id,name,teachers,students,death,page\n1,a,-,-,x,p9\n", {
      fields: { ...NARRATORS.fields, death: { to: "death", source: "s2" }, page: { to: "locator" } },
    }, [], { sources: [{ id: "s1", title: "A" }, { id: "s2", title: "B" }] });
    expect(bundle.narrators[0].names[0].prov[0]).toMatchObject({ sourceId: "t:s1", locator: "p9" });
    expect(bundle.narrators[0].death[0].prov[0]).toEqual({ sourceId: "t:s2", recordRef: "n.csv#1" });
  });

  it("reads two opinion columns of one file", () => {
    const { critic: _, ...fields } = OPINIONS.fields;
    const second = { ...OPINIONS, fields: { ...fields, text: { to: "ignore" }, critic: { to: "text" } } };
    const csv = "who,critic,text,book\n1,second,first,s1\n";
    const { bundle } = run(ONE, {}, [[{ ...OPINIONS, fields: { ...fields, critic: { to: "ignore" } } }, csv], [second, csv]]);
    expect(bundle.opinions.map((o) => o.text).sort()).toEqual(["first", "second"]);
  });

  it("does not choose between two counts for one link", () => {
    const table: FileMapping = {
      path: "l.csv", entity: "link", defaultSource: "s1",
      fields: { t: { to: "teacherId" }, s: { to: "studentId" }, n: { to: "count" } },
    };
    const { bundle, count } = run(PEOPLE, {}, [[table, "t,s,n\n1,2,٣\n1,3,4\n1,3,5\n1,3,4\n"]]);
    expect(bundle.links.map((l) => l.count)).toEqual([3, undefined]);
    expect(count("count-conflict")).toBe(1);
  });

  it("gives identical bytes on every run, and the committed fixture is that output", () => {
    const mapping = JSON.parse(readFileSync(path.join(FIXTURES, "source/mapping.json"), "utf8")) as Mapping;
    const once = () => serializeBundle(buildBundle(mapping, mapping.files.map((f) =>
      readTable(readFileSync(path.join(FIXTURES, "source", f.path), "utf8"), f.path.endsWith("json") ? "json" : "csv", f.recordsPath))).bundle);
    expect(once()).toBe(once());
    expect(once()).toBe(readFileSync(path.join(FIXTURES, "bundle.json"), "utf8"));
  });
});

describe("inspectTable", () => {
  it("shows fill, blanks, shapes and id lists", () => {
    const table = readTable('id,death,t\n1,150 هـ,"[1, 2]"\n2,-,"[3]"\n3,٩٠ هـ,-\n4,,-\n', "csv");
    const [id, death, teachers] = inspectTable(table);
    expect(id).toMatchObject({ filled: 4, distinct: 4, idList: false });
    expect(death).toMatchObject({ filled: 3, missingMarkers: [{ value: "-", count: 1 }] });
    expect(death.shapes[0]).toEqual({ shape: "N هـ", count: 2 });
    expect(teachers.idList).toBe(true);
  });
});
