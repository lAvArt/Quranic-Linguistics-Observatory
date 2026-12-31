# -*- coding: utf-8 -*-
"""
Second look at the scan of الفروق اللغوية where both digital copies disagree with the reading.

`make` writes question files for a fresh reader: the place, and two wordings A and B in
random order, without saying which is the reading and which the copies'. One question in
ten is a control: a word all three sources share against the same word with one letter
changed, so a careless reader shows. `merge` turns the answers into second-look.jsonl,
which build_furuq.py uses, and reports the controls.

All files are in .lexicon-cache/furuq/look/ (book text: never in the repository):
  qNN.tsv      questions: number, pages, heading, before, A, B, after  (— = no word there)
  key.jsonl    what A and B are; the reader must not see it
  settled.tsv  id, spot, reason: a third look at the scan bore the reading out after all
  aNN.tsv      answers: number, then A, B or C, then for C the words as printed

Usage:
    python -X utf8 tools/lexicon/second_look_furuq.py make --from 29 --to 284 --files 5
    python -X utf8 tools/lexicon/second_look_furuq.py make-split --files 2
    python -X utf8 tools/lexicon/second_look_furuq.py merge

`make-split` asks about the places where the reading and the two copies all differ: sN.tsv
gives only the words before and after, and the reader copies what stands between (tN.tsv).
"""

from __future__ import annotations

import argparse
import json
import random
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from build_furuq import CACHE, bare, doubts, load, splits, words_of  # noqa: E402

LOOK = CACHE / "look"
TWINS = ["بتثني", "جحخ", "دذ", "رز", "سش", "صض", "طظ", "عغ", "فق"]


def changed(word: str, rng: random.Random) -> str | None:
    """The word with one letter exchanged for another of the same shape."""
    places = [(i, twin) for i, c in enumerate(word) for twin in TWINS if c in twin]
    if not places:
        return None
    i, twin = rng.choice(places)
    return word[:i] + rng.choice([c for c in twin if c != word[i]]) + word[i + 1:]


def make(first: int, last: int, files: int) -> None:
    rng = random.Random(first * 1000 + last)
    entries = [e for e in load() if first <= e["page"] <= last]
    found = doubts(entries)
    rows = [{**q, "kind": "doubt"} for q in found]
    taken = {(q["id"], q["spot"]) for q in found}
    while len(rows) < len(found) * 1.1:
        e = rng.choice(entries)
        text = words_of(e["text"])
        i = rng.randrange(len(text))
        word = bare(text[i])
        if len(word) < 4 or any((e["id"], j) in taken for j in range(i - 3, i + 4)) or not (other := changed(word, rng)):
            continue
        taken.add((e["id"], i))
        rows.append({"id": e["id"], "spot": i, "page": e["page"], "page_end": e["page_end"], "heading": e["heading"],
                     "before": " ".join(text[max(i - 5, 0):i]), "reading": text[i], "copies": other,
                     "after": " ".join(text[i + 1:i + 6]), "kind": "control"})
    rows.sort(key=lambda q: (q["page"], q["id"], q["spot"]))
    LOOK.mkdir(exist_ok=True)
    old = len(list(LOOK.glob("q*.tsv")))
    size = -(-len(rows) // files)
    with (LOOK / "key.jsonl").open("a", encoding="utf-8") as key:
        for f in range(files):
            name, lines = f"{old + f + 1:02d}", ["number\tpages\theading\tbefore\tA\tB\tafter"]
            for n, q in enumerate(rows[f * size:(f + 1) * size], 1):
                # Without vowel marks: they would give the reading away.
                mine, theirs = (" ".join(bare(w) for w in words_of(x)) or "—" for x in (q["reading"], q["copies"]))
                a = rng.choice(["reading", "copies"])
                pages = str(q["page"]) if q["page"] == q["page_end"] else f"{q['page']}-{q['page_end']}"
                lines.append("\t".join([str(n), pages, q["heading"], q["before"],
                                        *((mine, theirs) if a == "reading" else (theirs, mine)), q["after"]]))
                key.write(json.dumps({"file": name, "n": n, "A": a, **q}, ensure_ascii=False) + "\n")
            (LOOK / f"q{name}.tsv").write_text("\n".join(lines) + "\n", encoding="utf-8")
            print(f"q{name}.tsv: {len(lines) - 1} questions, pages {lines[1].split(chr(9))[1]} to {lines[-1].split(chr(9))[1]}")


def make_split(files: int) -> None:
    """Places where all three sources differ: the reader copies what is printed."""
    rows = splits(load())
    LOOK.mkdir(exist_ok=True)
    size = -(-len(rows) // files)
    for f in range(files):
        lines = ["number\tpages\theading\tbefore\tafter"]
        for n, q in enumerate(rows[f * size:(f + 1) * size], f * size + 1):
            pages = str(q["page"]) if q["page"] == q["page_end"] else f"{q['page']}-{q['page_end']}"
            lines.append("\t".join([str(n), pages, q["heading"], q["before"] or "(start of the entry)",
                                    q["after"] or "(end of the entry)"]))
        (LOOK / f"s{f + 1}.tsv").write_text("\n".join(lines) + "\n", encoding="utf-8")
        print(f"s{f + 1}.tsv: {len(lines) - 1} places")
    (LOOK / "keysplit.jsonl").write_text("".join(
        json.dumps({"n": n, **q}, ensure_ascii=False) + "\n" for n, q in enumerate(rows, 1)), encoding="utf-8")


def merge() -> None:
    total, out = Counter(), []
    answers = {}
    for file in LOOK.glob("a*.tsv"):
        for line in file.read_text(encoding="utf-8").splitlines():
            cells = line.split("\t")
            if cells[0].strip().isdigit():
                answers[file.stem[1:], int(cells[0])] = (cells[1].strip(), cells[2].strip() if len(cells) > 2 else "")
    for q in map(json.loads, (LOOK / "key.jsonl").read_text(encoding="utf-8").splitlines()):
        letter, text = answers.get((q["file"], q["n"]), ("", ""))
        if not letter:
            total[f"{q['kind']}: no answer yet"] += 1
            continue
        other = {"reading": "copies", "copies": "reading"}
        said = q["A"] if letter == "A" else other[q["A"]] if letter == "B" else "other"
        total[f"{q['kind']}: {said}"] += 1
        if q["kind"] == "control":
            if said != "reading":
                print("CONTROL MISSED", q["page"], q["before"], "[", q["reading"], "/", q["copies"], "]", letter, text)
            continue
        out.append({"id": q["id"], "spot": q["spot"], "print": said, "text": text, "was": q["reading"]})
        if said != "reading":
            print(f"{q['id']} spot {q['spot']}: {q['before']} [{q['reading'] or '—'} / {q['copies'] or '—'}] {q['after']}  -> {said} {text}")
    copied = {}
    for file in LOOK.glob("t*.tsv"):
        for line in file.read_text(encoding="utf-8").splitlines():
            cells = line.split("\t")
            if cells[0].strip().isdigit():
                copied[int(cells[0])] = cells[1].strip() if len(cells) > 1 else ""
    if copied:
        for q in map(json.loads, (LOOK / "keysplit.jsonl").read_text(encoding="utf-8").splitlines()):
            if q["n"] not in copied:
                total["split: no answer yet"] += 1
                continue
            text = copied[q["n"]].strip("—")
            same = "".join(bare(w) for w in words_of(text)) == "".join(bare(w) for w in words_of(q["reading"]))
            total["split: reading" if same else "split: other"] += 1
            out.append({"id": q["id"], "spot": q["spot"], "print": "reading" if same else "other", "text": text, "was": q["reading"]})
            if not same:
                print(f"{q['id']} spot {q['spot']}: {q['before']} [{q['reading'] or '—'}] {q['after']}  -> {text or '—'}")
    if (file := LOOK / "settled.tsv").exists():
        settled = {tuple(line.split("\t")[:2]) for line in file.read_text(encoding="utf-8").splitlines()}
        for answer in out:
            if (answer["id"], str(answer["spot"])) in settled:
                answer["print"] = "reading"
                total["settled by a third look, for the reading"] += 1
    (CACHE / "second-look.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in out), encoding="utf-8")
    print(dict(total))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("what", choices=["make", "make-split", "merge"])
    ap.add_argument("--from", dest="first", type=int, default=29)
    ap.add_argument("--to", dest="last", type=int, default=314)
    ap.add_argument("--files", type=int, default=6)
    args = ap.parse_args()
    if args.what == "make":
        make(args.first, args.last, args.files)
    elif args.what == "make-split":
        make_split(args.files)
    else:
        merge()
