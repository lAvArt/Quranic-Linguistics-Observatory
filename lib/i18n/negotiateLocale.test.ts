import { describe, expect, it } from "vitest";
import { hasLocalePrefix, negotiateLocale, parseLocaleChoice } from "./negotiateLocale";

describe("negotiateLocale", () => {
  it.each<[string | null, "ar" | "en"]>([
    [null, "ar"],
    ["", "ar"],
    ["en-GB,en;q=0.9", "en"],
    ["ar-EG,ar;q=0.9,en;q=0.5", "ar"],
    ["ar;q=0.3,en;q=0.9", "ar"],
    ["en-US,en;q=0.9,ar;q=0.8", "ar"],
    ["en,ar;q=0", "en"],
    ["fr,en;q=0.5", "en"],
    ["fr-FR,fr;q=0.9", "ar"],
    ["ur,fa;q=0.8", "ar"],
    ["so", "ar"],
    ["tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7", "en"],
    ["tr-TR,tr;q=0.9,en;q=0.7", "en"],
    ["en;q=0,*", "ar"],
    ["*", "ar"],
    ["AR-eg", "ar"],
    ["arz", "ar"],
    ["pseudo", "ar"],
    ["garbage;;q=x", "ar"],
    ["en;q=1.,ar;q=0.5", "ar"],
    ["en;q=0.8,ar;q=0.8", "ar"],
    ["en ; q=0.4 , ar ; q=0.6", "ar"],
    ["en;q=2,ar;q=0.1", "ar"],
    ["en;q=", "ar"],
    ["en;q=-1", "ar"],
  ])("%j -> %s", (header, expected) => {
    expect(negotiateLocale(header)).toBe(expected);
  });
});

describe("negotiateLocale with a country", () => {
  it.each<[string | null, string | null, "ar" | "en"]>([
    ["en-US,en;q=0.9", "SA", "ar"],
    ["en-GB", "eg", "ar"],
    ["fr-FR,fr;q=0.9,en;q=0.5", "MA", "ar"],
    [null, "JO", "ar"],
    ["en-US,en;q=0.9", "US", "en"],
    ["en-US,en;q=0.9", "TR", "en"],
    ["en-US,en;q=0.9", "", "en"],
    ["en-US,en;q=0.9", "XX", "en"],
    ["ar-SA", "DE", "ar"],
    ["en-US,ar;q=0.5", "DE", "ar"],
    ["fr-FR", "FR", "ar"],
  ])("%j from %j -> %s", (header, country, expected) => {
    expect(negotiateLocale(header, country)).toBe(expected);
  });
});

describe("parseLocaleChoice", () => {
  it("accepts only the two public locales, spelled exactly", () => {
    expect(parseLocaleChoice("ar")).toBe("ar");
    expect(parseLocaleChoice("en")).toBe("en");
    for (const other of ["pseudo", "EN", "en-us", "", null, undefined]) {
      expect(parseLocaleChoice(other)).toBeNull();
    }
  });
});

describe("hasLocalePrefix", () => {
  it("ignores case and needs a whole segment", () => {
    for (const path of ["/ar", "/en/search", "/AR", "/pseudo"]) expect(hasLocalePrefix(path)).toBe(true);
    for (const path of ["/", "/search", "/article", "/enter"]) expect(hasLocalePrefix(path)).toBe(false);
  });
});
