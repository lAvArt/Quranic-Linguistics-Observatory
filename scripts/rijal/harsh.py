"""Words that are held back because young people read the page without the book around them.

Held: quotes that insult or curse a person or a group, or tell of cruelty in detail, and summaries as hard as that.
Neutral mentions of a people or a religion, and sober reports of a death, a battle or a prison, stay. No quote is changed.

The patterns hold words of the sources, so they are kept out of the repository, in data/rijal/local:
  harsh-patterns.tsv       reason, tab, pattern; the build stops without it
  held-quotes-extra.tsv    the words, tab, reason: what the patterns miss, added by hand; may be absent
"""
import re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parents[2] / "data/rijal/local"
HEAD = "(?:^| )[وف]?(?:ب|ل|ك)?(?:ال)?"
def rows(name): return [l.rstrip("\n").split("\t")[:2] for l in open(HERE / name, encoding="utf-8") if "\t" in l and not l.startswith("#")]
if not (HERE / "harsh-patterns.tsv").exists():
    sys.exit(f"Missing {HERE / 'harsh-patterns.tsv'}: without it harsh quotes would reach young readers, so nothing is built. "
             "It is not in the repository because it holds words of the sources. Copy it from the machine that has it. Its form is described in scripts/rijal/harsh.py.")
WHY = {why: re.compile(p if why == "anywhere" else f"{HEAD}(?:{p})(?= |$)", re.I) for why, p in rows("harsh-patterns.tsv") if why != "summary"}
HARD = next((re.compile(p, re.I) for why, p in rows("harsh-patterns.tsv") if why == "summary"), None)
if not WHY or not HARD: sys.exit(f"{HERE / 'harsh-patterns.tsv'} is not complete: it needs patterns for quotes and one line for \"summary\".")
EXTRA = rows("held-quotes-extra.tsv") if (HERE / "held-quotes-extra.tsv").exists() else []

def harsh(text, by_hand):
    """Why these words are held back, or None. `text` is the plain form, `by_hand` the plain form of EXTRA."""
    why = by_hand.get(text) or next((k for k, r in WHY.items() if r.search(text)), None)
    return "cruelty in detail" if why == "anywhere" else why

def summary(life):
    """The summary of a life in both languages, or neither when it is hard reading."""
    life = life or {}
    return {"ar": None, "en": None} if HARD.search(life.get("card_en") or "") else {"ar": life.get("card_ar"), "en": life.get("card_en")}
