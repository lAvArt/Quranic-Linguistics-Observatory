import { ROOT_GLOSSES } from "@/lib/data/rootGlosses";

/**
 * The recorded English sense of a root, by its corpus spelling.
 *
 * root-stats.json carries the same senses, but it is a 1.3 MB download of
 * counts and example verses the engine has no use for. This repeats how
 * scripts/build-root-stats.ts resolves them; a test holds the two equal for
 * every root, so neither can drift.
 */

// Inside a root every alif or hamza letter stands for the hamza: the corpus
// writes امن where the gloss table has ءمن.
const hamzaKey = (root: string) => root.replace(/[\u0627\u0622\u0623\u0625\u0671\u0626\u0624]/g, "\u0621");

/** Frequent roots ROOT_GLOSSES misses or spells differently. */
const EXTRA_GLOSSES: readonly [string, string][] = [
  ["اله", "God / deity"],
  ["قرء", "to read / recite"],
  ["وحي", "to reveal / inspire"],
  ["دين", "religion / judgment / debt"],
  ["شهد", "to witness / testify"],
  ["نعم", "blessing / favor"],
  ["فضل", "bounty / favor"],
  ["وقي", "to protect / piety"],
  ["خوف", "fear"],
  ["دنو", "near / this world"],
  ["ذهب", "to go / gold"],
  ["جيء", "to come"],
  ["رود", "to will / intend"],
  ["تلو", "to recite / follow"],
  ["بعث", "to raise / resurrect / send"],
  ["حشر", "to gather / assemble"],
  ["خلد", "to abide forever / eternal"],
  ["حفظ", "to guard / preserve"],
  ["غيب", "unseen / hidden"],
  ["كبر", "great / to magnify"],
  ["عظم", "great / mighty / bone"],
  ["برك", "blessing"],
  ["عزز", "might / honor"],
  ["حسن", "good / beauty"],
  ["سوء", "evil / bad"],
  ["جزي", "recompense / reward"],
  ["حسب", "account / reckoning"],
  ["مثل", "example / likeness"],
  ["قصص", "story / to narrate"],
  ["ريب", "doubt"],
  ["يقن", "certainty"],
  ["كثر", "many / abundance"],
  ["قلل", "few / little"],
  ["قوو", "strength / power"],
  ["علو", "high / exalted"],
];

const byHamzaKey = new Map<string, string>();
for (const [root, gloss] of [...ROOT_GLOSSES, ...EXTRA_GLOSSES]) {
  const key = hamzaKey(root);
  if (!byHamzaKey.has(key)) byHamzaKey.set(key, gloss);
}

export function rootSense(root: string): string | null {
  return ROOT_GLOSSES.get(root) ?? byHamzaKey.get(hamzaKey(root)) ?? null;
}
