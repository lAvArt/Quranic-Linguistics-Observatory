# -*- coding: utf-8 -*-
"""
Compare the two readings of Jabal ب to ش: the born-digital vol. 1 (jabal/) and volumes 1-2 of
the scanned set (jabalscan/), read independently. Where both give the same core meaning, the
text is sure; where not, either a reader slipped or the author changed it between editions.

`--late` compares the two independent readings of volumes 3-4 (ص to أوي), which exist only as
a scan: there a difference is always a reader's slip. Writes jabalscan/readings.jsonl.

Spelling is set aside (vowels, hamza seats, final ى, punctuation). Writes
.lexicon-cache/jabal/editions.jsonl (book text: never in the repository), one line per root.

Usage:
    python -X utf8 tools/lexicon/compare_jabal_editions.py [--show 20] [--late]
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

CACHE = Path(__file__).resolve().parents[2] / ".lexicon-cache"
LAST_SCAN_PAGE = 1180  # volumes 1-2
DIAC = re.compile(r"[\u0610-\u061a\u064b-\u065f\u0670\u0640]")


def words(text: str | None) -> list[str]:
    t = DIAC.sub("", text or "")
    t = re.sub("[أإآٱ]", "ا", t).replace("ى", "ي").replace("ؤ", "و").replace("ئ", "ي")
    return re.findall(r"[ء-ي]+", t)


def key(header: str) -> str:
    return " ".join(sorted(words(header)))


def likeness(a: list[str], b: list[str]) -> float:
    return SequenceMatcher(None, a, b, autojunk=False).ratio() if a or b else 1.0


def scan(folder: str = "extracted", late: bool = False) -> list[dict]:
    out = []
    for f in sorted((CACHE / "jabalscan" / folder).glob("p*.jsonl")):
        if (int(f.stem[1:]) > LAST_SCAN_PAGE) == late:
            out += [json.loads(l) for l in f.read_text(encoding="utf-8").splitlines() if l.strip()]
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--show", type=int, default=15)
    ap.add_argument("--late", action="store_true")
    a = ap.parse_args()
    from check_jabal_reading import load_entries

    first: dict[str, list[dict]] = {}
    for e in scan("extracted", True) if a.late else [e for _, e in load_entries()]:
        first.setdefault(key(e["header"]), []).append(e)
    second = scan("extracted2", True) if a.late else scan()
    have = Counter(key(e["header"]) for e in second)
    marks = [r for r in csv.DictReader((CACHE / "jabalscan" / "bookmarks.tsv").open(encoding="utf-8"), delimiter="\t")
             if (int(r["page"]) > LAST_SCAN_PAGE) == a.late and r["bab"] != "None"]
    unread = [m for m in marks if not have[key(m["header"])]]

    out, tally = [], Counter()
    for e in second:
        twins = first.get(key(e["header"])) or []
        row = {"header": e["header"], "scan_page": e["page"], "scan": e.get("core_meaning"), "missing": bool(e.get("missing"))}
        if not twins:
            tally["only in the second"] += 1
            out.append({**row, "state": "scan only"})
            continue
        t = max(twins, key=lambda x: likeness(words(x.get("core_meaning")), words(e.get("core_meaning"))))
        w1, w2 = words(t.get("core_meaning")), words(e.get("core_meaning"))
        like = likeness(w1, w2)
        short, long = sorted((w1, w2), key=len)
        state = ("same" if w1 == w2 else "one goes on" if short and long[:len(short)] == short else
                 "nearly" if like >= 0.85 else "differs")
        tally[state] += 1
        out.append({**row, "page": t["page"], "print": t.get("core_meaning"), "state": state, "like": round(like, 2)})
    seen = {key(e["header"]) for e in second}
    rest = [e for k, es in first.items() if k not in seen for e in es]
    with (CACHE / ("jabalscan/readings.jsonl" if a.late else "jabal/editions.jsonl")).open("w", encoding="utf-8", newline="\n") as f:
        f.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r in out)
    print(f"{len(second)} entries in the second reading; " + ", ".join(f"{k} {v}" for k, v in tally.most_common()))
    print(f"bookmarks without an entry {len(unread)}: {[m['header'] for m in unread[:12]]}")
    print(f"only in the first: {len(rest)}: {[e['header'] for e in rest[:12]]}")
    for state in ("nearly", "differs", "scan only"):
        some = [r for r in out if r["state"] == state]
        for r in some[:: max(1, len(some) // max(a.show, 1))][: a.show]:
            print(f"-- {state} {r['header']} scan p{r['scan_page']}\n   first:  {r.get('print')}\n   second: {r['scan']}")


if __name__ == "__main__":
    main()
