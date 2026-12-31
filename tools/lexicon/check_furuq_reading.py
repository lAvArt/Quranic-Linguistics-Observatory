# -*- coding: utf-8 -*-
"""
Check a reading of al-ʿAskarī's الفروق اللغوية (FURUQ_READING_SPEC.md) and tie
it to the Quran.

The reader works from the scan alone. Two digital copies of the book serve as
witnesses it never saw:
  * shamela — same edition as the scan (ed. Salīm), typed with many slips,
              pages 268-269 missing; the JK copy is the same typing.
  * masaha  — another edition (Dār al-Āfāq), typed with care.

For every entry this script
  1. checks that `sense` and `difference` are exact pieces of `text`;
  2. finds the same entry in both witnesses and lists every word on which the
     reading stands alone against both (likely misreadings), and every word on
     which it sides with one of them (slips there, or a difference of edition);
  3. compares each Quran quotation with the canonical text, word by word
     (quran_canonical.py), checks a printed reference, and reports passages of the
     Quran that the reading did not mark as such;
  4. looks up each root in the corpus.
It also reports headings a witness has between the first and last entry of a
stretch that the reading lacks.

Usage:
    python -X utf8 tools/lexicon/check_furuq_reading.py .lexicon-cache/furuq/out/*.jsonl
"""

from __future__ import annotations

import argparse
import difflib
import json
import re
import sys
from collections import Counter
from functools import lru_cache
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from corpus_ref import MORPHOLOGY, buckwalter_to_arabic, fold  # noqa: E402
from quran_canonical import compare, unmarked  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
CACHE = REPO / ".lexicon-cache" / "furuq"
WITNESSES = {"shamela": "Shamela0010414.txt", "masaha": "Masaha004742.txt"}
HEAD = re.compile(r"^[\s(\[]*(?:و|ت )?\(?\s*ال[فغق]ر\w*\)?\s*(?:بين|ين|يبن)")


def witness_entries(name: str) -> list[dict]:
    """The witness as [{heading, text}], in book order; markup removed."""
    raw = (CACHE / "openiti" / WITNESSES[name]).read_text(encoding="utf-8")
    raw = raw.split("#META#Header#End#")[1]
    raw = re.sub(r"PageV\d+P\d+|ms\d+|@\w+", " ", raw)
    raw = re.sub(r"\n~~", " ", raw)
    out: list[dict] = []
    for line in raw.splitlines():
        line = line.strip()
        if line.startswith("### |"):
            out.append({"heading": line.lstrip("#| "), "text": ""})
        elif out and line:  # some lines lack their mark
            out[-1]["text"] += " " + line.lstrip("#~ ")
    for e in out:  # folded once here: find_entry compares every entry with all of them
        e["head_words"] = set(words(e["heading"]))
        e["bag"] = Counter(words(e["heading"] + " " + e["text"]))
        e["size"] = sum(e["bag"].values())
    return out


def words(text: str) -> list[str]:
    return fold(text).split()


def find_entry(entry: dict, book: list[dict]) -> tuple[int, float]:
    """Index of the witness entry with the same heading and wording."""
    mine = set(words(entry["heading"]))
    body = Counter(words(entry["text"]))
    size = sum(body.values())
    best, score = -1, 0.0
    for i, other in enumerate(book):
        # Some headings of the witnesses run on into the text, so judge both together.
        head = len(mine & other["head_words"]) / max(len(mine), 1)
        if min(size, other["size"]) / max(size, other["size"], 1) + 0.3 * head <= score:
            continue  # cannot win, whatever the words are
        shared = sum(min(n, other["bag"][w]) for w, n in body.items()) / max(size, other["size"], 1)
        if (value := shared + 0.3 * head) > score:
            best, score = i, value
    return best, score


def differences(mine: list[str], theirs: list[str]) -> dict[int, tuple[str, str]]:
    """{position in mine -> (my words, their words)} where the two part."""
    out = {}
    for op, a, b, c, d in difflib.SequenceMatcher(None, mine, theirs, autojunk=False).get_opcodes():
        if op != "equal" and "".join(mine[a:b]) != "".join(theirs[c:d]):
            out[a] = (" ".join(mine[a:b]), " ".join(theirs[c:d]))
    return out


# --- roots ---

@lru_cache(maxsize=1)
def corpus_roots() -> Counter:
    found = re.findall(r"ROOT:([^|\s]+)", MORPHOLOGY.read_text(encoding="utf-8"))
    return Counter(root_key(buckwalter_to_arabic(r)) for r in found)


def root_key(root: str) -> str:
    return re.sub(r"[اأإآٱئؤ]", "ء", root.replace("-", "").replace(" ", "")).replace("ى", "ي")


# ---------------------------------------------------------------------------

def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("files", nargs="+", type=Path)
    ap.add_argument("--save", type=Path, help="write the entries with references and root counts")
    args = ap.parse_args()

    entries = [json.loads(line) for f in args.files
               for line in f.read_text(encoding="utf-8").splitlines() if line.strip()]
    books = {name: witness_entries(name) for name in WITNESSES}
    total = Counter()
    seen: dict[str, list[int]] = {name: [] for name in books}

    for e in entries:
        notes = []
        pieces = e["difference"] or []
        for label, piece in [("difference", p) for p in ([pieces] if isinstance(pieces, str) else pieces)] + [
                (f"sense of {t['word']}", t["sense"]) for t in e["terms"]]:
            total["pieces"] += piece is not None
            if piece is not None and piece not in e["text"]:
                notes.append(f"NOT IN TEXT {label}: {piece}")
                total["pieces not in text"] += 1

        # Printed references like [يوسف: ٢٤] belong to this edition only.
        mine = words(re.sub(r"\[[^\[\]]*[\d٠-٩]\s*\]", " ", e["text"]))
        total["words"] += len(mine)
        diffs = {}
        for name, book in books.items():
            i, score = find_entry(e, book)
            if score < 0.6:
                notes.append(f"no counterpart in {name} (best {score:.2f})")
                continue
            seen[name].append(i)
            head = words(book[i]["heading"])
            own = len(words(e["heading"]))
            theirs = (head[own:] if len(head) > own + 3 else []) + words(book[i]["text"])
            diffs[name] = differences(mine, theirs)
        total["entries with both witnesses"] += len(diffs) == 2
        for name, found in diffs.items():
            others = [d for n, d in diffs.items() if n != name]
            for at, (a, b) in found.items():
                alone = bool(others) and any(
                    at < x + max(len(p[0].split()), 1) and x < at + max(len(a.split()), 1)
                    for x, p in others[0].items())
                kind = "ALONE" if alone else "slip? " if others else "one witness"
                notes.append(f"{kind} {name}: [{a or '—'}] / [{b or '—'}]")
                total[f"{kind.strip()} {name}"] += 1

        for q in e["quran"]:
            q.update(compare(q["text"], q.get("printed_ref")))
            total[f"quran {q['status']}"] += 1
            total[f"quran reference {q['ref_check']}"] += 1
            if q["status"] in ("differs", "not-found"):
                notes.append(f"QURAN {q['status']}: {q['text']}  {q['refs'][:3]} {q['words']}")
            if q["ref_check"] in ("wrong", "unreadable"):
                notes.append(f"QURAN REFERENCE {q['ref_check']}: {q['printed_ref']}, found {q['refs'][:4]}: {q['text']}")
            if q["vowels"]:
                notes.append(f"QURAN VOWELS {q['refs'][:1]}: {q['vowels']}")
        for words_, ref in unmarked(e["text"], [q["text"] for q in e["quran"]]):
            notes.append(f"QURAN UNMARKED? {ref}: {words_}")
            total["quran unmarked?"] += 1
        for t in e["terms"]:
            t["quran_count"] = corpus_roots().get(root_key(t["root"]), 0) if t["root"] else None
            total["terms"] += 1
            total["terms with a sense"] += t["sense"] is not None
            total["terms whose root is in the Quran"] += bool(t["quran_count"])

        roots = " | ".join(f"{t['word']} ({t['root']}, {t['quran_count']})" for t in e["terms"])
        print(f"\np{e['page']} {e['heading']}  —  {roots}")
        for note in notes + [f"unsure: {u}" for u in e.get("unsure", [])]:
            print("   ", note)

    for name, places in seen.items():
        total[f"used twice in {name}"] = len(places) - len(set(places))
        for a, b in zip(places, places[1:]):
            if 1 < b - a < 6:
                for i in range(a + 1, b):
                    if HEAD.match(books[name][i]["heading"]):
                        print(f"MISSING? {name}: {books[name][i]['heading'][:80]}")

    print("\n--- totals:", len(entries), "entries")
    for key, value in total.items():
        print(f"{value:6} {key}")
    if args.save:
        args.save.write_text("".join(json.dumps(e, ensure_ascii=False) + "\n" for e in entries),
                             encoding="utf-8")


if __name__ == "__main__":
    main()
