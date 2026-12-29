import { FIELDS, PLACE_RELATIONS, type Field, type PlaceRelation } from "./types";
import sources from "./sources.json";
import { parseValue } from "./validate";

type Translate = (key: string, values?: Record<string, string>) => string;

/** A stored value in words. Values that do not have the expected shape are shown
 *  as they are, so that a maintainer sees that something is odd. */
export function describeValue(field: string, value: unknown, t: Translate): string {
    if (value === null || value === undefined) return "";
    const known = FIELDS.includes(field as Field) ? parseValue(field as Field, value) : null;
    if (!known) return JSON.stringify(value).slice(0, 300);
    if ("text" in known) return known.text;
    if ("year" in known) return known.year < 0 ? t("yearBefore", { year: String(-known.year) }) : t("year", { year: String(known.year) });
    if ("place" in known) return `${known.place} (${t(`relations.${known.rel}`)})`;
    if ("entries" in known) return `${known.name}: ${known.entries.join("، ")}`;
    return known.name;
}

export function isPlaceRelation(value: string): value is PlaceRelation {
    return PLACE_RELATIONS.includes(value as PlaceRelation);
}

const BY_KEY = new Map(sources.map((s) => [s.key, s]));

export function sourceName(key: string | null, title: string, locale: string): string {
    const source = key ? BY_KEY.get(key) : undefined;
    if (!source) return title || (key ?? "");
    return locale === "ar" || !source.titleLat ? source.title : `${source.titleLat} (${source.title})`;
}

/** `mizan-v06-7054` → `mizan`; null when it is not one of our books. */
export function sourceOfEntry(entry: string | undefined): string | null {
    const key = entry?.split("-")[0] ?? "";
    return BY_KEY.has(key) ? key : null;
}
