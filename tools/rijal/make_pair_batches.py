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

Output: .rijal-sources/derived/pairs/batches/p0001.jsonl …  {k, a, b}

Usage:
    python -X utf8 tools/rijal/make_pair_batches.py [--hard | --round q [--lives]]
"""

from __future__ import annotations

import json
import random
import re
import sys
from collections import defaultdict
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
    for l in (D / "persons-open.tsv").read_text(encoding="utf-8").splitlines() if not only_lives else ():
        c = l.split("\t")
        a, b = of.get(c[2]), of.get(c[3])
        if c[0] in ("rival", "likely") and a and b and a != b and (min(a, b), max(a, b)) not in seen:
            seen.add((min(a, b), max(a, b)))
            rows.append({"kind": c[0], "score": float(c[1]), "a": a, "b": b})
    if letter != "p" and not only_lives:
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
    asked = [({"a": show(r["a"]), "b": show(r["b"])}, r) for r in rows]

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
    for x, y in twins[:few]:
        e = [e for e, _ in people[x]["entries"] if e in entry]
        controls.append(({"a": show(x, [rng.choice(e)]) if e else show(x), "b": show(y)}, {"kind": "control", "answer": "different", "a": x, "b": y}))

    n = max(1, round((len(asked) + len(controls)) / EACH))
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
