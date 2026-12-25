# -*- coding: utf-8 -*-
"""
Khalifa b. Khayyat (d. 240), al-Tarikh: a year-book, 1-232 AH, one record per
statement about a person's death or office. No model.

The source has no mark for a person and no punctuation; the only marks are the
headings. A person is found by the words that bring him in, and his name is read
with a small grammar (ism, kunya, "عبد X", "بن" chain, nisba). Three kinds of
statement are cut, given in `statement`:

  death   the obituaries of a year, "وفيها مات A وB بالبصرة وC": A, B and C are
          three records. Also "توفي", "هلك", "استشهد", and "وفيها قتل X"; with an
          active verb ("قتل الحجاج كميل بن زياد") the record is the one killed.
  list    the lists under headings: the slain of Badr, Uhud, Khaybar, Ta'if,
          al-Yamama, the Camel, al-Harra, Qudayd; the Qur'an readers who rose
          with Ibn al-Ash'ath (death_range only for those said to have fallen).
  office  the lists of governors, judges, secretaries, guards, chamberlains and
          leaders of the Hajj at the end of each reign: "ثم عزله وولى X".

`text` is the person's own stretch of the book, up to the next person; `lead`
holds the words that govern it ("وفيها مات", "ومن بني زهرة"), which the first
person of a list shares with the others. `death_range` is [year, year] from the
year heading, or from the year in the sentence. It is absent where the book gives
no single year ("في خلافة معاوية", "قبل الأربعين") and ALWAYS absent for an
office, since the year of a list of governors is not the year of their death.
Of "وA وB ابنا C" the name is put together: "A بن C".

Left out: the narrative (campaigns, revolts, letters, chains of transmission),
who led the Hajj or was appointed in the yearly entries, births, unnamed people
("ابن لفلان", "رجل"), and in the office lists people given by one bare name.

Source: OpenITI 0240IbnKhayyatCusfuri.Tarikh.JK000412 (third-party text, stays
outside git). Output: .rijal-sources/derived/works/khalifa_tarikh.jsonl

Usage:
    python -X utf8 tools/rijal/books/khalifa_tarikh.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from arabic_numbers import HUNDREDS, TEN, TENS, UNITS, years_in  # noqa: E402
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated, fold  # noqa: E402

REPO = Path(__file__).resolve().parents[3]
WORK = "khalifa_tarikh"
SRC = REPO / ".rijal-sources" / "openiti" / "0240IbnKhayyatCusfuri.Tarikh.JK000412-ara1.completed"
D = REPO / ".rijal-sources" / "derived"
OUT = D / "works" / f"{WORK}.jsonl"


def words(s: str) -> set[str]:
    return {fold(w) for w in s.split()}


# ---- words ------------------------------------------------------------------
NUM = {fold(w) for w in (*UNITS, *TEN, *TENS, *HUNDREDS)} | words("اثنتي اثنتين احدى إحدى ثماني مائة مائتين")
NUM |= {"و" + w for w in NUM}
DAUGHTER = "ابنت"  # ابنة, kept apart from ابنه "his son", which folds to the same
BN = words("بن ابن بنت نب إبن أبن") | {DAUGHTER}
KUNYA = words("أبو أبي أبا")
SONS = words("ابنا ابني بنو بني")
PLACES = words(
    "مكة المدينة الطائف البصرة الكوفة الشام مصر خراسان سجستان السند البحرين البحران عمان اليمامة اليمن الجزيرة أرمينية "
    "أذربيجان وأذربيجان أفريقية العراق الموسم الصائفة القضاء قضاء الصلاة الشرط الشرطة الخراج الأحداث الحرس الخاتم "
    "الرسائل الديوان والصلاة والشرط والقضاء والجند والطائف والمدينة والكوفة الحج البحر الثغور الهند بلاد أرض")
FILL = PLACES | words("عليها عليهم إليها أيضا الثانية الولاية بها فيها من قبله قاضيا واليا")
# a word with ال- after a name that is no nisba
NO_NISBA = PLACES | words(
    "الذي التي الذين السنة العام اليوم الناس الله الروم الترك الخزر المسلمين المسلمون الخوارج النبي الحصار المغرب "
    "الجمعة الخميس السبت الأحد الاثنين الثلاثاء الأربعاء الفطر الأضحى المحرم الآخر الآخرة الأول الأولى الجماجم الحرة الدار "
    "الأندلس الخليفة الخلافة القادسية اليرموك السوس الصغد الجند الكبرى الصغرى القيقان البر الموصل الأردن القيروان "
    "الجمل الثقة الثانية الولاية ال الى الي الا الصلح الجزية الأنصار اليها الجميع الرحل")
STOP = words(
    "قال قالا قالوا قالت حتى ثم في من إلى عن مع بعد قبل يوم سنة ليلة وهو هو هي كان كانت كانوا حدثنا حدثني أخبرنا نا "
    "أن ان إن ما لا لم لما قد أول آخر رجل رجلا قوم ناس عامة جماعة أهل كل كلهم هذه هذا ذلك أمير صلى رسول النبي رحمه رحمة "
    "حليف مولى مولاه مولاة أخو أخا أخوه أخاه عم خال ابنه ابنته امرأة زوج صاحب كاتب قاضي حاجب خرج غزا شتى فتح عزل ولى ولي بعث "
    "وجه أقام مات قتل أصيب استشهد ولد بويع غلب دخل قدم سار نزل ممن منهم أحد بني بنو أصحاب نحو أو ام بل حيث حين عند يقال "
    "ناحية أرض بلاد ثغر جبل حصن مدينة باب شهر شعبان رمضان شوال رجب صفر جمادى غيره ذي عزله عزلها أقر الناس بنت ابن وبه "
    "أشهرا شهرا أياما سنين واليا قاضيا عهد أمر دار آل فأقر جميع فجميع بالناس الحج يعني اسم اسمه يكنى صبرا قتلا")
NO_PERSON = words("غزوة حمراء ذات حجة وادي قراءة انهزمت قتلته قدمها")
ACT = words("ولى وولى فولى ولي وولي فولي ولاها وولاها فولاها ولاهما وليها ووليها فوليها استخلف واستخلف فاستخلف استقضى "
            "واستقضى فاستقضى فاستقضي أعاد وأعاد أقر وأقر فأقر")
HOLD = words("وعليها عليها كاتبه وكاتبه حاجبه وحاجبه")
KIN = words("ابنه أخاه عمه خاله أخا أخوه مولاه")
TAIL_OK = words("وهو وهي وهم وهما وصلى ويقال ويقولون وكانت وكان وكانا وله واسمه وأمه ودفن وذلك وقد ومات وقيل وفاته وفاة وكلاهما وعشرون "
                "وثلاثة وأربعة وخمسة وستة وسبعة وثمانية وتسعة وأشهر وأيام وشهرا ونصف وجرح ومولاة واخوه")
VAGUE = re.compile(r"خلافه|ولايه|(?<!\S)و?قبل(?!\S)|(?<!\S)و?بعد(?:ه|ها)?(?!\S| وفاته| النحر)|ايام|قيام|بين|(?<!\S)ادرك(?!\S)")
OFFICE = re.compile(r"^(?:تسميه (?:عمال|ولاه|عماله|رسله|من كتب)|القضا|قضا|من كان علي|الموسم|الشرط|شرط|كاتب|الخراج|الخاتم|"
                    r"الحاجب|حاجب|الحرس|علي شرط|قاضي|البصره$)")
SLAIN = re.compile(r"^(?:تسميه من (?:استشهد|قتل|حفظ لنا)|تسميه القراء|من قتل صبرا)")
FEMALE = words("فاطمة عائشة حفصة ميمونة جويرية زينب صفية رقية خديجة أسماء حبيبة سودة ريحانة مارية هند رملة عمرة")


def load_lexicon() -> set[str]:
    """Isms, learned from the older books already split: words that open a name
    and also stand after "بن"."""
    a: Counter = Counter()
    b: Counter = Counter()
    for w in ("isaba", "jarh", "kabir", "ibnhibban_thiqat", "khalifa", "tahdhib", "istiab", "ibnsaad", "mizan", "baghdad"):
        for line in (D / "works" / f"{w}.jsonl").read_text(encoding="utf-8").splitlines():
            t = fold(json.loads(line).get("name") or "").split()
            if t:
                a[t[0]] += 1
            for x, y in zip(t, t[1:]):
                if x in BN:
                    b[y] += 1
    lex = {w for w, k in a.items() if k >= 3 and b[w] >= 2 and len(w) > 1}
    lex = {w for w in lex if not (w.startswith("ال") and w.endswith("ي") and w not in words("المهدي السري العاصي"))}
    return lex - STOP - BN - KUNYA - NUM - words("قاضي في صاحب والد السيد القاضي الامام غيره عنه ذكر المدني")


LEX = load_lexicon() | words("الخطيم المقنع زاذن سيحان الصقعب أثاثة خيثمة السجف مارية غندر البطال شهرك شيرويه المأمون المخلوع الرضا")


def plain(text: str) -> str:
    """"ابن" inside a chain written as "بن"; a word broken in the source joined."""
    text = re.sub(r"(?<= )ا (?=بي |لرحيم)", "ا", text)
    return re.sub(r"(?<=\S)(?<!مولى)\s(?:ب )?(?:ابن|نب|أبن|بن)(?=\s)", " بن", text)


class Name:
    __slots__ = ("end", "text", "bn", "nisba", "female", "single", "cores")

    def __init__(self, end: int, text: str, bn: bool, nisba: bool, female: bool):
        self.end, self.text, self.bn, self.nisba, self.female = end, text, bn, nisba, female

    @property
    def full(self) -> bool:
        return self.bn or self.nisba


class Para:
    """One paragraph as words, with the page each stands on."""

    def __init__(self, toks: list[str], pages: list[tuple[int, int]], titles: list[str], year: int | None, breaks: set[int]):
        self.t, self.pages, self.titles, self.year = toks, pages, titles, year
        self.f = [DAUGHTER if w == "ابنة" else fold(w) for w in toks]
        self.n = len(toks)
        self.breaks = breaks  # words that open a printed line: there "ابن" is only the spelling of "بن"

    def at(self, i: int) -> str:
        return self.f[i] if 0 <= i < self.n else ""

    # -- one element of a name: "محمد", "عبد الله", "أبي عبد الرحمن" -----------
    def core(self, i: int, after_bn: bool = False) -> int | None:
        f, nx = self.at(i), self.at(i + 1)
        if not f:
            return None
        if f in KUNYA or f in ("ام", "اخت"):
            if f == "اخت" and nx == "لهم":
                return None
            if nx in BN or not nx:
                return i + 1 if f == "ابي" and nx in BN else None
            if nx in ("عبد", "عبيد", "ابي"):
                return self.core(i + 1, True)
            return None if nx in STOP and nx != "ولد" else i + 2
        if f == "ا" and nx in ("بي",):  # the source: "ابن ا بي جعفر"
            return i + 3
        if f == "عبد" and nx == "ا":  # "عبد ا لرحيم"
            return i + 3
        if f == "معدي" and nx == "كرب":
            return i + 2
        if f in ("ذو", "ذي", "ذا", "امرئ", "زين"):
            return i + 2
        if f == "ابن":
            return self.core(i + 1, True) if nx not in STOP and nx not in words("اخيه اخته عمه خاله اخت اخي") and not self.for_whom(i + 1) else None
        if f == "عبد":
            return i + 1 if nx in BN or not nx else i + 2
        if f in ("عبيد", "لاعبيد"):
            return i + 2 if nx in ("الله", "اللله") else i + 1
        if f == "امير" and after_bn and nx.startswith("الموم") or f == "امير" and after_bn and nx.startswith("المؤم"):
            return i + 3 if self.at(i + 2) in LEX else i + 2
        if f == "رسول" and after_bn:
            return i + 2
        if not after_bn and (f in STOP and nx not in BN or f in BN):
            return None
        return i + 1

    def for_whom(self, i: int) -> bool:
        """"ابن لعمير بن وهب": a son without a name."""
        f = self.at(i)
        return f.startswith("ل") and f not in LEX and (f[1:] in LEX | KUNYA | {"عبد", "عبيد"} or self.at(i + 1) in BN)

    def starts(self, i: int, weak: bool = True) -> bool:
        """Can a name start here?"""
        f, nx, raw = self.at(i), self.at(i + 1), self.t[i] if i < self.n else ""
        if not f or len(f) < 2 or f in BN - {"ابن"} or f in NUM:
            return False
        if raw in ("على", "وعلى", "ولى") and nx not in BN:
            return False
        if f in KUNYA:
            return bool(nx) and nx not in STOP and (f != "ابي" or nx in BN or raw == "أبي") and not (
                nx[0] == "و" and nx not in LEX and self.at(i + 2) not in BN and not self.nisba(i + 2))
        if f == "ام":
            return bool(nx) and nx not in STOP and self.t[i][0] == "أ"
        if f == "ابن":
            return self.core(i) is not None
        if f in ("ذو", "ذي", "ذا"):
            return raw[-1] != "ى" and nx.startswith("ال")
        if f in ("عبد", "عبيد") or f.startswith("عبدال") or f.startswith("عبيدال"):
            return True
        if f in NO_PERSON or f in STOP and not (f == "حاجب" and nx in BN):
            return False
        if nx in BN - {"ابن"} or nx == "ابن" and f in LEX:
            return True
        if f in LEX:
            return True
        return weak and self.nisba(i + 1) and not f.startswith("ال") and len(f) > 2 and f[0] not in "بفل"

    def nisba(self, i: int) -> bool:
        f = self.at(i)
        return (f.startswith("ال") and len(f) > 4 and f not in NO_NISBA and f not in NUM and self.at(i + 1) not in BN
                and not (f in LEX and not f.endswith("ي") and f not in words("الأعرج الأعمش الأصم الصديق الأحول الأزرق الأشيب")))

    def chain(self, i: int, strict: bool = False) -> tuple[int, bool]:
        """After an element: "بن X بن Y"; the end, and whether there was one."""
        any_ = False
        if self.at(i) == "ب" and self.at(i + 1) in BN:
            i += 1
        while self.at(i) in BN and self.at(i + 1):
            if self.at(i + 1) in ("اخي", "اخت", "خاله", "عمه", "اخيه") and self.at(i + 2) != "النمر":  # "ابن أخي رباح"
                break
            if self.at(i) == "ابن" and (self.at(i + 1) in STOP - {"رسول"} or strict and i not in self.breaks):
                break
            if self.at(i + 1).startswith("ب") and self.at(i + 1)[1:] in PLACES | {"الشام"}:
                break
            j = i + 1
            while self.at(j) in BN and self.at(j + 1):  # "بن بن", "ابن ابن"
                j += 1
            e = self.core(j, True)
            if e is None:
                break
            i, any_ = min(e, self.n), True
        return i, any_

    def name(self, i: int, join: bool = True, appos: bool = True, strict: bool = False) -> Name | None:
        """The name that starts at i. join: "أبو أمامة أسعد بن زرارة" is one
        person; switched off where two names may stand side by side."""
        s = i
        if self.at(i) == "امير" and self.at(i + 1) == "المومنين" or self.at(i) == "امير" and self.at(i + 1).startswith("المؤمن"):
            s = i = i + 2
        if not self.starts(i):
            return None
        first = i
        e = self.core(i)
        if e is None or e > self.n:
            return None
        text = None
        alt = self.at(e)
        # "عمر أو عمرو بن سعيد", "عثمان ويقال عمرو بن كثير": one man, two readings
        if alt in ("او", "ويقال") and (c := self.core(e + 1)) and self.at(c) in BN and self.starts(e + 1):
            j, bn = self.chain(c)
            text = " ".join(self.t[first:e] + self.t[c:j])
        else:
            j, bn = self.chain(e, strict)
            if not bn and self.at(e) in SONS and self.at(e + 1) and (c := self.core(e + 1, True)):  # "و[؟] وعبد الله ابنا سليم"
                j, bn = self.chain(c)[0], True
                text = " ".join(self.t[first:e]) + " بن " + re.sub(r"^(?:أبو|ابو|أبا)(?=\s)", "أبي", " ".join(self.t[e + 1:j]))
        kunya_only = not bn and self.at(first) in KUNYA | {"ابن"}
        laqab_only = not bn and self.at(first).startswith("ال")
        if join and (kunya_only and self.at(first) != "ابن" or laqab_only) and self.starts(j, weak=False) and not self.t[j].startswith("و") and not (
                kunya_only and self.at(j) == "ابو"):  # "أبو نجيح أبو عبد الله": his son's father
            c = self.core(j)
            if c and (self.at(c) in BN or self.nisba(c) or self.at(c) == "مولي" or c == self.n or self.at(c)[:1] == "و"):
                j, b2 = self.chain(c)
                bn = bn or b2
        nis = False
        while self.nisba(j):
            j, nis = j + 1, True
        # "سيار بن سلامة أبو المنهال الرياحي"
        if appos and not kunya_only and self.at(j) == "ابو" and self.at(j + 1) != "ابي" and (c := self.core(j)) and self.at(c) not in BN and self.at(c - 1) not in STOP:
            j = c
            while self.nisba(j):
                j, nis = j + 1, True
        fem = self.at(e) in ("بنت", DAUGHTER) or self.at(first) == "ام"
        if text is None:
            text = " ".join(self.t[first:j])
        if not bn and not nis:
            if self.at(j) == "مولي" and self.at(j + 1) not in ("له", "لهم", "لال", "") and (c := self.core(j + 1, True)):
                if self.at(j + 1) in ("بني", "ال"):
                    c += 1
                k, _ = self.chain(min(c, self.n))
                text += " " + " ".join(self.t[j:k])
            elif self.at(j) == "زوج" and self.at(j + 1) in ("النبي", "رسول"):
                fem = True
                text += " " + " ".join(self.t[j:j + (2 if self.at(j + 1) == "النبي" else 3)])
            elif self.at(j) == "ام" and self.at(j + 1).startswith("الم"):
                fem = True
                text += " " + " ".join(self.t[j:j + 2])
        text = re.sub(r"^(?:أبا|ابا)(?=\s)", "أبو", text)
        text = plain(text)
        w = text.split(" ")[0]
        if w.endswith("ا") and fold(w) not in LEX and fold(w[:-1]) in LEX:  # "شريحا"
            text = w[:-1] + text[len(w):]
        return Name(j, text, bn, nis, fem or fold(w) in FEMALE and not bn and not nis)  # not "أسماء بن خارجة", "هند الجملي"

    # -- a member of a list: "وفلان بن فلان" ----------------------------------
    def strip_w(self, i: int):
        """Take the joining و off word i; returns what to put back."""
        old = self.t[i], self.f[i]
        self.t[i] = self.t[i][1:]
        self.f[i] = fold(self.t[i])
        return old

    def member(self, i: int) -> bool:
        if i >= self.n or not self.t[i].startswith("و") or len(self.t[i]) < 3 or self.at(i) in TAIL_OK or self.at(i) in NUM:
            return False
        if self.at(i) == "وبر" and self.at(i + 1) in BN:  # his own و
            return False
        if self.at(i) == "وسلم" and self.at(i - 1) == "عليه":  # صلى الله عليه وسلم
            return False
        if self.at(i) in words("وفي وفيها وفد ومن وقال وولى وولي وعزل وأقام وقتل"):
            return False
        old = self.strip_w(i)
        ok = self.starts(i)
        self.t[i], self.f[i] = old
        return ok

    def group(self, i: int) -> tuple[list[tuple[int, int]], int, int] | None:
        """"A وB وC بنو D": the elements, where the father starts, the end."""
        parts = []
        j = i
        while True:
            c = self.core(j)
            if c is None or not self.starts(j):
                return None
            parts.append((j, c))
            if self.at(c) == "او" and (c2 := self.core(c + 1)):  # "حبيب وعمر أو عمرو ابنا خوات"
                c = c2
            if self.at(c) in SONS and len(parts) > 1 and self.at(c + 1):
                dual = self.at(c) in ("ابنا", "ابني")
                e = self.core(c + 1, True)
                if e is None:
                    return None
                e, _ = self.chain(e)
                while self.nisba(e):
                    e += 1
                return (parts[-2:] if dual else parts), c + 1, e
            if len(parts) > 8 or not self.member(c):
                return None
            j = c
            self.undo.append((j, self.strip_w(j)))

    def try_group(self, i: int):
        self.undo: list = []
        g = self.group(i)
        for k, old in self.undo:
            self.t[k], self.f[k] = old
        return g

    def seg(self, a: int, b: int) -> str:
        return " ".join(self.t[a:b])


# ---- reading the file --------------------------------------------------------
def read() -> list[Para]:
    raw: list[tuple[str, list[str], int | None]] = []
    titles: dict[int, str] = {}
    year = None
    lines = SRC.read_text(encoding="utf-8").split("#META#Header#End#")[-1].splitlines()
    cur: list[str] | None = None
    for line in lines:
        if line.startswith("### "):
            m = re.match(r"^### ([|\s]+)(.*)$", line)
            if not m:
                cur = None
                continue
            lv, title = m.group(1).count("|"), clean(re.sub(r"PageV\d+P\d+", "", m.group(2)))
            if title.startswith(("سنة", "سنع")):
                lv = 1
            titles = {k: v for k, v in titles.items() if k < lv}
            titles[lv] = title
            if y := years_in(title.replace("سنع", "سنة")):
                year = y[0][0]
            cur = None
        elif line.startswith("~~") and cur is not None:
            cur.append(line[2:])
        elif line.strip():
            cur = [re.sub(r"^(?:[#$]|~~)\s*", "", line)]
            raw.append((cur, [titles[k] for k in sorted(titles)], year))
    # the page mark stands at the END of its page
    out = []
    todo = []
    for cur, ts, y in raw:
        toks: list[str] = []
        breaks: set[int] = set()
        for w in re.sub(r"\bms\d+\b", " ", " \n ".join(cur)).split(" "):
            if w == "\n":
                breaks.add(len(toks))
                continue
            w = w.strip()
            if m := re.fullmatch(r"PageV(\d+)P(\d+)", w):
                for lst, k in todo:
                    lst[k] = (int(m.group(1)), int(m.group(2)))
                todo = []
            elif re.search(r"[ء-ي]", w):
                toks.append(w)
                if not out or out[-1][0] is not toks:
                    out.append((toks, [], ts, y, breaks))
                out[-1][1].append((1, 0))
                todo.append((out[-1][1], len(toks) - 1))
    for lst, k in todo:
        lst[k] = (1, 479)
    return [Para(*x) for x in out]


# ---- the three kinds ----------------------------------------------------------
class Book:
    def __init__(self) -> None:
        self.recs: list[dict] = []

    def add(self, p: Para, a: int, b: int, name: str, female: bool, kind: str, lead: str, year: int | None) -> None:
        while b > a + 1 and p.at(b - 1) in words("ويقال ثم قال قتل بعد وهو و من قد وقد كان في وربما حتى"):
            b -= 1
        text = p.seg(a, b)
        if text.startswith("و") and p.member(a) and not (p.at(a) in LEX and not p.starts_after_w(a)):
            text = text[1:]
        scan = [f"{lead} {text}"]
        rec = {"id": "", "work": WORK, "num": None, "vol": p.pages[a][0], "page": p.pages[a][1], "female": female, "sigla": [],
               "name": clean(name), "header": text[:300], "section": p.titles, "nazil": None,
               "deaths": [] if kind == "office" else dated(scan, DEATH_RE), "births": [] if kind == "office" else dated(scan, BIRTH_RE),
               "statement": kind, "lead": lead}
        for d in rec["deaths"] + rec["births"]:  # "سنة ثمان وأربعين" said under the year 147
            if p.year and p.year >= 100 and d["year"] < 100:
                fit = [c + d["year"] for c in (100, 200) if abs(c + d["year"] - p.year) <= 15]
                if fit:
                    d["written"], d["year"], d["century_source"] = d["year"], fit[0], "year heading"
        if year:
            rec["death_range"] = [year, year]
        rec["chars"], rec["text"] = len(text), text
        rec["_pos"] = (id(p), a)
        self.recs.append(rec)

    # -- a run of names joined by و -------------------------------------------
    in_office = False

    def run(self, p: Para, i: int, lead_at: int, kind: str, year: int | None, vague: bool, end: int | None = None,
            join: bool = True) -> int:
        """Names from i on; returns where the run ends."""
        n = end or p.n
        lead = p.seg(lead_at, i)
        a = lead_at
        prev: Name | None = None
        while i < n:
            # "وهيب بن خالد" may open with his own و
            joined = p.member(i) and (prev is not None or not (p.at(i) in LEX and not p.starts_after_w(i)))
            old = p.strip_w(i) if joined else None
            people: list[tuple[str, bool]] = []
            e = None
            g = p.try_group(i)
            if g:
                parts, fa, e = g
                if parts[0][0] != i:  # "الحارث والحكم وعاصم ويحيى وعبد الله ابنا مجمع": only the last two
                    a = parts[0][0]
                father = re.sub(r"^(?:أبو|ابو|أبا)(?=\s)", "أبي", p.seg(fa, e))
                for x, y in parts:
                    t = p.t[x]
                    t = t[1:] if x != i and t.startswith("و") else t
                    people.append((" ".join([t] + p.t[x + 1:y]) + " بن " + plain(father), False))
                nm = Name(e, people[-1][0], True, False, False)
            else:
                nm = p.name(i, join=join)
                if nm:
                    e = nm.end
                    people = [(nm.text, nm.female)]
            if old:
                p.t[i], p.f[i] = old
            if not nm or not people:
                return i
            # what is said of him, up to the next name
            j, stopped = self.tail(p, e, n, kind)
            body = fold(p.seg(e, j))
            y = None if vague or VAGUE.search(re.sub(r"بعد ه?ا?شهر", "", body)) else year
            if kind == "list" and p.titles[-1].startswith("تسمية القراء") and (
                    not re.search(r"قتل|فقد", body) or "لم يقتل" in body):
                y = None
            if own := re.match(r"(?:ب\S+ )?(?:في )?سنه ", body):  # "مات عبد الله بن جعفر سنة أربع وثمانين"
                if (ys := years_in(p.seg(e, j))) and p.year:
                    v = ys[0][0]
                    y = next((c for c in (v, v + 100, v + 200) if abs(c - p.year) <= 15), y)
            keep = nm.bn or nm.nisba or kind == "death" or re.search(r"مولى|زوج|^(?:أبو|ابو) ", nm.text) or re.match(r"عبد|حليف|مول|ابو ", body)
            keep = keep and not body.startswith("محاصر")
            if self.in_office and prev is None and i == lead_at + 1 and p.t[lead_at] in ("ومات", "مات") and not nm.bn:  # "فلم يزل عليها حتى مات ومات أبو بكر"
                keep = False
            if keep and not re.match(r"(?:رسول الله|النبي)", nm.text):
                for t, fm in people:
                    self.add(p, a, j, self.titled(p, t), fm, kind, "" if a != i else lead, y)
                    self.recs[-1]["lead"] = lead.strip()
            prev = nm
            i = a = j
            if stopped:
                return j
            # "وابنه عمرو بن عاصم", "وأخوه سليمان"
            while i < n and p.at(i) in ("وابنه", "واخوه", "واخواه", "وابناه"):
                k = i + 1
                nx = p.name(k) if not p.t[k:k + 1] or not p.t[k].startswith("و") else None
                if not nx:
                    i = a = k
                    break
                t = nx.text
                if not nx.bn:
                    if p.at(i) == "وابنه":
                        t = f"{p.seg(k, p.core(k))} بن {prev.text}"
                    elif " بن " in prev.text:
                        t = f"{p.seg(k, p.core(k))} بن {prev.text.split(' بن ', 1)[1]}"
                j, stopped = self.tail(p, nx.end, n, kind)
                if " بن " in t:
                    self.add(p, i, j, t, nx.female, kind, lead.strip(), None if vague else year)
                i = a = j
                if stopped:
                    return j
            if i < n and not p.member(i):
                return i
        return i

    heads: list[tuple[int, str]] = []

    def titled(self, p: Para, name: str) -> str:
        """"وفيها مات معاوية": the headings of that year have the name in full,
        "وفاة معاوية بن أبي سفيان"."""
        if " " in name:
            return name
        for y, full in self.heads:
            if p.year and abs(y - p.year) <= 1 and full.startswith(name + " بن "):
                return full
        return name

    def tail(self, p: Para, i: int, n: int, kind: str) -> tuple[int, bool]:
        """From the end of a name to the next member. True: the run ends there."""
        while i < n:
            f, raw = p.at(i), p.t[i]
            if f in ("ومات", "وماتت", "وتوفي", "وتوفيت", "وقتل"):
                k = self.adverbs(p, i + 1)
                if p.starts(k) or f == "وقتل":
                    return i, True
                i += 1
                continue
            if f in ("اخو", "اخا", "اخي", "اخت", "اخوا", "عم") and (g := p.try_group(i + 1)):
                i = g[2]
                continue
            if f in ("مولي", "اخو", "اخا", "قتله", "زوج", "عم", "عليه") and p.starts(i + 1):
                i = p.name(i + 1).end
                continue
            if kind == "death" and f in ("قال", "وقال") and p.starts(i + 1):
                k = p.name(i + 1, join=False).end
                if p.at(k) == "مات":
                    if p.starts(k + 1) and not {p.at(k + 1), "و" + p.at(k + 1)} & set(p.f[max(0, i - 8):i]):  # "قال أبو نعيم مات شريح": another man
                        return i, True
                    k = p.name(k + 1).end if p.starts(k + 1) else k + 1
                if p.at(k) == "في":
                    k += 1
                if p.at(k) == "سنه" and p.at(k + 1) in NUM:
                    i = k + 1
                    while p.at(i) in NUM:
                        i += 1
                    continue
            if f == "مع" and p.starts(i + 1):  # "دفن مع نعمان بن مالك والمجذر في قبر واحد"
                i = p.name(i + 1).end
                k = next((k for k in range(i, min(i + 8, n)) if p.at(k) == "في" and p.at(k + 1) == "قبر"), None)
                i = k or i
                continue
            if f not in LEX - {"علي"} and f in STOP and f not in ("ابن",):
                pass
            elif i > 0 and not p.member(i) and p.starts(i, weak=False) and p.at(i - 1) not in BN | KUNYA | words("عن من صلى عليه ابنه ابن") and (
                    nm := p.name(i)) and p.at(nm.end) in ("عن", "قال"):  # a chain of transmission begins
                return i, True
            if f in ("ويقال", "او") and p.starts(i + 1) and p.at(i + 1) not in ("فيها",):
                nm = p.name(i + 1)
                if nm:
                    if p.at(nm.end) in ("مات",):
                        return i, True
                    i = nm.end
                    continue
            if f in words("قال وقال فقال وقالوا قالا حدثنا حدثني فحدثنا فحدثني وحدثنا وحدثني أخبرنا نا ونا فيها وفيها وفي أقام وأقام حدث "
                          "وولى وولي وعزل واستخلف جميع وجميع رجعوا وبويع وأقر الصائفة وغزا وولدت مات توفي"):
                if kind == "list" and f in ("قال", "وقال") and (k := self.speaker(p, i + 1)):
                    # the list goes on after "قال ابن إسحاق"
                    if p.member(k) or p.starts(k, weak=False) and p.at(p.core(k) or k) in BN:
                        self.resume = k
                        return i, True
                if f not in ("مات", "توفي") and not (f == "فيها" and p.at(i - 1) == "مات"):
                    return i, True
            if p.member(i):  # "أخو عائشة وعبد الرحمن بن أبي بكر لأمهما"
                old = p.strip_w(i)
                nm = p.name(i)
                p.t[i], p.f[i] = old
                if nm and p.at(nm.end).startswith("لام"):
                    i = nm.end + 1
                    continue
            if p.member(i) or f in ("وابنه", "واخوه", "واخواه", "وابناه"):
                return i, False
            if f[0] == "و" and len(f) > 2 and f not in TAIL_OK and raw != "وعلى" and f not in NUM and f not in LEX and p.at(i - 1) not in BN and f != "وسلم":
                return i, True
            if raw[0] == "ف" and f not in ("في", "فيه", "فقد", "فتنه", "فاطمه", "فارس", "فمات", "فهر", "فقتله", "فقتلوه", "فقبرها", "فرسه", "فتنة") and f not in LEX and p.at(i - 1) not in BN:
                return i, True
            i += 1
        return n, True

    resume: int | None = None

    @staticmethod
    def speaker(p: Para, i: int) -> int | None:
        """"ابن إسحاق", "أبو معشر", "في غير حديث أبي معشر": where he ends."""
        if p.at(i) == "اسحاق":
            return i + 1
        two = {("ابن", "اسحاق"), ("ابن", "اسحق"), ("ابو", "معشر"), ("ابو", "الحسن"), ("ابو", "اليقظان"), ("ابو", "عبيده"), ("ابن", "الكلبي")}
        return i + 2 if (p.at(i), p.at(i + 1)) in two else None

    def adverbs(self, p: Para, i: int) -> int:
        """Skip what may stand between the verb and the name."""
        while i < p.n:
            f, nx = p.at(i), p.at(i + 1)
            if f in words("فيها فيه أيضا يومئذ بها"):
                i += 1
            elif f == "يوم" and nx not in STOP and p.starts(i + 2):
                i += 2
            elif f == "يوم" and nx in ("جامعه", "مرج"):
                i += 3
            elif f in ("من", "ممن") and nx in ("المسلمين", "حفظ"):
                i += 2 if f == "من" else 4
            elif f == "في" and nx in ("اخر", "اول") and p.at(i + 2) in ("ولايه", "خلافه", "قيام"):
                c = p.core(i + 3, True)
                i = c if c else i + 4
            elif f in ("قبل", "بعد") and nx in ("الاربعين", "الثمانين", "السبعين", "الخمسين", "الستين", "التسعين", "المائه", "العشرين", "الثلاثين"):
                i += 2
            elif f in NUM and i and p.at(i - 1) != "يوم":
                i += 1
            elif p.t[i].startswith("ب") and f[1:] in ("البصره", "الكوفه", "المدينه", "مكه", "الشام"):
                i += 1
            else:
                break
        return i

    @staticmethod
    def lead_of(p: Para, i: int, strict: bool) -> int | None:
        """The words before the verb: "وفي هذه السنة وهي سنة ست ومائة مات"."""
        if p.at(i - 1) in ("وفيها", "فيها") or p.t[i - 1:i] == ["وفيهامات"]:
            return i - 1
        for k in range(i - 1, max(-1, i - 15), -1):
            f = p.at(k)
            if f in ("وفي", "وفيما", "وبعد", "وقبل", "في") and (f != "في" or k == 0 or p.at(k - 1) in ("قال",)):
                mid = p.f[k + 1:i]
                ok = NUM | words("سنة السنة هذه وهي من أيضا صفر المحرم رجب شعبان شوال رمضان شهر آخر أول ثمان")
                if strict and any(w not in ok for w in mid):
                    return None
                return None if any(w in words("غزا مات قتل ولى قال كتب بعث أقام كان خرج") for w in mid) else k
            if f in words("مات قتل قال غزا وأقام حدثنا حدثني"):
                return None
        return None

    def deaths(self, p: Para, office: bool, slain: bool) -> None:
        self.in_office = office
        i = 0
        while i < p.n:
            f = p.at(i)
            if f == "الاربعين" and p.at(i - 1) == "وبعد" and p.starts(i + 1):  # "وبعد الأربعين شريك بن أبي نمر"
                i = max(self.run(p, i + 1, i - 1, "death", p.year, True), i + 1)
                continue
            verb = f in words("مات ماتت ومات وماتت توفي توفيت وتوفي وتوفيت هلك استشهد واستشهد")
            killed = f in words("قتل قتلت أصيب") and not slain
            if f == "وفيهامات":
                verb = True
            if not verb and not killed or p.at(i - 1) in words("حتى يوم حين لما قد وقد أن أنه الذي من بعد وهو ما كان ثم إذ ممن"):
                i += 1
                continue
            lead = i if f == "وفيهامات" else self.lead_of(p, i, killed)
            if lead is None and verb:
                if p.t[i].startswith("و"):
                    lead = i
                elif i == 0 and (not office or p.at(1) == "فيها"):
                    lead = i
                elif any(p.at(k) in ("قال", "وقال") for k in range(max(0, i - 3), i - 1)) or f == "استشهد":
                    lead = i
            if slain and f in ("مات",) and lead == i:
                lead = None
            if lead is None:
                i += 1
                continue
            j = self.adverbs(p, i + 1)
            if p.at(j) == "امير" and p.starts(j + 2):
                pass
            elif not p.starts(j):
                i += 1
                continue
            if killed and (one := p.name(j)) and p.at(one.end) in ("اباه", "اخاه"):  # "قتل شيرويه أباه كسرى"
                j = one.end + 1
                if not p.starts(j):
                    i = j
                    continue
            elif killed:  # "قتل الحجاج كميل بن زياد": the second is the one killed
                one = p.name(j, join=False, appos=False, strict=True)
                if not one:
                    i += 1
                    continue
                k = one.end
                if p.t[k:k + 1] and p.t[k].startswith("ب") and len(p.t[k]) > 4 and p.at(k) not in LEX:
                    k += 1
                if (p.starts(k) or p.at(k).startswith("ال") and p.nisba(k + 1) and k > one.end) and not p.t[k].startswith("و") and p.at(k) not in ("قتله",):
                    j = k
            said = fold(p.seg(lead, j))
            vague = bool(VAGUE.search(said)) or office and lead == i
            year = p.year
            if (ys := years_in(p.seg(lead, j))) and not vague:
                y = ys[-1][0]
                year = next((c for c in (y, y + 100, y + 200) if p.year and abs(c - p.year) <= 6), y)
            e = self.run(p, j, lead, "death", year, vague)
            i = max(e, i + 1)
            if verb or killed:  # "وفيها قتل زهير ببغداد وقتل محمد بن أبي خالد"
                while p.at(i) == "وقتل" and not slain and not office and (nm := p.name(i + 1, join=False, appos=False)) and nm.bn and (
                        not p.starts(nm.end) or p.member(nm.end)):
                    i = max(self.run(p, i + 1, i, "death", year, vague), i + 1)

    def slain(self, p: Para, start: int | None = None) -> None:
        i = start or 0
        if not start and p.at(0) in words("قال قالا حدثنا وحدثني حدثني فجميع وقال فحدثني قالوا"):
            i = next((k for k in range(1, min(p.n, 26)) if p.at(k) == "ومن" and p.at(k + 1) in ("بني", "حلفائهم")), -1)
            if i < 0:
                return
        lead = i
        while p.at(i) in words("واستشهد وقتل قتل وأصيب قال وهو أربعة") and i < p.n:
            i += 1
            if p.at(i) in ("ابو",) and p.at(i + 2) == "وقتل":
                i += 3
        i = self.tribe(p, i)
        while i < p.n:
            if p.at(i) == "قال" and (k := self.speaker(p, i + 1)) and p.at(k + 1) in BN:
                i = k
            while p.at(i) in words("الخلج منهم رجلا") | NUM:
                i += 1
            if not (p.starts(i) or p.member(i)):
                # go to the next member of the list
                i = lead = self.next_member(p, i)
                if i >= p.n:
                    return
            self.resume = None
            e = self.run(p, i, lead, "list", p.year, False)
            if self.resume is None:
                if p.at(e) in ("وقتل",) :
                    i = lead = e + 1
                    if p.at(i) == "يومئذ":
                        i += 1
                    if p.at(i) == "من":
                        i = self.tribe(p, i)
                        while i < p.n and not p.starts(i) and i < e + 14:
                            i += 1
                    continue
                if p.at(e) in ("قال", "وقال") and self.speaker(p, e + 1):
                    i = lead = self.next_member(p, e + 1)
                    continue
                if e <= i or p.at(e) in words("جميع فجميع وجميع حدثنا فحدثنا قال وقال وحدثني وأقام وفي وفيها"):
                    return
                i = lead = self.next_member(p, e)
            else:
                i = lead = self.resume

    @staticmethod
    def next_member(p: Para, i: int) -> int:
        for k in range(i, p.n):
            if p.at(k) in words("جميع فجميع حدثنا فحدثنا حدث رسول فقال"):
                return p.n
            if p.at(k) == "وقتل" and p.starts(j := k + (2 if p.at(k + 1) == "يوميذ" or p.at(k + 1) == "يومئذ" else 1)):
                return j
            if p.at(k) == "وقتل" and p.at(k + 1) == "من":  # "وقتل من أصحاب علي ممن حفظ لنا زيد"
                j = Book.tribe(p, k + 1)
                while j < k + 16 and not p.starts(j) and not p.member(j):
                    j += 1
                if p.starts(j):
                    return j
            if p.member(k):
                return k
        return p.n

    @staticmethod
    def tribe(p: Para, i: int) -> int:
        """"ومن الأنصار ثم من بني عمرو بن عوف": where the first name starts."""
        while i < p.n:
            f = p.at(i)
            if f in ("من", "ومن", "ثم"):
                i += 1
            elif f in ("بني", "بنو", "ال"):
                c = p.core(i + 1, True) or i + 2
                i, _ = p.chain(c)
            elif f in ("وهم", "وهو", "حلفائهم", "قريش", "الانصار", "الاوس", "الخزرج", "النبيت", "النبيث", "اليمن", "باهله", "بلهجيم", "الجهاضم",
                       "الحبلي", "اسلم", "الخلج", "ضبيعه", "طاحيه", "راتج", "الكوفه", "حضرموت", "ابن") and not (f == "ابن" and p.at(i + 1) != "امرئ"):
                if f == "ابن":
                    i, _ = p.chain(i)
                    continue
                i += 1
                if p.at(i) in BN and f in ("ضبيعه",):
                    i, _ = p.chain(i)
            elif f == "اهل":
                i += 2
            elif f == "حلفاء" and p.at(i + 1) in KUNYA:
                i += 3
            elif f == "حلفاء" and p.at(i + 1) == "في":
                i += 2
            elif f in ("قيس", "بنوقيس") and p.at(i - 1) in ("من", "ومن"):
                i, _ = p.chain(i + 1)
            elif f == "او" and p.at(i - 1) not in BN:  # "ومن بني حجير أو حجر بن معيص"
                i, _ = p.chain(i + 2)
            elif f == "ولد":
                i, _ = p.chain(i + 2)
            elif f == "اصحاب" and p.at(i + 1) == "علي":
                i += 2
            elif f == "رهط" and p.at(i + 1) == "سعد":
                i, _ = p.chain(i + 2)
            else:
                break
        return i

    # -- governors, judges, officials -----------------------------------------
    def office(self, p: Para) -> None:
        if p.at(0) in words("وفي وفيها فيها حدثني حدثنا فحدثني قال وقال أقام ولد كتبنا كانت"):
            if not (p.at(0) == "كانت" and p.at(1) == "الي"):
                return
        title = fold(p.titles[-1])
        hajj = title.startswith("الموسم")
        envoys = bool(re.search(r"رسله|عماله|من كتب", fold(" ".join(p.titles[1:]))))
        alms = "الصدقات" in p.titles[-1]
        hits: list[tuple[int, Name | None]] = []
        i = 0
        last_end = -1
        while i < p.n:
            f, raw = p.at(i), p.t[i]
            if f in words("حدثني حدثنا وحدثني بويع ولد قالوا وفيها"):
                hits.append((i, None))
                if f != "وحدثني":
                    break
            new = self.newcomer(p, i)
            if new:
                hits.append(new)
                last_end = i = new[1].end if new[1] else i + 1
                continue
            if f in ACT and p.at(i - 1) == "حين" and p.at(i + 1) in ACT:  # "عزل خالدا حين ولى وولى أبا عبيدة"
                i += 1
                continue
            if f in ACT or f == "ثم" or f in HOLD or i == 0 or envoys and f in ("بعث", "وبعث"):
                start = i
                j = i
                act = False
                while p.at(j) in ACT or p.at(j) in HOLD or p.at(j) == "ثم" or (envoys and p.at(j) in ("بعث", "وبعث")):
                    act = act or p.at(j) in ACT
                    j += 1
                nm, j = self.appointee(p, j, act)
                if raw == "ثم" and not nm and p.at(i + 1) not in ACT:
                    i += 1  # "ثم عزله", "ثم قدم": the same man goes on
                    if p.at(i) in words("عزله عزل"):
                        hits.append((i - 1, None))
                    continue
                if not nm and f in HOLD and i:  # "فلم يزل عليها حتى مات": the same man
                    i += 1
                    continue
                hits.append((start, nm))
                if nm:
                    last_end = i = nm.end
                    # "وهب بن وهب أبا البختري وسعيد", "زياد أخا عبد الله وزرارة": the next member still counts
                    if p.t[i:i + 1] in (["أبا"], ["أخا"]) and (more := p.name(i + 1) if p.t[i] == "أخا" else p.name(i)):
                        last_end = i = more.end
                else:
                    i = max(j, i + 1)
                continue
            if raw == "وعلى" or raw == "على" and p.at(i - 1) in ("وكان",):
                hit = next((k for k in range(i + 1, min(i + 5, p.n)) if p.starts(k, weak=False) and not p.t[k].startswith("و")), None)
                nm = p.name(hit, join=False) if hit else None
                if nm and (nm.full):
                    hits.append((i, nm))
                    last_end = i = nm.end
                    continue
                hits.append((i, None))
            elif hajj and f not in NUM and p.at(i - 1) in NUM and p.member(i) and p.starts_after_w(i):
                old = p.strip_w(i)
                nm = p.name(i)
                p.t[i], p.f[i] = old
                if nm and nm.full:
                    hits.append((i, nm))
                    last_end = i = nm.end
                    continue
            elif hajj and f not in NUM and p.at(i - 1) in NUM and p.starts(i) and (nm := p.name(i)) and nm.full:
                k = i - 1
                while k and (p.at(k - 1) in NUM or p.at(k - 1) in ("سنه", "وسنه")):
                    k -= 1
                hits.append((k, nm))
                last_end = i = nm.end
                continue
            elif envoys and f == "وفي" and p.at(i + 1) in ("غزوه", "بعض") and (
                    hit := next((k for k in range(i + 2, min(i + 8, p.n)) if p.starts(k, weak=False) and p.at(k + 1) in BN), None)):
                nm = p.name(hit)  # "وفي غزوة تبوك سباع بن عرفطة الغفاري"
                hits.append((i, nm))
                last_end = i = nm.end
                continue
            elif f == "قتل" and p.at(i - 1) not in ("حتي", "حين", "يوم", "عند", "فلما", "لما", "قبل", "بعد") and p.starts(i + 1, weak=False):
                hits.append((i, None))  # the story goes on
            elif alms:
                if f == "بني":
                    i = p.chain(p.core(i + 1, True) or i + 2)[0]
                    continue
                if p.starts(i, weak=False) and (nm := p.name(i, join=False)) and nm.bn and p.t[nm.end:nm.end + 1] == ["على"]:
                    hits.append((i, nm))
                    i = nm.end
                    continue
            elif (envoys or last_end == i or last_end == i - 1 and p.at(i - 1) == "مولاه") and p.member(i):
                old = p.strip_w(i)
                nm = p.name(i, join=False)
                p.t[i], p.f[i] = old
                if nm and nm.full:
                    hits.append((i, nm))
                    last_end = i = nm.end
                    continue
            elif f == "ويقال" and p.starts(i + 1, weak=False) and (nm := p.name(i + 1, join=False)) and nm.bn:
                hits.append((i, nm))
                last_end = i = nm.end
                continue
            i += 1
        else:
            hits.append((p.n, None))
        for (a, nm), (b, _) in zip(hits, hits[1:]):
            if not nm:
                continue
            t = nm.text
            known = nm.full or t == "شريح" or re.match(r"ابن أ[بم][يى]? ", t)
            if known and not re.match(r"أبو (?:العباس|جعفر|مسلم)$", t):
                self.add(p, a, max(b, nm.end), t, nm.female, "office", "", None)

    @staticmethod
    def newcomer(p: Para, i: int) -> tuple[int, Name | None] | None:
        """Another man brought in without "ولى": "سلمان بن ربيعة الباهلي ولاه عمر",
        "وكتب له حنظلة بن ربيع", "فجمعها أبو العباس لخاله زياد بن عبيد الله"."""
        f = p.at(i)
        if i and p.starts(i, weak=False) and not p.member(i) and p.at(i - 1) not in BN | KUNYA | ACT | HOLD | {"عبد", "عبيد"} and (
                nm := p.name(i, join=False)) and nm.bn and p.at(nm.end) in ("ولاه", "ولاها"):
            return i, nm
        if f in ("كتب", "وكتب") and p.at(i + 1) == "له" and (nm := p.name(i + 2)) and nm.full:
            return i - (p.at(i - 1) in ("وقد", "ويقال")), nm
        if f in words("قضى وقضى"):  # "وقضى له أيضا عبد الرحمن بن أذينة"
            k = i + 1
            while p.at(k) in words("له أيضا للمهدي"):
                k += 1
            nm = p.name(k, join=False)
            return i - (p.at(i - 1) in ("ثم", "ويقال")), nm if nm and nm.full else None
        # "ثم قدم جعفر بن سليمان", "وصلى بالناس عبيد الله بن الحسن", "وغلب على البصرة سليمان بن مجاهد"
        k = (i + 1 if f == "وقدم" or f == "قدم" and p.at(i - 1) == "ثم" else i + 2 if f == "وصلي" and p.at(i + 1) == "بالناس"
             else i + 3 if f == "وغلب" and p.at(i + 1) == "علي" else None)
        if k and p.starts(k, weak=False) and (nm := p.name(k, join=False)) and nm.bn:
            return i - (f == "قدم"), nm
        if f in words("ومؤذنه ومؤذناه وحرسه"):
            return i, None
        if f in words("جمعها فجمعها وجمعها ضمها فضمها جمع"):
            for k in range(i + 1, min(i + 8, p.n)):
                g = p.at(k)
                if g in ACT or g == "ثم" or g[0] in "وف" and g not in LEX:
                    break
                if g == "لخاله" or g[0] == "ل" and g not in LEX and g[1:] in LEX and p.at(k + 1) in BN or g == "لعبد":
                    old = p.t[k], p.f[k]
                    p.t[k], p.f[k] = p.t[k][1:], g[1:]
                    nm = p.name(k + (g == "لخاله"), join=False)
                    p.t[k], p.f[k] = old
                    if nm and nm.bn:
                        return i, nm
                    break
        return None

    def appointee(self, p: Para, i: int, act: bool) -> tuple[Name | None, int]:
        """After "ولى", "ولاها", "ثم": of two names side by side the first is the
        one who appoints, the second the one appointed."""
        found: Name | None = None
        for _ in range(3):
            k = i
            while k < p.n:
                f, nx = p.at(k), p.at(k + 1)
                if f in FILL and not (f == "من" and nx not in ("قبله",)) or f in NUM or f == "سنه":
                    k += 1
                elif p.t[k] == "على" and nx not in BN:
                    k += 2
                elif f in KIN and not (found and p.t[k] == "أخا"):  # "عمرو بن زهير أخا المسيب بن زهير"
                    k += 1
                elif found and f == "بعد" and (nm := p.name(k + 1, join=False)):
                    k = nm.end
                elif f == "ابن" and nx in words("أخيه أخته عمه خاله"):
                    k += 2
                elif found and f == "حين" and nx == "قتل":
                    k = (nm.end if (nm := p.name(k + 2, join=False)) else k + 3)
                    if p.at(k - 1) != "" and nm and nm.bn:  # "حين قتل مصعب خالد بن عبد الله"
                        pass
                elif found and f in ("عند", "في") and nx in words("ولايته قيامه خلافة ولاية"):
                    k += 3
                else:
                    break
            if k >= p.n or p.t[k].startswith("و") and p.at(k) not in LEX or not p.starts(k, weak=not found):
                break
            short = p.at(k) in KUNYA and p.at(k + 1) in ("العباس", "جعفر", "مسلم", "سلمه")
            nm = p.name(k, join=not short and not act, appos=False)
            if not nm:
                break
            if found and not nm.bn and (found.nisba or p.at(k) in KUNYA and found.bn and not nm.nisba):
                break  # "طلحة بن إياس العدوي عدي الرباب", "عيسى بن عمرو أبا الجمل"
            if p.at(nm.end) == "فلانا":
                return None, nm.end + 1
            found, i = nm, nm.end
            if not act:
                break
        return found, i


def starts_after_w(self: Para, i: int) -> bool:
    old = self.strip_w(i)
    ok = self.at(i) in LEX or self.at(i) in KUNYA or self.at(i) in ("عبد", "عبيد")
    self.t[i], self.f[i] = old
    return ok


Para.starts_after_w = starts_after_w


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    paras = read()
    b = Book()
    order = {}
    last = None
    for p in paras:
        for t in p.titles:
            m = re.match(r"^(?:خبر |مدة )?(?:وفاة|مقتل|استشهاد|بيعة|خلافة|ولاية|تسمية عمال) (\S+ بن (?:أبي |عبد )?\S+(?: بن (?:أبي |عبد )?\S+)*)", t)
            if m and p.year and (p.year, m.group(1)) not in b.heads:
                b.heads.append((p.year, m.group(1)))
    for k, p in enumerate(paras):
        order[id(p)] = k
        ts = [fold(t) for t in p.titles]
        if not p.year:
            continue
        office = any(OFFICE.match(t) for t in ts[1:])
        slain = any(SLAIN.match(t) for t in ts[1:])
        if office:
            b.office(p)
        # the list itself, not what the book tells after it under the same heading
        rebels = p.f.index("الجماجم") + 1 if slain and "ليالي الجماجم وابو" in " ".join(p.f) else None
        slain = slain and (rebels is not None or p.at(0) not in words("وفي وفيها حدثنا حدثني وحدثني فحدثني وأقام وانهزمت") and (
            p.titles != last or p.at(0) in words("من ومن قتل وقتل واستشهد وأصيب قال قالا") or p.member(0)))
        if slain:
            b.slain(p, rebels)
        last = p.titles
        b.deaths(p, office, slain)
    told = {(r["page"], r["name"]): r["death_range"] for r in b.recs if r["statement"] == "death" and len(r["deaths"]) == 1
            and r.get("death_range") == [r["deaths"][0]["year"]] * 2}
    for r in b.recs:  # "مات الحسن سنة تسع وأربعين ... ومات الحسن وهو ابن ست وأربعين"
        if r["statement"] == "death" and not r["deaths"] and "death_range" in r:
            r["death_range"] = told.get((r["page"], r["name"]), r["death_range"])
    recs, seen_pos, count = [], set(), Counter()
    for r in sorted(b.recs, key=lambda r: (order[r["_pos"][0]], r["_pos"][1])):
        key = (*r.pop("_pos"), r["name"])
        if key in seen_pos:
            continue
        seen_pos.add(key)
        base = f"{WORK}-v{r['vol']:02d}-p{r['page']}"
        count[base] += 1
        r["id"] = base + (f"-{count[base]}" if count[base] > 1 else "")
        recs.append(r)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in recs:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    total = sum(len(" ".join(p.t)) for p in paras)
    texts = {(r["page"], r["text"]) for r in recs}
    print(f"{len(recs):,} records {dict(Counter(r['statement'] for r in recs))}, with a death year "
          f"{sum('death_range' in r for r in recs):,}, women {sum(r['female'] for r in recs)}, "
          f"share of the text {sum(len(t) for _, t in texts) / total:.3f}")


if __name__ == "__main__":
    main()
