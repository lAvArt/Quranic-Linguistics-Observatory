# -*- coding: utf-8 -*-
"""
Assemble the reading of al-ʿAskarī's الفروق اللغوية into one file.

Input:  .lexicon-cache/furuq/out/pNNN-NNN.jsonl   (FURUQ_READING_SPEC.md)
        .lexicon-cache/furuq/second-look.jsonl    (answers to the doubtful spots, optional)
Output, all in .lexicon-cache/furuq/ (book text: never in the repository):
  furuq.jsonl          every entry: id, chapter, the reading, each term's root with its
                       count in the Quran, each quotation with its canonical text and
                       reference, and `variants` where the print is confirmed but both
                       digital copies have another word
  furuq-by-root.json   {root as the site writes it: [entry ids]}
  furuq-quran.tsv      every quotation against the canonical text
  doubts.jsonl         spots where both digital copies agree against the reading; a
                       second look at the scan decides (`print` = "reading" or "copies")

Usage:
    python -X utf8 tools/lexicon/build_furuq.py
"""

from __future__ import annotations

import difflib
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from check_furuq_reading import CACHE, WITNESSES, corpus_roots, find_entry, root_key, witness_entries  # noqa: E402
from quran_canonical import bare, canon, compare, loose_key, tokens  # noqa: E402

FIRST, LAST = 29, 314
# First page of each chapter, from the printed index (pp. 316-320).
CHAPTERS = [22, 29, 68, 80, 102, 117, 121, 140, 153, 158, 162, 165, 181, 193, 205, 209, 216,
            220, 237, 246, 254, 257, 261, 268, 270, 274, 286, 289, 293, 296]


# The canonical text follows Ḥafṣ. These quotations follow another of the known readings
# (named from general knowledge; not yet looked up in a book of qirāʾāt).
# {(page, quotation): (verse, the reading)}
READINGS = {
    (226, "ملك يوم الدين"): ("1:4", "مَلِكِ : most readers; مالك is ʿĀṣim, al-Kisāʾī, Yaʿqūb, Khalaf"),
    (268, "برسالتي"): ("7:144", "singular: Nāfiʿ, Ibn Kathīr, Abū Jaʿfar, Rawḥ"),
}


def load() -> list[dict]:
    entries = []
    for file in sorted((CACHE / "out").glob("p*.jsonl")):
        rows = [json.loads(x) for x in file.read_text(encoding="utf-8").splitlines() if x.strip()]
        entries += rows
    on_page: Counter = Counter()
    for e in entries:
        on_page[e["page"]] += 1
        e["id"] = f"furuq-{e['page']:03d}-{on_page[e['page']]}"
        e["chapter"] = sum(start <= e["page"] for start in CHAPTERS)
    pages = [e["page"] for e in entries]
    assert pages == sorted(pages), "entries out of page order"
    return entries


def words_of(text: str) -> list[str]:
    return tokens(re.sub(r"\[[^\[\]]*[\d٠-٩]\s*\]", " ", text))


def hamza_seat(text: str) -> str:
    """Two spellings of one hamza (ينبئ, ينبىء; مؤكد, موكد) come out alike."""
    return bare(text).translate(str.maketrans("أإآؤئى", "اااويي", "ء"))


class Stream:
    """A witness as one run of words, for entries its typist ran together or split."""

    def __init__(self, book: list[dict]):
        self.raw = [w for e in book for w in words_of(e["heading"] + " " + e["text"])]
        keys = [loose_key(w) for w in self.raw]
        self.at = defaultdict(list)
        for i in range(len(keys) - 3):
            self.at[tuple(keys[i:i + 4])].append(i)

    def passage(self, mine: list[str]) -> list[str] | None:
        votes: Counter = Counter()
        for i in range(len(mine) - 3):
            for p in self.at.get(tuple(mine[i:i + 4]), ()):
                for near in (-1, 0, 1):
                    votes[(p - i) // 10 + near] += 1
        if not votes or votes.most_common(1)[0][1] < max(2, len(mine) / 12):
            return None
        start = votes.most_common(1)[0][0] * 10
        return self.raw[max(start - 20, 0):start + len(mine) + 40]


def spots(entry: dict, book: list[dict], stream: Stream) -> dict[tuple[int, int], str] | None:
    """{(from, to) in the reading's words -> the witness's words} where they differ."""
    mine = [loose_key(w) for w in words_of(entry["text"])]
    i, score = find_entry(entry, book)
    raw = words_of(book[i]["text"]) if score >= 0.75 else stream.passage(mine)
    if raw is None:
        return None
    theirs = [loose_key(w) for w in raw]
    out = {}
    for op, a, b, c, d in difflib.SequenceMatcher(None, mine, theirs, autojunk=False).get_opcodes():
        if op == "insert" and a in (0, len(mine)) and score < 0.75:
            continue  # the neighbouring entries
        if op != "equal" and "".join(mine[a:b]) != "".join(theirs[c:d]):
            out[(a, b)] = " ".join(raw[c:d])
    return out


def doubts(entries: list[dict]) -> list[dict]:
    books = {name: witness_entries(name) for name in WITNESSES}
    streams = {name: Stream(book) for name, book in books.items()}
    out = []
    for e in entries:
        found = [spots(e, books[name], streams[name]) for name in WITNESSES]
        found = [f for f in found if f is not None]
        if not found:
            print("in neither copy:", e["id"], e["heading"])
            continue
        found *= 3 - len(found)  # in one copy only: every difference from it is a doubt
        mine = words_of(e["text"])
        for (a, b), theirs in sorted(found[0].items()):
            other = found[1].get((a, b))
            if other is None or loose_key(theirs.replace(" ", "")) != loose_key(other.replace(" ", "")):
                continue
            if a == b and "ﷺ" in e["text"] and other == "صلى الله عليه وسلم":
                continue  # the sign for the same words
            if hamza_seat("".join(mine[a:b])) == hamza_seat(other):
                continue
            if max(b - a, len(theirs.split())) > 12:  # a heading run into the text
                continue
            out.append({"id": e["id"], "spot": a, "page": e["page"], "page_end": e["page_end"],
                        "heading": e["heading"], "before": " ".join(mine[max(a - 5, 0):a]),
                        "reading": " ".join(mine[a:b]), "copies": other,
                        "after": " ".join(mine[b:b + 5])})
    return out


def splits(entries: list[dict]) -> list[dict]:
    """Places where the reading differs from both copies and they from each other."""
    books = {name: witness_entries(name) for name in WITNESSES}
    streams = {name: Stream(book) for name, book in books.items()}
    known = {(q["id"], q["spot"]) for q in doubts(entries)}
    out, seen = [], set()
    for e in entries:
        found = [spots(e, books[name], streams[name]) for name in WITNESSES]
        if None in found:
            continue  # every difference from the one copy is among the doubts
        mine = words_of(e["text"])
        for (a, b), one in sorted(found[0].items()):
            for (c, d), two in found[1].items():
                if a >= max(d, c + 1) or c >= max(b, a + 1) or {(e["id"], a), (e["id"], c)} & known:
                    continue
                lo, hi = min(a, c), max(b, d)
                if (e["id"], lo) in seen or hamza_seat("".join(mine[lo:hi])) in (hamza_seat(one), hamza_seat(two)):
                    continue
                seen.add((e["id"], lo))
                out.append({"id": e["id"], "spot": lo, "page": e["page"], "page_end": e["page_end"],
                            "heading": e["heading"], "before": " ".join(mine[max(lo - 5, 0):lo]),
                            "reading": " ".join(mine[lo:hi]), "copies": one, "copies2": two,
                            "after": " ".join(mine[hi:hi + 5])})
    return out


def site_root(root: str) -> str:
    """The site's root files write a hamza as a plain alif."""
    return root_key(root).replace("ء", "ا")


def main() -> None:
    entries = load()
    second = {}
    if (file := CACHE / "second-look.jsonl").exists():
        second = {(r["id"], r["spot"]): r for r in map(json.loads, file.read_text(encoding="utf-8").splitlines())}

    queries = doubts(entries) + splits(entries)
    total, by_root, rows = Counter(), defaultdict(list), []
    variants = defaultdict(list)
    for q in queries:
        answer = second.get((q["id"], q["spot"]))
        if not answer:
            total["doubtful spots without a second look"] += 1
        elif answer["print"] == "reading":
            variants[q["id"]].append({"print": q["reading"], "copies": q["copies"], "after": q["before"]})
            total["spots confirmed: the print differs from both copies"] += 1
        else:
            total["spots where the reading was wrong and must be corrected"] += 1

    for e in entries:
        e["variants"] = variants[e["id"]]
        for t in e["terms"]:
            t["quran_count"] = corpus_roots().get(root_key(t["root"]), 0) if t["root"] else None
            total["terms"] += 1
            total["terms with a sense"] += t["sense"] is not None
            total["terms sent back to an earlier entry"] += bool(t.get("earlier"))
            if t["quran_count"]:
                total["terms whose root is in the Quran"] += 1
                if e["id"] not in by_root[site_root(t["root"])]:
                    by_root[site_root(t["root"])].append(e["id"])
        total["entries touching a root of the Quran"] += any(t["quran_count"] for t in e["terms"])
        for q in e["quran"]:
            q.update(compare(q["text"], q.get("printed_ref")))
            if known := READINGS.get((e["page"], q["text"])):
                sura, aya = map(int, known[0].split(":"))
                q.update(status="other-reading", refs=[known[0]], note=known[1], canonical=" ".join(
                    w for w, place in zip(*canon()) if place == (sura, aya)))
            total[f"quotations: {q['status']}"] += 1
            total[f"printed references: {q['ref_check']}"] += 1
            rows.append([e["id"], str(e["page"]), q["status"], q["ref_check"], q.get("printed_ref") or "",
                         ", ".join(q["refs"][:6]), q["text"], q["canonical"] or "",
                         "; ".join(q["words"]), "; ".join(q["vowels"])])

    def write(name: str, text: str) -> None:
        (CACHE / name).write_text(text, encoding="utf-8")

    write("furuq.jsonl", "".join(json.dumps(e, ensure_ascii=False) + "\n" for e in entries))
    write("furuq-by-root.json", json.dumps(dict(sorted(by_root.items())), ensure_ascii=False, indent=0))
    write("doubts.jsonl", "".join(json.dumps(q, ensure_ascii=False) + "\n" for q in queries))
    head = ["entry", "page", "status", "reference", "printed", "found", "quotation", "canonical", "words", "vowels"]
    write("furuq-quran.tsv", "\n".join("\t".join(x.replace("\n", " ").replace("\t", " ") for x in r) for r in [head] + rows) + "\n")

    covered = {p for e in entries for p in range(e["page"], e["page_end"] + 1)}
    gaps = [p for p in range(FIRST, LAST + 1) if p not in covered]
    print(len(entries), "entries,", len(by_root), "roots of the Quran")
    print("pages no entry touches:", gaps)
    for key, value in sorted(total.items()):
        print(f"{value:6} {key}")


if __name__ == "__main__":
    main()
