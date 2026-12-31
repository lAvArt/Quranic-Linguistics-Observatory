# -*- coding: utf-8 -*-
"""
Settle uncertain links by the company people keep.

link_works.py leaves an entry `weak` or ambiguous when its name is short and
there is no year to compare. Tarikh al-Islam and al-Jarh wa-l-Ta'dil also list
teachers and students. If the entry's list shares names with the list of one
candidate (Tahdhib al-Kamal, Siyar), and not with his namesakes', that is him.

A shared name counts by its rarity: half the book heard from Shu'ba, few from
"ثعلبة بن مسلم". The threshold comes from links already settled by death year:
there the candidate whose year fits is right and the namesakes whose years
clash are wrong, and the shared names never saw either.

Output: .rijal-sources/derived/links-company.jsonl
        {id, person, grade: "company", shared, lead, was}

Usage:
    python -X utf8 tools/rijal/link_by_company.py
"""

from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import link_works as lw  # noqa: E402
from company import SIDES, Company, backbone_lists, listed, siyar_facts  # noqa: E402
from resolve_tahdhib_links import entry_person  # noqa: E402

D = lw.D
MIN_SHARED, MIN_LEAD = 9.0, 4.0
_C: Company | None = None


def init() -> None:
    global _C
    lw.init()
    tk = {r["id"]: r for r in lw.load("tahdhib-kamal.jsonl")}
    _C = Company(backbone_lists([p for p, _ in lw._B], tk, siyar_facts()))


def work(job: tuple[str, int, int]) -> tuple[str, list[dict], list[tuple], Counter]:
    name, k, of = job
    recs = lw.load(f"works/{name}.jsonl")[k::of]
    solid = {l["id"]: l for l in lw.load("links-works.jsonl")}
    out, test, st = [], [], Counter()
    for r in recs:
        r["_years"] = lw.years(r["deaths"])
        e = entry_person(r)
        if not e["chain"] or not (r.get("teachers") or r.get("students")):
            st["no lists"] += 1
            continue
        c = []
        for i in lw.pool(e):
            p, q = lw._B[i]
            if p["female"] == r["female"] and (s := lw.score(e, q)) >= 2:
                c.append((s, p))
        if not c:
            st["nobody of that name"] += 1
            continue
        g = solid.get(r["id"], {}).get("grade")
        mine = {s: listed(r, s) for s in SIDES}
        got = [(_C.shared(mine, p["person"]), lw.dates_fit(r, p), lw.layer_clash(r, p), s, p) for s, p in c]
        if g == "dated":
            # names alone decide here, so the years can judge the result
            got.sort(key=lambda x: -x[0][0])
            top = got[0]
            second = got[1][0][0] if len(got) > 1 else 0.0
            test.append((top[0][0], top[0][0] - second, top[1]))
            continue
        if g == "name":
            continue
        ok = sorted((x for x in got if x[1] is not False and not x[2]), key=lambda x: -x[0][0])
        if not ok:
            st["dates clash"] += 1
            continue
        lead = ok[0][0][0] - (ok[1][0][0] if len(ok) > 1 else 0.0)
        if ok[0][0][0] >= MIN_SHARED and lead >= MIN_LEAD:
            st["settled, was " + (g or "unlinked")] += 1
            same = solid.get(r["id"], {}).get("person") == ok[0][4]["person"]
            if g:
                st["  same person as the weak link" if same else "  another person than the weak link"] += 1
            out.append({"id": r["id"], "person": ok[0][4]["person"], "grade": "company", "shared": ok[0][0][1],
                        "score": round(ok[0][0][0], 1), "lead": round(lead, 1), "was": g,
                        "agrees_with_weak": same if g else None})
        else:
            st["still " + (g or "unlinked")] += 1
    return name, out, test, st


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    jobs = [(w, k, 4) for w in ("tarikhislam", "jarh") for k in range(4)]
    links, tests, stats = [], defaultdict(list), defaultdict(Counter)
    with Pool(8, initializer=init) as pool:
        for name, out, test, st in pool.imap_unordered(work, jobs):
            links += out
            tests[name] += test
            stats[name] += st
    for name in stats:
        print(name, dict(stats[name]))
    t = [x for v in tests.values() for x in v]
    print("Test on entries dated by both sides (shared names choose, death years judge):")
    for lo, hi in ((0, 3), (3, 6), (6, 9), (9, 14), (14, 25), (25, 999)):
        for l0, l1 in ((0, 4), (4, 999)):
            b = [x[2] for x in t if lo <= x[0] < hi and l0 <= x[1] < l1 and x[2] is not None]
            if b:
                print(f"  shared {lo:>2}-{hi:<3} lead {'<4 ' if l1 == 4 else '4+ '}: {sum(b):,}/{len(b):,} right "
                      f"({100 * sum(b) / len(b):.1f}%)")
    # one person, one entry per work
    best: dict[tuple[str, str], dict] = {}
    for l in links:
        k = (l["id"].split("-")[0], l["person"])
        if k not in best or l["score"] > best[k]["score"]:
            best[k] = l
    taken = {(l["id"].split("-")[0], l["person"]) for l in lw.load("links-works.jsonl") if l["grade"] != "weak"}
    keep = [l for k, l in best.items() if k not in taken]
    print(f"settled {len(links):,}; dropped as a second entry for the same person {len(links) - len(keep):,}; "
          f"kept {len(keep):,}")
    with (D / "links-company.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for l in sorted(keep, key=lambda l: l["id"]):
            fh.write(json.dumps(l, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
