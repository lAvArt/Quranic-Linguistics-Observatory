import { describe, expect, it } from "vitest";
import { correctionsEnabled } from "./access";
import { describeValue } from "./describe";
import { factId } from "./factId";
import { correctionHref, targetFromParams } from "./link";
import { actionsFor, parseProposal, parseValue } from "./validate";

const good = {
    record_id: "tk-2358", record_label: "سعيد بن المسيب", field: "died", fact_source: "mizan-v06-7054",
    action: "change", current_value: { year: 93 }, proposed_value: { year: 94 },
    source_key: "siyar", source_title: "", volume: "4", page: "217", quote: "مات سنة أربع وتسعين", reason: "",
};
const errorsOf = (change: Record<string, unknown>) => {
    const parsed = parseProposal({ ...good, ...change });
    return parsed.ok ? {} : parsed.errors;
};

describe("parseProposal", () => {
    it("accepts a complete proposal and gives it the fact's id", () => {
        const parsed = parseProposal(good);
        expect(parsed).toMatchObject({ ok: true, proposal: { dataset: "rijal.people", field: "died", proposed_value: { year: 94 }, source_key: "siyar" } });
        expect(parsed.ok && parsed.proposal.fact_id).toBe(factId("died", { year: 93 }, "mizan-v06-7054"));
    });

    it("drops everything it does not know, so that no column can be smuggled in", () => {
        const parsed = parseProposal({ ...good, status: "accepted", author: "x", proposed_value: { year: 94, status: "accepted" } });
        expect(parsed.ok && Object.keys(parsed.proposal)).not.toContain("status");
        expect(parsed.ok && parsed.proposal.proposed_value).toEqual({ year: 94 });
    });

    it.each([
        ["no source", { source_key: null }, { source: "needed" }],
        ["a source we do not know", { source_key: "nosuch" }, { source: "invalid" }],
        ["another book without a page", { source_key: null, source_title: "كتاب", page: "" }, { page: "needed" }],
        ["no quote", { quote: "" }, { quote: "needed" }],
        ["a quote of dots", { quote: "........" }, { quote: "needed" }],
        ["the value shown", { proposed_value: { year: 93 } }, { value: "same" }],
        ["a year that is none", { proposed_value: { year: "94" } }, { value: "year" }],
        ["the year 0", { proposed_value: { year: 0 } }, { value: "year" }],
        ["a year far off", { proposed_value: { year: 1994 } }, { value: "year" }],
        ["an odd record", { record_id: "../etc" }, { record: "invalid" }],
        ["an unknown field", { field: "password" }, { field: "invalid" }],
        ["adding beside a value", { action: "add" }, { action: "invalid" }],
        ["a flag, which is the pipeline's", { action: "flag" }, { action: "invalid" }],
        ["a very long quote", { quote: "م".repeat(2001) }, { quote: "tooLong" }],
    ])("refuses %s", (_, change, expected) => expect(errorsOf(change)).toEqual(expected));

    it.each([null, 1, "x", [], undefined])("refuses %s as a body", (body) => expect(parseProposal(body).ok).toBe(false));

    it("takes an argument in place of a quote for removing and splitting, but not nothing", () => {
        const remove = { field: "teacher", action: "remove", current_value: { name: "بكر المزني", id: "tk-747" }, proposed_value: null, quote: "", source_key: null, volume: "", page: "" };
        expect(errorsOf({ ...remove, reason: "مات قبل أن يولد بعشرين سنة" })).toEqual({});
        expect(errorsOf({ ...remove, reason: "لا" })).toEqual({ reason: "quoteOrReason" });
        const split = { field: "person", action: "split", current_value: null, proposed_value: { entries: ["jarh-v04-262", "jarh-v04-262"], name: "رجل آخر" }, quote: "", reason: "الأول كوفي والثاني بصري" };
        const parsed = parseProposal({ ...good, ...split });
        expect(parsed.ok && parsed.proposal.proposed_value).toEqual({ entries: ["jarh-v04-262"], name: "رجل آخر" });
    });

    it("takes out marks nobody can see and keeps the signs of the text", () => {
        const parsed = parseProposal({ ...good, quote: "مات\u202e سنة\u200b أربع\u0000 وتسعين\n\u06dd" });
        expect(parsed.ok && parsed.proposal.quote).toBe("مات سنة أربع وتسعين\n\u06dd");
    });
});

describe("values", () => {
    it("knows which actions fit", () => {
        expect(actionsFor("known", true)).toEqual(["change"]);
        expect(actionsFor("nisba", true)).toEqual(["change", "remove"]);
        expect(actionsFor("nisba", false)).toEqual(["add"]);
        expect(actionsFor("person", true)).toEqual(["split"]);
    });

    it("checks places and people", () => {
        expect(parseValue("place", { place: " دمشق ", rel: "died" })).toEqual({ place: "دمشق", rel: "died" });
        expect(parseValue("place", { place: "دمشق", rel: "flew" })).toBeNull();
        expect(parseValue("teacher", { name: "فلان", id: "<b>" })).toBeNull();
    });

    it("shows a value of the wrong shape as it is", () => {
        const t = (key: string, v?: Record<string, string>) => `${key}${v ? `:${Object.values(v).join()}` : ""}`;
        expect(describeValue("died", { year: 94 }, t)).toBe("year:94");
        expect(describeValue("born", { year: -11 }, t)).toBe("yearBefore:11");
        expect(describeValue("died", { year: "<img>" }, t)).toBe('{"year":"<img>"}');
        expect(describeValue("whatever", [1], t)).toBe("[1]");
    });
});

// The same examples stand in tools/rijal/test_corrections.py.
describe("factId", () => {
    it.each([
        ["died", { year: 93 }, "mizan-v06-7054", "c64e26cbc2de8ba2"],
        ["place", { rel: "died", place: "المدينة" }, "", "0b41064fb09eab49"],
        ["person", { entries: ["jarh-v04-262", "tk-1"], name: "فلان" }, "", "5438a9b82fd81c39"],
    ] as const)("%s", (field, value, source, expected) => {
        expect(factId(field, value as never, source)).toBe(expected);
    });

    it("does not depend on the order of the keys", () => {
        expect(factId("place", { place: "a", rel: "died" })).toBe(factId("place", { rel: "died", place: "a" }));
    });
});

describe("link", () => {
    it("goes there and back", () => {
        const target = { recordId: "tk-2358", recordLabel: "سعيد", field: "died" as const, value: { year: 93 }, source: "mizan-v06-7054" };
        const query = Object.fromEntries(new URL(correctionHref(target), "http://x").searchParams);
        expect(targetFromParams(query)).toEqual(target);
    });

    it("leaves out what is odd", () => {
        expect(targetFromParams({ person: "<script>" })).toBeNull();
        expect(targetFromParams({ person: "tk-1", field: "died", value: "{bad" })).toEqual({ recordId: "tk-1", recordLabel: "", field: "died", value: undefined, source: undefined });
    });
});

describe("the off switch", () => {
    it("is off in production whatever is set", () => {
        expect(correctionsEnabled({ VERCEL_ENV: "production", NODE_ENV: "production", CORRECTIONS_ENABLED: "1" })).toBe(false);
        expect(correctionsEnabled({ VERCEL_ENV: "production", NODE_ENV: "development" })).toBe(false);
        expect(correctionsEnabled({ VERCEL_ENV: "preview", NODE_ENV: "production" })).toBe(false);
        expect(correctionsEnabled({ VERCEL_ENV: "preview", NODE_ENV: "production", CORRECTIONS_ENABLED: "1" })).toBe(true);
        expect(correctionsEnabled({ NODE_ENV: "development" })).toBe(true);
    });
});
