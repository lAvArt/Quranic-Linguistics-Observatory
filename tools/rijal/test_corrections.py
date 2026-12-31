# -*- coding: utf-8 -*-
"""
Tests of corrections.py on a small made-up map.

Run:  python -X utf8 tools/rijal/test_corrections.py
"""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import corrections as C  # noqa: E402

BOOK = """######OpenITI#
#META# x
#META#Header#End#
# مقدمة الكتاب PageV01P009
### $ 1 - سعيد بن فلان
# مات سَنَة مائة (1) بالمدينة ms001
~~وكان ثقة PageV01P010
# ومات أخوه سنة ثلاثين PageV01P011
# وفي الجزء الثاني: ومات أخوه سنة ثلاثين ودفن بها PageV02P011
"""


def person(i: str, name: str, entries: list[str], **more) -> dict:
    return {"id": i, "name": name, "also": [], "kunyas": [], "nisbas": [], "trades": [], "bynames": [], "titles": [], "female": False, "born": None, "died": None,
            "years": [], "books": len({e.split("-")[0] for e in entries}), "entries": [[e, "read"] for e in entries], "score": 1, "tk": None, "siyar": None,
            "taqrib": None, "hkg": None, "teachers": 0, "students": 0, "critics": 0, **more}


def proposal(n: int, record: str, field: str, action: str, was=None, now=None, **more) -> dict:
    return {"id": f"p{n}", "record_id": record, "field": field, "action": action, "current_value": was, "proposed_value": now, "source_key": "mizan", "source_title": "",
            "volume": "1", "page": "10", "quote": "مات سنة مائة", "decided_at": f"2027-01-{n:02d}T00:00:00Z", **more}


class Corrections(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        C.D = Path(self.tmp.name)
        self.put("map-people", [
            person("mizan-v01-1", "سعيد بن فلان", ["mizan-v01-1", "jarh-v01-1", "kabir-v01-1", "kabir-v01-2"], kunyas=["ابو محمد"], died=[90, 90], students=2, teachers=1, critics=1),
            person("tk-5", "مالك بن أنس", ["jarh-v01-5"], born=93, died=[179, 179], teachers=1), person("jarh-v01-6", "بكر", ["jarh-v01-6"], teachers=1),
            person("jarh-v01-7", "عمر", ["jarh-v01-7"], students=1), person("jarh-v01-8", "زيد بن عمر", ["jarh-v01-8"]), person("jarh-v01-9", "زيد بن عمر", ["jarh-v01-9"])])
        self.put("map-lives", [{"person": "mizan-v01-1", "known": "سعيد", "en": "Said", "roles": [], "birth": None, "death": {"year": 90, "place": "مكة", "ev": "x", "src": "jarh-v01-1"},
                                "places": [{"place": "دمشق", "rel": "lived", "src": "kabir-v01-1", "ev": "y"}], "offices": [], "kin": [], "met": [], "events": [], "works": [],
                                "reader": "l", "from": ["mizan-v01-1"], "mixed": "two"}])
        self.put("map-person-places", [{"person": "mizan-v01-1", "home": "D", "home_share": 1, "home_kind": "stated", "places": [
            {"place": "D", "rel": "lived", "tier": "S", "from": [{"src": "words", "entry": "kabir-v01-1", "ev": "y"}]},
            {"place": "M", "rel": "died", "tier": "S", "from": [{"src": "words", "entry": "jarh-v01-1", "ev": "x"}]}]}])
        self.put("map-places", [{"id": "D", "name": "دمشق"}, {"id": "M", "name": "مكة"}, {"id": "A", "name": "المدينة"}])
        link = lambda t, s, src: {"teacher": t, "student": s, "how": "both", "tk": None, "chains": 0, "sources": src, "dates": None, "mutual": False}  # noqa: E731
        self.put("map-relations", [
            link("mizan-v01-1", "tk-5", [{"id": "jarh-v01-1", "side": "students", "n": "مالك"}, {"id": "kabir-v01-1", "side": "students", "n": "مالك"}]),
            link("mizan-v01-1", "jarh-v01-6", [{"id": "kabir-v01-1", "side": "students", "n": "بكر"}]),
            link("jarh-v01-7", "mizan-v01-1", [{"id": "jarh-v01-7", "side": "students", "n": "سعيد"}])])
        self.put("map-verdicts", [{"person": "mizan-v01-1", "critic": "c", "critic_id": "x", "said": [{"words": "ثقة", "quotes": [{"entry": "kabir-v01-1", "quote": "a"}, {"entry": "mizan-v01-1", "quote": "b"}]}]}])

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def put(self, name: str, rows: list[dict]) -> None:
        C.write(name + ".jsonl", (json.dumps(r, ensure_ascii=False) for r in rows))

    def get(self, name: str, key: str = "id") -> dict:
        return {r[key]: r for r in C.load(name + ".jsonl")}

    def apply(self, *rows: dict) -> list[str]:
        return [why for _, why in C.apply(list(rows))[1]]

    # the same examples stand in lib/corrections/validate.test.ts
    def test_fact_id_is_the_one_of_the_site(self) -> None:
        self.assertEqual(C.fact_id("died", {"year": 93}, "mizan-v06-7054"), "c64e26cbc2de8ba2")
        self.assertEqual(C.fact_id("place", {"rel": "died", "place": "المدينة"}), "0b41064fb09eab49")
        self.assertEqual(C.fact_id("person", {"entries": ["jarh-v04-262", "tk-1"], "name": "فلان"}), "5438a9b82fd81c39")

    def test_quote(self) -> None:
        b = C.Book(BOOK)
        hit = b.find("مات سنة مائة بالمدينة وكان ثقة", "1", "10")  # vowels, footnote, line and mark between
        self.assertEqual((hit["volume"], hit["page"], "elsewhere" in hit), ("1", "10", False))
        self.assertTrue(b.find("سنة مائة", "٣", "٧٧")["elsewhere"])
        self.assertEqual(b.find("مات أخوه سنة ثلاثين", "2", "11")["volume"], "2")
        self.assertIsNone(b.find("مات سنة مائتين"))
        self.assertIsNone(b.find("ات سنة مائ"))  # whole words only
        self.assertIsNone(b.find("..."))
        self.assertTrue(b.find("مات سنة مائة … وكان ثقة"))
        self.assertIsNone(b.find("وكان ثقة … مات سنة مائة"))
        self.assertIsNone(b.find("مات سنة مائة 5 بالمدينة"))  # a number that is quoted must be there

    def test_year(self) -> None:
        self.assertEqual(self.apply(proposal(1, "jarh-v01-1", "died", "change", {"year": 90}, {"year": 100})), [])  # asked by an entry id
        p, life = self.get("map-people")["mizan-v01-1"], self.get("map-lives", "person")["mizan-v01-1"]
        self.assertEqual((p["died"], p["died_from"]["correction"]), ([100, 100], "p1"))
        self.assertEqual((life["death"]["year"], life["death"]["place"], life["death"]["correction"]), (100, "مكة", "p1"))
        self.assertEqual((p["corrected"][0]["was"], p["corrected"][0]["now"], p["corrected"][0]["quote"]), ({"year": 90}, {"year": 100}, "مات سنة مائة"))

    def test_twice_is_once(self) -> None:
        c = proposal(1, "mizan-v01-1", "nisba", "add", None, {"text": "المدني"})
        self.apply(c)
        n, _ = C.apply([c])
        self.assertEqual(dict(n), {"already there": 1})
        p = self.get("map-people")["mizan-v01-1"]
        self.assertEqual((p["nisbas"], len(p["corrected"])), (["المدني"], 1))

    def test_names_and_places(self) -> None:
        self.assertEqual(self.apply(
            proposal(1, "mizan-v01-1", "kunya", "change", {"text": "أبو محمد"}, {"text": "أبو عبد الله"}), proposal(2, "tk-5", "name_en", "change", {"text": "x"}, {"text": "Malik"}),
            proposal(3, "mizan-v01-1", "place", "change", {"place": "دمشق", "rel": "lived"}, {"place": "المدينة", "rel": "lived"})), [])
        self.assertEqual(self.get("map-people")["mizan-v01-1"]["kunyas"], ["أبو عبد الله"])
        self.assertEqual(self.get("map-lives", "person")["tk-5"]["en"], "Malik")
        w = self.get("map-person-places", "person")["mizan-v01-1"]
        self.assertEqual(([x["place"] for x in w["places"]], w["home"]), (["M", "A"], None))
        self.assertEqual([x["place"] for x in self.get("map-lives", "person")["mizan-v01-1"]["places"]], ["المدينة"])

    def test_relations(self) -> None:
        why = self.apply(proposal(1, "mizan-v01-1", "student", "remove", {"name": "بكر", "id": "jarh-v01-6"}), proposal(2, "tk-5", "teacher", "add", None, {"name": "عمر"}),
                         proposal(3, "tk-5", "teacher", "add", None, {"name": "زيد بن عمر"}), proposal(4, "tk-5", "teacher", "add", None, {"name": "مالك", "id": "jarh-v01-5"}))
        self.assertEqual(len(why), 2)
        self.assertIn("2 people of the name", why[0])
        self.assertIn("his own teacher", why[1])
        pairs = {(r["teacher"], r["student"]) for r in C.load("map-relations.jsonl")}
        self.assertEqual(pairs, {("mizan-v01-1", "tk-5"), ("jarh-v01-7", "mizan-v01-1"), ("jarh-v01-7", "tk-5")})
        p = self.get("map-people")
        self.assertEqual((p["mizan-v01-1"]["students"], p["jarh-v01-6"]["teachers"], p["tk-5"]["teachers"], p["jarh-v01-7"]["students"]), (1, 0, 2, 2))

    def test_split(self) -> None:
        why = self.apply(proposal(2, "mizan-v01-1", "born", "add", None, {"year": 20}),
                         proposal(1, "mizan-v01-1", "person", "split", None, {"entries": ["kabir-v01-1"], "name": "سعيد الآخر"}))
        self.assertEqual(why, [])
        p, lives, where = self.get("map-people"), self.get("map-lives", "person"), self.get("map-person-places", "person")
        a, b = p["mizan-v01-1"], p["kabir-v01-1"]
        self.assertEqual(([e for e, _ in a["entries"]], a["books"], [e for e, _ in b["entries"]], b["books"]), (["mizan-v01-1", "jarh-v01-1", "kabir-v01-2"], 3, ["kabir-v01-1"], 1))
        self.assertEqual((a["born"], b["born"], b["name"], b["split_from"]), (20, None, "سعيد الآخر", "mizan-v01-1"))
        self.assertEqual((lives["mizan-v01-1"]["places"], lives["kabir-v01-1"]["places"][0]["place"], "mixed" in lives["mizan-v01-1"]), ([], "دمشق", False))
        self.assertEqual((where["mizan-v01-1"]["home"], where["kabir-v01-1"]["places"][0]["place"]), (None, "D"))
        pairs = {(r["teacher"], r["student"], len(r["sources"])) for r in C.load("map-relations.jsonl")}
        self.assertEqual(pairs, {("mizan-v01-1", "tk-5", 1), ("kabir-v01-1", "tk-5", 1), ("kabir-v01-1", "jarh-v01-6", 1), ("jarh-v01-7", "mizan-v01-1", 1)})
        self.assertEqual((a["students"], b["students"], a["critics"], b["critics"]), (1, 2, 1, 1))

    def test_refuses(self) -> None:
        before = (C.D / "map-people.jsonl").read_bytes()
        why = self.apply(proposal(1, "nobody-1", "died", "add", None, {"year": 1}), proposal(2, "tk-5", "died", "add", None, {"year": "1; DROP"}),
                         proposal(3, "mizan-v01-1", "person", "split", None, {"entries": ["mizan-v01-1"], "name": "x"}), proposal(4, "tk-5", "died", "split", None, {"year": 1}),
                         proposal(5, "tk-5", "name", "remove", {"text": "x"}), proposal(6, "mizan-v01-1", "person", "split", None, {"entries": ["jarh-v01-9"], "name": "x"}))
        self.assertEqual(len(why), 6)
        self.assertEqual((C.D / "map-people.jsonl").read_bytes(), before)
        self.assertEqual(len((C.D / "corrections-open.tsv").read_text(encoding="utf-8").splitlines()), 7)

    def test_other_people_stay_as_they_are(self) -> None:
        before = {n: set((C.D / n).read_text(encoding="utf-8").splitlines()) for n in ("map-people.jsonl", "map-relations.jsonl", "map-verdicts.jsonl", "map-lives.jsonl")}
        self.apply(proposal(1, "tk-5", "died", "change", {"year": 179}, {"year": 178}))
        for n, old in before.items():
            now = set((C.D / n).read_text(encoding="utf-8").splitlines())
            self.assertEqual(len(old - now), 1 if n == "map-people.jsonl" else 0, n)


if __name__ == "__main__":
    unittest.main()
