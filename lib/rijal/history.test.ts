// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { marksFor, unfold, type HistoryEvent } from "@/lib/rijal/history";
import type { Journey, Met, Stop, Traveller } from "@/lib/rijal/journey";

const file = (name: string) => JSON.parse(readFileSync(`public/rijal/history/${name}.json`, "utf8"));
const events = file("events") as HistoryEvent[];
const realms = file("realms") as { id: string; name: { ar: string; en: string }; from: number; to: number; rings: number[][] }[];
const onMap = ([x, y]: number[]) => x >= 0 && x <= 4096 && y >= 0 && y <= 2560;
const arabic = /[\u0600-\u06ff]/;
const latin = /[A-Za-z]/;

describe("the events", () => {
  it("each has a source, sane years, both languages and a place on the map", () => {
    expect(events.length).toBeGreaterThan(119);
    expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
    for (const e of events) {
      expect(e.source.name && e.source.ref, e.id).toBeTruthy();
      expect(e.source.url, e.id).toMatch(/^https:\/\//);
      expect(e.source.url, e.id).not.toContain("wikipedia.org");
      expect(e, e.id).not.toHaveProperty("hold");
      expect(e.year >= 1 && e.year <= 950 && (e.to ?? e.year) >= e.year && (e.to ?? e.year) <= e.year + 20, e.id).toBe(true);
      for (const text of [e.title, e.note, ...(e.disputed ? [e.disputed] : [])]) {
        expect(text.ar, e.id).toMatch(arabic);
        expect(text.ar, e.id).not.toMatch(latin);
        expect(text.en, e.id).toMatch(latin);
        expect(text.en, e.id).not.toMatch(/[\u0600-\u06ff]/);
      }
      expect(e.title.en.length, e.id).toBeLessThan(50);
      expect([1, 2, 3], e.id).toContain(e.weight);
      if (e.at) expect(onMap(e.at), e.id).toBe(true);
    }
  });

  it("leave no century empty", () => {
    for (let c = 0; c < 9; c++) expect(events.filter((e) => Math.floor((e.year - 1) / 100) === c).length, `century ${c + 1}`).toBeGreaterThan(5);
  });
});

describe("the realms", () => {
  it("each has two names, a span of years and rings on the map", () => {
    expect(new Set(realms.map((r) => r.id)).size).toBe(realms.length);
    for (const r of realms) {
      expect(r.name.ar, r.id).toMatch(arabic);
      expect(r.name.en, r.id).toMatch(latin);
      expect(r.from >= 1 && r.from <= r.to && r.to <= 950, r.id).toBe(true);
      expect(r.rings.length, r.id).toBeGreaterThan(0);
      for (const ring of r.rings) { expect(ring.length, r.id).toBeGreaterThan(5); expect(unfold(ring).every(onMap), r.id).toBe(true); }
    }
  });

  it("show one ruler of a land at a time", () => {
    const names = (year: number) => realms.filter((r) => r.from <= year && r.to >= year).map((r) => r.name.en);
    for (const year of [11, 41, 92, 200, 297, 358, 447, 583, 656, 803, 922]) {
      const all = names(year);
      expect(new Set(all).size, `${year}`).toBe(all.length);
    }
    expect(names(100)).toContain("Umayyad Caliphate");
    expect(names(100)).not.toContain("Abbasid Caliphate");
    expect(names(700)).toContain("Mamluks");
  });
});

it("unfolds a ring from its steps", () => {
  expect(unfold([10, 20, 5, 0, 0, -5])).toEqual([[10, 20], [15, 20], [15, 15]]);
});

describe("what a timeline holds", () => {
  const met = (id: string, died: number | null): Met => ({
    id, ar: `شخص ${id}`, en: `Person ${id}`, died, home: null, relation: "teacher", placeStated: true, quote: { ar: "", entry: "" }, about: { ar: null, en: null }, towns: [],
  });
  const stop = (place: string, people: Met[] = [], line: number[] = []): Stop => ({
    place, look: "town", year: null, title: null, text: null, quotes: [], people, leg: line.length ? { km: 1, line } : null,
  });
  const life = (born: number | null, died: number, ...stops: Stop[]): Journey => ({ id: "me", ar: "أنا", en: "Me", born, died, about: { ar: "", en: "" }, stops });
  const event = (id: string, year: number, weight: 1 | 2 | 3, at?: [number, number], to?: number): HistoryEvent => ({
    id, year, to, kind: "battle", at, title: { ar: id, en: id }, note: { ar: "", en: "" }, source: { name: "s", ref: "r" }, weight,
  });
  const traveller = (id: string, born: number, died: number, books: number): Traveller => [id, `شخص ${id}`, `Person ${id}`, born, died, 1, 0, books, 0];
  const ids = (marks: { id: string }[]) => marks.map((m) => m.id);

  it("keeps the great events of the lifetime, and one that was still going on at the birth", () => {
    const all = [event("before", 90, 3), event("long", 95, 3, undefined, 101), event("in", 120, 3), event("after", 161, 3)];
    expect(ids(marksFor(life(100, 160), all, []))).toEqual(["long", "in"]);
    expect(ids(marksFor(life(null, 160), all, []))).toEqual(["long", "in"]);
  });

  it("marks deaths of those he met as met, never his own, and says birth or death in the label", () => {
    const people = [traveller("me", 100, 160, 99), traveller("a", 60, 130, 5), traveller("s", 120, 190, 5), traveller("famous", 110, 150, 50)];
    const marks = marksFor(life(100, 160, stop("p", [met("a", 130), met("s", 190), met("x", null)])), [], people);
    expect(marks.find((m) => m.id === "died:a")).toMatchObject({ year: 130, met: true, person: "a", label: { ar: "وفاة شخص a", en: "Death of Person a" } });
    expect(marks.find((m) => m.id === "born:s")).toMatchObject({ year: 120, met: true });
    expect(marks.find((m) => m.id === "died:famous")).toMatchObject({ year: 150, met: false });
    expect(marks.some((m) => m.person === "me" || m.person === "x")).toBe(false);
  });

  it("holds at most forty, in order, spread over the life", () => {
    const all = [...Array.from({ length: 200 }, (_, i) => event(`e${i}`, 100 + (i % 80), i % 9 ? 1 : 2)), event("great", 101, 3)];
    const people = Array.from({ length: 300 }, (_, i) => traveller(`t${i}`, 100 + (i % 60), 130 + (i % 50), i));
    const marks = marksFor(life(100, 180, stop("p", Array.from({ length: 50 }, (_, i) => met(`t${i}`, 130 + (i % 50))))), all, people);
    expect(marks.length).toBe(40);
    expect(ids(marks)).toContain("great");
    expect(new Set(ids(marks)).size).toBe(40);
    expect(marks.map((m) => m.year)).toEqual(marks.map((m) => m.year).sort((a, b) => a - b));
    for (let y = 100; y < 180; y += 20) expect(marks.filter((m) => m.year >= y && m.year < y + 20).length, `${y}`).toBeGreaterThan(3);
  });

  it("prefers what happened near his places when there is not room for all", () => {
    const far = Array.from({ length: 60 }, (_, i) => event(`far${i}`, 101 + i, 1, [4000, 2500]));
    const near = event("near", 130, 1, [510, 500]);
    const places = [{ id: "p", ar: "", en: "", at: [500, 500] as [number, number], region: false, province: "", people: 0 }];
    expect(ids(marksFor(life(100, 165, stop("p")), [...far, near], [], places))).toContain("near");
    expect(ids(marksFor(life(100, 165, stop("p", [], [100, 100, 500, 500])), [...far, near], []))).toContain("near");
  });
});
