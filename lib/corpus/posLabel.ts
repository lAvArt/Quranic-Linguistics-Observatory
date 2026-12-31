import type { CorpusToken, PartOfSpeech } from "@/lib/schema/types";

/**
 * Every tag of the Quranic Arabic Corpus and the app class it belongs to.
 *
 * Source: https://corpus.quran.com/documentation/tagset.jsp. The one addition
 * is DET, the definite article: the morphology file tags it but the page does
 * not list it. It is always a prefix, so no word is ever labelled with it.
 *
 * Spelled out in full on purpose. The rule this replaced sent every unlisted
 * tag to "noun" and anything starting with V to "verb", so إِنَّ (ACC) counted
 * as a noun, the vocative (VOC) as a verb and time adverbs (T) as particles.
 */
export const QAC_TAG_POS = {
  // Nominals
  N: "N",
  PN: "N",
  IMPN: "N",
  T: "N",
  LOC: "N",
  ADJ: "ADJ",
  PRON: "PRON",
  DEM: "PRON",
  REL: "PRON",
  // Verbs. IMPV is not one: it is the lām of command, a particle.
  V: "V",
  // Particles
  P: "P",
  DET: "P",
  EMPH: "P",
  IMPV: "P",
  PRP: "P",
  CONJ: "P",
  SUB: "P",
  ACC: "P",
  AMD: "P",
  ANS: "P",
  AVR: "P",
  CAUS: "P",
  CERT: "P",
  CIRC: "P",
  COM: "P",
  COND: "P",
  EQ: "P",
  EXH: "P",
  EXL: "P",
  EXP: "P",
  FUT: "P",
  INC: "P",
  INT: "P",
  INTG: "P",
  NEG: "P",
  PREV: "P",
  PRO: "P",
  REM: "P",
  RES: "P",
  RET: "P",
  RSLT: "P",
  SUP: "P",
  SUR: "P",
  VOC: "P",
  INL: "P",
} as const satisfies Record<string, PartOfSpeech>;

export type QacTag = keyof typeof QAC_TAG_POS;

export function isQacTag(tag: string | null | undefined): tag is QacTag {
  return Boolean(tag) && Object.hasOwn(QAC_TAG_POS, tag as string);
}

export type PosTagKey = `PosTag.${QacTag}` | `PosTag.group.${PartOfSpeech}`;

/**
 * Message key naming a word's part of speech, for a translator without a
 * namespace: `const t = useTranslations(); t(posTagKey(token))`.
 *
 * The exact tag wins, because the class is too coarse to show: P holds every
 * particle, and calling الٓمٓ or لَا a "preposition" is wrong. Tokens without a
 * tag (the small built-in sample) fall back to the name of their class.
 */
export function posTagKey(token: Pick<CorpusToken, "pos" | "tag">): PosTagKey {
  return isQacTag(token.tag) ? `PosTag.${token.tag}` : `PosTag.group.${token.pos}`;
}
