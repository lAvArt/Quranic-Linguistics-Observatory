import { csvParseRows, tsvParseRows } from "d3-dsv";

export const FORMATS = ["csv", "tsv", "json", "ndjson"] as const;
export type Format = (typeof FORMATS)[number];

/**
 * Bytes to text, refusing anything that is not UTF-8. Older Arabic files are often
 * Windows-1256, and a lenient read would replace every letter with a mark.
 */
export function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("The file is not UTF-8. Convert it first, for example with: iconv -f WINDOWS-1256 -t UTF-8");
  }
}

export interface Row {
  /** 1-based record number: data rows for CSV/TSV, items for JSON, lines for NDJSON. */
  number: number;
  values: Record<string, unknown>;
}

export interface Table {
  columns: string[];
  rows: Row[];
  /** Records whose cell count differs from the header. */
  ragged: number[];
}

export function formatOf(file: string): Format {
  const extension = file.slice(file.lastIndexOf(".") + 1).toLowerCase();
  const known = FORMATS.find((f) => f === extension);
  if (known) return known;
  if (extension === "jsonl") return "ndjson";
  throw new Error(`Cannot tell the format of ${file}; set "format" to csv, tsv, json or ndjson`);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `{ death: { year: 1 } }` becomes `{ "death.year": 1 }`, so a mapping can name it. Lists stay lists. */
function flatten(value: Record<string, unknown>, prefix = "", out: Record<string, unknown> = {}) {
  for (const [key, inner] of Object.entries(value)) {
    if (isObject(inner)) flatten(inner, `${prefix}${key}.`, out);
    else out[prefix + key] = inner;
  }
  return out;
}

function fromObjects(records: { number: number; value: unknown }[]): Table {
  const columns = new Set<string>();
  const rows = records.map(({ number, value }) => {
    if (!isObject(value)) throw new Error(`Record ${number} is not an object`);
    const values = flatten(value);
    Object.keys(values).forEach((c) => columns.add(c));
    return { number, values };
  });
  return { columns: [...columns], rows, ragged: [] };
}

function fromCells(cells: string[][]): Table {
  const [columns = [], ...body] = cells;
  const repeated = columns.find((c, i) => columns.indexOf(c) !== i);
  // Reading by column name would silently keep only one of the two.
  if (repeated !== undefined) throw new Error(`Two columns are both named "${repeated}"`);
  const rows: Row[] = [];
  const ragged: number[] = [];
  body.forEach((line, i) => {
    if (line.length === 1 && line[0] === "") return;
    // A stray comma shifts every later cell, which would put one person's facts
    // under the wrong heading. Such a record is set aside, not guessed at.
    if (line.length !== columns.length) ragged.push(i + 1);
    else rows.push({ number: i + 1, values: Object.fromEntries(columns.map((c, j) => [c, line[j]])) });
  });
  return { columns, rows, ragged };
}

export function readTable(input: string, format: Format, recordsPath?: string): Table {
  if (!FORMATS.includes(format)) throw new Error(`Unknown format "${format}"; use ${FORMATS.join(", ")}`);
  const text = input.replace(/^\uFEFF/, "");
  if (format === "csv") return fromCells(csvParseRows(text));
  if (format === "tsv") return fromCells(tsvParseRows(text));
  if (format === "ndjson") {
    const records: { number: number; value: unknown }[] = [];
    text.split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      try {
        records.push({ number: i + 1, value: JSON.parse(line) });
      } catch {
        throw new Error(`Line ${i + 1} is not valid JSON`);
      }
    });
    return fromObjects(records);
  }
  let value: unknown = JSON.parse(text);
  for (const key of recordsPath ? recordsPath.split(".") : []) {
    value = isObject(value) ? value[key] : undefined;
  }
  if (!Array.isArray(value)) {
    throw new Error(recordsPath ? `No list found at "${recordsPath}"` : `The file is not a list; set "recordsPath"`);
  }
  return fromObjects(value.map((item, i) => ({ number: i + 1, value: item })));
}
