"""The narrator map's places, put right by places-fixed.tsv. Both builders use it."""
import json, re
from pathlib import Path

ROWS = [(l.rstrip("\n").split("\t") + [""] * 5)[:5] for l in open(Path(__file__).with_name("places-fixed.tsv")) if l.strip() and not l.startswith("#")]
OFF = {r[0] for r in ROWS if r[2] == "off"}
ONLY = {r[0]: re.compile(r[3]) for r in ROWS if r[2] == "lights"}

def places(src):
    """Every place that can be shown, by id, in the map's own order."""
    found = {p["id"]: p for p in map(json.loads, open(src / "map/map-places.jsonl")) if p.get("lat") is not None}
    for i, name, what, value, why in ROWS:
        if i not in found: raise SystemExit(f"places-fixed.tsv: {i} is not on the map")
        if what == "name": found[i]["name"] = value
    return {i: p for i, p in found.items() if i not in OFF}

def homes(src, people, shown):
    """Where each person is lit: the home on the map, or nowhere when it is off the map or belongs to another place of that name."""
    seen, name = {}, {p["id"]: p["name"] for p in map(json.loads, open(src / "map/map-places.jsonl"))}
    for r in map(json.loads, open(src / "map/map-person-places.jsonl")):
        if r["home"] in ONLY:
            here = [f for p in r["places"] if p["place"] == r["home"] for f in p["from"]]
            seen[r["person"]] = " ".join([r["person"], *(f.get("entry") or "" for f in here), *(f.get("ev") or "" for f in here), *(name.get(p["place"], "") for p in r["places"] if p["place"] != r["home"])])
    out = {}
    for p in people:
        home = p.get("home")
        if home in ONLY and not ONLY[home].search(seen.get(p["id"], "")): continue
        if home in shown: out[p["id"]] = home
    return out

def death(person, life):
    """The year of death to show: the record's own, unhedged, when it lies in the range the books give, else the latest.
    `diedBy` is the latest year of the range, when that is another: nobody was met after it."""
    if not person.get("died"): return {"died": None}
    lo, hi = person["died"]; own = (life or {}).get("death") or {}
    year = own["year"] if own.get("year") and not own.get("hedged") and not own.get("approx") and lo <= own["year"] <= hi else hi
    return {"died": year, **({"diedBy": hi} if hi != year else {})}
