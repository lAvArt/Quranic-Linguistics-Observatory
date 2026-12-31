import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/lexicon/differences/[root]/route";
import { differencesEnabled, readDifferences } from "./differences";

const FIXTURE = "tests/fixtures/lexicon"; // invented text

describe("differencesEnabled", () => {
    it("is off on the public site whatever else is set", () => {
        expect(differencesEnabled({ VERCEL_ENV: "production", NODE_ENV: "development", NEXT_PUBLIC_LEXICON_LOCAL: "1" })).toBe(false);
    });
    it("is on in development and needs the switch in a build", () => {
        expect(differencesEnabled({ NODE_ENV: "development" })).toBe(true);
        expect(differencesEnabled({ NODE_ENV: "production" })).toBe(false);
        expect(differencesEnabled({ NODE_ENV: "production", VERCEL_ENV: "preview", NEXT_PUBLIC_LEXICON_LOCAL: "1" })).toBe(true);
    });
});

describe("readDifferences", () => {
    it("puts the entry that states the meaning first", async () => {
        expect((await readDifferences("علم", FIXTURE))!.map((item) => item.id)).toEqual(["fx-2", "fx-1"]);
    });
    it("finds a hamza root however it is written, and links only roots of the Quran", async () => {
        for (const root of ["امن", "أمن", "ءمن"]) {
            const [item] = (await readDifferences(root, FIXTURE))!;
            expect(item.terms.map((term) => term.root)).toEqual(["علم", "امن", null]);
        }
    });
    it("is empty for a root the book lacks, and for names every object has", async () => {
        expect(await readDifferences("قلم", FIXTURE)).toEqual([]);
        expect(await readDifferences("constructor", FIXTURE)).toEqual([]);
    });
    it("is null when the book is not on this machine", async () => {
        expect(await readDifferences("علم", "tests/fixtures/none")).toBeNull();
    });
});

describe("GET", () => {
    afterEach(() => vi.unstubAllEnvs());
    it("answers 404 on the public site", async () => {
        vi.stubEnv("VERCEL_ENV", "production");
        const response = await GET(new Request("http://x/"), { params: Promise.resolve({ root: "علم" }) });
        expect(response.status).toBe(404);
        expect(response.headers.get("cache-control")).toBe("private, no-store");
    });
});
