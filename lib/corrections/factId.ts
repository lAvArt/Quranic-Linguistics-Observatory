import type { FactValue } from "./types";

/**
 * Facts of the map have no id of their own, and positions change with every
 * rebuild. A proposal therefore points at person + field + this hash of the value
 * and the entry it rests on, which stays the same as long as the fact does.
 *
 * FNV-1a, 64 bits, over UTF-8. tools/rijal/corrections.py computes the same: the
 * two are held together by the examples in validate.test.ts and test_corrections.py.
 */
export function factId(field: string, value: FactValue, source = ""): string {
    const record = value as Record<string, unknown>;
    const parts = Object.keys(record)
        .filter((key) => record[key] !== undefined && record[key] !== null)
        .sort()
        .map((key) => `${key}=${Array.isArray(record[key]) ? (record[key] as unknown[]).join(",") : String(record[key])}`);
    const text = [field, ...parts, source].join("\u001f").normalize("NFC");
    let hash = BigInt("0xcbf29ce484222325");
    const prime = BigInt("0x100000001b3");
    for (const byte of new TextEncoder().encode(text)) {
        hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * prime);
    }
    return hash.toString(16).padStart(16, "0");
}
