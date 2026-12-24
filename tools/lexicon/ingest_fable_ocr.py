# -*- coding: utf-8 -*-
"""
Load page transcriptions written by the vision model into the OCR cache.

The model writes `.lexicon-cache/fable-out/pNNNN.md` (format: see
MUFAHRAS_OCR_SPEC.md). This stores each one as a cache record keyed exactly
like the Mistral records, under model name `fable`, so the existing
`validate_concordance.py --model fable` scores it with no changes, and the
two engines can be compared page for page.

It also writes the structured rows (root, headword, count, fragment, ayah,
surah) to `.lexicon-cache/fable-rows.jsonl` — the headword grouping is what the
concordance adds beyond the verse references we already have.

Usage:
    python -X utf8 tools/lexicon/ingest_fable_ocr.py
    python -X utf8 tools/lexicon/validate_concordance.py --model fable \
        --pdf "docs/Resources/المعجم المفهرس لألفاظ القرآن.pdf" --pages 45-47
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from ocr_mistral import DEFAULT_CACHE, cache_path  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
PDF = REPO / "docs" / "Resources" / "المعجم المفهرس لألفاظ القرآن.pdf"
SRC = REPO / ".lexicon-cache" / "fable-out"
ROWS = REPO / ".lexicon-cache" / "fable-rows.jsonl"
MODEL = "fable"

COLS = ("head", "count", "fragment", "ayah", "place", "surah", "surah_no")


def parse_page(md: str) -> dict:
    meta: dict = {"root": None, "running_head": None, "folio": None, "reader": None}
    rows: list[dict] = []
    for line in md.splitlines():
        line = line.strip()
        m = re.match(r"^(root|running_head|folio|reader)\s*:\s*(.*)$", line)
        if m:
            meta[m.group(1)] = m.group(2).strip() or None
            continue
        if not line.startswith("|") or set(line) <= set("|- :"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if cells[:3] == ["head", "count", "fragment"]:
            continue
        if len(cells) != len(COLS):
            rows.append({"_malformed": line})
            continue
        rows.append(dict(zip(COLS, cells)))
    return {**meta, "rows": rows}


def main() -> None:
    files = sorted(SRC.glob("p*.md"))
    head = None
    root = None
    out = []
    for f in files:
        page = int(f.stem[1:])
        md = f.read_text(encoding="utf-8")
        record = {"page": page, "model": MODEL, "reader": parse_page(md)["reader"] or "fable",
                  "mode": "image-tiles",
                  "markdown": md, "usage_info": None}
        path = cache_path(DEFAULT_CACHE, PDF, page, MODEL)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(record, ensure_ascii=False, indent=1),
                        encoding="utf-8")

        parsed = parse_page(md)
        root = parsed["root"] or root
        for i, row in enumerate(parsed["rows"]):
            if row.get("head"):
                head = row["head"]
            # `reader:` names the model that read the page (fable unless stated).
            out.append({"page": page, "i": i, "root": root, "headword": head,
                        "reader": parsed["reader"] or "fable", **row})
    ROWS.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in out) + "\n",
                    encoding="utf-8")
    bad = sum(1 for r in out if "_malformed" in r)
    print(f"{len(files)} pages -> cache ({MODEL}); {len(out)} rows, {bad} malformed -> {ROWS}")


if __name__ == "__main__":
    main()
