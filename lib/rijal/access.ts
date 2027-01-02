import { promises as fs } from "node:fs";
import path from "node:path";
import { createIndex, type DetailChunk } from "@/lib/rijal/exportRepository";
import { createRepository, type RijalReader } from "@/lib/rijal/repository";
import type { RijalBundle } from "@/lib/rijal/types";

export type RijalMode = "off" | "fixture" | "static" | "export";

type Env = Record<string, string | undefined>;

/**
 * Off unless switched on by name, and off on the public site whatever the
 * variable says: one stray setting there must not publish unreviewed data.
 */
export function rijalMode(env: Env = process.env): RijalMode {
  if (env.VERCEL_ENV === "production") return "off";
  const mode = env.RIJAL_DATA_MODE;
  return mode === "fixture" || mode === "static" || mode === "export" ? mode : "off";
}

// Spelled out in full so the build's file tracing includes these two files and
// nothing else. Neither may live in public/, which is served without this gate.
function bundlePath(mode: "fixture" | "static"): string {
  return mode === "fixture"
    ? path.join(process.cwd(), "tests/fixtures/rijal/bundle.json")
    : path.join(process.cwd(), "data/rijal/local/bundle.json");
}

type Locale = "ar" | "en";

/** The pipeline's export, too large to be one bundle. Turbopack must not trace 2,000 local files. */
async function openExport(): Promise<(locale: Locale) => RijalReader> {
  const root = path.join(/* turbopackIgnore: true */ process.cwd(), "data/rijal/local");
  const json = async (file: string) => JSON.parse(await fs.readFile(path.join(root, "export", file), "utf8"));
  const optional = <T,>(work: Promise<T>, fallback: T) => work.catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return fallback;
    throw error;
  });
  const [graph, more, places, index, sources, review] = await Promise.all([
    json("graph.json"), optional(json("more.json"), undefined), json("places.json"), json("index.json"), optional(json("sources.json"), undefined),
    optional(fs.readFile(path.join(root, "review-people.tsv"), "utf8"), ""),
  ]);
  return createIndex({
    graph, more: more?.people, places, sources, chunkCount: index.chunks,
    review: new Set(review.split("\n").slice(1).map((line) => line.split("\t")[0]).filter(Boolean)),
    readChunk: (n) => json(`detail/${String(n).padStart(4, "0")}.json`) as Promise<DetailChunk>,
  });
}

const loaded = new Map<RijalMode, Promise<(locale: Locale) => RijalReader>>();

/** The repository for the current mode, or null when off. Read once per process. */
export function getRijalRepository(env: Env = process.env, locale: Locale = "ar"): Promise<RijalReader> | null {
  const mode = rijalMode(env);
  if (mode === "off") return null;
  let repository = loaded.get(mode);
  if (!repository) {
    repository = mode === "export" ? openExport() : fs.readFile(bundlePath(mode), "utf8").then((text) => {
      const bundle = JSON.parse(text) as RijalBundle;
      if (bundle.formatVersion !== 1) throw new Error("Unsupported rijal bundle version");
      const only = createRepository(bundle);
      return () => only;
    });
    // A missing file is fixed by running the importer, not by restarting the server.
    repository.catch(() => loaded.delete(mode));
    loaded.set(mode, repository);
  }
  return repository.then((forLocale) => forLocale(locale));
}

/** A file of the 3D journey, or null: "world", or the id of a person whose journey is built. */
export async function readJourneyFile(name: string, env: Env = process.env): Promise<string | null> {
  const mode = rijalMode(env);
  if (mode === "off" || !/^[\w-]{1,80}$/.test(name)) return null;
  const folder = mode === "fixture" ? "tests/fixtures/rijal/journeys" : "data/rijal/local/journeys";
  const read = (file: string) => fs.readFile(path.join(/* turbopackIgnore: true */ process.cwd(), folder, `${file}.json`), "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  const found = await read(name);
  if (found !== null) return found;
  // The sources were joined anew and this person is now under another id. Old addresses still open the journey.
  const aliases = JSON.parse((await read("aliases")) ?? "{}") as Record<string, string>;
  return Object.hasOwn(aliases, name) ? read(aliases[name]) : null;
}
