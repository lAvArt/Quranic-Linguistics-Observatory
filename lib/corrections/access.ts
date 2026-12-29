/**
 * The correction tool is not on the public site until the licences of the books
 * behind the rijal data are settled. Production is off without exception, so that
 * a forgotten variable cannot open it; elsewhere it is on in development and
 * needs CORRECTIONS_ENABLED=1 in a build (previews have public addresses).
 */
export function correctionsEnabled(env: Record<string, string | undefined> = process.env): boolean {
    if (env.VERCEL_ENV === "production") return false;
    return env.NODE_ENV !== "production" || env.CORRECTIONS_ENABLED === "1";
}
