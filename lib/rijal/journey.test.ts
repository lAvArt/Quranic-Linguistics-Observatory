// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readJourneyFile } from "@/lib/rijal/access";
import { aliveIn, dateOf, datedAbout, sceneYears, type Stop } from "@/lib/rijal/journey";

const stop = (year: number | null, ...deaths: [number | null, boolean][]): Stop => ({
  place: "p", look: "town", year, title: { ar: "", en: "" }, text: { ar: "", en: "" }, quotes: [], leg: null,
  people: deaths.map(([died, placeStated], i) => ({
    id: String(i), ar: "", en: "", died, placeStated, home: null, relation: "teacher", quote: { ar: "", entry: "" }, about: { ar: null, en: null }, towns: [],
  })),
});

describe("what is said about dates", () => {
  it("gives the source's year, else the earliest death among teachers met there, else nothing", () => {
    expect(dateOf(stop(209, [215, true]))).toEqual({ kind: "year", year: 209 });
    expect(dateOf(stop(null, [215, true], [213, true]))).toEqual({ kind: "by", year: 213 });
    expect(dateOf(stop(null))).toEqual({ kind: "none" });
  });

  it("goes by the latest year the books give for a teacher's death", () => {
    const s = stop(null, [212, true]);
    s.people[0].diedBy = 214;
    expect(dateOf(s)).toEqual({ kind: "by", year: 214 });
  });

  it("draws nothing from a meeting whose place the source does not give", () => {
    expect(dateOf(stop(null, [213, false], [null, true]))).toEqual({ kind: "none" });
  });

  it("never lights a year in which a teacher he has still to meet is dead, and never goes back", () => {
    const years = sceneYears([stop(210), stop(null, [214, true]), stop(null, [213, true]), stop(null, [220, true]), stop(250)], 194);
    expect(years).toEqual([210, 211, 212, 216, 250]);
  });

  it("spreads undated stops between recorded years, never in childhood, and holds the last one after them", () => {
    expect(sceneYears([stop(194), stop(null), stop(null), stop(209), stop(null)], 194)).toEqual([194, 207, 208, 209, 209]);
    expect(sceneYears([stop(200), stop(null), stop(210)], 170)).toEqual([200, 205, 210]);
    const undated = sceneYears([stop(null), stop(null), stop(null)], null, 58);
    expect(undated.every((y, i) => y > 12 && y < 58 && (i === 0 || y >= undated[i - 1]))).toBe(true);
  });

  it("says \"about\" only between two recorded years of travel that lie close together", () => {
    const life = [stop(194), stop(null), stop(209), stop(null), stop(220), stop(null), stop(250), stop(null)];
    expect(life.map((_, i) => datedAbout(life, 194, i))).toEqual([true, false, true, true, true, false, true, false]);
  });

  it("gives no latest year when it is not before his own death", () => {
    expect(dateOf(stop(null, [303, true]), 302)).toEqual({ kind: "none" });
  });
});

it("takes a person as alive from the recorded birth, or for sixty years before the death", () => {
  expect([aliveIn(150, 151, 200), aliveIn(151, 151, 200), aliveIn(201, 151, 200), aliveIn(139, 0, 200), aliveIn(140, 0, 200)]).toEqual([false, true, false, false, true]);
});

describe("journey files", () => {
  it("serves nothing when off or in production, and never leaves its folder", async () => {
    expect(await readJourneyFile("world", {})).toBeNull();
    expect(await readJourneyFile("world", { RIJAL_DATA_MODE: "fixture", VERCEL_ENV: "production" })).toBeNull();
    expect(await readJourneyFile("../bundle", { RIJAL_DATA_MODE: "fixture" })).toBeNull();
    expect(await readJourneyFile("nobody", { RIJAL_DATA_MODE: "fixture" })).toBeNull();
    expect(JSON.parse((await readJourneyFile("fx-second-old", { RIJAL_DATA_MODE: "fixture" }))!).id).toBe("fx-second");
    expect(JSON.parse((await readJourneyFile("world", { RIJAL_DATA_MODE: "fixture" }))!).places).toHaveLength(3);
  });
});
