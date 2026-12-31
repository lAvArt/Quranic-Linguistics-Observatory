export const DATASET = "rijal.people";

/** A field of a person's record; `person` is the record itself (two men in one). */
export const FIELDS = ["name", "known", "name_en", "kunya", "nisba", "born", "died", "place", "teacher", "student", "person"] as const;
export type Field = (typeof FIELDS)[number];

export const PLACE_RELATIONS = [
    "born", "grew_up", "from", "lived", "settled", "studied", "taught", "visited", "judged", "ruled", "fought", "imprisoned", "died", "buried",
] as const;
export type PlaceRelation = (typeof PLACE_RELATIONS)[number];

export type UserAction = "change" | "add" | "remove" | "split";
/** `flag`: a doubtful case that the pipeline found; it proposes nothing. */
export type Action = UserAction | "flag";

export type TextValue = { text: string };
/** Hijri; before the Hijra negative. */
export type YearValue = { year: number };
export type PlaceValue = { place: string; rel: PlaceRelation };
export type PersonValue = { name: string; id?: string };
/** The entries that tell of the other man, and who he is. */
export type SplitValue = { entries: string[]; name: string };
export type FactValue = TextValue | YearValue | PlaceValue | PersonValue | SplitValue;

export type Status = "open" | "accepted" | "rejected" | "duplicate" | "closed" | "withdrawn";
export type CheckResult = "pending" | "found" | "not_found" | "not_held" | "no_quote" | "no_record";
export type Decision = "accepted" | "rejected" | "duplicate" | "closed" | "reopened";

/** What a user sends. */
export interface ProposalInput {
    dataset: typeof DATASET;
    record_id: string;
    record_label: string;
    field: Field;
    fact_id: string | null;
    action: UserAction;
    current_value: FactValue | null;
    proposed_value: FactValue | null;
    source_key: string | null;
    source_title: string;
    volume: string;
    page: string;
    quote: string;
    reason: string;
}

/** Values come back as they are stored: a proposal can reach the table past our
 *  validation, so screens must not trust their shape (see `describeValue`). */
export interface Proposal extends Omit<ProposalInput, "action" | "current_value" | "proposed_value" | "dataset" | "field"> {
    id: string;
    dataset: string;
    field: string;
    action: Action;
    current_value: unknown;
    proposed_value: unknown;
    status: Status;
    check_result: CheckResult;
    check_detail: unknown;
    released_in: string | null;
    created_at: string;
}

export interface OwnProposal extends Proposal {
    decision: { decision: string; note: string; decided_at: string } | null;
}

export interface QueueItem extends Proposal {
    own: boolean;
    author_trust: number | null;
    my_vote: boolean | null;
    votes_for: number | null;
    votes_against: number | null;
    vote_weight: number | null;
    decision_note: string | null;
    decided_by: string | null;
    decided_at: string | null;
    total: number;
}

export interface Me {
    may_submit: boolean;
    maintainer: boolean;
    reviewer: boolean;
    trust: number;
}

/** The fact a "suggest a correction" button stands beside. */
export interface CorrectionTarget {
    recordId: string;
    recordLabel: string;
    field: Field;
    /** Missing: something is to be added. For `person`: all entries of the record. */
    value?: FactValue;
    /** Entry id the shown value rests on, such as `mizan-v06-7054`. */
    source?: string;
}
