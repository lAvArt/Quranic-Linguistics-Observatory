import { NextRequest, NextResponse } from "next/server";
import { fail, failFromDb, READ_LIMIT, readJson, withUser, WRITE_LIMIT } from "@/lib/corrections/server";
import { parseProposal } from "@/lib/corrections/validate";
import type { Json } from "@/lib/supabase/types";

const OWN_COLUMNS =
    "id, dataset, record_id, record_label, field, fact_id, action, current_value, proposed_value, source_key, source_title, volume, page, quote, reason, status, check_result, check_detail, released_in, created_at";

/** The user's own proposals with the last decision on each, and what the user may do. */
export async function GET(request: NextRequest) {
    return withUser(request, READ_LIMIT, async (supabase) => {
        const [me, own] = await Promise.all([
            supabase.rpc("correction_me"),
            supabase.from("correction_proposals").select(OWN_COLUMNS).order("created_at", { ascending: false }).limit(200),
        ]);
        if (me.error) return failFromDb(me.error);
        if (own.error) return failFromDb(own.error);

        const ids = own.data.map((p) => p.id);
        const log = ids.length
            ? await supabase.from("correction_decisions").select("id, proposal_id, decision, note, decided_at").in("proposal_id", ids).order("id", { ascending: true })
            : { data: [], error: null };
        if (log.error) return failFromDb(log.error);
        const last = new Map(log.data.map((d) => [d.proposal_id, { decision: d.decision, note: d.note, decided_at: d.decided_at }]));

        return NextResponse.json({
            me: me.data[0],
            proposals: own.data.map((p) => ({ ...p, decision: last.get(p.id) ?? null })),
        });
    });
}

export async function POST(request: NextRequest) {
    return withUser(request, WRITE_LIMIT, async (supabase) => {
        const parsed = parseProposal(await readJson(request));
        if (!parsed.ok) return fail("invalid", { fields: parsed.errors });
        const { proposal } = parsed;
        const { data, error } = await supabase
            .from("correction_proposals")
            .insert({
                ...proposal,
                current_value: proposal.current_value as Json,
                proposed_value: proposal.proposed_value as Json,
            })
            .select("id")
            .single();
        if (error) return failFromDb(error);
        return NextResponse.json({ id: data.id }, { status: 201 });
    });
}
