# -*- coding: utf-8 -*-
"""
Check that each transcribed concordance row cites a verse that holds its words.

Works straight from `.lexicon-cache/fable-out/pNNNN.md` in a few seconds, and
tests the *printed* surah number and ayah number, where validate_concordance.py
searches for the best-matching verse and is far slower on the whole book.

A fragment often runs over several short verses, separated by ` . `, and cites
only the one holding the headword. So the row passes when any one of its
segments fits the cited verse. Words are compared without vowels or long
vowels, because the book's spelling and the corpus rasm differ on those.

Verdicts:
  right      a segment fits the cited verse
  neighbour  fits a verse within 2 of it, not the cited one (misread digit, or
             the book numbers differently)
  wrong      fits neither
  no-ref     number unreadable, or no such verse

Writes every row that is not `right` to .lexicon-cache/concordance-ref-issues.jsonl
with the verses its text does fit, for review.

Usage:
    python -X utf8 tools/lexicon/check_concordance_refs.py [--show 20]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from corpus_ref import fold, folded_verses  # noqa: E402
from ingest_fable_ocr import SRC, parse_page  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / ".lexicon-cache" / "concordance-ref-issues.jsonl"
FIT = 0.6


def skeleton(text: str) -> list[str]:
    words = (re.sub("[اويىءآأإؤئٱ]", "", w) for w in re.findall(r"[ء-يٱ]+", fold(text)))
    return [w for w in words if len(w) > 1]


VERSES = {k: skeleton(v) for k, v in folded_verses().items()}
INDEX: dict[str, set] = defaultdict(set)
for _k, _ws in VERSES.items():
    for _w in _ws:
        INDEX[_w].add(_k)


def fit(segment: list[str], key: tuple[int, int]) -> float:
    verse = VERSES.get(key)
    if not verse or not segment:
        return 0.0
    # Substring either way: the book and the corpus split some words differently.
    joined = "".join(verse)
    return sum(w in joined for w in segment) / len(segment)


def verdict(row: dict) -> tuple[str, list]:
    segments = [s for s in map(skeleton, row["fragment"].split(" . ")) if s]
    try:
        key = (int(row["surah_no"]), int(row["ayah"]))
    except ValueError:
        key = None
    if key in VERSES:
        if not segments or max(fit(s, key) for s in segments) >= FIT:
            return "right", []
        near = [(key[0], key[1] + d) for d in (-2, -1, 1, 2)]
        near = [k for k in near if max(fit(s, k) for s in segments) >= FIT]
        if near:
            return "neighbour", near
    # Where does the text belong? Verses sharing the most words, best first.
    votes = Counter(k for s in segments for w in set(s) for k in INDEX.get(w, ()))
    ranked = sorted(((max(fit(s, k) for s in segments), n, k) for k, n in sorted(votes.items(), key=lambda t: (-t[1], t[0]))[:30]),
                    key=lambda t: (-t[0], -t[1], t[2]))  # the same order on every run
    return ("wrong" if key in VERSES else "no-ref"), [k for f, _, k in ranked[:3] if f >= 0.8]


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--show", type=int, default=12)
    args = ap.parse_args()

    tally: dict[str, Counter] = defaultdict(Counter)
    places: dict[tuple[int, int], Counter] = defaultdict(Counter)
    issues = []
    pages = 0
    for f in sorted(SRC.glob("p*.md")):
        parsed = parse_page(f.read_text(encoding="utf-8"))
        reader = parsed["reader"] or "fable"
        pages += 1
        for i, row in enumerate(parsed["rows"]):
            if "_malformed" in row:
                tally[reader]["malformed"] += 1
                continue
            v, fits = verdict(row)
            tally[reader][v] += 1
            if v == "right":
                places[(int(row["surah_no"]), int(row["ayah"]))][row["place"]] += 1
            else:
                issues.append({"page": int(f.stem[1:]), "i": i, "verdict": v, "fits": fits,
                               "reader": reader, **row})

    OUT.write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in issues), encoding="utf-8")
    for reader, c in tally.items():
        n = sum(c.values())
        print(f"{reader}: {n:,} rows, right {c['right']:,} ({100*c['right']/n:.2f}%), "
              f"neighbour {c['neighbour']}, wrong {c['wrong']}, no-ref {c['no-ref']}, malformed {c['malformed']}")
    marks = sum(sum(c.values()) for c in places.values())
    odd = {k: c for k, c in places.items() if len(c) > 1}
    print(f"{pages} pages; {len(places):,} verses cited; ك/م marks {marks:,}, "
          f"{len(odd)} verses marked both ways ({sum(sum(c.values()) - max(c.values()) for c in odd.values())} minority marks)")
    print(f"{len(issues)} issues, {sum(1 for x in issues if x['fits'])} with a likely verse -> {OUT.name}")
    step = max(1, len(issues) // max(args.show, 1))
    for x in issues[::step][: args.show]:
        print(f"  p{x['page']} {x['verdict']} cites {x['surah_no']}:{x['ayah']} fits "
              f"{[f'{a}:{b}' for a, b in x['fits']]}  {x['fragment'][:60]}")


if __name__ == "__main__":
    main()
