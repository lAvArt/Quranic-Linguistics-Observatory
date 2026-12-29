// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { TestDb, type Who } from "./testDb";

let db: TestDb;
let author: { id: string }, other: { id: string }, boss: { id: string }, boss2: { id: string };

const INSERT = `INSERT INTO correction_proposals (dataset, record_id, record_label, field, action, proposed_value, source_key, quote)
    VALUES ('rijal.people', $1, 'فلان', 'died', 'add', $2, 'mizan', 'مات سنة مائة') RETURNING id, status, author, check_result`;

async function propose(who: Who, record = "mizan-v01-1", year = 100): Promise<string> {
    return (await db.rows<{ id: string }>(who, INSERT, [record, JSON.stringify({ year })]))[0].id;
}
const decide = (who: Who, id: string, decision: string, note = "", other: string | null = null) =>
    db.rows(who, "SELECT correction_decide($1, $2, $3, $4)", [id, decision, note, other]);
const vote = (who: Who, id: string, agree: boolean) => db.rows(who, "SELECT correction_vote($1, $2)", [id, agree]);
const queue = (who: Who, status = "open", origin = "user") =>
    db.rows<{ id: string; own: boolean; author_trust: string; votes_for: number | null; decided_by: string | null; total: number }>(
        who, "SELECT * FROM correction_queue($1, $2)", [status, origin]);
const trust = async (who: Who) => Number((await db.rows<{ trust: string }>(who, "SELECT * FROM correction_me()"))[0].trust);
const open = (value: boolean) => db.pg.query("UPDATE correction_settings SET open = $1", [value]);
const code = (promise: Promise<unknown>) => promise.then(() => "no error", (e: { code?: string }) => e.code);
/** Makes a trusted reviewer the honest way: proposals accepted by a maintainer. */
async function earn(who: Who, times: number, decision = "accepted") {
    for (let i = 0; i < times; i++) await decide(boss, await propose(who, `earn-v01-${i}`, 200 + i), decision, "ok");
}

beforeAll(async () => {
    db = await TestDb.create();
    [author, other, boss, boss2] = [await db.user(1), await db.user(2), await db.user(3), await db.user(4)];
    await db.pg.query("INSERT INTO correction_maintainers (user_id, name) VALUES ($1, 'Boss'), ($2, 'Second')", [boss.id, boss2.id]);
}, 60_000);

beforeEach(async () => {
    // the log refuses deletion, also from the owner: switch its guard off to clean up
    await db.pg.exec(`ALTER TABLE correction_decisions DISABLE TRIGGER USER; DELETE FROM correction_decisions;
        ALTER TABLE correction_decisions ENABLE TRIGGER USER; DELETE FROM correction_proposals;`);
    await open(true);
});

describe("submitting", () => {
    it("fills in author, status and check itself", async () => {
        const [row] = await db.rows(author, INSERT, ["mizan-v01-1", '{"year":100}']);
        expect(row).toMatchObject({ author: author.id, status: "open", check_result: "pending" });
    });

    it.each(["status", "check_result", "author", "origin", "released_in", "created_at", "id"])("does not let a user set %s", async (column) => {
        const value = { status: "accepted", check_result: "found", author: other.id, origin: "review", released_in: "x", created_at: "2020-01-01", id: other.id }[column];
        const sql = INSERT.replace("quote)", `quote, ${column})`).replace("مائة')", "مائة', $3)");
        expect(await code(db.rows(author, sql, ["mizan-v01-1", '{"year":100}', value]))).toBe("42501");
    });

    it("refuses visitors and anonymous accounts", async () => {
        expect(await code(propose("anon"))).toBe("42501");
        expect(await code(propose({ ...author, anonymous: true }))).toBe("QC004");
    });

    it("is closed when closed, except for maintainers", async () => {
        await open(false);
        expect(await code(propose(author))).toBe("QC004");
        expect(await propose(boss)).toBeTruthy();
    });

    it("refuses the same proposal twice, but not after it was withdrawn", async () => {
        const id = await propose(author);
        expect(await code(propose(author))).toBe("23505");
        await db.rows(author, "SELECT correction_withdraw($1)", [id]);
        expect(await propose(author)).toBeTruthy();
    });

    it("stops an account at 30 a day", async () => {
        for (let i = 0; i < 30; i++) await propose(author, `mizan-v01-${i}`);
        expect(await code(propose(author, "mizan-v01-99"))).toBe("QC001");
        expect(await propose(other, "mizan-v01-99")).toBeTruthy();
    });

    it("refuses unknown fields, oversized values, and a change without a quote or source", async () => {
        const as = (sql: string, value = '{"year":1}') => code(db.rows(author, sql, ["mizan-v01-1", value]));
        expect(await as(INSERT.replace("'died'", "'password'"))).toBe("23503");
        expect(await as(INSERT.replace("'rijal.people'", "'quran.text'"))).toBe("23503");
        expect(await as(INSERT, JSON.stringify({ text: "x".repeat(9000) }))).toBe("23514");
        expect(await as(INSERT, "[1]")).toBe("23514");
        expect(await as(INSERT.replace("'مات سنة مائة'", "''"))).toBe("23514");
        expect(await as(INSERT.replace("'mizan',", "NULL,"))).toBe("23514");
        expect(await as(INSERT.replace("'add'", "'flag'"))).toBe("23514");
    });
});

describe("reading and changing", () => {
    it("shows a user own proposals only", async () => {
        await propose(author);
        expect(await db.rows(author, "SELECT id FROM correction_proposals")).toHaveLength(1);
        expect(await db.rows(other, "SELECT id FROM correction_proposals")).toHaveLength(0);
        expect(await code(db.rows("anon", "SELECT id FROM correction_proposals"))).toBe("42501");
    });

    it.each([
        "UPDATE correction_proposals SET status = 'accepted'",
        "UPDATE correction_proposals SET quote = 'something else'",
        "DELETE FROM correction_proposals",
        "TRUNCATE correction_proposals CASCADE",
        "INSERT INTO correction_maintainers (user_id, name) VALUES (auth.uid(), 'me')",
        "SELECT * FROM correction_maintainers",
        "UPDATE correction_settings SET open = TRUE",
        "INSERT INTO correction_targets VALUES ('quran.text', 'word')",
        "SELECT * FROM correction_votes",
        "INSERT INTO correction_votes (proposal_id, voter, agree) SELECT id, auth.uid(), TRUE FROM correction_proposals",
        "INSERT INTO correction_decisions (proposal_id, decision, check_result, own) SELECT id, 'accepted', 'found', FALSE FROM correction_proposals",
        "SELECT decided_by FROM correction_decisions",
        "SELECT correction_trust_of(auth.uid())",
        "SELECT correction_is_maintainer()",
    ])("refuses a user, a maintainer and a visitor: %s", async (sql) => {
        await propose(author);
        expect(await code(db.rows(author, sql))).toBe("42501");
        expect(await code(db.rows(boss, sql))).toBe("42501");
        expect(await code(db.rows("anon", sql))).toBe("42501");
    });

    it("keeps the log as it was written, also from the service role", async () => {
        await decide(boss, await propose(author), "rejected", "no");
        for (const sql of ["UPDATE correction_decisions SET note = 'yes'", "DELETE FROM correction_decisions", "TRUNCATE correction_decisions"]) {
            expect(await code(db.rows("service_role", sql))).toBe("42501");
        }
    });

    it("tells the author the reason of a decision, and nobody else", async () => {
        await decide(boss, await propose(author), "rejected", "the year is his son's");
        const sql = "SELECT decision, note FROM correction_decisions";
        expect(await db.rows(author, sql)).toEqual([{ decision: "rejected", note: "the year is his son's" }]);
        expect(await db.rows(other, sql)).toEqual([]);
    });

    it("withdraws only what is one's own and open", async () => {
        const id = await propose(author);
        const withdraw = (who: Who) => code(db.rows(who, "SELECT correction_withdraw($1)", [id]));
        expect(await withdraw(other)).toBe("QC005");
        expect(await withdraw(author)).toBe("no error");
        expect(await withdraw(author)).toBe("QC002");
    });

    it("keeps a proposal and its log when the account is deleted", async () => {
        const gone = await db.user(50);
        const id = await propose(gone);
        await decide(boss, id, "accepted", "seen in print");
        await db.pg.query("DELETE FROM auth.users WHERE id = $1", [gone.id]);
        expect((await db.pg.query("SELECT author, status FROM correction_proposals WHERE id = $1", [id])).rows).toEqual([{ author: null, status: "accepted" }]);
    });
});

describe("deciding", () => {
    it("is for maintainers only, however trusted a user is", async () => {
        await earn(other, 6);
        const id = await propose(author);
        expect(await trust(other)).toBeGreaterThan(0.6);
        for (const who of [author, other, "anon"] as Who[]) expect(await code(decide(who, id, "accepted", "x"))).toBe("42501");
        expect(await code(decide(boss, id, "accepted", "x"))).toBe("no error");
        expect(await code(decide(boss, id, "rejected", "x"))).toBe("QC002");
    });

    it("needs a note to refuse, and to accept what the check did not confirm", async () => {
        const id = await propose(author);
        expect(await code(decide(boss, id, "rejected"))).toBe("QC003");
        expect(await code(decide(boss, id, "accepted", "   "))).toBe("QC003");
        await db.rows("service_role", "UPDATE correction_proposals SET check_result = 'found' WHERE id = $1", [id]);
        expect(await code(decide(boss, id, "accepted"))).toBe("no error");
    });

    it("can be undone, and the log shows both steps", async () => {
        const id = await propose(author);
        await decide(boss, id, "accepted", "yes");
        await decide(boss2, id, "reopened", "wrong man");
        expect(await db.rows(author, "SELECT status FROM correction_proposals")).toEqual([{ status: "open" }]);
        expect(await trust(author)).toBe(0.2);
        const log = await db.pg.query("SELECT decision, decided_by FROM correction_decisions ORDER BY id");
        expect(log.rows).toEqual([{ decision: "accepted", decided_by: boss.id }, { decision: "reopened", decided_by: boss2.id }]);
    });

    it("names the other proposal for a duplicate, and does not hold it against the author", async () => {
        const first = await propose(other), second = await propose(author);
        expect(await code(decide(boss, second, "duplicate"))).toBe("22023");
        expect(await code(decide(boss, second, "duplicate", "", second))).toBe("22023");
        expect(await code(decide(boss, second, "duplicate", "", first))).toBe("no error");
        expect(await trust(author)).toBe(0.2);
    });

    it("closes the pipeline's cases, which cannot be accepted", async () => {
        const [{ id }] = await db.rows<{ id: string }>("service_role",
            `INSERT INTO correction_proposals (author, origin, dataset, record_id, field, fact_id, action, reason)
             VALUES (NULL, 'review', 'rijal.people', 'mizan-v01-1', 'person', 'case', 'flag', 'two men in one') RETURNING id`);
        expect(await queue(boss, "open", "review")).toHaveLength(1);
        expect(await code(queue(author, "open", "review"))).toBe("42501");
        expect(await code(decide(boss, id, "accepted", "x"))).toBe("22023");
        expect(await code(decide(boss, id, "closed"))).toBe("no error");
    });
});

describe("trust", () => {
    it("starts low, is not made by one lucky acceptance, and falls with refusals", async () => {
        expect(await trust(author)).toBe(0.2);
        await earn(author, 1);
        expect(await trust(author)).toBeCloseTo(2 / 6, 2);
        await earn(author, 4);
        expect(await trust(author)).toBe(0.6);
        await earn(author, 2, "rejected");
        expect(await trust(author)).toBe(0.5);
    });

    it("does not grow from what a maintainer accepts of his own", async () => {
        await decide(boss, await propose(boss), "accepted", "x");
        expect(await trust(boss)).toBe(0.2);
        await decide(boss2, await propose(boss, "mizan-v01-2"), "accepted", "x");
        expect(await trust(boss)).toBeGreaterThan(0.2);
    });

    it("counts votes that the decision bore out, at half weight", async () => {
        await earn(other, 5);
        const id = await propose(author);
        await vote(other, id, true);
        await decide(boss, id, "rejected", "no");
        expect(await trust(other)).toBeCloseTo(6 / 10.5, 2);
    });
});

describe("votes and queue", () => {
    it("lets only trusted people see and vote, never on their own", async () => {
        const id = await propose(author);
        expect(await code(queue(other))).toBe("42501");
        expect(await code(vote(other, id, true))).toBe("42501");
        await earn(other, 5);
        const mine = await propose(other, "mizan-v01-7");
        expect((await queue(other)).map((r) => r.id)).toEqual([id]);
        expect(await code(vote(other, id, true))).toBe("no error");
        expect(await code(vote(other, mine, true))).toBe("42501");
        expect(await code(queue(other, "accepted"))).toBe("42501");
    });

    it("sorts by check, trust and votes, and accepts nothing by votes", async () => {
        await earn(other, 5);
        const plain = await propose(author, "mizan-v01-1"), voted = await propose(author, "mizan-v01-2");
        const missing = await propose(author, "mizan-v01-3"), found = await propose(author, "mizan-v01-4");
        await db.rows("service_role", "UPDATE correction_proposals SET check_result = 'not_found' WHERE id = $1", [missing]);
        await db.rows("service_role", "UPDATE correction_proposals SET check_result = 'found' WHERE id = $1", [found]);
        await vote(other, voted, true);
        const rows = await queue(boss);
        expect(rows.map((r) => r.id)).toEqual([voted, found, plain, missing]);
        expect(rows[0].total).toBe(4);
        expect(await db.rows(author, "SELECT DISTINCT status FROM correction_proposals")).toEqual([{ status: "open" }]);
    });

    it("hides the author from everybody and the votes from reviewers", async () => {
        await earn(other, 5);
        const id = await propose(author);
        await vote(boss, id, false);
        const [asReviewer] = await queue(other), [asBoss] = await queue(boss);
        expect(Object.keys(asBoss)).not.toContain("author");
        expect(asReviewer.votes_for).toBeNull();
        expect(asBoss).toMatchObject({ votes_for: 0, votes_against: 1, my_vote: false });
        expect(JSON.stringify(asBoss)).not.toContain(author.id);
    });
});
