# -*- coding: utf-8 -*-
"""
Does each headword of المعجم المفهرس have as many rows as the book says?

The book prints the number of citations, "(18)", under every headword cited
more than once. A headword read with that many rows has lost none; where the
corpus still expects a verse there, the book left it out, not the reader.

Usage:
    python -X utf8 tools/lexicon/check_concordance_counts.py
Writes .lexicon-cache/concordance-count-issues.jsonl
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
ROWS = REPO / ".lexicon-cache" / "fable-rows.jsonl"
OUT = REPO / ".lexicon-cache" / "concordance-count-issues.jsonl"


def letters(s: str) -> str:
    return re.sub(r"[اأإآٱ]", "ا", re.sub(r"[^\u0621-\u064a\u0671]", "", s)).replace("ى", "ي")


def join(heads: list[dict]) -> list[dict]:
    """A long list goes on over the page under the same word, often vowelled
    another way. Take such a part into the list before it while that one is
    still short of its printed count. A few other headwords may stand
    between the parts: some lists were read across the two columns."""
    out: list[dict] = []
    for h in heads:
        for p in reversed(out[-12:]):
            if (not h["counts"] and len(set(p["counts"])) == 1 and h["page"] - p["last_page"] in (0, 1)
                    and letters(h["headword"]) == letters(p["headword"]) and p["rows"] + h["rows"] <= p["counts"][0]):
                p["rows"] += h["rows"]
                p["last_page"] = h["last_page"]
                break
        else:
            out.append(h)
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    heads: list[dict] = []
    for line in ROWS.read_text(encoding="utf-8").splitlines():
        r = json.loads(line)
        word = r.get("headword") or ""
        # a headword repeated at the top of a page or column goes on with its list
        if not heads or (word and word != heads[-1]["headword"]):
            heads.append({"headword": word, "page": r["page"], "counts": [], "rows": 0})
        h = heads[-1]
        h["rows"] += 1
        h["last_page"] = r["page"]
        c = re.sub(r"\D", "", str(r.get("count") or ""))
        if c:
            h["counts"].append(int(c))

    heads = join(heads)
    kinds: Counter = Counter()
    issues = []
    for h in heads:
        if not h["counts"]:
            kind = "one row, no count" if h["rows"] == 1 else "several rows, no count"
        elif len(set(h["counts"])) > 1:
            kind = "several counts"
        else:
            d = h["rows"] - h["counts"][0]
            kind = "agrees" if d == 0 else "rows short" if d < 0 else "rows over"
        h["kind"] = kind
        kinds[kind] += 1
        if kind not in ("agrees", "one row, no count"):
            issues.append(h)
    counted = sum(kinds[k] for k in ("agrees", "rows short", "rows over"))
    print(f"{len(heads):,} headwords: {dict(kinds)}")
    print(f"with one printed count: {counted:,}; rows agree {kinds['agrees']:,} ({100*kinds['agrees']/counted:.1f}%)")
    diff = Counter(h["rows"] - h["counts"][0] for h in issues if h["kind"].startswith("rows "))
    print("rows minus printed count:", diff.most_common(16))
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for h in issues:
            fh.write(json.dumps(h, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
