# -*- coding: utf-8 -*-
"""
Score the reading model's answers on the open pairs (PAIRS_SPEC.md) by the hidden
controls, and count what it decided. `--save` puts the answers into
pairs/answers.jsonl {a, b, v, why, reader, kind, answer?}, which join_people.py reads;
answers saved earlier stay, so the batches can be made anew afterwards.

Usage:
    python -X utf8 tools/rijal/score_pairs.py [--show N | --save]
"""

from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

PAIRS = Path(__file__).resolve().parents[2] / ".rijal-sources" / "derived" / "pairs"


def answers() -> list[dict]:
    """Every answered pair: {batch, k, kind, a, b, v, why, reader, answer?}"""
    key = defaultdict(dict)
    for f in PAIRS.glob("key*.jsonl"):
        for l in f.open(encoding="utf-8"):
            r = json.loads(l)
            key[r["batch"]][r["k"]] = r
    out = []
    for f in sorted((PAIRS / "extracted").glob("[pcnqrstuvwxyz]*.jsonl")):
        reader = None
        for l in f.read_text(encoding="utf-8").splitlines():
            try:
                r = json.loads(l)
            except json.JSONDecodeError:
                continue
            if "reader" in r and "k" not in r:
                reader = r["reader"]
            elif r.get("k") in key[f.stem] and r.get("v") in ("same", "different", "unsure"):
                out.append({**key[f.stem][r["k"]], "v": r["v"], "why": r.get("why"), "reader": reader})
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    rows = answers()
    c = Counter((r["reader"], r["kind"] + (": " + r["answer"] if "answer" in r else ""), r["v"]) for r in rows)
    for k in sorted({x[:2] for x in c}, key=str):
        n = {v: c[(*k, v)] for v in ("same", "different", "unsure")}
        print(f"{str(k[0]):6} {k[1]:20} {sum(n.values()):6,}  " + "  ".join(f"{v} {x:,} ({100 * x / sum(n.values()):.1f}%)" for v, x in n.items()))
    if "--save" in sys.argv:
        f = PAIRS / "answers.jsonl"
        kept = {(r["a"], r["b"]): r for r in map(json.loads, f.open(encoding="utf-8"))} if f.exists() else {}
        kept.update({(r["a"], r["b"]): {k: r[k] for k in ("a", "b", "v", "why", "reader", "kind", "answer") if k in r} for r in rows})
        with f.open("w", encoding="utf-8", newline="\n") as fh:
            fh.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r in kept.values())
        print(f"{len(kept):,} answers kept")
    if "--show" in sys.argv:
        for r in [r for r in rows if r.get("answer") and r["v"] not in (r["answer"], "unsure")][: int(sys.argv[-1])]:
            print(r["batch"], r["k"], r["a"], r["b"], "truth", r["answer"], "| said", r["v"], r["why"])


if __name__ == "__main__":
    main()
