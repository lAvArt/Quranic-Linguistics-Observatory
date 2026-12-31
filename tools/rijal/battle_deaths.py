# -*- coding: utf-8 -*-
"""
Death years for those whom the books only call killed on a known day: "قتل يوم أحد
شهيدا", "استشهد باليمامة", "مات في طاعون عمواس". The words are the book's; the year of
the event is common knowledge entered here by hand, so the date is tier B and carries
the name of the event.

    from battle_deaths import read, pick
    python -X utf8 tools/rijal/battle_deaths.py     # test against years the books state
"""

from __future__ import annotations

import json
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from places import fold  # noqa: E402
from split_works import ALL  # noqa: E402

D = Path(__file__).resolve().parents[2] / ".rijal-sources" / "derived"

# only books about the first century: elsewhere "يوم أحد" is a Sunday
EARLY = {"isaba", "usd", "istiab", "abunuaym_sahaba", "ibnmanda", "baghawi", "ibnsaad", "khalifa", "khalifa_tarikh", "ibnqanic", "ibnhibban_thiqat", "ibnhibban_mashahir", "tajrid"}
NEAR = 420  # letters from the beginning of the entry; further on, the text tells of others

# name to show, how it is written (folded), first and last year the books give (AH)
EVENTS = [
    ("بدر", "بدر", 2, 2), ("أحد", "احد", 3, 3), ("الرجيع", "الرجيع", 3, 4), ("بئر معونة", "بير معونه", 4, 4),
    ("الخندق", "الخندق", 5, 5), ("بنو قريظة", "(?:بني )?قريظه", 5, 5), ("ذو قرد", "ذي قرد", 6, 7), ("خيبر", "خيبر", 7, 7),
    ("مؤتة", "موته", 8, 8), ("فتح مكة", "(?:الفتح|فتح مكه)", 8, 8), ("حنين", "(?:حنين|اوطاس)", 8, 8), ("الطائف", "الطايف", 8, 8),
    ("اليمامة", "اليمامه", 11, 12), ("أجنادين", "اجنادين", 13, 13), ("مرج الصفر", "مرج الصفر", 13, 14), ("الجسر", "(?:الجسر|جسر ابي عبيد)", 13, 14),
    ("اليرموك", "اليرموك", 13, 15), ("القادسية", "القادسيه", 14, 16), ("عمواس", "(?:طاعون )?عمواس", 17, 18), ("جلولاء", "جلولاء?", 16, 19),
    ("تستر", "تستر", 17, 20), ("نهاوند", "نهاوند", 19, 21), ("الجمل", "الجمل", 36, 36), ("صفين", "صفين", 37, 37),
    ("النهروان", "النهر(?:وان)?", 38, 38), ("كربلاء", "(?:كربلاء?|الطف|الحسين(?: بن علي)?)", 61, 61), ("الحرة", "الحره", 63, 63), ("مرج راهط", "مرج راهط", 64, 65),
    ("عين الوردة", "عين الورده", 65, 65), ("الزاوية", "الزاويه", 82, 82), ("دير الجماجم", "(?:دير )?الجماجم", 82, 83),
]
HOW = r"(?:قتل|قتلت|استشهد|استشهدت|اصيب|مات|ماتت|توفي|توفيت|فقتل|فاستشهد|وقتل|واستشهد|ومات|وتوفي)"
BETWEEN = r"(?: (?:رضي الله عنه|رحمه الله|شهيدا|بها|فيما قيل))?"
LINK = r" (?:يوم|في يوم|عام|في طاعون|بطاعون|في غزوه|في وقعه|في فتح|بوقعه|في|مع|يوم وقعه|وقعه|يوم فتح|يوم جسر) "
RX = [(n, re.compile(rf"(?:^|[ ،.]){HOW}{BETWEEN}(?:{LINK}{w}| ب{w})(?= |$|[،.؛])"), a, b) for n, w, a, b in EVENTS]
# whose death it is, if not his: "وأخوه قتل يوم أحد", "أبوه الذي استشهد باليمامة"
OTHER = re.compile(r"(?:ابوه|ابوها|اخوه|اخوها|ابنه|ابنها|عمه|عمها|جده|خاله|زوجها|زوجه|ابيه|ابيها|اخيه|ابني|ولده|الذي|ممن|من|وكان ابو\w*|بن \w+|اخو \w+)$")
NOT = re.compile(r"(?:لم|ولم|قيل|وقيل|يقال|ويقال|زعم|وهم|لا) *$")


def hits(text: str) -> list[tuple[str, int, int]]:
    t = fold(text[:4000])
    out = []
    for n, rx, a, b in RX:
        for m in rx.finditer(t):
            before = t[max(0, m.start() - 24): m.start() + (t[m.start()] in " ،.")].rstrip(" ،")
            if OTHER.search(before) or NOT.search(before):
                continue
            out.append((n, a, b))
            break
    return out


def read(of: dict[str, str]) -> dict[str, list[tuple]]:
    """person -> [(work, entry, event, first year, last year)]"""
    out: dict[str, list[tuple]] = defaultdict(list)
    for w in ALL:
        if w not in EARLY:
            continue
        with (D / "works" / f"{w}.jsonl").open(encoding="utf-8") as fh:
            for l in fh:
                r = json.loads(l)
                if r["id"] in of:
                    for h in hits(r["text"][:NEAR]) if w in EARLY else ():
                        out[of[r["id"]]].append((w, r["id"], *h))
    return out


def pick(given: list[tuple]) -> dict | None:
    """One event, or nothing: a man whom the books kill on two days stays without a year."""
    names = {g[2] for g in given}
    if len(names) != 1:
        return None
    return {"event": given[0][2], "years": [given[0][3], given[0][4]], "books": len({g[0] for g in given}), "from": list(dict.fromkeys(g[1] for g in given))[:6]}


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    people = [json.loads(l) for l in (D / "map-people.jsonl").open(encoding="utf-8")]
    at = {p["id"]: p for p in people}
    got = read({i: p["id"] for p in people for i in [p["id"], *p["also"], *(e[0] for e in p["entries"])]})
    here = {p: b for p, g in got.items() if (b := pick(g))}
    stated = lambda p: at[p]["died"] and not at[p].get("died_from")  # noqa: E731
    print(f"people killed or dead on one known day {len(here):,} (on two or more: {len(got) - len(here):,}); without a year so far {sum(not stated(p) for p in here):,}")
    c: dict[str, Counter] = defaultdict(Counter)
    off = []
    for p, b in here.items():
        if stated(p):
            (a, z), (x, y) = at[p]["died"], b["years"]
            d = max(0, a - y, x - z)
            for k in ("all", b["event"], f"{min(b['books'], 3)} book(s)"):
                c[k]["same" if d <= 1 else "within 3" if d <= 3 else "further"] += 1
            if d > 3:
                off.append((p, at[p]["name"], at[p]["died"], b))
    new = Counter(b["event"] for p, b in here.items() if not stated(p))
    for k, v in sorted(c.items(), key=lambda kv: -kv[1].total()):
        print(f"  {k:14} {v.total():5,}  " + "  ".join(f"{x} {100 * v[x] / v.total():.0f}%" for x in ("same", "within 3", "further")) + f"   new {new[k]}")
    for x in random.Random(4).sample(off, min(14, len(off))) if "--show" in sys.argv else []:
        print("    ", *x)


if __name__ == "__main__":
    main()
