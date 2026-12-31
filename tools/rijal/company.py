# -*- coding: utf-8 -*-
"""
How much company do two entries share? Their teacher and student lists are
compared name by name, and a shared name counts by its rarity: half of all
narrators heard from Shu'ba, few from "ثعلبة بن مسلم".

Used by link_works.py (one person with an entry in both Tahdhib al-Kamal and
Siyar) and link_by_company.py (short-named entries of the other works).
"""

from __future__ import annotations

import json
import math
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from resolve_tahdhib_links import D, fold  # noqa: E402

SIDES = ("teachers", "students")
SKIP = {"ابيه", "اباه", "ابوه", "ابي", "النبي", "جده", "امه", "ابنه", "اخوه", "عمه", "طائفه", "جماعه", "غيرهم"}


def toks(name: str) -> tuple[str, ...]:
    """"ابن عباس" -> (بن, عباس), "أبي هريرة" -> (ابو, هريره)"""
    out = []
    for t in fold(name).split():
        t = {"ابن": "بن", "ابي": "ابو", "ابا": "ابو"}.get(t, t)
        out.append(t)
    return tuple(out)


def listed(r: dict, side: str) -> list[str]:
    return [n for it in r.get(side) or [] if (n := it.get("n_only") if "rel" in it else it["n"])]


def facts_listed(r: dict, side: str) -> list[str]:
    return [x["n"] for g in r.get(side) or [] for x in g["names"]]


def within(a: tuple, b: tuple) -> bool:
    it = iter(b)
    return all(x in it for x in a)


def siyar_facts() -> dict[str, dict]:
    facts = {}
    for f in sorted((D / "verified").glob("facts-b*.jsonl")):
        for l in f.read_text(encoding="utf-8").splitlines():
            if l.strip():
                r = json.loads(l)
                facts[r["id"]] = r
    return facts


class Company:
    """The lists of every person, each given as {side: names}."""

    def __init__(self, lists: dict[str, dict[str, list[str]]]) -> None:
        self.lists: dict[str, dict[str, list[tuple]]] = {}
        self.df: Counter = Counter()
        self.n = max(len(lists), 3)
        for pid, sides in lists.items():
            got = {s: sorted({t for x in sides.get(s, []) if (t := toks(x)) and " ".join(t) not in SKIP})
                   for s in SIDES}
            self.lists[pid] = got
            seen = set()
            for s in SIDES:
                for t in got[s]:
                    seen.add((s, t))
                    seen.update((s, t[i:i + k]) for i in range(len(t)) for k in (1, 2, 3))
            self.df.update(seen)

    def shared(self, mine: dict[str, list[str]], pid: str) -> tuple[float, list[str]]:
        total, names = 0.0, []
        for s in SIDES:
            theirs = self.lists[pid][s]
            for n in sorted({toks(x) for x in mine.get(s, [])}):
                if not n or " ".join(n) in SKIP:
                    continue
                hit = [m for m in theirs if (m[0] == n[0] or min(len(m), len(n)) < 3)
                       and within(min(n, m, key=len), max(n, m, key=len))]
                if hit:
                    m = min(hit, key=lambda m: abs(len(m) - len(n)))
                    short = min(n, m, key=len)
                    total += math.log(self.n / (1 + min(self.n - 2, self.df[s, short] or 1)))
                    names.append(" ".join(short))
        return total, names


def backbone_lists(people: list[dict], tk: dict[str, dict], facts: dict[str, dict]) -> dict:
    out = {}
    for p in people:
        out[p["person"]] = {s: (listed(tk[p["tk"]], s) if p["tk"] else [])
                            + (facts_listed(facts[p["siyar"]], s) if p["siyar"] in facts else []) for s in SIDES}
    return out
