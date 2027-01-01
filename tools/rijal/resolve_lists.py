# -*- coding: utf-8 -*-
"""
Turn the names of lists-text.jsonl (read_lists.py) into people of persons.jsonl.

resolve_names.py did this for the four books with orderly lists, before the books
were joined. Here the people are the joined ones, and every owner is known. Each
name is tried in this order; the relation keeps how it was settled:

  both    the name fits a person whose own list, in any book, names the owner back
  known   it fits exactly one of the people already known as his teacher/student
  name    two names or more that only one person of the time fits, and no better-known
          man nearly as well
  fame    several fit, but one of them has at least 15 times the relations of any other
  usual   a short name that meant this person nine times in ten where it was settled

A man goes by other names than his first line too: "إسحاق بن راهويه" is Ishaq b. Ibrahim
(`lines` of persons.jsonl). If a far better-known man of the name is out by his dates, an
undated namesake does not get the name: more often a date or the list is read wrongly.

A kunya with a nisba ("ابو ادريس الخولاني") is read as just that and the nisba must fit. For
such a name `both` comes after `usual`, unless the two are already known to be linked.

Dates: a teacher who died more than 100 years before the student, or a student who
died more than 45 years before the teacher, is out (95 and 20 where only the name
speaks). Who has no death year gets the span of the books that list him.

Checks: every rule is run without the known relations and compared with them; the
settled pairs are looked up in Tahdhib al-Kamal and the isnads, book by book, beside
random pairs; short names are hidden in turn.

Output: .rijal-sources/derived/lists-relations.jsonl {teacher, student, how, id, side, n}
        .rijal-sources/derived/lists-open.tsv        what stayed a name

Usage:
    python -X utf8 tools/rijal/resolve_lists.py
"""

from __future__ import annotations

import json
import random
import re
import sys
import time
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from company import siyar_facts, toks, within  # noqa: E402
from join_people import SAME, SPAN  # noqa: E402
from resolve_names import FATHER, JARH, PROPHET, REMARK, cleaned  # noqa: E402
from resolve_tahdhib_links import TITLES, fit, fold, person  # noqa: E402

D = Path(__file__).resolve().parents[2] / ".rijal-sources" / "derived"
SIDES = ("teachers", "students")
OTHER = {"teachers": "students", "students": "teachers"}
# Ibn Hibban's four generations, by volume
THIQAT = {"03": (0, 115), "04": (20, 170), "05": (20, 170), "06": (70, 215), "07": (70, 215), "08": (140, 335), "09": (140, 335)}
FAME, MANY = 15, 15


def load(name: str) -> list[dict]:
    with (D / name).open(encoding="utf-8") as fh:
        return [json.loads(l) for l in fh]


def span(p: dict) -> list[int] | None:
    if p["died"]:
        return p["died"]
    lo, hi = 0, 2000
    for e, _ in p["entries"]:
        w = e.split("-")[0]
        a, b = THIQAT.get(e.split("-v")[1][:2], (0, 335)) if w == "ibnhibban_thiqat" else SPAN.get(w, (0, 2000))
        lo, hi = max(lo, a), min(hi, b)
    return [lo, hi] if lo < hi < 1000 else None


def same_spelling(f: str) -> str:
    return " ".join(SAME.get(t, t) for t in f.split())


def nisbas_of(people: list[dict]) -> set[str]:
    """Words such as "الخولاني" that are a nisba far more often than somebody's name ("الحسن")."""
    nis = Counter(w for p in people for w in p["nisbas"] if w.startswith("ال") and len(w) > 4)
    ism = Counter("ال" + p["chain"][0] for p in people if len(p["chain"]) > 1)
    return {w for w, n in nis.items() if n >= 3 and n > 5 * ism[w]}


def read_name(f: str, nisbas: set[str]) -> dict:
    """`person` takes the word after a kunya for the name: in "ابو ادريس الخولاني" it is the nisba."""
    m = person(TITLES.get(f, f))
    if m["kunya"] and len(m["chain"]) == 1 and "ال" + m["chain"][0] in nisbas and " ال" + m["chain"][0] in f:
        m = {**m, "chain": [], "words": m["words"] | {"ال" + m["chain"][0]}, "nisba": "ال" + m["chain"][0]}
    return m


def fits(m: dict, e: dict) -> float:
    """`fit`, but a kunya with a nisba is as good as a name with a father, and both have
    to be his, not the slip of one book."""
    if "nisba" not in m:
        return fit(m, e)
    return fit(m, e) + 1 if m["nisba"] in e["words"] and not e["once"] & {m["nisba"], m["kunya"]} else 0


# ---- one process ------------------------------------------------------------
G: dict = {}


def init() -> None:
    people = load("persons.jsonl")
    base = {b["person"]: b for b in load("people.jsonl")}
    nisbas = nisbas_of(people)
    ents, said_also = [], []
    for p in people:
        c = p["chain"]
        also = [a for i in [p["id"], *p["also"]] for a in (base.get(i) or {}).get("also") or []]
        words = set(p["nisbas"]) | {t for a in also for t in fold(a).split() if t.startswith("ال") and len(t) > 3}
        if len(c) == 1 and "ال" + c[0] in nisbas:
            words.add("ال" + c[0])  # so was the heading of his entry read
        ents.append({"chain": c, "kunyas": set(p["kunyas"]), "words": words, "once": set(p.get("once") or []), "by_kunya": bool(c) and c[0].startswith("ابو ")})
        said_also.append({toks(a) for a in also})
    # a further entry for each other line of his, which leads to the same man
    owner = list(range(len(ents)))
    lines = [[p["chain"]] for p in people]
    for i, p in enumerate(people):
        for c in p.get("lines") or []:
            ents.append({**ents[i], "chain": c})
            owner.append(i)
            lines[i].append(c)
    by2, dad, byw, byk, single = (defaultdict(set) for _ in range(5))
    for i, e in enumerate(ents):
        c = e["chain"]
        for k in e["kunyas"]:
            byk[k].add(i)
        if not c:
            continue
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
    line = [toks(" بن ".join(e["chain"])) for e in ents]
    loose = [e["words"] | {w for k in e["kunyas"] for w in k.split()} | {x[0] for x in a if len(x) == 1} for e, a in zip(ents, said_also)]
    work = json.loads((D / "cache-lists-work.json").read_text(encoding="utf-8"))
    said = {s: {int(o): v for o, v in work["said"][s].items()} for s in SIDES}
    known = {s: {int(o): v for o, v in work["known"][s].items()} for s in SIDES}
    G.update(ents=ents, ix=(by2, dad, byw, byk, single), line=line, loose=loose, called=said_also, said=said, known=known,
             died=work["died"], size=work["size"], dated=[bool(p["died"]) for p in people], owner=owner, lines=lines, nisbas=nisbas, memo={}, names={},
             keys=[({e["chain"][0]} if e["chain"] else set()) | e["kunyas"] for e in ents])


def parsed(f: str) -> dict:
    m = G["names"].get(f)
    if m is None:
        m = G["names"][f] = read_name(f, G["nisbas"])
    return m


def everyone(m: dict) -> list[tuple[int, float]]:
    by2, dad, byw, byk, single = G["ix"]
    c, pool = m["chain"], set()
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
    ents, owner, best = G["ents"], G["owner"], {}
    for i in pool:
        if (s := fits(m, ents[i])) > best.get(owner[i], 0):
            best[owner[i]] = s
    return sorted(best.items(), key=lambda x: (-x[1], x[0]))


def alive(t: int, s: int, before: int, after: int) -> bool:
    a, b = G["died"][t], G["died"][s]
    return not a or not b or b[1] >= a[0] - before and b[0] <= a[1] + after


def back(i: int, side: str, o: int) -> bool:
    """Does person i list, on that side, a name that could be person o?"""
    his = G["said"][side].get(i)
    if not his:
        return False
    for k in G["keys"][o]:
        for f in his.get(k, ()):
            v = G["memo"].get((f, o))
            if v is None:
                v = G["memo"][f, o] = any(fits(parsed(f), {**G["ents"][o], "chain": c}) > 0 for c in G["lines"][o])
            if v:
                return True
    return False


def loosely(a: tuple, i: int) -> bool:
    if a in G["called"][i]:
        return True
    line, words = G["line"][i], G["loose"][i]
    if a[0] == "بن":
        return within(a, line[1:])
    return within(a, line) or all(t in words or t in line for t in a)


def answered(m: dict, i: int) -> bool:
    """False if the name gives a father, grandfather or byname that this person, as the
    books name him, does not have: "Ja'far b. 'Asim b. 'Umar" is not Ja'far b. 'Umar."""
    words, a = G["ents"][i]["words"], m["chain"]
    return any(len(a) <= len(b) or len(b) < 2 or a[:len(b)] == b and (len(b) > 2 or any(x in words or "ال" + x in words for x in a[2:])) for b in G["lines"][i])


def lead(top: list[tuple[int, float]], floor: float) -> list[int]:
    """Everyone within one point of the best fit."""
    return [i for i, s in top if top[0][1] - s < 1] if top and top[0][1] >= floor else []


def settle(job: tuple[str, list[tuple[int, str]]]) -> tuple[str, list[tuple]]:
    """[(both, known (list), name, fame)] for every owner and side of one name."""
    f, asks = job
    m, a = parsed(f), toks(f)
    if not a:
        return f, [(None, [], None, None)] * len(asks)
    c = everyone(m)
    cs = {i for i, _ in c}
    out = []
    for o, side in asks:
        def ok(i: int, before: int = 45, after: int = 100) -> bool:
            return i != o and (alive(i, o, before, after) if side == "teachers" else alive(o, i, before, after))
        b = lead([(i, s) for i, s in c if ok(i) and back(i, OTHER[side], o)], 2) if len(c) < 3000 else []
        q = [i for i in G["known"][side].get(o, ()) if (i in cs or loosely(a, i)) and ok(i)]
        top = lead([(i, s) for i, s in c if ok(i, 20, 95)], 3)
        name = fame = None
        if len(top) == 1:
            name = top[0]
        elif top:
            by = sorted(((G["size"][i] - (i in q), i) for i in top), reverse=True)
            if by[0][0] >= MANY and by[0][0] >= FAME * max(1, by[1][0]):
                fame = by[0][1]
        # one name alone, or a better-known man who fits nearly as well: leave it open
        if name is not None:
            best = next(s for i, s in c if i == name)
            size = G["size"][name] - (name in q)
            rest = max((G["size"][i] - (i in q) for i, s in c if i != name and best - s <= 2.5 and ok(i, 20, 95)), default=0)
            if len(m["chain"]) < 2 and m["kunya"] and m["words"] and size >= 3 * FAME * max(1, rest):
                fame = name  # "أبو إدريس الخولاني", and nobody else is
            if not G["dated"][name] and any(best - s <= 2.5 and G["size"][i] >= max(MANY, FAME * size) for i, s in c if i not in (name, o)):
                name = fame = None
        if name is not None:
            if len(m["chain"]) < 2 or any(best - s <= 2.5 and G["size"][i] - (i in q) > G["size"][name] - (name in q) and ok(i, 20, 95) for i, s in c if i != name):
                name = None
        if name is not None and not answered(m, name):
            name = None
        if fame is not None and not answered(m, fame):
            fame = None
        # "Ahmad b. Hanbal" skips his father, as people did; but not if another man's father
        # has the name: "'Amr b. Dinar" is not 'Amr b. 'Uthman b. ... b. Dinar
        line = m["chain"]
        if len(line) > 1:
            for x in {name, fame} - {None}:
                e = G["lines"][x]
                if all(len(k) < 2 for k in e) or not any(k[1:2] == line[1:2] for k in e) and any(i != x and G["ents"][i]["chain"][1:2] == line[1:2] and ok(i, 20, 95) for i, _ in c):
                    name, fame = (None if v == x else v for v in (name, fame))
        elif fame is not None and len(top) > 1 and by[0][0] < 3 * FAME * max(1, by[1][0]):
            fame = None  # one name alone: he has to be far better known still
        out.append((b[0] if len(b) == 1 else None, q, name, fame))
    return f, out


# ---- the whole ---------------------------------------------------------------
def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    t0 = time.time()
    people = load("persons.jsonl")
    at = {i: n for n, p in enumerate(people) for i in [p["id"], *p["also"], *(e for e, _ in p["entries"])]}
    chain = [p["chain"] for p in people]
    first = Counter(c[0].split()[0] for c in chain if c)
    first = {w for w, n in first.items() if n >= 3}
    mute: Counter = Counter()
    men: list[tuple[str, str, int, str, str, str]] = []  # work, entry, owner, side, printed, folded

    def halves(f: str) -> list[str]:
        ts = f.split()
        for k in range(1, len(ts)):
            if ts[k][0] == "و" and len(ts[k]) > 3 and ts[k] not in first and (ts[k][1:] in first or ts[k][1:] in ("ابن", "ابو", "ابي", "ابا")) and ts[k - 1] != "بن":
                return [" ".join(ts[:k]), *halves(" ".join([{"ابي": "ابو", "ابا": "ابو"}.get(ts[k][1:], ts[k][1:]), *ts[k + 1:]]))]
        return [f]

    def add(w: str, rid: str, o: int, side: str, it: dict, text: bool) -> None:
        n, rel = it["n"], it.get("rel")
        c = chain[o]
        own = cleaned(it.get("n_only") or "")
        if rel == "father" and not own or cleaned(n) in FATHER:
            n = " بن ".join(c[1:])
        elif rel in ("son", "daughter") and own and len(own.split()) <= 2 and " بن" not in own:
            n = f"{own} بن {' بن '.join(c)}"
        elif rel == "brother" and own and len(own.split()) <= 2 and " بن" not in own and len(c) > 1:
            n = f"{own} بن {' بن '.join(c[1:])}"
        elif rel:
            n = own
        f = cleaned(n)
        if w == "jarh":
            f = REMARK.sub("", f)
            if side == "students":
                f = JARH.get(f, f)
        for f in halves(f):
            f = same_spelling(f)
            ts = f.split()
            if ts and ts[0] not in first and ts[0].endswith("ا") and ts[0][:-1] in first:  # "سمع مكحولا"
                f = " ".join([ts[0][:-1], *ts[1:]])
            if not f or len(f) < 3:
                mute["no name"] += 1
            elif any(f == p or f.startswith(p + " ") for p in PROPHET):
                mute["the Prophet"] += 1
            else:
                men.append((w if text else "-" + w, rid, o, side, it["n"], f))

    for r in load("lists-text.jsonl"):
        o = at.get(r["id"])
        if o is None:
            mute["entry without a person"] += 1
            continue
        seen = set()
        for g in r["lists"]:
            for it in g["items"]:
                if (g["side"], it["n"]) not in seen:
                    seen.add((g["side"], it["n"]))
                    add(r["work"], r["id"], o, g["side"], it, True)
    n_text = len(men)
    # the orderly lists: only so that they can name someone back
    for w in ("tarikhislam", "jarh"):
        for r in load(f"works/{w}.jsonl"):
            if (o := at.get(r["id"])) is not None:
                for s in SIDES:
                    for it in r.get(s) or []:
                        add(w, r["id"], o, s, it, False)
    for r in load("tahdhib-kamal.jsonl"):
        if (o := at.get(r["id"])) is not None:
            for s in SIDES:
                for it in r[s]:
                    add("tk", r["id"], o, s, it, False)
    siyar = {b["siyar"]: b["person"] for b in load("people.jsonl") if b["siyar"]}
    for sid, r in siyar_facts().items():
        if (o := at.get(siyar.get(sid, ""))) is not None:
            for s in SIDES:
                for g in r[s] or []:
                    for x in g["names"]:
                        add("siyar", sid, o, s, {"n": x["n"]}, False)

    known = {s: defaultdict(set) for s in SIDES}
    pairs: dict[tuple[int, int], str] = {}
    for r in load("relations.jsonl"):
        t, s = at.get(r["teacher"]), at.get(r["student"])
        if t is not None and s is not None and t != s:
            known["teachers"][s].add(t)
            known["students"][t].add(s)
            pairs[t, s] = "tk" if r["tk"] else pairs.get((t, s), "other")
    hkg = defaultdict(set)
    for b in load("people.jsonl"):
        if b["hkg"] and b["person"] in at:
            hkg[b["hkg"]].add(at[b["person"]])
    for l in (D / "hkg-edges.tsv").read_text(encoding="utf-8").splitlines()[1:]:
        a, b = l.split("\t")[:2]
        for t in hkg.get(a, ()):
            for s in hkg.get(b, ()):
                if t != s:
                    known["teachers"][s].add(t)
                    known["students"][t].add(s)
                    pairs.setdefault((t, s), "isnad")
    size = [len(known["teachers"].get(i, ())) + len(known["students"].get(i, ())) for i in range(len(people))]

    said = {s: defaultdict(lambda: defaultdict(set)) for s in SIDES}
    opens: dict[str, str] = {}
    nisbas = nisbas_of(people)
    for w, rid, o, side, shown, f in men:
        if f not in opens:
            m = read_name(f, nisbas)
            opens[f] = (m["chain"][0] if m["chain"] else m["kunya"]) or ""
        said[side][o][opens[f]].add(f)
    (D / "cache-lists-work.json").write_text(json.dumps({
        "said": {s: {o: {k: sorted(v) for k, v in d.items()} for o, d in said[s].items()} for s in SIDES},
        "known": {s: {o: sorted(v) for o, v in known[s].items()} for s in SIDES},
        "died": [span(p) for p in people], "size": size}, ensure_ascii=False), encoding="utf-8")
    text = men[:n_text]
    asks: dict[str, dict[tuple[int, str], int]] = defaultdict(dict)
    for w, rid, o, side, shown, f in text:
        asks[f].setdefault((o, side), len(asks[f]))
    print(f"{len(people):,} people; {len(text):,} names in running text ({len(asks):,} different), {len(men) - n_text:,} in the orderly lists; left out {dict(mute)} [{time.time() - t0:.0f}s]")

    got: dict[str, list[tuple]] = {}
    todo = [(f, list(a)) for f, a in asks.items()]
    random.Random(0).shuffle(todo)
    # an executor, not a Pool: a Pool restarts workers that fail to start, for ever
    with ProcessPoolExecutor(10, initializer=init) as pool:
        for f, r in pool.map(settle, todo, chunksize=300):
            got[f] = r
    (D / "cache-lists-work.json").unlink()
    print(f"names compared [{time.time() - t0:.0f}s]")

    res: list[tuple[str, int] | None] = []
    blind: dict[str, Counter] = defaultdict(Counter)
    last: dict[int, int] = {}
    for w, rid, o, side, shown, f in text:
        b, q, name, fame = got[f][asks[f][o, side]]
        for rule, x in (("both", b), ("name", name), ("fame", fame)):
            if x is not None and len(q) == 1:
                blind[rule][x == q[0]] += 1
        # a kunya and a nisba fit many: what the name usually means goes before a mutual mention
        if b is not None and b not in q and "nisba" in read_name(f, nisbas):
            last[len(res)], b = b, None
        res.append(("both", b) if b is not None else ("known", q[0]) if len(q) == 1 else ("name", name) if name is not None and not q
                   else ("fame", fame) if fame is not None and not q else None)
    usual: dict[str, Counter] = defaultdict(Counter)
    for m, r in zip(text, res):
        if r and r[0] in ("both", "known"):
            usual[m[5]][r[1]] += 1
    died = [span(p) for p in people]
    G["died"] = died

    def meaning(f: str, o: int, side: str, minus: int | None = None) -> int | None:
        c = {i: n - (i == minus) for i, n in usual[f].items() if i != o and (alive(i, o, 20, 95) if side == "teachers" else alive(o, i, 20, 95))}
        n = sum(c.values())
        if n < 5:
            return None
        i = max(c, key=c.get)
        return i if c[i] >= 0.9 * n else None
    hidden = Counter()
    for k, (m, r) in enumerate(zip(text, res)):
        if r and r[0] in ("both", "known"):
            g = meaning(m[5], m[2], m[3], r[1])
            if g is not None:
                hidden[g == r[1]] += 1
        elif r is None and (g := meaning(m[5], m[2], m[3])) is not None:
            res[k] = ("usual", g)
        elif r is None and k in last:
            res[k] = ("both", last[k])

    # ---- report ---------------------------------------------------------------
    print("each rule alone, where the known relations point to one person:")
    for rule, c in blind.items():
        print(f"  {rule:6} {c[True]:,}/{c.total():,} the same one ({100 * c[True] / max(c.total(), 1):.1f}%)")
    print(f"  usual  {hidden[True]:,}/{hidden.total():,} predicted when hidden ({100 * hidden[True] / max(hidden.total(), 1):.1f}%)")
    is_tk = [any(e.startswith("tk-") for e in [p["id"], *p["also"]]) for p in people]
    per: dict[str, Counter] = defaultdict(Counter)
    shown_pairs = defaultdict(list)
    for m, r in zip(text, res):
        per[m[0]][r[0] if r else "open"] += 1
        if r and r[0] != "known":
            t, s = (r[1], m[2]) if m[3] == "teachers" else (m[2], r[1])
            if is_tk[t] and is_tk[s]:
                per[m[0]]["both in Tahdhib"] += 1
                per[m[0]]["there too"] += (t, s) in pairs
                shown_pairs[r[0]].append((t, s))
    rng = random.Random(1)
    for rule, ps in shown_pairs.items():
        ps = sorted(set(ps))
        ss = [s for _, s in ps]
        rng.shuffle(ss)
        rand = [(t, s) for (t, _), s in zip(ps, ss)]
        print(f"  {rule:6} pairs of two men of Tahdhib al-Kamal: {len(ps):,}, known already {100 * sum(p in pairs for p in ps) / max(len(ps), 1):.0f}%, "
              f"random pairs {100 * sum(p in pairs for p in rand) / max(len(rand), 1):.0f}%")
    for w, c in sorted(per.items(), key=lambda kv: -sum(kv[1][x] for x in ("both", "known", "name", "fame", "usual", "open"))):
        n = sum(c[x] for x in ("both", "known", "name", "fame", "usual", "open"))
        print(f"{w:20} {n:7,}  " + " ".join(f"{x} {100 * c[x] / n:3.0f}%" for x in ("both", "known", "name", "fame", "usual", "open"))
              + (f"   in Tahdhib too {100 * c['there too'] / c['both in Tahdhib']:.0f}% of {c['both in Tahdhib']:,}" if c["both in Tahdhib"] else ""))

    with (D / "lists-relations.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for m, r in zip(text, res):
            if r and r[1] != m[2]:
                t, s = (r[1], m[2]) if m[3] == "teachers" else (m[2], r[1])
                fh.write(json.dumps({"teacher": people[t]["id"], "student": people[s]["id"], "how": r[0], "id": m[1], "side": m[3], "n": m[4]}, ensure_ascii=False) + "\n")
    left = Counter((m[0], m[3], m[5]) for m, r in zip(text, res) if not r)
    with (D / "lists-open.tsv").open("w", encoding="utf-8", newline="\n") as fh:
        for (w, s, f), n in left.most_common():
            fh.write(f"{n}\t{w}\t{s}\t{f}\n")
    rel = {(r[1], m[2]) if m[3] == "teachers" else (m[2], r[1]) for m, r in zip(text, res) if r}
    print(f"settled {sum(r is not None for r in res):,} of {len(res):,} names; {len(rel):,} relations, {len(rel - set(pairs)):,} of them new; "
          f"{len({x for p in rel for x in p}):,} people [{time.time() - t0:.0f}s]")


if __name__ == "__main__":
    main()
