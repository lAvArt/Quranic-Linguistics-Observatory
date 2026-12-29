import { NextRequest, NextResponse } from "next/server";
import { fail, failFromDb, READ_LIMIT, withUser } from "@/lib/corrections/server";

const PAGE = 25;
const STATUSES = ["open", "accepted", "rejected", "duplicate", "closed", "withdrawn"];

/** The queue in the order the database gives it; who may see what is decided there. */
export async function GET(request: NextRequest) {
    return withUser(request, READ_LIMIT, async (supabase) => {
        const params = request.nextUrl.searchParams;
        const status = params.get("status") ?? "open";
        const origin = params.get("origin") ?? "user";
        const offset = Number(params.get("offset") ?? 0);
        if (!STATUSES.includes(status) || !["user", "review"].includes(origin) || !Number.isInteger(offset) || offset < 0 || offset > 100_000) {
            return fail("invalid");
        }
        const { data, error } = await supabase.rpc("correction_queue", { p_status: status, p_origin: origin, p_limit: PAGE, p_offset: offset });
        if (error) return failFromDb(error);
        return NextResponse.json({ items: data, total: Number(data[0]?.total ?? 0), pageSize: PAGE });
    });
}
