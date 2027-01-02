# -*- coding: utf-8 -*-
"""
Pack the pairs that join_people.py left open into batches for a reading model
(PAIRS_SPEC.md): are these two entries one person?

About one pair in ten is a control whose answer is known, unmarked:
  same       an entry whose link to its person rests on a death year or a full name,
             shown against the rest of that person
  different  two people of the backbone with the same name and father's name
The key stays in pairs/key.jsonl, which the reader is not told about.

`--hard` makes a test only (batches c0001 …, key-hard.jsonl): men of one name, father
and grandfather whom one book lists apart, each shown from another book, among
as many pairs that are known to be one person.

`--round q` makes a further round after a new joining (q0001 …, key-q.jsonl) from the
pairs that nobody has judged yet, and from people born in one year whose names or
death years make them look like one man (`dates`; join_people.py does not see births), or
who died in one year and whose fathers fit (`died`), or whose lines share the first four
names and little speaks against (`line`), or who share name, father, kunya, nisba and the
year of death while a further ancestor is spelt differently (`spelt`).

`--round w --lives` asks only about people whose life tells what an entry of somebody else
says (`life`): the two stood as one man when the life was read, and a later joining parted them.

`--round x --pieces` asks about people who are not on the map, being in too few books, and yet have
ten teachers and students or more: mostly pieces of well-known people (`piece`). Each is shown beside
the up to three people who fit best by name, year and the teachers and students they share
(`both heard from`, `both heard by`). The controls are made the same way; the different ones
are men of one name whom Tahdhib al-Kamal lists apart although they share teachers or students.

`--round y --namesakes` asks about small records, with fewer than ten teachers and students, that are
known by the same short name as somebody with fifty or more (`namesake`): a piece of him, or another man
of that name. Who has no written life goes by the heading of his entry. With `--large` the
same is asked of records with ten or more, which may be well known themselves. In the controls one entry with as few links stands for the small record.

Output: .rijal-sources/derived/pairs/batches/p0001.jsonl …  {k, a, b}

Usage:
    python -X utf8 tools/rijal/make_pair_batches.py [--hard | --round q [--lives | --pieces | --namesakes [--large]]]
"""

from __future__ import annotations

import json
import math
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
D = REPO / ".rijal-sources" / "derived"
OUT = D / "pairs" / "batches"
EACH = 40


def load(name: str) -> list[dict]:
    with (D / name).open(encoding="utf-8") as fh:
        return [json.loads(l) for l in fh]


def same_birth(people: dict) -> list[tuple[str, str]]:
    """Two people with one ism born in one year, not both in one book, whose lines of fathers
    fit each other (the death year missing or different), or who died in one year too and
    share a kunya or nisba."""
    chain = {p["id"]: p["chain"] for p in load("persons.jsonl")}
    books = {i: {e.split("-")[0] for e, _ in p["entries"]} for i, p in people.items()}
    by = defaultdict(list)
    for p in people.values():
        c = chain.get(p["id"])
        if p["born"] and c:
            by[p["born"], c[0].split()[0], p["female"]].append(p["id"])
    out = []
    for ids in by.values():
        for n, x in enumerate(ids):
            for y in ids[n + 1:]:
                a, b = sorted((chain[x], chain[y]), key=len)
                dx, dy = people[x]["died"], people[y]["died"]
                d = max(0, dx[0] - dy[1], dy[0] - dx[1]) if dx and dy else None
                it = iter(b)
                fits = all(t in it for t in a)
                if books[x] & books[y] and not (fits and len(a) >= 2):
                    continue
                alike = set(people[x]["kunyas"]) & set(people[y]["kunyas"]) or set(people[x]["nisbas"]) & set(people[y]["nisbas"])
                if d is not None and d <= 1 and (fits or alike) or fits and (len(a) >= 3 or len(a) == 2 and (d is None or d in (10, 20, 30, 100))):
                    out.append((min(x, y), max(x, y)))
    return out


def same_death(people: dict) -> list[tuple[str, str]]:
    """Two people who died in one year, whose fathers fit and who share a kunya or nisba,
    but who stayed apart: mostly because one book lists him twice, which join_people.py will not decide alone."""
    chain = {p["id"]: p["chain"] for p in load("persons.jsonl")}
    by = defaultdict(set)
    for p in people.values():
        c = chain.get(p["id"])
        if p["died"] and c and len(c) >= 2:
            for y in range(p["died"][0], p["died"][1] + 2):
                by[y, c[0], p["female"]].add(p["id"])
    out = set()
    for ids in by.values():
        ids = sorted(ids)
        for n, x in enumerate(ids):
            for y in ids[n + 1:]:
                a, b = sorted((chain[x], chain[y]), key=len)
                it = iter(b)
                k = [set(people[x][w]) & set(people[y][w]) for w in ("kunyas", "nisbas")]
                if a[:2] == b[:2] and (any(k) or len(a) >= 4) and all(t in it for t in a):
                    out.add((x, y))
    return sorted(out)


def same_line(people: dict) -> list[tuple[str, str]]:
    """Two people whose first four names are the same and who share a kunya or nisba, or who
    share five names, unless both years are known and lie more than twelve apart. A year
    ten or a hundred off is most often a slip of one book, so those are asked too."""
    by = defaultdict(list)
    for p in load("persons.jsonl"):
        if len(p["chain"]) >= 4 and p["id"] in people:
            by[tuple(p["chain"][:4]), p["female"]].append(p)
    out = set()
    for g in by.values():
        for n, a in enumerate(g):
            for b in g[n + 1:]:
                x, y = people[a["id"]]["died"], people[b["id"]]["died"]
                d = max(0, x[0] - y[1], y[0] - x[1]) if x and y else 0
                alike = bool(set(a["kunyas"]) & set(b["kunyas"])) + bool(set(a["nisbas"]) & set(b["nisbas"]))
                same_book = {e.split("-")[0] for e, _ in a["entries"]} & {e.split("-")[0] for e, _ in b["entries"]}
                if (d <= 12 or d in (20, 100)) and (alike and not same_book or alike == 2 or a["chain"][:5] == b["chain"][:5] and len(a["chain"]) > 4 and not same_book):
                    out.add((min(a["id"], b["id"]), max(a["id"], b["id"])))
    return sorted(out)


def spelt(people: dict) -> list[tuple[str, str]]:
    """"مصعب بن سعد بن أبي قاوص" beside "بن أبي وقاص": one man, if all the rest agrees."""
    by = defaultdict(list)
    for p in load("persons.jsonl"):
        if len(p["chain"]) >= 2 and p["died"] and p["id"] in people:
            by[tuple(p["chain"][:2]), p["female"]].append(p)
    out = set()
    for g in by.values():
        for n, a in enumerate(g):
            for b in g[n + 1:]:
                if (max(a["died"][0] - b["died"][1], b["died"][0] - a["died"][1]) <= 2 and set(a["kunyas"]) & set(b["kunyas"])
                        and set(a["nisbas"]) & set(b["nisbas"])):
                    out.add((min(a["id"], b["id"]), max(a["id"], b["id"])))
    return sorted(out)


def lives_apart(of: dict[str, str]) -> list[tuple[str, str]]:
    """People of whom one's life cites an entry of the other."""
    out = set()
    for r in load("map-lives.jsonl"):
        for x in [r["birth"], r["death"], *(x for k in ("places", "offices", "kin", "met", "events", "works") for x in r[k])]:
            other = of.get((x or {}).get("src"))
            if other and other != r["person"]:
                out.add((min(r["person"], other), max(r["person"], other)))
    return sorted(out)


LINKS = 10  # teachers and students that make a record off the map worth a look


def circles() -> tuple[dict, dict]:
    """Teachers and students of everybody, and the same by the entry that names them."""
    whole, by_entry = (defaultdict(lambda: {"heard from": set(), "heard by": set()}) for _ in range(2))
    for r in load("map-relations.jsonl"):
        whole[r["student"]]["heard from"].add(r["teacher"])
        whole[r["teacher"]]["heard by"].add(r["student"])
        for x in r["sources"]:
            # `side` is what the entry lists: its own man's teachers, or his students
            me, you, w = (r["student"], r["teacher"], "heard from") if x["side"] == "teachers" else (r["teacher"], r["student"], "heard by")
            by_entry[x["id"]][w].add(you)
    return whole, by_entry


def plain(text: str) -> str:
    text = re.sub("[\u064b-\u0652\u0670\u0640]", "", text or "")
    for a, b in (("[أإآٱ]", "ا"), ("ى", "ي"), ("ة", "ه"), ("ؤ", "و"), ("ئ", "ي"), ("[^\\w ]", " ")):
        text = re.sub(a, b, text)
    return text


NO_NAME = {"بن", "ابن", "ابو", "ابي", "ابا", "ام", "بنت", "عبد", "مولي", "الله", "رضي", "عنه", "عنها"}


def pieces(people: dict, whole: dict) -> list[tuple[str, str]]:
    """A record off the map with many links, and who else it may belong to."""
    chain = {p["id"]: p["chain"] for p in load("persons.jsonl")}
    known = {x["person"]: plain(x["known"]) for x in load("map-lives.jsonl") if x["person"] in people}
    words = {i: set(plain(" ".join([p["name"], *p["kunyas"], *p["nisbas"], *p["bynames"], known.get(i, "")])).split()) - NO_NAME for i, p in people.items()}
    often = Counter(w for s in words.values() for w in s)
    rare = lambda w: math.log(len(people) / often[w])  # noqa: E731
    having = defaultdict(list)
    for i, s in words.items():
        for w in s:
            if often[w] < 6000:
                having[w].append(i)
    size = {i: sum(map(len, c.values())) for i, c in whole.items()}
    out = []
    for x in sorted(people):
        p = people[x]
        if p["books"] >= 2 or p.get("unnamed") or x not in known or p["teachers"] + p["students"] < LINKS:
            continue
        name = Counter()
        for w in words[x]:
            for y in having.get(w, ()):
                name[y] += rare(w)
        rows = []
        for y, n in name.items():
            q = people[y]
            if y == x:
                continue
            d = max(0, p["died"][0] - q["died"][1], q["died"][0] - p["died"][1]) if p["died"] and q["died"] else None
            if d is not None and d > 25:
                continue
            a, b = chain.get(x) or [""], chain.get(y) or [""]
            fit = 0.0
            if all(c[0] and not c[0].startswith(("ابو ", "ام ")) for c in (a, b)):
                fit = -3.5 if a[0] != b[0] else 0 if min(len(a), len(b)) < 2 else 3 if a[1] == b[1] else -2.5
            both = [z for w in ("heard from", "heard by") for z in whole[x][w] & whole[y][w]]
            score = (min(n, 14) + fit + min(3 * sum(1 / math.log(3 + size[z]) for z in both), 20)
                     + 2 * (known[x] == known.get(y)) - 3 * (p["female"] != q["female"]) + (0 if d is None else 2 if d <= 1 else -2 if d > 5 else 0))
            if score >= 12 or len(both) >= 3 and score >= 8:
                rows.append((-score, y))
        out += [(min(x, y), max(x, y)) for _, y in sorted(rows)[:3]]
    return sorted(set(out))


MANY = 50  # teachers and students of somebody well known


def namesakes(people: dict, whole: dict, large: bool) -> list[tuple[str, str]]:
    """A small record (or a large one), and everybody well known who goes by the same short name:
    the one of his life, or the heading of his entry."""
    size = {i: sum(map(len, c.values())) for i, c in whole.items()}
    known = {x["person"]: x["known"] for x in load("map-lives.jsonl")}
    by = defaultdict(set)
    for i, p in people.items():
        big = size.get(i, 0) >= MANY
        for name in {known.get(i) or p["name"], p["name"] if big else ""}:
            if not p.get("unnamed") and plain(name).strip():
                by[" ".join(plain(name).split())].add(i)
    return sorted({(min(x, y), max(x, y)) for g in by.values() for y in g if size.get(y, 0) >= MANY for x in g if x != y and (size.get(x, 0) >= LINKS) == large})


def hard(people: dict, entry: dict, show, rng: random.Random) -> None:
    chain = {p["id"]: p["chain"] for p in load("persons.jsonl")}
    alike = defaultdict(list)
    for i, c in chain.items():
        if len(c) >= 2:
            alike[tuple(c[:2])].append(i)
    asked = []
    for ids in alike.values():
        books = {i: {e.split("-")[0]: e for e, _ in people[i]["entries"] if e in entry} for i in ids}
        for n, x in enumerate(ids):
            for y in ids[n + 1:]:
                cx, cy = chain[x], chain[y]
                m = min(len(cx), len(cy), 4)
                dx, dy = people[x]["died"], people[y]["died"]
                if cx[:m] != cy[:m] or dx and dy and abs(dx[0] - dy[0]) > 40:
                    continue
                if set(books[x]) & set(books[y]) and len(set(books[x]) | set(books[y])) >= 2:
                    a = rng.choice(sorted(books[x]))
                    b = [k for k in sorted(books[y]) if k != a]
                    if b:
                        asked.append((max(len(cx), len(cy)), {"a": show(x, [books[x][a]]), "b": show(y, [books[y][rng.choice(b)]])},
                                      {"kind": f"hard {m} names", "answer": "different", "a": x, "b": y}))
    rng.shuffle(asked)
    print(f"{len(asked):,} pairs of namesakes listed apart by one book")
    pick = [(q, r) for _, q, r in asked[:140]]
    linked = [p for p in people.values() if p["books"] >= 3]
    rng.shuffle(linked)
    for p in linked[:140]:
        es = [e for e, _ in p["entries"] if e in entry]
        if len(es) >= 2:
            x, y = rng.sample(es, 2)
            pick.append(({"a": show(p["id"], [x]), "b": show(p["id"], [y])}, {"kind": "joined before", "answer": "same", "a": x, "b": y}))
    rng.shuffle(pick)
    with (D / "pairs" / "key-hard.jsonl").open("w", encoding="utf-8", newline="\n") as key:
        for i in range(0, len(pick), EACH):
            n = f"c{i // EACH + 1:04d}"
            with (OUT / f"{n}.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
                for k, (q, r) in enumerate(pick[i:i + EACH], 1):
                    fh.write(json.dumps({"k": k, **q}, ensure_ascii=False) + "\n")
                    key.write(json.dumps({"batch": n, "k": k, **r}, ensure_ascii=False) + "\n")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    rng = random.Random(12 if "--round" in sys.argv else 11)
    entry = {}
    for f in (D / "works").glob("*.jsonl"):
        for l in f.open(encoding="utf-8"):
            r = json.loads(l)
            entry[r["id"]] = (r["name"] or "", re.sub(r"\s+", " ", re.sub(r"<[^>]{1,40}>|#\d+#", " ", r["text"]))[:900])
    people = {p["id"]: p for p in load("map-people.jsonl")}
    near = defaultdict(lambda: {"heard from": [], "heard by": []})
    for r in load("map-relations.jsonl"):
        for me, you, w in ((r["student"], r["teacher"], "heard from"), (r["teacher"], r["student"], "heard by")):
            if you in people and len(near[me][w]) < 40:
                near[me][w].append((people[you]["books"], people[you]["name"][:40]))

    def show(pid: str, only: list[str] | None = None, without: str | None = None) -> dict:
        p = people[pid]
        es = only or [e for e, _ in p["entries"] if e != without]
        es = sorted((e for e in es if e in entry), key=lambda e: -min(len(entry[e][1]), 500))
        out = {"name": max((entry[e][0] for e in es), key=lambda n: (len(n) <= 90, len(n)), default=p["name"]), "books": len({e.split("-")[0] for e in es}),
               "texts": [{"book": e.split("-")[0], "text": entry[e][1][: 420 if k == 0 else 260]} for k, e in enumerate(es[:3])]}
        if not only:
            out["died"] = p["died"]
            if p["born"]:
                out["born"] = p["born"]
            for w, v in near[pid].items():
                if v:
                    out[w] = [n for _, n in sorted(v, key=lambda x: x[0])[:5]]
        return out

    ask_pieces = "--pieces" in sys.argv
    ask_namesakes = "--namesakes" in sys.argv
    large = ask_pieces or "--large" in sys.argv
    with_circles = ask_pieces or ask_namesakes
    whole, by_entry = circles() if with_circles else ({}, {})

    def shared(x: dict, y: dict) -> dict:
        """Whom both heard, and who heard both: how many, and the eight least known."""
        out = {}
        for w in ("heard from", "heard by"):
            both = sorted((z for z in x[w] & y[w] if z in people), key=lambda z: (people[z]["books"], z))
            out[f"both {w}"] = {"of a": len(x[w]), "of b": len(y[w]), "both": len(both), "such as": [people[z]["name"][:40] for z in both[:8]]}
        return out

    of = {i: p["id"] for p in people.values() for i in [p["id"], *p["also"], *(e for e, _ in p["entries"])]}
    letter = sys.argv[sys.argv.index("--round") + 1] if "--round" in sys.argv else "p"
    rows, seen = [], set()
    if letter != "p":
        for r in load("pairs/answers.jsonl"):
            a, b = of.get(r["a"], r["a"]), of.get(r["b"], r["b"])
            seen.add((min(a, b), max(a, b)))
    only_lives = "--lives" in sys.argv
    if only_lives:
        of |= {p["siyar"]: p["id"] for p in people.values() if p["siyar"]}
        rows = [{"kind": "life", "score": 0.0, "a": a, "b": b} for a, b in lives_apart(of) if (a, b) not in seen]
    if ask_pieces:
        rows = [{"kind": "piece", "score": 0.0, "a": a, "b": b} for a, b in pieces(people, whole) if (a, b) not in seen]
    if ask_namesakes:
        rows = [{"kind": "namesake", "score": 0.0, "a": a, "b": b} for a, b in namesakes(people, whole, large) if (a, b) not in seen]
    for l in (D / "persons-open.tsv").read_text(encoding="utf-8").splitlines() if not only_lives and not with_circles else ():
        c = l.split("\t")
        a, b = of.get(c[2]), of.get(c[3])
        if c[0] in ("rival", "likely") and a and b and a != b and (min(a, b), max(a, b)) not in seen:
            seen.add((min(a, b), max(a, b)))
            rows.append({"kind": c[0], "score": float(c[1]), "a": a, "b": b})
    if letter != "p" and not only_lives and not with_circles:
        for kind, pairs in (("dates", same_birth(people)), ("died", same_death(people)), ("line", same_line(people)), ("spelt", spelt(people))):
            for a, b in pairs:
                if (a, b) not in seen:
                    seen.add((a, b))
                    rows.append({"kind": kind, "score": 0.0, "a": a, "b": b})
    # one cluster's pairs stay together
    up: dict[str, str] = {}

    def top(x: str) -> str:
        while up.setdefault(x, x) != x:
            x = up[x]
        return x
    for r in rows:
        up[top(r["a"])] = top(r["b"])
    rows.sort(key=lambda r: (top(r["a"]), -r["score"]))
    asked = [({"a": show(r["a"]), "b": show(r["b"]), **(shared(whole[r["a"]], whole[r["b"]]) if with_circles else {})}, r) for r in rows]

    if "--hard" in sys.argv:
        return hard(people, entry, show, rng)

    # ---- controls ----
    grade = {}
    for f in ("links-works.jsonl",):
        for l in load(f):
            if l["grade"] in ("dated", "name"):
                grade[l["id"]] = l["person"]
    controls = []
    few = max(len(rows) // 20, 15)  # of each kind
    linked = [p for p in people.values() if p["tk"] and p["books"] >= 2]
    rng.shuffle(linked)
    if with_circles:
        for p in linked:
            if ask_namesakes and sum(map(len, whole[p["id"]].values())) < MANY:
                continue
            es = [e for e, _ in p["entries"] if grade.get(e) and e in entry and (sum(map(len, by_entry[e].values())) >= LINKS) == large]
            if len(es) >= 2:
                e = rng.choice(es)
                rest = {w: set().union(*(by_entry[k][w] for k, _ in p["entries"] if k != e)) for w in ("heard from", "heard by")}
                controls.append(({"a": show(p["id"], [e]), "b": show(p["id"], None, e), **shared(by_entry[e], rest)}, {"kind": "control", "answer": "same", "a": e, "b": p["id"]}))
            if len(controls) >= few:
                break
        linked = []
    for p in linked:
        es = [e for e, _ in p["entries"] if grade.get(e) and e in entry]
        if len(es) >= 2 and len(p["name"].split()) < 9:
            e = rng.choice(es)
            controls.append(({"a": show(p["id"], [e]), "b": show(p["id"], None, e)}, {"kind": "control", "answer": "same", "a": e, "b": p["id"]}))
        if len(controls) >= few:
            break
    by = defaultdict(list)
    for p in people.values():
        if p["tk"] and p["books"] >= 1:
            w = re.sub(r"\bابن\b", "بن", p["name"]).split(" بن ")
            if len(w) > 1:
                by[w[0], w[1].split(" ")[0] if not w[1].startswith("عبد ") else " ".join(w[1].split()[:2])].append(p["id"])
    twins = [(x, y) for v in by.values() for i, x in enumerate(v) for y in v[i + 1:]]
    rng.shuffle(twins)
    if ask_pieces:
        twins = [(x, y) for x, y in twins if sum(len(whole[x][w] & whole[y][w]) for w in ("heard from", "heard by")) >= 2]
        for x, y in twins[:few]:
            controls.append(({"a": show(x), "b": show(y), **shared(whole[x], whole[y])}, {"kind": "control", "answer": "different", "a": x, "b": y}))
        twins = []
    if ask_namesakes:
        for x, y in twins:
            if sum(map(len, whole[x].values())) > sum(map(len, whole[y].values())):
                x, y = y, x
            es = [e for e, _ in people[x]["entries"] if e in entry and (sum(map(len, by_entry[e].values())) >= LINKS) == large]
            if es and sum(map(len, whole[y].values())) >= MANY:
                e = rng.choice(es)
                controls.append(({"a": show(x, [e]), "b": show(y), **shared(by_entry[e], whole[y])}, {"kind": "control", "answer": "different", "a": e, "b": y}))
            if len(controls) >= 2 * few:
                break
        twins = []
    for x, y in twins[:few]:
        e = [e for e, _ in people[x]["entries"] if e in entry]
        controls.append(({"a": show(x, [rng.choice(e)]) if e else show(x), "b": show(y)}, {"kind": "control", "answer": "different", "a": x, "b": y}))

    n = max(1, round((len(asked) + len(controls)) / (EACH // 2 if large and ask_namesakes else EACH)))  # their texts and lists are longer
    batches = [[] for _ in range(n)]
    for i, x in enumerate(asked):
        batches[i * n // len(asked)].append(x)
    rng.shuffle(controls)
    for i, x in enumerate(controls):
        batches[i % n].insert(rng.randrange(len(batches[i % n]) + 1), x)
    OUT.mkdir(parents=True, exist_ok=True)
    (D / "pairs" / "extracted").mkdir(exist_ok=True)
    with (D / "pairs" / ("key.jsonl" if letter == "p" else f"key-{letter}.jsonl")).open("w", encoding="utf-8", newline="\n") as key:
        for i, b in enumerate(batches, 1):
            with (OUT / f"{letter}{i:04d}.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
                for k, (q, r) in enumerate(b, 1):
                    fh.write(json.dumps({"k": k, **q}, ensure_ascii=False) + "\n")
                    key.write(json.dumps({"batch": f"{letter}{i:04d}", "k": k, **r}, ensure_ascii=False) + "\n")
    size = [f.stat().st_size for f in OUT.glob(f"{letter}*.jsonl")]
    print(f"{len(asked):,} open pairs and {len(controls):,} controls in {n} batches, {sum(size) / n / 1000:.0f} kB each, largest {max(size) / 1000:.0f}")


if __name__ == "__main__":
    main()
