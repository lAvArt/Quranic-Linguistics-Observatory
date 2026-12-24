# -*- coding: utf-8 -*-
"""
Check the model's reading of Jabal vol. 1 against the PDF's own text layer.

The born-digital PDF's text layer has every glyph right but scrambles line
order inside columns, so it cannot be used as the text — but it is an exact
*bag of words* per page. Every word the model transcribed into
`core_meaning`, `gloss`, `lexicon_quote` should occur in the text layer of the
entry's pages. The share that does is a per-entry reading score; entries below
the threshold are listed for review.

Quranic verses are set in glyph-coded mushaf fonts with no Unicode and are not
checkable this way, so `epigraph` is skipped (verse refs are checked against
the corpus separately).

Usage:
    python -X utf8 tools/lexicon/check_jabal_reading.py
"""

from __future__ import annotations

import json
import re
import sys
from functools import lru_cache
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import fitz  # noqa: E402

from parse_jabal import JABAL  # noqa: E402
from pdf_text import CMapCache, ExtractStats, extract_page_lines  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
EXTRACTED = REPO / ".lexicon-cache" / "jabal" / "extracted"
THRESHOLD = 0.9

_DIAC = re.compile(r"[\u0610-\u061a\u064b-\u065f\u0670\u0640]")


def load_entries() -> list[tuple[str, dict]]:
    """Every entry with the file it came from. An entry cut off at its page
    group (`continues: true`) is replaced by its whole re-reading in
    long-pNNNN.jsonl, matched by page and root. The core meaning and the
    dictionary quotation, which the cut never touched, stay as first read when
    the re-reading has the same letters or runs on past them: the first reading
    keeps more vowel marks."""
    out: list[tuple[str, dict]] = []
    whole: dict[tuple, tuple[str, dict]] = {}
    for f in sorted(EXTRACTED.glob("*.jsonl")):
        for line in f.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            e = json.loads(line)
            if f.stem.startswith("long-"):
                whole[int(e["page"]), tuple(e["roots"])] = (f.stem, e)
            else:
                out.append((f.stem, e))
    merged = []
    for stem, e in out:
        new = whole.pop((int(e["page"]), tuple(e["roots"])), None) if e.get("continues") else None
        if new:
            a, b = " ".join(words(e["core_meaning"])), " ".join(words(new[1]["core_meaning"]))
            if a and b.startswith(a):
                new[1]["core_meaning"] = e["core_meaning"]
            if words(e["lexicon_quote"]) == words(new[1]["lexicon_quote"]):
                new[1]["lexicon_quote"] = e["lexicon_quote"]
        merged.append(new or (stem, e))
    if whole:
        print(f"re-readings that match no cut-off entry: {sorted(whole)}")
    return merged


def words(text: str) -> list[str]:
    text = _DIAC.sub("", text or "")
    text = re.sub("[أإآٱ]", "ا", text).replace("ى", "ي").replace("ة", "ه")
    return [w for w in re.findall(r"[ء-ي]{2,}", text)]


DOC = fitz.open(JABAL)
CMAPS = CMapCache(DOC)


@lru_cache(maxsize=64)
def page_words(page: int) -> frozenset[str]:
    if not 1 <= page <= DOC.page_count:
        return frozenset()
    lines = extract_page_lines(DOC, page - 1, CMAPS, columns=2, stats=ExtractStats())
    bag: set[str] = set()
    for line in lines:
        bag.update(words(line.text))
    # Justified lines split words at kashida/spacing; joined neighbours help.
    joined = " ".join(l.text for l in lines)
    bag.update(words(joined.replace(" ", "")))
    return frozenset(bag)


def score(entry: dict) -> tuple[float, int, list[str]]:
    page = int(entry.get("page") or 0)
    bag = page_words(page) | page_words(page + 1) | page_words(page + 2)
    text = " ".join(filter(None, [entry.get("core_meaning"), entry.get("lexicon_quote"),
                                  entry.get("fasl_meaning")]
                           + [d.get("gloss") or "" for d in entry.get("derivatives") or []]))
    toks = words(text)
    if not toks:
        return 1.0, 0, []
    misses = [t for t in toks if t not in bag and not any(t in w for w in bag if len(w) > len(t))]
    return 1 - len(misses) / len(toks), len(toks), misses


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    total = flagged = 0
    hit = n = 0
    cut = 0
    for stem, e in load_entries():
        cut += bool(e.get("continues"))
        s, k, misses = score(e)
        total += 1
        hit += round(s * k)
        n += k
        if s < THRESHOLD:
            flagged += 1
            print(f"{stem} {e.get('header')} p{e.get('page')}: {s:.2f} of {k} words; "
                  f"missing {misses[:6]}")
    print(f"still cut off: {cut}")
    print(f"\n{total} entries; words found in text layer: {hit}/{n} "
          f"({100*hit/max(n,1):.1f}%); {flagged} entries below {THRESHOLD:.0%}")


if __name__ == "__main__":
    main()
