import { beforeAll, describe, expect, it } from "vitest";
import type { CorpusFile } from "@/lib/corpus/corpusStatic";
import { normalizeArabicForSearch } from "@/lib/search/arabicNormalize";
import { engineFromDisk } from "@/lib/search/engine/testEngine";
import type { SearchEngine, SearchFilters, SearchQuery } from "@/lib/search/engine/types";

let engine: SearchEngine;
let corpus: CorpusFile;
/** The mushaf as plain rows, decoded here so the checks do not lean on the engine. */
let rows: { sura: number; ayah: number; position: number; text: string; root: string; lemma: string; tag: string }[];

beforeAll(async () => {
  ({ engine, corpus } = await engineFromDisk());
  rows = [];
  let next = 0;
  corpus.ayahWords.forEach((ayahs, s) =>
    ayahs.forEach((count, a) => {
      for (let position = 1; position <= count; position++) {
        const entry = corpus.words[next++];
        const analysis = corpus.entries[3][entry];
        rows.push({
          sura: s + 1,
          ayah: a + 1,
          position,
          text: corpus.texts[corpus.entries[0][entry]],
          root: corpus.roots[corpus.analyses[0][analysis]],
          lemma: corpus.lemmas[corpus.analyses[1][analysis]],
          tag: corpus.tags[corpus.analyses[2][analysis]],
        });
      }
    }),
  );
});

const find = (text: string, extra: Partial<SearchQuery> = {}) => engine.search({ text, ...extra });
const refs = (text: string) =>
  engine.page(find(text, { sort: "mushaf" }), 0, 10_000).map((ayah) => `${ayah.sura}:${ayah.ayah}`);
const choices = (text: string) =>
  find(text).interpretations.map((i) => [i.kind, i.label.normalize(), i.count] as const);
const plain = (value: string) => value.normalize("NFKD").replace(/[\u064B-\u0670]/g, "");

describe("word search", () => {
  it.each([
    ["كتاب", 260, [47, 194, 19]],
    ["صلاة", 83, null],
    ["الصلاة", 58, null],
    ["السماوات", 182, null],
    ["قرآن", 70, null],
    ["إبراهيم", 69, null],
    ["موسى", 136, null],
    ["والأرض", 157, null],
    ["بالكتاب", 4, null],
    ["رحمة", 115, [35, 38, 42]],
    ["الليل", 59, null],
  ] as const)("%s is found %i times", (text, total, tiers) => {
    const result = find(text);
    expect(result.total).toBe(total);
    expect(result.approximate).toBe(false);
    if (tiers) expect(result.tiers).toEqual([...tiers, 0]);
  });

  it("offers every word one spelling can be", () => {
    expect(find("سنة").total).toBe(24);
    expect(choices("سنة").map(([, , count]) => count)).toEqual([16, 7, 1]);
    // Typing the vowels moves the word meant to the front and drops nothing.
    const vowelled = find("سِنَة");
    expect(vowelled.total).toBe(24);
    expect(vowelled.interpretations[0].count).toBe(1);
    expect(engine.page(vowelled, 0, 1)[0]).toMatchObject({ sura: 2, ayah: 255 });
  });

  it("puts رَحْمَة before رَحِمَهُ when ة was typed", () => {
    const ayahs = engine.page(find("رحمة"), 0, 1000).map((a) => `${a.sura}:${a.ayah}`);
    expect(ayahs.at(-1)).toBe("6:16");
  });

  it("says when it had to guess", () => {
    expect(find("إبراه")).toMatchObject({ approximate: true, loosened: "prefix", total: 69 });
    expect(find("السماوت")).toMatchObject({ approximate: true, loosened: "spelling" });
    expect(find("ژژژ")).toMatchObject({ total: 0, miss: "nothing" });
  });

  it("reads * as the rest of the word", () => {
    const starts = find("كتاب*");
    const holds = find("*كتاب*");
    expect(starts.total).toBeGreaterThanOrEqual(260);
    expect(holds.total).toBeGreaterThanOrEqual(starts.total);
  });

  it("takes ligatures and copied direction marks", () => {
    expect(find("\uFDF2").total).toBe(find("الله").total);
    // ک and ی from a Persian keyboard
    expect(find("\u06A9تاب").total).toBe(260);
    expect(find("\u200Fالله\u200F").total).toBe(find("الله").total);
  });
});

describe("roots and classes", () => {
  it("counts roots in full", () => {
    expect(find("root:رحم")).toMatchObject({ kind: "root", total: 339, ayahs: 313, surahs: 62 });
    expect(find("root:رحم pos:V").total).toBe(28);
    expect(find("pos:V").total).toBe(19356);
    expect(find("pos:ADJ").total).toBe(1961);
  });

  it.each(["ر ح م", "ر-ح-م", "ر.ح.م", "root:ر ح م", "r-h-m", "root:rhm"])("reads %s as a root", (text) => {
    expect(find(text)).toMatchObject({ kind: "root", total: 339 });
  });

  it("takes a whole word in root mode, and other hamza spellings", () => {
    expect(find("الرحمة", { mode: "root" }).total).toBe(339);
    expect(find("root:أمن").total).toBe(find("root:امن").total);
    expect(find("root:رب").total).toBe(find("root:ربب").total);
  });
});

describe("Latin queries", () => {
  it("sounds words out", () => {
    expect(find("rahma").total).toBe(114);
    expect(choices("rahma")).toContainEqual(["translit", "رَحْمَة".normalize(), 114]);
    expect(find("kitab").total).toBe(260);
    expect(find("musa").total).toBe(136);
    expect(find("Allah").total).toBe(rows.filter((r) => plain(r.lemma) === "ٱلله").length);
    const heard = choices("salat").map(([, label]) => label);
    expect(heard).toContain("صَلَوٰة".normalize());
    expect(heard).toContain("سَأَلَ".normalize());
  });

  it("finds a name by its English name", () => {
    expect(find("pharaoh").total).toBe(find("فرعون").total);
    expect(find("moses").total).toBe(136);
  });

  it("matches recorded senses and admits where there are none", () => {
    expect(find("mercy")).toMatchObject({ kind: "meaning", total: 339 });
    expect(find("water")).toMatchObject({ total: 0, miss: "no-meaning" });
    expect(engine.coverage).toMatchObject({ roots: 180, totalRoots: 1642 });
    expect(engine.coverage.wordShare).toBeCloseTo(0.403, 3);
  });

  it("never lists a surah reading with the wrong number of ayahs", () => {
    const surah = find("yusuf").interpretations.find((i) => i.kind === "surah")!;
    expect(engine.search(surah.query).total).toBe(111);
  });
});

describe("phrases and verses", () => {
  it("finds words in a row, never across ayahs", () => {
    expect(refs("الحمد لله رب العالمين")).toEqual(["1:2", "10:10", "39:75", "40:65"]);
    expect(find("يا أيها الذين آمنوا").ayahs).toBe(89);
    expect(refs("بسم الله")).toEqual(["1:1", "11:41", "27:30"]);
  });

  it("finds أقيموا الصلاة wherever a plain scan does", () => {
    // Written without the engine's keys: strip marks, let a و or ف lead.
    const letters = (text: string) =>
      normalizeArabicForSearch(text.replace(/\u0648\u0670/g, "ا")).replace(/\s/g, "");
    const expected = rows.flatMap((row, i) => {
      const next = rows[i + 1];
      const follows = next?.sura === row.sura && next.ayah === row.ayah;
      return follows && /^[وف]?اقيموا$/.test(letters(row.text)) && letters(next.text) === "الصلاه"
        ? [`${row.sura}:${row.ayah}`]
        : [];
    });
    expect(expected.length).toBeGreaterThan(5);
    expect(refs("أقيموا الصلاة")).toEqual(expected);
  });

  it("falls back to ayahs that hold every word, and says so", () => {
    expect(find("محمد رسول الله").loosened).toBeNull();
    expect(find("رسول الله محمد")).toMatchObject({ approximate: true, loosened: "same-ayah" });
  });

  it.each([
    ["2:255", ["2:255"]],
    ["٢:٢٥٥", ["2:255"]],
    ["2:255-257", ["2:255", "2:256", "2:257"]],
    ["البقرة 255", ["2:255"]],
    ["ayah:2:255", ["2:255"]],
  ])("%s opens the verse", (text, expected) => {
    expect(refs(text)).toEqual(expected);
  });

  it("knows which verses do not exist", () => {
    for (const text of ["2:999", "4:177", "115:1", "115"]) {
      expect(find(text)).toMatchObject({ total: 0, miss: "no-such-verse" });
    }
  });

  it("opens a whole surah by name", () => {
    expect(find("سورة البقرة")).toMatchObject({ kind: "surah", ayahs: 286 });
    expect(find("surah kahf").ayahs).toBe(110);
  });
});

describe("filters and paging", () => {
  // A fixed seed, so a failure can be repeated.
  let seed = 20260711;
  const random = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };

  it("every filter value lists exactly the count shown beside it", () => {
    for (let i = 0; i < 50; i++) {
      const row = rows[random(rows.length)];
      const text = i % 5 === 0 && row.root ? `root:${row.root}` : i % 5 === 1 && row.lemma ? `lemma:${row.lemma}` : row.text;
      // Half the time start from a filtered view, where counts are easiest to get wrong.
      const base: SearchFilters = i % 2 ? { place: random(2) ? "makkah" : "madinah" } : {};
      const result = find(text, { filters: base });
      const { facets } = result;
      const total = (filters: SearchFilters) => find(text, { filters: { ...base, ...filters } }).total;

      const pick = <T>(list: T[]) => list[random(list.length)];
      if (facets.surah.length) {
        const [surah, count] = pick(facets.surah);
        expect([text, total({ surah: [surah] })]).toEqual([text, count]);
      }
      if (facets.tag.length) {
        const [tag, count] = pick(facets.tag);
        expect([text, total({ tag: [tag] })]).toEqual([text, count]);
      }
      if (facets.lemma.length) {
        const [lemma, count] = pick(facets.lemma);
        expect([text, total({ lemma: [lemma] })]).toEqual([text, count]);
      }
      expect(total({ place: "makkah" })).toBe(facets.place[0]);
      expect(total({ place: "madinah" })).toBe(facets.place[1]);
      result.tiers.forEach((count, t) => {
        if (count) expect(total({ tier: (t + 1) as 1 | 2 | 3 | 4 })).toBe(count);
      });
      for (const facet of [facets.surah, facets.tag]) {
        expect((facet as [unknown, number][]).reduce((sum, [, n]) => sum + n, 0)).toBe(result.total);
      }
      const listed = engine.page(result, 0, result.ayahs).flatMap((ayah) => ayah.hits.filter((hit) => hit.lead));
      expect([text, listed.length]).toEqual([text, result.total]);
    }
  });

  it("every reading lists exactly the count it promises", () => {
    for (const text of ["سنة", "علم", "salat", "god", "yusuf", "quran", "mecca", "بقرة", "رسول الله محمد"]) {
      for (const reading of find(text).interpretations) {
        expect([text, reading.label, engine.search(reading.query).total]).toEqual([text, reading.label, reading.count]);
      }
    }
  });

  it("every suggestion lists exactly the count it promises", () => {
    for (const text of ["كت", "رحم", "رحمة", "mus", "rahm", "2:255", "بقر", "الله", "pharaoh"]) {
      const suggestions = engine.suggest(text);
      expect(suggestions.length).toBeGreaterThan(0);
      for (const item of suggestions) {
        expect([text, item.label, engine.search(item.query).total]).toEqual([text, item.label, item.count]);
      }
    }
  });

  it.each(["pos:V", "كتاب", "الحمد لله"])("paging %s to the end returns every hit once", (text) => {
    const result = find(text);
    const seen: string[] = [];
    for (let offset = 0; offset < result.ayahs; offset += 50) {
      for (const ayah of engine.page(result, offset, 50)) {
        for (const hit of ayah.hits) if (hit.lead) seen.push(`${ayah.sura}:${ayah.ayah}:${hit.position}`);
      }
    }
    expect(seen).toHaveLength(result.total);
    expect(new Set(seen).size).toBe(result.total);
  });

  it("marks words by position", () => {
    const [ayah] = engine.page(find("بسم الله"), 0, 1);
    expect(ayah.words).toHaveLength(4);
    expect(ayah.hits.map((hit) => hit.position)).toEqual([1, 2]);
    expect(ayah.hits[1].root).toBe("اله");
  });

  it.each([
    ["المسجد الأقصى", 1, "17:1"], // written ٱلْأَقْصَا
    ["السموات", 182, "2:33"], // the older modern spelling
    ["على كل شئ قدير", 33, "2:20"],
    ["أبو لهب", 2, "111:1"], // أبي there
    ["القرآن الكريم", 2, "56:77"],
    ["الحمدلله", 21, "1:2"],
    ["children of israel", 43, "2:40"], // each mention once, not again as Israel
  ])("%s finds what a reader means", (text, count, first) => {
    const result = find(text);
    const [ayah] = engine.page(result, 0, 1);
    expect([result.total, `${ayah.sura}:${ayah.ayah}`]).toEqual([count, first]);
  });

  it("lists the word whose hamza was typed first", () => {
    expect(find("أن").interpretations[0].label.normalize()).toBe("أَن".normalize());
    expect(find("إن").interpretations[0].label.normalize()).toBe("إِنّ".normalize());
  });

  it("a * inside a word stands for any letters", () => {
    const shape = /^ك.*ب$/;
    const written = rows.filter((row) => shape.test(normalizeArabicForSearch(row.text))).length;
    expect(find("ك*ب").tiers[0]).toBeGreaterThanOrEqual(written);
    expect(find("*ك*ب").total).toBeGreaterThan(find("ك*ب").total);
  });

  it.each(["2:", "root:", "r", "\u0640\u0640", "*", "\""])("%s is unfinished, not absent", (text) => {
    expect(find(text).miss).toBe("unfinished");
    expect(engine.suggest(text).every((item) => item.count > 0)).toBe(true);
  });

  it("offers only the kinds of search that find something", () => {
    const kinds = engine.kindsWithHits("رحمة");
    expect(kinds).toContain("word");
    expect(kinds).not.toContain("name");
    for (const mode of kinds) expect(engine.search({ text: "رحمة", mode }).total, mode).toBeGreaterThan(0);
    expect(engine.kindsWithHits("موسى")).toContain("name");
    // A verse number is the same search however it is read.
    expect(engine.kindsWithHits("2:255")).toEqual([]);
    expect(engine.kindsWithHits("زقزقزق")).toEqual([]);
  });

  it("says what the other modes would find", () => {
    expect(engine.search({ text: "رحمة", mode: "meaning" })).toMatchObject({ miss: "no-meaning", elsewhere: 115 });
    expect(engine.search({ text: "mercy", mode: "word" })).toMatchObject({ miss: "nothing", elsewhere: 339 });
    expect(find("رحمة").elsewhere).toBe(0);
  });
});
