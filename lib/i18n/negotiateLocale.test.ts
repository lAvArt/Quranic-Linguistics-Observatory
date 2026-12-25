import { describe, expect, it } from "vitest";
import { hasLocalePrefix, negotiateLocale, parseLocaleChoice } from "./negotiateLocale";

describe("negotiateLocale", () => {
  it.each<[string | null, "ar" | "en"]>([
    [null, "ar"],
    ["", "ar"],
    ["en-GB,en;q=0.9", "en"],
    ["ar-EG,ar;q=0.9,en;q=0.5", "ar"],
    ["ar;q=0.3,en;q=0.9", "en"],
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
    ["en;q=1.,ar;q=0.5", "en"],
    ["en;q=0.8,ar;q=0.8", "en"],
    ["en ; q=0.4 , ar ; q=0.6", "ar"],
    ["en;q=2,ar;q=0.1", "ar"],
    ["en;q=", "ar"],
    ["en;q=-1", "ar"],
  ])("%j -> %s", (header, expected) => {
    expect(negotiateLocale(header)).toBe(expected);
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
