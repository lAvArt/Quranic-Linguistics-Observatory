# -*- coding: utf-8 -*-
"""
Pack Siyar entries into batch files for the extracting model.

Each batch holds whole entries up to a character budget, in book order. An
entry bigger than the budget gets a batch of its own (the model is told to
take core facts only from very long entries; see EXTRACTION_SPEC.md).

Batches already extracted (output file exists and validates) are skipped, so
re-running after a partial night picks up where it stopped.

Usage:
    python -X utf8 tools/rijal/make_batches.py --budget 45000
    python -X utf8 tools/rijal/make_batches.py --ids siyar-v01-2,siyar-v07-12 --name pilot
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
ENTRIES = REPO / ".rijal-sources" / "derived" / "siyar-entries.jsonl"
BATCH_DIR = REPO / ".rijal-sources" / "derived" / "batches"
OUT_DIR = REPO / ".rijal-sources" / "derived" / "extracted"

KEEP = ("id", "vol", "page_start", "page_end", "header", "sigla", "section", "text")


def load() -> list[dict]:
    return [json.loads(l) for l in ENTRIES.read_text(encoding="utf-8").splitlines()]


def write_batch(name: str, entries: list[dict]) -> Path:
    BATCH_DIR.mkdir(parents=True, exist_ok=True)
    path = BATCH_DIR / f"{name}.jsonl"
    with path.open("w", encoding="utf-8", newline="\n") as fh:
        for e in entries:
            rec = {k: e.get(k) for k in KEEP}
            rec["section"] = (rec["section"] or [""])[-1]
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
    return path


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--budget", type=int, default=45000)
    ap.add_argument("--ids", default=None)
    ap.add_argument("--name", default=None)
    args = ap.parse_args()

    entries = load()
    if args.ids:
        want = args.ids.split(",")
        by_id = {e["id"]: e for e in entries}
        path = write_batch(args.name or "adhoc", [by_id[i] for i in want])
        print(path)
        return

    batches: list[list[dict]] = []
    cur: list[dict] = []
    size = 0
    for e in entries:
        if cur and size + e["chars"] > args.budget:
            batches.append(cur)
            cur, size = [], 0
        cur.append(e)
        size += e["chars"]
    if cur:
        batches.append(cur)

    written = skipped = 0
    for i, batch in enumerate(batches, 1):
        name = f"b{i:04d}"
        if (OUT_DIR / f"{name}.jsonl").exists():
            skipped += 1
            continue
        write_batch(name, batch)
        written += 1
    print(f"{len(batches)} batches (budget {args.budget:,} chars): "
          f"{written} written, {skipped} already extracted -> {BATCH_DIR}")


if __name__ == "__main__":
    main()
