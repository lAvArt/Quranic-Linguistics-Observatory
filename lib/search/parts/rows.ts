import { decodeCorpus, type CorpusFile } from "@/lib/corpus/corpusStatic";
import { SURAH_NAMES } from "@/lib/data/surahData";
import { hasArabic } from "@/lib/search/engine/keys";
import type { PartsFile } from "@/lib/search/parts/partsFile";
import { stems } from "@/lib/search/topics/stem";
import type { TopicsFile } from "@/lib/search/topics/topicsFile";

/** The rows of migration 009, made from the same files the site reads. */
export interface TokenRow {
  id: string;
  sura: number;
  ayah: number;
  position: number;
  text: string;
  root: string;
  lemma: string;
  pos: string;
  tag: string;
  part_codes: string[];
  morphology: { features: Record<string, string>; stem: string | null; gloss: null };
}

export interface PartRow {
  token_id: string;
  part: number;
  text: string;
  codes: string[];
}

export function databaseRows(corpus: CorpusFile, parts: PartsFile): { tokens: TokenRow[]; parts: PartRow[] } {
  const partRows: PartRow[] = [];
  const tokens = decodeCorpus(corpus).map((token, w): TokenRow => {
    const pattern = parts.patterns[parts.words[w]];
    const codes = new Set<string>();
    let at = 0;
    for (let i = 0; i < pattern.length; i += 2) {
      const own = parts.sets[pattern[i + 1]].map((code) => parts.codes[code]);
      own.forEach((code) => codes.add(code));
      partRows.push({ token_id: token.id, part: i / 2 + 1, text: token.text.slice(at, at + pattern[i]), codes: own });
      at += pattern[i];
    }
    if (at !== token.text.length) throw new Error(`Parts of ${token.id} do not add up to the word`);
    return {
      id: token.id,
      sura: token.sura,
      ayah: token.ayah,
      position: token.position,
      text: token.text,
      root: token.root,
      lemma: token.lemma,
      pos: token.pos,
      tag: token.tag ?? "",
      part_codes: [...codes],
      morphology: { features: token.morphology.features as Record<string, string>, stem: token.morphology.stem, gloss: null },
    };
  });
  return { tokens, parts: partRows };
}

export interface TopicRow {
  ayah_id: string;
  topics_en: string[];
  topics_ar: string[];
  words_en: string[];
  words_ar: string[];
  search_en: string;
  search_ar: string;
}

/** A row for each verse that has topics. */
export function topicRows(file: TopicsFile): TopicRow[] {
  const rows: TopicRow[] = [];
  let index = 0;
  for (let sura = 1; sura <= 114; sura++) {
    for (let ayah = 1; ayah <= SURAH_NAMES[sura].verses; ayah++, index++) {
      const topics = file.ayahTopics[index].map((topic) => file.topics[topic]);
      if (!topics.length) continue;
      const words = file.ayahTerms[index].map((term) => file.terms[term]);
      const row = {
        topics_en: topics.map(([english]) => english),
        topics_ar: topics.map(([, arabic]) => arabic),
        words_en: words.filter((word) => !hasArabic(word)),
        words_ar: words.filter(hasArabic),
      };
      rows.push({
        ayah_id: `${sura}:${ayah}`,
        ...row,
        search_en: stems([...row.topics_en, ...row.words_en].join(" ")).join(" "),
        search_ar: stems([...row.topics_ar, ...row.words_ar].join(" ")).join(" "),
      });
    }
  }
  return rows;
}
