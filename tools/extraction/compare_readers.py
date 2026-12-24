# -*- coding: utf-8 -*-
"""
Compare another model's blind reading of already-read pages with Fable's.

Used before trusting a new model on the two dictionaries: it re-reads pages
Fable has done, into its own folder, and this shows where the two differ.
A difference says the readers disagree, not which one is right; settle those
by looking at the page.

Expects <dir>/pNNNN.md (concordance) and/or <dir>/jabal.jsonl (Jabal vol 1).

Usage:
    python -X utf8 tools/extraction/compare_readers.py .lexicon-cache/pilot-opus56
"""

from __future__ import annotations

import difflib
import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "tools" / "lexicon"))

LEX = REPO / ".lexicon-cache"


def concordance(d: Path) -> None:
    from ingest_fable_ocr import COLS, parse_page
    from corpus_ref import fold

    rows = same = 0
    bad = dict.fromkeys(COLS, 0)
    only_a = only_b = 0
    shown = []
    for f in sorted(d.glob("p*.md")):
        a = parse_page((LEX / "fable-out" / f.name).read_text(encoding="utf-8"))
        b = parse_page(f.read_text(encoding="utf-8"))
        ra = [r for r in a["rows"] if "_malformed" not in r]
        rb = [r for r in b["rows"] if "_malformed" not in r]
        print(f"  {f.stem}: Fable {len(a['rows'])} rows, other {len(b['rows'])} rows; root "
              f"{'same' if a['root'] == b['root'] else (a['root'], b['root'])}")
        ka = [(r["ayah"], fold(r["fragment"])[:12]) for r in ra]
        kb = [(r["ayah"], fold(r["fragment"])[:12]) for r in rb]
        for op, i1, i2, j1, j2 in difflib.SequenceMatcher(a=ka, b=kb, autojunk=False).get_opcodes():
            n = min(i2 - i1, j2 - j1)
            only_a += (i2 - i1) - n
            only_b += (j2 - j1) - n
            for x, y in zip(ra[i1:i1 + n], rb[j1:j1 + n]):
                rows += 1
                diff = [c for c in COLS if fold(x[c]) != fold(y[c])]
                same += not diff
                for c in diff:
                    bad[c] += 1
                    if c != "fragment":
                        shown.append(f"    {f.stem} {c}: Fable {x[c]!r} / other {y[c]!r}  [{x['fragment'][:40]}]")
    print(f"  paired rows {rows}, identical {same} ({100*same/max(rows,1):.1f}%); "
          f"only Fable {only_a}, only other {only_b}; differing cells {bad}")
    print("\n".join(shown[:25]))


def jabal(path: Path) -> None:
    from check_jabal_reading import score, words

    def load(p: Path) -> list[dict]:
        return [json.loads(l) for l in p.read_text(encoding="utf-8").splitlines() if l.strip()]

    def body(e: dict) -> list[str]:
        return words(" ".join(filter(None, [e.get("core_meaning"), e.get("lexicon_quote")]
                                     + [x.get("gloss") or "" for x in e.get("derivatives") or []])))

    fable = {tuple(e["roots"]): e for e in load(LEX / "jabal" / "extracted" / "pilot.jsonl")}
    other = {tuple(e["roots"]): e for e in load(path)}
    print(f"  entries: Fable {len(fable)}, other {len(other)}; only Fable "
          f"{[k for k in fable if k not in other]}, only other {[k for k in other if k not in fable]}")
    for k in fable:
        if k not in other:
            continue
        a, b = fable[k], other[k]
        (sa, na, _), (sb, nb, miss) = score(a), score(b)
        core = difflib.SequenceMatcher(a=words(a.get("core_meaning")), b=words(b.get("core_meaning")),
                                       autojunk=False).ratio()
        print(f"  {'/'.join(k)}: text-layer Fable {sa:.2f} of {na}, other {sb:.2f} of {nb}; core meaning match "
              f"{core:.2f}; derivatives {len(a['derivatives'])}/{len(b['derivatives'])}; "
              f"body words {len(body(a))}/{len(body(b))}; missing {miss[:5]}")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    d = Path(sys.argv[1])
    if list(d.glob("p*.md")):
        print("Concordance")
        concordance(d)
    if (d / "jabal.jsonl").exists():
        print("Jabal vol 1")
        jabal(d / "jabal.jsonl")


if __name__ == "__main__":
    main()
