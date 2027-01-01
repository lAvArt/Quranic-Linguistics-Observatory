# -*- coding: utf-8 -*-
"""
Second look at the scan of المعجم المفهرس for the rows that do not fit the Quran: the cited
verse does not hold the row's words, no reference was read, or no word of the verse matches.

`make` writes question files for a fresh reader: page, heading and the row's words, nothing
about what the first reader wrote for the numbers or what is suspected. One question in six
is a control: a sound row, whose numbers are known, so a careless reader shows. `merge`
compares the answers with the first reading and with the Quran and writes second-look.jsonl.

All files are in .lexicon-cache/concordance-look/ (book text: never in the repository):
  qNN.tsv   id, page, heading, words of the row
  key.jsonl what was read the first time; the reader must not see it
  aNN.tsv   id, words, ayah, place, surah name, surah number, as printed; `?` = not legible,
            `=` in front of a surah name carried down by », `-` = nothing printed

Usage:
    python -X utf8 tools/lexicon/second_look_concordance.py make --files 12
    python -X utf8 tools/lexicon/second_look_concordance.py merge
"""

from __future__ import annotations

import argparse
import json
import random
import re
import sys
from collections import Counter
from pathlib import Path

CACHE = Path(__file__).resolve().parents[2] / ".lexicon-cache"
LOOK = CACHE / "concordance-look"
DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")
DIAC = re.compile(r"[\u0610-\u061a\u064b-\u065f\u0670\u0640]")


def load(name: str) -> list[dict]:
    return [json.loads(l) for l in (CACHE / name).open(encoding="utf-8") if l.strip()]


def num(s) -> str:
    return re.sub(r"\D", "", str(s or "").translate(DIGITS))


def bare(s: str) -> list[str]:
    return re.sub(r"[^\u0621-\u064a ]", " ", DIAC.sub("", s or "")).split()


def make(files: int) -> None:
    rows = {(r["page"], r["i"]): r for r in load("fable-rows.jsonl")}
    final = {(r["page"], r["i"]): r for r in load("concordance-final.jsonl")}
    bad = {(r["page"], r["i"]) for r in load("concordance-ref-issues.jsonl")}
    bad |= {k for k, r in final.items() if r["how"] is None}
    rng = random.Random(7)
    pages = sorted({p for p, _ in bad})
    sound = [k for k, r in final.items() if r["how"] == "letters" and k not in bad and k[0] in set(pages)
             and len(rows[k]["fragment"].split()) >= 4 and num(rows[k]["ayah"])]
    controls = set(rng.sample(sound, len(bad) // 5))
    asked = sorted(bad | controls)
    LOOK.mkdir(exist_ok=True)
    with (LOOK / "key.jsonl").open("w", encoding="utf-8") as f:
        for n, k in enumerate(asked, 1):
            f.write(json.dumps({"id": n, "control": k in controls, **rows[k],
                                "verse": final.get(k, {}).get("verse")}, ensure_ascii=False) + "\n")
    # whole pages to one reader: a page costs five pictures
    by_page: dict[int, list[int]] = {}
    for n, k in enumerate(asked, 1):
        by_page.setdefault(k[0], []).append(n)
    order = sorted(by_page)
    size = -(-len(order) // files)
    for j in range(0, len(order), size):
        with (LOOK / f"q{j // size + 1:02d}.tsv").open("w", encoding="utf-8") as f:
            f.write("id\tpage\theading\twords\n")
            for p in order[j:j + size]:
                for n in by_page[p]:
                    r = rows[asked[n - 1]]
                    f.write(f"{n}\t{p}\t{r['headword']}\t{r['fragment']}\n")
    print(f"{len(bad)} doubtful rows, {len(controls)} controls, {len(order)} pages, {-(-len(order) // size)} files")


def merge() -> None:
    sys.path.insert(0, str(Path(__file__).parent))
    key = {r["id"]: r for r in map(json.loads, (LOOK / "key.jsonl").open(encoding="utf-8"))}
    got = {}
    for f in sorted(LOOK.glob("a[0-9]*.tsv")):
        for line in f.read_text(encoding="utf-8").splitlines():
            c = [x.strip() for x in line.split("\t")]
            if len(c) >= 6 and c[0].isdigit():
                got[int(c[0])] = c[1:6]
    tally, out = Counter(), []
    for n, k in key.items():
        if n not in got:
            tally["no answer"] += 1
            continue
        words, ayah, place, surah, sno = got[n]
        same_ref = num(ayah) == num(k["ayah"]) and (num(sno) == num(k["surah_no"]) or not num(sno))
        same_words = bare(words) == bare(k["fragment"])
        kind = "control" if k["control"] else "doubt"
        tally[f"{kind}: " + ("number as first read" if same_ref else "number differs") +
              ("" if same_words else ", words differ")] += 1
        out.append({"id": n, "control": k["control"], "page": k["page"], "i": k["i"], "same_ref": same_ref,
                    "same_words": same_words, "first": [k["fragment"], k["ayah"], k["place"], k["surah"], k["surah_no"]],
                    "second": got[n]})
    with (LOOK / "second-look.jsonl").open("w", encoding="utf-8") as f:
        f.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r in out)
    for k, v in sorted(tally.items()):
        print(v, k)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="do", required=True)
    m = sub.add_parser("make")
    m.add_argument("--files", type=int, default=12)
    sub.add_parser("merge")
    a = ap.parse_args()
    make(a.files) if a.do == "make" else merge()
