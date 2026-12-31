# -*- coding: utf-8 -*-
"""
Birth years: every "ولد سنة ..." that split_works.py kept, brought to one year per person.

A book that writes only "سنة سبع وستين" leaves out the century; the man's death year
decides it (`century`). "سنة ثلاث أو أربع وخمسين" is read as 53, approximately. A year
that would make him die under 10 or over 114 is somebody else's. Where the books differ,
the year most of them give is taken, and the others stay beside it.

    from births import read, pick
    python -X utf8 tools/rijal/births.py     # test against births known from elsewhere
"""

from __future__ import annotations

import json
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from arabic_numbers import TEN, TENS, UNITS, _norm, parse_number  # noqa: E402
from split_works import ALL, SUPPORT  # noqa: E402

D = Path(__file__).resolve().parents[2] / ".rijal-sources" / "derived"
_U = "|".join(sorted(UNITS, key=len, reverse=True))
# "ثلاث أو أربع وخمسين وخمسمائة", "سبع- أو ثمان- وسبعين", "إحدى وقيل اثنتين وستين"
EITHER = re.compile(rf"سنه\s+(?:في\s+)?({_U})[\s،,-]*(?:او|وقيل|ويقال)\s+(?:سنه\s+)?(?:{_U})[\s،,-]*((?:و(?:{'|'.join(TENS)})|عشره?)(?:\s+(?:و\S*|مائه|مئه)){{0,3}})")
# the verb has to be about being born: not "ولد عمر" (his offspring)
SAID = re.compile(r"(?:مولد[هي]?ا?|ولدت?)\b(?!\s+(?:له|لي|لها)\b)")


def year(b: dict) -> tuple[int, bool] | None:
    """(year, approximately) of one stated birth; below 100 the century is not said."""
    said = _norm(b["said"])
    m = SAID.search(said)
    e = EITHER.search(said, m.start() if m else 0)
    if e:
        tail = e.group(2).split()
        for k in range(len(tail), 0, -1):
            v, _ = parse_number(e.group(1) + " " + " ".join(tail[:k]))
            if v is not None:
                return v, True
    if b.get("partial") or b.get("off_range") or re.search("نيف|بضع", b["words"]) or b["year"] < 1:
        return None
    if b["year"] < 10 and re.search(re.escape(b["words"]) + r"[\s،,-]*(?:او|وقيل|ويقال)\b", said):
        return None  # half a number whose other half was not found
    return b["year"], bool(b["approx"]) or "تقريبا" in said or "حدود" in said


def read(of: dict[str, str]) -> dict[str, list[tuple]]:
    """person -> [(work, entry, year, approximately)]"""
    out: dict[str, list[tuple]] = defaultdict(list)
    for w in ALL:
        if w in SUPPORT:
            continue
        with (D / "works" / f"{w}.jsonl").open(encoding="utf-8") as fh:
            for l in fh:
                r = json.loads(l)
                if not r.get("births") or r["id"] not in of:
                    continue
                for b in r["births"][:2]:
                    y = year(b)
                    if y:
                        out[of[r["id"]]].append((w, r["id"], *y))
    return out


def pick(given: list[tuple], died: list[int] | None) -> dict | None:
    """{year, approx, century, books, from, others}"""
    src: dict[int, list[tuple]] = defaultdict(list)
    for w, i, y, about in given:
        guessed = False
        if y < 100 and not (died and died[1] < 160):
            if not died:
                continue
            y, guessed = y + 100 * ((died[1] - y - 12) // 100), True
        if died and not 9 < died[1] - y < 115 or y < 1:
            continue
        src[y].append((w, i, about, guessed))
    if not src:
        return None
    books = lambda y: len({s[0] for s in src[y]})  # noqa: E731
    y = max(src, key=lambda y: (books(y), sum(books(z) for z in src if abs(z - y) == 1), -sum(s[2] for s in src[y]) / len(src[y]), not src[y][0][3], -y))
    return {"year": y, "approx": all(s[2] for s in src[y]), "century": all(s[3] for s in src[y]), "books": books(y),
            "from": list(dict.fromkeys(s[1] for s in src[y]))[:6], "others": sorted(z for z in src if z != y)}


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    people = [json.loads(l) for l in (D / "map-people.jsonl").open(encoding="utf-8")]
    at = {p["id"]: p for p in people}
    got = read({i: p["id"] for p in people for i in [p["id"], *p["also"], *(e[0] for e in p["entries"])]})
    here = {p: b for p, g in got.items() if (b := pick(g, at[p]["died"]))}
    print(f"people with a birth year from the books {len(here):,}, {sum(bool(at[p]['died']) for p in here):,} of them with a death year")
    refs = {"the backbone": {p["id"]: p["born"] for p in people if p["born"] and not p.get("born_from")}}
    refs["the reading model"] = {r["person"]: r["birth"]["year"] for r in map(json.loads, (D / "map-lives.jsonl").open(encoding="utf-8"))
                                 if r["birth"] and isinstance(r["birth"].get("year"), int) and r["reader"] != "siyar"}
    for name, ref in refs.items():
        c: dict[str, Counter] = defaultdict(Counter)
        off = []
        for p, y in ref.items():
            b = here.get(p)
            if not b:
                continue
            d = abs(b["year"] - y)
            for k in ("all", "approximately" if b["approx"] else "century from his death" if b["century"] else "stated in full",
                      "books differ" if b["others"] else f"{min(b['books'], 3)} book(s), nobody differs"):
                c[k]["same" if d == 0 else "within 2" if d <= 2 else "within 10" if d <= 10 else "further"] += 1
            if d > 2:
                off.append((p, y, b, at[p]["died"]))
        for k, v in sorted(c.items()):
            print(f"  against {name}, {k:32} {v.total():6,}  " + "  ".join(f"{x} {100 * v[x] / v.total():.1f}%" for x in ("same", "within 2", "within 10", "further")))
        for x in random.Random(4).sample(off, min(8, len(off))) if "--show" in sys.argv else []:
            print("    ", *x)


if __name__ == "__main__":
    main()
