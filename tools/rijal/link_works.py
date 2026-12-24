# -*- coding: utf-8 -*-
"""
Link the people of the other works to the backbone: تهذيب الكمال + سير أعلام
النبلاء (joined through links-siyar and links-tk-taqrib).

A link needs the same line of names (ism, father, grandfather …) and something
more: a third name in the row, or a shared nisba or kunya. When several people
fit, the best must lead clearly, otherwise nothing is linked.

Two passes. The first uses names only, and the death years, held back, test it:
the share that agrees, by score, shows what a name match alone is worth. The
second also uses dates: a candidate whose death year (or, failing that, whose
layer in Taqrib) cannot fit is dropped, one whose year fits is preferred.

Each link then carries its grade:
  dated     the names fit and the death years agree                (tier B)
  name      no year to compare, but a long, specific name (>= 8)   (tier B)
  weak      no year to compare, short name: a proposal for review  (tier C)
A person whose dates clash is never linked.

Output: .rijal-sources/derived/links-works.jsonl {id, person, grade, score, margin}
        .rijal-sources/derived/backbone.jsonl    {person, tk, taqrib, hkg, siyar, name, …}

Usage:
    python -X utf8 tools/rijal/link_works.py
"""

from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from resolve_tahdhib_links import entry_person, is_subsequence  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
D = REPO / ".rijal-sources" / "derived"
WORKS = ["tarikhislam", "tahdhib", "jarh", "kabir", "isaba", "istiab", "usd", "ibnsaad", "baghdad", "dimashq",
         "tadhkira", "wafayat"]
# Companion dictionaries list people who died early; everyone else may be later.
COMPANIONS = {"isaba", "istiab", "usd"}


def load(name: str) -> list[dict]:
    return [json.loads(l) for l in (D / name).read_text(encoding="utf-8").splitlines() if l.strip()]


def years(ds: list[dict]) -> list[int]:
    return [d["year"] for d in ds if not d.get("partial") and not d.get("off_range") and d["year"] > 10]


def backbone() -> list[dict]:
    tk, siyar = load("tahdhib-kamal.jsonl"), load("siyar-entries.jsonl")
    taq = {t["id"]: t for t in load("taqrib-reconciled.jsonl")}
    to_taq = {l["tk"]: l for l in load("links-tk-taqrib.jsonl")}
    facts = {}
    for f in sorted((D / "verified").glob("facts-b*.jsonl")):
        for l in f.read_text(encoding="utf-8").splitlines():
            if l.strip():
                r = json.loads(l)
                facts[r["id"]] = r
    by_taq: dict[str, str] = {}
    for l in load("links-siyar.jsonl"):
        if l.get("taqrib"):
            by_taq.setdefault(l["taqrib"]["id"], l["siyar"])
    people, used = [], set()
    for r in tk:
        link = to_taq.get(r["id"], {})
        t = taq.get(link.get("taqrib"), {})
        s = by_taq.get(link.get("taqrib"))
        used.add(s)
        ys = years(r["deaths"]) + ([t["death"]["year"]] if t.get("death") else [])
        people.append({"person": r["id"], "tk": r["id"], "taqrib": link.get("taqrib"), "hkg": link.get("hkg"),
                       "siyar": s, "name": r["name"], "header": r["header"], "tabaqa": t.get("tabaqa"),
                       "years": ys, "female": r["female"]})
    for e in siyar:
        if e["id"] in used:
            continue
        n = (facts.get(e["id"]) or {}).get("name") or {}
        dy = ((facts.get(e["id"]) or {}).get("death") or {}).get("year")
        name = " ".join(x for x in (n.get("ism"), n.get("nasab")) if x) or e["header"]
        head = "، ".join([name, n.get("kunya") or "", *(n.get("nisba") or [])])
        people.append({"person": e["id"], "tk": None, "taqrib": None, "hkg": None, "siyar": e["id"], "name": name,
                       "header": head, "tabaqa": None, "years": [dy] if dy else [], "female": e["female"]})
    return people


def score(a: dict, b: dict) -> float:
    """Names only. 0 = not the same line of names, or too little to go on."""
    ca, cb = a["chain"], b["chain"]
    if not ca or not cb or ca[0] != cb[0]:
        return 0
    k = min(len(ca), len(cb))
    row = 0
    while row < k and ca[row] == cb[row]:
        row += 1
    nis = len(a["words"] & b["words"])
    kun = bool(a["kunyas"] & b["kunyas"])
    if row < k:
        # a generation left out on one side
        short, long = (ca, cb) if len(ca) <= len(cb) else (cb, ca)
        if not is_subsequence(short, long) or len(short) < 3 and not (nis and kun):
            return 0
    elif row < 2 and not (nis and kun):
        return 0
    if row < 3 and not nis and not kun:
        return 0
    s = row + 1.5 * min(nis, 3) + 1.5 * kun
    if a["kunyas"] and b["kunyas"] and not kun:
        s -= 1.5
    if a["words"] and b["words"] and not nis:
        s -= 1
    return s


# Death years an Ibn Hajar layer can hold, with a wide margin.
LAYER = {1: (0, 125), 2: (50, 125), 3: (70, 145), 4: (90, 160), 5: (105, 175), 6: (115, 185), 7: (130, 210),
         8: (150, 220), 9: (170, 245), 10: (195, 275), 11: (215, 300), 12: (240, 330)}

_B: list[tuple[dict, dict]] = []
_IDX: dict[str, list[int]] = {}


def index(ppl: list[dict]) -> None:
    global _B, _IDX
    _B = [(p, entry_person(p)) for p in ppl]
    idx: dict[str, list[int]] = defaultdict(list)
    for i, (_, e) in enumerate(_B):
        if e["chain"]:
            idx[e["chain"][0]].append(i)
    _IDX = idx


def init() -> None:
    index(load("backbone.jsonl"))


def dates_fit(r: dict, p: dict) -> bool | None:
    """True / False when both sides state a death year, else None."""
    ys, rng = r["_years"], r.get("death_range")
    if not p["years"] or not (ys or rng):
        return None
    if rng:
        return any(rng[0] - 2 <= y <= rng[1] + 2 for y in p["years"])
    return any(abs(x - y) <= 2 or x < 100 and (y - x) % 100 in (0, 1, 99) for x in ys for y in p["years"])


def layer_clash(r: dict, p: dict) -> bool:
    if not p["tabaqa"]:
        return False
    lo, hi = LAYER[p["tabaqa"]]
    if r.get("death_range"):
        return r["death_range"][1] < lo or r["death_range"][0] > hi
    full = [y for y in r["_years"] if y >= 100]
    return bool(full) and all(not lo <= y <= hi for y in full)


def candidates(r: dict, e: dict, early: bool) -> list[tuple[float, int]]:
    out = []
    for i in _IDX.get(e["chain"][0], []):
        p, q = _B[i]
        if p["female"] != r["female"] or early and p["years"] and min(p["years"]) > 120:
            continue
        s = score(e, q)
        if s >= 3.5:
            out.append((s, i))
    return sorted(out, reverse=True)


def lead(c: list[tuple[float, int]]) -> float:
    return c[0][0] - c[1][0] if len(c) > 1 else 9.0


def link(r: dict, early: bool, st: Counter, bands: Counter) -> dict | None:
    r["_years"] = years(r["deaths"])
    e = entry_person(r)
    if not e["chain"]:
        st["no name line"] += 1
        return None
    c = candidates(r, e, early)
    if not c:
        st["not in backbone"] += 1
        return None
    # pass 1: names (and layers) only, tested against the held-back years
    n = [x for x in c if not layer_clash(r, _B[x[1]][0])]
    if n and lead(n) >= 1:
        v = dates_fit(r, _B[n[0][1]][0])
        if v is not None:
            band = "3.5-5" if n[0][0] < 5 else "5-8" if n[0][0] < 8 else "8+"
            bands[band, v] += 1
    # pass 2: with the years
    d = []
    for s, i in n:
        v = dates_fit(r, _B[i][0])
        if v is not False:
            d.append((s + 2.5 * bool(v), i))
    d.sort(reverse=True)
    if not d:
        st["dates clash"] += 1
        return None
    if lead(d) < 1:
        st["ambiguous"] += 1
        return None
    p = _B[d[0][1]][0]
    dated = bool(dates_fit(r, p))
    base = d[0][0] - 2.5 * dated
    grade = "dated" if dated else "name" if base >= 8 else "weak"
    st[grade] += 1
    return {"id": r["id"], "person": p["person"], "grade": grade, "score": round(base, 1), "margin": round(lead(d), 1)}


def run(work: str) -> tuple[str, list[dict], Counter, Counter]:
    st: Counter = Counter()
    bands: Counter = Counter()
    recs = load(f"works/{work}.jsonl")
    st["people"] = len(recs)
    out = [l for r in recs if (l := link(r, work in COMPANIONS, st, bands))]
    # One backbone person cannot be two entries of one work: keep the best.
    best: dict[str, dict] = {}
    for l in out:
        o = best.get(l["person"])
        if o is None or (l["grade"] == "dated", l["score"]) > (o["grade"] == "dated", o["score"]):
            best[l["person"]] = l
    st["second entry for the same person"] = len(out) - len(best)
    return work, list(best.values()), st, bands


def join_siyar(ppl: list[dict]) -> int:
    """Siyar people still outside Tahdhib al-Kamal: try them against it, and
    merge only dated matches."""
    tk = [p for p in ppl if p["tk"] and not p["siyar"]]
    alone = [p for p in ppl if not p["tk"]]
    index(tk)
    st: Counter = Counter()
    n = 0
    for p in alone:
        l = link({"id": p["siyar"], "name": p["name"], "header": p["header"], "female": p["female"],
                  "deaths": [{"year": y} for y in p["years"]]}, False, st, Counter())
        if l and l["grade"] == "dated":
            t = next(x for x in (q for q, _ in _B) if x["person"] == l["person"])
            if not t["siyar"]:
                t["siyar"] = p["siyar"]
                p["merged"] = True
                n += 1
    return n


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ppl = backbone()
    n = join_siyar(ppl)
    ppl = [p for p in ppl if not p.get("merged")]
    with (D / "backbone.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for p in ppl:
            fh.write(json.dumps(p, ensure_ascii=False) + "\n")
    print(f"backbone: {len(ppl):,} people ({sum(bool(p['tk']) for p in ppl):,} in Tahdhib al-Kamal, "
          f"{sum(bool(p['siyar']) for p in ppl):,} in Siyar, {sum(bool(p['tk'] and p['siyar']) for p in ppl):,} in both, "
          f"{n:,} of them joined here)")
    links, bands = [], Counter()
    with Pool(6, initializer=init) as pool:
        for work, out, st, b in pool.imap_unordered(run, WORKS, chunksize=1):
            links += out
            bands += b
            print(f"{work:12} {st['people']:6,} people: " + ", ".join(
                f"{k} {st[k]:,}" for k in ("dated", "name", "weak", "ambiguous", "dates clash", "not in backbone",
                                           "second entry for the same person") if st[k]), flush=True)
    with (D / "links-works.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for l in links:
            fh.write(json.dumps(l, ensure_ascii=False) + "\n")
    print(f"links {len(links):,}", dict(Counter(l["grade"] for l in links)))
    solid = Counter(l["person"] for l in links if l["grade"] != "weak")
    print(f"backbone people found in 1+ other works {len(solid):,}, in 3+ {sum(v >= 3 for v in solid.values()):,}")
    print("names alone, tested against held-back death years:")
    for k in ("3.5-5", "5-8", "8+"):
        t = bands[k, True] + bands[k, False]
        print(f"  score {k}: {bands[k, True]:,}/{t:,} agree ({100*bands[k, True]/max(t, 1):.1f}%)")


if __name__ == "__main__":
    main()
