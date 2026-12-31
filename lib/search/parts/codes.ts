/**
 * What can be asked of the parts of a word: "carries the prefix و", "has هم
 * attached", "is a passive verb".
 *
 * A code is `group.value`, short enough for an address. Values of one group are
 * alternatives (either will do); different groups must all hold.
 */
export const PART_GROUPS = [
  /** A prefix by its letters (w, al), or by letters and use (wCONJ, lEMPH). */
  "pre",
  /** A pronoun joined to the word: object, possessor, or after a preposition. */
  "att",
  /** What that pronoun is joined to: V, N (any noun) or P (any particle). */
  "on",
  /** A pronoun standing as its own word. */
  "sep",
  /** The ending of a verb that names its subject: وا، نا، تم. */
  "subj",
  /** Any other ending: the ن of emphasis, the م of ٱللَّهُمَّ. */
  "suf",
  "aspect", "voice", "mood", "form", "derived",
  "person", "gender", "number", "case", "state",
  /** كان and its sisters, إنّ and its sisters, كاد and its sisters. */
  "fam",
  /** Any part with this Quranic Arabic Corpus tag, wherever it sits in the word. */
  "part",
] as const;
export type PartGroup = (typeof PART_GROUPS)[number];
export type PartCode = `${PartGroup}.${string}`;

/** Groups that point at one part of the word, which is then what gets marked. */
const POINTING: ReadonlySet<string> = new Set<PartGroup>(["pre", "att", "sep", "subj", "suf", "part"]);

export const groupOf = (code: string) => code.slice(0, code.indexOf(".")) as PartGroup;
export const valueOf = (code: string) => code.slice(code.indexOf(".") + 1);
export const pointsAtPart = (code: string) => POINTING.has(groupOf(code));

export function isPartCode(value: string): value is PartCode {
  return /^[a-z]+\.[A-Za-z0-9]{1,8}$/.test(value) && (PART_GROUPS as readonly string[]).includes(groupOf(value));
}

/** Prefixes as they are written, by the source's name for them. */
export const PREFIX_TEXT: Record<string, string> = {
  w: "\u0648", f: "\u0641", b: "\u0628", l: "\u0644", k: "\u0643", s: "\u0633",
  al: "\u0627\u0644", a: "\u0623", t: "\u062A", ya: "\u064A\u0627", ha: "\u0647\u0627",
};

/** Joined pronouns by person, gender and number. */
export const ATTACHED_TEXT: Record<string, string> = {
  "3MS": "\u0647", "3FS": "\u0647\u0627", "3D": "\u0647\u0645\u0627", "3MP": "\u0647\u0645", "3FP": "\u0647\u0646",
  "2MS": "\u0643\u064E", "2FS": "\u0643\u0650", "2D": "\u0643\u0645\u0627", "2MP": "\u0643\u0645", "2FP": "\u0643\u0646",
  "1S": "\u064A", "1P": "\u0646\u0627",
};
/** Pronouns that stand alone. */
export const SEPARATE_TEXT: Record<string, string> = {
  "3MS": "\u0647\u0648", "3FS": "\u0647\u064A", "3D": "\u0647\u0645\u0627", "3MP": "\u0647\u0645", "3FP": "\u0647\u0646",
  "2MS": "\u0623\u0646\u062A\u064E", "2FS": "\u0623\u0646\u062A\u0650", "2D": "\u0623\u0646\u062A\u0645\u0627", "2MP": "\u0623\u0646\u062A\u0645", "2FP": "\u0623\u0646\u062A\u0646",
  "1S": "\u0623\u0646\u0627", "1P": "\u0646\u062D\u0646",
};
/** Verb endings that name the subject, in the past and present where they differ. */
export const SUBJECT_TEXT: Record<string, string> = {
  "3MP": "\u0648\u0627\u060C \u0648\u0646", "3D": "\u0627\u060C \u0627\u0646", "3FP": "\u0646", "2MS": "\u062A\u064E", "2FS": "\u062A\u0650\u060C \u064A",
  "2D": "\u062A\u0645\u0627\u060C \u0627\u0646", "2MP": "\u062A\u0645\u060C \u0648\u0646", "2FP": "\u062A\u0646\u060C \u0646", "1S": "\u062A\u064F", "1P": "\u0646\u0627",
};
