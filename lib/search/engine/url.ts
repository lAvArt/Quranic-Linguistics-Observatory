import { isPartCode } from "@/lib/search/parts/codes";
import type { SearchFilters, SearchMode, SearchQuery, Tier } from "@/lib/search/engine/types";

/**
 * A search as a link: ?q=&mode=&surah=2,3&place=makkah&pos=V&lemma=&sort=&match=&part=&at=.
 * Defaults are left out, so an ordinary search stays a short /search?q=.
 */

export const SEARCH_MODES: readonly SearchMode[] = ["all", "word", "root", "name", "meaning", "phrase", "letter", "part"];
const MATCH: Record<Tier, string> = { 1: "typed", 2: "affixed", 3: "forms", 4: "close" };

export function searchToParams(query: SearchQuery): URLSearchParams {
  const params = new URLSearchParams();
  const { surah, place, tag, lemma, tier, parts, at } = query.filters ?? {};
  if (query.text.trim()) params.set("q", query.text.trim());
  if (query.mode && query.mode !== "all") params.set("mode", query.mode);
  if (surah?.length) params.set("surah", surah.join(","));
  if (place) params.set("place", place);
  if (tag?.length) params.set("pos", tag.join(","));
  for (const value of lemma ?? []) params.append("lemma", value);
  if (tier) params.set("match", MATCH[tier]);
  if (parts?.length) params.set("part", parts.join(","));
  if (at) params.set("at", at);
  if (query.sort && query.sort !== "closest") params.set("sort", query.sort);
  return params;
}

export function searchFromParams(params: URLSearchParams): SearchQuery {
  const list = (name: string) => (params.get(name) ?? "").split(",").filter(Boolean);
  const filters: SearchFilters = {};
  const surah = list("surah").map(Number).filter((id) => Number.isInteger(id) && id >= 1 && id <= 114);
  if (surah.length) filters.surah = surah;
  const place = params.get("place");
  if (place === "makkah" || place === "madinah") filters.place = place;
  const tag = list("pos").map((name) => name.toUpperCase()).filter((name) => /^[A-Z]{1,5}$/.test(name));
  if (tag.length) filters.tag = tag;
  const lemma = params.getAll("lemma").filter(Boolean);
  if (lemma.length) filters.lemma = lemma;
  const tier = ([1, 2, 3, 4] as const).find((t) => MATCH[t] === params.get("match"));
  if (tier) filters.tier = tier;
  const parts = list("part").filter(isPartCode);
  if (parts.length) filters.parts = [...new Set(parts)];
  const at = params.get("at");
  if (at === "start" || at === "end") filters.at = at;
  const mode = SEARCH_MODES.find((name) => name === params.get("mode")) ?? "all";
  return {
    text: params.get("q") ?? "",
    mode,
    filters,
    sort: params.get("sort") === "mushaf" ? "mushaf" : "closest",
  };
}

/** The page that lists everything a query finds, without the locale. */
export function searchHref(query: SearchQuery): string {
  const params = searchToParams(query).toString();
  return params ? `/search?${params}` : "/search";
}

/** An occurrence in the graph view, in the form the home page reads. */
export function graphHref(place: { sura: number; ayah: number; position?: number; root?: string; lemma?: string }): string {
  const params = new URLSearchParams({ viz: "radial-sura", surah: String(place.sura), ayah: String(place.ayah) });
  if (place.root) params.set("root", place.root);
  if (place.lemma) params.set("lemma", place.lemma);
  if (place.position) params.set("token", `${place.sura}:${place.ayah}:${place.position}`);
  return `/?${params}`;
}
