import type { Traveller } from "@/lib/rijal/journey";
import { nameTokens } from "@/lib/rijal/names";

/** Names are typed without marks, without the article, and in either script. */
export interface Key { words: string[]; run: string }

const bare = (word: string) => (/^ال(?!له$).{2,}/.test(word) ? word.slice(2) : word);

/** "bukhary", "ahmed" and "hanbel" are the same to us as "bukhari", "ahmad" and "hanbal". */
const loose = (text: string) => text.toLowerCase().replace(/e/g, "a").replace(/o/g, "u").replace(/y/g, "i").replace(/([a-z])\1/g, "$1");

const wordsOf = (text: string) => nameTokens(loose(text.normalize("NFD").replace(/['’‘ʿʾʻ`]/g, ""))).filter((w) => w !== "al");

export const keyOf = ([, ar, en]: Traveller): Key => {
  const words = [...wordsOf(ar), ...wordsOf(en)].map(bare);
  return { words, run: `${wordsOf(ar).join("")} ${wordsOf(en).join("")}` };
};

/** Every word asked for begins a word of the name, or the whole of it runs through the name ("abdallah", "Abd Allah"). */
export function finder(query: string): (key: Key) => boolean {
  const asked = wordsOf(query), run = asked.join("");
  if (!run) return () => true;
  return ({ words, run: whole }) => asked.map(bare).every((a) => words.some((w) => w.startsWith(a))) || (run.length > 3 && whole.includes(run));
}
