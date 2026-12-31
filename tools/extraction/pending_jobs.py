# -*- coding: utf-8 -*-
"""
List the book-extraction jobs that still have no output, as the `args` for
tools/extraction/weekly-extraction.workflow.js.

A job counts as done when its output file exists (and, for Siyar, holds one
line per input biography). Run it right before each weekly window, so a run
never repeats finished work and a new session needs no workflow run id.

Usage:
    python -X utf8 tools/extraction/pending_jobs.py          # JSON args on stdout
    python -X utf8 tools/extraction/pending_jobs.py --summary
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
RIJAL = REPO / ".rijal-sources" / "derived"
LEX = REPO / ".lexicon-cache"

# Jabal vol 1 (born-digital): entries run from image page 54; the last page is
# 764 (continuation only). Pages 54-65 were the pilot, done as p0054/p0060.
JABAL_FIRST, JABAL_LAST, JABAL_END = 66, 763, 764
# Mufahras: concordance pages 13..796.
MUF_FIRST, MUF_LAST = 13, 796
GROUP = 6


def lines(p: Path) -> int:
    return sum(1 for l in p.read_text(encoding="utf-8").splitlines() if l.strip()) if p.exists() else -1


def siyar() -> list[str]:
    out = []
    for b in sorted((RIJAL / "batches").glob("b*.jsonl")):
        if lines(RIJAL / "extracted" / b.name) != lines(b):
            out.append(b.stem)
    return out


def jabal() -> list[list[int]]:
    out = []
    for s in range(JABAL_FIRST, JABAL_LAST + 1, GROUP):
        e = min(s + GROUP - 1, JABAL_LAST)
        if not (LEX / "jabal" / "extracted" / f"p{s:04d}.jsonl").exists():
            out.append([s, e, min(e + 1, JABAL_END)])
    return out


def jabal_long() -> list[list]:
    """Entries marked `continues`: longer than their group's pages. Each is
    re-read whole, from its header to the page where the next entry starts,
    into long-pNNNN.jsonl, which replaces the cut-off version."""
    entries = []
    for f in sorted((LEX / "jabal" / "extracted").glob("p[0-9]*.jsonl")):
        entries += [json.loads(l) for l in f.read_text(encoding="utf-8").splitlines() if l.strip()]
    out = []
    for e in entries:
        page = int(e["page"])
        if not e.get("continues") or (LEX / "jabal" / "extracted" / f"long-p{page:04d}.jsonl").exists():
            continue
        after = [int(x["page"]) for x in entries if int(x["page"]) > page]
        out.append([e["header"], page, min(after, default=JABAL_END)])
    return out


def mufahras() -> list[list[int]]:
    todo = [p for p in range(MUF_FIRST, MUF_LAST + 1)
            if not (LEX / "fable-out" / f"p{p:04d}.md").exists()]
    out: list[list[int]] = []
    for p in todo:  # runs of consecutive pages, at most GROUP long
        if out and p == out[-1][1] + 1 and out[-1][1] - out[-1][0] + 1 < GROUP:
            out[-1][1] = p
        else:
            out.append([p, p])
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    args = {"siyar": siyar(), "jabal": jabal(), "jabal_long": jabal_long(), "muf": mufahras()}
    if "--summary" in sys.argv:
        print(f"Siyar batches {len(args['siyar'])}, Jabal vol 1 groups {len(args['jabal'])}, "
              f"Jabal long entries {len(args['jabal_long'])}, "
              f"Mufahras groups {len(args['muf'])} "
              f"({sum(e - s + 1 for s, e in args['muf'])} pages)")
    else:
        print(json.dumps(args))


if __name__ == "__main__":
    main()
