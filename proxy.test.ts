// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn(async () => ({ data: { user: null }, error: null }));
vi.mock("./lib/supabase/middleware-client", () => ({
  createMiddlewareClient: () => ({ supabase: { auth: { getUser } } }),
}));

import { proxy } from "./proxy";

function visit(path: string, headers: Record<string, string> = {}) {
  return proxy(new NextRequest(`https://example.test${path}`, { headers }));
}
const target = (res: Response) => {
  const url = new URL(res.headers.get("location")!, "https://example.test");
  return url.pathname + url.search;
};

beforeEach(() => getUser.mockClear());

describe("addresses without a language", () => {
  it.each([
    [{ "accept-language": "ar-SA", "x-vercel-ip-country": "DE" }, "/ar"],
    [{ "accept-language": "en-US,en;q=0.9", "x-vercel-ip-country": "SA" }, "/ar"],
    [{ "accept-language": "en-US,en;q=0.9", "x-vercel-ip-country": "US" }, "/en"],
    [{ "accept-language": "en-US,en;q=0.9,ar;q=0.8", "x-vercel-ip-country": "US" }, "/ar"],
    [{ "accept-language": "en-US", "x-vercel-ip-country": "SA", cookie: "qo_locale=en" }, "/en"],
    [{ "accept-language": "ar-SA", cookie: "qo_locale=en" }, "/en"],
    [{ "accept-language": "en", cookie: "qo_locale=pseudo" }, "/en"],
    [{}, "/ar"],
  ])("%j -> %s", async (headers, expected) => {
    const res = await visit("/", headers as Record<string, string>);
    expect(res.status).toBe(307);
    expect(target(res)).toBe(expected);
  });

  it("keeps the path and query, stays out of shared caches and stores nothing", async () => {
    const res = await visit("/search?q=mercy&x=1", { "accept-language": "en-GB,en;q=0.9" });
    expect(target(res)).toBe("/en/search?q=mercy&x=1");
    expect(res.headers.get("vary")).toMatch(/Accept-Language/i);
    expect(res.headers.get("vary")).toMatch(/Cookie/i);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("redirects before spending a session refresh", async () => {
    await visit("/");
    expect(getUser).not.toHaveBeenCalled();
  });

  it("ignores and expires a stored location guess", async () => {
    const res = await visit("/", { "accept-language": "ar-SA", cookie: "NEXT_LOCALE=en" });
    expect(target(res)).toBe("/ar");
    expect(res.headers.get("set-cookie")).toMatch(/NEXT_LOCALE=;.*Max-Age=0/i);
  });
});

describe("addresses with a language", () => {
  it("are not changed by where the reader is", async () => {
    const res = await visit("/en/search?q=x", { "accept-language": "en-US", "x-vercel-ip-country": "SA" });
    expect(res.headers.get("location")).toBeNull();
  });

  it("are served as asked, whatever the browser prefers", async () => {
    const res = await visit("/en", { "accept-language": "ar", cookie: "qo_locale=ar" });
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("link")).toBeNull();
    expect(getUser).toHaveBeenCalledOnce();
  });

  it("expire a stored location guess too", async () => {
    const res = await visit("/en", { cookie: "NEXT_LOCALE=en" });
    expect(res.headers.get("set-cookie")).toMatch(/NEXT_LOCALE=;/);
  });

  it("have their case corrected, not doubled", async () => {
    expect(target(await visit("/AR"))).toBe("/ar");
    expect(target(await visit("/EN/search?q=x"))).toBe("/en/search?q=x");
  });
});
