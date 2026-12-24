# -*- coding: utf-8 -*-
"""
Link the three Companion dictionaries to each other: al-Isaba, Usd al-Ghaba
and al-Istiʿab. Most of the people in them are in no other work.

Two entries are linked when each is the other's best match by name (line of
fathers, nisbas and tribe names, kunya) and each leads its next rival.

A second tier (`only`) covers short names with nothing else to confirm them:
"عرفطة بن نهيك" is linked when both books have exactly one person whose line of
names begins that way. It is tested, and marked, separately.

Two tests the matching never sees:
  - Ibn al-Athir heads each Usd entry with the sources that have the person;
    ب is al-Istiʿab. An Usd entry linked to al-Istiʿab should carry it.
  - the three pairs are matched separately, so going round the triangle
    (Istiʿab -> Usd -> Isaba -> Istiʿab) should come back to the same person.

Output: .rijal-sources/derived/companions.jsonl, one line per person:
  {isaba, usd, istiab, qism, only, person}   `person` = backbone id if linked

Usage:
    python -X utf8 tools/rijal/link_companions.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from link_works import load, score  # noqa: E402
from resolve_tahdhib_links import entry_person, fold  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
D = REPO / ".rijal-sources" / "derived"
BOOKS = ("isaba", "usd", "istiab")
PAIRS = [("usd", "isaba"), ("istiab", "isaba"), ("istiab", "usd")]
XREF = re.compile(r"(?:يأتي|تقدم|سيأتي|يأتى)\s+(?:في|فى|ذكره|قريبا)")
SOURCES = re.compile(r"\(((?:ب|د|ع|س)(?:\s*(?:ب|د|ع|س))*)\)")
# Words that say nothing about who someone is.
COMMON = {"الله", "النبي", "الصحابه", "التي", "الذي", "الاول", "الثاني", "الرابع", "الثالث"}


def people(book: str) -> list[dict]:
    out = []
    for r in load(f"works/{book}.jsonl"):
        if book == "isaba" and r["chars"] < 220 and XREF.search(r["text"]):
            continue  # "see under …": a pointer, not a person
        text = r["text"].replace("\n", " ")
        src = SOURCES.search(text[:40])
        # The tribe often stands just after the name, outside the header.
        lead = re.sub(r"\([^)]*\)", " ", text)[:170]
        e = entry_person({"name": r["name"], "header": r["header"] + " ، " + lead})
        e["words"] -= COMMON
        if e["chain"]:
            out.append({"id": r["id"], "e": e, "female": r["female"], "qism": r.get("qism"),
                        "src": set(src.group(1).split()) if src else None, "name": r["name"]})
    return out


def best(src: list[dict], dst: list[dict]) -> dict[str, tuple[str, float, float]]:
    idx: dict[str, list[dict]] = defaultdict(list)
    for p in dst:
        idx[p["e"]["chain"][0]].append(p)
    out = {}
    for p in src:
        c = sorted(((score(p["e"], q["e"]), q["id"]) for q in idx.get(p["e"]["chain"][0], [])
                    if q["female"] == p["female"]), reverse=True)
        c = [x for x in c if x[0] >= 3]
        if c:
            out[p["id"]] = (c[0][1], c[0][0], c[0][0] - c[1][0] if len(c) > 1 else 9.0)
    return out


def only(a: list[dict], b: list[dict], done: dict[str, str]) -> dict[str, str]:
    """Same ism and father, and nobody else in either book has that pair."""
    def table(ps: list[dict]) -> dict[tuple, list[dict]]:
        t: dict[tuple, list[dict]] = defaultdict(list)
        for p in ps:
            if len(p["e"]["chain"]) >= 2:
                t[(p["female"], *p["e"]["chain"][:2])].append(p)
        return t
    ta, tb, taken = table(a), table(b), set(done.values())
    out = {}
    for k, v in ta.items():
        w = tb.get(k, [])
        if len(v) != 1 or len(w) != 1 or v[0]["id"] in done or w[0]["id"] in taken:
            continue
        ca, cb = v[0]["e"]["chain"], w[0]["e"]["chain"]
        n = min(len(ca), len(cb))
        if ca[:n] == cb[:n]:  # a different grandfather is a different man
            out[v[0]["id"]] = w[0]["id"]
    return out


def pair(ab: tuple[str, str]) -> tuple[tuple[str, str], dict[str, str], dict[str, str]]:
    a, b = people(ab[0]), people(ab[1])
    there, back = best(a, b), best(b, a)
    sure = {x: y for x, (y, _, lead) in there.items()
            if lead >= 0.5 and y in back and back[y][0] == x and back[y][2] >= 0.5}
    return ab, sure, only(a, b, sure)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    with Pool(3) as pool:
        got = list(pool.imap_unordered(pair, PAIRS))
    sure = {ab: s for ab, s, _ in got}
    links = {ab: s | o for ab, s, o in got}
    ppl = {b: {p["id"]: p for p in people(b)} for b in BOOKS}
    ui, ti, tu = links["usd", "isaba"], links["istiab", "isaba"], links["istiab", "usd"]
    print({b: len(v) for b, v in ppl.items()}, "| usd-isaba", len(ui), "| istiab-isaba", len(ti), "| istiab-usd", len(tu))

    # Test 1: the source sign on the Usd side.
    src = {i: p["src"] for i, p in ppl["usd"].items() if p["src"]}
    marked = sum("ب" in v for v in src.values())
    print(f"al-Istiab's sign stands on {marked:,} of {len(src):,} Usd entries ({100*marked/len(src):.0f}%). Linked entries that carry it:")
    first = set(sure["istiab", "usd"].values())
    for label, us in (("sure", first), ("only", set(tu.values()) - first), ("all", set(tu.values()))):
        k = [src[u] for u in us if u in src]
        ok = sum("ب" in v for v in k)
        print(f"  {label}: {ok:,}/{len(k):,} ({100*ok/max(len(k),1):.1f}%), {100*ok/marked:.0f}% of the marked found")
    # Test 2: round the triangle.
    tri = [(ti[t], ui[u]) for t, u in tu.items() if t in ti and u in ui]
    print(f"triangle closes: {sum(a == b for a, b in tri):,}/{len(tri):,} ({100*sum(a == b for a, b in tri)/max(len(tri),1):.1f}%)")

    bb: dict[str, Counter] = defaultdict(Counter)
    for l in load("links-works.jsonl"):
        if l["grade"] != "weak" and l["id"].split("-")[0] in BOOKS:
            bb[l["id"]][l["person"]] += 1

    # One row per person, starting from al-Isaba; a broken triangle is left open.
    iu = {i: u for u, i in ui.items()}
    it = {i: t for t, i in ti.items()}
    rows, used = [], set()

    def add(i: str | None, u: str | None, t: str | None) -> None:
        votes = sum((bb.get(x, Counter()) for x in (i, u, t) if x), Counter())
        rows.append({"isaba": i, "usd": u, "istiab": t, "qism": ppl["isaba"][i]["qism"] if i else None,
                     "name": next(ppl[b][x]["name"] for b, x in zip(BOOKS, (i, u, t)) if x),
                     "only": [f"{a}-{b}" for a, b, x, y in (("usd", "isaba", u, i), ("istiab", "isaba", t, i), ("istiab", "usd", t, u))
                              if x and y and links[a, b].get(x) == y and sure[a, b].get(x) != y],
                     "person": votes.most_common(1)[0][0] if len(votes) == 1 else None,
                     **({"person_conflict": sorted(votes)} if len(votes) > 1 else {})})
        used.update(x for x in (i, u, t) if x)
    for i in ppl["isaba"]:
        u, t = iu.get(i), it.get(i)
        if t and u and t in tu and tu[t] != u:
            t = None
        if u and not t:
            t = next((x for x, y in tu.items() if y == u and x not in ti), None)
        add(i, u, t)
    ut = {u: t for t, u in tu.items()}
    for u in ppl["usd"]:
        if u not in used:
            t = ut.get(u)
            add(None, u, t if t not in used else None)
    for t in ppl["istiab"]:
        if t not in used:
            add(None, None, t)
    with (D / "companions.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    n = Counter(sum(bool(r[b]) for b in BOOKS) for r in rows)
    print(f"people: {len(rows):,}; in all three {n[3]:,}, in two {n[2]:,}, in one {n[1]:,}; "
          f"linked to the backbone {sum(bool(r['person']) for r in rows):,}, "
          f"conflicting {sum('person_conflict' in r for r in rows)}")
    print("resting on an `only` link:", sum(bool(r["only"]) for r in rows))


if __name__ == "__main__":
    main()
