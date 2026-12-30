// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createRepository } from "@/lib/rijal/repository";
import type { Narrator, RijalBundle } from "@/lib/rijal/types";

const fixture = JSON.parse(readFileSync(path.join(process.cwd(), "tests/fixtures/rijal/bundle.json"), "utf8")) as RijalBundle;
const repository = createRepository(fixture);
const id = (n: number) => `demo:n${String(n).padStart(2, "0")}`;

describe("fixture", () => {
  it("is synthetic and holds the awkward cases", () => {
    expect(fixture.dataset.synthetic).toBe(true);
    expect(fixture.narrators).toHaveLength(40);
    expect(fixture.narrators.every((n) => n.display.startsWith("راوٍ "))).toBe(true);
    expect(repository.ego(id(6))!.center).toMatchObject({ studentCount: 30, teacherCount: 4 });
    expect(repository.ego(id(40))!.center).toMatchObject({ studentCount: 0, teacherCount: 0 });
    expect(fixture.schemes).toHaveLength(2);
    expect(fixture.chains[0].gapsAfter).toHaveLength(1);
  });
});

describe("search", () => {
  const ids = (q: string) => repository.search(q, 50).items.map((c) => c.id);

  it("ignores vowel marks on either side", () => {
    expect(ids("راو حاء")).toEqual([id(6)]);
    expect(ids("رَاوٍ حَاء")).toEqual([id(6)]);
  });

  it("ignores honorific signs and pasted direction marks", () => {
    expect(ids("\u200fراو حاء \u0613")).toEqual([id(6)]);
  });

  it("treats ابن as بن, and أبي and أبا as أبو", () => {
    expect(ids("ابن")).toEqual(ids("بن"));
    expect(ids("بن").sort()).toEqual([id(12), id(8)].sort());
    expect(ids("أبي تجربة 6")).toEqual([id(6)]);
    expect(ids("أبا تجربة 6")).toEqual([id(6)]);
  });

  it("needs every word to match one narrator, and puts an exact name first", () => {
    expect(ids("راوٍ خ تجربة")).toEqual([]);
    expect(ids("راوٍ أ")[0]).toBe(id(1));
  });

  it("returns people of one name separately, each saying so", () => {
    const found = repository.search("راوٍ ه").items.filter((c) => c.homonymCount === 1);
    expect(found.map((c) => c.id)).toEqual([id(26), id(27)]);
    expect(found[0].death).not.toEqual(found[1].death);
  });

  it("finds nothing for an empty or punctuation-only query", () => {
    expect(repository.search(" ، ")).toEqual({ total: 0, items: [] });
  });
});

describe("ego", () => {
  it("orders by recorded count, then name, then id, and pages without overlap", () => {
    const first = repository.ego(id(6), { side: "students", limit: 20 })!.students!;
    const rest = repository.ego(id(6), { side: "students", limit: 20, offset: 20 })!.students!;
    expect(first.items.slice(0, 2).map((i) => i.card.id)).toEqual([id(20), id(21)]);
    const all = [...first.items, ...rest.items].map((i) => i.card.id);
    expect(new Set(all).size).toBe(30);
    expect(first.total).toBe(30);
  });

  it("puts the chosen scheme first and unknown classes last", () => {
    const students = repository.ego(id(6), { side: "students", limit: 50, scheme: "demo:a" })!.students!.items;
    const known = students.map((s) => s.card.tabaqat.some((t) => t.schemeId === "demo:a"));
    expect(known.indexOf(false)).toBeGreaterThan(0);
    expect(known.slice(known.indexOf(false)).every((k) => !k)).toBe(true);
  });

  it("says who stated a link and where", () => {
    const { items } = repository.ego(id(6), { side: "students" })!.students!;
    expect(items[0].link).toMatchObject({ statedBy: ["teacher", "student", "table"], count: 5 });
    expect(items[0].link.prov).toHaveLength(3);
  });

  it("returns null for an unknown id", () => {
    expect(repository.ego("demo:nope")).toBeNull();
  });
});

describe("path", () => {
  const computed = (a: number, b: number, limits = {}) => repository.path(id(a), id(b), limits)!.computed!;

  it("finds a path, always listed from teacher to student", () => {
    const down = computed(39, 6);
    const up = computed(6, 39);
    expect(down).toEqual(up);
    expect(down.status === "found" && down.nodes.map((n) => n.id)).toEqual([id(39), id(5), id(1), id(6)]);
  });

  it("ends on a cycle, and says none for an isolated narrator", () => {
    expect(computed(9, 40)).toEqual({ status: "none" });
    expect(computed(10, 9)).toMatchObject({ status: "found" });
  });

  it("does not call an unfinished search 'none'", () => {
    expect(computed(39, 38, { maxVisits: 2 })).toEqual({ status: "limit" });
    expect(computed(39, 38, { maxDepth: 2 })).toEqual({ status: "limit" });
  });

  it("answers with the recorded chain when there is one", () => {
    const result = repository.path(id(6), id(38))!;
    expect(result.computed).toBeNull();
    expect(result.chains[0].nodes.map((n) => n.id)).toEqual([id(6), id(12), id(37), id(38)]);
    expect(result.chains[0].gapsAfter[0].index).toBe(1);
  });
});

/** 20,000 invented narrators with one hub of 1,000 students. */
export function largeBundle(size = 20_000): RijalBundle {
  const prov = [{ sourceId: "big:s", recordRef: "big#1" }];
  const syllables = ["با", "تا", "ثا", "جا", "حا", "خا", "دا", "ذا", "را", "زا"];
  const word = (n: number) => [...String(n % 1000)].map((d) => syllables[Number(d)]).join("");
  const key = (n: number) => `big:${n}`;
  const narrators: Narrator[] = Array.from({ length: size }, (_, n) => {
    const display = `راوٍ ${word(n)} بن ${word(n * 7)} بن ${word(n * 13)} التجريبي`;
    return {
      id: key(n), externalId: String(n), display, names: [{ kind: "full", raw: display, prov }],
      birth: [], death: [{ raw: `سنة تجريبية ${n}`, prov }], tabaqat: [], places: [], notes: [],
    };
  });
  const links = new Map<string, RijalBundle["links"][number]>();
  const add = (t: number, s: number) => {
    if (t !== s) links.set(`${t}>${s}`, { teacherId: key(t), studentId: key(s), statedBy: ["table"], prov });
  };
  for (let s = 1; s <= 1000; s++) add(0, s);
  for (let n = 0; n < size; n++) for (let i = 1; i <= 6; i++) add(n, (n * 31 + i * 977) % size);
  return {
    formatVersion: 1, dataset: { id: "big", title: "Generated", version: "1", synthetic: true },
    sources: [{ id: "big:s", title: "Generated", licence: "CC0-1.0" }], schemes: [],
    narrators, opinions: [], links: [...links.values()], chains: [],
  };
}

describe("size", () => {
  it("answers in under 100 ms with 20,000 narrators", () => {
    const big = createRepository(largeBundle());
    const slowest = (run: () => unknown) => {
      run();
      return Math.max(...Array.from({ length: 5 }, () => {
        const start = performance.now();
        run();
        return performance.now() - start;
      }));
    };
    expect(big.search("راو").total).toBe(20_000);
    expect(big.ego("big:0")!.students!.total).toBeGreaterThanOrEqual(1000);
    expect(slowest(() => big.search("راو"))).toBeLessThan(100);
    expect(slowest(() => big.search("راو با بن التجريبي"))).toBeLessThan(100);
    expect(slowest(() => big.ego("big:0"))).toBeLessThan(100);
  });
});
