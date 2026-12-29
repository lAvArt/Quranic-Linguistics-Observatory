// @vitest-environment node
/** The routes against the real rules of migration 008, in an in-memory Postgres. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { TestDb, type Who } from "@/lib/corrections/testDb";
import { resetRateLimitStore } from "@/lib/server/rateLimit";

const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }));

import { GET as mine, POST as submit } from "@/app/api/corrections/route";
import { GET as queue } from "@/app/api/corrections/queue/route";
import { POST as act } from "@/app/api/corrections/[id]/route";

let db: TestDb;
let author: { id: string }, boss: { id: string };
const be = (who: Who | null) => { session.client = db.client(who); };
const request = (path: string, body?: unknown) =>
    new NextRequest(`http://localhost/api/corrections${path}`, body === undefined ? {} : { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
const actOn = (id: string, body: unknown) => act(request(`/${id}`, body), { params: Promise.resolve({ id }) });
const good = (year = 94) => ({
    record_id: "tk-2358", record_label: "سعيد بن المسيب", field: "died", action: "change",
    current_value: { year: 93 }, proposed_value: { year }, source_key: "siyar", volume: "4", page: "217", quote: "مات سنة أربع وتسعين",
});

beforeAll(async () => {
    db = await TestDb.create();
    [author, boss] = [await db.user(1), await db.user(2)];
    await db.pg.query("INSERT INTO correction_maintainers (user_id, name) VALUES ($1, 'Boss')", [boss.id]);
    await db.pg.query("UPDATE correction_settings SET open = TRUE");
}, 60_000);
beforeEach(() => resetRateLimitStore());
afterEach(() => vi.unstubAllEnvs());

describe("correction routes", () => {
    it("carries a proposal from sending to decision", async () => {
        be(author);
        const sent = await submit(request("", { ...good(), status: "accepted" }));
        expect(sent.status).toBe(201);
        const { id } = await sent.json();

        const again = await submit(request("", good()));
        expect([again.status, (await again.json()).error]).toEqual([409, "alreadySent"]);

        be(boss);
        const listed = await (await queue(request("/queue"))).json();
        expect(listed).toMatchObject({ total: 1, items: [{ id, status: "open", proposed_value: { year: 94 }, own: false }] });
        expect(JSON.stringify(listed)).not.toContain(author.id);

        const noNote = await actOn(id, { op: "decide", decision: "accepted" });
        expect([noNote.status, (await noNote.json()).error]).toEqual([400, "noteNeeded"]);
        expect((await actOn(id, { op: "decide", decision: "accepted", note: "seen in print" })).status).toBe(200);
        const late = await actOn(id, { op: "decide", decision: "rejected", note: "no" });
        expect([late.status, (await late.json()).error]).toEqual([409, "alreadyDecided"]);

        be(author);
        const response = await mine(request(""));
        expect(response.headers.get("cache-control")).toContain("no-store");
        expect(await response.json()).toMatchObject({
            me: { may_submit: true, maintainer: false, reviewer: false },
            proposals: [{ id, status: "accepted", decision: { decision: "accepted", note: "seen in print" } }],
        });
    });

    it("lets the author withdraw", async () => {
        be(author);
        const { id } = await (await submit(request("", good(95)))).json();
        expect(await (await actOn(id, { op: "withdraw" })).json()).toEqual({ result: "withdrawn" });
    });

    it("refuses without a session, and what is not the user's to do", async () => {
        be(null);
        expect((await mine(request(""))).status).toBe(401);
        expect((await submit(request("", good()))).status).toBe(401);
        be(author);
        expect((await queue(request("/queue"))).status).toBe(403);
        const { id } = await (await submit(request("", good(96)))).json();
        expect((await actOn(id, { op: "decide", decision: "accepted", note: "x" })).status).toBe(403);
        expect((await actOn(id, { op: "vote", agree: true })).status).toBe(403);
    });

    it("says which part is wrong, and survives nonsense", async () => {
        be(author);
        const bad = await submit(request("", { ...good(), quote: "" }));
        expect(await bad.json()).toEqual({ error: "invalid", fields: { quote: "needed" } });
        for (const body of ["{", "null", "[]", "x".repeat(50_000)]) expect((await submit(request("", body))).status).toBe(400);
        for (const body of [{}, { op: "drop" }, { op: "vote" }, { op: "decide", decision: 1 }, null]) {
            expect((await actOn("00000000-0000-4000-8000-000000000099", body)).status).toBe(400);
        }
        expect((await actOn("1 OR 1=1", { op: "withdraw" })).status).toBe(400);
        expect((await actOn("00000000-0000-4000-8000-000000000099", { op: "withdraw" })).status).toBe(404);
        be(boss);
        for (const q of ["?status=secret", "?origin=x", "?offset=-1", "?offset=a"]) expect((await queue(request(`/queue${q}`))).status).toBe(400);
    });

    it("limits how fast one address may write", async () => {
        be(author);
        const answers = [];
        for (let i = 0; i < 22; i++) answers.push((await submit(request("", {}))).status);
        expect(answers.slice(0, 20)).not.toContain(429);
        expect(answers.slice(20)).toEqual([429, 429]);
    });

    it("does not exist in production", async () => {
        be(boss);
        vi.stubEnv("VERCEL_ENV", "production");
        vi.stubEnv("CORRECTIONS_ENABLED", "1");
        for (const response of [await mine(request("")), await submit(request("", good(97))), await queue(request("/queue")), await actOn(boss.id, { op: "withdraw" })]) {
            expect(response.status).toBe(404);
        }
    });

    it("says so when the tables are not there yet", async () => {
        const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
        session.client = {
            auth: { getUser: async () => ({ data: { user: author }, error: null }) },
            rpc: async () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function" } }),
        };
        const response = await queue(request("/queue"));
        expect([response.status, (await response.json()).error]).toEqual([503, "unavailable"]);
        quiet.mockRestore();
    });
});
