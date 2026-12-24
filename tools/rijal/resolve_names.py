# -*- coding: utf-8 -*-
"""
Turn the teacher and student names of Siyar, Tarikh al-Islam and al-Jarh
wa-l-Ta'dil into people, and join them with Tahdhib al-Kamal's relations.

The people: the backbone (Tahdhib al-Kamal + Siyar) and every entry of Tarikh
al-Islam that is not linked to it. A listed name is tried in this order, and
each relation keeps how it was settled:

  both    the name fits a person whose own list names the owner back  (tier S)
  known   the name fits exactly one of the people whom Tahdhib al-Kamal
          or the isnads (hadith-kg) already give him as teacher/student (tier S)
  name    a full enough name that only one person fits                 (tier B)
  fuller  a short name in Siyar that the reader (Fable/Opus) spelled out,
          when only one person fits both forms                         (tier B)
  usual   a short name ("الزهري", "الطبراني") that, wherever it could be
          settled, meant this person nearly every time                 (tier B)
Everything else stays a name: `ambiguous`, or `outside` (nobody fits).

Nobody is matched to a teacher who died more than 100 years before him, or to
a student who died more than 45 years before his teacher (95 and 20 years where
only the name speaks for the match).

Checks: `both` and `name` are first run alone, without the isnads and Tahdhib
al-Kamal's relations, and compared with them (afterwards that would mean nothing:
`known` takes every pair they hold). `usual` is tested by hiding each settled
short name in turn.

Output: .rijal-sources/derived/names-usual.jsonl what each short name meant where it was settled
        .rijal-sources/derived/names-open.tsv   what stayed a name, most frequent first
        .rijal-sources/derived/people.jsonl     the people, with ids and dates
        .rijal-sources/derived/relations.jsonl  {teacher, student, how, tk, chains, sources}

Usage:
    python -X utf8 tools/rijal/resolve_names.py
"""

from __future__ import annotations

import json
import random
import re
import sys
import time
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from company import siyar_facts, toks, within  # noqa: E402
from link_works import LAYER, load, years  # noqa: E402
from resolve_tahdhib_links import D, TITLES, entry_person, fit, fold, person  # noqa: E402

SIDES = ("teachers", "students")
OTHER = {"teachers": "students", "students": "teachers"}
PROPHET = {"النبي", "رسول الله"}
# In al-Jarh the author's father and Abu Zur'a of Rayy speak on every page.
JARH = {"ابي": "محمد بن ادريس بن المنذر ابو حاتم الرازي", "ابو زرعه": "عبيد الله بن عبد الكريم ابو زرعه الرازي"}
FATHER = {"ابيه", "اباه", "ابوه", "والده", "ابيها", "اباها"}
HONOUR = re.compile(r"^(?:(?:القاضي|الحافظ|الشيخ|الفقيه|الامام|الخطيب(?= ابو)|شيخنا|الوزير|حدثنا عنه|روي عن|عن) )+")
# "ضياء الدين محمد بن عبد الواحد": an honorific, not his name
LAQAB = re.compile(r"^[ء-ي]+ الدين(?: بن(?= [ء-ي]+ بن))? (?=[ء-ي])")
# In al-Jarh a remark often runs on after the last name.
REMARK = re.compile(r" (?:روي|كتبت|كتب|سمعت|سمع|قوله|قال|ان|الا|غير ان|وعن|مرسل|حديث|في) .*$")
RANK = {"both": 5, "known": 4, "name": 3, "fuller": 2, "usual": 1}


def cleaned(n: str) -> str:
    f = fold(n)
    for tail in (" صلي الله عليه وسلم", " رضي الله عنه", " رضي الله عنها", " رضي الله عنهما", " وغيرهم", " وغيره",
                 " وجماعه", " وطائفه", " وخلق", " واخرون"):
        f = f.replace(tail, "")
    f = LAQAB.sub("", HONOUR.sub("", " ".join(f.replace("-", " ").split())))
    ts = f.split()
    if ts and ts[0] in ("ابا", "ابي") and len(ts) > 1:
        ts[0] = "ابو"
    return " ".join(ts[:1] + ["بن" if t == "ابن" else t for t in ts[1:]])


_E: list[dict] = []
_I: tuple = ()


def index(ents: list[dict]) -> None:
    global _E, _I
    _E = ents
    by2, dad, byw, byk, single = (defaultdict(set) for _ in range(5))
    for i, e in enumerate(ents):
        c = e["chain"]
        if c:
            for x in c[1:]:
                by2[c[0], x].add(i)
            if len(c) > 1:
                dad[c[0], c[1]].add(i)
            for w in e["words"]:
                byw[c[0], w].add(i)
            if len(c) == 1:
                single[c[0]].add(i)
            if c[0].startswith("ابو "):
                byk[c[0]].add(i)
        for k in e["kunyas"]:
            byk[k].add(i)
    _I = by2, dad, byw, byk, single


def fit_all(names: list[str]) -> list[tuple[str, dict[int, float]]]:
    """Everyone each name fits. Only people whom fit() could accept are tried."""
    by2, dad, byw, byk, single = _I
    out = []
    for n in names:
        m = person(TITLES.get(n, n))
        c = m["chain"]
        pool: set[int] = set()
        if len(c) > 1:
            pool |= by2.get((c[0], c[1]), set())
            for x in c[2:]:
                pool |= dad.get((c[0], x), set())
        elif c:
            for w in m["words"]:
                pool |= byw.get((c[0], w), set())
            pool |= single.get(c[0], set())
        if m["kunya"] and len(c) < 2 or c and c[0] == m["kunya"]:
            pool |= byk.get(m["kunya"], set())
        out.append((n, {i: f for i in pool if (f := fit(m, _E[i])) > 0}))
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    t0 = time.time()
    # ---- people -----------------------------------------------------------
    people = load("backbone.jsonl")
    solid, weak = {}, {}
    for l in load("links-works.jsonl"):
        (weak if l["grade"] == "weak" else solid)[l["id"]] = l["person"]
    for l in load("links-company.jsonl"):
        solid[l["id"]] = l["person"]
        weak.pop(l["id"], None)
    ti, jarh = load("works/tarikhislam.jsonl"), load("works/jarh.jsonl")
    rng_of = {solid[r["id"]]: r["death_range"] for r in ti if r["id"] in solid and r.get("death_range")}
    for p in people:
        ys = [y for y in p["years"] if y > 10]
        r = rng_of.get(p["person"])
        p["died"] = [min(ys) - 1, max(ys) + 1] if ys else r or (
            list(LAYER[p["tabaqa"]]) if p["tabaqa"] else [10, 320] if p["tk"] else None)  # the Six Books' narrators
    for r in ti:
        if r["id"] in solid or not r["name"]:
            continue
        ys = years(r["deaths"])
        people.append({"person": r["id"], "tk": None, "taqrib": None, "hkg": None, "siyar": None, "name": r["name"],
                       "header": r["header"], "tabaqa": None, "years": ys, "female": r["female"],
                       "died": [min(ys), max(ys)] if ys else r.get("death_range"), "maybe": weak.get(r["id"])})
    at = {p["person"]: i for i, p in enumerate(people)}
    siyar_link = {l["siyar"]: l["hkg"]["id"] for l in load("links-siyar.jsonl") if l.get("hkg")}
    for p in people:
        if not p["hkg"] and p["siyar"] in siyar_link:
            p["hkg"] = siyar_link[p["siyar"]]
    # "الخطيب", "الحاكم", "الضياء": what he was called is in the Siyar facts
    facts = siyar_facts()
    for p in people:
        n = (facts.get(p["siyar"]) or {}).get("name") or {}
        also = [n.get("known_as") or "", *(n.get("laqab") or []), *(n.get("nisba") or [])]
        also += ["ال" + x.split()[0] for x in also if re.fullmatch(r"[ء-ي]+ الدين", x) and not x.startswith("ال")]
        p["also"] = [x for x in also if x]
    ents = []
    for p in people:
        e = entry_person({**p, "name": LAQAB.sub("", fold(p["name"])), "header": "، ".join([p["header"], *p["also"]])})
        e["words"].discard("الدين")
        ents.append(e)
    twin = {i: at[p["maybe"]] for i, p in enumerate(people) if p.get("maybe") in at}
    died = [p["died"] for p in people]
    # birth years: nobody heard from a man who died before he was born
    tk_born = {r["id"]: years(r["births"]) for r in load("tahdhib-kamal.jsonl")}
    ti_born: dict[str, list[int]] = defaultdict(list)
    for r in ti:
        ti_born[solid.get(r["id"], r["id"])] += years(r["births"])
    for p in people:
        b = ((facts.get(p["siyar"]) or {}).get("birth") or {}).get("year")
        # Siyar's year was read in context; the others are searched for, so all must agree
        ys = [b] if b else sorted(tk_born.get(p["tk"], []) + ti_born.get(p["person"], []))
        ok_b = ys and ys[-1] - ys[0] <= 10 and (not p["died"] or p["died"][0] - 110 <= ys[0] and ys[-1] < p["died"][1] - 9)
        p["born"] = ys[0] if ok_b else None
    born = [p["born"] for p in people]
    print(f"with a birth year: {sum(b is not None for b in born):,}")

    cache: dict[str, dict[int, float]] = {}

    def fits(n: str) -> dict[int, float]:
        return cache[n]

    def alive(t: int, s: int, before: int = 45, after: int = 100) -> bool:
        a, b = died[t], died[s]
        if a and born[s] and a[1] < born[s]:
            return False
        return not a or not b or b[1] >= a[0] - before and b[0] <= a[1] + after

    # ---- the lists --------------------------------------------------------
    by_siyar = {p["siyar"]: i for i, p in enumerate(people) if p["siyar"]}
    # (work, entry id, owner index or None, side, name as printed, folded name, fuller name)
    men: list[tuple] = []
    mute: Counter = Counter()

    def add(w: str, rid: str, o: int | None, side: str, shown: str, n: str, full: str | None = None) -> None:
        f = cleaned(n)
        if w == "jarh":
            f = REMARK.sub("", f)
        if w == "jarh" and side == "students" and f in JARH:
            f = JARH[f]
        if any(f == p or f.startswith(p + " ") for p in PROPHET):
            mute["the Prophet"] += 1
        elif not f:
            mute["empty"] += 1
        else:
            men.append((w, rid, o, side, shown, f, full))

    first = {e["chain"][0].split()[0] for e in ents if e["chain"]}

    def halves(f: str) -> list[str]:
        """"الثوري وشعبه": a list without commas that was not cut."""
        ts = f.split()
        for k in range(1, len(ts)):
            if ts[k][0] == "و" and len(ts[k]) > 3 and ts[k] not in first and ts[k][1:] in first and ts[k - 1] != "بن":
                return [" ".join(ts[:k]), *halves(" ".join([ts[k][1:], *ts[k + 1:]]))]
        return [f]

    def from_items(w: str, rid: str, o: int | None, e: dict, items: list[dict], side: str) -> None:
        line = " بن ".join(e["chain"])
        for it in items:
            n, rel = it["n"], it.get("rel")
            if rel:
                own = it.get("n_only")
                f = cleaned(own or "")
                up = " بن ".join(e["chain"][1:])
                if rel == "father" and not f and up:
                    n = up
                elif rel in ("son", "daughter") and f and len(f.split()) <= 2 and " بن" not in f:
                    n = f"{f} بن {line}"
                elif rel == "brother" and f and len(f.split()) <= 2 and " بن" not in f and up:
                    n = f"{f} بن {up}"
                elif own:
                    n = own
                else:
                    mute["kin without a name"] += 1
                    continue
            parts = halves(cleaned(n)) if w == "jarh" else [n]
            for x in parts:
                add(w, rid, o, side, it["n"], x)

    for w, recs in (("tarikhislam", ti), ("jarh", jarh)):
        for r in recs:
            pid = solid.get(r["id"])
            o = at.get(pid) if pid else at.get(r["id"])
            for side in SIDES:
                from_items(w, r["id"], o, entry_person(r), r.get(side) or [], side)
    for r in load("tahdhib-kamal.jsonl"):
        for side in SIDES:
            from_items("tk", r["id"], at[r["id"]], ents[at[r["id"]]], r[side], side)
    for sid, r in facts.items():
        o = by_siyar.get(sid)
        if o is None:
            mute["Siyar entry without a person"] += 1
            continue
        for side in SIDES:
            for g in r[side] or []:
                for x in g["names"]:
                    n = x["n"]
                    if cleaned(n) in FATHER:
                        n = " بن ".join(ents[o]["chain"][1:])
                    add("siyar", sid, o, side, x["n"], n, x.get("full"))
    print(f"{len(people):,} people ({len(twin):,} with a possible twin); {len(men):,} names "
          f"{dict(Counter(m[0] for m in men))}; left out {dict(mute)}  [{time.time()-t0:.0f}s]")

    # ---- who could each name be, and who names whom back -------------------
    todo = sorted({m[5] for m in men} | {cleaned(m[6]) for m in men if m[6]})
    random.Random(0).shuffle(todo)  # so that every part takes about as long
    with Pool(6, initializer=index, initargs=(ents,)) as procs:
        for part in procs.imap_unordered(fit_all, [todo[k::48] for k in range(48)]):
            cache.update(part)
    print(f"names compared [{time.time()-t0:.0f}s]")
    ranked = {n: sorted(f.items(), key=lambda kv: -kv[1]) for n, f in cache.items()}
    # each person's lists, by the ism or kunya a listed name opens with
    said: dict[str, dict[int, dict[str, list[str]]]] = {s: defaultdict(lambda: defaultdict(list)) for s in SIDES}
    opens = {}
    for w, rid, o, side, shown, f, full in men:
        if f not in opens:
            m = person(TITLES.get(f, f))
            opens[f] = m["chain"][0] if m["chain"] else m["kunya"]
        if o is not None:
            said[side][o][opens[f]].append(f)
    keys = [({e["chain"][0]} if e["chain"] else set()) | e["kunyas"] for e in ents]

    def named_back(i: int, side: str, o: int) -> bool:
        """Does person i list a name on that side that could be person o?"""
        his = said[side].get(i)
        return bool(his) and any(o in cache[f] for k in keys[o] if k in his for f in his[k])

    known = {s: defaultdict(set) for s in SIDES}
    tk_how = {}
    for l in load("tk-edges.jsonl"):
        t, s = at[l["teacher"]], at[l["student"]]
        tk_how[t, s] = l["how"]
        if l["how"] == "both":
            known["teachers"][s].add(t)
            known["students"][t].add(s)
    of_hkg = defaultdict(list)
    for i, p in enumerate(people):
        if p["hkg"]:
            of_hkg[p["hkg"]].append(i)
    chains: dict[tuple[int, int], int] = {}
    for l in (D / "hkg-edges.tsv").read_text(encoding="utf-8").splitlines()[1:]:
        a, b, n = l.split("\t")[:3]
        for t in of_hkg.get(a, ()):
            for s in of_hkg.get(b, ()):
                chains[t, s] = int(n)
                known["teachers"][s].add(t)
                known["students"][t].add(s)
    tokset = [(toks(p["name"]), e["words"] | {w for k in e["kunyas"] for w in k.split()}
               | {x[0] for a in p["also"] if len(x := toks(a)) == 1})
              for p, e in zip(people, ents)]

    every = [frozenset(line) | words | {"بن"} for line, words in tokset]
    called = [{toks(a) for a in p["also"]} for p in people]
    cut = {f: toks(f) for f in cache}

    def loosely(f: str, i: int) -> bool:
        """Could a short name be this person? "ابن المبارك", "الزهري"."""
        a = cut[f]
        if a in called[i]:
            return True
        if not every[i].issuperset(a):
            return False
        line, words = tokset[i]
        if a[0] == "بن":
            return within(a, line[1:])
        return within(a, line) or all(t in words or t in line for t in a)

    def pick(top, floor: float) -> int | None:
        """The one person clearly ahead. `top` runs from the best fit down."""
        best, group = None, set()
        for i, f in top:
            if best is None:
                if f < floor:
                    return None
                best = f
            elif best - f >= 1:
                break
            group.add(i)
        # an entry of Tarikh al-Islam and the backbone person it may well be
        group = {twin.get(i, i) for i in group} if len(group) > 1 else group
        return group.pop() if len(group) == 1 else None

    res: list[tuple[str, int] | None] = [None] * len(men)
    why: dict[str, Counter] = defaultdict(Counter)
    dated_out = Counter()
    blind: dict[str, Counter] = defaultdict(Counter)
    blind_pairs: dict[str, list[tuple[int, int]]] = defaultdict(list)
    first_why: dict[int, str] = {}
    for k, (w, rid, o, side, shown, f, full) in enumerate(men):
        if w == "tk":
            continue  # settled by resolve_tahdhib_links.py
        c = ranked[f]
        back = []
        q: set[int] = set()
        x_full = None
        if o is not None:
            def ok(i: int) -> bool:
                return i != o and (alive(i, o) if side == "teachers" else alive(o, i))

            def near(i: int) -> bool:
                return i != o and (alive(i, o, 20, 95) if side == "teachers" else alive(o, i, 20, 95))
            back = [(i, s) for i, s in c if ok(i) and named_back(i, OTHER[side], o)]
            one = [i for i, _ in c[:2] if i != o]
            if len(c) == 1 and one and c[0][1] >= 3 and died[one[0]] and died[o]:
                dated_out[ok(one[0])] += 1
            c = [(i, s) for i, s in c if near(i)]
            q = {i for i in known[side][o] if (i in cache[f] or loosely(f, i)) and ok(i)}
            if full:
                # the reader's fuller form decides only among people the printed name allows
                x_full = pick([(i, s) for i, s in ranked[cleaned(full)] if (i in cache[f] or loosely(f, i)) and near(i)], 3)
        x_back, x_name = pick(back, 2) if back else None, pick(c, 3)
        if o is not None:
            # each rule on its own, before any other rule has a say
            for rule, x in (("both", x_back), ("name", x_name), ("fuller", x_full)):
                if x is not None:
                    blind_pairs[rule].append((x, o) if side == "teachers" else (o, x))
                    if len(q) == 1:
                        blind[rule][x in q] += 1
        if x_back is not None:
            res[k] = ("both", x_back)
        elif len(q) == 1:
            res[k] = ("known", next(iter(q)))
        elif not back and x_name is not None:
            res[k] = ("name", x_name)
        elif x_full is not None:
            res[k] = ("fuller", x_full)
        else:
            first_why[k] = "ambiguous" if c or q else "outside"
            why[w][first_why[k]] += 1
            continue
        why[w][res[k][0]] += 1
    print(f"first pass done [{time.time()-t0:.0f}s]")

    # ---- short names: what do they usually mean? ---------------------------
    usual: dict[str, Counter] = defaultdict(Counter)
    for m, r in zip(men, res):
        if r and r[0] in ("both", "known", "fuller"):
            usual[m[5]][r[1]] += 1

    def meaning(side: str, f: str, o: int | None, minus: int | None = None) -> int | None:
        c = Counter({i: n - (i == minus) for i, n in usual[f].items()
                     if o is None or (alive(i, o, 20, 95) if side == "teachers" else alive(o, i, 20, 95))})
        n = sum(c.values())
        if n < 5:
            return None
        i, top = c.most_common(1)[0]
        return i if top >= 0.9 * n else None

    left_out = Counter()
    for m, r in zip(men, res):
        if r and r[0] in ("both", "known") and m[2] is not None:
            g = meaning(m[3], m[5], m[2], r[1])
            if g is not None:
                left_out[g == r[1]] += 1
    for k, m in enumerate(men):
        if res[k] is None and m[0] != "tk":
            g = meaning(m[3], m[5], m[2])
            if g is not None and g != m[2]:
                res[k] = ("usual", g)
                why[m[0]]["usual"] += 1
                why[m[0]][first_why.pop(k)] -= 1

    with (D / "names-usual.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for f, c in sorted(usual.items(), key=lambda kv: -sum(kv[1].values())):
            if sum(c.values()) >= 5:
                fh.write(json.dumps({"name": f, "means": [[people[i]["person"], people[i]["name"][:60], n]
                                                                          for i, n in c.most_common(4)]}, ensure_ascii=False) + "\n")

    # ---- relations ---------------------------------------------------------
    rel: dict[tuple[str, str], dict] = {}
    for (t, s), how in tk_how.items():
        rel[people[t]["person"], people[s]["person"]] = {"how": "both" if how == "both" else "name", "tk": how,
                                                         "chains": chains.get((t, s), 0), "sources": []}
    new = Counter()
    for m, r in zip(men, res):
        if not r:
            continue
        w, rid, o, side, shown, f, full = m
        me = people[o]["person"] if o is not None else rid
        you = people[r[1]]["person"]
        key = (you, me) if side == "teachers" else (me, you)
        e = rel.get(key)
        if e is None:
            e = rel[key] = {"how": r[0], "tk": None, "sources": [],
                            "chains": chains.get((r[1], o) if side == "teachers" else (o, r[1]), 0) if o is not None else 0}
            new[w] += 1
        elif RANK[r[0]] > RANK[e["how"]]:
            e["how"] = r[0]
        e["sources"].append({"id": rid, "side": side, "n": shown})
    extra = {rid for (a, b) in rel for rid in (a, b) if rid not in at}
    with (D / "people.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for p in people:
            fh.write(json.dumps(p, ensure_ascii=False) + "\n")
        for r in jarh:
            if r["id"] in extra:
                fh.write(json.dumps({"person": r["id"], "tk": None, "taqrib": None, "hkg": None, "siyar": None,
                                     "name": r["name"], "header": r["header"], "tabaqa": None, "years": [],
                                     "female": r["female"], "died": None, "born": None, "maybe": weak.get(r["id"])},
                                    ensure_ascii=False) + "\n")
    with (D / "relations.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for (t, s), e in sorted(rel.items()):
            fh.write(json.dumps({"teacher": t, "student": s, **e}, ensure_ascii=False) + "\n")

    left = Counter((first_why[k], m[0], m[3], m[5]) for k, m in enumerate(men) if k in first_why)
    with (D / "names-open.tsv").open("w", encoding="utf-8", newline="\n") as fh:
        fh.write("n\twhy\twork\tside\tname\n")
        for k, n in left.most_common():
            fh.write("\t".join((str(n), *k)) + "\n")

    # ---- report ------------------------------------------------------------
    for w, c in why.items():
        n = sum(c.values())
        print(f"{w}: {n:,} names: " + ", ".join(f"{k} {v:,} ({100*v/n:.0f}%)" for k, v in c.most_common()))
    print(f"relations {len(rel):,}", dict(Counter(e["how"] for e in rel.values())),
          f"| new beyond Tahdhib al-Kamal {sum(new.values()):,}",
          f"| in two or more works {sum(len({s['id'].split('-')[0] for s in e['sources']}) + bool(e['tk']) > 1 for e in rel.values()):,}")
    print(f"people with at least one relation {len({x for k in rel for x in k}):,} (+{len(extra):,} only in al-Jarh)")

    def check(ps: list[tuple[int, int]]) -> str:
        ps = list(set(ps))
        h = [(t, s) in chains for t, s in ps if people[t]["hkg"] and people[s]["hkg"]]
        k = [(t, s) in tk_how for t, s in ps if people[t]["tk"] and people[s]["tk"]]
        return (f"{len(ps):7,} pairs; in the isnads {100*sum(h)/max(len(h),1):.0f}% of {len(h):,}; "
                f"in Tahdhib al-Kamal {100*sum(k)/max(len(k),1):.0f}% of {len(k):,}")
    print("each rule on its own, over all names it can settle (nothing else consulted):")
    for rule in ("both", "name", "fuller"):
        b = blind[rule]
        print(f"  {rule:6} where the isnads or Tahdhib al-Kamal point to one person: the same one "
              f"{b[True]:,}/{sum(b.values()):,} ({100*b[True]/max(sum(b.values()),1):.1f}%)")
        print("        ", check(blind_pairs[rule]))
    allp = [x for v in blind_pairs.values() for x in v]
    ts, ss = [x[0] for x in allp], [x[1] for x in allp]
    random.Random(1).shuffle(ss)
    print("  random pairs:", check(list(zip(ts, ss))[:60000]))
    print(f"unique full names that the date rule rejects: {dated_out[False]:,}/{sum(dated_out.values()):,} "
          f"({100*dated_out[False]/max(sum(dated_out.values()),1):.1f}%)")
    print(f"short names, each hidden in turn: {left_out[True]:,}/{sum(left_out.values()):,} predicted right "
          f"({100*left_out[True]/max(sum(left_out.values()),1):.1f}%)")
    print(f"[{time.time()-t0:.0f}s]")


if __name__ == "__main__":
    main()
