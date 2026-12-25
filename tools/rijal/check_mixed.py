# -*- coding: utf-8 -*-
"""
Look for people of persons.jsonl in whom several men are mixed: the entries whose
fathers contradict those of most of his other entries.

An entry contradicts another if both name a father, neither line fits into the
other, and the first two names differ. That is a suspicion, not a verdict: books
also skip fathers (أحمد بن حنبل) or give a man two of them.

Usage:
    python -X utf8 tools/rijal/check_mixed.py [--show N]
"""

from __future__ import annotations

import json
import random
import sys
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from join_people import D, against, load, both_names, names_of  # noqa: E402
from split_works import ALL  # noqa: E402


def chains(book: str) -> list[tuple[str, tuple[str, ...], str]]:
    out = []
    for l in (D / f"works/{book}.jsonl").open(encoding="utf-8"):
        r = json.loads(l)
        if not r.get("kind") and r["name"]:
            out.append((r["id"], names_of(r["name"], r["header"], both_names(r))[0], r["name"][:70]))
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    line, name = {}, {}
    with ProcessPoolExecutor(8) as ex:
        for got in ex.map(chains, [b for b in ALL if (D / f"works/{b}.jsonl").exists()]):
            for i, c, n in got:
                line[i], name[i] = c, n
    many, bad, how = 0, [], defaultdict(Counter)
    for p in load("persons.jsonl"):
        es = [(e[0], e[1], line[e[0]]) for e in p["entries"] if len(line.get(e[0], ())) > 1]
        if len(es) < 2:
            continue
        many += 1
        votes = {i: sum(against(c, d) for j, _, d in es if j != i) for i, _, c in es}
        odd = [(i, h) for i, h, _ in es if votes[i] * 2 > len(es) - 1 or len(es) == 2 and votes[i]]
        for i, h, _ in es:
            how[h][votes[i] * 2 > len(es) - 1] += 1
        if odd:
            bad.append((p, odd))
    print(f"people with a father named in two entries or more {many:,}; with entries that contradict most of the others {len(bad):,} ({100 * len(bad) / many:.1f}%)")
    for h, c in how.items():
        print(f"  entries placed by {h}: {c[True]:,} of {c.total():,} contradict ({100 * c[True] / c.total():.2f}%)")
    if "--show" in sys.argv:
        random.seed(11)
        for p, odd in random.sample(bad, min(len(bad), int(sys.argv[-1]))):
            print("\n", p["id"], " ".join(p["chain"]), "|", len(p["entries"]), "entries, contradicting:")
            for i, h in odd[:4]:
                print("     x", h, i, name[i])
            for e in [e for e in p["entries"] if e[0] not in dict(odd)][:3]:
                print("      ", e[1], e[0], name.get(e[0]))


if __name__ == "__main__":
    main()
