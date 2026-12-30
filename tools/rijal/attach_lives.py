# -*- coding: utf-8 -*-
"""
Lives: put what the reading models took from the books on the people of the map.
Two readings feed it: the Siyar facts (EXTRACTION_SPEC.md, with the names and
cards of CARD_SPEC.md) and the life facts of everybody else (LIFE_SPEC.md). Every
fact has a quote that was found in the text it cites.

Output, .rijal-sources/derived/:
  map-lives.jsonl  {person, known, en, card_ar, card_en, roles, madhhab, birth, death,
                    offices, kin, met, events, works, places, reader, from, mixed?}
                   each fact with `ev` (its words) and `src` (the entry)

  review-people.tsv  two men in one, impossible spans, and death years that disagree: for a human
  map-people.jsonl   gains the birth and death years that only the reader found
  map-relations.jsonl  `dates` judged again, with those years and the birth years

Checks printed: the death years and places the model read, against those that the
scripts took from other books.

Usage:
    python -X utf8 tools/rijal/attach_lives.py [--show N]
"""

from __future__ import annotations

import json
import random
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from company import siyar_facts  # noqa: E402
from connect_people import dates_fit  # noqa: E402
from places import fold  # noqa: E402
import validate_life  # noqa: E402

D = Path(__file__).resolve().parents[2] / ".rijal-sources" / "derived"
LISTS = ("places", "offices", "kin", "met", "events", "works")


def load(name: str) -> list[dict]:
    with (D / name).open(encoding="utf-8") as fh:
        return [json.loads(l) for l in fh]


def same_fact(k: str, a: dict, b: dict) -> bool:
    """Two readings of one person say the same thing: one town can be where he settled and
    where he died, and a man can be judge in two towns, so those are two facts."""
    f = lambda x, w: fold(str(x.get(w) or ""))  # noqa: E731
    if k == "places":
        return f(a, "place") == f(b, "place") and a.get("rel") == b.get("rel")
    if k == "offices":
        return f(a, "office") == f(b, "office") and (f(a, "where") == f(b, "where") or not f(a, "where") or not f(b, "where"))
    w = {"works": "title", "events": "what"}.get(k, "n")
    return f(a, w) == f(b, w)


def owners(people: list[dict]) -> dict[str, str]:
    """Entry or id -> the person it belongs to."""
    return {i: p["id"] for p in people for i in [p["id"], *p["also"], *(e for e, _ in p["entries"]), *([p["siyar"]] if p["siyar"] else [])]}


def others(life: dict, of: dict[str, str]) -> set[str]:
    """People other than the one of this life whose entries it cites. The life was then read
    while two records stood as one man, and may tell of either: it is not used, and
    make_life_batches.py --again has both read anew."""
    said = [life.get("birth"), life.get("death"), *(x for k in LISTS for x in life.get(k) or [])]
    return {of[x["src"]] for x in said if x and x.get("src") in of} - {of.get(life["id"])}


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    people = load("map-people.jsonl")
    at = {p["id"]: p for p in people}
    of = owners(people)
    by_siyar = {p["siyar"]: p["id"] for p in people if p["siyar"]}
    lives: dict[str, dict] = {}
    mixed: dict[str, str] = {}
    n = Counter()

    cards = {}
    for f in sorted((D / "life" / "cards" / "extracted").glob("s*.jsonl")):
        for l in f.read_text(encoding="utf-8").splitlines():
            try:
                r = json.loads(l)
            except json.JSONDecodeError:
                continue
            if r.get("id") in of:
                cards[of[r["id"]]] = r
    for sid, f in siyar_facts().items():
        p = by_siyar.get(sid)
        if not p:
            n["Siyar facts without a person"] += 1
            continue
        c = cards.get(p, {})
        src = lambda x: {**x, "src": sid}  # noqa: E731,B023
        r = {"person": p, **{k: c.get(k) for k in ("known", "en", "card_ar", "card_en")}, "roles": f.get("roles") or [], "madhhab": f.get("madhhab"),
             "birth": src(f["birth"]) if (f.get("birth") or {}).get("ev") else None, "death": src(f["death"]) if (f.get("death") or {}).get("ev") else None,
             **{k: [src(x) for x in f.get(k) or []] for k in LISTS}, "reader": "siyar", "from": [sid]}
        lives[p] = r

    # later batches (l < m < x) were made with better texts: they win, facts are pooled
    for f in sorted((D / "life" / "extracted").glob("*.jsonl")):
        if (D / "life" / "batches" / f.name).exists():
            validate_life.run(f.stem)
    for f in sorted((D / "life" / "verified").glob("*.jsonl")):
        for l in f.open(encoding="utf-8"):
            r = json.loads(l)
            p = of.get(r["id"])
            if not p:
                n["life without a person"] += 1
                continue
            if others(r, of):
                n["read as one with somebody else, not used"] += 1
                continue
            if str(r.get("notes") or "").startswith("two people"):
                # his texts, or one book's entry, tell of two men; the reader kept to one
                n["two people in one"] += 1
                mixed[p] = r["notes"].split(":", 1)[-1].strip()
            old = lives.get(p)
            new = {"person": p, **{k: r.get(k) for k in ("known", "en", "card_ar", "card_en")}, "roles": r.get("roles") or [], "madhhab": r.get("madhhab"),
                   "birth": r.get("birth"), "death": r.get("death"), **{k: r.get(k) or [] for k in LISTS}, "reader": r.get("_reader"), "from": [r["id"]]}
            if old:
                n["read twice"] += 1
                head = old if old["reader"] == "siyar" else new
                rest = new if head is old else old
                for k in ("known", "en", "card_ar", "card_en", "madhhab"):
                    head[k] = head[k] or rest[k]
                for k in ("birth", "death"):
                    # one with a year goes before one without
                    if not head[k] or rest[k] and isinstance(rest[k].get("year"), int) and not isinstance(head[k].get("year"), int):
                        head[k] = rest[k]
                for k in LISTS:
                    head[k] = head[k] + [x for x in rest[k] if not any(same_fact(k, x, y) for y in head[k])]
                head["roles"] = list(dict.fromkeys(head["roles"] + rest["roles"]))[:5]
                head["from"] = head["from"] + rest["from"]
                new = head
            lives[p] = new
    for p, why in mixed.items():
        lives[p]["mixed"] = why
    with (D / "map-lives.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for p in sorted(lives):
            fh.write(json.dumps(lives[p], ensure_ascii=False) + "\n")
    print(f"lives {len(lives):,}: with an English name {sum(bool(r['en']) for r in lives.values()):,}, a card {sum(bool(r['card_en']) for r in lives.values()):,}; "
          + ", ".join(f"{k} {sum(len(r[k]) for r in lives.values()):,}" for k in LISTS)
          + f"; births {sum(bool(r['birth']) for r in lives.values()):,}, deaths {sum(bool(r['death']) for r in lives.values()):,}")
    print("  ", dict(n))

    # ---- checks -------------------------------------------------------------
    c, off, gain = Counter(), [], 0
    for r in lives.values():
        y, have = (r["death"] or {}).get("year"), at[r["person"]]["died"]
        if r["reader"] == "siyar" or r.get("mixed") or not isinstance(y, int):
            continue
        if not have or at[r["person"]].get("died_from", {}).get("reader"):
            gain += 1
            continue
        d = min(abs(y - have[0]), abs(y - have[1])) if not have[0] <= y <= have[1] else 0
        c["same" if d <= 1 else "within 5" if d <= 5 else "same tens" if (y - have[0]) % 100 in (0, 1, 99) else "other"] += 1
        if d > 5:
            off.append((r["person"], y, have, r["death"]["ev"]))
    t = c.total()
    print(f"death years read by the model against the scripts': " + ", ".join(f"{k} {100 * v / max(t, 1):.1f}%" for k, v in c.most_common()) + f" of {t:,}; {gain:,} people had none before")
    with (D / "review-people.tsv").open("w", encoding="utf-8", newline="\n") as fh:
        fh.write("person\tname\twhat\tnote\n")
        for p, why in sorted(mixed.items()):
            fh.write(f"{p}\t{at[p]['name']}\ttwo men in one\t{' '.join(why.split())}\n")
        for p, r in sorted(lives.items()):
            b, d = ((r[k] or {}).get("year") for k in ("birth", "death"))
            if isinstance(b, int) and isinstance(d, int) and not 0 <= d - b <= 115:
                fh.write(f"{p}\t{at[p]['name']}\tborn {b}, died {d}\t{' '.join(str(r['birth']['ev']).split())}\n")
        for p, y, have, ev in off:
            fh.write(f"{p}\t{at[p]['name']}\tdied {y} or {have[0]}\t{' '.join(ev if isinstance(ev, list) else [str(ev)])}\n")

    # years that only the reader found go to the people file
    gain2: Counter = Counter()
    for p in people:
        for k, v in (("born", None), ("died", None)):
            if p.get(k + "_from", {}).get("reader"):
                p[k] = v
                del p[k + "_from"]
        r = lives.get(p["id"])
        if not r or r.get("mixed"):
            continue
        for k, x in (("died", r["death"]), ("born", r["birth"])):
            y = (x or {}).get("year")
            if p[k] or not isinstance(y, int) or y < 1 or x.get("hedged"):
                continue
            if k == "born" and p["died"] and not 9 < p["died"][1] - y < 115 or k == "died" and p["born"] and not 9 < y - p["born"] < 115:
                continue
            p[k] = y if k == "born" else [y, y]
            p[k + "_from"] = {"reader": True, "approx": bool(x.get("approx")), "books": 1, "from": [x["src"]] if x.get("src") else r["from"]}
            gain2[k] += 1
    with (D / "map-people.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for p in people:
            fh.write(json.dumps(p, ensure_ascii=False) + "\n")
    print(f"years only the reader found: {dict(gain2)}; people with a birth year {sum(bool(p['born']) for p in people):,}, a death year {sum(bool(p['died']) for p in people):,}, both {sum(bool(p['born'] and p['died']) for p in people):,}")
    # all years are known now: could teacher and student have met?
    rels, by, turned = load("map-relations.jsonl"), {p["id"]: p for p in people}, Counter()
    with (D / "map-relations.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for r in rels:
            ok = dates_fit(by[r["teacher"]], by[r["student"]])
            turned[r["dates"], ok] += r["dates"] is not ok
            r["dates"] = ok
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"relations judged again with all years: { {f'{a} to {b}': n for (a, b), n in turned.items() if n} }; impossible {sum(r['dates'] is False for r in rels):,}, possible {sum(r['dates'] is True for r in rels):,}, unknown {sum(r['dates'] is None for r in rels):,}")
    where = {r["person"]: r for r in load("map-person-places.jsonl")}
    names = {x["id"]: fold(x["name"]) for x in load("map-places.jsonl")}
    c2: dict[str, Counter] = defaultdict(Counter)
    for r in lives.values():
        got = where.get(r["person"])
        if r["reader"] == "siyar" or not got:
            continue
        for x in r["places"]:
            mine = {names.get(q["place"], "") for q in got["places"] if q["rel"] == x["rel"]}
            if mine:
                c2[x["rel"]][fold(str(x["place"])) in mine] += 1
    print("places against the scripts' for the same relation: " + ", ".join(f"{k} {100 * v[True] / v.total():.0f}% of {v.total():,}" for k, v in sorted(c2.items(), key=lambda kv: -kv[1].total())))
    if "--show" in sys.argv:
        k = int(sys.argv[sys.argv.index("--show") + 1])
        for x in random.Random(3).sample(off, min(k, len(off))):
            print("  year differs", *x)
        for r in random.Random(3).sample([r for r in lives.values() if r["reader"] != "siyar"], k):
            print(" -", r["en"], "|", r["known"], "|", r["card_en"], "|", r["card_ar"], "|", r["roles"])


if __name__ == "__main__":
    main()
