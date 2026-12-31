import { stems } from "@/lib/search/topics/stem";
import type { TopicsFile } from "@/lib/search/topics/topicsFile";

/** How much a match says about the verse: its main topic, another one, a passing word. */
const FIRST_TOPIC = 3;
const OTHER_TOPIC = 2.2;
const TERM = 1.4;
/** Where no verse has every word, how much of the best one's rare words another needs. */
const NEARLY = 0.7;
/** Words that say little beside another: a verse on mockery answers "mockery of others". */
const SOFT = new Set(stems("all every human humans people others other someone person things thing الناس الآخرين الآخر الأشخاص الأشياء"));
/** "Forgiving others" and "pardoning people" are one question. */
const SOFT_BESIDE = 1.8;
/** Words of one meaning, so that either finds the other. */
const TWINS = [
  "forgive forgiveness pardon",
  "العفو المغفرة المسامحة",
  "miser miserly stinginess stingy",
  "mock mockery ridicule",
  "السخرية الاستهزاء",
  "alms almsgiving zakat",
  "fight fighting war battle",
].map((group) => new Set(stems(group)));
/** What another word of the same meaning counts, beside the typed one. */
const TWIN = 0.85;
/** All the words in one topic is the topic asked for, not several that share words. */
const WHOLE_TOPIC = 1.6;

export interface TopicMatch {
  /** Per verse, 0 where it does not match. */
  score: Float32Array;
  found: number;
  /** Fewer than all the typed words were found together. */
  partial: boolean;
  /** The part of the typed words that the best verses have, 0 to 1. */
  share: number;
}

export interface PreparedTopics {
  search(text: string): TopicMatch;
  /** Roots whose sense has all the words, those that say nothing else first. */
  rootsMeaning(text: string): { root: string; english: string; arabic: string }[];
  of(ayah: number): { english: string; arabic: string }[];
}

export function prepareTopics(file: TopicsFile): PreparedTopics {
  const ayahs = file.ayahTopics.length;
  /** stem -> verse -> weight, strongest place only. */
  const postings = new Map<string, Map<number, number>>();
  const add = (stem: string, ayah: number, weight: number) => {
    let at = postings.get(stem);
    if (!at) postings.set(stem, (at = new Map()));
    at.set(ayah, Math.max(at.get(ayah) ?? 0, weight));
  };
  const topicStems = file.topics.map(([english, arabic]) => [stems(english), stems(arabic)] as const);
  const termStems = file.terms.map(stems);
  file.ayahTopics.forEach((topics, ayah) => {
    topics.forEach((topic, i) => {
      for (const side of topicStems[topic]) for (const stem of side) add(stem, ayah, i ? OTHER_TOPIC : FIRST_TOPIC);
    });
    for (const term of file.ayahTerms[ayah]) for (const stem of termStems[term]) add(stem, ayah, TERM);
  });

  /** Each sense apart: "to rise; to increase" is not one phrase. */
  const senses = file.roots.map(([root, english, arabic]) =>
    ({ root, english, arabic, stems: [english, arabic].flatMap((side) => side.split(";").map(stems)) }));

  /** A word still being typed, or a longer form of the stem: "backbit" for backbiting. */
  function spread(stem: string, last: boolean): string[] {
    if (postings.has(stem)) return [stem];
    if (!last || stem.length < 4) return [];
    return [...postings.keys()].filter((key) => key.startsWith(stem));
  }

  /** The typed word and the others of its meaning, with what each counts. */
  function meant(stem: string, last: boolean): [string, number][] {
    const twins = TWINS.filter((group) => group.has(stem)).flatMap((group) => [...group]).filter((twin) => twin !== stem && postings.has(twin));
    return [...spread(stem, last).map((key): [string, number] => [key, 1]), ...twins.map((twin): [string, number] => [twin, TWIN])];
  }

  return {
    search(text) {
      const all = stems(text);
      const firm = all.filter((stem) => !SOFT.has(stem));
      const wanted = firm.length ? firm : all;
      const soft = firm.length ? all.filter((stem) => SOFT.has(stem)) : [];
      const words = wanted.map((stem, i) => meant(stem, i === wanted.length - 1));
      /** The topic has every word that matters, itself or by its meaning. */
      const covers = (side: string[]) => side.length > 0 && words.every((keys) => keys.some(([key]) => side.includes(key)));
      const score = new Float32Array(ayahs);
      const held = new Uint8Array(ayahs);
      const heldRare = new Float32Array(ayahs);
      words.forEach((keys) => {
        const best = new Map<number, number>();
        for (const [key, counts] of keys) {
          for (const [ayah, weight] of postings.get(key)!) best.set(ayah, Math.max(best.get(ayah) ?? 0, weight * counts));
        }
        if (!best.size) return;
        const rare = Math.log(1 + ayahs / best.size);
        for (const [ayah, weight] of best) {
          score[ayah] += weight * rare;
          held[ayah]++;
          heldRare[ayah] += rare;
        }
      });
      const most = held.reduce((max, n) => Math.max(max, n), 0);
      // With words left over, the rare ones say what was meant: "mockery of others" is not "others".
      const rarest = heldRare.reduce((max, n) => Math.max(max, n), 0);
      const enough = (ayah: number) => (most === wanted.length ? held[ayah] === most : heldRare[ayah] >= rarest * NEARLY);
      let found = 0;
      for (let ayah = 0; ayah < ayahs; ayah++) {
        if (!most || !enough(ayah)) {
          score[ayah] = 0;
          continue;
        }
        found++;
        for (const stem of soft) if (postings.get(stem)?.has(ayah)) score[ayah] *= 1.15;
        const whole = file.ayahTopics[ayah].flatMap((topic) => topicStems[topic].filter(covers));
        if (whole.length) {
          // Closer still when the topic says nothing else.
          const spare = Math.min(...whole.map((side) => side.filter((stem) => !SOFT.has(stem)).length - wanted.length));
          score[ayah] *= WHOLE_TOPIC + 0.4 / (1 + Math.max(0, spare));
          if (soft.length && whole.some((side) => side.some((stem) => SOFT.has(stem)))) score[ayah] *= SOFT_BESIDE;
        }
      }
      return { score, found, partial: most < wanted.length, share: wanted.length ? most / wanted.length : 0 };
    },
    rootsMeaning(text) {
      const wanted = stems(text);
      if (!wanted.length) return [];
      return senses
        .map(({ stems: all, ...root }) => ({ root, spare: Math.min(...all.filter((sense) => wanted.every((stem) => sense.includes(stem))).map((sense) => sense.length - wanted.length)) }))
        .filter(({ spare }) => spare < Infinity)
        .sort((a, b) => a.spare - b.spare)
        .map(({ root }) => root);
    },
    of: (ayah) => file.ayahTopics[ayah].map((topic) => ({ english: file.topics[topic][0], arabic: file.topics[topic][1] })),
  };
}
