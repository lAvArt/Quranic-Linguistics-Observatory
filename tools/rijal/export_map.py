# -*- coding: utf-8 -*-
"""
A smaller export of the map files for the interface: the solid core as one graph, the
people of one book whose life was read as a list beside it, and everything about each of
them in chunks that load on demand.

Output: .rijal-sources/derived/export/   (book text inside: not for git or the web while
the licences are open)
  graph.json          {made, people: [...], relations: [[t, s, books, dates, mutual], ...]}
                      people known to two books or more; relations stated in three or more.
                      t and s are positions in `people`; dates 1 possible, 0 impossible, null unknown
  more.json           {people: [...]}: people of one book with a life. They can be searched and
                      opened, but are in no relation of graph.json and are not drawn
  places.json         the places, as in map-places.jsonl
  detail/0000.json …   {id: {...}}; the chunk of an id is crc32(id in UTF-8) % CHUNKS, four digits
  index.json          counts, CHUNKS, the fields

Usage:
    python -X utf8 tools/rijal/export_map.py
"""

from __future__ import annotations

import json
import shutil
import sys
from collections import defaultdict
from pathlib import Path
from zlib import crc32

D = Path(__file__).resolve().parents[2] / ".rijal-sources" / "derived"
OUT = D / "export"
CHUNKS = 2048
CORE = ("id", "name", "known", "en", "born", "died", "home", "home_kind", "female", "books", "teachers", "students", "critics")
MORE = ("also", "kunyas", "nisbas", "trades", "bynames", "titles", "years", "born_from", "died_from", "entries", "corrected", "split_from")


def load(name: str):
    with (D / f"{name}.jsonl").open(encoding="utf-8") as fh:
        for l in fh:
            yield json.loads(l)


def dump(path: Path, x) -> int:
    t = json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    path.write_text(t, encoding="utf-8", newline="\n")
    return len(t.encode())


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    every = {p["id"]: p for p in load("map-people")}
    lives = {x["person"]: x for x in load("map-lives")}
    where = {x["person"]: x for x in load("map-person-places")}
    people = sorted((p for p in every.values() if p["books"] >= 2 and not p.get("unnamed")), key=lambda p: (-p["books"], p["id"]))
    at = {p["id"]: n for n, p in enumerate(people)}
    more = sorted((p for p in every.values() if p["id"] in lives and p["id"] not in at and not p.get("unnamed")), key=lambda p: p["id"])
    shown = at.keys() | {p["id"] for p in more}

    def core(p: dict) -> dict:
        life, home = lives.get(p["id"], {}), where.get(p["id"], {})
        x = {**p, "known": life.get("known"), "en": life.get("en"), "home": home.get("home"), "home_kind": home.get("home_kind")}
        return {k: x[k] for k in CORE if x.get(k) not in (None, "", [], False)}

    links, near = [], defaultdict(lambda: {"teachers": [], "students": []})
    outside = 0
    for r in load("map-relations"):
        t, s = r["teacher"], r["student"]
        n = len({x["id"].split("-")[0] for x in r["sources"]} | ({"tk"} if r["tk"] else set()))
        if n >= 3:
            if t in at and s in at:
                links.append([at[t], at[s], n, None if r["dates"] is None else int(r["dates"]), int(r["mutual"])])
            else:
                outside += 1
        for me, other, side in ((s, t, "teachers"), (t, s, "students")):
            if me in shown:
                o = every[other]
                near[me][side].append({"id": other, "name": (lives.get(other) or {}).get("known") or o["name"], "in_graph": other in at, "books": n,
                                       "chains": r["chains"], "how": r["how"], "dates": r["dates"], "mutual": r["mutual"], "from": [x["id"] for x in r["sources"]]})
    said = defaultdict(list)
    for v in load("map-verdicts"):
        if v["person"] in shown:
            said[v["person"]].append({k: v[k] for k in ("critic", "critic_id", "said")})

    if OUT.exists():
        shutil.rmtree(OUT)  # only ever written by this script
    (OUT / "detail").mkdir(parents=True)
    size = {"graph.json": dump(OUT / "graph.json", {"people": [core(p) for p in people], "relations": links})}
    size["more.json"] = dump(OUT / "more.json", {"people": [core(p) for p in more]})
    size["places.json"] = dump(OUT / "places.json", list(load("map-places")))
    parts: dict[int, dict] = defaultdict(dict)
    for p in people + more:
        i = p["id"]
        d = {**core(p), **{k: p[k] for k in MORE if p.get(k)}}
        d["relations"] = {k: sorted(v, key=lambda x: (-x["books"], x["id"])) for k, v in near[i].items()} if i in near else {"teachers": [], "students": []}
        if i in where:
            d["places"] = where[i]["places"]
        if said[i]:
            d["verdicts"] = said[i]
        if i in lives:
            d["life"] = {k: v for k, v in lives[i].items() if k not in ("person", "known", "en") and v not in (None, [], {})}
        parts[crc32(i.encode()) % CHUNKS][i] = d
    chunk = [dump(OUT / "detail" / f"{n:04d}.json", parts[n]) for n in range(CHUNKS)]
    info = {"people": len(people), "more": len(more), "relations": len(links), "chunks": CHUNKS, "chunk_of": "crc32(utf8(id)) % chunks, four digits",
            "relation_fields": ["teacher (position)", "student (position)", "books", "dates", "mutual"],
            "with": {k: sum(k in x for x in map(core, people)) for k in CORE}}
    dump(OUT / "index.json", info)
    linked = {x for l in links for x in l[:2]}
    print(json.dumps(info, ensure_ascii=False, indent=1))
    print(f"people of the graph with a relation in it: {len(linked):,}; relations in three books left out, since one side is in one book only: {outside:,}")
    print(f"graph {size['graph.json'] / 1e6:.1f} MB; more {size['more.json'] / 1e6:.1f} MB; chunks {sum(chunk) / 1e6:.0f} MB, mean {sum(chunk) / CHUNKS / 1e3:.0f} kB, largest {max(chunk) / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
