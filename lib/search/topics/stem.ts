import { baseKey, hasArabic } from "@/lib/search/engine/keys";

/**
 * Reduces words to what "orphan", "orphans" and "orphan's" share, in English and
 * Arabic, so a question need not use the exact words a topic is written with.
 */

const ENGLISH_STOPWORDS = new Set((
  "a an and or of in on at to for from by with without as is are was were be been being the this that these those it its " +
  "about into over under than then so do does did done has have had not no nor but if when while who whom whose which what where why how " +
  "i me my we us our you your he him his she her they them their there here can could will would should shall may might must " +
  "say says said tell tells told verse verses ayah ayat aya quran quranic koran surah talk talks mention mentions mentioned meaning"
).split(" "));
const ARABIC_STOPWORDS = new Set([..."من في على الى عن مع ما ماذا هل كيف لماذا اين متى الذي التي الذين هذا هذه ذلك تلك هو هي هم كل بعض او ثم لا لم لن قد ان بين عند ايه ايات الايه الايات سوره القران قران تتحدث تتكلم معنى حول".split(" ")].map((word) => baseKey(word)));

const VOWEL = /[aeiouy]/;
/** Vowel-consonant sequences: Porter's measure. */
const measure = (stem: string) => (stem.replace(/[^aeiouy]+/g, "C").replace(/[aeiouy]+/g, "V").match(/VC/g) ?? []).length;

const LONG_ENDINGS: [RegExp, string][] = [
  [/ational$/, "ate"], [/ization$/, "ize"], [/fulness$/, "ful"], [/ousness$/, "ous"], [/iveness$/, "ive"],
  [/ation$/, "ate"], [/ator$/, "ate"], [/alism$/, "al"], [/aliti$/, "al"], [/iviti$/, "ive"], [/biliti$/, "ble"],
  [/ousli$/, "ous"], [/entli$/, "ent"], [/alli$/, "al"], [/eli$/, "e"],
];
const LAST_ENDINGS = /(?:ement|ment|ness|ful|able|ible|ical|ship|hood|ous|ize|ise|ate|ism|al|eri|er|or|ly|li|ion|ant|ent)$/;
/** Pairs no ending rule can join. */
const IRREGULAR: Record<string, string> = {
  forgiven: "forgiv", forgave: "forgiv", gratitude: "grat", hypocrisy: "hypocrit", stingy: "stingi", children: "child", women: "woman", men: "man",
  wives: "wife", lives: "life", people: "peopl", thieves: "thief", prophecy: "prophet", poverty: "poor", obey: "obedi", obeying: "obedi", dying: "death", died: "death", die: "death", dead: "death",
};

/** After Porter's stemmer, shortened: enough for topic phrases. */
export function stemEnglish(value: string): string {
  let word = value.toLowerCase();
  if (IRREGULAR[word]) return IRREGULAR[word];
  if (word.length < 4) return word;
  word = word.replace(/(ss|i)es$/, "$1").replace(/([^s])s$/, "$1");
  const participle = /^(.*?)(?:ing|ed)$/.exec(word);
  if (participle && VOWEL.test(participle[1]) && participle[1].length > 2) {
    word = participle[1].replace(/([^lsz])\1$/, "$1");
  }
  word = word.replace(/([^aeiou])y$/, "$1i");
  for (const [ending, to] of LONG_ENDINGS) {
    if (ending.test(word) && measure(word.replace(ending, "")) > 0) {
      word = word.replace(ending, to);
      break;
    }
  }
  // patience and patient, guidance and guidant.
  word = word.replace(/(e|a)nc(?:e|i)$/, "$1nt");
  const bare = word.replace(LAST_ENDINGS, "");
  if (bare !== word && measure(bare) > 0 && bare.length > 3) word = bare;
  return word.length > 3 ? word.replace(/e$/, "") : word;
}

/** Light stemming: the article, joined particles and common endings come off. */
export function stemArabic(value: string): string {
  let word = baseKey(value).replace(/[^\u0621-\u064A]/g, "");
  const cut = (pattern: RegExp, leave: number) => {
    const next = word.replace(pattern, "");
    if (next !== word && next.length >= leave) word = next;
  };
  cut(/^\u0648(?=\u0627\u0644)/, 3);
  cut(/^(?:[\u0628\u0643\u0641]?\u0627\u0644|\u0644\u0644)/, 3);
  cut(/(?:\u0647\u0627|\u0647\u0645|\u0627\u062A|\u0648\u0646|\u064A\u0646|\u064A\u0647|\u064A\u0629)$/, 3);
  cut(/[\u0647\u0629\u064A]$/, 3);
  return word;
}

/** The words of a phrase that say something, as stems, in order and without repeats. */
export function stems(text: string): string[] {
  const out: string[] = [];
  const words = text.normalize("NFKC").replace(/[\u2019']s\b/g, "").match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  for (const word of words) {
    const arabic = hasArabic(word);
    const plain = arabic ? baseKey(word) : word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if ((arabic ? ARABIC_STOPWORDS : ENGLISH_STOPWORDS).has(plain)) continue;
    const stem = arabic ? stemArabic(word) : stemEnglish(plain);
    if (stem && !out.includes(stem)) out.push(stem);
  }
  return out;
}
