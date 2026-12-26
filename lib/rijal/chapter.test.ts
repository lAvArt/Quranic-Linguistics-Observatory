import { describe, expect, it } from "vitest";
import { chapter, CHAIN, knownOf, landOf, LINKS, OPENING, overlap, toCase, type Case } from "./chapter";
import { standing } from "./founded";
import ar from "@/messages/rijal/chapter.ar.json";
import en from "@/messages/rijal/chapter.en.json";

const { people, links, last } = chapter;

describe("the towns on the map", () => {
  it("are not named before they were founded", () => {
    expect(standing("QAHIRA_312E300N_S", 140)).toBe(false);
    expect(standing("QAHIRA_312E300N_S", 358)).toBe(true);
    expect(standing("BAGHDAD_443E333N_S", 113)).toBe(false);
    expect(standing("MAKKA_398E213N_S", 1)).toBe(true);
  });
});

describe("the chapter", () => {
  it("offers exactly one person each time whose years allow it", () => {
    for (const link of links) {
      const fit = link.among.filter((key) => overlap(people[link.younger], people[key]) > 0);
      expect(fit).toEqual([link.older]);
    }
  });

  it("joins every link to the next, back to the eldest", () => {
    links.forEach((link, i) => { if (i) expect(link.younger).toBe(links[i - 1].older); });
    expect(last.younger).toBe(links[links.length - 1].older);
    CHAIN.slice(1).forEach((key, i) => expect(overlap(people[CHAIN[i]], people[key])).toBeGreaterThan(0));
  });

  it("has one proof, one verdict and one companion, and always names the book", () => {
    for (const link of links) {
      expect(link.clues.filter((c) => c.proof)).toHaveLength(1);
      expect(link.clues.find((c) => c.proof)!.quotes.length).toBeGreaterThan(0);
    }
    expect(last.verdicts.filter((v) => v.right)).toHaveLength(1);
    expect(last.passage.among.filter((p) => p.right).map((p) => p.id)).toEqual([last.through]);
    const quotes = [...links.flatMap((l) => l.clues.flatMap((c) => c.quotes)), ...last.voices.map((v) => v.quote), last.passage.quote, last.passage.seal];
    for (const q of quotes) for (const lang of ["ar", "en"] as const) { expect(q[lang]).toBeTruthy(); expect(q.from[lang]).toBeTruthy(); }
  });

  it("says the same number of years as it draws", () => {
    for (const link of links) {
      const years = overlap(people[link.younger], people[link.older]), clue = link.clues.find((c) => c.id === "years")!;
      for (const lang of ["ar", "en"] as const) expect(clue.text[lang]).toContain(` ${years} `);
    }
  });

  it("gives both sides of the disagreement the same room", () => {
    expect(last.voices.filter((v) => v.side === "yes")).toHaveLength(last.voices.filter((v) => v.side === "no").length);
  });

  it("does not show a link as known before it is proven", () => {
    const seen: number[] = [knownOf(OPENING)];
    for (let at = 0; at < LINKS - 1; at++) for (const phase of ["who", "proof", "sealed"] as const) seen.push(knownOf({ at, phase, begun: true }));
    for (const phase of ["voices", "passage", "sealed"] as const) seen.push(knownOf({ at: LINKS - 1, phase, begun: true }));
    expect(seen).toEqual([1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 6]);
  });

  it("reads back what was saved, and nothing that does not fit", () => {
    const kept: Case = { at: 1, phase: "proof", begun: true };
    expect(toCase(JSON.parse(JSON.stringify(kept)))).toEqual(kept);
    for (const bad of [null, "x", {}, { at: 99 }, { at: 1.5 }, { at: -3 }]) expect(toCase(bad)).toBe(OPENING);
    expect(toCase({ at: LINKS - 1, phase: "who" }).phase).toBe("voices");
  });

  it("is drawn only where all its towns are", () => {
    const place = (id: string) => ({ id, ar: id, en: id, at: [0, 0] as [number, number], region: false, province: "", people: 1 });
    expect(landOf({ places: [], lights: [] })).toBeNull();
    const land = landOf({ places: chapter.stops.map((s) => place(s.place)), lights: [] })!;
    expect(land.years).toHaveLength(land.journey.stops.length);
  });

  it("says everything in both languages", () => expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort()));
});
