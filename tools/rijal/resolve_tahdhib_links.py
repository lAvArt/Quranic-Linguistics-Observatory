# -*- coding: utf-8 -*-
"""
Turn the name lists of تهذيب الكمال into person-to-person relations.

A bare name is often ambiguous ("محمد بن عبد الله"). But al-Mizzi usually
records a relation twice: teacher T in the entry of student S, and S among the
students in T's entry. So a relation counts as confirmed only when
  - the name in S's teacher list fits T's entry, and
  - a name in T's student list fits S's entry.
What stays one-sided is kept apart, never promoted:
  both       listed on both sides, one person fits best   (tier S)
  one_sided  a single person fits, no mirror listing      (tier B)
  ambiguous  several people fit equally                   (not a relation yet)
  outside    nobody in the book fits (mostly people who are not narrators of
             the Six Books, so they have no entry of their own)

Two checks that the matching itself never sees:
  - layers: Ibn Hajar's tabaqa for both people (Taqrib). A teacher clearly
    later than his student means a wrong match.
  - chains: whether hadith-kg, built from the isnads themselves, holds the same
    teacher-student pair.

Usage:
    python -X utf8 tools/rijal/resolve_tahdhib_links.py
"""

from __future__ import annotations

import bisect
import json
import random
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from link_taqrib_hkg import fold  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
D = REPO / ".rijal-sources" / "derived"
KUNYA = {"ابو", "ابي", "ابا", "ام"}
# "أمها أم سلمة", "مولى أم هانئ": someone else's kunya
OTHERS = {"امها", "وامها", "امه", "وامه", "مولي", "مولاه", "اخت", "اخو", "زوج", "زوجه", "امراه", "ابن", "بنت", "ابنه"}
SON = {"بن", "ابن", "بنت", "ابنه"}
# Imams whom the lists name by title alone.
TITLES = {
    "النسائي": "احمد بن شعيب بن علي", "البخاري": "محمد بن اسماعيل بن ابراهيم بن المغيره",
    "مسلم": "مسلم بن الحجاج", "الترمذي": "محمد بن عيسي بن سوره", "ابن ماجه": "محمد بن يزيد الربعي",
    "ابو داود": "سليمان بن الاشعث",
}


def person(name: str) -> dict:
    """{kunya, chain, words}: `chain` is the ism and the fathers' names."""
    toks = fold(name).split()
    kunya = None
    i = 0
    if len(toks) > 1 and toks[0] in KUNYA:
        n = 3 if toks[1] in ("عبد", "عبيد") and len(toks) > 2 else 2
        kunya = ("ام " if toks[0] == "ام" else "ابو ") + " ".join(toks[1:n])
        i = n
    chain: list[str] = []
    if kunya and i < len(toks) and toks[i] in SON:
        chain.append(kunya)  # the kunya stands where the ism would
        i += 1
    if not kunya and len(toks) > 1 and toks[0] in ("ابن", "بن"):
        # "ابن المبارك": one name, else every "ابن" would fit every other
        n = 3 if toks[1] in ("عبد", "عبيد", *KUNYA, "اخي", "اخت", "بنت", "ام") and len(toks) > 2 else 2
        x = toks[1:n]
        x[-1] = x[-1][2:] if x[-1].startswith("ال") and len(x[-1]) > 4 and len(x) == 1 else x[-1]
        chain.append("ابن " + " ".join("ابو" if t in ("ابي", "ابا") else t for t in x))
        i = n
        if i < len(toks) and toks[i] in SON:
            i += 1
        else:
            return {"kunya": None, "chain": chain, "words": {t for t in toks[i:] if len(t) > 3}}
    while i < len(toks):
        t = toks[i]
        if t in ("عبد", "عبيد") and i + 1 < len(toks) and toks[i + 1].startswith("ال") or t == "عبد" and i + 1 < len(toks):
            chain.append(t + " " + toks[i + 1])
            i += 2
        elif t in KUNYA and i + 1 < len(toks):
            n = 3 if toks[i + 1] in ("عبد", "عبيد") and i + 2 < len(toks) else 2
            chain.append("ابو " + " ".join(toks[i + 1:i + n]))
            i += n
        elif t.startswith("ال") and len(t) > 3 and chain and len(chain) > 0 and toks[i - 1] not in SON:
            break
        else:
            chain.append(t)
            i += 1
        if i < len(toks) and toks[i] in SON:
            i += 1
        else:
            break
    # "الحسين" and "حسين" are one name
    chain = [t[2:] if t.startswith("ال") and len(t) > 4 and " " not in t else t for t in chain]
    return {"kunya": kunya, "chain": chain, "words": {t for t in toks[i:] if len(t) > 3}}


def is_subsequence(a: list[str], b: list[str]) -> bool:
    it = iter(b)
    return all(x in it for x in a)


def fit(m: dict, e: dict) -> float:
    """How well a listed name fits an entry; 0 = does not fit."""
    mc, ec = m["chain"], e["chain"]
    shared = len(m["words"] & e["words"])
    same_kunya = bool(m["kunya"]) and m["kunya"] in e["kunyas"]
    if not mc:
        if not same_kunya:
            return 0
        return 1.0 + shared + (1.5 if not e["chain"] or e["by_kunya"] else 0)
    if m["kunya"] and mc[0] == m["kunya"]:  # أبو بكر بن عياش
        if e["chain"][:1] == [m["kunya"]]:
            if not (is_subsequence(mc, ec) or is_subsequence(ec, mc)):
                return 0
        elif not (same_kunya and is_subsequence(mc[1:], ec[1:])):
            return 0
        return 2.0 + len(mc) + shared
    if not ec or mc[0] != ec[0]:
        return 0
    if mc == ec[: len(mc)]:
        s = 1.0 + len(mc)
    elif is_subsequence(mc, ec):
        s = 0.5 + len(mc)
    elif is_subsequence(ec, mc) and len(ec) > 1:
        s = 0.5 + len(ec)
    else:
        return 0
    if len(mc) == 1 and not shared and not same_kunya and len(ec) > 1:
        return 0
    s += 1.5 * shared + (1.5 if same_kunya else 0)
    if m["words"] and e["words"] and not shared:
        s -= 1.0
    if m["kunya"] and e["kunyas"] and not same_kunya:
        s -= 1.0
    return max(s, 0.1)


def entry_person(r: dict) -> dict:
    p = person(r["name"])
    head = fold(r["header"]).replace("،", " ، ").replace(".", " ").replace(":", " ")
    toks = head.split()
    kunyas = {p["kunya"]} if p["kunya"] else set()
    for i, t in enumerate(toks[:-1]):
        if t in ("ابو", "ام") and (i == 0 or toks[i - 1] not in SON and not (t == "ام" and toks[i - 1] in OTHERS)):
            n = 3 if toks[i + 1] in ("عبد", "عبيد") and i + 2 < len(toks) else 2
            kunyas.add(t + " " + " ".join(toks[i + 1:i + n]))
    words = p["words"] | {t for t in toks if t.startswith("ال") and len(t) > 3}
    return {"chain": p["chain"], "kunyas": kunyas, "words": words, "by_kunya": bool(p["kunya"])}


def link_taqrib(recs: list[dict], ents: list[dict]) -> dict[str, dict]:
    """Taqrib abridges this book and keeps its order. Entries that match beyond
    doubt (three names in a row and the same sigla, once only) are the anchors;
    every other entry is then looked for between its neighbouring anchors, so
    namesakes elsewhere in the book cannot be taken for it."""
    taq = [json.loads(l) for l in (D / "taqrib-reconciled.jsonl").read_text(encoding="utf-8").splitlines()]
    people = [person(t["name"]) for t in taq]

    def key(chain: list[str], sigla: list[str]) -> tuple:
        return (*chain[:3], "|", *sorted(set(sigla)))
    a: dict[tuple, list[int]] = defaultdict(list)
    b: dict[tuple, list[int]] = defaultdict(list)
    for i, (r, e) in enumerate(zip(recs, ents)):
        if len(e["chain"]) >= 3:
            a[key(e["chain"], r["sigla"])].append(i)
    for j, (t, p) in enumerate(zip(taq, people)):
        if len(p["chain"]) >= 3:
            b[key(p["chain"], t["sigla"])].append(j)
    pairs = sorted((v[0], b[k][0]) for k, v in a.items() if len(v) == 1 and len(b.get(k, [])) == 1)
    # Keep the longest run of anchors that go forward in both books.
    tails: list[int] = []
    at: list[int] = []
    prev = [-1] * len(pairs)
    for n, (_, j) in enumerate(pairs):
        k = bisect.bisect_left(tails, j)
        prev[n] = at[k - 1] if k else -1
        if k == len(tails):
            tails.append(j)
            at.append(n)
        else:
            tails[k], at[k] = j, n
    chain, n = [], at[-1]
    while n >= 0:
        chain.append(pairs[n])
        n = prev[n]
    anchors = dict(reversed(chain))
    xs = sorted(anchors)
    out = {recs[i]["id"]: taq[j] for i, j in anchors.items()}
    used = set(anchors.values())
    cands = []
    for i, (r, e) in enumerate(zip(recs, ents)):
        if i in anchors:
            continue
        k = bisect.bisect_left(xs, i)
        lo = anchors[xs[k - 1]] if k else -1
        hi = anchors[xs[k]] if k < len(xs) else len(taq)
        for j in range(max(0, lo - 3), min(len(taq), hi + 4)):
            if j in used:
                continue
            f = fit(people[j], e)
            if not f:
                continue
            ca, cb = e["chain"], people[j]["chain"]
            # the father must agree; a skipped generation is not enough here
            if len(ca) > 1 and len(cb) > 1 and ca[1] != cb[1]:
                continue
            same = bool(r["sigla"]) and set(taq[j]["sigla"]) == set(r["sigla"])
            cands.append((f + 2 * same, i, j))
    for f, i, j in sorted(cands, reverse=True):
        if recs[i]["id"] in out or j in used:
            continue
        out[recs[i]["id"]] = taq[j]
        used.add(j)
    print(f"Taqrib anchors: {len(anchors):,}")
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    recs = [json.loads(l) for l in (D / "tahdhib-kamal.jsonl").read_text(encoding="utf-8").splitlines()]
    ents = [entry_person(r) for r in recs]
    by_ism: dict[str, list[int]] = defaultdict(list)
    by_kunya: dict[str, list[int]] = defaultdict(list)
    for i, e in enumerate(ents):
        if e["chain"]:
            by_ism[e["chain"][0]].append(i)
        for k in e["kunyas"]:
            by_kunya[k].append(i)

    cache: dict[str, dict[int, float]] = {}

    def fits(name: str) -> dict[int, float]:
        name = TITLES.get(fold(name), name)
        if name not in cache:
            m = person(name)
            pool = set(by_ism.get(m["chain"][0], [])) if m["chain"] else set()
            if m["kunya"] and (not m["chain"] or m["chain"][0] == m["kunya"]):
                pool |= set(by_kunya.get(m["kunya"], []))
            got = {i: f for i in pool if (f := fit(m, ents[i])) > 0}
            cache[name] = got
        return cache[name]

    def named(it: dict) -> str | None:
        return it.get("n_only") if "rel" in it else it["n"]

    lists = {side: [[(it, fits(named(it)) if named(it) else {}) for it in r[side]] for r in recs]
             for side in ("teachers", "students")}
    # who[side][i] = everyone whom some name on i's list could be
    who = {side: [{c for _, f in row for c in f} for row in lists[side]] for side in lists}

    edges: dict[tuple[int, int], dict] = {}
    stats: dict[str, Counter] = {"teachers": Counter(), "students": Counter()}
    rank = {"both": 2, "one_sided": 1}
    for side, mirror in (("teachers", "students"), ("students", "teachers")):
        for i, row in enumerate(lists[side]):
            for it, f in row:
                f = {c: s for c, s in f.items() if c != i}
                if it["n"] == "النبي":
                    stats[side]["prophet"] += 1
                    continue
                if not f:
                    stats[side]["outside"] += 1
                    continue
                back = {c: s for c, s in f.items() if i in who[mirror][c]}
                pool = back or f
                top = sorted(pool.items(), key=lambda kv: -kv[1])
                if len(top) > 1 and top[0][1] - top[1][1] < 1:
                    stats[side]["ambiguous"] += 1
                    continue
                how = "both" if back else "one_sided"
                if how == "one_sided" and top[0][1] < 3:
                    stats[side]["ambiguous"] += 1  # too little of a name to rest on alone
                    continue
                stats[side][how] += 1
                c = top[0][0]
                key = (c, i) if side == "teachers" else (i, c)  # (teacher, student)
                e = edges.setdefault(key, {"how": how, "books": [], "flags": [], "rel": None})
                if rank[how] > rank[e["how"]]:
                    e["how"] = how
                e["books"] = list(dict.fromkeys(e["books"] + it.get("books", [])))
                e["flags"] = list(dict.fromkeys(e["flags"] + it.get("flags", [])))
                if it.get("rel"):
                    e["rel"] = {"of": recs[i]["id"], "is": it["rel"]}

    taq = link_taqrib(recs, ents)
    hk = {json.loads(l)["taqrib"]: json.loads(l)["hkg"]
          for l in (D / "links-taqrib-hkg.jsonl").read_text(encoding="utf-8").splitlines()}
    chains = {tuple(l.split("\t")[:2]) for l in (D / "hkg-edges.tsv").read_text(encoding="utf-8").splitlines()[1:]}

    with (D / "tk-edges.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for (t, s), e in sorted(edges.items()):
            fh.write(json.dumps({"teacher": recs[t]["id"], "student": recs[s]["id"], **e}, ensure_ascii=False) + "\n")
    with (D / "links-tk-taqrib.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for k, t in taq.items():
            fh.write(json.dumps({"tk": k, "taqrib": t["id"], "hkg": hk.get(t["id"])}, ensure_ascii=False) + "\n")

    for side in stats:
        n = sum(stats[side].values())
        print(f"{side}: {n:,} names: " + ", ".join(f"{k} {v:,} ({100*v/n:.0f}%)" for k, v in stats[side].most_common()))
    print(f"relations: {len(edges):,}", Counter(e["how"] for e in edges.values()))
    print(f"linked to Taqrib: {len(taq):,}/{len(recs):,}, same Taqrib entry used twice: "
          f"{sum(v > 1 for v in Counter(t['id'] for t in taq.values()).values())}")

    # The two outside checks, with random pairs as the baseline.
    def check(pairs: list[tuple[int, int]]) -> str:
        lay = late = inch = known = 0
        for t, s in pairs:
            a, b = taq.get(recs[t]["id"]), taq.get(recs[s]["id"])
            if not a or not b:
                continue
            if a["tabaqa"] and b["tabaqa"]:
                lay += 1
                late += a["tabaqa"] > b["tabaqa"] + 1
            ha, hb = hk.get(a["id"]), hk.get(b["id"])
            if ha and hb:
                known += 1
                inch += (ha, hb) in chains
        return (f"teacher later than student by 2+ layers {late:,}/{lay:,} ({100*late/max(lay,1):.1f}%), "
                f"pair also in the isnads {inch:,}/{known:,} ({100*inch/max(known,1):.0f}%)")
    for how in ("both", "one_sided"):
        print(f"  {how}: " + check([k for k, e in edges.items() if e["how"] == how]))
    withbooks = [k for k, e in edges.items() if e["how"] == "both" and e["books"]]
    print("  both, with book sigla: " + check(withbooks))
    rnd = random.Random(1)
    ts, ss = [k[0] for k in edges], [k[1] for k in edges]
    rnd.shuffle(ss)
    print("  random pairing: " + check(list(zip(ts, ss))))


if __name__ == "__main__":
    main()
