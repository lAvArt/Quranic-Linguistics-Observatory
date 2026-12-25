// @vitest-environment node
import { describe, expect, it } from "vitest";
import { across, answerOf, choicesFor, earned, lifeOf, NEW, nextRound, picture, questions, remember, rewards, rewardsAcross, sectors, toLife, toProgress, wordQuestions, type Life, type Progress } from "@/lib/rijal/game";
import type { Journey, Kind, Met, Stop } from "@/lib/rijal/journey";

/* Invented people only. */

const person = (id: string, more: Partial<Met> = {}): Met => ({
  id, ar: `شخص ${id}`, en: `Person ${id}`, died: null, home: null, relation: "teacher", placeStated: true, quote: { ar: "نص", entry: "fx" }, about: { ar: null, en: null }, towns: [], ...more,
});
const stop = (place: string, year: number | null, people: Met[] = [], kind?: Kind): Stop => ({ place, look: "town", year, kind, title: null, text: null, quotes: [{ ar: "نص", entry: "fx" }], people, leg: { km: 100, line: [] } });
const life = (id: string, stops: Stop[], born: number | null = 100, died = 170): Journey => ({ id, ar: id, en: id, born, died, about: { ar: "", en: "" }, stops });
const at = (change: Partial<Progress>): Progress => ({ ...NEW, ...change });

const long = life("long", [
  stop("a", 100),
  stop("b", null, [person("1"), person("2")]),
  stop("c", 130, [person("3"), person("4", { placeStated: false })]),
  stop("b", null, [person("5")]),
  stop("d", 170),
]);
const all: Progress = { reached: 4, met: ["1", "2", "3", "4", "5"], placed: ["1", "2", "3", "5"], read: [0, 1, 2, 3, 4], dived: ["a", "c", "d"], recalled: ["order:c>d", "order:a>c", "when:c:130"] };
const short = life("short", [stop("a", null), stop("b", null), stop("c", null)], null);
const part = (journey: Journey, progress: Progress, key: string) => picture(journey, progress).parts.find((p) => p.key === key);

describe("saves", () => {
  it("still loads the first kind, and makes anything else safe", () => {
    expect(toProgress({ reached: 3, met: ["1"], placed: ["1"] })).toEqual({ reached: 3, met: ["1"], placed: ["1"], read: [], dived: [], recalled: [] });
    expect(toProgress({ reached: "3", met: "x", placed: [1, "2", "2"], read: [-1, 2, "4"], dived: null })).toEqual({ ...NEW, placed: ["2"], read: [2] });
    for (const raw of [null, undefined, 4, "x", []]) expect(toProgress(raw)).toEqual(NEW);
    expect(toLife({ id: "x" })).toBeNull();
    expect(toLife(JSON.parse(JSON.stringify(lifeOf(long, all))))).toEqual(lifeOf(long, all));
  });
});

describe("the picture", () => {
  it("is blank at first and whole at the end", () => {
    expect(picture(long, NEW)).toMatchObject({ share: 0, next: { kind: "start", stop: 0, place: "a" } });
    const done = picture(long, all);
    expect(done.parts.map((p) => [p.key, p.have, p.all])).toEqual([["places", 5, 5], ["people", 5, 5], ["words", 5, 5], ["times", 3, 3], ["memory", 7, 7]]);
    expect(done.share).toBe(1);
    expect(done.next).toBeNull();
  });

  it("leaves out the parts a life has nothing of, and can still be completed", () => {
    expect(picture(short, NEW).parts.map((p) => p.key)).toEqual(["places", "words"]);
    const done = at({ reached: 2, read: [0, 1, 2] });
    expect(picture(short, done)).toMatchObject({ share: 1, next: null });
    expect(earned(short, done).map((r) => r.id)).toEqual(["road", "life"]);
  });

  it("has no memory part where nothing can be asked", () => {
    expect(part(life("x", [stop("a", null, [person("1"), person("2")])]), NEW, "memory")).toBeUndefined();
    expect(part(short, NEW, "memory")).toBeUndefined();
  });

  it("ignores what does not belong to this life, and stops beyond its end", () => {
    const odd = picture(short, at({ reached: 40, met: ["zz"], read: [0, 1, 2, 9], placed: ["zz"], dived: ["q"] }));
    expect(odd).toMatchObject({ share: 1, next: null });
  });

  it("does not count words or years of places not reached", () => {
    const early = at({ reached: 0, read: [2], dived: ["a", "c"] });
    expect(part(long, early, "words")!.have).toBe(0);
    expect(part(long, early, "times")!.have).toBe(1);
  });

  it("counts the years of a place once, however often he was there", () => {
    const twice = life("x", [stop("a", 110), stop("b", null), stop("a", 120)]);
    expect(part(twice, at({ reached: 0, dived: ["a"] }), "times")).toMatchObject({ have: 1, all: 1 });
  });

  it("lays every stop out as a sector, with null where there is nothing to find", () => {
    const [, b, c] = sectors(long, at({ reached: 1, met: ["1"], placed: ["1"], read: [1] }));
    expect(b).toEqual({ stop: 1, reached: true, read: true, time: null, recalled: null, people: [{ id: "1", met: true, placed: true }, { id: "2", met: false, placed: false }] });
    expect(c).toMatchObject({ reached: false, read: false, time: false, recalled: false });
    expect(c.people[1].placed).toBeNull();
  });
});

describe("what is missing", () => {
  it("says what is left where the player stands, then the road, then what was passed by, then memory", () => {
    const next = (change: Partial<Progress>) => picture(long, at(change)).next;
    expect(next({ reached: 1, met: ["1"] })).toEqual({ kind: "person", stop: 1, place: "b", count: 1 });
    expect(next({ reached: 1, met: ["1", "2"] })).toEqual({ kind: "words", stop: 1, place: "b", count: 1 });
    expect(next({ reached: 2, met: ["3", "4"], read: [2] })).toEqual({ kind: "time", stop: 2, place: "c", count: 1 });
    expect(next({ reached: 2, met: ["3", "4"], read: [2], dived: ["c"] })).toEqual({ kind: "road", stop: 3, place: "b", count: 2 });
    expect(next({ ...all, met: ["1", "3", "4", "5"] })).toEqual({ kind: "person", stop: 1, place: "b", count: 1 });
    expect(next({ ...all, placed: ["1"] })).toMatchObject({ kind: "memory", count: 3 });
    expect(next({ ...all, recalled: [] })).toMatchObject({ kind: "memory", count: 3 });
  });

  it("gathers what is open by place, and only counts what lies ahead", () => {
    const people = part(long, at({ reached: 3, met: ["1"] }), "people")!;
    expect(people.open).toEqual([{ stop: 1, place: "b", count: 2 }, { stop: 2, place: "c", count: 2 }]);
    expect(part(long, at({ reached: 1 }), "people")).toMatchObject({ open: [{ place: "b", count: 2 }], ahead: 3 });
  });

  it("puts what is still to be remembered as a question, without its place", () => {
    const memory = part(long, at({ reached: 1, met: ["1", "2"], placed: ["2"] }), "memory")!;
    expect(memory).toMatchObject({ have: 1, all: 7, ahead: 5 });
    expect(memory.open).toMatchObject([{ stop: 1, place: null, question: { key: "who:1" } }]);
  });
});

describe("what the books do not tell", () => {
  it("lists undated stops, meetings without a place and long silences, and none of it counts as missing", () => {
    const { silent, share } = picture(long, all);
    expect(share).toBe(1);
    expect(silent).toEqual([
      { kind: "year", seen: true, stop: 1, place: "b" }, { kind: "year", seen: true, stop: 3, place: "b" },
      { kind: "place", seen: true, stop: 2, person: { id: "4", ar: "شخص 4", en: "Person 4" } },
      { kind: "gap", seen: true, from: 100, to: 130, loose: 1 }, { kind: "gap", seen: true, from: 130, to: 170, loose: 1 },
    ]);
  });

  it("keeps back what the player has not come to yet", () => {
    expect(picture(long, at({ reached: 1 })).silent.map((s) => s.seen)).toEqual([true, false, false, false, false]);
  });

  it("says when the birth is not recorded, and measures no silence from it", () => {
    expect(picture(short, NEW).silent.map((s) => s.kind)).toEqual(["birth", "year", "year", "year"]);
  });

  it("takes the year of a birth or death stop from the life, and measures from the last stop to the death", () => {
    const x = life("x", [stop("a", null, [], "born"), stop("b", 105), stop("c", null)], 100, 150);
    expect(picture(x, NEW).silent).toEqual([{ kind: "year", seen: false, stop: 2, place: "c" }, { kind: "gap", seen: false, from: 105, to: 150, loose: 1 }]);
    expect(part(x, NEW, "times")!.all).toBe(2);
    const y = life("y", [stop("a", 148), stop("b", null, [], "died")], 140, 150);
    expect(picture(y, NEW).silent).toEqual([]);
  });
});

describe("questions for the memory", () => {
  const keys = (journey: Journey) => questions(journey).map((q) => q.key);
  const find = (journey: Journey, key: string) => questions(journey).find((q) => q.key === key)!;
  const words = (s: Stop, ...ar: string[]): Stop => ({ ...s, quotes: ar.map((text) => ({ ar: text, entry: "fx" })) });

  it("asks where someone was met only when the place is stated and is the only one", () => {
    expect(keys(long)).toEqual(["who:1", "who:2", "who:3", "who:5", "order:c>d", "order:a>c", "when:c:130"]);
    expect(keys(life("x", [stop("a", null, [person("1")]), stop("b", null, [person("1")])]))).toEqual([]);
  });

  it("asks where a thing was done only when no other stop fits", () => {
    expect(keys(life("x", [stop("a", null, [], "studied"), stop("b", null, [], "judged"), stop("c", null, [], "visited"), stop("d", null, [], "lived")]))).toEqual(["deed:studied", "deed:judged"]);
    expect(keys(life("x", [stop("a", null, [], "studied"), stop("b", null, [], "studied")]))).toEqual([]);
    expect(keys(life("x", [stop("a", null, [], "studied"), stop("b", null, [person("1")])]))).toEqual(["who:1"]);
    expect(keys(life("x", [stop("a", null, [], "settled"), stop("b", null, [], "lived")]))).toEqual([]);
    expect(keys(life("x", [stop("a", null, [], "taught"), stop("b", null), stop("a", null, [], "taught")]))).toEqual(["deed:taught"]);
  });

  it("asks which came first only of recorded, different years, and of places he was in once", () => {
    const order = (...stops: Stop[]) => keys(life("x", stops)).filter((k) => k.startsWith("order"));
    expect(order(stop("a", 120), stop("b", 121))).toEqual(["order:a>b"]);
    expect(order(stop("a", 120), stop("b", 120))).toEqual([]);
    expect(order(stop("a", 120), stop("b", null))).toEqual([]);
    expect(order(stop("a", 120), stop("b", 130), stop("a", null))).toEqual([]);
    expect(order(stop("a", 100, [], "born"), stop("b", 170, [], "died"))).toEqual([]);
    expect(order(stop("a", 120), stop("b", 190))).toEqual([]);
  });

  it("asks about a year with others well apart and inside the life, or not at all", () => {
    for (const [born, died, year] of [[100, 170, 130], [100, 170, 101], [100, 170, 169], [null, 170, 150], [100, 125, 112]] as const) {
      const [q] = questions(life("x", [stop("a", year), stop("b", null)], born, died)).filter((x) => x.kind === "when");
      expect(q.years).toContain(year);
      q.years.forEach((y, i) => { expect(y).toBeGreaterThanOrEqual(born ?? died - 60); expect(y).toBeLessThanOrEqual(died); if (i) expect(y - q.years[i - 1]).toBeGreaterThanOrEqual(10); });
    }
    expect(keys(life("x", [stop("a", 104), stop("b", null)], 100, 108))).toEqual([]);
    expect(keys(life("x", [stop("a", 120), stop("b", null), stop("a", 150)]))).toEqual([]);
    expect(keys(life("x", [stop("a", 100, [], "born"), stop("a", 170, [], "died")]))).toEqual([]);
  });

  it("asks how a road was travelled only when the words belong to that road alone", () => {
    const by = (place: string, ar?: string): Stop => ({ ...stop(place, null), leg: { km: 1, line: [], how: "sea", words: ar ? { ar, entry: "fx" } : undefined } });
    const sea = life("x", [stop("a", null), by("b", "ركب البحر"), stop("c", null)]);
    expect(keys(sea)).toEqual(["how:b:sea"]);
    expect(choicesFor(sea, NEW, questions(sea)[0]).sort()).toEqual(["foot", "mule", "sea"]);
    expect(keys(life("x", [stop("a", null), by("b", "ركب البحر"), by("c", "ركب البحر")]))).toEqual([]);
    expect(keys(life("x", [stop("a", null), by("b")]))).toEqual([]);
  });

  it("asks about words only when they name none of his places, and never cuts them", () => {
    const of = (...ar: string[]) => wordQuestions(life("x", [words(stop("a", null), ...ar), stop("b", null)]), (id) => ({ a: "البلدة", b: "القرية" })[id] ?? id).filter((q) => q.place === "a").map((q) => q.quotes[0].ar);
    expect(of("أقام هناك سنين طويلة")).toEqual(["أقام هناك سنين طويلة"]);
    for (const named of ["أقام في البلدة سنين طويلة", "وكان بالبلدة سنين طويلة", "الشيخ البلدي أقام سنين طويلة", "جاء من القَرْيَةِ وأقام سنين"]) expect(of(named)).toEqual([]);
    expect(of("أقام هناك")).toEqual([]);
    expect(of("أقام في البلدة سنين طويلة", "ثم أقام هناك حتى كبر")).toEqual(["ثم أقام هناك حتى كبر"]);
    const twice = life("x", [words(stop("a", null), "أقام هناك سنين طويلة"), words(stop("b", null), "أقام هناك سنين طويلة")]);
    expect(wordQuestions(twice, (id) => `بلدة ${id}`)).toEqual([]);
  });

  it("offers a land only against lands that do not lie in it, and a town only against towns", () => {
    const x = life("x", [stop("a", null, [], "studied"), stop("region:مصر", null, [], "taught"), stop("region:الصعيد", null), stop("region:اليمن", null), stop("b", null)]), end = at({ reached: 4 });
    expect(choicesFor(x, end, find(x, "deed:studied")).sort()).toEqual(["a", "b"]);
    expect(choicesFor(x, end, find(x, "deed:taught")).sort()).toEqual(["region:اليمن", "region:مصر"]);
    expect(keys(life("y", [stop("a", null, [], "studied"), stop("region:مصر", null, [], "taught")]))).toEqual([]);
  });

  it("asks only about what was seen, four at most, new things first and then the longest ago", () => {
    const round = (p: Progress) => nextRound(long, p).map((q) => q.key);
    expect(round(NEW)).toEqual([]);
    expect(round(at({ reached: 1 }))).toEqual([]);
    expect(round(at({ reached: 1, met: ["1"] }))).toEqual(["who:1"]);
    const whole = { ...all, placed: [], recalled: [] };
    expect(round(whole)).toHaveLength(4);
    expect(round({ ...whole, placed: ["1", "2", "3"] })).toContain("who:5");
    expect(round({ ...all, placed: ["2", "3", "5"] })[0]).toBe("who:1");
    expect(round({ ...all, placed: ["5", "3", "2", "1"] })).toContain("who:5");
  });

  it("does not ask two things of the same years in one round", () => {
    const x = life("x", [stop("a", 110), stop("b", 140)]);
    expect(questions(x)).toHaveLength(3);
    const dated = nextRound(x, at({ reached: 1 })).map((q) => q.kind);
    expect(dated.includes("order") ? dated : ["order"]).toEqual(["order"]);
  });

  it("keeps a right answer where it belongs, once, and a life can be completed by answering", () => {
    expect(remember(at({ placed: ["1", "2"] }), "who:1").placed).toEqual(["2", "1"]);
    expect(remember(at({ recalled: ["deed:died"] }), "deed:died").recalled).toEqual(["deed:died"]);
    let p: Progress = { ...all, placed: [], recalled: [] };
    for (let i = 0; i < 9; i++) for (const q of nextRound(long, p)) { expect(choicesFor(long, p, q)).toContain(answerOf(q)); p = remember(p, q.key); }
    expect(picture(long, p).share).toBe(1);
  });
});

describe("rewards", () => {
  const ids = (before: Progress, after: Progress) => rewards(before, after, long).map((r) => r.id);

  it("gives nothing for nothing, and nothing twice", () => {
    expect(ids(NEW, NEW)).toEqual([]);
    expect(ids(all, all)).toEqual([]);
    expect(ids(NEW, at({ reached: 1, met: ["1"] }))).toEqual([]);
  });

  it("tells a town where everyone is met from one that is fully known", () => {
    const b = { reached: 3, met: ["1", "2", "5"] };
    expect(ids(at({ reached: 3, met: ["1", "2"] }), at(b))).toEqual(["company:b"]);
    expect(ids(at({ ...b, read: [1] }), at({ ...b, read: [1, 3] }))).toEqual(["town:b"]);
  });

  it("waits with a town until every stay there was seen", () => {
    expect(earned(long, at({ reached: 1, met: ["1", "2", "5"], read: [1] }))).toEqual([]);
  });

  it("marks the whole road, all teachers, all that can be remembered, and the whole life", () => {
    expect(rewards(at({ reached: 3 }), at({ reached: 4 }), long)).toMatchObject([{ kind: "road", from: "a", to: "d", km: 500, stops: 5 }]);
    expect(ids({ ...all, placed: ["1", "2", "3"] }, all)).toEqual(["recall", "life"]);
    expect(earned(long, at({ met: all.met })).map((r) => r.id)).toEqual(["teachers"]);
  });
});

describe("across lives", () => {
  const known = (id: string, more: Partial<Life> = {}): Life => ({ id, ar: id, en: id, born: null, died: 200, whole: true, share: 1, parts: [], first: "a", places: [], met: [], ...more });
  const meets = (id: string, place: string | null) => ({ id, ar: id, en: id, place, relation: "teacher" as const });

  it("sees two lives that met, once, and only when the other was travelled to its end", () => {
    const one = known("x", { met: [meets("y", "b")] }), other = known("y", { met: [meets("x", "b")] });
    expect(across([one, { ...other, whole: false, met: [] }])).toEqual([]);
    expect(across([one, other])).toEqual([{ id: "meeting:x+y", kind: "meeting", place: "b", relation: "teacher", people: [{ id: "x", ar: "x", en: "x" }, { id: "y", ar: "y", en: "y" }] }]);
    expect(rewardsAcross([one], [one, other])).toHaveLength(1);
    expect(rewardsAcross([one, other], [one, other])).toEqual([]);
  });

  it("sees a town with several people known from more than one life", () => {
    const one = known("x", { places: ["a"], met: [meets("p", "a"), meets("q", "a"), meets("r", null)] });
    expect(across([one])).toEqual([]);
    const [town] = across([one, known("y", { places: ["a"] })]);
    expect(town).toMatchObject({ kind: "shared", place: "a" });
    expect(town.people.map((p) => p.id)).toEqual(["x", "p", "q", "y"]);
  });

  it("sees a generation only from recorded births, and gives the years all were alive", () => {
    const three = [known("x", { born: 100, died: 170 }), known("y", { born: 110, died: 160 }), known("z", { born: 120, died: 190 })];
    expect(across(three)).toMatchObject([{ id: "generation:z", from: 120, to: 160 }]);
    expect(across([...three.slice(0, 2), known("z", { died: 165 })])).toEqual([]);
    expect(across([...three, known("w", { born: 165, died: 200 })])).toMatchObject([{ id: "generation:z" }, { id: "generation:w", from: 165, to: 170 }]);
    expect(across([...three, known("w", { born: 130, died: 200 })])).toMatchObject([{ id: "generation:w", from: 130, to: 160 }]);
  });
});
