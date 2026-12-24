# -*- coding: utf-8 -*-
"""
Check model-extracted Siyar facts against the source text.

Every fact the model emits carries `ev`, a quote that must occur in the entry
it came from. This script is what makes that rule real: a fact whose quote is
not in the source is dropped and counted, never silently kept. Matching is done
on a folded form (no diacritics/tatweel, unified alef/ya/ta marbuta,
punctuation squeezed) so a copied quote is not lost to an invisible
orthographic difference, while a paraphrase or an invented quote still fails.

Output:
  facts-<batch>.jsonl   verified records (failed facts removed, `_drop` lists them)
  report printed:       pass rate per fact kind, worst entries

Usage:
    python -X utf8 tools/rijal/validate_extraction.py pilot
    python -X utf8 tools/rijal/validate_extraction.py --all
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
DERIVED = REPO / ".rijal-sources" / "derived"
ENTRIES = DERIVED / "siyar-entries.jsonl"
EXTRACTED = DERIVED / "extracted"
VERIFIED = DERIVED / "verified"

_DIAC = re.compile(r"[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]")
_PUNCT = re.compile(r"[\s\u060c\u061b\u061f.,:;!?\"'()\[\]{}«»\-–—_*/\\]+")


def fold(s: str) -> str:
    s = re.sub(r"<[^>]{1,40}>", " ", s)  # stray HTML in a few OpenITI entries
    s = _DIAC.sub("", s)
    s = re.sub("[أإآٱ]", "ا", s)
    s = s.replace("ى", "ي").replace("ة", "ه").replace("ؤ", "و").replace("ئ", "ي")
    s = _PUNCT.sub(" ", s)
    return " ".join(s.split())


# (list key, is a list of facts) — scalar blocks handled separately.
LIST_KINDS = ("places", "teachers", "students", "kin", "met", "offices",
              "grades", "events", "works")
SCALAR_KINDS = ("birth", "death")


def check(record: dict, source: str) -> tuple[dict, Counter, Counter]:
    """Return (cleaned record, passed-by-kind, failed-by-kind)."""
    src = fold(source)
    ok: Counter = Counter()
    bad: Counter = Counter()
    drops: list[dict] = []

    def verified(ev: object) -> bool:
        # birth/death may cite several quotes; every one must be found.
        if isinstance(ev, list):
            return bool(ev) and all(verified(e) for e in ev)
        if not isinstance(ev, str) or len(fold(ev)) < 4:
            return False
        return fold(ev) in src

    for kind in LIST_KINDS:
        kept = []
        for fact in record.get(kind) or []:
            if verified(fact.get("ev")):
                kept.append(fact)
                ok[kind] += 1
            else:
                bad[kind] += 1
                drops.append({"kind": kind, **fact})
        record[kind] = kept

    for kind in SCALAR_KINDS:
        block = record.get(kind) or {}
        has_value = any(block.get(k) not in (None, [], "") for k in
                        ("year", "place", "age", "cause", "era"))
        if not has_value:
            continue
        if verified(block.get("ev")):
            ok[kind] += 1
        else:
            bad[kind] += 1
            drops.append({"kind": kind, **block})
            record[kind] = {"year": None, "alt": [], "place": None, "ev": None}

    record["_drop"] = drops
    return record, ok, bad


def run(batch: str, entries: dict[str, dict]) -> tuple[Counter, Counter, list]:
    path = EXTRACTED / f"{batch}.jsonl"
    out = VERIFIED / f"facts-{batch}.jsonl"
    VERIFIED.mkdir(parents=True, exist_ok=True)
    ok_all: Counter = Counter()
    bad_all: Counter = Counter()
    worst: list[tuple[int, str]] = []
    problems: list[str] = []
    with out.open("w", encoding="utf-8", newline="\n") as fh:
        for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip():
                continue
            try:
                rec = json.loads(line)
            except json.JSONDecodeError as exc:
                problems.append(f"{batch}:{n} bad JSON ({exc.msg})")
                continue
            entry = entries.get(rec.get("id"))
            if entry is None:
                problems.append(f"{batch}:{n} unknown id {rec.get('id')!r}")
                continue
            rec, ok, bad = check(rec, entry["text"])
            rec["_src"] = {"vol": entry["vol"], "page_start": entry["page_start"],
                           "page_end": entry["page_end"]}
            ok_all += ok
            bad_all += bad
            if sum(bad.values()):
                worst.append((sum(bad.values()), rec["id"]))
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
    return ok_all, bad_all, sorted(worst, reverse=True)[:8] + [(-1, p) for p in problems]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("batches", nargs="*")
    ap.add_argument("--all", action="store_true")
    args = ap.parse_args()

    entries = {}
    for line in ENTRIES.read_text(encoding="utf-8").splitlines():
        e = json.loads(line)
        entries[e["id"]] = e

    names = [p.stem for p in sorted(EXTRACTED.glob("*.jsonl"))] if args.all else args.batches
    ok_all: Counter = Counter()
    bad_all: Counter = Counter()
    for name in names:
        ok, bad, worst = run(name, entries)
        ok_all += ok
        bad_all += bad
        for count, what in worst:
            print(f"  {name}: {what}" + (f"  ({count} dropped)" if count >= 0 else ""))

    print(f"\n{'kind':10} {'kept':>7} {'dropped':>8}  pass")
    for kind in SCALAR_KINDS + LIST_KINDS:
        k, b = ok_all[kind], bad_all[kind]
        if k + b:
            print(f"{kind:10} {k:7} {b:8}  {100*k/(k+b):5.1f}%")
    k, b = sum(ok_all.values()), sum(bad_all.values())
    if k + b:
        print(f"{'TOTAL':10} {k:7} {b:8}  {100*k/(k+b):5.1f}%")
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    raise SystemExit(main())
