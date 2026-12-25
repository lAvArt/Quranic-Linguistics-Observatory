import { describe, expect, it } from "vitest";
import { posTagKey, QAC_TAG_POS } from "@/lib/corpus/posLabel";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

describe("posTagKey", () => {
  it("names the exact tag when the source gives one", () => {
    expect(posTagKey({ pos: "P", tag: "INL" })).toBe("PosTag.INL");
  });

  it("falls back to the class for a missing or unknown tag", () => {
    expect(posTagKey({ pos: "V" })).toBe("PosTag.group.V");
    expect(posTagKey({ pos: "P", tag: "ZZZ" })).toBe("PosTag.group.P");
    // Not a tag, though every object has it.
    expect(posTagKey({ pos: "N", tag: "toString" })).toBe("PosTag.group.N");
  });

  it("has a name for every tag and class in both languages", () => {
    for (const messages of [ar, en]) {
      const { group, ...tags } = messages.PosTag;
      expect(Object.keys(tags).sort()).toEqual(Object.keys(QAC_TAG_POS).sort());
      expect(Object.keys(group).sort()).toEqual([...new Set(Object.values(QAC_TAG_POS))].sort());
    }
  });

  it("never calls the particle class a preposition", () => {
    expect(ar.PosTag.group.P).toBe("حرف");
    expect(en.PosTag.group.P).toBe("Particle");
  });
});
