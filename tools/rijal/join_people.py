# -*- coding: utf-8 -*-
"""
One person, many books: join the entries of all the split works to each other,
also where nobody in the backbone (Tahdhib al-Kamal, Siyar) stands behind them.

Two entries are weighed as the same person or as two namesakes. The score is a
log-odds, the sum of four kinds of evidence:

  name    how many namesakes to expect. "أصرم بن حوشب" stands once in every
          book, so the name nearly settles it; "محمد بن أحمد" stands 200 times
          in one book, and only a grandfather, nisba or kunya in common, each
          counted by its rarity, brings the number down.
  text    rare words both entries use (teachers, students, a verdict, an
          anecdote): the books copy one another. What an amount of shared
          wording is worth is measured on entries already linked: how often it
          occurs with one person, how often with two namesakes.
  years   the death years agree or clash; a book's period stands in for a
          missing year only to rule people out.
  titles  "شهاب الدين" and the like: brothers can share every name but this one.
  against a different kunya, no nisba in common, both in one book.

Joining goes in rounds. A pair is joined if its score reaches the threshold and
no rival comes near: someone else who fits almost as well and who cannot be the
same person as the first (both in one book, other fathers, other years). What is
joined pools its names, years and words, and is weighed again.

A year that lost its century ("47" beside 347) counts as agreeing. Books do
differ about a death by decades, so years more than 5 apart forbid a join only
if the wording has nothing special in common.

Never joined: two people of the backbone (unless one comes from Tahdhib al-Kamal
and one from Siyar, with the same year and a high score), men and women, contradicting lines of
fathers (unless three names or more and the death year agree: books misspell
ancestors, or skip them). Two entries of one book are nearly always two people, but not always
(Tarikh al-Islam and Ibn Hibban's Thiqat list some men under two layers), so
that takes much stronger evidence.

What stays open goes to a reading model (make_pair_batches.py, PAIRS_SPEC.md),
whose answers, pairs/answers.jsonl, are applied last (checked_pairs.tsv, settled by hand, goes before them): "same" joins two people
unless another answer, two backbone people or two years stand against it.
Hidden test pairs among the questions say how far it can be trusted (score_pairs.py).

Last come the books that name narrators in passing (SHORT): "سألته عن غيلان بن جامع
فقال ثقة" is placed if one man fits the name, or one is by far the best known.

Output, .rijal-sources/derived/:
  persons.jsonl       {id (the backbone's, or else his first entry's: a new run may
                       move him, but the old id still leads to him through `entries` and `also`), person, chain, lines (other lines of fathers he goes by), kunyas, nisbas, once (those of them
                       that one entry alone gives him), titles, female, died, years,
                       books, entries: [[entry id, how]], score}
                      how: backbone, companions, joined, read (joined by the
                      reading model), name (placed by name alone, see by_name), alone; score = the weakest
                      join; died = what most books say, years = all they say
  mentions-open.tsv   records of the books that only mention people (MENTIONS in
                      split_works.py) and could not be joined to anybody
  persons-open.tsv    for review: "rival", pairs good enough that a rival keeps
                      open, and "likely", pairs that score 3 to 5

Usage:
    python -X utf8 tools/rijal/join_people.py          # join and write
    python -X utf8 tools/rijal/join_people.py --test links   # tests only, write nothing;
    python -X utf8 tools/rijal/join_people.py --test years   # the two can run side by side
"""

from __future__ import annotations

import argparse
import hashlib
import inspect
import json
import math
import pickle
import re
import sys
import time
from collections import Counter, defaultdict
from functools import lru_cache
from multiprocessing import Pool
from pathlib import Path
from zlib import crc32

sys.path.insert(0, str(Path(__file__).parent))
from link_shelf import PERIOD  # noqa: E402
from resolve_tahdhib_links import fold, is_subsequence, person  # noqa: E402
from split_works import ALL, EXTRA, MENTIONS, SUPPORT, first_words  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
D = REPO / ".rijal-sources" / "derived"
PROCS = 11
PEOPLE = 150_000  # rough number of different people in all the books
THRESHOLD = 5.0  # below it a join is only proposed
PROPOSE = 3.0
TWICE = 8.0  # the price of saying that one book lists a person twice
SURE = 8.0  # what it takes to join two people of the backbone
STRAY = 2.0  # the price of fathers that differ further back
MARGIN = 2.0
ROUNDS = 4
BACKBONE = {"backbone tk", "backbone siyar"}
PAIR = 1 << 40  # marks the number of a pair of neighbouring words

SPAN = {**PERIOD, "isaba": (0, 120), "istiab": (0, 120), "usd": (0, 120), "baghawi": (0, 120), "ibnmanda": (0, 120),
        "abunuaym_sahaba": (0, 120), "ibnsaad": (0, 240), "jarh": (0, 330), "kabir": (0, 258), "baghdad": (0, 465),
        "dimashq": (0, 575), "tahdhib": (0, 320), "kashif": (0, 320), "tadhhib": (0, 320), "mughultay": (0, 320),
        "mizan": (0, 748), "mughni": (0, 748), "diwan": (0, 748), "lisan": (0, 855), "ibnjawzi_ducafa": (0, 597),
        "tadhkira": (0, 748), "tarikhislam": (0, 748), "wafayat": (0, 685), "qurra": (0, 748), "ghaya": (0, 835),
        "mufassirin": (0, 946), "wafi": (0, 765), "fawat": (0, 765), "jamictahsil": (0, 320), "tuhfattahsil": (0, 320),
        "shadharat": (0, 1002), **EXTRA}
# One name in two spellings.
SAME = {"اسمعيل": "اسماعيل", "ابرهيم": "ابراهيم", "اسحق": "اسحاق", "قسم": "قاسم", "حرث": "حارث", "سليمن": "سليمان",
        "سفين": "سفيان", "معويه": "معاويه", "عثمن": "عثمان", "هرون": "هارون", "خلد": "خالد", "داوود": "داود",
        "مروة": "مروه", "لقمن": "لقمان", "رحمان": "رحمن", "عبد الرحمان": "عبد الرحمن", "ياسين": "يس", "هاني": "هانئ"}
GLUED = re.compile(r"\b(عبد|عبيد)(ال[ء-ي]{2,})")
OF_GOD = re.compile(r"\b(?!عبد |عبيد )([ء-ي]{3,}) الله\b")  # "هبة الله" is one name
STOP = re.compile(r"\s(?:رو[يى]|يرو[يى]|يروون|سمع|سمعت|حدث|عن|وعنه|وعن|سكن|قال|وقال|مات|توفي|ولد|كان|وكان|له|لها|في|ذكره|شيخ|ثقة|صدوق|"
                  r"ضعيف|مجهول|متروك|وثقه|ضعفه|قدم|ولي|صاحب|قاضي|أحد|من|ومن|ممن|أخو|والد|عم|جد|ابن أخي|ابن عم|مولى|حكى|كتب|هو|وهو|شهد|أسلم|"
                  r"الذي|يقال|ويقال|وقيل|قيل|نزيل|سبط|تفقه|قرأ|أخذ|لقي|رأى|أدرك|يعرف|ويعرف|المعروف)\s")
WORD = re.compile(r"[ء-ي]+")
EMPTY = {"بن", "ابن", "بنت", "ابو", "ابي", "ابا", "ام", "عبد", "من", "في", "عن", "علي", "الي", "ان", "انه", "قال", "وقال", "وعنه",
         "روي", "عنه", "وهو", "هو", "كان", "وكان", "ما", "لا", "الله", "رضي", "صلي", "عليه", "وسلم", "ذلك", "هذا", "له", "ولا"}


def load(name: str) -> list[dict]:
    return [json.loads(l) for l in (D / name).read_text(encoding="utf-8").splitlines() if l.strip()]


def bare(t: str) -> str:
    """Without the titles before the name: "شمس الدين محمد بن نصير", "الأشوني
    المالكي يوسف بن مرحب", also after a kunya."""
    m = re.match(r"(?:ابو|ام) (?:عبد |عبيد )?[ء-ي]+ (?!بن |ابن |بنت )", t)
    lead, w = (m.group(0), t[m.end():].split()) if m else ("", t.split())
    while len(w) > 1:
        if len(w) > 2 and w[1] == "الدين" and w[2] not in ("بن", "ابن"):
            w = w[2:]
        elif w[0] in TITLES or w[0].startswith("ال") and w[1] not in ("بن", "ابن", "بنت") and any(x in ("بن", "بنت") for x in w[2:]):
            w = w[1:]
        else:
            break
    return lead + " ".join(w)


RANKS = {"الشيخ", "الامام", "القاضي", "الحافظ", "الفقيه", "العلامه", "الامير", "الوزير", "السلطان", "المحدث", "الخطيب", "الاديب", "الرئيس",
         "الشريف", "الاجل", "الصالح", "الزاهد", "العدل", "العالم", "الكبير", "السيد", "المقرئ", "الواعظ", "الملك", "شيخنا", "شيخ", "قاضي",
         "القضاه", "الشيوخ", "الاسلام", "امير", "المومنين", "الاوحد", "الثقه", "الفاضل", "المفتي", "المسند", "الاستاذ", "الخواجا"}


@lru_cache(None)
def isms() -> frozenset[str]:
    return (frozenset(fold(w) for w in first_words()) | {"عبد", "عبيد", "هبهالله"}) - {"بن", "ابن", "ابو", "ابي", "ابا", "ام", "مولي", "والد", "ابيه", "اخيه", "عمه", "جده", "رجل", "غيره"}


# al-Mundhiri and his time give nearly every father both: "علي بن أبي الفرج المبارك بن صافي"
BOTH_NAMES = {"mundhiri", "wafayat", "taqyid", "dhayltaqyid", "naysabur", "ansab", "lubab", "dubaythi", "takmil"}


def both_names(r: dict) -> bool:
    return r["work"] in BOTH_NAMES or r["work"] == "tarikhislam" and (r.get("death_range") or [0])[0] >= 450


def plain_fathers(t: str, both: bool = False) -> str:
    """"أحمد بن القاضي الأجل أبي نصر محمد بن علي": the father is Muhammad. Titles go, and
    a kunya behind them, if a first name follows. A kunya without a title stays: the
    early books know such a father by it alone ("بن أبي فروة عبد الرحمن"); in a book
    that gives both (`both`) it goes too."""
    w = t.split()
    k = 0
    while k < len(w):
        if w[k] in ("بن", "ابن", "بنت", "ابنه"):
            i = k + 1
            while i < len(w) - 1 and (w[i] in RANKS or w[i + 1] == "الدين" or w[i].startswith("ال") and w[i][2:] in SHORT_TITLE):
                i += 2 if w[i + 1] == "الدين" else 1
            if (both or k + 1 < i) and i < len(w) - 1 and w[i] == "ابي":  # "سالم بن العلاء أبو العلاء" is his own kunya
                j = i + (3 if w[i + 1] in ("عبد", "عبيد") else 2)
                after = j + (2 if j < len(w) and w[j] in ("عبد", "عبيد") else 1)
                if j < len(w) and w[j] in isms() and (not w[j].startswith("ال") or after < len(w) and w[after] in ("بن", "ابن")) and (after >= len(w) or w[after] in ("بن", "ابن") or w[after].startswith("ال")):
                    i = j
            if i > k + 1 and i < len(w) and (w[i] in isms() or w[i] == "ابي"):
                del w[k + 1:i]
        k += 1
    return " ".join(w)


# words after which the next name is somebody else's
OTHERS = set("بن ابن بنت ابنه وابنه مولي مولاه اخو اخي اخت اخوات والد والده والدت ابيه صاحب عن حدث حدثنا حدثني نا انا انبا قال روي يروي سمع رجل ولد عم عمه عمته جد جده "
             "خال خاله زوج زوجه امراه ام قتل قتله جار بني اصحاب تلميذ مع له كان ذكره ذكر يقال اسمه واسمه اختلف غلام كاتب مملوك مملوكه عتيق عتيقه مستولده جاريه حاضنه ال ابنا ولي انه ان "
             "بعد اعلي سال سئل مات الي علي قلت هو قبل وزن وهم وهو اما سبط حفيد متابعه مقرونا قرنه لقب مثله فتي صاحبه اخرج وعظ حجم معتق اخبرنا انبانا حديثه حديث ظئر غاير تلا استاذ ابي جليس كني لا وله روايه".split())


def after_praise(t: str) -> str:
    """"شيخ الاسلام علم الاعلام ... شهاب الدين ابو الفضل احمد بن علي", "والاربعه محمد بن ادريس",
    "واخوه عبيد بن ابي الجعد": an opening that is no name goes, up to the first "name بن",
    unless a word on the way says that the name is a relative's."""
    w = t.split()
    if len(w) > 5 and w[0] == "ابو":  # "ابو حنيفه الامام الاعظم فقيه العراق النعمان بن ثابت"
        n = 3 if w[1] in ("عبد", "عبيد") else 2
        rest = " ".join(w[n:])
        return " ".join(w[:n]) + " " + after_praise(rest) if w[n] not in ("بن", "ابن") else t
    if len(w) < 4 or w[1] in ("بن", "ابن", "بنت", "ابنه") or w[0] in isms() or w[0] in OTHERS or w[0] in ("ابو", "ابي", "ابا", "عبد", "عبيد"):
        return t
    for i in range(1, min(len(w) - 2, 18)):
        of_god = w[i] in ("عبد", "عبيد") and i + 3 < len(w) and w[i + 1].startswith("ال") and w[i + 2] in ("بن", "ابن")
        if of_god or w[i] in isms() and w[i + 1] in ("بن", "ابن"):
            if w[i - 1] in ("ابو", "ابي", "ابا", "ام"):
                return t
            k = next((i - a for a in (2, 3) if i - a >= 0 and w[i - a] == "ابو"), i)
            return " ".join(w[k:])
        if w[i] in OTHERS:
            return t
    return t


def line(name: str, both: bool = False) -> dict:
    p = person(plain_fathers(after_praise(bare(OF_GOD.sub(r"\1الله", GLUED.sub(r"\1 \2", fold(name))))), both))
    p["chain"] = [SAME.get(x, x) for x in p["chain"]]
    return p


def names_of(name: str, header: str, both: bool = False) -> tuple[tuple[str, ...], frozenset[str], frozenset[str], frozenset[str]]:
    """The line of fathers, the kunyas, the nisbas and the titles in الدين, from the part of the
    entry that still names the person."""
    p = line(name, both)
    head = " ".join(header.split())
    m = STOP.search(head + " ", len(name) if head.startswith(name) else 0)
    head = GLUED.sub(r"\1 \2", fold((head[: m.start()] if m else head)[:260]))
    toks = WORD.findall(head)
    kun = {p["kunya"]} if p["kunya"] else set()
    for i, t in enumerate(toks[:-1]):
        if t == "ابو" and (i == 0 or toks[i - 1] not in ("بن", "ابن", "بنت", "ابنه", "اخو", "مولي")) or t == "ام" and i == 0:
            n = 3 if toks[i + 1] in ("عبد", "عبيد") and i + 2 < len(toks) else 2
            kun.add(t + " " + " ".join(toks[i + 1: i + n]))
    nis = {t for i, t in enumerate(toks) if t.startswith("ال") and len(t) > 4 and (i == 0 or toks[i - 1] not in ("عبد", "عبيد", "بن", "ابن", "ابو", "ابي", "ام"))
           and t[2:] not in p["chain"]}
    laq = {t for i, t in enumerate(toks[:-1]) if toks[i + 1] == "الدين" and (i == 0 or toks[i - 1] not in ("بن", "ابن", "بنت", "ابنه"))}
    laq |= {t[2:] for i, t in enumerate(toks) if t[2:] in SHORT_TITLE and t.startswith("ال") and (i == 0 or toks[i - 1] not in ("بن", "ابن", "بنت", "ابنه"))}
    return tuple(p["chain"][:7]), frozenset(kun), frozenset(n for n in nis - TITLES if n[2:] not in SHORT_TITLE), frozenset(laq)


# al-Sakhawi writes الشهاب for شهاب الدين
SHORT_TITLE = {"شهاب", "شمس", "جمال", "زين", "بدر", "تقي", "نور", "سراج", "برهان", "عز", "محب", "كمال", "صدر", "جلال", "علاء", "صلاح",
               "شرف", "فخر", "تاج", "نجم", "مجد", "ضياء", "عماد", "محيوي", "ولي", "بهاء", "عفيف", "موفق", "معين", "قطب", "سعد"}
TITLES = {"الشيخ", "الامام", "الحافظ", "القاضي", "الفقيه", "العلامه", "المحدث", "الصحابي", "الاول", "الثاني", "الكبير", "الصغير", "الدين",
          "الامير", "الاصل", "المولد", "الدار", "النبي", "رسول", "الزاهد", "الواعظ", "الخطيب", "العالم", "الصالح", "الشيخه", "الاديب",
          "الكاتب", "الشاعر", "المقرئ", "النحوي", "الصوفي", "العدل", "السيد", "الشريف", "الاجل", "الرئيس", "الوزير", "الحاج", "العابد"}


def years_of(r: dict) -> tuple[int, ...]:
    if r["work"] in SUPPORT:
        return ()
    ys = {d["year"] for d in r["deaths"] if not d.get("partial") and not d.get("off_range") and d["year"] > 10
          and not re.search("نيف|بضع", d["words"])}
    ys = {y for y in ys if y >= 100 or not any(z > y and (z - y) % 100 in (0, 1, 99) for z in ys)}
    rng = r.get("death_range")
    if rng:
        ys = {y for y in ys if rng[0] - 1 <= y <= rng[1] + 1} or ({rng[0], rng[1]} if rng[1] - rng[0] <= 1 else set())
    lo, hi = SPAN.get(r["work"], (0, 2000))
    ys = {y for y in ys if lo <= y <= hi + 5}
    # several years far apart: some are other people's
    return tuple(sorted(ys)) if ys and max(ys) - min(ys) <= 5 else ()


def prepare(work: str) -> list[tuple]:
    out = []
    for l in (D / f"works/{work}.jsonl").open(encoding="utf-8"):
        r = json.loads(l)
        if r.get("kind") or not r["name"] or r["name"].startswith("فلان"):
            continue
        chain, kun, nis, laq = names_of(r["name"], r["header"], both_names(r))
        if work in SUPPORT and len(chain) < 2:
            continue
        if not chain:
            if not kun:
                continue
            chain = (sorted(kun)[0],)
        own = {x for c in chain for x in c.split()} | nis | {x for k in kun for x in k.split()}
        text = r["text"].replace("\n", " ")
        toks = [t.lstrip("و") if len(t) > 4 else t for t in WORD.findall(fold(text[:1100]))]
        toks = [t for t in toks if t not in EMPTY and len(t) > 1]
        words = {crc32(t.encode()) for t in toks[:130] if t not in own and len(t) > 2}
        words |= {PAIR | crc32(f"{a} {b}".encode()) for a, b in zip(toks[:130], toks[1:130]) if not (a in own and b in own)}
        rng = r.get("death_range") or SPAN.get(work, (0, 2000))
        book = f"{work}#{r['id']}" if work in MENTIONS else work
        out.append((r["id"], book, bool(r["female"]), chain, kun, nis, years_of(r), words, tuple(rng), laq))
    return out


class Item:
    """An entry, or several already joined."""
    __slots__ = ("ids", "books", "female", "chain", "chains", "kun", "nis", "years", "words", "span", "person", "low", "fresh", "laq", "also")

    def __init__(self, ids, books, female, chain, kun, nis, years, words, span, person=None, laq=frozenset()):
        self.ids, self.books, self.female, self.chain = ids, books, female, chain
        self.chains, self.kun, self.nis, self.years = {chain}, kun, nis, years
        self.words, self.span, self.person, self.low, self.fresh, self.laq = words, span, person, 99.0, True, laq
        self.also = frozenset([person]) if person else frozenset()  # all the backbone's ids for him

    def take(self, o: "Item", score: float) -> None:
        self.ids = self.ids + o.ids
        self.books = self.books | o.books
        self.chains = self.chains | o.chains
        if self.chain != o.chain:
            # the line that contains most of the others, then the longest: a long "أحمد بن حنبل
            # بن هلال بن أسد", which skips his father, must not win
            self.chain = max(self.chain, o.chain, key=lambda c: (sum(is_subsequence(x, c) for x in self.chains), len(c), c))
        self.kun, self.nis = self.kun | o.kun, self.nis | o.nis
        self.years = tuple(sorted(self.years + o.years))
        self.words = self.words | o.words
        self.laq = self.laq | o.laq
        self.span = (max(self.span[0], o.span[0]), min(self.span[1], o.span[1]))
        self.also = self.also | o.also
        self.person = max(self.also, key=lambda p: (p.startswith("tk-"), p), default=None)
        self.low = min(self.low, o.low, score)
        self.fresh = True


def lines_agree(a: tuple[str, ...], b: tuple[str, ...]) -> bool:
    k = min(len(a), len(b))
    if a[:k] == b[:k]:
        return True
    s, l = (a, b) if len(a) <= len(b) else (b, a)
    return len(s) >= 3 and s[:2] == l[:2] and is_subsequence(list(s), list(l))


def against(a: tuple[str, ...], b: tuple[str, ...]) -> bool:
    if len(a) < 2 or len(b) < 2 or lines_agree(a, b) or a[:2] == b[:2]:
        return False
    s, l = (a, b) if len(a) <= len(b) else (b, a)
    # أحمد بن حنبل is أحمد بن محمد بن حنبل
    return not is_subsequence(list(s), list(l))


def nearly_agree(a: tuple[str, ...], b: tuple[str, ...]) -> bool:
    """Same ism and father, three names or more in the same order, and then a
    difference: al-Bukhari's ancestor is بذدزبه in one book, بردزبه in the next."""
    if a[:2] != b[:2]:
        return False
    row = [0] * (len(b) + 1)
    for x in a:
        last = 0
        for n, y in enumerate(b, 1):
            last, row[n] = row[n], last + 1 if x == y else max(row[n], row[n - 1])
    return row[-1] >= 3


def apart(x: int, y: int) -> int:
    """Years between two death years; a year under 100 may have lost its century."""
    d = abs(x - y)
    if min(x, y) < 100 <= max(x, y):
        d = min(d, 1 + min(d % 100, 100 - d % 100))
    return d


def gap(a: Item, b: Item) -> int | None:
    return min((apart(x, y) for x in set(a.years) for y in set(b.years)), default=None)


def books(x: Item) -> int:
    return len({b.split("#")[0] for b in x.books - BACKBONE})


def died(years: tuple[int, ...]) -> list[int] | None:
    """What most of the books say, within two years."""
    if not years:
        return None
    votes = {y: sum(abs(x - y) <= 1 for x in years) + 0.5 * sum(x < 100 <= y and apart(x, y) <= 2 for x in years) for y in set(years)}
    top = max(votes, key=lambda y: (votes[y], y >= 100, -y))
    if top < 100:  # 47 beside a single 347
        top = next((y for y in sorted(set(years)) if y >= 100 and apart(top, y) <= 2), top)
    near = [y for y in years if abs(y - top) <= 1]
    return [min(near), max(near)]


def listed_in_both(a: Item, b: Item) -> bool:
    """The backbone itself has some men twice, once from Tahdhib al-Kamal and
    once from Siyar; nothing is joined there without the year and a high score, or
    against a different kunya."""
    if a.books & b.books & BACKBONE or a.kun and b.kun and not a.kun & b.kun:
        return False
    g = gap(a, b)
    return g is not None and g <= 1 and weigh(a, b) >= SURE


def checked() -> list[tuple[str, str, str]]:
    """(verdict, a, b) of checked_pairs.tsv."""
    lines = (Path(__file__).parent / "checked_pairs.tsv").read_text(encoding="utf-8").splitlines()
    return [tuple(l.split("\t")[:3]) for l in lines if l and not l.startswith("#")]


APART: dict[str, set[str]] = defaultdict(set)
for _v, _a, _b in checked():
    if _v == "different":
        APART[_a].add(_b)
        APART[_b].add(_a)


def kept_apart(a: Item, b: Item) -> bool:
    return any(not APART[i].isdisjoint({*b.ids, b.person}) for i in (*a.ids, a.person) if i in APART)


def possible(a: Item, b: Item, years: bool = True) -> bool:
    """Could they be one person at all?"""
    if kept_apart(a, b):
        return False
    if a.female != b.female or a.person and b.person and a.person != b.person and not listed_in_both(a, b):
        return False
    if years:
        g = gap(a, b)
        if g is not None and g > 5 and W["text"].get(text_bin(*shared_text(a, b)), 0.0) < 3:
            return False
        for x, y in ((a, b), (b, a)):
            if x.years and not y.years and not any(y.span[0] - 5 <= z <= y.span[1] + 5 for z in x.years):
                return False
        if max(a.span[0], b.span[0]) > min(a.span[1], b.span[1]) + 5:
            return False
    if not all(lines_agree(x, y) for x in a.chains for y in b.chains):
        g = gap(a, b) if years else None
        if (g is None or g > 1 or not all(lines_agree(x, y) or x[:2] == y[:2] for x in a.chains for y in b.chains)
                or not any(nearly_agree(x, y) for x in a.chains for y in b.chains)):
            return False
    if not a.books & b.books:
        return True
    # al-Khatib has two brothers whose names agree for seven generations
    g = gap(a, b)
    return (g is None or g <= 1) and weigh(a, b, years) >= THRESHOLD


# --- the weights, set once per run and handed to the workers -----------------
W: dict = {}


def set_weights(w: dict) -> None:
    W.clear()
    W.update(w)


def shared_text(a: Item, b: Item) -> tuple[float, int]:
    """How surprising the shared words are, and the size of the smaller text."""
    s, l = (a.words, b.words) if len(a.words) <= len(b.words) else (b.words, a.words)
    if not s:
        return 0.0, 0
    rare, scale = W["rare"], max(1.0, len(l) / 80)
    return sum(max(0.0, rare.get(w, 0.0) - math.log(scale)) for w in s & l), len(s)


def text_bin(t: float, n: int) -> tuple[int, int]:
    return (0 if n < 12 else 1 if n < 45 else 2), min(int(t / 5), 12)


def weigh(a: Item, b: Item, years: bool = True) -> float:
    ca, cb = a.chain, b.chain
    k = min(len(ca), len(cb))
    # namesakes to expect with this ism and father
    if k >= 2:
        # (for two entries of one book its own count proves nothing: they may be the two)
        lam = max(0 if a.books & b.books else W["block"].get(ca[:2], 1) - 1, PEOPLE * W["ism"].get(ca[0], 1e-5) * W["father"].get(ca[1], 1e-5)) + 0.02
        for x in range(2, k):
            if ca[x] == cb[x]:
                lam *= max(W["father"].get(ca[x], 1e-5), 2e-4) * (1 if x == 2 else 3)  # later names repeat within families
    else:
        lam = max(W["first"].get(ca[0], 1) - 1, PEOPLE * W["ism"].get(ca[0], 1e-5)) + 0.05
    s = -1.2 - math.log(lam)
    # further agreement; nisbas go together (a Kufan is often a Taymi), so each next one counts less
    same = sorted((W["nisba"].get(n, 9.0) for n in a.nis & b.nis), reverse=True)
    s += sum(v * f for v, f in zip(same, (0.9, 0.5, 0.3, 0.2)))
    if a.nis and b.nis and not same:
        s -= 1.0
    kun = a.kun & b.kun
    if kun and k >= 2 or kun and not any(x in ca[:1] for x in kun):
        s += max(-math.log(max(W["kunya"].get((ca[0], x), 0.0), W["kun_all"].get(x, 0.0), 2e-4)) * 0.9 for x in kun)
    elif a.kun and b.kun and not kun:
        s -= 1.8
    if a.laq and b.laq:
        s += 2.0 if a.laq & b.laq else -3.0
    if a.books & b.books:
        s -= TWICE
    if not lines_agree(ca, cb):
        s -= STRAY
    s += W["text"].get(text_bin(*shared_text(a, b)), 0.0)
    if years:
        g = gap(a, b)
        if g is not None:
            s += 3.3 if g <= 1 else 0.5 if g <= 3 else -1.5 if g <= 5 else -4.0 if g <= 30 else -6.0
    return s


def keys(x: Item) -> list[tuple]:
    """Where a pair can meet. Small groups meet on ism and father; in large
    ones something more has to agree."""
    c = x.chain
    out: list[tuple] = []
    if len(c) >= 2:
        two = c[:2]
        if W["size"].get(two, 0) <= 250:
            out.append(two)
        else:
            out += [(*two, "3", c[2])] if len(c) > 2 else []
            out += [(*two, "n", n) for n in x.nis if W["nisba"].get(n, 9.0) > 2.5]
            out += [(*two, "k", n) for n in x.kun if W["kunya"].get((c[0], n), 0) < 0.15]
            out += [(*two, "y", y + d) for y in set(x.years) for d in (0, 1)]
            out += [(*two, "w", w) for w in sorted((w for w in x.words if w & PAIR), key=lambda w: -W["rare"].get(w, 0))[:10]]
    out += [(c[0], "n", n) for n in x.nis] if len(c) == 1 or W["size"].get(c[:1], 0) <= 250 else []
    if len(c) == 1:
        out += [(c[0], "k", n) for n in x.kun if n != c[0]]
        if W["size"].get(c[:1], 0) <= 250:
            out.append((c[0],))
        out += [(c[0], "w", w) for w in sorted((w for w in x.words if w & PAIR), key=lambda w: -W["rare"].get(w, 0))[:10]]
    return out


def score_group(job: tuple[list[tuple[int, Item]], list[list[int]], bool]) -> list[tuple[float, int, int]]:
    items, groups, years = job
    at = dict(items)
    seen: set[tuple[int, int]] = set()
    out = []
    for g in groups:
        for p, i in enumerate(g):
            a = at[i]
            for j in g[p + 1:]:
                if (i, j) in seen:
                    continue
                seen.add((i, j))
                b = at[j]
                if not (a.fresh or b.fresh):
                    continue  # weighed in an earlier round
                if possible(a, b, years):
                    s = weigh(a, b, years)
                    if s > PROPOSE:
                        out.append((round(s, 2), i, j))
    return out


def score_all(items: list[Item], pool: Pool, years: bool = True, old: dict | None = None) -> list[tuple[float, int, int]]:
    """All pairs worth a look, best first. `old`: scores of earlier rounds, kept
    for pairs in which nothing has changed."""
    met: dict[tuple, list[int]] = defaultdict(list)
    for i, x in enumerate(items):
        for k in keys(x):
            met[k].append(i)
    # everything about one ism goes to one worker, so no pair is weighed twice
    by_ism: dict[tuple, list[list[int]]] = defaultdict(list)
    for k, v in met.items():
        if 1 < len(v) <= 1500 and any(items[i].fresh for i in v):
            by_ism[(k[0], k[1] if len(k) > 1 and k[1] not in "nkw" else "")].append(v)
    jobs, groups, load_ = [], [], 0
    order = sorted(by_ism.values(), key=lambda gs: -sum(len(g) ** 2 for g in gs))
    for gs in order:
        groups += gs
        load_ += sum(len(g) ** 2 for g in gs)
        if load_ > 400_000:
            jobs.append(groups)
            groups, load_ = [], 0
    jobs.append(groups)
    send = ([(i, items[i]) for i in sorted({i for g in gs for i in g})] for gs in jobs)
    best: dict[tuple[int, int], float] = {}
    if old:
        here = {id(x): i for i, x in enumerate(items) if not x.fresh}
        for (a, b), s in old.items():
            if a in here and b in here:
                best[tuple(sorted((here[a], here[b])))] = s
    for out in pool.imap_unordered(score_group, ((it, gs, years) for it, gs in zip(send, jobs))):
        for s, i, j in out:
            best[i, j] = s
    return sorted(((s, i, j) for (i, j), s in best.items()), reverse=True)


def join_round(items: list[Item], pairs: list[tuple[float, int, int]], threshold: float) -> tuple[list[Item], int, list]:
    near: dict[int, list[tuple[float, int]]] = defaultdict(list)
    for s, i, j in pairs:
        near[i].append((s, j))
        near[j].append((s, i))
    root = list(range(len(items)))

    def find(i: int) -> int:
        while root[i] != i:
            root[i] = root[root[i]]
            i = root[i]
        return i

    def rival(i: int, j: int, s: float) -> int | None:
        """Someone who fits i about as well as j does, yet is not j."""
        for t, k in near[i]:
            if t < s - MARGIN:
                return None
            if k != j and find(k) != find(j) and find(k) != find(i) and not possible(items[find(k)], items[find(j)]):
                return k
        return None

    n, open_ = 0, []
    for s, i, j in pairs:
        if s < threshold:
            break
        a, b = find(i), find(j)
        if a == b or not possible(items[a], items[b]):
            continue
        k = rival(i, j, s) if rival(i, j, s) is not None else rival(j, i, s)
        if k is not None:
            open_.append((s, i, j, k))
            continue
        items[a].take(items[b], s)
        root[b] = a
        n += 1
    return [items[i] for i in range(len(items)) if root[i] == i], n, [(s, items[i].ids[0], items[j].ids[0], items[k].ids[0]) for s, i, j, k in open_]


def weights(rows: list[tuple]) -> dict:
    n = len(rows)
    ism, father, first = Counter(), Counter(), Counter()
    per: dict[tuple, Counter] = defaultdict(Counter)
    size: Counter = Counter()
    nis, kun, kun_all, df = Counter(), Counter(), Counter(), Counter()
    one: dict[str, Counter] = defaultdict(Counter)
    for _, book, _, c, k, ns, _, words, *_ in rows:
        ism[c[0]] += 1
        father.update(c[1:4])
        if len(c) > 1:
            per[c[:2]][book] += 1
            size[c[:2]] += 1
        else:
            one[c[0]][book] += 1
        size[c[:1]] += 1
        nis.update(ns)
        kun.update((c[0], x) for x in k)
        kun_all.update(k)
        df.update(words)
    fathers = father.total()
    return {
        "ism": {k: v / n for k, v in ism.items()}, "father": {k: v / fathers for k, v in father.items()},
        "block": {k: max(v.values()) for k, v in per.items()}, "first": {k: max(v.values()) for k, v in one.items()},
        "size": dict(size), "nisba": {k: -math.log(v / n) for k, v in nis.items()},
        "kunya": {k: v / ism[k[0]] for k, v in kun.items()}, "kun_all": {k: v / n for k, v in kun_all.items()},
        "rare": {w: -math.log(v / n) for w, v in df.items() if 1 < v < n * 0.01}, "text": {},
    }


def learn_text(items: list[Item], truth: dict[str, str], w: dict) -> dict:
    """What shared wording is worth: its share among pairs of entries linked to
    one person against pairs linked to two people of the same ism and father."""
    set_weights(w)
    by: dict[tuple, list[Item]] = defaultdict(list)
    for x in items:
        if x.ids[0] in truth and len(x.chain) > 1:
            by[x.chain[:2]].append(x)
    pos, neg = Counter(), Counter()
    for g in by.values():
        g = g[:60]
        for p, a in enumerate(g):
            for b in g[p + 1:]:
                if a.books & b.books:
                    continue
                (pos if truth[a.ids[0]] == truth[b.ids[0]] else neg)[text_bin(*shared_text(a, b))] += 1
    out = {}
    for size in range(3):
        np, nn = sum(v for k, v in pos.items() if k[0] == size), sum(v for k, v in neg.items() if k[0] == size)
        top = -9.0
        for t in range(13):
            v = math.log(((pos[size, t] + 1) / (np + 13)) / ((neg[size, t] + 1) / (nn + 13)))
            top = max(top, min(v, 7.0))  # more in common is never worth less
            out[size, t] = max(top, -2.0)
    print("shared wording is worth (log-odds, by amount), for short, middling, long entries:")
    for size in range(3):
        print("   ", " ".join(f"{out[size, t]:+.1f}" for t in range(13)))
    return out


def run(items: list[Item], w: dict) -> tuple[list[Item], list, list]:
    """People, the pairs a rival keeps open, and the likely pairs below the threshold."""
    open_: list = []
    old: dict | None = None
    gone: list = []  # joined items stay alive, so that no id() is used twice
    set_weights(w)
    with Pool(PROCS, initializer=set_weights, initargs=(w,)) as pool:
        for r in range(ROUNDS):
            t = time.time()
            pairs = score_all(items, pool, True, old)
            old = {(id(items[i]), id(items[j])): s for s, i, j in pairs}
            for x in items:
                x.fresh = False
            # the first round takes only the safest, so that later ones build on them
            gone.append(items)
            items, n, open_ = join_round(items, pairs, THRESHOLD + (3 if r == 0 else 0))
            print(f"  round {r + 1}: {len(pairs):,} pairs weighed in, {n:,} joined, {len(items):,} left [{time.time() - t:.0f}s]", flush=True)
            if n < 100 and r:
                break
    was = gone[-1]
    likely = [(s, was[i].ids[0], was[j].ids[0]) for s, i, j in pairs if s < THRESHOLD]
    return items, open_, likely


def entries() -> tuple[list[tuple], dict]:
    """All entries, ready to compare. Kept on disk until a book or the code that
    reads it changes."""
    works = [D / f"works/{b}.jsonl" for b in ALL]
    code = "".join(inspect.getsource(f) for f in (prepare, names_of, line, after_praise, plain_fathers, bare, years_of, weights, person)) + repr((sorted(OTHERS), SAME, SPAN, sorted(TITLES), sorted(RANKS), SHORT_TITLE, EMPTY, STOP.pattern, OF_GOD.pattern, GLUED.pattern))
    mark = hashlib.sha1((code + repr([(p.stat().st_size, p.stat().st_mtime_ns) for p in works])).encode()).hexdigest()
    kept = D / "cache-join-people.pickle"
    if kept.exists():
        with kept.open("rb") as fh:
            if pickle.load(fh) == mark:
                return pickle.load(fh)
    with Pool(PROCS) as pool:
        rows = [r for part in pool.imap(prepare, sorted(ALL, key=lambda b: -(D / f"works/{b}.jsonl").stat().st_size), chunksize=1) for r in part]
    w = weights(rows)
    rare = w["rare"]
    rows = [(*r[:7], frozenset(x for x in r[7] if x in rare), *r[8:]) for r in rows]
    with kept.open("wb") as fh:
        pickle.dump(mark, fh)
        pickle.dump((rows, w), fh)
    return rows, w


def single(row: tuple, person_: str | None = None) -> Item:
    i, book, fem, c, k, ns, ys, words, span, laq = row
    return Item((i,), frozenset([book]), fem, c, k, ns, ys, words, span, person_, laq)


def truth_links(rows: list[tuple]) -> dict[str, str]:
    """The links to start from. A link that rests on the order of a book alone, or
    that his kunya, nisba or fathers speak against, is left to the evidence here; so is one
    from a man with a father to a bare "محمد" who does not name that father (ten men had
    gathered on محمد مرداس, tk-5591), one to a man who died long after the book, and one
    that a reader of both texts denied."""
    back = load("backbone.jsonl")
    base = {p["person"]: names_of(p["name"], p["header"]) for p in back}
    heads = {p["person"]: set(fold(f"{p['name']} {p['header']}").split()) for p in back}
    died = {p["person"]: p["died"][0] for p in load("people.jsonl") if p.get("died")}
    row = {r[0]: r for r in rows}
    f = D / "pairs" / "answers.jsonl"
    denied = {(r["a"], r["b"]) for r in load("pairs/answers.jsonl") if r["v"] == "different"} if f.exists() else set()

    denied |= {(a, b) for v, a, b in checked() if v == "different"}

    def doubtful(l: dict) -> bool:
        r, (c, kun, nis, _) = row.get(l["id"]), base.get(l["person"], ((), (), (), ()))
        if (l["id"], l["person"]) in denied or (l["person"], l["id"]) in denied:
            return True
        if died.get(l["person"], 0) > SPAN.get(l["id"].split("-")[0], (0, 2000))[1] + 60:
            return True
        if r and len(c) == 1 and len(r[3]) > 1 and not c[0].startswith(("ابو ", "ام ")) and r[3][1].split()[-1] not in heads[l["person"]]:
            return True
        if r and against(c, r[3]):
            return True
        return l["grade"] == "order" and r is not None and bool(
            l["score"] <= 0 or kun and r[4] and not kun & r[4] or nis and r[5] and not nis & r[5] or c and not lines_agree(c, r[3]))

    got, left = {}, 0
    for f in ("links-shelf.jsonl", "links-works.jsonl", "links-company.jsonl"):
        for l in load(f):
            if l["grade"] != "weak" and l.get("person"):
                if doubtful(l):
                    left += 1
                else:
                    got[l["id"]] = l["person"]
    print(f"links by order alone, against the name or denied by a reader, not taken as known: {left:,}")
    return got


def by_reading(people: list[Item], how: dict[str, str]) -> list[Item]:
    """Join what the reading model found to be one person."""
    f = D / "pairs" / "answers.jsonl"
    said = load("pairs/answers.jsonl") if f.exists() else []
    at = {i: n for n, x in enumerate(people) for i in {*x.ids, *x.also}}
    root = list(range(len(people)))

    def find(i: int) -> int:
        while root[i] != i:
            root[i] = root[root[i]]
            i = root[i]
        return i
    against: dict[int, set[int]] = defaultdict(set)
    late = {(min(at[r["a"]], at[r["b"]]), max(at[r["a"]], at[r["b"]])) for r in said if r["kind"] == "namesake" and r["a"] in at and r["b"] in at}
    asked = [(r["v"], at[r["a"]], at[r["b"]]) for r in said if r["a"] in at and r["b"] in at and (r["kind"] in ("rival", "likely", "dates", "died", "line", "spelt", "life", "piece", "namesake") or r["v"] == "different")]
    n = Counter()
    sure = [(v, at[a], at[b]) for v, a, b in checked() if a in at and b in at]
    certain = {(min(a, b), max(a, b)) for v, a, b in sure if v == "same" and a != b}
    for v, a, b in asked + [x for x in sure if x[0] == "different"]:
        if v == "different":
            n["different, yet joined by score" if a == b else "different"] += 1
            if a != b:
                against[a].add(b)
                against[b].add(a)
    same = sorted({(min(a, b), max(a, b)) for v, a, b in asked if v == "same" and a != b},
                  key=lambda p: (p in late, -len(people[p[0]].books | people[p[1]].books), p))  # a small piece must not keep two large ones apart
    for a, b in sorted(certain) + [p for p in same if p not in certain]:
        i, j = find(a), find(b)
        if i == j:
            n["same (already one by way of a third)"] += 1
            continue
        x, y = people[i], people[j]
        g = gap(x, y)
        no = ("two people of Tahdhib al-Kamal" if "backbone tk" in x.books & y.books else "man and woman" if x.female != y.female
              else "another answer" if any(find(k) == j for k in against[i]) else "years" if g is not None and g > 12
              else "one book, two years" if x.books & y.books and g is not None and g > 1 else None)
        if (a, b) in certain:
            no = "checked, but kept apart" if kept_apart(x, y) else None
        elif not no and kept_apart(x, y):
            no = "kept apart by a check"
        if no:
            n["same, not applied: " + no] += 1
            continue
        for e in y.ids if len(y.ids) <= len(x.ids) else x.ids:
            if how.get(e) == "joined":
                how[e] = "read"
        if x.female != y.female:
            # only after a check by hand: the heading of one is wrong, so the better known one decides
            well, odd = sorted((x, y), key=lambda p: (not p.person, -len(p.books)))
            odd.female, odd.chain, odd.chains = well.female, well.chain, set(well.chains)
        x.take(y, min(x.low, y.low))
        root[j] = i
        against[i] |= against[j]
        for k in against[j]:
            against[k].add(i)
        n["same"] += 1
    print("the reading model's answers:", ", ".join(f"{k} {v:,}" for k, v in n.most_common()))
    return [x for i, x in enumerate(people) if root[i] == i]


def by_vote(people: list[Item], rows: list[tuple]) -> list[Item]:
    """His line of fathers is the one that most books bear out, each with its own line or the
    beginning or a shorter form of it. `take` only counts the different lines, so the heading of one book
    ("زيد بن الخطاب" over the life of Zayd b. Aslam) could rename a famous man, and then
    every list that names him lost him."""
    line = {r[0]: r[3] for r in rows}
    n = 0
    for x in people:
        if books(x) < 3 or len(x.chains) < 2:
            continue
        votes: dict[tuple, set] = defaultdict(set)
        for e in x.ids:
            if line.get(e):
                votes[line[e]].add(e.split("-")[0])
        own = {c: len(v) for c, v in votes.items()}
        for c in x.chains:
            own.setdefault(c, 1)  # the backbone's
        best = max(x.chains, key=lambda c: (sum(k for d, k in own.items() if is_subsequence(d, c)), len(c), c))
        n += best[:3] != x.chain[:3]
        x.chain = best
    print(f"named by the line most books bear out, unlike before: {n:,}")
    return people


def by_line(people: list[Item], how: dict[str, str]) -> list[Item]:
    """The score counts a long line of fathers for less than it is worth, and one odd spelling
    or rival can keep a famous man in two. Two people of different books are one if the
    shorter line, of five names or more, is the beginning of the longer, if no year speaks
    against it, if they share a kunya or a nisba (both, for four names), and if nobody else
    fits either. The reader had judged 59 such pairs: 54 the same, 2 different, 3 unsure."""
    f = D / "pairs" / "answers.jsonl"
    denied = {frozenset((r["a"], r["b"])) for r in load("pairs/answers.jsonl") if r["v"] != "same"} if f.exists() else set()
    first: dict[tuple, list[int]] = defaultdict(list)
    for n, x in enumerate(people):
        if len(x.chain) >= 4:
            first[x.chain[:4]].append(n)
    fits: dict[int, set[int]] = defaultdict(set)
    for g in first.values():
        for p, i in enumerate(g):
            for j in g[p + 1:]:
                a, b = people[i], people[j]
                k = min(len(a.chain), len(b.chain))
                shared = bool(a.kun & b.kun) + bool(a.nis & b.nis)
                d = gap(a, b)
                if (a.chain[:k] != b.chain[:k] or a.female != b.female or a.person and b.person or shared < (2 if k == 4 else 1)
                        or a.books & b.books or a.kun and b.kun and not a.kun & b.kun or d is not None and d > 1
                        or max(a.span[0], b.span[0]) > min(a.span[1], b.span[1]) + 5
                        or any(x.years and not y.years and not any(y.span[0] - 5 <= z <= y.span[1] + 5 for z in x.years) for x, y in ((a, b), (b, a)))
                        or any(frozenset((x, y)) in denied for x in {*a.ids, *a.also} for y in {*b.ids, *b.also})):
                    continue
                fits[i].add(j)
                fits[j].add(i)
    gone = set()
    for i, others in sorted(fits.items()):
        if len(others) != 1 or i in gone:
            continue
        j = next(iter(others))
        if len(fits[j]) != 1 or j in gone:
            continue
        x, y = people[i], people[j]
        for e in y.ids if len(y.ids) <= len(x.ids) else x.ids:
            if how.get(e) == "joined":
                how[e] = "line"
        x.take(y, min(x.low, y.low))
        gone.add(j)
    print(f"joined by a long line of fathers: {len(gone):,}")
    return [x for n, x in enumerate(people) if n not in gone]


# Books that mention narrators in passing, by a name that everybody knew
SHORT = {"bardhaci", "ajurri", "ibnmacin_mihraz", "ahmad_cilal", "bukhari_saghir", "abuzurca_dimashqi", "fasawi", "khalifa_tarikh", "ibnzabr", "dulabi"}


def by_name(people: list[Item], how: dict[str, str]) -> list[Item]:
    """"سألته عن غيلان بن جامع فقال ثقة" shares no wording with any biography. If only one
    man of the time fits the name, or one is known to four times as many books as the next
    and to eight at least, he is meant. Held against 5,300 mentions that their text had
    already settled: 99.9 % and 95.4 % right, and most of the rest were fragments of the same
    man, which this step now takes in."""
    pair, by_kun = defaultdict(list), defaultdict(list)
    small = lambda x: not x.person and all(b.split("#")[0] in MENTIONS for b in x.books)  # noqa: E731
    for n, x in enumerate(people):
        if small(x):
            continue
        for c in {c[:2] for c in x.chains if len(c) > 1}:
            pair[c].append(n)
        for k in x.kun:
            by_kun[k].append(n)
    n, gone = Counter(), set()
    for m, x in enumerate(people):
        if not small(x) or not all(b.split("#")[0] in SHORT for b in x.books):
            continue
        c = x.chain
        kunya = c[0].startswith(("ابو ", "ام "))
        if len(c) + bool(x.nis) + bool(x.kun and not kunya) < 2:
            n["name too short"] += 1
            continue
        hi = max(SPAN[b.split("#")[0]][1] for b in x.books)
        fits = []
        for i in by_kun[c[0]] if kunya and len(c) == 1 else pair[c[:2]]:
            p = people[i]
            if (p.female != x.female or p.years and min(p.years) > hi + 20 or len(c) > 1 and not any(len(d) >= len(c) and lines_agree(c, d) for d in p.chains)
                    or x.nis and p.nis and not x.nis & p.nis or x.kun and p.kun and not x.kun & p.kun or kept_apart(p, x)):
                continue
            fits.append((books(p), i))
        fits.sort(reverse=True)
        # One book heads the life of Muhammad, died 148, with his father's name "عبد الرحمن بن أبي ليلى":
        # where the father fits, a son who bears the name by such a slip does not compete.
        if len(c) > 1 and any(people[i].chain[:2] == c[:2] for _, i in fits):
            fits = [f for f in fits if people[f[1]].chain[:2] == c[:2] or people[f[1]].chain[1:3] != c[:2]]
        first, second = fits[0][0] if fits else 0, fits[1][0] if len(fits) > 1 else 0
        if first < 2 or second and (first < 8 or first < 4 * second):
            n["nobody fits" if not fits else "several fit"] += 1
            continue
        p = people[fits[0][1]]
        g = gap(p, x)
        if g is not None and g > 5:
            n["years against it"] += 1
            continue
        for e in x.ids:
            how[e] = "name"
        p.take(x, p.low)
        gone.add(m)
        n["the only one" if not second else "by far the best known"] += 1
    print("mentions placed by name alone:", ", ".join(f"{k} {v:,}" for k, v in n.most_common()))
    return [x for m, x in enumerate(people) if m not in gone]


def test_links(rows: list[tuple], truth: dict[str, str], w: dict) -> None:
    """Hide every link and see whether the entries find each other again."""
    print("test links: every known link hidden, all entries joined from nothing")
    out, *_ = run([single(r) for r in rows], w)
    want = Counter(truth[r[0]] for r in rows if r[0] in truth)
    pairs_true = sum(v * (v - 1) // 2 for v in want.values())
    good = bad = 0
    worst = []
    for x in out:
        c = Counter(truth[i] for i in x.ids if i in truth)
        t = c.total()
        same = sum(v * (v - 1) // 2 for v in c.values())
        good += same
        bad += t * (t - 1) // 2 - same
        if len(c) > 1:
            worst.append(x)
    print(f"  pairs joined whose people are known: {good + bad:,}, right {100 * good / max(good + bad, 1):.2f}%; "
          f"found {100 * good / pairs_true:.1f}% of the {pairs_true:,} true pairs; {len(worst):,} mixed people of {sum(1 for x in out if any(i in truth for i in x.ids)):,}")
    for x in worst[:: max(1, len(worst) // 8)][:8]:
        print("   mixed:", [(i, truth[i]) for i in x.ids if i in truth][:4], " ".join(x.chain), f"{x.low:.1f}")


def test_years(rows: list[tuple], truth: dict[str, str], w: dict) -> None:
    """On people nobody has linked: leave the years out, then look at them."""
    print("test years: joined without looking at the years, unlinked entries only")
    free = [r for r in rows if r[0] not in truth]
    set_weights(w)
    with Pool(PROCS, initializer=set_weights, initargs=(w,)) as pool:
        items = [single(r) for r in free]
        pairs = score_all(items, pool, years=False)
    near: dict[int, list[tuple[float, int]]] = defaultdict(list)
    for s, i, j in pairs:
        near[i].append((s, j))
        near[j].append((s, i))
    bands: dict[str, Counter] = defaultdict(Counter)
    clash = []
    for s, i, j in pairs:
        if not items[i].years or not items[j].years:
            continue
        if any(t > s - MARGIN and k not in (i, j) and items[k].books & items[o].books and weigh(items[k], items[o], False) < THRESHOLD for m, o in ((i, j), (j, i)) for t, k in near[m]):
            continue
        g = gap(items[i], items[j])
        if g > 5 and (s < 8 or items[i].books & items[j].books):
            clash.append((s, items[i], items[j]))
        late = "died after 700" if min(items[i].years[0], items[j].years[0]) > 700 else "died before 700"
        for b in (("3-4" if s < 4 else "4-5" if s < 5 else "5-6" if s < 6 else "6-8" if s < 8 else "8+"), late,
                  *(["one book twice"] if items[i].books & items[j].books else []), *(["same title"] if items[i].laq & items[j].laq else [])):
            bands[b]["same" if g <= 2 else "3-5" if g <= 5 else "other"] += 1
    for b in ("3-4", "4-5", "5-6", "6-8", "8+", "died before 700", "died after 700", "one book twice", "same title"):
        c = bands[b]
        print(f"  {'score ' if b[0].isdigit() else ''}{b}: {c.total():,} pairs with a year on both sides, within 2 years {100 * c['same'] / max(c.total(), 1):.1f}%, "
              f"3-5 {100 * c['3-5'] / max(c.total(), 1):.1f}%, further {100 * c['other'] / max(c.total(), 1):.1f}%")


    for s, a, b in clash[:: max(1, len(clash) // 24)]:
        print(f"   clash {s:.1f}", a.ids[0], a.years, b.ids[0], b.years, "|", " ".join(a.chain), "|", " ".join(b.chain), "|",
              *(a.nis & b.nis), *(a.kun & b.kun), f"| text {shared_text(a, b)[0]:.0f}")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--test", choices=["links", "years"])
    args = ap.parse_args()
    t0 = time.time()
    rows, w = entries()
    truth = truth_links(rows)
    print(f"{len(rows):,} entries with a name, {sum(r[0] in truth for r in rows):,} already linked [{time.time() - t0:.0f}s]", flush=True)
    w["text"] = learn_text([single(r) for r in rows if r[0] in truth], truth, w)
    if args.test:
        (test_links if args.test == "links" else test_years)(rows, truth, w)
        print(f"[{time.time() - t0:.0f}s]")
        return

    # start from what is known: the backbone's entries, then the Companion rows
    start: dict[str, Item] = {}
    how: dict[str, str] = {}
    comp = {}
    nameless = []
    for n, c in enumerate(load("companions.jsonl")):
        ids = [c[b] for b in ("isaba", "usd", "istiab") if c.get(b)]
        if len(ids) > 1 and not c["only"]:
            comp.update({i: f"c{n}" for i in ids})
            for i in ids:
                if c.get("person"):
                    truth.setdefault(i, c["person"])
    for r in rows:
        p = truth.get(r[0])
        k = p or comp.get(r[0]) or r[0]
        how[r[0]] = "backbone" if p else "companions" if r[0] in comp else "joined"
        x = single(r, p)
        if k in start:
            start[k].take(x, 99.0)
        else:
            start[k] = x
    for p in load("backbone.jsonl"):  # its own record: the fullest name, the year
        c, kun, nis, laq = names_of(p["name"], p["header"])
        if not c:
            if p["person"] not in start:
                nameless.append(p)
            continue
        y = tuple(sorted(set(p["years"]))) if p["years"] and max(p["years"]) - min(p["years"]) <= 5 else ()
        x = Item((), frozenset(f"backbone {k}" for k in ("tk", "siyar") if p[k]), p["female"], c, kun, nis, y, frozenset(), (0, 330) if p["tk"] else (0, 750), p["person"], laq)
        if p["person"] in start:
            start[p["person"]].take(x, 99.0)
        else:
            x.ids = (p["person"],)
            how[p["person"]] = "backbone"
            start[p["person"]] = x
    before = len(start)
    people, open_, likely = run(list(start.values()), w)
    people = by_name(by_vote(by_line(by_reading(people, how), how), rows), how)
    kept = [x for x in people if x.person or not all("#" in b for b in x.books) or books(x) > 1]
    print(f"left out: {len(people) - len(kept):,} mentions that nobody else explains ({sum(len(x.ids) for x in people) - sum(len(x.ids) for x in kept):,} records)")
    with (D / "mentions-open.tsv").open("w", encoding="utf-8", newline="\n") as fh:
        have = {id(x) for x in kept}
        fh.writelines(f"{i}\t{' '.join(x.chain)}\n" for x in people if id(x) not in have for i in x.ids)
    people = kept
    people.sort(key=lambda x: (-books(x), x.ids[0]))
    name = {r[0]: r for r in rows}
    bear = defaultdict(set)
    for n, x in enumerate(people):
        bear[x.chain[:2]].add(n)

    def other_lines(n: int, x: Item) -> list[list[str]]:
        """What else he is called, "إسحاق بن راهويه", unless that is how somebody else is called:
        then it is the slip of a book."""
        return [list(c) for c in sorted(x.chains) if books(x) >= 3 and len(c) > 1 and c[0] == x.chain[0] and c[:2] != x.chain[:2]
                and not is_subsequence(c, x.chain) and not bear[c[:2]] - {n}]

    def once(x: Item) -> list[str]:
        """Kunyas and nisbas that a single entry gives a man of six books or more: often a slip."""
        if books(x) < 6:
            return []
        c = Counter(w for i in x.ids if i in name for w in {*name[i][4], *name[i][5]})
        return sorted(w for w in {*x.kun, *x.nis} if c[w] == 1)
    with (D / "persons.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for n, x in enumerate(people):
            alone = len(x.ids) == 1
            fh.write(json.dumps({
                "id": x.person or min(x.ids, key=lambda i: (i.split("-")[0] in EXTRA, i)), "person": x.person, "also": sorted(x.also - {x.person}), "chain": list(x.chain), "lines": other_lines(n, x), "kunyas": sorted(x.kun), "nisbas": sorted(x.nis), "once": once(x), "titles": sorted(x.laq),
                "female": x.female, "died": died(x.years), "years": sorted(set(x.years)), "books": books(x),
                "entries": [[i, "alone" if alone and how[i] in ("joined", "read", "line", "name") else how[i]] for i in x.ids],
                "score": None if x.low > 90 else x.low}, ensure_ascii=False) + "\n")
        for p in nameless:  # "أبو أحمد, عن …": nothing to join him by
            _, kun, nis, laq = names_of(p["name"], p["header"])
            fh.write(json.dumps({
                "id": p["person"], "person": p["person"], "also": [], "chain": [], "lines": [], "kunyas": sorted(kun), "nisbas": sorted(nis), "once": [], "titles": sorted(laq),
                "female": p["female"], "died": died(tuple(p["years"])), "years": sorted(set(p["years"])), "books": 0, "entries": [], "score": None},
                ensure_ascii=False) + "\n")
    of = {i: n for n, x in enumerate(people) for i in x.ids}
    show = lambda z: " ".join(name[z][3]) if z in name else ""  # noqa: E731
    with (D / "persons-open.tsv").open("w", encoding="utf-8", newline="\n") as fh:
        for kind, group in (("rival", open_), ("likely", likely)):
            for s, i, j, *k in group:
                if i in of and j in of and of[i] != of[j]:
                    fh.write("\t".join([kind, f"{s:.1f}", i, j, show(i), show(j), *k]) + "\n")
    c = Counter(min(books(x), 6) for x in people)
    print(f"{before:,} starting people -> {len(people):,}; {sum(bool(x.person) for x in people):,} with a backbone person, "
          f"{sum(not x.person and books(x) > 1 for x in people):,} new ones in two or more books, "
          f"{sum(not x.person and books(x) == 1 for x in people):,} in one book only")
    print("books per person:", dict(sorted(c.items())), "(6 = six or more)")
    print(f"entries that now stand with another: {sum(len(x.ids) for x in people if len(x.ids) > 1):,} of {len(rows):,}; with a death year: "
          f"{sum(bool(x.years) for x in people):,} people; left open by a rival: {len(open_):,}, likely: {len(likely):,} [{time.time() - t0:.0f}s]")


if __name__ == "__main__":
    main()
