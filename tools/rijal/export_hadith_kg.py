# -*- coding: utf-8 -*-
"""
Layer A of the rijal graph: narrators, transmission edges and places, taken
from structured data with no language model involved.

Sources
- hadith-kg (`emadjumaah/hadith-kg` on Hugging Face, CC BY 4.0): 49,844
  narrator records (grade, ṭabaqa, birth/death year, residence, death place)
  and 577k isnad chains. Built from a 2017 dump of an online hadith
  encyclopedia; see its `meta` table for build reports.
- al-Ṯurayyā gazetteer (CC BY 4.0): 2,521 places with coordinates.

Edges: in a chain, `sanad_rawis.pos` 0 is the compiler and positions ascend
toward the Companion, so the narrator at pos k+1 transmitted to the one at
pos k. Each adjacent pair is one observed transmission; the edge weight is the
number of distinct chains it appears in. This is "who heard from whom" as the
collections record it — strong evidence of contact, not proof (chains can
carry tadlis and errors; the grades and flags on each narrator say how much).

Places: residence (`iqama`) and death place strings are split and matched to
al-Ṯurayyā by exact folded Arabic name. Ambiguous names (several gazetteer
entries share one name) are left unmatched and listed, never guessed.

Output (under .rijal-sources/derived/, regenerable):
  hkg-people.jsonl   one narrator per line, places resolved where possible
  hkg-edges.tsv      teacher_id, student_id, chains
  hkg-places.json    place name -> gazetteer match (or ambiguity) + counts

Usage:
    python -X utf8 tools/rijal/export_hadith_kg.py
"""

from __future__ import annotations

import json
import re
import sqlite3
import sys
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
SRC = REPO / ".rijal-sources"
DB = SRC / "hadith-kg" / "hadith-kg.db"
OUT = SRC / "derived"

sys.path.insert(0, str(Path(__file__).parent))
from places import gazetteer  # noqa: E402


def split_places(raw: str | None) -> list[str]:
    if not raw:
        return []
    parts = re.split(r"\s*[،,]\s*|\s+ثم\s+|\s+و(?=ال)", raw)
    return [p.strip(" .-") for p in parts if p.strip(" .-")]


def main() -> None:
    db = sqlite3.connect(f"file:{DB.as_posix()}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    gaz = gazetteer()
    n_gaz = len(gaz.by_uri)
    place_counts: Counter = Counter()

    def resolve(name: str) -> dict:
        place_counts[name] += 1
        return gaz.resolve(name)

    OUT.mkdir(parents=True, exist_ok=True)
    n_people = 0
    with (OUT / "hkg-people.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for r in db.execute("SELECT * FROM rawis ORDER BY id"):
            rec = {
                "id": f"hkg-{r['id']}",
                "name": r["name"], "shuhra": r["nickname"],
                "grade": r["rank"], "grade_no": r["rank_no"],
                "tabaqa": r["tabaka"] or None,
                "bukhari": bool(r["is_bukhari"]), "muslim": bool(r["is_muslim"]),
                "tadlis": bool(r["has_tadlis"]), "ikhtilat": bool(r["has_ikhtilat"]),
                "riwaya": r["riwaya_qty"],
                "birth": r["birth_year"], "birth_raw": r["birth_year_raw"],
                "death": r["death_year"], "death_raw": r["death_year_raw"],
                "age_raw": r["age_raw"], "profession": r["profession"],
                "nisba": [n for n in re.split(r"\s*[،,]\s*", r["nasab"] or "") if n],
                "lived": [resolve(p) for p in split_places(r["iqama"])],
                "died_at": [resolve(p) for p in split_places(r["death_place"])],
                "stub": bool(r["is_stub"]),
            }
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
            n_people += 1

    edges = db.execute(
        """SELECT b.rawi_id AS teacher, a.rawi_id AS student,
                  COUNT(DISTINCT a.sanad_id) AS chains
           FROM sanad_rawis a JOIN sanad_rawis b
             ON b.sanad_id = a.sanad_id AND b.pos = a.pos + 1
           WHERE a.pos > 0 AND a.rawi_id != b.rawi_id
           GROUP BY b.rawi_id, a.rawi_id"""
    ).fetchall()
    with (OUT / "hkg-edges.tsv").open("w", encoding="utf-8", newline="\n") as fh:
        fh.write("teacher\tstudent\tchains\n")
        for e in edges:
            fh.write(f"hkg-{e['teacher']}\thkg-{e['student']}\t{e['chains']}\n")

    matched = {}
    for name, count in place_counts.most_common():
        matched[name] = {"count": count, **gaz.resolve(name)}
    (OUT / "hkg-places.json").write_text(
        json.dumps(matched, ensure_ascii=False, indent=1), encoding="utf-8")

    total = sum(v["count"] for v in matched.values())
    ok = sum(v["count"] for v in matched.values() if "uri" in v)
    amb = sum(v["count"] for v in matched.values() if "ambiguous" in v)
    print(f"people: {n_people:,}   edges: {len(edges):,} (pos 0 = compiler excluded)")
    print(f"gazetteer: {n_gaz:,} places; place mentions: {total:,} "
          f"-> matched {ok:,} ({100*ok/max(total,1):.1f}%), ambiguous {amb:,}, "
          f"distinct names {len(matched):,}")
    print("top unmatched:", [n for n, v in matched.items() if "uri" not in v][:25])


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
