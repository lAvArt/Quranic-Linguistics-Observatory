import type { CorpusToken } from "@/lib/schema/types";

export interface ExampleAyah {
  sura: number;
  ayah: number;
  words: CorpusToken[];
  /** The first of the sought words in the ayah. */
  tokenId: string;
}

/** An ayah in this range reads in a glance and still says something. */
const SHORT = 4;
const LONG = 20;
/** The chosen word's own ayah is shown even when longer, up to here. */
const LONGEST_OWN = 30;

const ayahsOf = new WeakMap<readonly CorpusToken[], Map<string, CorpusToken[]>>();

/** Every ayah's words, made once per corpus. */
export function ayahIndex(tokens: readonly CorpusToken[]): Map<string, CorpusToken[]> {
  let index = ayahsOf.get(tokens);
  if (!index) {
    index = new Map();
    for (const token of tokens) {
      const key = `${token.sura}:${token.ayah}`;
      const words = index.get(key);
      if (words) words.push(token);
      else index.set(key, [token]);
    }
    for (const words of index.values()) words.sort((a, b) => a.position - b.position);
    ayahsOf.set(tokens, index);
  }
  return index;
}

/**
 * A few ayahs holding the sought words: the chosen word's own one first, then
 * short ones from different surahs, then whatever is shortest.
 */
export function pickExampleAyahs(
  matching: readonly CorpusToken[],
  index: Map<string, CorpusToken[]>,
  own: { sura: number; ayah: number },
  max = 3,
): ExampleAyah[] {
  const found = new Map<string, ExampleAyah>();
  for (const token of matching) {
    const key = `${token.sura}:${token.ayah}`;
    if (found.has(key)) continue;
    const words = index.get(key);
    if (words) found.set(key, { sura: token.sura, ayah: token.ayah, words, tokenId: token.id });
  }

  const picked: ExampleAyah[] = [];
  const take = (example: ExampleAyah) => {
    if (picked.length < max && !picked.includes(example)) picked.push(example);
  };
  const chosen = found.get(`${own.sura}:${own.ayah}`);
  if (chosen && chosen.words.length <= LONGEST_OWN) take(chosen);

  const all = [...found.values()];
  const readable = all.filter((e) => e.words.length >= SHORT && e.words.length <= LONG);
  for (const example of readable) {
    if (!picked.some((p) => p.sura === example.sura)) take(example);
  }
  readable.forEach(take);
  if (picked.length < max) [...all].sort((a, b) => a.words.length - b.words.length).forEach(take);
  return picked;
}
