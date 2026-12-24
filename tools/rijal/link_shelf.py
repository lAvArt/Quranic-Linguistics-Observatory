# -*- coding: utf-8 -*-
"""
Link the entries of the SHELF books (split_works.py) to the backbone, with the
matcher of link_works.py and two kinds of evidence it does not have:

period   what years a book covers. A man in a book on the ninth century is not
         his namesake of the third.
order    al-Kashif, al-Tadhhib, Mughultay's Ikmal and Tahdhib al-Tahdhib keep
         the order of Tahdhib al-Kamal. An entry the names leave open is
         settled when, of the people who fit, exactly one stands between the
         neighbours already linked; a name too short for the matcher ("نافع
         عن مولاته") counts here if it runs in one line with the person's.
         Tested with the death years held back: the choice is made by name and
         position, then the years say whether it was right.

Grades: dated, name, weak as in link_works.py; order = settled by position (B).

Output: .rijal-sources/derived/links-shelf.jsonl {id, person, grade, score, margin}

Usage:
    python -X utf8 tools/rijal/link_shelf.py      # after link_works.py
"""

from __future__ import annotations

import json
import sys
from bisect import bisect_left
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import link_works as lw  # noqa: E402
from resolve_tahdhib_links import entry_person, is_subsequence  # noqa: E402
from split_works import SHELF  # noqa: E402

D = lw.D
COMPANIONS = {"baghawi", "ibnmanda", "abunuaym_sahaba"}
# Only the narrators of the six books: the candidates are Tahdhib al-Kamal's.
IN_TK = {"kashif", "tadhhib", "mughultay", "rijalbukhari", "rijalmuslim", "tahdhib"}
ORDERED = ["tahdhib", "kashif", "tadhhib", "mughultay"]
# Death years a book can hold, with room to spare; the rest runs to its author.
PERIOD = {
    "ijli": (0, 265), "uqayli": (0, 325), "ibnhibban_thiqat": (0, 360), "ibnhibban_majruhin": (0, 360),
    "ibnadi": (0, 370), "khalifa": (0, 245), "irshad": (0, 450), "misr": (0, 350), "isbahan_shaykh": (0, 372),
    "andalus": (150, 405), "jurjan": (0, 430), "isbahan": (0, 432), "sila": (350, 580), "dubaythi": (540, 640),
    "irbil": (480, 640), "naysabur": (400, 645), "ibnnajjar": (300, 645), "takmilasila": (150, 660), "halab": (0, 662),
    "hanabila": (200, 530), "dhaylhanabila": (455, 800), "madarik": (150, 545), "dibaj": (150, 800),
    "shaficiyya": (200, 775), "hanafiyya": (100, 778), "tajil": (0, 300), "taqyid": (200, 632), "dhayltaqyid": (400, 835),
    "mundhiri": (578, 645), "dhahabi_shuyukh": (670, 750), "durar": (690, 860), "daw": (795, 910),
    "badrtalic": (690, 1260), "rijalbukhari": (0, 262), "rijalmuslim": (0, 265), "takmil": (0, 330),
    "ibnqutlubugha": (0, 700), "hilya": (0, 432),
}

_TK_POS: dict[str, int] = {}


def init() -> None:
    lw.init()


def allowed(work: str, p: dict) -> bool:
    if work in IN_TK and not p["tk"]:
        return False
    lo, hi = PERIOD.get(work, (0, 2000))
    if p["years"]:
        return any(lo - 5 <= y <= hi + 5 for y in p["years"])
    return lo < 330  # undated people are nearly all narrators of the first three centuries


def fits(work: str, r: dict, e: dict) -> list[tuple[float, int]]:
    c = [x for x in lw.candidates(r, e, work in COMPANIONS) if allowed(work, lw._B[x[1]][0])]
    return [x for x in c if not lw.layer_clash(r, lw._B[x[1]][0])]


def in_line(e: dict, r: dict) -> list[tuple[str, bool | None]]:
    """Everyone whose line of names does not contradict this one, with what the
    death years say about each."""
    a, out = e["chain"], []
    for i in lw.pool(e) if len(a) > 1 else lw._IDX.get(a[0], []):
        p, q = lw._B[i]
        b = q["chain"]
        if p["tk"] and p["female"] == r["female"] and is_subsequence(*sorted((a, b), key=len)) and a[:1] == b[:1]:
            if len(a) < 2 or len(b) < 2 or a[1] == b[1]:
                out.append((p["person"], lw.dates_fit(r, p)))
    return out


def run(job: tuple[str, int]) -> tuple[str, int, list[dict], Counter, Counter]:
    work, k = job
    st: Counter = Counter()
    bands: Counter = Counter()
    out = []
    for r in lw.load(f"works/{work}.jsonl")[k * lw.PART:(k + 1) * lw.PART]:
        if r.get("kind"):
            continue
        st["people"] += 1
        r["_years"] = lw.years(r["deaths"])
        e = entry_person(r)
        if not e["chain"]:
            st["no name line"] += 1
            continue
        n = fits(work, r, e)
        line = in_line(e, r) if work in ORDERED else None
        if not n:
            if line:
                out.append({"id": r["id"], "fit": [], "line": line})
            else:
                st["not in backbone"] += 1
            continue
        if lw.lead(n) >= 1 and (v := lw.dates_fit(r, lw._B[n[0][1]][0])) is not None:
            bands["3.5-5" if n[0][0] < 5 else "5-8" if n[0][0] < 8 else "8+", v] += 1
        d = sorted(((s + 2.5 * bool(v), i) for s, i in n if (v := lw.dates_fit(r, lw._B[i][0])) is not False), reverse=True)
        if not d:
            if line:
                out.append({"id": r["id"], "fit": [], "line": line})
            st["dates clash"] += 1
            continue
        rec = {"id": r["id"]}
        if work in ORDERED:
            rec["line"] = line
            rec["fit"] = [lw._B[i][0]["person"] for s, i in d if s >= d[0][0] - 2.5]
        p = lw._B[d[0][1]][0]
        dated = bool(lw.dates_fit(r, p))
        base = d[0][0] - 2.5 * dated
        if lw.lead(d) >= 1:
            rec |= {"person": p["person"], "grade": "dated" if dated else "name" if base >= 8 else "weak",
                    "score": round(base, 1), "margin": round(lw.lead(d), 1)}
        elif work not in ORDERED:
            st["ambiguous"] += 1
            continue
        out.append(rec)
    return work, k, out, st, bands


def by_order(recs: list[dict], pos: dict[str, int], st: Counter) -> None:
    """Settle by position what the names leave open or weak."""
    # neighbours: the longest run of solid links that keeps Tahdhib's order
    solid = [(i, pos[r["person"]]) for i, r in enumerate(recs) if r.get("grade") in ("dated", "name", "order")]
    tails: list[int] = []
    at: list[int] = []
    prev = [-1] * len(solid)
    for k, (_, p) in enumerate(solid):
        j = bisect_left(tails, p)
        if j == len(tails):
            tails.append(p)
            at.append(k)
        else:
            tails[j], at[j] = p, k
        prev[k] = at[j - 1] if j else -1
    run_, k = [], at[-1] if at else -1
    while k >= 0:
        run_.append(solid[k])
        k = prev[k]
    run_.reverse()
    idx = [i for i, _ in run_]
    st["solid"], st["solid in order"] = len(solid), len(run_)

    def window(i: int) -> tuple[int, int]:
        j = bisect_left(idx, i)
        lo = run_[j - 1][1] if j else -1
        if j < len(idx) and idx[j] == i:
            j += 1
        return lo, run_[j][1] if j < len(run_) else 10**9

    for i, r in enumerate(recs):
        lo, hi = window(i)
        if hi - lo > 60:
            continue
        near = [(p, v) for p, v in r["line"] if lo < pos[p] < hi]
        if any(v is not None for _, v in r["line"]) and len(near) == 1 and near[0][1] is not None:
            st["test"] += 1
            st["test right"] += near[0][1]
        if r.get("grade") in ("dated", "name", "order"):
            continue
        got = [p for p in r["fit"] if lo < pos[p] < hi] or [p for p, v in near if v is not False]
        if len(got) == 1:
            r.update(person=got[0], grade="order", score=r.get("score", 0), margin=r.get("margin", 0))


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    works = ["tahdhib", *SHELF]
    size = {w: sum(1 for _ in (D / f"works/{w}.jsonl").open(encoding="utf-8")) for w in works}
    jobs = sorted(((w, k) for w in works for k in range((size[w] + lw.PART - 1) // lw.PART)), key=lambda j: -size[j[0]])
    parts: dict[str, dict[int, list[dict]]] = defaultdict(dict)
    stats: dict[str, Counter] = defaultdict(Counter)
    bands: Counter = Counter()
    with Pool(8, initializer=init) as procs:
        for w, k, out, st, b in procs.imap_unordered(run, jobs):
            parts[w][k] = out
            stats[w] += st
            bands += b
    pos = {r["id"]: i for i, r in enumerate(lw.load("tahdhib-kamal.jsonl"))}
    links = []
    for w in works:
        recs, st = [r for k in sorted(parts[w]) for r in parts[w][k]], stats[w]
        if w in ORDERED:
            for turn in range(3):  # each round's links narrow the windows of the next
                st["test"] = st["test right"] = 0
                by_order(recs, pos, st)
                print(f"    round {turn + 1}: {st['solid']:,} neighbours, tested on {st['test']:,}, "
                      f"{100 * st['test right'] / max(st['test'], 1):.1f}% agree")
            st["still open"] = sum("person" not in r for r in recs)
            recs = [r for r in recs if "person" in r]
            print(f"  {w}: {st['solid in order']:,} of {st['solid']:,} solid links keep the order; name and position "
                  f"alone, tested on {st['test']:,} entries with years on both sides: {100 * st['test right'] / max(st['test'], 1):.1f}% agree")
        if w == "tahdhib":  # link_works.py has it; only what order adds is new
            recs = [r for r in recs if r["grade"] == "order"]
        recs = lw.one_each(recs, st)
        g = Counter(r["grade"] for r in recs)
        links += [{k: r[k] for k in ("id", "person", "grade", "score", "margin")} for r in recs]
        print(f"{w:18} {st['people']:6,}: " + ", ".join(f"{k} {g[k]:,}" for k in ("dated", "name", "order", "weak") if g[k])
              + " | " + ", ".join(f"{k} {st[k]:,}" for k in ("still open", "ambiguous", "dates clash", "not in backbone",
                                                             "second entry for the same person") if st[k]))
    with (D / "links-shelf.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for l in links:
            fh.write(json.dumps(l, ensure_ascii=False) + "\n")
    print(f"links {len(links):,}", dict(Counter(l["grade"] for l in links)))
    for k in ("3.5-5", "5-8", "8+"):
        t = bands[k, True] + bands[k, False]
        print(f"  names alone, score {k}: {bands[k, True]:,}/{t:,} agree with the death year ({100 * bands[k, True] / max(t, 1):.1f}%)")


if __name__ == "__main__":
    main()
