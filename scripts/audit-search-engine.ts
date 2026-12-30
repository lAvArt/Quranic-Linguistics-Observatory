/**
 * Audit: can the search engine find every word of the Quran?
 *
 * For each of the 77,429 words, searching its text as written, its root and its
 * lemma must all return that very word. Then a list of everyday spellings, all
 * written by hand for this check, must each lead to the root (or, for words
 * without one, the lemma) that a reader would expect.
 *
 * Exits with an error if anything is missed.
 *
 * Run: npm run audit:engine
 */
import { baseKey } from "../lib/search/engine/keys";
import { engineFromDisk } from "../lib/search/engine/testEngine";
import type { SearchResult } from "../lib/search/engine/types";

/** What people type, and the root the corpus files it under. */
const MODERN_ROOTS: [typed: string, root: string][] = [
  ["الصلاة", "صلو"], ["الزكاة", "زكو"], ["الحياة", "حيي"], ["السماوات", "سمو"], ["الكتاب", "كتب"],
  ["الرحمان", "رحم"], ["العالمين", "علم"], ["الصالحين", "صلح"], ["الصالحات", "صلح"], ["آمنوا", "امن"],
  ["المؤمنون", "امن"], ["المؤمنات", "امن"], ["آيات", "ايي"], ["بآياتنا", "ايي"], ["شيئا", "شيا"],
  ["سيئات", "سوا"], ["خطيئة", "خطا"], ["يسألونك", "سال"], ["مسؤولا", "سال"], ["أفئدة", "فاد"],
  ["الملائكة", "ملك"], ["ملائكته", "ملك"], ["النساء", "نسو"], ["الآخرة", "اخر"], ["القرآن", "قرا"],
  ["قرآنا", "قرا"], ["الليل", "ليل"], ["الشيطان", "شطن"], ["الإنسان", "انس"], ["إلهكم", "اله"],
  ["والدين", "ولد"], ["الوالدين", "ولد"], ["أموالهم", "مول"], ["أولادكم", "ولد"], ["أزواجا", "زوج"],
  ["جنات", "جنن"], ["الأنهار", "نهر"], ["خالدين", "خلد"], ["أصحاب", "صحب"], ["الظالمين", "ظلم"],
  ["الكافرون", "كفر"], ["كافرين", "كفر"], ["المنافقين", "نفق"], ["الصابرين", "صبر"], ["الصادقين", "صدق"],
  ["الخاسرون", "خسر"], ["ميثاق", "وثق"], ["الميزان", "وزن"], ["مشكاة", "شكو"], ["النجاة", "نجو"],
  ["الربا", "ربو"], ["التقوى", "وقي"], ["الهدى", "هدي"], ["ثلاثة", "ثلث"], ["القيامة", "قوم"],
  ["الأمانات", "امن"], ["الغمام", "غمم"], ["رؤوسكم", "راس"], ["بئس", "باس"], ["آلاء", "الو"],
];

/** Words without a root: names and particles, by their lemma without marks. */
const MODERN_LEMMAS: [typed: string, lemma: string][] = [
  ["إبراهيم", "ابرهيم"], ["إسماعيل", "اسمعيل"], ["إسحاق", "اسحق"], ["هارون", "هرون"], ["سليمان", "سليمن"],
  ["داوود", "داود"], ["إسرائيل", "اسراييل"], ["لقمان", "لقمن"], ["التوراة", "توريه"], ["موسى", "موسي"],
  ["هؤلاء", "هذا"], ["أولئك", "اوليك"], ["ذلك", "ذلك"], ["لكن", "لكن"], ["هذا", "هذا"],
];

const bare = (text: string) => baseKey(text).replace(/[\u0627\u0621]/g, "");

async function main() {
  const started = performance.now();
  const { corpus, engine } = await engineFromDisk();
  const [aRoot, aLemma] = corpus.analyses;
  const [eText, , , eAnalysis] = corpus.entries;

  const covers = (result: SearchResult) => {
    const found = new Set<number>();
    result.hits.start.forEach((w, i) => {
      for (let k = 0; k < Math.max(1, result.hits.length[i]); k++) found.add(w + k);
    });
    return found;
  };

  /** Search each distinct value once, then look for every word that has it. */
  function check(what: string, valueOf: (entry: number) => string, queryOf: (value: string) => string) {
    const places = new Map<string, number[]>();
    corpus.words.forEach((entry, w) => {
      const value = valueOf(entry);
      if (!value) return;
      const list = places.get(value);
      if (list) list.push(w);
      else places.set(value, [w]);
    });
    let words = 0;
    const missed: string[] = [];
    for (const [value, at] of places) {
      const result = engine.search({ text: queryOf(value) });
      const found = covers(result);
      words += at.length;
      if (result.approximate || at.some((w) => !found.has(w))) missed.push(value);
    }
    console.log(`${what}: ${places.size} distinct, ${words} words, ${missed.length} missed ${missed.slice(0, 10).join(" ")}`);
    return missed.length;
  }

  let failures = 0;
  failures += check("As written", (e) => corpus.texts[eText[e]], (text) => text);
  failures += check("By root", (e) => corpus.roots[aRoot[eAnalysis[e]]], (root) => `root:${root}`);
  failures += check("By lemma", (e) => corpus.lemmas[aLemma[eAnalysis[e]]], (lemma) => lemma);

  const guessed: string[] = [];
  const wrong: string[] = [];
  const judge = (typed: string, result: SearchResult, right: boolean) => {
    if (!result.total || !right) wrong.push(typed);
    else if (result.approximate) guessed.push(typed);
  };
  for (const [typed, root] of MODERN_ROOTS) {
    const result = engine.search({ text: typed });
    judge(typed, result, result.roots.some((r) => r.root === root));
  }
  for (const [typed, lemma] of MODERN_LEMMAS) {
    const result = engine.search({ text: typed });
    judge(typed, result, result.facets.lemma.some(([found]) => bare(found) === bare(lemma)));
  }
  console.log(
    `Modern spellings: ${MODERN_ROOTS.length + MODERN_LEMMAS.length} tried, ${wrong.length} wrong ${wrong.join(" ")}` +
    `, ${guessed.length} found only by a looser spelling ${guessed.join(" ")}`,
  );
  failures += wrong.length;

  console.log(`${failures ? "FAILED" : "Passed"} in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  if (failures) process.exitCode = 1;
}

void main();
