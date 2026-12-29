import { FIELDS, type CorrectionTarget, type FactValue, type Field } from "./types";
import { parseValue } from "./validate";

/** Address of the form for one fact, for places where the dialog does not fit. */
export function correctionHref(target: CorrectionTarget): string {
    const query = new URLSearchParams({ person: target.recordId, label: target.recordLabel, field: target.field });
    if (target.value) query.set("value", JSON.stringify(target.value));
    if (target.source) query.set("src", target.source);
    return `/corrections?${query}`;
}

/** The way back. Anything odd in the address is left out; without a person there is no form. */
export function targetFromParams(query: Record<string, string | string[] | undefined>): (Omit<CorrectionTarget, "field"> & { field?: Field }) | null {
    const one = (key: string) => (typeof query[key] === "string" ? (query[key] as string) : "");
    const recordId = one("person");
    if (!/^[a-z_]+(-[a-z0-9]+)+$/.test(recordId) || recordId.length > 60) return null;
    const field = FIELDS.includes(one("field") as Field) ? (one("field") as Field) : undefined;
    let value: FactValue | undefined;
    if (field && one("value")) {
        try {
            value = parseValue(field, JSON.parse(one("value"))) ?? undefined;
        } catch {
            value = undefined;
        }
    }
    return { recordId, recordLabel: one("label").slice(0, 300), field, value, source: one("src").slice(0, 60) || undefined };
}
