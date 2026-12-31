import sources from "./sources.json";
import { factId } from "./factId";
import {
    DATASET, FIELDS, PLACE_RELATIONS,
    type FactValue, type Field, type PlaceRelation, type ProposalInput, type UserAction,
} from "./types";

export const LIMITS = { label: 300, text: 200, title: 300, number: 20, quote: 2000, reason: 2000, note: 2000, voteNote: 500, entries: 60 } as const;
export const YEAR_MIN = -100;
export const YEAR_MAX = 1500;
export const MIN_QUOTE = 4;
export const MIN_REASON = 10;

/** A person has one of each of these; of the others he can have several. */
const SINGLE: readonly Field[] = ["name", "known", "name_en"];

export function actionsFor(field: Field, hasValue: boolean): UserAction[] {
    if (field === "person") return ["split"];
    if (!hasValue) return ["add"];
    return SINGLE.includes(field) ? ["change"] : ["change", "remove"];
}

/** Which part of the form is wrong → key of the message (Corrections.errors.*). */
export type FieldErrors = Partial<Record<
    "body" | "record" | "field" | "action" | "current" | "value" | "source" | "volume" | "page" | "quote" | "reason", string
>>;
export type Parsed = { ok: true; proposal: ProposalInput } | { ok: false; errors: FieldErrors };

const RECORD_ID = /^[a-z_]+(-[a-z0-9]+)+$/;
const ENTRY_ID = RECORD_ID;
const SOURCE_KEYS = new Set(sources.map((s) => s.key));

// Characters that make text read differently from what is stored: controls, zero-width
// and direction marks. Line breaks stay, and so do the Arabic number and verse signs,
// which Unicode counts among them.
const INVISIBLE = /(?![\n\u0600-\u0605\u06dd])[\p{Cc}\p{Cf}]/gu;

function clean(value: unknown): string {
    if (typeof value !== "string") return "";
    return value.replace(/\r\n?/g, "\n").replace(/\t/g, " ").replace(INVISIBLE, "").normalize("NFC").trim();
}

function line(value: unknown): string {
    return clean(value).replace(/\s+/g, " ");
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Letters and digits only: "...." is not a quote. */
export function countLetters(text: string): number {
    return (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
}

export function parseValue(field: Field, raw: unknown): FactValue | null {
    if (!isRecord(raw)) return null;
    const short = (v: unknown) => {
        const t = line(v);
        return t && t.length <= LIMITS.text && countLetters(t) > 0 ? t : null;
    };
    switch (field) {
        case "name": case "known": case "name_en": case "kunya": case "nisba": {
            const text = short(raw.text);
            return text ? { text } : null;
        }
        case "born": case "died": {
            const year = raw.year;
            return typeof year === "number" && Number.isInteger(year) && year >= YEAR_MIN && year <= YEAR_MAX && year !== 0 ? { year } : null;
        }
        case "place": {
            const place = short(raw.place);
            return place && PLACE_RELATIONS.includes(raw.rel as PlaceRelation) ? { place, rel: raw.rel as PlaceRelation } : null;
        }
        case "teacher": case "student": {
            const name = short(raw.name);
            const id = line(raw.id);
            if (!name || (id && !RECORD_ID.test(id))) return null;
            return id ? { name, id } : { name };
        }
        case "person": {
            const name = short(raw.name);
            if (!name || !Array.isArray(raw.entries)) return null;
            const entries = [...new Set(raw.entries.map(line))];
            if (!entries.length || entries.length > LIMITS.entries || !entries.every((e) => ENTRY_ID.test(e) && e.length <= 60)) return null;
            return { entries, name };
        }
    }
}

/** Reads what a client sent; anything unexpected is dropped or refused. */
export function parseProposal(body: unknown): Parsed {
    if (!isRecord(body)) return { ok: false, errors: { body: "invalid" } };
    const errors: FieldErrors = {};

    const recordId = line(body.record_id);
    if (!RECORD_ID.test(recordId) || recordId.length > 60) errors.record = "invalid";
    const recordLabel = line(body.record_label).slice(0, LIMITS.label);

    const field = body.field as Field;
    if (!FIELDS.includes(field)) return { ok: false, errors: { ...errors, field: "invalid" } };

    const hasCurrent = body.current_value !== undefined && body.current_value !== null;
    const current = hasCurrent && field !== "person" ? parseValue(field, body.current_value) : null;
    if (hasCurrent && field !== "person" && !current) errors.current = "invalid";
    const action = body.action as UserAction;
    if (!actionsFor(field, current !== null).includes(action)) errors.action = "invalid";

    let proposed: FactValue | null = null;
    if (action !== "remove") {
        proposed = parseValue(field, body.proposed_value);
        if (!proposed) errors.value = field === "born" || field === "died" ? "year" : field === "person" ? "split" : "value";
        else if (current && factId(field, proposed) === factId(field, current)) errors.value = "same";
    }

    // A record keeps the entry it is named after; the other group has to be named.
    if (proposed && "entries" in proposed && proposed.entries.includes(recordId)) errors.value = "ownEntry";

    const quote = clean(body.quote);
    const reason = clean(body.reason);
    const quoteCounts = countLetters(quote) >= MIN_QUOTE;
    if (quote.length > LIMITS.quote) errors.quote = "tooLong";
    else if ((action === "add" || action === "change" || quote) && !quoteCounts) errors.quote = "needed";
    if (reason.length > LIMITS.reason) errors.reason = "tooLong";
    // "He was not his teacher" is seldom written anywhere: an argument will do.
    else if ((action === "remove" || action === "split") && !quoteCounts && countLetters(reason) < MIN_REASON) errors.reason = "quoteOrReason";

    const sourceKey = line(body.source_key) || null;
    const sourceTitle = line(body.source_title);
    const volume = line(body.volume);
    const page = line(body.page);
    if (sourceKey && !SOURCE_KEYS.has(sourceKey)) errors.source = "invalid";
    else if (sourceTitle.length > LIMITS.title) errors.source = "tooLong";
    else if (quote && !sourceKey && !sourceTitle) errors.source = "needed";
    if (volume.length > LIMITS.number) errors.volume = "tooLong";
    if (page.length > LIMITS.number) errors.page = "tooLong";
    // A book we do not hold can only be looked up by a person, who needs the page.
    else if (quote && !sourceKey && !page) errors.page = "needed";

    if (Object.keys(errors).length) return { ok: false, errors };
    const source = line(body.fact_source);
    return {
        ok: true,
        proposal: {
            dataset: DATASET,
            record_id: recordId,
            record_label: recordLabel,
            field,
            fact_id: current ? factId(field, current, ENTRY_ID.test(source) ? source : "") : null,
            action,
            current_value: current,
            proposed_value: proposed,
            source_key: sourceKey,
            source_title: sourceKey ? "" : sourceTitle,
            volume,
            page,
            quote,
            reason,
        },
    };
}
