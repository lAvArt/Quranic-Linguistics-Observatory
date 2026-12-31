import { describe, expect, it } from "vitest";
import { graphHref, searchFromParams, searchHref, searchToParams } from "@/lib/search/engine/url";
import type { SearchQuery } from "@/lib/search/engine/types";

describe("search links", () => {
  it("survive the trip to the address bar and back", () => {
    const query: SearchQuery = {
      text: "رحمة",
      mode: "word",
      filters: { surah: [2, 3], place: "madinah", tag: ["N", "V"], lemma: ["رَحْمَة"], tier: 2, parts: ["pre.wCONJ", "att.3MP"], at: "end" },
      sort: "mushaf",
    };
    expect(searchFromParams(new URLSearchParams(searchToParams(query).toString()))).toEqual(query);
  });

  it("stay short for a plain search and keep old field links working", () => {
    expect(decodeURIComponent(searchHref({ text: "كتاب", mode: "all", sort: "closest", filters: {} }))).toBe("/search?q=كتاب");
    expect(searchFromParams(new URLSearchParams("q=root:رحم")).text).toBe("root:رحم");
  });

  it("ignore values that mean nothing", () => {
    expect(searchFromParams(new URLSearchParams("q=x&mode=magic&surah=0,2,900,abc&place=mars&pos=%3Cb%3E&match=no&sort=up&part=pre,zz.w,att.%3Cb%3E&at=middle"))).toEqual({
      text: "x", mode: "all", filters: { surah: [2] }, sort: "closest",
    });
  });

  it("open a word in the graph", () => {
    expect(graphHref({ sura: 2, ayah: 255, position: 1, root: "اله" })).toBe(
      `/?viz=radial-sura&surah=2&ayah=255&root=${encodeURIComponent("اله")}&token=2%3A255%3A1`,
    );
  });
});
