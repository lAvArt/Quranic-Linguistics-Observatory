# -*- coding: utf-8 -*-
"""
Is the read concordance complete? For every word with a root in the Quranic
Arabic Corpus, look for a row of المعجم المفهرس that cites the word's verse
under a headword matching the word.

The corpus played no part in the reading, so a missing pair is either a row the
reader skipped, a wrong number (see check_concordance_refs.py), or a word the
book files elsewhere or leaves out. Misses are grouped by root: a root missing
whole is a filing difference, single gaps are the ones to look at.

Usage:
    python -X utf8 tools/lexicon/check_concordance_complete.py
"""

from __future__ import annotations

import json
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from corpus_ref import buckwalter_to_arabic  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
CORPUS = REPO / "public" / "data" / "quranic-corpus-morphology-0.4.txt"
ROWS = REPO / ".lexicon-cache" / "fable-rows.jsonl"
OUT = REPO / ".lexicon-cache" / "concordance-missing.jsonl"


def bones(s: str) -> str:
    """Consonants only: long vowels and hamza seats differ between the corpus's
    Uthmani spelling and the book's."""
    s = re.sub(r"[^\u0621-\u064a\u0671]", "", s)
    s = re.sub(r"^[اٱ]ل(?=..)", "", s)  # "بِعَذَابٍ" is filed under "العَذَاب"
    s = re.sub(r"[اأإآٱءئؤىويـ]", "", s).replace("ة", "ت")
    return s


def matches(b: str, heads: set[str]) -> bool:
    return any(h == b or (h and (h in b or b in h)) or (not h and len(b) < 2) for h in heads)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    words: dict[tuple, dict] = {}
    for line in CORPUS.read_text(encoding="utf-8").splitlines():
        m = re.match(r"\((\d+):(\d+):(\d+):(\d+)\)\t(\S+)\t\S+\t(\S+)", line)
        if not m:
            continue
        s, a, w = map(int, m.group(1, 2, 3))
        e = words.setdefault((s, a, w), {"form": "", "root": None})
        e["form"] += buckwalter_to_arabic(m.group(5))
        r = re.search(r"ROOT:([^|]+)", m.group(6))
        if r:
            e["root"] = buckwalter_to_arabic(r.group(1))

    cited: dict[tuple[int, int], set[str]] = defaultdict(set)
    head = ""
    for line in ROWS.read_text(encoding="utf-8").splitlines():
        r = json.loads(line)
        head = r.get("headword") or head
        # "16, 18, 21, …": one row for the refrain of surat al-Rahman
        for a in re.findall(r"\d+", str(r["ayah"])):
            if str(r["surah_no"]).isdigit():
                cited[int(r["surah_no"]), int(a)].add(bones(head))

    pairs: dict[tuple[str, int, int], bool] = {}
    form: dict[tuple[str, int, int], str] = {}
    for (s, a, _), e in words.items():
        if not e["root"]:
            continue
        b = bones(e["form"])
        # headwords stand without the article, و, ف, ب, ل and pronouns or with them
        hit = matches(b, cited.get((s, a), set()))
        k = (e["root"], s, a)
        pairs[k] = pairs.get(k, False) or hit
        form[k] = e["form"]
    total = Counter(k[0] for k in pairs)
    miss = defaultdict(list)
    for k, ok in pairs.items():
        if not ok:
            miss[k[0]].append(k)
    whole = {r for r, v in miss.items() if len(v) == total[r]}
    n_miss = sum(map(len, miss.values()))
    gaps = {r: v for r, v in miss.items() if r not in whole}
    n_gap = sum(map(len, gaps.values()))
    n = len(pairs)
    print(f"root-in-verse pairs {n:,}; found {n - n_miss:,} ({100*(n-n_miss)/n:.2f}%); roots {len(total):,}, "
          f"complete {len(total) - len(miss):,}")
    print(f"roots missing whole: {len(whole)} ({sum(total[r] for r in whole)} pairs): {sorted(whole)[:40]}")
    print(f"single gaps: {n_gap:,} in {len(gaps)} roots; largest: {[(r, len(v), total[r]) for r, v in sorted(gaps.items(), key=lambda kv: -len(kv[1]))[:15]]}")
    # How often would a row that is not there be "found" through another word?
    # Try each word on a verse that does not have its root.
    rnd = random.Random(1)
    verses, luck = list(cited), Counter()
    in_verse = defaultdict(set)
    for r, s, a in pairs:
        in_verse[s, a].add(r)
    for r, s, a in rnd.sample(list(pairs), 20000):
        v = rnd.choice(verses)
        if r not in in_verse[v]:
            luck[matches(bones(form[r, s, a]), cited[v])] += 1
    rate = luck[True] / sum(luck.values())
    print(f"false-match rate of this test {100*rate:.0f}%, so the true share found is about "
          f"{100*(1 - n_miss / (1 - rate) / n):.2f}%")
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r, v in sorted(miss.items()):
            for _, s, a in v:
                fh.write(json.dumps({"root": r, "surah": s, "ayah": a, "form": form[r, s, a], "whole_root": r in whole},
                                    ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
