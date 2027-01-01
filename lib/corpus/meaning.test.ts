import { describe, expect, it } from "vitest";
import names from "@/public/data/name-stats.json";
import { nameMeaning, pickMeaning, rootMeanings } from "./meaning";
import type { NameStatsIndex } from "./nameStatsClient";

describe("pickMeaning", () => {
  const all = { form: "be patient", word: "Patience", rootAr: "الصبر", rootEn: "patience" };

  it("takes the form, then the word, then the root", () => {
    expect(pickMeaning("en", all)).toEqual({ level: "form", text: "be patient", lang: "en" });
    expect(pickMeaning("en", { ...all, form: null })).toEqual({ level: "word", text: "Patience", lang: "en" });
    expect(pickMeaning("en", { rootEn: "patience" })).toEqual({ level: "root", text: "patience", lang: "en" });
  });

  it("prefers an Arabic meaning for an Arabic reader", () => {
    expect(pickMeaning("ar", all)).toEqual({ level: "root", text: "الصبر", lang: "ar" });
    expect(pickMeaning("ar", { rootEn: "patience" })).toEqual({ level: "root", text: "patience", lang: "en" });
  });

  it("has nothing to say when nothing is recorded", () => {
    expect(pickMeaning("en", { form: " ", word: null, rootAr: "الصبر" })).toBeNull();
    expect(pickMeaning("ar", {})).toBeNull();
  });
});

describe("rootMeanings", () => {
  it("joins hamza roots written with a plain alif", () => {
    expect(rootMeanings("امن").rootEn).toBe("to believe / trust");
    expect(rootMeanings("ءمن").rootAr).toBe(rootMeanings("امن").rootAr);
    expect(rootMeanings("امن").rootAr).toBeTruthy();
  });

  it("has the root صبر", () => {
    expect(rootMeanings("صبر").rootEn).toBe("patience / to be patient");
  });

  it("gives none for no root", () => {
    expect(rootMeanings("")).toEqual({ rootAr: null, rootEn: null });
  });
});

describe("nameMeaning", () => {
  const index = names as unknown as NameStatsIndex;

  it("finds a name by its dictionary word", () => {
    expect(nameMeaning(index, "مُوسَىٰ")).toBe("Moses");
  });

  it("gives none for a particle", () => {
    expect(nameMeaning(index, "مِن")).toBeNull();
  });
});
