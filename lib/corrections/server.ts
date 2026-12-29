import { NextRequest, NextResponse } from "next/server";
import { applyRateLimitHeaders, consumeRateLimit, rateLimitExceededResponse, type RateLimitPolicy } from "@/lib/server/rateLimit";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseFetchError } from "@/lib/supabase/errors";
import { correctionsEnabled } from "./access";

type Client = Awaited<ReturnType<typeof createClient>>;
type DbError = { code?: string; message?: string };

/** What went wrong, as a key the screens can translate (Corrections.failure.*). */
export type Failure =
    | "signIn" | "forbidden" | "notFound" | "invalid" | "tooMany" | "alreadySent" | "alreadyDecided" | "noteNeeded" | "closed" | "unavailable";

const STATUS: Record<Failure, number> = {
    signIn: 401, forbidden: 403, closed: 403, notFound: 404, alreadySent: 409, alreadyDecided: 409,
    invalid: 400, noteNeeded: 400, tooMany: 429, unavailable: 503,
};

export function fail(reason: Failure, extra: Record<string, unknown> = {}): NextResponse {
    return NextResponse.json({ error: reason, ...extra }, { status: STATUS[reason] });
}

/** SQLSTATE → reason. QC… are raised by migration 008. */
const BY_CODE: Record<string, Failure> = {
    QC001: "tooMany", QC002: "alreadyDecided", QC003: "noteNeeded", QC004: "closed", QC005: "notFound",
    "42501": "forbidden", "23505": "alreadySent",
    "23502": "invalid", "23503": "invalid", "23514": "invalid", "22023": "invalid", "22P02": "invalid",
};

export function failFromDb(error: DbError): NextResponse {
    const reason = BY_CODE[error.code ?? ""];
    if (reason) return fail(reason);
    // Among these: the migration is not there yet (42P01, PGRST202, PGRST205).
    console.error("[corrections]", error.code, error.message);
    return fail("unavailable");
}

export const READ_LIMIT: RateLimitPolicy = { namespace: "corrections-read", maxRequests: 60, windowMs: 60_000 };
export const WRITE_LIMIT: RateLimitPolicy = { namespace: "corrections-write", maxRequests: 20, windowMs: 60_000 };

/**
 * Off switch, rate limit and sign-in, the same for every correction route. The
 * client carries the user's own session: what a user may do is decided by the
 * database, never by a service key here.
 */
export async function withUser(
    request: NextRequest,
    policy: RateLimitPolicy,
    run: (supabase: Client) => Promise<NextResponse>
): Promise<NextResponse> {
    if (!correctionsEnabled()) return fail("notFound");
    const limit = consumeRateLimit(request, policy);
    if (!limit.allowed) return rateLimitExceededResponse("tooMany", limit);
    try {
        const supabase = await createClient();
        const { data, error } = await supabase.auth.getUser();
        if (error && isSupabaseFetchError(error)) return fail("unavailable");
        if (error || !data.user) return fail("signIn");
        const response = await run(supabase);
        response.headers.set("Cache-Control", "private, no-store");
        return applyRateLimitHeaders(response, limit);
    } catch (error) {
        console.error("[corrections]", error);
        return fail("unavailable");
    }
}

/** Large enough for the longest form in Arabic, small enough to refuse the rest. */
const MAX_BODY = 40_000;

export async function readJson(request: NextRequest): Promise<unknown> {
    const text = await request.text();
    if (text.length > MAX_BODY) return null;
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}
