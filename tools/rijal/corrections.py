# -*- coding: utf-8 -*-
"""
Corrections from the site: check the quotes, and put the accepted ones on the map files.

The site only collects proposals (supabase/migrations/008_corrections.sql). The books are
not on the server and must not be, so the checking and the applying happen here.

    check     looks for the quote of each new proposal in the book it cites, with the folded
              match of validate_extraction.py, and writes the result back
    release   fetches everything accepted into corrections.jsonl, applies it, marks it released
    apply     puts corrections.jsonl on the map files again: the last step of a rebuild,
              after attach_lives.py and before export_map.py
    seed      loads the doubtful cases of review-people.tsv into the queue

What `check` finds:
    found      in the book. detail: volume and page; `elsewhere` when that is not where the
               proposal said; `in_entry` when it stands in an entry of this very person,
               which matters for short quotes ("مات سنة مائة" is in hundreds of lives)
    not_found, not_held (a book we do not have), no_quote, no_record (no such person)
    `stale`    the value the user saw is no longer the one on the map

Every person changed carries `corrected`: field, value before, value after, source, quote and
the id of the proposal. Nothing is lost silently: what could not be applied is printed and
written to corrections-open.tsv. A correction that was reopened after its release goes away
with the next rebuild from connect_people.py on.

The key is read from SUPABASE_SERVICE_ROLE_KEY, or from .env.local. It never goes to the site.

Usage:
    python -X utf8 tools/rijal/corrections.py check [--all] [--file proposals.jsonl]
    python -X utf8 tools/rijal/corrections.py release [--file proposals.jsonl]
    python -X utf8 tools/rijal/corrections.py apply
    python -X utf8 tools/rijal/corrections.py seed [--write]
With --file the proposals come from a file and nothing is sent anywhere.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import unicodedata
import urllib.parse
import urllib.request
import uuid
from bisect import bisect_right
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from validate_extraction import fold  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
RAW = REPO / ".rijal-sources" / "openiti"
D = REPO / ".rijal-sources" / "derived"
FACT_LISTS = ("places", "offices", "kin", "met", "events", "works")


# ---- ids ---------------------------------------------------------------------
def fact_id(field: str, value: dict, source: str = "") -> str:
    """The same as lib/corrections/factId.ts; test_corrections.py holds the two together."""
    def text(v: object) -> str:
        return ",".join(map(str, v)) if isinstance(v, list) else str(v)
    parts = [f"{k}={text(value[k])}" for k in sorted(value) if value[k] is not None]
    h = 0xCBF29CE484222325
    for b in unicodedata.normalize("NFC", "\u001f".join([field, *parts, source])).encode():
        h = (h ^ b) * 0x100000001B3 & 0xFFFFFFFFFFFFFFFF
    return f"{h:016x}"


def load(name: str) -> list[dict]:
    with (D / name).open(encoding="utf-8") as fh:
        return [json.loads(l) for l in fh]


# ---- the quote ---------------------------------------------------------------
PAGE = re.compile(r"PageV(\w\w)P(\d+)")
MARKUP = re.compile(r"\bms[A-Z]?\d+|[#~|$@%]+")
DIGITS = re.compile(r"\d+")
GAP = re.compile(r"…|\.{3,}")


class Book:
    """The text of one OpenITI file, folded, that knows the page of every place in it."""

    def __init__(self, raw: str):
        body = raw.split("#META#Header#End#", 1)[-1]
        self.at, self.page, parts, n, start = [], [], [], 0, 0
        for m in [*PAGE.finditer(body), None]:  # a mark stands at the end of its page
            t = fold(MARKUP.sub(" ", body[start:m.start() if m else len(body)]))
            if t:
                self.at.append(n)
                self.page.append((m.group(1).lstrip("0") if m.group(1).isdigit() else "", int(m.group(2))) if m else ("", 0))
                parts.append(t)
                n += len(t) + 1
            start = m.end() if m else 0
        self.text = " ".join(parts)

    def find(self, quote: str, volume: str = "", page: str = "") -> dict | None:
        """The place of the quote, the one nearest to the page given if there are several."""
        parts = [p for p in map(fold, GAP.split(quote)) if p]
        if not parts or len("".join(parts)) < 4 or min(map(len, parts)) < 3:
            return None
        text, at = self.text, self.at
        hits = self._all(text, parts)
        if not hits and not DIGITS.search(quote):  # numbers of footnotes inside the text
            text, at = self._bare()
            hits = self._all(text, parts)
        if not hits:
            return None
        said_v = re.sub(r"\D", "", _latin(volume)).lstrip("0")
        said_p = int(re.sub(r"\D", "", _latin(page).split("-")[0]) or 0)
        places = [self.page[bisect_right(at, h) - 1] for h in hits]

        def far(p: tuple[str, int]) -> tuple[bool, int]:
            return (bool(said_v and p[0]) and p[0] != said_v, abs(p[1] - said_p) if said_p else 0)
        best = min(places, key=far)
        r = {"volume": best[0], "page": str(best[1]) if best[1] else "", "times": len(hits)}
        # editions print the mark before or after the page: one page off is no difference
        if far(best)[0] or far(best)[1] > 1:
            r["elsewhere"] = True
        return r

    def _bare(self) -> tuple[str, list[int]]:
        if not hasattr(self, "_b"):
            at, out, n = [], [], 0
            for i, a in enumerate(self.at):
                end = self.at[i + 1] - 1 if i + 1 < len(self.at) else len(self.text)
                t = " ".join(DIGITS.sub(" ", self.text[a:end]).split())
                at.append(n)
                out.append(t)
                n += len(t) + 1
            self._b = (" ".join(out), at)
        return self._b

    @staticmethod
    def _all(text: str, parts: list[str]) -> list[int]:
        """Whole words only, but a quote may leave out the "and" its first word is joined to. The parts of a quote with "…" follow each other within a page or so."""
        rx = re.compile(r"(?<!\S)[وف]?" + re.escape(parts[0]) + r"(?!\S)")
        hits = []
        for m in rx.finditer(text):
            end, ok = m.end(), True
            for p in parts[1:]:
                n = re.compile(r"(?<!\S)" + re.escape(p) + r"(?!\S)").search(text, end, end + 3000)
                if not n:
                    ok = False
                    break
                end = n.end()
            if ok:
                hits.append(m.start())
            if len(hits) >= 5000:
                break
        return hits


def _latin(s: str) -> str:
    return "".join(str(unicodedata.digit(c)) if c.isdigit() else c for c in s or "")


def open_book(key: str) -> Book | None:
    sources = json.loads((D / "export" / "sources.json").read_text(encoding="utf-8"))
    name = (sources.get(key) or {}).get("openiti")
    f = next(RAW.glob(name + "*"), None) if name else None
    return Book(f.read_text(encoding="utf-8")) if f else None


def entry_texts(ids: set[str]) -> dict[str, str]:
    """Folded texts of single entries."""
    out, by = {}, defaultdict(set)
    for i in ids:
        by[i.split("-")[0]].add(i)
    for key, want in by.items():
        f = {"siyar": D / "siyar-entries.jsonl", "taqrib": D / "taqrib.jsonl"}.get(key, D / "works" / f"{key}.jsonl")
        if f.exists():
            with f.open(encoding="utf-8") as fh:
                for l in fh:
                    i = l[8:l.index('"', 8)]  # {"id": "…
                    if i in want:
                        r = json.loads(l)
                        out[i] = fold(f"{r.get('header') or ''} {r['text']}")
    return out


# ---- the map -----------------------------------------------------------------
class Map:
    """The map files, of which only the lines of the people concerned are parsed."""

    HEAD = {"map-lives.jsonl": ("person",), "map-person-places.jsonl": ("person",), "map-verdicts.jsonl": ("person",),
            "map-relations.jsonl": ("teacher", "student")}

    def __init__(self, asked: set[str]):
        self.people = load("map-people.jsonl")
        self.by = {p["id"]: p for p in self.people}
        self.of = {i: p["id"] for p in self.people for i in [*(e for e, _ in p["entries"]), *p["also"], p["id"]]}
        self.places = {x["id"]: x["name"] for x in load("map-places.jsonl")}
        self.place_id: dict[str, str | None] = {}
        for i, n in self.places.items():  # two places of one name: neither
            self.place_id[fold(n)] = None if fold(n) in self.place_id else i
        ids = {self.of[i] for i in asked if i in self.of}
        self.lives = {r["person"]: r for r in self._some("map-lives.jsonl", ids)}
        self.where = {r["person"]: r for r in self._some("map-person-places.jsonl", ids)}
        self.relations = self._some("map-relations.jsonl", ids)
        self.verdicts = self._some("map-verdicts.jsonl", ids)
        self.ids = ids

    def _some(self, name: str, ids: set[str]) -> list[dict]:
        rx = re.compile(r'\{' + ", ".join(rf'"{k}": "([^"]+)"' for k in self.HEAD[name]))
        with (D / name).open(encoding="utf-8") as fh:
            return [json.loads(l) for l in fh if ids.intersection(rx.match(l).groups())]

    def name_of(self, i: str) -> str:
        return (self.lives.get(i) or {}).get("known") or self.by[i]["name"]

    def values(self, i: str, field: str) -> list[dict]:
        """What the map says now, in the shape of the proposals."""
        p, life = self.by[i], self.lives.get(i) or {}
        year = lambda own, k: [{"year": y} for y in dict.fromkeys([*(own if isinstance(own, list) else [own]), (life.get(k) or {}).get("year")]) if isinstance(y, int)]  # noqa: E731
        if field == "name":
            return [{"text": p["name"]}]
        if field in ("known", "name_en"):
            v = life.get("known" if field == "known" else "en")
            return [{"text": v}] if v else []
        if field in ("kunya", "nisba"):
            return [{"text": x} for x in p[field + "s"]]
        if field in ("born", "died"):
            return year(p[field], "birth" if field == "born" else "death")
        if field == "place":
            got = [{"place": self.places.get(x["place"], x["place"]), "rel": x["rel"]} for x in (self.where.get(i) or {}).get("places", [])]
            return got + [{"place": str(x["place"]), "rel": x["rel"]} for x in life.get("places") or [] if x.get("place")]
        if field in ("teacher", "student"):
            me = "student" if field == "teacher" else "teacher"
            return [{"id": r[field], "name": self.by[r[field]]["name"]} for r in self.relations if r[me] == i]
        return []

    def has(self, i: str, field: str, value: dict) -> bool:
        return any(self.same(field, value, v) for v in self.values(i, field))

    def same(self, field: str, a: dict, b: dict) -> bool:
        if field in ("teacher", "student") and a.get("id") and b.get("id"):
            return self.of.get(a["id"]) == self.of.get(b["id"])
        if field in ("born", "died"):
            return a.get("year") == b.get("year")
        keys = {"place": ("place", "rel"), "teacher": ("name",), "student": ("name",)}.get(field, ("text",))
        return all(fold(str(a.get(k) or "")) == fold(str(b.get(k) or "")) for k in keys)

    def save(self) -> None:
        write("map-people.jsonl", (json.dumps(p, ensure_ascii=False) for p in self.people))
        for name, rows in (("map-lives.jsonl", self.lives.values()), ("map-person-places.jsonl", self.where.values()),
                           ("map-relations.jsonl", self.relations), ("map-verdicts.jsonl", self.verdicts)):
            rx = re.compile(r'\{' + ", ".join(rf'"{k}": "([^"]+)"' for k in self.HEAD[name]))
            with (D / name).open(encoding="utf-8") as fh:
                rest = [l.rstrip("\n") for l in fh if not self.ids.intersection(rx.match(l).groups())]
            write(name, [*rest, *(json.dumps(r, ensure_ascii=False) for r in rows)])


def write(name: str, lines) -> None:
    """The new file takes the place of the old one only when it is complete."""
    tmp = D / (name + ".tmp")
    with tmp.open("w", encoding="utf-8", newline="\n") as fh:
        for l in lines:
            fh.write(l + "\n")
    os.replace(tmp, D / name)


# ---- applying ----------------------------------------------------------------
class Refused(Exception):
    pass


def shape(field: str, v: object) -> dict:
    """The site checks what is sent, but the table can be reached without the site."""
    def text(x: object) -> bool:
        return isinstance(x, str) and 0 < len(x.strip()) <= 200
    ok = isinstance(v, dict) and (
        isinstance(v.get("year"), int) and not isinstance(v["year"], bool) and -100 <= v["year"] <= 1500 if field in ("born", "died")
        else text(v.get("place")) and isinstance(v.get("rel"), str) and re.fullmatch(r"[a-z_]{2,20}", v["rel"]) if field == "place"
        else text(v.get("name")) and isinstance(v.get("id", ""), str) if field in ("teacher", "student")
        else text(v.get("name")) and isinstance(v.get("entries"), list) and v["entries"] and all(isinstance(e, str) for e in v["entries"]) if field == "person"
        else text(v.get("text")))
    if not ok:
        raise Refused("the value does not have the shape of this field")
    return v  # type: ignore[return-value]


def life_of(m: Map, i: str) -> dict:
    if i not in m.lives:
        m.lives[i] = {"person": i, "known": None, "en": None, "card_ar": None, "card_en": None, "roles": [], "madhhab": None,
                      "birth": None, "death": None, **{k: [] for k in FACT_LISTS}, "reader": "correction", "from": []}
    return m.lives[i]


def apply_one(m: Map, c: dict) -> str:
    """Puts one accepted proposal on the map; the text says what happened."""
    i = m.of.get(c["record_id"])
    if not i:
        raise Refused("no such person")
    p, field, action = m.by[i], c["field"], c["action"]
    if any(x["id"] == c["id"] for x in p.get("corrected", [])):
        return "already there"
    old = shape(field, c["current_value"]) if action in ("change", "remove") else None
    new = shape(field, c["proposed_value"]) if action in ("change", "add", "split") else None
    src = {"src": c.get("source_key") or c.get("source_title") or None, "ev": c.get("quote") or None, "correction": c["id"]}
    if action not in ("change", "add", "remove", "split") or (action == "split") != (field == "person"):
        raise Refused("unknown action")

    if field == "person":
        split(m, p, new)
    elif field == "name":
        if action != "change":
            raise Refused("a person has one name")
        p["name"] = new["text"]
    elif field in ("known", "name_en"):
        if not new:
            raise Refused("a person has one name")
        life_of(m, i)["known" if field == "known" else "en"] = new["text"]
    elif field in ("kunya", "nisba"):
        have = [x for x in p[field + "s"] if not (old and m.same(field, old, {"text": x}))]
        if new and not any(m.same(field, new, {"text": x}) for x in have):
            have.append(new["text"])
        p[field + "s"] = have
    elif field in ("born", "died"):
        y, k = new["year"] if new else None, "birth" if field == "born" else "death"
        p[field] = None if y is None else y if field == "born" else [y, y]
        p.pop(field + "_from", None)
        if y is not None:
            p[field + "_from"] = {"correction": c["id"], "from": [src["src"]]}
        fact = (m.lives.get(i) or {}).get(k)
        if fact and fact.get("year") != y:  # the life must not go on saying something else
            m.lives[i][k] = {**{x: v for x, v in fact.items() if x in ("place", "cause", "era")}, **({"year": y, **src} if y is not None else {"ev": fact.get("ev"), "src": fact.get("src")})}
    elif field == "place":
        w = m.where.get(i)
        if old:
            if w:
                w["places"] = [x for x in w["places"] if not m.same(field, old, {"place": m.places.get(x["place"], x["place"]), "rel": x["rel"]})]
                if w.get("home") and not any(x["place"] == w["home"] for x in w["places"]):
                    w["home"] = w["home_share"] = w["home_kind"] = None
            if i in m.lives:
                m.lives[i]["places"] = [x for x in m.lives[i]["places"] if not m.same(field, old, x)]
        if new:
            life_of(m, i)["places"].append({"place": new["place"], "rel": new["rel"], **src})
            g = m.place_id.get(fold(new["place"]))
            if g:
                if not w:
                    w = m.where[i] = {"person": i, "home": None, "home_share": None, "home_kind": None, "places": []}
                w["places"].append({"place": g, "rel": new["rel"], "tier": "S", "from": [{"src": "correction", "entry": src["src"], "ev": src["ev"], "correction": c["id"]}]})
    else:
        relation(m, i, field, old, new, c)
    p.setdefault("corrected", []).append({"id": c["id"], "field": field, "action": action, "was": old, "now": new, "source": src["src"],
                                          "volume": c.get("volume") or None, "page": c.get("page") or None, "quote": src["ev"], "at": (c.get("decided_at") or "")[:10] or None})
    return "applied"


def relation(m: Map, i: str, field: str, old: dict | None, new: dict | None, c: dict) -> None:
    me = "student" if field == "teacher" else "teacher"
    other = None
    if new:
        other = m.of.get(new.get("id") or "")
        if not other:
            named = [p["id"] for p in m.people if fold(p["name"]) == fold(new["name"])]
            if len(named) != 1:
                raise Refused(f"{len(named) or 'no'} people of the name {new['name']}: the id of the {field} is needed")
            other = named[0]
        if other == i:
            raise Refused("nobody is his own teacher")
    if old:
        gone = [r for r in m.relations if r[me] == i and m.same(field, old, {"id": r[field], "name": m.by[r[field]]["name"]})]
        if len(gone) > 1:
            raise Refused(f"{len(gone)} people of this name among his {field}s: the id is needed")
        m.relations = [r for r in m.relations if r not in gone]
        for r in gone:
            m.by[i][field + "s"] -= 1
            m.by[r[field]][me + "s"] -= 1
    if new and not any(r[me] == i and r[field] == other for r in m.relations):
        from connect_people import dates_fit
        pair = {field: other, me: i}
        m.relations.append({"teacher": pair["teacher"], "student": pair["student"], "how": "correction", "tk": None, "chains": 0,
                            "sources": [{"id": c.get("source_key") or "correction", "side": field + "s", "n": new["name"], "correction": c["id"]}],
                            "dates": dates_fit(m.by[pair["teacher"]], m.by[pair["student"]]), "mutual": False})
        m.by[i][field + "s"] += 1
        m.by[other][me + "s"] += 1


def split(m: Map, p: dict, new: dict) -> None:
    """Two men in one record: the entries named, and everything that rests on them, become a
    person of their own. What rests on no single entry stays with the first."""
    i = p["id"]
    gone = {e for e in new["entries"] if any(e == x for x, _ in p["entries"])}
    if not gone:
        raise Refused("none of these entries is with this person (any more)")
    if i in gone:
        raise Refused("the record is named after one of these entries: propose the other group")
    if len(gone) == len(p["entries"]) and not p.get("tk"):
        raise Refused("nothing would be left")
    moved = [x for x in p["entries"] if x[0] in gone]
    p["entries"] = [x for x in p["entries"] if x[0] not in gone]
    work = lambda xs: {e.split("-")[0] for e, _ in xs}  # noqa: E731
    p["books"] -= len(work(moved) - work(p["entries"]))
    empty = {k: [] if isinstance(v, list) else None for k, v in p.items() if k not in ("corrected", "born_from", "died_from")}
    q = {**empty, "id": moved[0][0], "name": new["name"], "female": p["female"], "books": len(work(moved)), "entries": moved,
         "died": None, "born": None, "teachers": 0, "students": 0, "critics": 0, "split_from": i}
    for k in ("siyar", "taqrib"):
        if p.get(k) in gone:
            q[k], p[k] = p[k], None
    m.people.append(q)
    m.by[q["id"]] = q
    m.ids.add(q["id"])
    m.of.update({e: q["id"] for e, _ in moved})

    life = m.lives.get(i)
    if life:
        mine = {k: [x for x in life[k] if x.get("src") in gone] for k in FACT_LISTS}
        ends = {k: life[k] if (life[k] or {}).get("src") in gone else None for k in ("birth", "death")}
        if any(mine.values()) or any(ends.values()):
            life_of(m, q["id"]).update({**mine, **ends, "reader": life["reader"], "from": sorted(gone)})
        for k in FACT_LISTS:
            life[k] = [x for x in life[k] if x.get("src") not in gone]
        for k, x in ends.items():
            if x:
                life[k] = None
        life.pop("mixed", None)
    life_of(m, q["id"])["known"] = new["name"]
    for k, end in (("born", "birth"), ("died", "death")):
        rests = (p.get(k + "_from") or {}).get("from")
        if rests and set(rests) <= gone:  # his year was the other man's
            q[k], p[k] = p[k], None
            q[k + "_from"] = p.pop(k + "_from")
        y = (m.lives[q["id"]][end] or {}).get("year")
        if not q[k] and isinstance(y, int):
            q[k] = y if k == "born" else [y, y]

    w = m.where.get(i)
    if w:
        his, left = [], []
        for x in w["places"]:
            a, b = [f for f in x["from"] if f.get("entry") in gone], [f for f in x["from"] if f.get("entry") not in gone]
            his += [{**x, "from": a}] if a else []
            left += [{**x, "from": b}] if b else []
        w["places"] = left
        if w.get("home") and not any(x["place"] == w["home"] for x in left):
            w["home"] = w["home_share"] = w["home_kind"] = None
        if his:
            m.where[q["id"]] = {"person": q["id"], "home": None, "home_share": None, "home_kind": None, "places": his}

    keep = []
    for r in m.relations:
        me = "teacher" if r["teacher"] == i else "student" if r["student"] == i else None
        side = "students" if me == "teacher" else "teachers"
        a = [s for s in r["sources"] if me and s["side"] == side and s["id"] in gone]
        if a:
            keep.append({**r, me: q["id"], "tk": None, "chains": 0, "sources": a, "dates": None, "mutual": False})
            r = {**r, "sources": [s for s in r["sources"] if s not in a]}
            if not r["sources"] and not r["tk"] and not r["chains"]:
                continue
        keep.append(r)
    m.relations = keep

    keep = []
    for v in m.verdicts:
        if v["person"] == i:
            for who, take in ((q["id"], True), (i, False)):
                said = [{**s, "quotes": x} for s in v["said"] if (x := [t for t in s["quotes"] if (t["entry"] in gone) is take])]
                keep += [{**v, "person": who, "said": said}] if said else []
        else:
            keep.append(v)
    m.verdicts = keep
    for x in (p, q):
        x["teachers"] = sum(r["student"] == x["id"] for r in m.relations)
        x["students"] = sum(r["teacher"] == x["id"] for r in m.relations)
        x["critics"] = sum(v["person"] == x["id"] for v in m.verdicts)


def apply(rows: list[dict]) -> tuple[Counter, list[tuple[dict, str]]]:
    """Splits first: the other corrections may be about one of the two men."""
    asked = {c["record_id"] for c in rows} | {str((v or {}).get("id")) for c in rows for v in (c["current_value"], c["proposed_value"]) if isinstance(v, dict)}
    m = Map(asked)
    n, left = Counter(), []
    known = {c["id"] for c in rows}
    undone = sorted({x["id"] for p in m.people for x in p.get("corrected", [])} - known)
    if undone:
        print(f"!! {len(undone)} corrections are on the map that are no longer accepted: rebuild from connect_people.py on, then apply again")
    for c in sorted(rows, key=lambda c: (c["action"] != "split", c.get("decided_at") or "", c["id"])):
        try:
            n[apply_one(m, c)] += 1
        except Refused as e:
            n["not applied"] += 1
            left.append((c, str(e)))
    if n["applied"]:
        m.save()
    write("corrections-open.tsv", ["id\tperson\tfield\taction\twhy", *("\t".join((c["id"], c["record_id"], c["field"], c["action"], why)) for c, why in left)])
    return n, left


# ---- the database ------------------------------------------------------------
def env(key: str) -> str:
    if os.environ.get(key):
        return os.environ[key]
    f = REPO / ".env.local"
    m = re.search(rf"^{key}=(.*)$", f.read_text(encoding="utf-8"), re.M) if f.exists() else None
    if not m:
        sys.exit(f"{key} is not set")
    return m.group(1).strip().strip("\"'")


def rest(method: str, path: str, body: object = None, prefer: str = "return=minimal") -> list[dict]:
    key = env("SUPABASE_SERVICE_ROLE_KEY")
    rq = urllib.request.Request(f"{env('NEXT_PUBLIC_SUPABASE_URL')}/rest/v1/{path}", method=method,
                                data=None if body is None else json.dumps(body, ensure_ascii=False).encode(),
                                headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json", "Prefer": prefer})
    with urllib.request.urlopen(rq, timeout=60) as r:
        t = r.read()
    return json.loads(t) if t else []


def fetch(where: str) -> list[dict]:
    out: list[dict] = []
    while True:
        got = rest("GET", f"correction_proposals?select=*&dataset=eq.rijal.people&{where}&order=created_at,id&limit=500&offset={len(out)}")
        out += got
        if len(got) < 500:
            return out


# ---- commands ----------------------------------------------------------------
def check(rows: list[dict]) -> dict[str, tuple[str, dict]]:
    m = Map({c["record_id"] for c in rows})
    out: dict[str, tuple[str, dict]] = {}
    by: dict[str, list[dict]] = defaultdict(list)
    for c in rows:
        d: dict = {}
        i = m.of.get(c["record_id"])
        if not i:
            out[c["id"]] = ("no_record", d)
            continue
        if i != c["record_id"]:
            d["record"] = i
        if c["action"] in ("change", "remove") and isinstance(c["current_value"], dict) and not m.has(i, c["field"], c["current_value"]):
            d["stale"] = True
        out[c["id"]] = ("no_quote" if not (c.get("quote") or "").strip() else "not_held", d)
        if out[c["id"]][0] == "not_held" and c.get("source_key"):
            by[c["source_key"]].append(c)
    def entries(c: dict) -> set[str]:
        p = m.by[m.of[c["record_id"]]]
        return {e for e in [p["id"], p.get("siyar"), p.get("taqrib"), *(e for e, _ in p["entries"])] if e and e.split("-")[0] == c["source_key"]}
    own = {c["id"]: entries(c) for cs in by.values() for c in cs}
    texts = entry_texts(set().union(*own.values()) if own else set())
    for key, cs in by.items():
        book = open_book(key)
        for c in cs if book else []:
            hit, d = book.find(c["quote"], c.get("volume") or "", c.get("page") or ""), out[c["id"]][1]
            parts = [p for p in map(fold, GAP.split(c["quote"])) if p]
            mine = len("".join(parts)) >= 4 and next((e for e in own[c["id"]] if all(p in texts.get(e, "") for p in parts)), None)
            if mine:
                d["in_entry"] = True
                if not hit:  # the print has sigla between the words that our text of the entry leaves out
                    v = re.search(r"-v(\d+)", mine)
                    hit = {"volume": v.group(1).lstrip("0") if v else "", "page": ""}
            out[c["id"]] = ("found" if hit else "not_found", {**d, **(hit or {})})
    return out


def seed() -> list[dict]:
    """The doubtful cases as rows of the queue. They propose nothing: somebody has to look."""
    people = {p["id"]: p for p in load("map-people.jsonl")}
    rows = []
    for l in (D / "review-people.tsv").read_text(encoding="utf-8").splitlines()[1:]:
        cols = l.split("\t")
        if len(cols) != 4 or cols[0] not in people:
            continue  # a line break inside a note
        who, name, what, note = cols
        p = people[who]
        two = what == "two men in one"
        # the entry behind the id cannot be moved away from it
        value = {"entries": [e for e, _ in p["entries"] if e != who][:60], "name": "?"} if two else {"year": p["died"][0]} if p["died"] else None
        fid = fact_id("case", {"what": what, "note": note})
        # an id made from the case itself: loading the list again adds only what is new
        rows.append({"id": str(uuid.uuid5(uuid.NAMESPACE_URL, f"rijal.people/{who}/{fid}")), "author": None, "origin": "review", "dataset": "rijal.people", "record_id": who, "record_label": name[:300], "field": "person" if two else "died",
                     "fact_id": fid, "action": "flag", "current_value": value, "reason": f"{what}: {note}"[:2000]})
    return rows


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", choices=("check", "release", "apply", "seed"))
    ap.add_argument("--file", type=Path)
    ap.add_argument("--all", action="store_true", help="check every open proposal again, not only the new ones")
    ap.add_argument("--write", action="store_true", help="seed: load the cases, instead of only counting them")
    a = ap.parse_args()
    given = [json.loads(l) for l in a.file.read_text(encoding="utf-8").splitlines() if l.strip()] if a.file else None

    if a.command == "check":
        rows = given if given is not None else fetch("status=eq.open&origin=eq.user" + ("" if a.all else "&check_result=eq.pending"))
        if not rows:
            return print("nothing to check")
        found = check(rows)
        for i, (result, detail) in found.items():
            if given is None:
                rest("PATCH", f"correction_proposals?id=eq.{urllib.parse.quote(i)}", {"check_result": result, "check_detail": detail, "checked_at": "now"})
            else:
                print(i, result, json.dumps(detail, ensure_ascii=False))
        print("checked:", dict(Counter(r for r, _ in found.values())))
    elif a.command == "seed":
        rows = seed()
        print(f"{len(rows)} cases:", dict(Counter(r["field"] for r in rows)))
        if a.write:
            for n in range(0, len(rows), 200):
                rest("POST", "correction_proposals", rows[n:n + 200], "return=minimal,resolution=ignore-duplicates")
            print("loaded")
    else:
        if a.command == "release":
            rows = given if given is not None else fetch("status=eq.accepted")
            if given is None and rows:
                last = {d["proposal_id"]: d["decided_at"] for d in rest("GET", "correction_decisions?select=proposal_id,decided_at&decision=eq.accepted&order=id&limit=100000")}
                for c in rows:
                    c["decided_at"] = last.get(c["id"])
            # who proposed it is nobody's business here
            write("corrections.jsonl", (json.dumps({k: v for k, v in c.items() if k != "author"}, ensure_ascii=False) for c in rows))
        rows = load("corrections.jsonl") if (D / "corrections.jsonl").exists() else []
        if not rows:
            return print("no accepted corrections")
        n, left = apply(rows)
        print("corrections:", dict(n))
        for c, why in left:
            print(f"  not applied: {c['record_id']} {c['field']}: {why}")
        if a.command == "release" and given is None:
            bad = {c["id"] for c, _ in left}
            for c in rows:
                if c["id"] not in bad and not c.get("released_in"):
                    rest("PATCH", f"correction_proposals?id=eq.{urllib.parse.quote(c['id'])}", {"released_in": date.today().isoformat()})
        print("next: export_map.py, then export_sources.py")


if __name__ == "__main__":
    main()
