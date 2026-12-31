// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Journey, Remembered, Traveller, World } from "@/lib/rijal/journey";

const folder = path.join(process.cwd(), "tests/fixtures/rijal/journeys");
const files = readdirSync(folder).filter((f) => f.endsWith(".json"));
const read = <T>(name: string) => JSON.parse(readFileSync(path.join(folder, name), "utf8")) as T;

const text = z.string().min(1);
const both = z.strictObject({ ar: text, en: text });
const loose = z.strictObject({ ar: text.nullable(), en: text.nullable() });
const quote = z.strictObject({ ar: text, entry: text });
const year = z.number().int();
const kind = z.enum(["born", "grew_up", "studied", "visited", "fought", "ruled", "judged", "taught", "imprisoned", "settled", "lived", "died", "buried"]);
const leg = z.strictObject({
  km: z.number().min(0),
  line: z.array(z.number()).refine((l) => l.length % 2 === 0 && l.length !== 2, "pairs of x and y"),
  via: z.array(z.tuple([z.number().gt(0).lt(1), text])).refine((v) => v.every((x, i) => i === 0 || x[0] > v[i - 1][0]), "via must be in order").optional(),
  words: quote.optional(),
  how: z.enum(["foot", "sea", "donkey", "mule", "camel", "caravan", "bound"]).optional(),
  with: quote.optional(),
  sky: z.array(z.enum(["night", "wind", "rain", "snow", "cold", "heat", "winter", "summer"])).min(1).optional(),
  guess: z.boolean().optional(),
})
  .refine((l) => !(l.how || l.with || l.sky) || l.words, "how, with and sky need the words")
  .refine((l) => !l.guess || !l.via, "no towns on a road nobody claims");
const met = z.strictObject({
  id: text, ar: text, en: text, died: year.nullable(), diedBy: year.optional(), home: text.nullable(), relation: z.enum(["teacher", "student"]),
  placeStated: z.boolean(), quote, about: loose, towns: z.array(text),
});
const stop = z.strictObject({
  place: text, look: z.enum(["town", "open", "citadel", "round", "garrison", "makka", "madina", "village"]), year: year.nullable(), yearOpen: z.literal(true).optional(), kind: kind.optional(),
  title: both.nullable(), text: loose.nullable(), quotes: z.array(quote).min(1), people: z.array(met), leg: leg.nullable(),
});
const journey = z.strictObject({ id: text, ar: text, en: text, born: year.nullable(), died: year, female: z.boolean().optional(), about: loose, stops: z.array(stop).min(2) });
const traveller = z.tuple([text, text, z.string(), year, year, year, z.number(), year, year]);
const remembered = z.tuple([text, text, z.string(), year, year, kind, year, text, text, z.union([z.literal(0), z.literal(1)])]);

describe("invented journey files", () => {
  const world = read<World>("world.json");
  const places = new Set(world.places.map((p) => p.id));
  const people = read<Traveller[]>("people.json");
  const lives = people.map(([id]) => read<Journey>(`${id}.json`));

  it("leaves no file that nothing points to", () => {
    expect(files.filter((f) => !/^at-\d+\.json$/.test(f)).sort()).toEqual(["aliases.json", "people.json", "world.json", ...people.map(([id]) => `${id}.json`)].sort());
  });

  it.each(lives.map((j) => [j.id, j] as const))("%s has the shape of a journey", (_, j) => {
    expect(journey.safeParse(j).error?.issues ?? []).toEqual([]);
    const met = j.stops.flatMap((s) => s.people.map((p) => p.id));
    expect(new Set(met).size).toBe(met.length);
    j.stops.forEach((s, i) => {
      if (s.yearOpen) expect(s.year).toBeNull();
      expect(places).toContain(s.place);
      expect(s.leg === null).toBe(i === 0);
      if (s.leg) expect(s.leg.line.length === 0).toBe(s.place === j.stops[i - 1].place);
      s.leg?.via?.forEach(([, id]) => expect(places).toContain(id));
    });
  });

  it("lists every traveller as the journey has it", () => {
    people.forEach((row, i) => {
      expect(traveller.safeParse(row).error?.issues ?? []).toEqual([]);
      const j = lives[i], km = j.stops.reduce((sum, s) => sum + (s.leg?.km ?? 0), 0);
      expect(row.slice(0, 7)).toEqual([j.id, j.ar, j.en, j.born ?? 0, j.died, j.stops.length, km]);
      expect(world.places[row[8]].id).toBe(j.stops[0].place);
    });
  });

  it("keeps who is remembered in each town within their lives", () => {
    const can = new Set(people.map(([id]) => id));
    for (const f of files.filter((x) => x.startsWith("at-"))) {
      expect(world.places[Number(/\d+/.exec(f)![0])]).toBeDefined();
      for (const row of read<Remembered[]>(f)) {
        expect(remembered.safeParse(row).error?.issues ?? []).toEqual([]);
        expect(row[9] === 1).toBe(can.has(row[0]));
        if (row[6]) { expect(row[6]).toBeGreaterThanOrEqual(row[3]); expect(row[6]).toBeLessThanOrEqual(row[4]); }
      }
    }
  });

  it("has every feature somewhere, so that each can be tested", () => {
    const stops = lives.flatMap((j) => j.stops), legs = stops.flatMap((s) => (s.leg ? [s.leg] : []));
    for (const k of ["via", "how", "words", "with", "sky", "guess"] as const) expect(legs.some((l) => l[k])).toBe(true);
    expect(legs.some((l) => l.line.length === 0)).toBe(true);
    expect(stops.some((s) => s.yearOpen) && stops.some((s) => s.people.some((p) => p.diedBy))).toBe(true);
    expect(stops.some((s) => s.title === null && s.text === null)).toBe(true);
    expect(lives.some((j) => j.about.ar === null && j.about.en === null)).toBe(true);
    expect(lives.some((j) => j.female) && people.some((p) => p[3] === 0)).toBe(true);
  });
});
