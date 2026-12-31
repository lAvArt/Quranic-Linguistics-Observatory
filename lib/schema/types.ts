export type PartOfSpeech = "N" | "V" | "P" | "ADJ" | "PRON";

export interface Morphology {
  features: Record<string, string>;
  gloss: string | null;
  stem: string | null;
}

export interface CorpusToken {
  id: string;
  sura: number;
  ayah: number;
  position: number;
  text: string;
  root: string;
  lemma: string;
  pos: PartOfSpeech;
  /** Raw Quranic Arabic Corpus tag (e.g. ACC, INL). Show it through posTagKey(). */
  tag?: string;
  morphology: Morphology;
}

export interface RootWordFlow {
  root: string;
  lemma: string;
  count: number;
  tokenIds: string[];
}

export interface AyahRecord {
  id: string;
  suraId: number;
  ayahNumber: number;
  textUthmani: string;
  textSimple?: string;
  tokenIds: string[];
}

