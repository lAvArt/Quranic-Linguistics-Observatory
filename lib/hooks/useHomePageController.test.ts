import { describe, expect, it } from "vitest";
import {
  focusIdAyah,
  planUrlSync,
  resolveFocusedTokenIdForSelection,
  validSurahId,
  type UrlSelection,
} from "@/lib/hooks/useHomePageController";

// Regression coverage for the `handleSearchResultNavigate` deep-link bug:
// `?viz=dependency-tree&surah=2&ayah=255` rendered ayah 2 (the default)
// instead of ayah 255, because a bare `selection.ayah` (no `tokenId`) was
// dropped on the floor instead of being turned into a focus target.
describe("resolveFocusedTokenIdForSelection", () => {
  it("turns a bare ayah + surahId into that ayah, naming no word (the deep-link bug case)", () => {
    expect(resolveFocusedTokenIdForSelection({ surahId: 2, ayah: 255 }, 1)).toBe("2:255:0");
  });

  it("prefers selection.tokenId when present, even alongside an ayah", () => {
    expect(
      resolveFocusedTokenIdForSelection({ surahId: 2, ayah: 255, tokenId: "2:255:3" }, 1)
    ).toBe("2:255:3");
  });

  it("falls back to the currently-selected surah when selection.surahId is absent", () => {
    expect(resolveFocusedTokenIdForSelection({ ayah: 7 }, 9)).toBe("9:7:0");
  });

  it("returns null when neither tokenId nor ayah is present", () => {
    expect(resolveFocusedTokenIdForSelection({ surahId: 2, root: "كتب" }, 1)).toBeNull();
  });

  it("returns null when selection is undefined (clears focus, e.g. surah-only navigation)", () => {
    expect(resolveFocusedTokenIdForSelection(undefined, 1)).toBeNull();
  });
});

describe("focusIdAyah", () => {
  it("reads the ayah from a word id and from a whole-ayah id", () => {
    expect(focusIdAyah("2:255:3")).toEqual({ sura: 2, ayah: 255 });
    expect(focusIdAyah("2:255:0")).toEqual({ sura: 2, ayah: 255 });
  });

  it("is null for no focus and for anything that is not a focus id", () => {
    expect(focusIdAyah(null)).toBeNull();
    expect(focusIdAyah("root-علم")).toBeNull();
  });
});

describe("validSurahId", () => {
  it("accepts the 114 surahs, as text from a link or a number from storage", () => {
    expect(validSurahId("2")).toBe(2);
    expect(validSurahId(114)).toBe(114);
  });

  it("refuses what is not a surah, so no view opens on \"Surah 999\"", () => {
    for (const value of ["999", "115", "0", "-1", "2.5", "abc", "", null, undefined]) {
      expect(validSurahId(value)).toBeUndefined();
    }
  });
});

describe("planUrlSync", () => {
  const at: UrlSelection = {
    vizMode: "radial-sura",
    surahId: 2,
    ayah: null,
    root: null,
    lemma: null,
    focusedTokenId: null,
  };
  const here = "?viz=radial-sura&surah=2";
  const params = (query?: string) => Object.fromEntries(new URLSearchParams(query));

  it("does nothing when the address already says it", () => {
    expect(planUrlSync(here, at, false)).toBeNull();
    // The same URL in another encoding is still the same URL.
    expect(planUrlSync("?viz=radial-sura&surah=2&root=%D8%B9%D9%84%D9%85", { ...at, root: "علم" }, false)).toBeNull();
  });

  it.each([
    ["view", { vizMode: "sankey-flow" }],
    ["surah", { surahId: 3 }],
    ["root chosen", { root: "علم" }],
  ] as const)("adds a history entry when the %s changes", (_name, change) => {
    expect(planUrlSync(here, { ...at, ...change }, false)?.method).toBe("push");
  });

  it("adds a history entry when the root is cleared", () => {
    expect(planUrlSync(`${here}&root=علم`, at, false)?.method).toBe("push");
  });

  it("edits the entry in place for ayah and lemma steps", () => {
    const ayah = planUrlSync(here, { ...at, ayah: 255, focusedTokenId: "2:255:0" }, false);
    expect(ayah?.method).toBe("replace");
    expect(params(ayah?.query)).toEqual({ viz: "radial-sura", surah: "2", ayah: "255" });
    expect(planUrlSync(here, { ...at, lemma: "عِلْم" }, false)?.method).toBe("replace");
  });

  it("only completes the opening URL on the first sync, whatever differs", () => {
    expect(planUrlSync("?root=علم", { ...at, root: "علم" }, true)?.method).toBe("replace");
  });

  it("keeps params it does not own", () => {
    expect(params(planUrlSync("?entry=calm&viz=radial-sura", at, false)?.query)).toEqual({
      entry: "calm",
      viz: "radial-sura",
      surah: "2",
    });
  });

  it("keeps a linked word until the reader moves off it", () => {
    const linked = "?viz=radial-sura&surah=2&token=2:255:3";
    const on = planUrlSync(linked, { ...at, ayah: 255, focusedTokenId: "2:255:3" }, false);
    expect(params(on?.query).token).toBe("2:255:3");
    const off = planUrlSync(linked, { ...at, ayah: 256, focusedTokenId: "2:256:0" }, false);
    expect(params(off?.query).token).toBeUndefined();
  });

  describe("the reader's text and an ayah's words", () => {
    const text: UrlSelection = { ...at, vizMode: "dependency-tree", ayah: 3, focusedTokenId: "2:3:0" };
    const textUrl = "?viz=dependency-tree&surah=2&ayah=3";
    const wordsUrl = "?viz=dependency-tree&surah=2&ayah=5&view=words";

    it("adds a history entry from the text to an ayah's words, and says so in the address", () => {
      const plan = planUrlSync(textUrl, { ...text, ayah: 5, focusedTokenId: "2:5:0", readerWords: true }, false);
      expect(plan?.method).toBe("push");
      expect(params(plan?.query)).toEqual({ viz: "dependency-tree", surah: "2", ayah: "5", view: "words" });
    });

    it("adds one from the words back to the text", () => {
      const plan = planUrlSync(wordsUrl, { ...text, ayah: 5, focusedTokenId: "2:5:0" }, false);
      expect(plan?.method).toBe("push");
      expect(params(plan?.query)).toEqual({ viz: "dependency-tree", surah: "2", ayah: "5" });
    });

    it("edits the entry in place from ayah to ayah inside the words", () => {
      const plan = planUrlSync(wordsUrl, { ...text, ayah: 6, focusedTokenId: "2:6:0", readerWords: true }, false);
      expect(plan?.method).toBe("replace");
      expect(params(plan?.query).view).toBe("words");
    });

    it("writes nothing when the address already says which", () => {
      expect(planUrlSync(wordsUrl, { ...text, ayah: 5, focusedTokenId: "2:5:0", readerWords: true }, false)).toBeNull();
      expect(planUrlSync(textUrl, text, false)).toBeNull();
    });

    it("keeps the words of a link it opened with, without a new entry", () => {
      const plan = planUrlSync("?viz=dependency-tree&token=2:255:3", { ...text, ayah: 255, focusedTokenId: "2:255:3", readerWords: true }, true);
      expect(plan?.method).toBe("replace");
      expect(params(plan?.query)).toMatchObject({ token: "2:255:3", view: "words" });
    });

    it("adds no entry when a tablet is turned upright and the words give way to the text", () => {
      const plan = planUrlSync(wordsUrl, { ...text, ayah: 5, focusedTokenId: "2:5:0", isPhone: true }, false);
      expect(plan?.method).toBe("replace");
      expect(params(plan?.query).view).toBeUndefined();
      // Another surah is still a step.
      expect(planUrlSync(wordsUrl, { ...text, surahId: 3, isPhone: true }, false)?.method).toBe("push");
    });

    it("drops the word from any other view, and a value it does not know", () => {
      expect(params(planUrlSync(wordsUrl, { ...at, readerWords: true }, false)?.query).view).toBeUndefined();
      expect(params(planUrlSync(`${textUrl}&view=tree`, text, false)?.query).view).toBeUndefined();
    });
  });
});
