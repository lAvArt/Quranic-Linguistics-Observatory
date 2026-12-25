import { createHash } from "node:crypto";
import { readJourneyFile } from "@/lib/rijal/access";

/**
 * GET /api/rijal/journey/<name>: world, people, at-<n> or a person's id. See lib/rijal/journey.ts. Private like the rest of
 * /api/rijal. The reader's own browser may keep a copy, but asks here before each use, so the gate still decides.
 */
export async function GET(request: Request, { params }: { params: Promise<{ name: string }> }) {
  const headers = { "Content-Type": "application/json", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
  const file = await readJourneyFile((await params).name);
  if (file === null) return new Response('{"error":"Not found"}', { status: 404, headers });
  const tag = createHash("sha1").update(file).digest("base64url"), kept = { ...headers, "Cache-Control": "private, no-cache", ETag: `W/"${tag}"` };
  return request.headers.get("if-none-match")?.includes(`"${tag}"`) ? new Response(null, { status: 304, headers: kept }) : new Response(file, { headers: kept });
}
