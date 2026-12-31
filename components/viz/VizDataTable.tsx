"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { sortRows, type TableAction, type VizTable } from "@/lib/viz/tableModel";

const PAGE = 50;

interface VizDataTableProps {
  table: VizTable;
  caption: string;
  note?: string;
  /** Marks the row the rest of the page is already showing. */
  isCurrent?: (action: TableAction) => boolean;
  onAction: (action: TableAction) => void;
}

/** Mount under a `key` naming what the table is about: sort and paging start over with it. */
export default function VizDataTable({ table, caption, note, isCurrent, onAction }: VizDataTableProps) {
  const t = useTranslations("VizTable");
  const translate = useTranslations();
  const locale = useLocale();
  const [sort, setSort] = useState<{ column: number; ascending: boolean } | null>(null);
  const [shown, setShown] = useState(PAGE);
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const captionRef = useRef<HTMLTableCaptionElement>(null);
  const firstNewRowRef = useRef<number | null>(null);
  const fmt = useMemo(() => new Intl.NumberFormat(locale).format, [locale]);

  // Translate before sorting, so the order follows the words on screen.
  const rows = useMemo(
    () =>
      table.rows.map((row) => ({
        ...row,
        cells: row.cells.map((cell, i) =>
          table.columns[i].kind === "message" ? translate(cell as Parameters<typeof translate>[0]) : cell
        ),
      })),
    [table, translate]
  );
  const sorted = useMemo(
    () => (sort ? sortRows(rows, sort.column, sort.ascending, locale) : rows),
    [rows, sort, locale]
  );

  // Pressing a row can replace the whole table with the next one down, which
  // would drop a keyboard reader back at the top of the page.
  useEffect(() => {
    if (document.activeElement === document.body) captionRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const index = firstNewRowRef.current;
    if (index === null) return;
    firstNewRowRef.current = null;
    bodyRef.current?.rows[index]?.querySelector("button")?.focus();
  }, [shown]);

  const toggleSort = (column: number) =>
    setSort((prev) =>
      prev?.column === column
        ? { column, ascending: !prev.ascending }
        : // The largest number is what a reader wants first; words start at the alphabet's.
          { column, ascending: table.columns[column].kind !== "number" }
    );

  const remaining = sorted.length - shown;

  return (
    <div className="viz-table">
      <table>
        <caption ref={captionRef} tabIndex={-1}>
          {caption}
          {note && <span className="viz-table-note">{note}</span>}
        </caption>
        <thead>
          <tr>
            {table.columns.map((column, i) => (
              <th
                key={column.id}
                scope="col"
                aria-sort={sort?.column === i ? (sort.ascending ? "ascending" : "descending") : "none"}
              >
                <button type="button" onClick={() => toggleSort(i)}>
                  {t(`columns.${column.label}` as Parameters<typeof t>[0], { root: column.root ?? "" })}
                  {sort?.column === i && (
                    <span aria-hidden="true" className="viz-table-arrow">
                      {sort.ascending ? "▲" : "▼"}
                    </span>
                  )}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={bodyRef}>
          {sorted.slice(0, shown).map((row) => {
            const current = isCurrent?.(row.action) ?? false;
            return (
              <tr key={row.id} className={current ? "is-current" : undefined}>
                {row.cells.map((cell, i) => {
                  const { id, kind } = table.columns[i];
                  const text = typeof cell === "number" ? fmt(cell) : cell || "–";
                  const lang = kind === "arabic" ? "ar" : undefined;
                  if (i === 0) {
                    return (
                      <th key={id} scope="row" className={`is-${kind}`}>
                        <button
                          type="button"
                          lang={lang}
                          aria-current={current || undefined}
                          onClick={() => onAction(row.action)}
                        >
                          {text}
                        </button>
                      </th>
                    );
                  }
                  return (
                    <td key={id} lang={lang} className={`is-${kind}`}>
                      {text}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && <p className="viz-table-empty">{t("empty")}</p>}
      {remaining > 0 && (
        <button
          type="button"
          className="viz-table-more"
          onClick={() => {
            firstNewRowRef.current = shown;
            setShown(shown + PAGE);
          }}
        >
          {t("more", { count: Math.min(PAGE, remaining) })}
        </button>
      )}
      <style jsx>{`
        .viz-table {
          width: min(100%, 760px);
          margin: 0 auto;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          font-size: 0.9rem;
          color: var(--ink);
        }
        caption {
          padding: 0 0 12px;
          font-size: 1.05rem;
          font-weight: 600;
          text-align: start;
          outline: none;
        }
        .viz-table-note {
          display: block;
          margin-top: 4px;
          font-size: 0.8rem;
          font-weight: 400;
          color: var(--ink-secondary);
        }
        thead th {
          position: sticky;
          top: 0;
          z-index: 1;
          padding: 0;
          background: var(--bg-1);
          text-align: start;
          vertical-align: bottom;
        }
        thead button {
          width: 100%;
          min-height: 44px;
          padding: 8px 10px;
          border: 0;
          border-bottom: 1px solid var(--line);
          background: none;
          color: var(--ink-secondary);
          font: inherit;
          font-size: 0.8rem;
          font-weight: 600;
          text-align: inherit;
          cursor: pointer;
        }
        thead button:hover {
          color: var(--ink);
        }
        .viz-table-arrow {
          margin-inline-start: 4px;
          font-size: 0.6rem;
        }
        tbody tr {
          border-bottom: 1px solid var(--line);
        }
        tbody tr:hover,
        tbody tr.is-current {
          background: color-mix(in srgb, var(--selection) 10%, transparent);
        }
        tbody th {
          padding: 0;
          font-weight: 500;
          text-align: start;
        }
        tbody th button {
          width: 100%;
          min-height: 44px;
          padding: 6px 10px;
          border: 0;
          background: none;
          color: var(--ink);
          font: inherit;
          text-align: start;
          text-decoration: underline;
          text-decoration-color: var(--ink-muted);
          text-underline-offset: 4px;
          cursor: pointer;
        }
        td {
          padding: 6px 10px;
          text-align: start;
        }
        .is-number {
          font-variant-numeric: tabular-nums;
        }
        .is-arabic {
          font-family: var(--font-arabic, "Amiri"), serif;
          font-size: 1.15rem;
        }
        .viz-table-empty {
          padding: 24px 0;
          color: var(--ink-secondary);
          text-align: center;
        }
        .viz-table-more {
          display: block;
          min-height: 44px;
          margin: 16px auto;
          padding: 0 24px;
          border: 1px solid var(--line);
          border-radius: 10px;
          background: var(--bg-1);
          color: var(--ink);
          font: inherit;
          font-weight: 600;
          cursor: pointer;
        }
        button:focus-visible {
          outline: 2px solid var(--selection);
          outline-offset: -2px;
        }
      `}</style>
    </div>
  );
}
