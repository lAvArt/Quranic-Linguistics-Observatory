# -*- coding: utf-8 -*-
"""
Compare a Quran quotation, as a book prints it, with a canonical text.

Canonical text: the Tanzil Project (tanzil.net), "simple" edition, in the modern
spelling that printed books use, so words can be compared letter for letter. It is
kept unchanged in .lexicon-cache/tanzil/ (not in the repository); `--fetch`
downloads it.

`compare(quote, printed_ref)` answers with
  status     exact       every word is in the Quran in this order (vowels aside)
             spelling    the same, but for hamza seats, final yāʾ, tāʾ marbūṭa, a written alif
             part-word   the same, but the first word lacks its و / ف or article
             differs     the place is clear, but words differ (listed in `words`)
             not-found   no passage is close enough
  refs       every place with these words ("2:255", or "70:19-21")
  canonical  the words of the Quran at the first of them, with vowels
  vowels     letters on which the quotation prints another vowel than the Quran
  ref_check  ok | wrong | unreadable | none printed

Usage:
    python -X utf8 tools/lexicon/quran_canonical.py --fetch
    python -X utf8 tools/lexicon/quran_canonical.py --self-test
    python -X utf8 tools/lexicon/quran_canonical.py "من بعثنا من مرقدنا"
"""

from __future__ import annotations

import argparse
import difflib
import re
import sys
import urllib.request
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from corpus_ref import arabic_digits, fold, surah_name_index, surahs, verses  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
TANZIL = REPO / ".lexicon-cache" / "tanzil"
URL = "https://tanzil.net/pub/download/index.php?quranType={}&outType=txt-2&agree=true"

MARKS = re.compile(r"[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]")
HARAKAT = "\u064b\u064c\u064d\u064e\u064f\u0650\u0652"
SHADDA = "\u0651"
# Names by which printed references call a sura besides its usual one.
OTHER_NAMES = {"براءة": 9, "بني إسرائيل": 17, "المؤمن": 40, "فاتحة الكتاب": 1, "أم الكتاب": 1, "حم السجدة": 41, "السجدة": 32,
               "القتال": 47, "الدهر": 76, "عم": 78, "النبأ": 78, "تبت": 111, "المسد": 111,
               "اللهب": 111, "الم نشرح": 94, "الانشراح": 94, "الشرح": 94, "اقرأ": 96,
               "ن": 68, "القلم": 68, "الملائكة": 35, "التوبة": 9, "ص": 38, "ق": 50, "يس": 36,
               "طه": 20, "الدخان": 44, "المطففين": 83, "الأنبياء": 21}


def bare(text: str) -> str:
    """Letters as spelled, without vowel marks; alif waṣla as a plain alif."""
    return re.sub(r"[^\u0621-\u064a]", "", MARKS.sub("", text).replace("\u0671", "\u0627"))


def loose_key(word: str) -> str:
    """A word without what printers spell freely: hamza and its seat, yāʾ/alif maqṣūra."""
    return fold(re.sub("[\u0621\u0624\u0626]", "", bare(word))) or fold(word)


def tokens(text: str) -> list[str]:
    """The words of a quotation as printed: no brackets, verse numbers or stops."""
    text = re.sub(r"\[[^\]]*\]|\([\d٠-٩]+\)", " ", text)
    return [w for w in re.sub(r"[^\u0621-\u065f\u0670\u0671\u06d6-\u06ed\s]", " ", text).split() if bare(w)]


@lru_cache(maxsize=1)
def canon() -> tuple[list[str], list[tuple[int, int]]]:
    """(all words of the Quran with vowels, the verse of each word)."""
    words, place = [], []
    basmala = ["بسم", "الله", "الرحمن", "الرحيم"]
    for line in (TANZIL / "simple.txt").read_text(encoding="utf-8").splitlines():
        if not (match := re.match(r"(\d+)\|(\d+)\|(.+)", line)):
            continue
        sura, aya, row = int(match[1]), int(match[2]), match[3].split()
        row = [w for w in row if bare(w)]  # stop signs stand alone in some editions
        if aya == 1 and sura != 1 and [bare(w) for w in row[:4]] == basmala:
            row = row[4:]
        words += row
        place += [(sura, aya)] * len(row)
    if len(set(place)) != 6236:
        raise RuntimeError(f"{len(set(place))} verses in the canonical text, expected 6236")
    return words, place


@lru_cache(maxsize=1)
def tables() -> tuple[list[str], list[str], dict[str, list[int]]]:
    plain = [bare(w) for w in canon()[0]]
    loose = [loose_key(w) for w in plain]
    index = defaultdict(list)
    for i, w in enumerate(loose):
        index[w].append(i)
    return plain, loose, index


def span_ref(a: int, b: int) -> str:
    """The reference of words a..b-1."""
    (s1, v1), (s2, v2) = canon()[1][a], canon()[1][b - 1]
    if s1 != s2:
        return f"{s1}:{v1}-{s2}:{v2}"
    return f"{s1}:{v1}" if v1 == v2 else f"{s1}:{v1}-{v2}"


def parse_printed(ref: str | None) -> tuple[int, int, int] | None:
    """`[المعارج : ١٩-٢١]` -> (70, 19, 21)."""
    if not ref:
        return None
    ref = arabic_digits(ref)
    match = re.search(r"([^\d\[\](),،:/]+?)[\s\]\[():،,/]*(?:آية|الآية)?\s*(\d+)(?:\s*[-–—،,و]\s*(\d+))?", ref)
    if not match:
        return None
    name = re.sub(r"^سوره ", "", fold(match[1]))
    known = {fold(k): v for k, v in OTHER_NAMES.items()}
    sura = surah_name_index().get(name) or known.get(name) or known.get(re.sub("^ال", "", name))
    if not sura:
        close = difflib.get_close_matches(name, list(surah_name_index()), 1, 0.85)
        sura = surah_name_index()[close[0]] if close else None
    if not sura:
        return None
    first, last = int(match[2]), int(match[3] or match[2])
    return sura, first, max(first, last)


def other_vowels(quote: list[str], start: int) -> list[str]:
    """Words whose printed vowel contradicts the Quran's (an absent one does not)."""
    def split(word: str) -> list[tuple[str, set[str]]]:
        out: list[tuple[str, set[str]]] = []
        for ch in word.replace("ٱ", "ا"):
            if "\u0621" <= ch <= "\u064a" and ch != "\u0640":
                out.append((ch, set()))
            elif out and (ch in HARAKAT or ch == SHADDA):
                out[-1][1].add(ch)
        return out

    bad = []
    for i, word in enumerate(quote):
        mine, true = split(word), split(canon()[0][start + i])
        if [c for c, _ in mine] != [c for c, _ in true]:
            continue
        # The last letter's vowel may change when the quotation stops there.
        letters = list(zip(mine, true))[: -1 if i == len(quote) - 1 else None]
        if any((m & set(HARAKAT)) and (t & set(HARAKAT)) and not (m & t & set(HARAKAT))
               for (_, m), (_, t) in letters):
            bad.append(f"{word} / {canon()[0][start + i]}")
    return bad


@lru_cache(maxsize=1)
def uthmani() -> dict[tuple[int, int], set[str]]:
    """{verse: its words as the mushaf spells them (طغا, السموت), without marks}."""
    out = {}
    for line in (TANZIL / "uthmani.txt").read_text(encoding="utf-8").splitlines():
        if match := re.match(r"(\d+)\|(\d+)\|(.+)", line):
            out[int(match[1]), int(match[2])] = {bare(w) for w in match[3].split()}
    return out


def compare(quote: str, printed_ref: str | None = None) -> dict:
    printed = parse_printed(printed_ref)
    out = {"status": "not-found", "refs": [], "canonical": None, "words": [], "vowels": [],
           "ref_check": "none printed" if not printed_ref else "unreadable" if not printed else "wrong"}
    mine = tokens(quote)
    if not mine:
        return out
    plain, loose, index = tables()
    m_plain, m_loose = [bare(w) for w in mine], [loose_key(w) for w in mine]
    n = len(mine)

    def in_printed(i: int) -> bool:
        s, v = canon()[1][min(max(i, 0), len(plain) - 1)]
        return bool(printed) and s == printed[0] and printed[1] <= v <= printed[2]

    def run(want: list[str], have: list[str], starts) -> list[int]:
        return [i for i in starts if have[i:i + n] == want]

    anchor = min(range(n), key=lambda i: len(index.get(m_loose[i], ())) or 10 ** 6)
    starts = [p - anchor for p in index.get(m_loose[anchor], []) if p - anchor >= 0]
    hits, status = run(m_plain, plain, starts), "exact"
    if not hits:
        hits, status = run(m_loose, loose, starts), "spelling"
    if not any(in_printed(i) for i in hits):
        # A quotation often drops the particle or article its first word carries.
        def tail(i: int) -> bool:
            first = loose[i]
            return (loose[i + 1:i + n] == m_loose[1:] and first != m_loose[0]
                    and first.endswith(m_loose[0]) and len(first) - len(m_loose[0]) <= 3)
        near = [p - 1 for p in index.get(m_loose[1], []) if p] if n > 1 else range(len(loose))
        part = [i for i in near if tail(i)] if n > 1 or len(m_loose[0]) >= 4 else []
        # Elsewhere the words may stand whole; the verse the book names still wins.
        if not hits or any(in_printed(i) for i in part):
            hits, status = part, "part-word"
    if hits:
        # The place the book names comes first, then the order of the Quran.
        hits.sort(key=lambda i: (not in_printed(i), i))
        out.update(status=status, refs=[span_ref(i, i + n) for i in hits],
                   canonical=" ".join(canon()[0][hits[0]:hits[0] + n]))
        if status == "exact":
            out["vowels"] = other_vowels(mine, hits[0])
        if printed:
            out["ref_check"] = "ok" if in_printed(hits[0]) or in_printed(hits[0] + n - 1) else "wrong"
        return out

    # No straight match: let every word vote for a place and compare around the best.
    votes: Counter = Counter()
    for i, w in enumerate(m_loose):
        places = index.get(w, ())
        for p in places:
            for slip in (-2, -1, 0, 1, 2):
                votes[p - i + slip] += (3 - abs(slip)) / (1 + len(places)) ** 0.5
    best = (0.0, 0, 0, None)
    for start, _ in votes.most_common(60) + ([(i, 0) for i in range(len(plain)) if in_printed(i)]):
        a, b = max(start - 3, 0), min(start + n + 4, len(loose))
        matcher = difflib.SequenceMatcher(None, m_loose, loose[a:b], autojunk=False)
        blocks = [x for x in matcher.get_matching_blocks() if x.size]
        same = sum(x.size for x in blocks)
        if blocks:
            lo, hi = a + blocks[0].b - blocks[0].a, a + blocks[-1].b + blocks[-1].size + n - blocks[-1].a - blocks[-1].size
            lo, hi = max(lo, 0), min(max(hi, lo + 1), len(loose))
            letters = difflib.SequenceMatcher(None, " ".join(m_loose), " ".join(loose[lo:hi]), autojunk=False).ratio()
            score = same / n + letters + 0.1 * in_printed(lo)
            if score > best[0]:
                best = (score, lo, hi, letters)
    if best[3] is not None and best[3] >= 0.72 and n > 1:
        _, lo, hi, _ = best
        diff, mushaf = [], set().union(*(uthmani()[p] for p in set(canon()[1][lo:hi])))
        as_mushaf = True  # every differing word is one the mushaf spells just so
        for op, a, b, c, d in difflib.SequenceMatcher(None, m_loose, loose[lo:hi], autojunk=False).get_opcodes():
            if op != "equal":
                diff.append(f"{' '.join(mine[a:b]) or '—'} / {' '.join(canon()[0][lo + c:lo + d]) or '—'}")
                as_mushaf &= b - a == d - c and all(w in mushaf for w in m_plain[a:b])
        joined = "".join(m_loose) == "".join(loose[lo:hi])
        # Uthmani spelling leaves out many an alif (السموات). The words stay listed: an
        # alif can also mark another reading (ملك / مالك).
        no_alif = joined or as_mushaf or [w.replace("ا", "") for w in m_loose] == [w.replace("ا", "") for w in loose[lo:hi]]
        out.update(status="spelling" if no_alif else "differs", refs=[span_ref(lo, hi)],
                   canonical=" ".join(canon()[0][lo:hi]), words=[] if joined else diff)
        if printed:
            out["ref_check"] = "ok" if in_printed(lo) or in_printed(hi - 1) else "wrong"
    return out


def unmarked(text: str, quotes: list[str], least: int = 4) -> list[tuple[str, str]]:
    """Runs of `least` or more words of the Quran in a text, outside its marked quotations."""
    for q in quotes:
        text = text.replace(q, " ۝ ")
    _, loose, index = tables()
    found = []
    for piece in re.split("۝|﴿|﴾|\\n", text):
        words = tokens(piece)
        keys = [loose_key(w) for w in words]
        i = 0
        while i < len(keys):
            size, at = 0, 0
            for p in index.get(keys[i], ()):
                k = 0
                while i + k < len(keys) and p + k < len(loose) and keys[i + k] == loose[p + k]:
                    k += 1
                if k > size:
                    size, at = k, p
            if size >= least:
                found.append((" ".join(words[i:i + size]), span_ref(at, at + size)))
            i += max(size, 1) if size >= least else 1
    return found


def fetch() -> None:
    TANZIL.mkdir(parents=True, exist_ok=True)
    for kind in ("simple", "simple-clean", "uthmani"):
        target = TANZIL / f"{kind}.txt"
        if not target.exists():
            with urllib.request.urlopen(URL.format(kind), timeout=60) as answer:
                target.write_bytes(answer.read())
        print(target)


def self_test() -> None:
    """The canonical text against the project's own corpus, and known quotations."""
    words, place = canon()
    count = Counter(s for s, _ in set(place))
    assert all(count[n] == meta["verses"] for n, meta in surahs().items()), "verse counts differ"
    # Skeleton comparison: the corpus is in Uthmani spelling, this text is not.
    def skeleton(text: str) -> str:
        return re.sub("لل+", "ل", re.sub(r"[اءيو\s]", "", fold(text)))
    mine = defaultdict(list)
    for w, p in zip(words, place):
        mine[p].append(w)
    other = [k for k, v in verses().items() if skeleton(v) != skeleton(" ".join(mine[k]))]
    print(f"{len(words)} words, 6236 verses; {len(other)} verses whose consonants differ from the corpus: {other[:12]}")

    cases = [
        ("من بعثنا من مرقدنا", "يس : ٥٢", "exact", "36:52", "ok"),
        ("يَخَافُونَ ربَّهُم مِّن فَوْقِهِمْ", "النحل : ٥", "exact", "16:50", "wrong"),
        ("وَلَهُ اخْتِلافُ اللَّيْلِ وَالنَّهَارِ", "المؤمنون :٨٠", "exact", "23:80", "ok"),
        ("إِنَّ الإِنسَانَ خُلِقَ هَلُوعًا (١٩) إِذَا مَسَّهُ الشَّرُّ جَزُوعًا (٢٠) وَإِذَا مَسَّهُ الْخَيْرُ مَنُوعًا (٢١)",
         "المعارج : ١٩-٢١", "exact", "70:19-21", "ok"),
        ("إن الدار الآخرة لهي الحيوان", None, "part-word", "29:64", "none printed"),
        ("مَا كَانُوا بِه يَسْتَهْزءُونَ", None, "spelling", "6:5", "none printed"),
        ("إِنَّا لَمَّا طَغَا الْمَاءُ", "الحاقة : ١١", "spelling", "69:11", "ok"),
        ("بَدِيعُ السَّمَوَاتِ وَالأَرْضِ", None, "spelling", "2:117", "none printed"),
        ("أَضَلَّ أَعْمَالَهُمْ", "محمد : ٨", "part-word", "47:8", "ok"),
        ("كفر عنهم سيئاتهم", "محمد : ٢", "exact", "47:2", "ok"),
        ("فأحيينا به الأرض من بعد موتها", None, "differs", "29:63", "none printed"),
        ("نعم كما يضر العصا الخبط", None, "not-found", None, "none printed"),
    ]
    for quote, ref, status, at, check in cases:
        got = compare(quote, ref)
        assert (got["status"], (got["refs"] or [None])[0], got["ref_check"]) == (status, at, check), (quote, got)
    assert compare("الحَمْدِ لله رب", None)["vowels"], "a contradicting vowel must be reported"
    assert unmarked("قال ليس كمثله شيء وهو السميع البصير هنا", []) == [("ليس كمثله شيء وهو السميع البصير", "42:11")]
    print("self-test passed")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("quote", nargs="?")
    ap.add_argument("--ref")
    ap.add_argument("--fetch", action="store_true")
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args()
    if args.fetch:
        fetch()
    if args.self_test:
        self_test()
    if args.quote:
        print(compare(args.quote, args.ref))


if __name__ == "__main__":
    main()
