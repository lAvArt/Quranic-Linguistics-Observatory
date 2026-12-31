import { NextRequest, NextResponse } from "next/server";
import { fail, failFromDb, readJson, withUser, WRITE_LIMIT } from "@/lib/corrections/server";
import { LIMITS } from "@/lib/corrections/validate";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** One proposal: { op: "withdraw" } | { op: "vote", agree, note } | { op: "decide", decision, note, duplicateOf }. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return withUser(request, WRITE_LIMIT, async (supabase) => {
        const body = (await readJson(request)) as Record<string, unknown> | null;
        if (!UUID.test(id) || !body || typeof body !== "object") return fail("invalid");
        const note = typeof body.note === "string" ? body.note.trim() : "";

        const call = () => {
            switch (body.op) {
                case "withdraw":
                    return supabase.rpc("correction_withdraw", { p_id: id });
                case "vote":
                    return typeof body.agree === "boolean" && note.length <= LIMITS.voteNote
                        ? supabase.rpc("correction_vote", { p_id: id, p_agree: body.agree, p_note: note })
                        : null;
                case "decide":
                    return typeof body.decision === "string" && note.length <= LIMITS.note
                        && (body.duplicateOf === undefined || (typeof body.duplicateOf === "string" && UUID.test(body.duplicateOf)))
                        ? supabase.rpc("correction_decide", {
                              p_id: id, p_decision: body.decision, p_note: note, p_duplicate_of: (body.duplicateOf as string | undefined) ?? null,
                          })
                        : null;
                default:
                    return null;
            }
        };
        const pending = call();
        if (!pending) return fail("invalid");
        const { data, error } = await pending;
        if (error) return failFromDb(error);
        return NextResponse.json({ result: data });
    });
}
