/**
 * Data shape for the narrator map (علم الرجال).
 *
 * Two rules drive it. Every fact is a Claim: the source's own wording plus where
 * it came from, never a parsed or summarised value on its own. And an id is the
 * only identity: narrators share names, so nothing here is ever joined by name.
 */

/** `${dataset}:${externalId}` */
export type Id = string;

export interface Prov {
  sourceId: Id;
  /** Volume, page or entry, exactly as the data gives it. */
  locator?: string;
  /** `file#record` in the imported data, so a displayed fact can be traced back. */
  recordRef: string;
  /** The source that quotes `sourceId`, when the data says so. */
  via?: Id;
}

export interface Claim {
  /** Always shown as is. Dates stay text: sources write ranges, doubts and alternatives. */
  raw: string;
  prov: Prov[];
  /** The passages it was read from, when the data keeps them. */
  quotes?: string[];
}

export interface Source {
  id: Id;
  title: string;
  author?: string;
  edition?: string;
  /** null = the data does not state one. */
  licence: string | null;
}

export const NAME_KINDS = ["full", "kunya", "laqab", "nasab", "nisba", "shuhra", "variant"] as const;
export type NameKind = (typeof NAME_KINDS)[number];

export type NameClaim = Claim & { kind: NameKind };
export type TabaqaClaim = Claim & { schemeId: Id; ordinal: number | null };
export type NoteClaim = Claim & { topic: string };

export interface Narrator {
  id: Id;
  externalId: string;
  display: string;
  names: NameClaim[];
  /** Arrays because sources disagree. */
  birth: Claim[];
  death: Claim[];
  tabaqat: TabaqaClaim[];
  /** `rel`: born, died, lived… as the data labels it. */
  places: (Claim & { rel?: string })[];
  notes: NoteClaim[];
  /** Every record in the books that was joined to this person. */
  foundIn?: Prov[];
  /** A short text written from the sources, not found in them. */
  summary?: Claim;
  /** The data itself doubts this record, for instance as two people in one. */
  needsReview?: boolean;
}

export interface Opinion {
  id: Id;
  narratorId: Id;
  /** null = the source names no critic. */
  critic: string | null;
  text: string;
  /** `rank` is a source's own rank column; it is quoted, never interpreted. */
  kind: "opinion" | "rank";
  prov: Prov[];
  quotes?: string[];
  /** Critic and subject are one person in the data, so one of the two names was probably joined wrongly. */
  ofSelf?: boolean;
  /** The critic had died before the subject was born: the same kind of mistake. */
  tooEarly?: boolean;
}

export type StatedBy = "teacher" | "student" | "table";

export interface Link {
  teacherId: Id;
  studentId: Id;
  /** Whose record states the link; `table` is a separate list of links. */
  statedBy: StatedBy[];
  count?: number;
  /** In how many books the link is stated. */
  books?: number;
  /** One book states it, and the person was picked by the name alone. */
  uncertain?: boolean;
  /** The recorded years make the link impossible. */
  datesConflict?: boolean;
  prov: Prov[];
}

export interface Chain {
  id: Id;
  /** Teacher first. */
  order: Id[];
  /** Breaks a source states between order[index] and order[index + 1]. Never inferred. */
  gapsAfter: { index: number; claim: Claim }[];
  prov: Prov[];
}

export interface Scheme {
  id: Id;
  label: string;
  classes: { ordinal: number; label: string }[];
}

export interface RijalDataset {
  id: string;
  title: string;
  version: string;
  synthetic: boolean;
}

export interface RijalBundle {
  formatVersion: 1;
  dataset: RijalDataset;
  sources: Source[];
  schemes: Scheme[];
  narrators: Narrator[];
  opinions: Opinion[];
  links: Link[];
  chains: Chain[];
}

// ── API shapes ───────────────────────────────────────────────────────────────

export interface Card {
  id: Id;
  display: string;
  kunya: string | null;
  death: string[];
  tabaqat: { schemeId: Id; ordinal: number | null; raw: string }[];
  /** null = the data counts critics only. */
  opinionCount: number | null;
  criticCount: number;
  teacherCount: number;
  studentCount: number;
  /** Other narrators recorded under the same full name. */
  homonymCount: number;
  /** Books that mention the person. */
  bookCount?: number;
  /** In too few books for the map, nearly always one: can be searched and opened, but is not drawn on the map or used in a path. */
  offMap?: true;
}

export interface Neighbour {
  card: Card;
  link: Omit<Link, "teacherId" | "studentId">;
}

export type Side = "teachers" | "students";

export interface NeighbourPage {
  total: number;
  offset: number;
  items: Neighbour[];
  /** People named in the books who are left out of this list. */
  unlisted?: number;
}

export interface EgoResponse {
  center: Card;
  teachers?: NeighbourPage;
  students?: NeighbourPage;
}

export interface SearchResponse {
  total: number;
  items: Card[];
}

export interface MetaResponse {
  dataset: RijalDataset;
  sources: Source[];
  schemes: Scheme[];
  /** `offMap`: people who can be searched but are not drawn; not part of `narrators`. */
  counts: { narrators: number; opinions: number; links: number; chains: number; offMap?: number };
  /** People to begin with, when the data can suggest some. */
  start?: Card[];
  linkMeasure?: "books";
}

export interface NarratorResponse {
  card: Card;
  narrator: Narrator;
  opinions: Opinion[];
}

export interface RecordedChain {
  id: Id;
  nodes: Card[];
  gapsAfter: Chain["gapsAfter"];
  prov: Prov[];
}

export type ComputedPath =
  | { status: "found"; nodes: Card[]; links: Link[] }
  /** `limit` = the search stopped early, which is not the same as "no path". */
  | { status: "none" | "limit" };

export interface PathResponse {
  from: Card;
  to: Card;
  chainTotal: number;
  chains: RecordedChain[];
  /** null when a recorded chain already answers the question. */
  computed: ComputedPath | null;
}
