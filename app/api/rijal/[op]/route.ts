import type { NextRequest } from "next/server";
import { getRijalRepository } from "@/lib/rijal/access";
import type { RijalReader } from "@/lib/rijal/repository";

/**
 * GET /api/rijal/meta
 * GET /api/rijal/search?q=<name>&limit=20&map=1   (map=1: only people who are on the map)
 * GET /api/rijal/ego?id=<id>&side=both|teachers|students&offset=0&limit=10&scheme=<id>
 * GET /api/rijal/narrator?id=<id>
 * GET /api/rijal/path?from=<id>&to=<id>
 * `lang=en` gives English names where the data has them.
 *
 * Narrator data is unreviewed, so every answer is private and uncached, and the
 * whole route is a 404 unless lib/rijal/access.ts says the feature is on.
 */

const MAX_QUERY = 200;
const MAX_PAGE = 50;

function reply(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" },
  });
}

const badRequest = (error: string) => reply({ error }, 400);
const notFound = () => reply({ error: "Not found" }, 404);

/** A whole number in range, or null when the parameter is present but wrong. */
function numberParam(params: URLSearchParams, name: string, fallback: number, max: number): number | null {
  const value = params.get(name);
  if (value === null) return fallback;
  return /^\d{1,7}$/.test(value) ? Math.min(Number(value), max) : null;
}

type Handler = (repository: RijalReader, params: URLSearchParams) => Response | Promise<Response>;

const HANDLERS: Record<string, Handler> = {
  meta: async (repository) => reply(await repository.meta()),

  async search(repository, params) {
    const query = params.get("q")?.trim() ?? "";
    const limit = numberParam(params, "limit", 20, MAX_PAGE);
    if (!query || query.length > MAX_QUERY) return badRequest("q is required, up to 200 characters");
    if (!limit) return badRequest("limit must be a positive number");
    return reply(await repository.search(query, limit, { onMap: params.get("map") === "1" }));
  },

  async ego(repository, params) {
    const id = params.get("id");
    const side = params.get("side") ?? "both";
    const offset = numberParam(params, "offset", 0, 9_999_999);
    const limit = numberParam(params, "limit", 10, MAX_PAGE);
    if (!id) return badRequest("id is required");
    if (side !== "both" && side !== "teachers" && side !== "students") return badRequest("side must be both, teachers or students");
    if (offset === null || !limit) return badRequest("offset and limit must be numbers");
    const result = await repository.ego(id, { side, offset, limit, scheme: params.get("scheme") ?? undefined });
    return result ? reply(result) : notFound();
  },

  async narrator(repository, params) {
    const id = params.get("id");
    if (!id) return badRequest("id is required");
    const result = await repository.narrator(id);
    return result ? reply(result) : notFound();
  },

  async path(repository, params) {
    const from = params.get("from");
    const to = params.get("to");
    if (!from || !to || from === to) return badRequest("from and to must be two different ids");
    const result = await repository.path(from, to);
    return result ? reply(result) : notFound();
  },
};

export async function GET(request: NextRequest, { params }: { params: Promise<{ op: string }> }) {
  const { op } = await params;
  const pending = getRijalRepository(process.env, request.nextUrl.searchParams.get("lang") === "en" ? "en" : "ar");
  if (!pending || !Object.hasOwn(HANDLERS, op)) return notFound();
  try {
    return await HANDLERS[op](await pending, request.nextUrl.searchParams);
  } catch (error) {
    console.error("[/api/rijal]", error);
    return reply({ error: "Narrator data is unavailable" }, 503);
  }
}
