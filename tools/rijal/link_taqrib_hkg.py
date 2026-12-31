# -*- coding: utf-8 -*-
"""
Link Taqrib al-Tahdhib narrators to hadith-kg narrators (tier B links).

Candidates: hadith-kg names that share the Taqrib entry's nasab chain
(`X بن Y بن Z`) as a prefix in either direction — Taqrib abbreviates long
chains, hadith-kg sometimes spells them out. Scoring:
  +3 same ṭabaqa (both use Ibn Hajar's 12-layer scale)
  +3 death year within 1   /  -4 death years differ by more than 3
  +1 per shared nisba      /  +1 same grade family
Accepted only if the best score >= 3 and beats the runner-up by >= 2; every
link keeps its score so the UI can show how sure it is. Unlinked and ambiguous
entries are counted, not forced.

Because death years are parsed independently on both sides (Taqrib via the
century rule in parse_taqrib.py), their agreement over the linked set is also
a measured check on both parsers.

Usage:
    python -X utf8 tools/rijal/link_taqrib_hkg.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
D = REPO / ".rijal-sources" / "derived"

_DIAC = re.compile(r"[\u0610-\u061a\u064b-\u065f\u0670\u0640]")


def fold(s: str) -> str:
    s = _DIAC.sub("", s or "")
    s = re.sub("[أإآٱ]", "ا", s).replace("ى", "ي").replace("ة", "ه")
    return " ".join(s.split())


def nasab(name: str) -> list[str]:
    """The `X بن Y بن Z` chain at the start of a name (compound names kept)."""
    toks = fold(name).split()
    out: list[str] = []
    i = 0
    while i < len(toks):
        t = toks[i]
        if t in ("عبد", "ابو", "ابي", "ام") and i + 1 < len(toks):
            out.append(t + " " + toks[i + 1])
            i += 2
        elif t.startswith("ال") and out:
            break
        else:
            out.append(t)
            i += 1
        if i < len(toks) and toks[i] in ("بن", "ابن", "بنت"):
            out.append("بن")
            i += 1
        else:
            break
    return [t for t in out if t != "بن"]


def grade_family(g: str | None) -> str | None:
    if not g:
        return None
    for fam in ("صحاب", "ثقه", "صدوق", "مقبول", "مجهول", "ضعيف", "متروك", "كذاب"):
        if fam in fold(g):
            return fam
    return None


def death_score(d: dict | None, hd: int | None) -> int:
    """+3 same year (±1), -4 more than 3 apart. A Taqrib year whose century
    came from the ṭabaqa rule is only sure in its last two digits, so a
    candidate exactly a century off still counts as agreement (+2, slightly
    weaker) instead of being penalised for the rule's own exceptions."""
    if not d or not d.get("year") or not hd:
        return 0
    td = d["year"]
    diff = abs(td - hd)
    if diff <= 1:
        return 3
    if d.get("century_rule"):
        dd = abs(td % 100 - hd % 100)
        dd = min(dd, 100 - dd)
        if dd <= 1:
            return 2
        return -4 if dd > 3 else 0
    return -4 if diff > 3 else 0


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    hkg = [json.loads(l) for l in (D / "hkg-people.jsonl").read_text(encoding="utf-8").splitlines()]
    taq = [json.loads(l) for l in (D / "taqrib.jsonl").read_text(encoding="utf-8").splitlines()]

    index: dict[str, list[dict]] = defaultdict(list)
    for h in hkg:
        ch = nasab(h["name"])
        h["_nasab"] = ch
        if ch:
            index[ch[0]].append(h)
        # Kunya/laqab-only Taqrib entries ("أبو إبراهيم الأشهلي") match on shuhra.
        sh = nasab(h["shuhra"])
        if sh and sh[0].startswith(("ابو", "ابي", "ام")) and sh != ch:
            index[sh[0]].append({**h, "_nasab": sh})

    links = []
    stats = Counter()
    by_taq = {t["id"]: t for t in taq}
    for t in taq:
        ch = nasab(t["name"])
        if not ch:
            stats["no-nasab"] += 1
            continue
        nis = {w for w in fold(t["text"]).split() if w.startswith("ال") and len(w) > 3}
        cands = []
        for h in index.get(ch[0], []):
            hc = h["_nasab"]
            k = min(len(ch), len(hc))
            if k < 2 and not (len(ch) == len(hc) == 1):
                continue
            if ch[:k] != hc[:k]:
                continue
            score = 0
            if t["tabaqa"] and h["tabaqa"] == t["tabaqa"]:
                score += 3
            score += death_score(t.get("death"), h["death"])
            score += len(nis & {fold(n) for n in h["nisba"]})
            # Six-Books sigla vs the dataset's Bukhari/Muslim flags.
            sig = set(t["sigla"])
            in_b = bool(sig & {"خ", "ع"})
            in_m = bool(sig & {"م", "ع"})
            if sig and not h["stub"]:
                score += 1 if (in_b == h["bukhari"] and in_m == h["muslim"]) else -2
            if grade_family(t["grade"]) and grade_family(t["grade"]) == grade_family(h["grade"]):
                score += 1
            score += min(k, 4) - 2  # longer shared chain, more specific
            cands.append((score, h["id"], h))
        if not cands:
            stats["no-candidate"] += 1
            continue
        cands.sort(key=lambda c: -c[0])
        best = cands[0]
        runner = cands[1][0] if len(cands) > 1 else -99
        if best[0] >= 3 and best[0] - runner >= 2:
            stats["linked"] += 1
            td = (t.get("death") or {}).get("year")
            hd = best[2]["death"]
            if td and hd:
                stats["both-death"] += 1
                stats["death-agree"] += abs(td - hd) <= 1
            links.append({"taqrib": t["id"], "hkg": best[1], "score": best[0],
                          "margin": best[0] - runner})
        else:
            stats["ambiguous" if best[0] >= 3 else "weak"] += 1

    # Century reconciliation. Taqrib writes death years without the century and
    # parse_taqrib.py applies Ibn Hajar's ṭabaqa rule, which has unflagged
    # exceptions (al-Nakhaʿi: ṭabaqa 5, d. 96; Ishaq al-Azraq: ṭabaqa 9,
    # d. 195). When the linked dataset year has the same last two digits, it
    # settles the century; otherwise the rule stands, marked as such.
    by_t = {l["taqrib"]: l for l in links}
    by_h = {h["id"]: h for h in hkg}
    fixed = 0
    for t in taq:
        d = t.get("death")
        if not d:
            continue
        d["century_source"] = "written" if not d["century_rule"] else "tabaqa_rule"
        l = by_t.get(t["id"])
        hd = by_h[l["hkg"]]["death"] if l else None
        if hd and d["century_rule"] and abs(hd % 100 - d["year"] % 100) <= 1 and hd // 100 != d["year"] // 100:
            shift = (hd // 100 - d["year"] // 100) * 100
            d["year"] += shift
            if d.get("alt"):
                d["alt"] += shift
            d["century_source"] = "linked_dataset"
            fixed += 1
    (D / "taqrib-reconciled.jsonl").write_text(
        "\n".join(json.dumps(t, ensure_ascii=False) for t in taq) + "\n", encoding="utf-8")
    agree = both = 0
    for l in links:
        d = by_taq[l["taqrib"]].get("death")
        hd = by_h[l["hkg"]]["death"]
        if d and hd:
            both += 1
            agree += abs(d["year"] - hd) <= 1
    print(f"century corrected from linked dataset: {fixed}; agreement after: "
          f"{agree:,}/{both:,} ({100*agree/max(both,1):.1f}%)")

    (D / "links-taqrib-hkg.jsonl").write_text(
        "\n".join(json.dumps(l, ensure_ascii=False) for l in links) + "\n", encoding="utf-8")
    n = len(taq)
    print(f"Taqrib {n:,} -> linked {stats['linked']:,} ({100*stats['linked']/n:.1f}%), "
          f"ambiguous {stats['ambiguous']:,}, weak {stats['weak']:,}, "
          f"no candidate {stats['no-candidate']:,}, no nasab {stats['no-nasab']:,}")
    if stats["both-death"]:
        print(f"death year agreement on linked pairs with both years: "
              f"{stats['death-agree']:,}/{stats['both-death']:,} "
              f"({100*stats['death-agree']/stats['both-death']:.1f}%)")


if __name__ == "__main__":
    main()
