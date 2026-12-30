import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buckwalterToUthmani, parseMorphologyText } from "@/lib/corpus/morphologyLoader";

describe("parseMorphologyText root attribution", () => {
  it("applies first-root-wins to a synthetic two-root word", () => {
    const text = [
      "(9:9:9:1)\tkitaAbu\tN\tSTEM|POS:N|LEM:kitaAb|ROOT:ktb|M|NOM",
      "(9:9:9:2)\tEilomu\tN\tSTEM|POS:N|LEM:Eilom|ROOT:Elm|M|NOM",
    ].join("\n");

    const map = parseMorphologyText(text);
    const entry = map.get("9:9:9");

    expect(entry).toBeDefined();
    // Buckwalter ktb → كتب. Last-wins would have produced علم (Elm).
    expect(entry?.root).toBe("كتب");
    expect(entry?.lemma).toBe("كِتَاب");
  });

  it("attributes 20:94:2 (the corpus's only two-root word) to bny, matching build-root-stats", () => {
    // Verbatim segments from public/data/quranic-corpus-morphology-0.4.txt.
    const text = [
      "(20:94:2:1)\tya\tVOC\tPREFIX|ya+",
      "(20:94:2:2)\tbona\tN\tSTEM|POS:N|LEM:{bon|ROOT:bny|M|ACC",
      "(20:94:2:3)\t&um~a\tN\tSTEM|POS:N|LEM:>um~|ROOT:Amm|FS|GEN",
      "(20:94:2:4)\t\tPRON\tSUFFIX|PRON:1S",
    ].join("\n");

    const map = parseMorphologyText(text);
    const entry = map.get("20:94:2");

    // First root-bearing segment (ROOT:bny → بني) wins; last-wins used to flip
    // this word to ROOT:Amm → امم and desync it from scripts/build-root-stats.ts.
    expect(entry?.root).toBe("بني");
    expect(entry?.root).not.toBe("امم");
  });

  it("lets a later root-bearing segment attribute a word whose first segment is a rootless prefix", () => {
    const text = [
      "(1:1:2:1)\t{lo\tDET\tPREFIX|Al+",
      "(1:1:2:2)\tHamodu\tN\tSTEM|POS:N|LEM:Hamod|ROOT:Hmd|M|NOM",
    ].join("\n");

    const map = parseMorphologyText(text);

    expect(map.get("1:1:2")?.root).toBe("حمد");
  });

  it("gives a proclitic+name word the NAME's lemma, not the prefix's surface form", () => {
    // "وَمُوسَىٰ" — a leading conjunction (no LEM) must not capture the word's
    // lemma; the proper-noun segment's LEM (muwsaY`) wins. This keeps root-less
    // name occurrences counted under the name across every search surface.
    const text = [
      "(7:104:2:1)\twa\tCONJ\tPREFIX|w:CONJ+",
      "(7:104:2:2)\tmuwsaY`\tPN\tSTEM|POS:PN|LEM:muwsaY`|NOM",
    ].join("\n");

    const map = parseMorphologyText(text);
    const entry = map.get("7:104:2");

    expect(entry?.root).toBe(""); // proper noun — no triliteral root
    expect(entry?.lemma).toBe("مُوسَىٰ"); // NOT "وَ"
  });
});

describe("parseMorphologyText on the shipped file", () => {
  const words = parseMorphologyText(
    readFileSync(path.resolve(process.cwd(), "public", "data", "quranic-corpus-morphology-0.4.txt"), "utf8"),
    { strict: true },
  );
  const all = [...words.values()];

  it("describes a rootless word by its stem, not by a prefix", () => {
    // وَلَهُمْ = وَ + لَ + هُمْ. It used to be a particle with the lemma وَ.
    const word = words.get("2:7:10");
    expect(word).toMatchObject({ tag: "PRON", pos: "PRON", hasLemma: false, root: "" });
    expect(word?.lemma).toBe("هُمْ");
    expect(word?.text).toBe("وَلَهُمْ");
    expect(word?.text.slice(word.stemStart, word.stemStart + word.stemLen)).toBe("هُمْ");
  });

  it("reads the disconnected letters as such", () => {
    expect(words.get("2:1:1")).toMatchObject({ tag: "INL", pos: "P", hasLemma: false, text: "الٓمٓ" });
  });

  // Corrects the old mapping, which called ACC, RES, CERT and PRO nouns, VOC a
  // verb, and time adverbs particles.
  it("puts each tag in its own class", () => {
    const posOf = (tag: string) => [...new Set(all.filter((w) => w.tag === tag).map((w) => w.pos))];
    for (const tag of ["ACC", "RES", "CERT", "PRO", "NEG", "P", "INL"]) expect(posOf(tag)).toEqual(["P"]);
    for (const tag of ["N", "PN", "T", "LOC", "IMPN"]) expect(posOf(tag)).toEqual(["N"]);
    for (const tag of ["PRON", "DEM", "REL"]) expect(posOf(tag)).toEqual(["PRON"]);
    expect(all.filter((w) => w.pos === "V")).toHaveLength(19356);
    expect(all.filter((w) => w.pos === "V" && w.tag !== "V")).toHaveLength(0);
    expect(all.filter((w) => w.pos === "ADJ")).toHaveLength(1961);
  });
});

describe("unknown input", () => {
  const line = "(1:1:1:1)\tbi\tZZZ\tSTEM|POS:ZZZ";

  it("stops the build on an unknown tag but reads it as a particle otherwise", () => {
    expect(() => parseMorphologyText(line, { strict: true })).toThrow(/ZZZ/);
    expect(parseMorphologyText(line).get("1:1:1")).toMatchObject({ pos: "P", tag: "ZZZ" });
  });

  it("refuses to drop a character of the written text", () => {
    expect(() => buckwalterToUthmani("bi?")).toThrow(/Unmapped/);
  });
});
