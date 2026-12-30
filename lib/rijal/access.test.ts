// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/rijal/[op]/route";
import sitemap from "@/app/sitemap";
import { rijalMode } from "@/lib/rijal/access";
import { PRIMARY_NAV } from "@/lib/seo/siteNav";
import ar from "@/messages/rijal/ar.json";
import en from "@/messages/rijal/en.json";

const call = (op: string, query = "") =>
  GET(new NextRequest(`http://localhost/api/rijal/${op}${query}`), { params: Promise.resolve({ op }) });

const CALLS: [string, string][] = [
  ["meta", ""],
  ["search", "?q=راوٍ"],
  ["ego", "?id=demo:n06"],
  ["narrator", "?id=demo:n06"],
  ["path", "?from=demo:n06&to=demo:n38"],
];

afterEach(() => vi.unstubAllEnvs());

describe("rijalMode", () => {
  it("is off unless named exactly, and always off in production", () => {
    expect(rijalMode({})).toBe("off");
    expect(rijalMode({ RIJAL_DATA_MODE: "Fixture" })).toBe("off");
    expect(rijalMode({ RIJAL_DATA_MODE: "on" })).toBe("off");
    for (const mode of ["fixture", "static", "export"] as const) {
      expect(rijalMode({ RIJAL_DATA_MODE: mode, VERCEL_ENV: "preview" })).toBe(mode);
      expect(rijalMode({ RIJAL_DATA_MODE: mode, VERCEL_ENV: "production" })).toBe("off");
    }
  });
});

describe("GET /api/rijal/[op]", () => {
  it.each(CALLS)("%s is a 404 when off, and in production", async (op, query) => {
    vi.stubEnv("RIJAL_DATA_MODE", undefined);
    expect((await call(op, query)).status).toBe(404);
    vi.stubEnv("RIJAL_DATA_MODE", "fixture");
    vi.stubEnv("VERCEL_ENV", "production");
    const response = await call(op, query);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Not found" });
  });

  it.each(CALLS)("%s answers in fixture mode and is never cached", async (op, query) => {
    vi.stubEnv("RIJAL_DATA_MODE", "fixture");
    const response = await call(op, query);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("rejects bad input and unknown ids", async () => {
    vi.stubEnv("RIJAL_DATA_MODE", "fixture");
    expect((await call("search")).status).toBe(400);
    expect((await call("ego", "?id=demo:n06&limit=-1")).status).toBe(400);
    expect((await call("ego", "?id=demo:n06&side=up")).status).toBe(400);
    expect((await call("path", "?from=demo:n06&to=demo:n06")).status).toBe(400);
    expect((await call("ego", "?id=demo:zzz")).status).toBe(404);
    expect((await call("constructor")).status).toBe(404);
  });
});

describe("visibility", () => {
  it("is in neither the sitemap nor the navigation", () => {
    expect(JSON.stringify([sitemap(), PRIMARY_NAV])).not.toMatch(/rijal|الرجال/i);
  });

  it("has the same copy keys in Arabic and English", () => {
    const keys = (value: object, prefix = ""): string[] =>
      Object.entries(value).flatMap(([k, v]) => (typeof v === "object" && v !== null ? keys(v, `${prefix}${k}.`) : [prefix + k]));
    expect(keys(ar)).toEqual(keys(en));
  });
});
