# -*- coding: utf-8 -*-
"""
Resolve Arabic place names to al-Ṯurayyā gazetteer entries (with coordinates).

Order of attempts, each stricter than a guess (`twins` and `not_places` stop it before 3):
  1. curated city alias (place_aliases.json)      -> that URI
  2. a quarter, cemetery or mosque of a city      -> that city, via=inside
     a place the gazetteer lacks                  -> uri "x:name", via=curated
     curated region name                          -> kind=region + representative point
  3. exact folded name in the gazetteer
  4. loose folded name (trailing hamza dropped, final ى/ة/ه/ا unified,
     leading ال optional)
Several gazetteer entries under one name: settlements (`_S`) beat their own
region polygons (`_R`); then a single metropole/capital wins; otherwise the
name is reported ambiguous and NOT resolved.
"""

from __future__ import annotations

import json
import re
from collections import defaultdict
from functools import lru_cache
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
GAZ = REPO / ".rijal-sources" / "thurayya" / "places_new_structure.geojson"
ALIASES = Path(__file__).with_name("place_aliases.json")

_DIAC = re.compile(r"[\u0610-\u061a\u064b-\u065f\u0670\u0640]")


def fold(s: str) -> str:
    s = _DIAC.sub("", s or "").strip()
    s = re.sub("[أإآٱ]", "ا", s)
    s = s.replace("ى", "ي").replace("ة", "ه")
    return " ".join(s.split())


def loose(s: str) -> str:
    s = fold(s).rstrip("ء")
    s = re.sub(r"^ال", "", s)
    return re.sub(r"[يها]$", "ا", s)


class Gazetteer:
    def __init__(self) -> None:
        feats = json.loads(GAZ.read_text(encoding="utf-8"))["features"]
        self.by_uri: dict[str, dict] = {}
        self.exact: dict[str, list[dict]] = defaultdict(list)
        self.loose: dict[str, list[dict]] = defaultdict(list)
        for f in feats:
            d = f["properties"]["althurayyaData"]
            lon, lat = f["geometry"]["coordinates"]
            rec = {"uri": d["URI"], "ar": d["names"]["ara"]["common"],
                   "en": d["names"]["eng"]["common"], "lat": lat, "lon": lon,
                   "type": d.get("top_type"), "region": d.get("region_URI")}
            self.by_uri[rec["uri"]] = rec
            for n in {d["names"]["ara"]["common"], d["names"]["ara"].get("common_other") or ""}:
                if n:
                    self.exact[fold(n)].append(rec)
                    self.loose[loose(n)].append(rec)
        al = json.loads(ALIASES.read_text(encoding="utf-8"))
        self.city_alias = {fold(k): v for k, v in al["cities"].items()}
        self.regions = {fold(k): v for k, v in al["regions"].items()}
        self.inside = {fold(k): v for k, v in al["inside"].items()}
        self.nowhere = {x for k in al["not_places"] for b in [re.sub("^ال", "", fold(k))] for x in (b, "ال" + b)}
        self.twins = {fold(k): v for k, v in al["twins"].items()}
        self.only = {k: re.compile(fold(v)) for k, v in al["only"].items()}
        self.extra = {fold(k): (k, *v) for k, v in al["extra"].items()}

    @staticmethod
    def _pick(hits: list[dict]) -> tuple[dict | None, list[str]]:
        uris = list(dict.fromkeys(h["uri"] for h in hits))
        if len(uris) == 1:
            return hits[0], []
        settlements = [h for h in hits if h["uri"].endswith("_S")]
        if len({h["uri"] for h in settlements}) == 1:
            return settlements[0], []
        big = [h for h in settlements if h["type"] in ("metropoles", "capitals")]
        if len({h["uri"] for h in big}) == 1:
            return big[0], []
        return None, uris[:6]

    def resolve(self, name: str) -> dict:
        key = fold(name)
        out: dict = {"name": name}
        if key in self.city_alias and self.city_alias[key] in self.by_uri:
            h = self.by_uri[self.city_alias[key]]
            return {**out, "uri": h["uri"], "lat": h["lat"], "lon": h["lon"], "via": "alias"}
        if key in self.inside:
            h = self.by_uri[self.inside[key]]
            return {**out, "uri": h["uri"], "lat": h["lat"], "lon": h["lon"], "via": "inside"}
        if key in self.extra:
            k, lat, lon = self.extra[key]
            return {**out, "uri": "x:" + k, "lat": lat, "lon": lon, "via": "curated"}
        if key in self.regions:
            code, rep = self.regions[key]
            res = {**out, "kind": "region", "region": code}
            if rep and rep in self.by_uri:
                h = self.by_uri[rep]
                res.update({"uri": h["uri"], "lat": h["lat"], "lon": h["lon"]})
            return res
        if key in self.twins:
            return {**out, "ambiguous": self.twins[key]}
        if key in self.nowhere:
            return out
        for table, k in ((self.exact, key), (self.exact, fold(re.sub(r"^ال", "", name))),
                         (self.loose, loose(name))):
            hits = table.get(k)
            if hits:
                h, amb = self._pick(hits)
                if h is None:
                    return {**out, "ambiguous": amb}
                return {**out, "uri": h["uri"], "lat": h["lat"], "lon": h["lon"]}
        return out


@lru_cache(maxsize=1)
def gazetteer() -> Gazetteer:
    return Gazetteer()
