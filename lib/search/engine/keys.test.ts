import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  agreesInDetail,
  baseKey,
  imlaKey,
  latinKeysOfLemma,
  latinKeysOfQuery,
  looseKey,
  spellingKeys,
} from "@/lib/search/engine/keys";
import { rootSense } from "@/lib/search/engine/rootSenses";

/** Uthmani spelling, as the corpus has it, beside what a reader would type. */
const imla: [uthmani: string, typed: string][] = [
  ["ٱلصَّلَوٰةَ", "الصلاة"],
  ["ٱلسَّمَٰوَٰتِ", "السماوات"],
  ["قُرْءَانٌ", "قرآن"],
  ["ٱلَّيْلِ", "الليل"],
  ["ٱلَّٰتِى", "اللاتي"],
  ["ٱلَّذِى", "الذي"],
  ["ٱلتَّوْرَىٰةَ", "التوراة"],
  ["مُوسَىٰ", "موسى"],
  ["ٱلرِّبَوٰا۟", "الربا"],
  ["ءَامَنُوا۟", "آمنوا"],
];

const hamza: [uthmani: string, typed: string][] = [
  ["شَيْـًٔا", "شيئا"],
  ["يَسْـَٔلُونَكَ", "يسألونك"],
  ["سَيِّـَٔاتِ", "سيئات"],
  ["أَفْـِٔدَةُ", "أفئدة"],
  ["مُسْتَهْزِءُونَ", "مستهزؤون"],
  ["إِسْرَٰٓءِيلَ", "إسرائيل"],
  ["بِـَٔايَٰتِنَا", "بآياتنا"],
];

describe("spelling keys", () => {
  it.each(imla)("%s reads as %s", (uthmani, typed) => {
    expect(imlaKey(uthmani)).toBe(baseKey(typed));
  });

  it.each(hamza)("seats the hamza of %s as in %s", (uthmani, typed) => {
    expect(spellingKeys(uthmani)).toContain(baseKey(typed));
  });

  it("ignores invisible direction marks from copied text", () => {
    expect(baseKey("\u200Fكتاب\u200E")).toBe("كتاب");
  });

  it("forgives a missing alif or hamza only in the loose key", () => {
    expect(looseKey("السماوات")).toBe(looseKey("السموت"));
    expect(looseKey("اب")).not.toBe(looseKey("ب"));
  });

  it("tells ة from ه and vowels apart when they were typed", () => {
    expect(agreesInDetail("رحمة", "رَحْمَةٍ")).toBe(true);
    expect(agreesInDetail("رحمة", "رَحِمَهُۥ")).toBe(false);
    expect(agreesInDetail("سُنَّة", "سُنَّة")).toBe(true);
    expect(agreesInDetail("سُنَّة", "سَنَة")).toBe(false);
  });
});

describe("Latin keys", () => {
  const meets = (typed: string, lemma: string) => {
    const query = latinKeysOfQuery(typed);
    const target = latinKeysOfLemma(lemma);
    return [...query.wide, ...query.clipped].includes(target.wide) || query.close.some((key) => target.close.includes(key));
  };

  it.each([
    ["rahma", "رَحْمَة"], ["rahmah", "رَحْمَة"], ["kitab", "كِتَٰب"], ["kitaab", "كِتَٰب"], ["musa", "مُوسَىٰ"],
    ["Mūsā", "مُوسَىٰ"], ["salat", "صَلَوٰة"], ["salah", "صَلَوٰة"], ["quran", "قُرْءَان"], ["qur'an", "قُرْءَان"],
    ["taqwa", "تَقْوَىٰ"], ["shaytaan", "شَيْطَٰن"], ["firaun", "فِرْعَوْن"], ["iman", "إِيمَٰن"], ["al-kitab", "كِتَٰب"],
    ["noor", "نُور"], ["jannah", "جَنَّة"],
  ])("%s finds %s", (typed, lemma) => {
    expect(meets(typed, lemma)).toBe(true);
  });

  it("needs three letters", () => {
    expect(latinKeysOfQuery("ab")).toEqual({ close: [], wide: [], clipped: [] });
  });
});

describe("root senses", () => {
  it("equal the ones root-stats.json was built with", () => {
    const stats = JSON.parse(readFileSync(path.resolve(process.cwd(), "public/data/root-stats.json"), "utf8")) as {
      roots: Record<string, { gloss: string | null }>;
    };
    for (const [root, { gloss }] of Object.entries(stats.roots)) expect([root, rootSense(root)]).toEqual([root, gloss]);
  });
});
