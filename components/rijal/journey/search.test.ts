import { describe, expect, it } from "vitest";
import type { Traveller } from "@/lib/rijal/journey";
import { finder, keyOf } from "./search";

const key = keyOf(["fx", "أبو عبد الله الإختباري", "Abu Abd Allah al-Ikhtibārī", 0, 200, 3, 10, 1, 0] as Traveller);
const finds = (query: string) => finder(query)(key);

describe("the search for a traveller", () => {
  it("ignores marks, letter variants and the article", () => {
    for (const query of ["الاختباري", "إختباري", "أَبُو عبد", "عبدالله", ""]) expect(finds(query), query).toBe(true);
  });
  it("reads Latin letters with and without signs", () => {
    for (const query of ["ikhtibari", "Al-Ikhtibārī", "abdallah", "abu ikh"]) expect(finds(query), query).toBe(true);
  });
  it("asks for every word", () => {
    for (const query of ["عمر", "abu omar", "الاختباري عمر"]) expect(finds(query), query).toBe(false);
  });
});
