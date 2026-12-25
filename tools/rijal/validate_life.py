# -*- coding: utf-8 -*-
"""
Check the life facts a model read (LIFE_SPEC.md) against the texts it was given.
A fact whose quote is not in the text is dropped.

Output: .rijal-sources/derived/life/verified/<batch>.jsonl

Usage:
    python -X utf8 tools/rijal/validate_life.py l0001
    python -X utf8 tools/rijal/validate_life.py --all
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from validate_extraction import fold  # noqa: E402

LIFE = Path(__file__).resolve().parents[2] / ".rijal-sources" / "derived" / "life"
LISTS = ("places", "offices", "kin", "met", "events", "works")
ROLES = set("صحابي صحابية تابعي خليفة أمير وزير قاض محدث راو حافظ فقيه مفسر مقرئ نحوي لغوي شاعر أديب مؤرخ زاهد صوفي متكلم طبيب فيلسوف فلكي رياضي "
            "قائد ملك سلطان خطيب واعظ مؤذن كاتب تاجر معلم نسابة".split())
PLACE = {"born", "grew_up", "lived", "settled", "visited", "studied", "taught", "ruled", "judged", "fought", "imprisoned", "died", "buried"}


def run(name: str, quiet: bool = False) -> tuple[Counter, list[str]]:
    given = [json.loads(l) for l in (LIFE / "batches" / f"{name}.jsonl").open(encoding="utf-8")]
    src = {r["id"]: r for r in given}
    n, say, seen, rows = Counter(), [], set(), []
    for k, l in enumerate((LIFE / "extracted" / f"{name}.jsonl").read_text(encoding="utf-8").splitlines(), 1):
        if not l.strip():
            continue
        try:
            r = json.loads(l)
        except json.JSONDecodeError as e:
            say.append(f"line {k}: bad JSON ({e.msg} at {e.pos})")
            continue
        s = src.get(r.get("id"))
        if s is None or r["id"] in seen:
            say.append(f"line {k}: {'twice' if s else 'unknown id'} {r.get('id')}")
            continue
        seen.add(r["id"])
        texts = [(t["id"], fold(t["text"])) for t in s["texts"]]

        def found(ev: object) -> str | None:
            if isinstance(ev, list):
                got = [found(e) for e in ev]
                return got[0] if got and all(got) else None
            f = fold(ev) if isinstance(ev, str) else ""
            return next((i for i, t in texts if len(f) >= 4 and f in t), None)

        for f in ("known", "en", "card_ar", "card_en"):
            if not r.get(f):
                say.append(f"{r['id']}: no {f}")
        if re.search(r"[؀-ۿ]", (r.get("en") or "") + (r.get("card_en") or "")):
            say.append(f"{r['id']}: Arabic letters in the English")
        odd = [x for x in r.get("roles") or [] if x not in ROLES]
        if odd:
            say.append(f"{r['id']}: roles not in the list: {odd}")
            r["roles"] = [x for x in r["roles"] if x in ROLES]
        for f in LISTS:
            keep = []
            for x in r.get(f) or []:
                at = found(x.get("ev"))
                if f == "places" and x.get("rel") not in PLACE:
                    say.append(f"{r['id']}: places.rel {x.get('rel')!r}")
                    continue
                n[f, bool(at)] += 1
                if at:
                    keep.append({**x, "src": at})
                else:
                    say.append(f"{r['id']}: {f} quote not found: {str(x.get('ev'))[:90]}")
            r[f] = keep
        for f in ("birth", "death"):
            x = r.get(f)
            if not x or not any(v not in (None, [], "") for q, v in x.items() if q not in ("ev", "approx", "hedged")):
                r[f] = None
                continue
            at = found(x.get("ev"))
            n[f, bool(at)] += 1
            if at:
                x["src"] = at
                if x.get("year") is not None and not (isinstance(x["year"], int) and -70 < x["year"] < 1400):
                    say.append(f"{r['id']}: {f} year {x['year']!r}")
                    x["year"] = None
            else:
                say.append(f"{r['id']}: {f} quote not found: {str(x.get('ev'))[:90]}")
                r[f] = None
        rows.append(r)
    say += [f"missing: {i}" for i in src if i not in seen]
    n["people"] = len(rows)
    (LIFE / "verified").mkdir(exist_ok=True)
    with (LIFE / "verified" / f"{name}.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        fh.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r in rows)
    return n, say


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    if sys.argv[1:] == ["--all"]:
        total, notes = Counter(), 0
        for f in sorted((LIFE / "extracted").glob("*.jsonl")):
            n, say = run(f.stem)
            total += n
            notes += len(say)
            if say:
                print(f"{f.stem}: {len(say)} notes, e.g. {say[0][:120]}")
        for f in (*LISTS, "birth", "death"):
            a, b = total[f, True], total[f, False]
            print(f"{f:8} {a:8,} kept {b:6,} dropped")
        print(f"people {total['people']:,}; notes {notes}")
        return
    for name in sys.argv[1:]:
        n, say = run(name)
        print("\n".join(say[:60]) if say else "clean")
        print(f"{name}: {n['people']} people, {sum(v for k, v in n.items() if isinstance(k, tuple) and k[1])} facts kept")


if __name__ == "__main__":
    main()
