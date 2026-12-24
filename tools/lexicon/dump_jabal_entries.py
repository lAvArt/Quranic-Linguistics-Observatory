# -*- coding: utf-8 -*-
"""
Dump every Jabal root entry's full text (not just its core meaning) to JSONL,
and pack them into batches for structured extraction by a language model.

`parse_jabal.py` lifts one datum per root (المعنى المحوري). The entries hold
much more: the derived words with their senses, the Quranic citations for each,
and cross-references to sibling roots. This exposes that text so the
extraction model can structure it; the text layer is exact (see
pdf_text.py), so no OCR is involved.

Quranic verses in the PDF are set in per-page mushaf glyph fonts with no
Unicode; they appear as the sentinel `⟦Q⟧` next to their `[سورة:آية]`
reference, which is what the extraction keeps.

Usage:
    python -X utf8 tools/lexicon/dump_jabal_entries.py --budget 40000
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import fitz  # noqa: E402

from parse_jabal import JABAL, extract_entries, tidy_arabic  # noqa: E402
from pdf_text import QURAN_GLYPH_SENTINEL, CMapCache, ExtractStats  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / ".lexicon-cache" / "jabal" / "entries.jsonl"
BATCHES = REPO / ".lexicon-cache" / "jabal" / "batches"
EXTRACTED = REPO / ".lexicon-cache" / "jabal" / "extracted"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--budget", type=int, default=40000)
    args = ap.parse_args()

    doc = fitz.open(JABAL)
    entries = extract_entries(doc, CMapCache(doc), ExtractStats())
    OUT.parent.mkdir(parents=True, exist_ok=True)
    recs = []
    for i, e in enumerate(entries, 1):
        text = " ".join(e.lines).replace(QURAN_GLYPH_SENTINEL, " ⟦Q⟧ ")
        text = tidy_arabic(re.sub(r"\s+", " ", text).strip())
        recs.append({"id": f"jabal-{i:04d}", "page": e.page, "header": e.header,
                     "roots": e.roots, "text": text, "chars": len(text)})
    OUT.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in recs) + "\n",
                   encoding="utf-8")

    BATCHES.mkdir(parents=True, exist_ok=True)
    batches, cur, size = [], [], 0
    for r in recs:
        if cur and size + r["chars"] > args.budget:
            batches.append(cur)
            cur, size = [], 0
        cur.append(r)
        size += r["chars"]
    if cur:
        batches.append(cur)
    for n, b in enumerate(batches, 1):
        if (EXTRACTED / f"j{n:03d}.jsonl").exists():
            continue
        (BATCHES / f"j{n:03d}.jsonl").write_text(
            "\n".join(json.dumps({k: r[k] for k in ("id", "page", "header", "roots", "text")},
                                 ensure_ascii=False) for r in b) + "\n", encoding="utf-8")
    chars = sorted(r["chars"] for r in recs)
    print(f"{len(recs)} entries, {sum(chars):,} chars (median {chars[len(chars)//2]:,}, "
          f"max {chars[-1]:,}); {len(batches)} batches -> {BATCHES}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
