// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CITIES, phaseOf, planOf } from "@/components/rijal/journey/cityplans";
import { dice } from "@/components/rijal/journey/atmosphere";
import raw from "./cities.json";
import shores from "./shores.json";
import { noteOf, type CityFile } from "./cities";

const file = raw as unknown as CityFile, ARABIC = /[\u0600-\u06ff]/, LATIN = /[A-Za-z]/;

describe("what is recorded of the cities", () => {
  it("gives every feature a span of years, words in both languages and a source with an address", () => {
    for (const city of file.cities) {
      expect(city.features.length, city.id).toBeGreaterThan(1);
      expect(new Set(city.features.map((f) => f.id)).size, city.id).toBe(city.features.length);
      for (const f of city.features) {
        expect(f.from, `${city.id} ${f.id}`).toBeGreaterThan(0);
        if (f.to !== undefined) expect(f.to, `${city.id} ${f.id}`).toBeGreaterThan(f.from);
        expect(f.ar).toMatch(ARABIC); expect(f.en).toMatch(LATIN); expect(f.en).not.toMatch(ARABIC);
        expect(f.sources.length, `${city.id} ${f.id}`).toBeGreaterThan(0);
        for (const { id } of f.sources) { expect(file.sources[id]?.name, id).toBeTruthy(); expect(file.sources[id].url ?? "https://", id).toMatch(/^https:\/\//); }
      }
    }
  });

  it("has a note for each form of a city, in order, and no source nobody uses", () => {
    for (const { id, phases } of file.cities) {
      expect(phases.map((p) => p.from), id).toEqual([...phases.map((p) => p.from)].sort((a, b) => a - b));
      for (const p of phases) { expect(p.ar).toMatch(ARABIC); expect(p.en).toMatch(LATIN); expect(p.ar.length).toBeLessThan(420); }
    }
    const used = new Set(file.cities.flatMap((c) => c.features.flatMap((f) => f.sources.map((s) => s.id))));
    expect(Object.keys(file.sources).filter((id) => !used.has(id))).toEqual([]);
  });

  it("changes the models in the same years as the notes", () => {
    expect(Object.keys(CITIES).sort()).toEqual(file.cities.map((c) => c.id).sort());
    for (const { id, phases } of file.cities) expect(CITIES[id].from, id).toEqual(phases.map((p) => p.from));
  });

  it("never rests on Wikipedia alone, and names its sources in both languages", () => {
    for (const c of file.cities) for (const f of c.features) expect(f.sources.some((s) => !s.id.startsWith("w-")), `${c.id} ${f.id}`).toBe(true);
    for (const [id, { ar }] of Object.entries(file.sources)) expect(ar, id).toMatch(ARABIC);
  });

  it("uses Arabic quotation marks in Arabic", () => {
    for (const c of file.cities) for (const { ar } of [...c.features, ...c.phases]) expect(ar).not.toMatch(/["'“”]/);
  });
});

describe("a note for a place and a year", () => {
  it("speaks of what stood then", () => {
    expect(noteOf(file, "DIMASHQ_363E335N_S", 60).en).toContain("not yet built");
    expect(noteOf(file, "DIMASHQ_363E335N_S", 200).en).toContain("al-Walid finished in 96");
    expect(noteOf(file, "BAGHDAD_443E333N_S", 100).en).toContain("village");
    expect(noteOf(file, "BAYTMAQDIS_352E317N_S", 71).en).not.toContain("octagon");
  });
  it("knows how the two mosques grew", () => {
    expect(noteOf(file, "MADINA_396E244N_S", 20).en).toContain("palm trunks");
    expect(noteOf(file, "MADINA_396E244N_S", 60).en).toContain("teak");
    expect(noteOf(file, "MAKKA_398E213N_S", 20).en).toContain("no porticoes yet");
    expect(noteOf(file, "MAKKA_398E213N_S", 100).en).toContain("the first porticoes");
  });
  it("says so when no plan is known", () => {
    const note = noteOf(file, "nowhere", 200);
    expect(note.known).toBe(false);
    expect(note.sources).toEqual([]);
  });
});

describe("the plans", () => {
  it("draw something for every form of every city, and roofs to put lamps on", () => {
    for (const [id, { from }] of Object.entries(CITIES)) for (const year of from) {
      const { parts } = planOf(undefined, dice(id), id, year, "town", "");
      expect(phaseOf(id, year), id).toBe(from.indexOf(year));
      expect(parts.filter((p) => p.piece.startsWith("house")).length, `${id} ${year}`).toBeGreaterThan(5);
      expect(parts.length, `${id} ${year}`).toBeLessThan(2600);
      for (const { at } of parts) for (const v of at.elements) if (!Number.isFinite(v)) throw new Error(`${id} ${year}`);
    }
  });
  it("puts no house in the water of the map", () => {
    for (const id of Object.keys(shores)) {
      if (id.startsWith("SUR") || id.startsWith("ISKAND")) continue; // a rock and an island of their own
      const p = planOf(undefined, dice(id), id, 400, "town", "");
      for (const { piece, at } of p.parts) if (piece.startsWith("house")) expect(p.wet(at.elements[12], at.elements[14], 0), `${id} ${piece}`).toBe(false);
    }
  });
});
