# -*- coding: utf-8 -*-
"""
Link Siyar biographies (verified Fable facts) to hadith-kg and Taqrib people
(tier B links, each with its score and margin).

Candidates share the Siyar name's nasab chain (`X بن Y بن Z`, or a kunya such
as `أبو هريرة`) as a prefix. Scoring, per candidate:
  death year: +3 if within 1 of the Siyar year or one of its alternatives,
              -4 if every Siyar year is more than 3 away (a Taqrib year that
              rests on the ṭabaqa rule and is off by a century: +1)
  +1 per shared nisba, +1 shared kunya, +2 Companion on both sides,
  +min(shared chain, 4) - 2 for chain length.
Accepted only if the best score >= 3 and beats the runner-up by >= 2.

Many Siyar people (caliphs, kings, poets, later scholars) were never hadith
narrators, so unlinked is the normal case for them, not a failure.

A link is `triangulated` when Siyar->Taqrib->hadith-kg (links-taqrib-hkg.jsonl)
lands on the same hadith-kg person as Siyar->hadith-kg directly: three sources
agreeing on one identity. Disagreements are counted and written for review.

Usage:
    python -X utf8 tools/rijal/link_siyar.py
"""

from __future__ import annotations

import glob
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from link_taqrib_hkg import fold, nasab  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
D = REPO / ".rijal-sources" / "derived"


def siyar_years(d: dict | None) -> list[int]:
    if not d or not d.get("year"):
        return []
    return [d["year"], *[a for a in (d.get("alt") or []) if isinstance(a, int)]]


def year_score(years: list[int], other: int | None, century_rule: bool = False) -> int:
    if not years or not other:
        return 0
    best = min(abs(y - other) for y in years)
    if best <= 1:
        return 3
    if century_rule:
        # Only the last two digits are sure. Agreement there is weak evidence
        # (+1): unlike Taqrib<->hadith-kg, there is no shared ṭabaqa to anchor
        # it (al-Saffah d. 136 must not link to Ibn al-Rumi d. 236).
        mod = min(min(abs(y % 100 - other % 100), 100 - abs(y % 100 - other % 100)) for y in years)
        return 1 if mod <= 1 else (-4 if mod > 3 else 0)
    return -4 if best > 3 else 0


def chain_of(name: dict) -> list[str]:
    header = name.get("header") or ""
    ch = nasab(header)
    if len(ch) < 2 and name.get("ism") and name.get("nasab"):
        ch = nasab(f"{name['ism']} {name['nasab']}")
    return ch


def build_index(people: list[dict], key_fields: tuple[str, ...]) -> dict[str, list[dict]]:
    index: dict[str, list[dict]] = defaultdict(list)
    for p in people:
        seen = []
        for f in key_fields:
            ch = nasab(p.get(f) or "")
            if ch and ch not in seen:
                seen.append(ch)
                index[ch[0]].append({**p, "_nasab": ch})
    return index


def best_match(ch, index, score_fn):
    cands = []
    for p in index.get(ch[0], []):
        pc = p["_nasab"]
        k = min(len(ch), len(pc))
        if k < 2 and not (len(ch) == len(pc) == 1 and ch[0].startswith(("ابو", "ام"))):
            continue
        if ch[:k] != pc[:k]:
            continue
        cands.append((score_fn(p) + min(k, 4) - 2, p["id"]))
    if not cands:
        return None, "no-candidate"
    best: dict[str, int] = {}
    for s, pid in cands:  # one person may be indexed under name and shuhra
        best[pid] = max(best.get(pid, -99), s)
    ranked = sorted(best.items(), key=lambda kv: -kv[1])
    top_id, top = ranked[0]
    runner = ranked[1][1] if len(ranked) > 1 else -99
    if top >= 3 and top - runner >= 2:
        return {"id": top_id, "score": top, "margin": top - runner}, "linked"
    return None, "ambiguous" if top >= 3 else "weak"


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    siyar = []
    for f in sorted(glob.glob(str(D / "verified" / "facts-*.jsonl"))):
        siyar += [json.loads(l) for l in Path(f).read_text(encoding="utf-8").splitlines() if l.strip()]
    # The pilot re-extracted 16 biographies that are also in the numbered
    # batches; facts-b*.jsonl sorts first, so the batch version is kept.
    siyar = list({s["id"]: s for s in reversed(siyar)}.values())[::-1]
    hkg = [json.loads(l) for l in (D / "hkg-people.jsonl").read_text(encoding="utf-8").splitlines()]
    taq = [json.loads(l) for l in (D / "taqrib-reconciled.jsonl").read_text(encoding="utf-8").splitlines()]
    t2h = {}
    for l in (D / "links-taqrib-hkg.jsonl").read_text(encoding="utf-8").splitlines():
        if l.strip():
            x = json.loads(l)
            t2h[x["taqrib"]] = x["hkg"]

    for t in taq:
        t["_nis"] = {w for w in fold(t["text"]).split() if w.startswith("ال") and len(w) > 3}
        t["_text"] = fold(t["text"])
    for h in hkg:
        h["_nis"] = {fold(n) for n in h["nisba"]}
        h["_text"] = fold(h["name"] + " " + h["shuhra"])
    hidx = build_index(hkg, ("name", "shuhra"))
    tidx = build_index(taq, ("name",))

    out, stats = [], Counter()
    for s in siyar:
        nm = s.get("name") or {}
        ch = chain_of(nm)
        if not ch:
            stats["no-chain"] += 1
            continue
        years = siyar_years(s.get("death"))
        nis = {fold(n) for n in (nm.get("nisba") or [])}
        kunya = fold(nm.get("kunya") or "")
        companion = "صحابي" in (s.get("roles") or []) or "صحابية" in (s.get("roles") or [])

        def common(p, death, century_rule=False):
            sc = year_score(years, death, century_rule)
            sc += len(nis & p["_nis"])
            if kunya and kunya in p["_text"]:
                sc += 1
            if companion and p.get("tabaqa") == 1:
                sc += 2
            return sc

        h, hs = best_match(ch, hidx, lambda p: common(p, p["death"]))
        t, ts = best_match(ch, tidx, lambda p: common(
            p, (p.get("death") or {}).get("year"),
            (p.get("death") or {}).get("century_source") == "tabaqa_rule"))
        stats[f"hkg-{hs}"] += 1
        stats[f"taqrib-{ts}"] += 1
        rec = {"siyar": s["id"], "hkg": h, "taqrib": t}
        if t and t["id"] in t2h:
            via = t2h[t["id"]]
            if h and h["id"] == via:
                rec["triangulated"] = True
                stats["triangulated"] += 1
            elif h:
                rec["conflict"] = {"direct_hkg": h["id"], "via_taqrib_hkg": via}
                stats["conflict"] += 1
            else:
                rec["hkg_via_taqrib"] = via
                stats["hkg-via-taqrib-only"] += 1
        if h or t:
            out.append(rec)

    (D / "links-siyar.jsonl").write_text(
        "\n".join(json.dumps(r, ensure_ascii=False) for r in out) + "\n", encoding="utf-8")
    n = len(siyar)
    any_link = len(out)
    print(f"Siyar {n:,} biographies -> linked to at least one source: {any_link:,} ({100*any_link/max(n,1):.1f}%)")
    print(f"  hadith-kg: linked {stats['hkg-linked']:,}, ambiguous {stats['hkg-ambiguous']:,}, "
          f"weak {stats['hkg-weak']:,}, no candidate {stats['hkg-no-candidate']:,}")
    print(f"  Taqrib:    linked {stats['taqrib-linked']:,}, ambiguous {stats['taqrib-ambiguous']:,}, "
          f"weak {stats['taqrib-weak']:,}, no candidate {stats['taqrib-no-candidate']:,}")
    print(f"  triangulated (all three agree) {stats['triangulated']:,}; conflicts {stats['conflict']:,}; "
          f"hadith-kg only via Taqrib {stats['hkg-via-taqrib-only']:,}; no name chain {stats['no-chain']:,}")


if __name__ == "__main__":
    main()
