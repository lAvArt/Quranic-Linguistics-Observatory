import type { Table } from "@/lib/rijal/import/readers";

export interface ColumnReport {
  column: string;
  filled: number;
  distinct: number;
  missingMarkers: { value: string; count: number }[];
  shapes: { shape: string; count: number }[];
  idList: boolean;
}

// Words such as «غير معروف» are left out on purpose: in this field they can be
// a critic's own statement, so only a person may decide they mean "missing".
const TECHNICAL_BLANKS = new Set(["na", "n/a", "nan", "null", "none", "nil", "undefined", "[]", "{}", "0"]);

function looksMissing(value: string): boolean {
  const text = value.trim();
  return TECHNICAL_BLANKS.has(text.toLowerCase()) || (text !== "" && !/[\p{L}\p{N}]/u.test(text));
}

const ID = `["']?[A-Za-z0-9_:-]+["']?`;
const ID_LIST = new RegExp(`^\\[?\\s*${ID}(\\s*[,،;|]\\s*${ID})+\\s*\\]?$`);
const ONE_ID = new RegExp(`^\\[?\\s*${ID}\\s*\\]?$`);

function commonest(counts: Map<string, number>, limit: number) {
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit);
}

/** What each column holds, so a person can write the mapping. Reads values, decides nothing. */
export function inspectTable(table: Table): ColumnReport[] {
  return table.columns.map((column) => {
    const values = new Map<string, number>();
    const shapes = new Map<string, number>();
    const blanks = new Map<string, number>();
    let filled = 0;
    let ids = 0;
    let lists = 0;
    for (const row of table.rows) {
      const cell = row.values[column];
      const text = cell === null || cell === undefined ? "" : typeof cell === "object" ? JSON.stringify(cell) : String(cell);
      if (text.trim() === "") continue;
      filled++;
      values.set(text, (values.get(text) ?? 0) + 1);
      const shape = text.replace(/[0-9٠-٩۰-۹]+/g, "N");
      shapes.set(shape, (shapes.get(shape) ?? 0) + 1);
      if (looksMissing(text)) {
        blanks.set(text, (blanks.get(text) ?? 0) + 1);
        continue;
      }
      if (ID_LIST.test(text)) lists++;
      if (ID_LIST.test(text) || ONE_ID.test(text)) ids++;
    }
    const present = filled - [...blanks.values()].reduce((a, b) => a + b, 0);
    return {
      column, filled, distinct: values.size,
      missingMarkers: commonest(blanks, 10).map(([value, count]) => ({ value, count })),
      shapes: commonest(shapes, 10).map(([shape, count]) => ({ shape, count })),
      idList: lists > 0 && ids / present >= 0.8,
    };
  });
}

export function formatInspection(table: Table, columns: ColumnReport[]): string {
  const total = table.rows.length;
  const lines = [`${total} records, ${columns.length} columns`];
  if (table.ragged.length) lines.push(`${table.ragged.length} records do not match the header, first: ${table.ragged.slice(0, 10).join(", ")}`);
  const short = (text: string) => JSON.stringify(text.length > 80 ? `${text.slice(0, 80)}…` : text);
  for (const c of columns) {
    lines.push(
      `\n${c.column}`,
      `  filled ${total ? ((100 * c.filled) / total).toFixed(1) : "0.0"}%, ${c.distinct} distinct${c.distinct === total && total > 0 ? " (unique: may be the id)" : ""}`,
      `  may mean missing: ${c.missingMarkers.map((m) => `${short(m.value)} ×${m.count}`).join(", ") || "none seen"}`,
      `  looks like a list of ids: ${c.idList ? "yes" : "no"}`,
      "  commonest shapes (N = digits):",
      ...c.shapes.map((s) => `    ${s.count} × ${short(s.shape)}`),
    );
  }
  return lines.join("\n");
}
