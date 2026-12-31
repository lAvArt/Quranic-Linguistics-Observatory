# -*- coding: utf-8 -*-
"""
Batches for the names and one-line cards of the people who are in Siyar. Their
facts are read already (EXTRACTION_SPEC.md); CARD_SPEC.md asks only for the name
people know them by, that name in English, and one sentence in each language.

Output: .rijal-sources/derived/life/cards/batches/s0001.jsonl …
`--check [batch]` looks for missing people and empty or wrong fields.

Usage:
    python -X utf8 tools/rijal/make_card_batches.py [--check [s0001]]
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from company import siyar_facts  # noqa: E402

D = Path(__file__).resolve().parents[2] / ".rijal-sources" / "derived"
C = D / "life" / "cards"
EACH = 60


def check(names: list[str]) -> None:
    bad = 0
    for n in names:
        want = [json.loads(l)["id"] for l in (C / "batches" / f"{n}.jsonl").open(encoding="utf-8")]
        got, say = {}, []
        for k, l in enumerate((C / "extracted" / f"{n}.jsonl").read_text(encoding="utf-8").splitlines(), 1):
            try:
                r = json.loads(l)
                got[r["id"]] = r
            except (json.JSONDecodeError, KeyError) as e:
                say.append(f"line {k}: {e}")
        say += [f"missing {i}" for i in want if i not in got] + [f"unknown {i}" for i in got if i not in want]
        for i, r in got.items():
            say += [f"{i}: no {f}" for f in ("known", "en", "card_ar", "card_en") if not r.get(f)]
            if re.search(r"[؀-ۿ]", (r.get("en") or "") + (r.get("card_en") or "")):
                say.append(f"{i}: Arabic letters in the English")
        bad += len(say)
        if say:
            print(n, *say[:20], sep="\n  ")
    print("clean" if not bad else f"{bad} notes", f"({len(names)} batches)")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    if "--check" in sys.argv:
        rest = [a for a in sys.argv[1:] if a != "--check"]
        return check(rest or sorted(f.stem for f in (C / "extracted").glob("s*.jsonl")))
    facts = siyar_facts()
    text = {r["id"]: r["text"] for r in map(json.loads, (D / "siyar-entries.jsonl").open(encoding="utf-8"))}
    rows = []
    for l in (D / "map-people.jsonl").open(encoding="utf-8"):
        p = json.loads(l)
        f = facts.get(p["siyar"])
        if not f:
            continue
        def slim(x: dict | None) -> dict:
            return {k: v for k, v in (x or {}).items() if k != "ev" and v not in (None, [], False)}
        rows.append((-(p["books"] * 3 + min(p["teachers"] + p["students"], 300) / 10), {
            "id": p["id"], "name": f["name"].get("header") or p["name"], "known_as": f["name"].get("known_as"), "roles": f.get("roles"),
            "madhhab": f.get("madhhab"), "birth": slim(f.get("birth")), "death": slim(f.get("death")),
            "places": [f"{x['rel']}: {x['place']}" for x in f.get("places") or []][:8], "offices": [slim(x) for x in f.get("offices") or []][:4],
            "events": [slim(x) for x in f.get("events") or []][:6], "works": [x["title"] for x in f.get("works") or []][:4],
            "opening": text[p["siyar"]][:420]}))
    rows.sort(key=lambda r: (r[0], r[1]["id"]))
    (C / "batches").mkdir(parents=True, exist_ok=True)
    (C / "extracted").mkdir(exist_ok=True)
    n = 0
    for n, i in enumerate(range(0, len(rows), EACH), 1):
        with (C / "batches" / f"s{n:04d}.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
            fh.writelines(json.dumps(r, ensure_ascii=False) + "\n" for _, r in rows[i:i + EACH])
    print(f"{len(rows):,} people in {n} batches")


if __name__ == "__main__":
    main()
