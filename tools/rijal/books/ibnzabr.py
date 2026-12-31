# -*- coding: utf-8 -*-
"""
Ibn Zabr al-Rabaʿi (d. 379), Tarikh mawlid al-ʿulamaʾ wa-wafayatihim: births and
deaths of scholars year by year, from the year 1 to 338 with a tail to 355.

The headings are the years; inside a year the book runs on: "فيها مات X وY",
"قال الواقدي وفيها مات Z", "حدثنا … قال مات W سنة …". The cut is therefore made
on the sentence: a verb of dying or being born with the name after it (or before
it), and every "و + name" that goes on with the list.

A record is one person born or dying under one year. What the book says of him
again under the same year (another authority, his kunya, his age, "هو X بن Y")
is added to his text as a new line. The same man put under two years by two
authorities has two records: that is what the book says.
  death_range  [year, year] for a death; a birth has it null and the year in births
  deaths/births  the year with `said`, the sentence the name stands in
  lead         for a name inside a list: the opening words the list hangs on
  known_as     the short form ("الشيباني") where the text adds the full name
A year stated in the sentence itself is taken before the heading's.

Left out: the preface with Ibn Zabr's chains, battles, accessions and other
events that are about nobody's birth or death, comments that cannot be tied to
a person, his mother's death and a brother's birth (no name given).

Usage: python -X utf8 tools/rijal/books/ibnzabr.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from arabic_numbers import HUNDREDS, TEN, TENS, UNITS, VAGUE, parse_number  # noqa: E402
from split_works import D, NAZIL, SRC, clean, fold  # noqa: E402

WORK = "ibnzabr"
OUT = D / "works" / f"{WORK}.jsonl"

NUM = set(UNITS) | TEN | set(TENS) | set(HUNDREDS) | VAGUE | {"ثلاثمايه", "ثلاثمائه", "اثنى", "احد"}
DIE = {"مات", "ماتت", "توفي", "توفيت", "قتل", "قتلت", "استشهد", "هلك", "هلكت", "مقتل", "وفاه", "ملت"}
BORN = {"ولد", "ولدت", "مولد", "ولدنا", "مولده", "مولدي"}
PLURAL = {"ماتوا": "D", "ماتا": "D", "ولدوا": "B"}
JOIN = {"بن", "ابن", "بنت", "ابي", "ابو", "ابا", "ام", "عبد", "عبيد", "اخي", "اخت", "ذو", "ذي", "مولي", "امه", "ال"}
TELL = {"حدثنا", "وحدثنا", "اخبرنا", "واخبرنا", "اخبرني", "واخبرني", "حدثني", "وحدثني", "انبانا", "سمعت", "وسمعت", "سالت"}
SAID = {"قال", "وقال", "فقال", "قالوا", "قالا", "وقالوا", "يقول", "يقولان", "يقولون", "يذكر", "يذكرون", "ان", "وان", "انه", "قالت"}
OPEN = {"قال", "وقال", "قالوا", "وقالوا", "ذكر", "وذكر", "زاد", "ح", "وقيل", "وهكذا", "هكذا", "وكذا", "ووافق", "ووافقه", "ووافقهم", "ووافقهما", "وفيها",
        "وبلغني", "بلغني", "يقال"} | TELL
MONTH = {"المحرم", "محرم", "صفر", "ربيع", "جمادي", "رجب", "شعبان", "رمضان", "شوال", "ذي", "القعده", "الحجه"}
TIME = MONTH | {"في", "وفي", "ففي", "وقيها", "فيها", "وفيها", "فيه", "وفيه", "هذه", "هذا", "السنه", "اليوم", "بعينه", "سنه", "شهر", "يوم", "ليله", "الاول", "الاولي",
                "الاخر", "الاخره", "من", "منه", "ايضا", "ليال", "خلون", "خلت", "مضت", "بقين", "لثلاث", "لثمان", "الاثنين", "الاحد", "السبت", "ليومين",
                "خليا", "بعد", "صلاه", "العصر", "الفطر", "الشهر"} | NUM | {"و" + n for n in NUM}
FILL = TIME | {"معه", "مع", "بدر", "الخندق", "موته", "حنين", "فتح", "مكه", "بئر", "معونه", "اليمامه", "الوقعه", "اخوته", "لابيه", "اخوه", "ابنه", "عم", "جدي", "اخو", "ان"}
SPEAKERS = [s.split() for s in (
    "ابو موسي محمد بن المثني|ابو موسي|محمد بن المثني|ابن المثني|علي بن محمد بن المدائني|علي بن محمد المدائني|المدائني|الواقدي|"
    "عمرو بن علي بن بحر|عمرو بن علي|ابو حفص عمرو بن علي|ابو حفص|عمرو|محمد بن عبد الله بن نمير|ابن نمير|الهيثم بن عدي|الهيثم|"
    "ابو نعيم|الليث بن سعد|الليث|محمد بن سعد|ابن سعد|سعيد بن اسد|سعيد|يحيي بن معين|ابن قتيبه|ابو سليمان|ابن زبر|البخاري|"
    "ابو زرعه|دحيم|الحسن بن علي بن داوود بن سليمان|الحسن بن علي بن داود بن سليمان|الحسن بن علي|ابو جعفر الطحاوي|الطحاوي|ابو جعفر|ابي|ضمره|ابو مسهر|وكيع|احمد|علي|ابن المديني|ابن بكير|النضر").split("|")]
SPEAKERS.sort(key=len, reverse=True)
SPEAK = {w for s in SPEAKERS for w in s}
SPEAK |= {"و" + w for w in SPEAK} | OPEN | SAID | {"بعضهم", "فيها", "غيره", "لنا", "عن", "ابن", "ابن"}
# where a name ends
STOP = set("""في من عن علي الي سنه يوم ليله ليلتين وهو وهي هو يكني يعني ويكني اسمه واسمه وله قبل بعد عند مع احد اول اخر اخو اخوه زوج امراه صاحب عم خال
حليف ختن والد سبط يتيم كاتب امام امير والي قاضي ابنا ابناء ابني بنو صلي رحمه رحمهم رضي عليه وقد قد كان وكان متولي منصرفه جميعا مات الذي يعرف ويعرف ويقال
ابنه جلس طعنه رمته سقطت سقط قتله قتلهم اغتاله اصابه ضربته ركب هذه هذا فجاه منصرفا مختلف شهد شهدا جد ثم حين رجع اسلم حدثنا اخبرنا سمعت قال قالوا
فيها فيه لان رجلا كذا بنا انسلاخ عشي سلخ عشيه وقت اثبت محدث معهم تحول وفي حدثه حدثهم ممن جاوز ونحو نسيبه ماتا عام مستهل امه
اخوي خرجا غزا ضربت مكانه اخوي زعموا كلهم والتوامه يقال قاله قتلوا صبرا متي غير وابن سواهم وانما ابنها يقول اختلف قاضيا حكي ذلك مكفوف ساجدا كل المنجنيق اربعتهم ثلاثتهم رايت ماتوا ولدوا انا ايضا خرج متوجها شخص""".split())
NOT_ITEM = set("""هو هي اسم سلم صلي كان كانت شهد قد قيل قال دفن له به فيه لم ذلك ذكر بويع كني يكني وقع حمل حضر رجع نزل ولي سمع بعث هكذا زاد
هم هذا هذه عاش اهل صلب الناس روي حج استخلف راي حي وافق حسن ابي بكي بلغ وجه دخل كفي كل ملك لقب لقبه قبض اجلس نهب شهدت حضرت عمره ثمان عيسي_
قل عام كنت نعي قتل مات توفي ولد عليه خمسه التوامه الكتم اخوه ابنه ابوه اسمه مما بالله جعل ادخل ادرك كذا قليل فيها في بقي غيرهم غيره دعي نصب حمله درهم""".split()) | NUM
CLOSE = set("سمع بويع وبويع حج اختلف فوجه بين يطلبان قتله قتلهم استخلف واستخلف بعث يروي روي اوفد وفد ملك وملك قبض خلع كانت دعا قدم".split())
NAMES_W = set("وكيع وهب وهيب واصل واثله وائل وابصه ورقاء وحشي وضاح وبره واقد وليد واهب وقاص واسع ورد وردان والان وابسه وثيمه وهبان وزيره وبر وداعه".split())
NISBA_B = set("بصري بصريه بجلي بلخي بدري بزاز بكار بكر بشر".split())
MORE_NAMES = set("""الجمحي الصامت الشعبي الاعمش الزهري الراضي ابن ابوالجلد حفصه عائشه ميمونه مجاهد مهجع مسعر ركانه حويطب شماس عوذ معوذ وهب عوف
كهمس جنيد الاوزاعي الشافعي السدي ذو بقيه خصيف شبابه بندار عارم مسدد شباب دحيم سوار بهلول عليل مدرك مسدد بنان تكين عبدالله عبدالرحمن عبدالعزيز عبدالملك
عبدالصمد عبدالوهاب عبدالحميد عبدالجبار رقيه زينب صفيه مطين يموت حبان فياض السجاد الجريري نصار موهب مؤمل مومل طاهر عصام خشيش اخطل اشهل قريش هند
ابو ام الزبيدي وثقيف ثقيف عماره عائذ المقداد الحصين رفاعه السائب النفيلي ثوبان حجاج الحجاج وركانه عاقل عون قثما قثم طاوس كعب ايوب مطر منصور""".split())
AUTHOR = "محمد بن عبد الله بن أحمد بن سليمان بن زبر الربعي"  # his own birth, "فيها ولدت"
FATHER = "عبد الله بن أحمد بن سليمان بن زبر الربعي"  # "توفي أبي"
# al-Husayn's kin at Karbala: the father stands in the words before the list
KILLERS = {("قتل", "المنصور"): 1, ("قتل", "المامون"): 1, ("قتل", "الواثق"): 1, ("قتل", "بسر"): 4}  # "قتل الواثق أحمد بن نصر": who killed, then who died
KIN = [("عم ابي اخو جدي", " "), ("من اخوته لابيه", " بن علي بن أبي طالب"), ("من ولد اخيه الحسن", " بن الحسن بن علي"), ("من ولد اخيه العباس", ""), ("من ولد عبد الله بن جعفر", " بن عبد الله بن جعفر"),
       ("من ولد عقيل", " بن عقيل"), ("معه من ولده", " بن الحسين بن علي")]


class Tok:
    __slots__ = ("raw", "w", "p", "page")

    def __init__(self, raw: str, p: bool, page: tuple[int, int]):
        self.raw, self.p, self.page = raw, p, page
        w = re.sub(r"[^ء-ي]", "", raw)
        if w == "علية":  # the mother of Ismaʿil b. ʿUlayya, not عليه
            w = "عليةة"
        self.w = "بنت" if w in ("ابنة", "إبنة") else re.sub("^ابناء$", "ابنا", fold(w))
        if w in ("ابني", "إبنا", "أبنا", "أبناء", "إبني"):
            self.w = "ابنا"


def tokens(lines: list[tuple[str, tuple[int, int]]]) -> list[Tok]:
    out: list[Tok] = []
    hold = ""
    for line, page in lines:
        p = not line.startswith("~~")
        for k, part in enumerate(re.split(r"PageV(\d+)P(\d+)", line)[0::3]):
            pg = page if k == 0 else (page[0], page[1] + k)
            for raw in re.sub(r"(?<=\s)و (?=[ء-ي])", "و_", " " + clean(re.sub(r"^(?:#|~~)\s*", "", part) if k == 0 else part)).split():
                raw = raw.replace("_", " ")
                if not re.search(r"[ء-ي]", raw):  # a loose bracket belongs to its word
                    if raw in "([" or not out:
                        hold += raw + " "
                    else:
                        out[-1].raw += " " + raw
                    continue
                out.append(Tok(hold + raw, p, pg))
                hold, p = "", False
    return out


def name_words() -> set[str]:
    """How names open, from the sister works already split."""
    c: Counter = Counter()
    for work in ("kashif", "jarh", "isaba", "tarikhislam", "baghdad", "khalifa"):
        for l in (D / "works" / f"{work}.jsonl").read_text(encoding="utf-8").splitlines():
            n = fold(json.loads(l)["name"]).split()
            if len(n) > 1:
                c[n[0]] += 1
    return {w for w, k in c.items() if k >= 2 and len(w) > 2 and not w.startswith("و")} - NOT_ITEM - NUM - DIE - BORN - TIME - {"رضي"} | MORE_NAMES


class Year:
    def __init__(self, toks: list[Tok], names: set[str]):
        self.t, self.names, self.n = toks, names, len(toks)
        self.w = [x.w for x in toks]
        self.seen: set[tuple[str, ...]] = set()  # openings of the names met so far
        self.whole: set[int] = set()  # "مات أبي": the word stands alone, it needs no next one

    def at(self, i: int) -> str:
        return self.w[i] if 0 <= i < self.n else ""

    def joins(self, i: int) -> bool:
        """A word that needs the next one: بن, أبو, عبد. "عبيد" only before الله."""
        w = self.at(i)
        return w in JOIN and i not in self.whole and self.at(i + 1) not in ("في", "وهو") and not (w == "عبيد" and self.at(i + 1) not in ("الله", "اله"))

    def known(self, i: int) -> bool:
        if self.at(i + 1) == "يكني" and self.at(i - 1)[:2] == "ال" and any(k[0] == self.w[i] for k in self.seen):
            return True  # "هشام بن حسان وأشعث بن عبد الملك الحمراني هشام يكنى أبا عبد الله"
        return any(tuple(self.w[i: i + len(k)]) == k for k in self.seen)

    def verb(self, i: int) -> str | None:
        w, prev = self.at(i), self.at(i - 1)
        core = w[1:] if w[:1] == "و" and w[1:] in DIE | BORN else w
        if w in ("مات", "ماتت") and prev == "من" and self.at(i - 2) == "اول":
            return "D"
        if w == "جنازه" or w == "علي" and prev == "صليت" and self.at(i + 1) != "جنازه" or w in ("نعي", "انكرنا"):
            return "D"  # "شهدت جنازة X", "صليت على X", "نعي إلينا X", "أنكرنا عفان … ومات بعد ذلك"
        if core not in DIE | BORN or prev in {"من", "ومن", "عن", "عام", "قبل", "بعد", "موت", "له", "متي", "ليله", "بن", "ابو", "الذي", "يوم"}:
            return None
        if core == "قتل" and self.at(i + 1) == "قاتل":
            return None
        return "B" if core in BORN else "D"

    def opens_name(self, i: int, direct: bool = False) -> bool:
        w, nxt = self.at(i), self.at(i + 1)
        if not w or w in NUM:
            return False
        if w == "شهر" and nxt == "بن":
            return True
        if w in ("ابن", "ابو", "ابي", "ابا", "ام", "بو"):
            return nxt not in NUM and not (w == "ابن" and nxt[:1] == "و" and nxt[1:] in NUM) and nxt not in ("سنه", "في", "وهو")
        if w in self.names or w in NAMES_W or w in ("امير", "رسول"):
            return True
        if nxt in ("بن", "ابن", "بنت") and w not in STOP and w not in TIME and w[0] != "و":
            return True
        if direct:  # straight after the verb: anything that is not a word of place, time or manner
            return w not in STOP | TIME | SAID | FILL and w[0] not in "وفب" and not re.match(r"ل(?!يث)", w)
        return False

    def name_end(self, s: int) -> int:
        j = s + 1
        if self.at(s) == "امير" and self.at(s + 1) == "المؤمنين":
            j = s + 3
        while j < self.n:
            w, prev = self.w[j], self.w[j - 1]
            if j > s + 1 and prev not in JOIN and (self.known(j) and w != "ابو" and ("بن" in self.w[s:j] or w == "ابن") or self.at(j + 1) == "بن" and w in self.names and w != "ابن"
                                                   and "بن" in self.w[s:j] and self.w[j - 2] not in ("ابي", "ابو")):
                break  # the next sentence opens with a name: "وأبو مسعود عقبة بن عمرو حسان بن ثابت يكنى"
            if self.joins(j - 1) and w not in ("سنه",) and not (prev in ("ابن", "بن") and w in NUM):
                j += 1
                continue
            if w == "علي" and self.at(j + 1) == "بن" and "علي" in self.t[j].raw and not self.t[j].p:  # "أبو الحسن علي بن محمد", not على
                j += 1
                continue
            if self.t[j].p or w in STOP or w in SAID or w in MONTH or w in NUM or self.verb(j) or w[0] == "و" and w not in NAMES_W:
                break
            if w == "ابن" and self.at(j + 1) in NUM or w == "بسر" and self.at(j + 1) == "من":
                break
            if w[0] == "ب" and w not in NISBA_B and w not in ("بن", "بنت") and w not in self.names or w[:2] == "بم" or w in ("بمكه", "ببغداد", "ببغداذ", "ببلخ"):
                break
            if re.match(r"(?:لل|لا|لثلا|لار|لخم|لست|لسب|لثم|لتس|لعش|لهلا|لنصف|لما|لو|لم|فما|فا|فو|فد|فص|فق)", w) and w not in self.names:
                break
            if w in OPEN:
                break
            j += 1
        while j - 1 > s and self.joins(j - 1):  # "أمه", a cut بن
            j -= 1
        return j

    def item(self, i: int) -> bool:
        """`و` + a name: the list goes on."""
        w, prev, nxt = self.at(i), self.at(i - 1), self.at(i + 1)
        x = w[1:]
        if w[:1] != "و" or len(x) < 2 or w in NAMES_W or self.joins(i - 1) or prev == "عليه" or x in NOT_ITEM - {"ابي", "حسن", "عمر"}:
            return False
        if self.at(i + 1 + (x == "عبد")) in ("يكني", "هو"):  # "… وعتبة يكنى أبا عبد الله" is still about him
            return False
        if x == "ابو" and "اسمه" in self.w[i + 2: i + 4]:  # "أيوب بن أبي تميمة وأبو تميمة اسمه كيسان"
            return False
        if nxt == fold("يومئذ"):  # "والأعمش يومئذ ابن خمس سنين"
            return False
        if x in ("ابن", "ابو", "ام"):
            return nxt not in NUM and not (nxt[:1] == "و" and nxt[1:] in NUM)
        if x == "جدي":
            return nxt in self.names
        if x == "ابي":
            return nxt in self.names or nxt in ("بن",)
        return x in self.names or x in NAMES_W or nxt in ("بن", "ابن", "بنت") and x not in STOP

    def opens(self, i: int) -> bool:
        w = self.at(i)
        if w in ("اسم", "واسم") and self.at(i + 1) == "ابي" and any(k[:2] == ("ابو", self.at(i + 2)) for k in self.seen):
            return True  # "اسم أبي عبس عبد الرحمن بن جبر"
        if w in OPEN:
            return not (w in ("قال", "وقال") and self.joins(i - 1) or w == "ذكر" and self.at(i - 1) == "في"
                        or self.at(i + 1) in ("رسول", "النبي", "انما") or w in ("وقيل", "يقال") and self.at(i + 1) in ("له", "لها"))
        if w == "وقد" and self.at(i + 1) == "قيل" and self.at(i + 2) == "ان" or w == "اول" and self.at(i + 1) == "دينار":
            return True
        if w == "فيها":
            return self.verb(i + 1) is not None and self.at(i + 2)[:1] != "و" and self.verb(i + 2) is None and self.at(i + 2) != ""
        if w in ("وفي", "في") and self.at(i + 1) in ("هذه", "هذا") and (w == "وفي" or self.verb(i + 3)):
            return True
        if w in ("وفي", "ففي"):
            for j in range(i + 1, min(i + 16, self.n)):
                if self.verb(j):
                    return True
                if self.w[j] not in TIME:
                    return False
        return False

    def pure(self, a: int, b: int) -> bool:
        """Only a chain, an authority or a date so far: the sentence is still to come."""
        if a == b or self.w[a] in TELL | {"ح"}:
            return True
        if self.w[a] in ("قال", "وقال", "ذكر", "وذكر") and b - a < 12:  # "قال أبو يعقوب الأذرعي توفي"
            j = a + 1
            while j < b and self.w[j] in ("لي", "لنا", "قال", "ذلك"):
                j += 1
            while j < b and self.opens_name(j if self.w[j][0] != "و" else j, True) or j < b and self.item(j):
                k = j = min(next((j + len(s) for s in SPEAKERS if self.w[j: j + len(s)] == s and self.at(j + len(s)) != "بن"), 0) or self.name_end(j), b)
                while j < b and self.w[j] in ("لنا", "ان", "عن", "قال"):
                    j += 1
                if j == k and not self.item(j):
                    break
            if all(x in TIME or x == "ان" for x in self.w[j:b]):
                return True
        k = [j for j in range(a, b) if self.w[j] in TELL]
        return all(x in SPEAK or x in TIME for x in self.w[a: k[0] if k else b])

    def body(self, a: int, b: int) -> int:
        """First token after the chain and the authorities."""
        for j in range(b - 1, a - 1, -1):
            if self.w[j] in SAID or self.w[j] in ("ذكر", "وذكر", "وقيل", "زاد"):
                a = j + 1
                if self.w[j] in ("يقول", "ان", "انه", "وان", "يقولان"):
                    return a
                break
        if "رايت" in self.w[a:b] and "كتاب" in self.w[a:b]:  # "قال ابن منيع رأيت في كتاب محمد بن سعد"
            a = self.w.index("كتاب", a) + 1
        first = True
        while a < b:
            w = self.w[a]
            for s in SPEAKERS:
                got = self.w[a: a + len(s)]
                if got == s and first or got and not first and got[0] == "و" + s[0] and got[1:] == s[1:]:
                    if self.at(a + len(s)) == "بن":
                        continue
                    a += len(s)
                    break
            else:
                break
            first = False
        while a < b and self.w[a] in TIME:
            a += 1
        return a


def teller(y: Year, a: int, i: int) -> tuple[int, int] | None:
    """Who speaks in "سمعت X يقول ولدت", "حدثني X قال مات أبي"."""
    for j in range(i - 1, a - 1, -1):
        k = j + 1 + (y.at(j + 1) in ("لي", "لنا"))
        if y.w[j] in TELL | {"قال", "عن", "علينا"} and k < i and y.w[k] != "املي" and y.opens_name(k, True):
            return k, y.name_end(k)
    return None


def cut(y: Year) -> list[dict]:
    """The pieces of one year; a piece with `name` speaks of that person."""
    pieces: list[dict] = []
    cur: dict = {"a": 0, "kind": None, "name": None, "open": False, "stmt": 0, "kin": ""}

    def new(i: int, **kw) -> dict:
        nonlocal cur
        cur["b"] = i
        if cur["b"] > cur["a"]:
            pieces.append(cur)
        cur = {"a": i, "kind": None, "name": None, "open": False, "stmt": i, "kin": ""}
        cur.update(kw)
        return cur

    def person(s: int, kind: str) -> int:
        e = y.name_end(s)
        cur.update(name=(s, e), kind=kind, open=True)
        k = next((j for j in range(s, e) if y.w[j] == "بن"), None)
        if k and k > s:  # up to the father's name
            f = k + 2 + (y.at(k + 1) in ("عبد", "ابي", "ام") or y.joins(k + 1))
            y.seen.add(tuple(y.w[s: f]))
        elif y.w[s] in ("ابن", "ابو") and e - s >= 2:
            y.seen.add(tuple(y.w[s: s + 2]) if y.w[s] == "ابن" else tuple(y.w[s:e]))
        return e

    def spread(b: int, i: int, kind: str) -> None:
        """"صدقة بن خالد وعمر بن عبد الواحد ولدوا سنة": the verb stands after its people."""
        stmt, j, first = cur["a"], b, True
        while j < i:
            if y.item(j) or y.opens_name(j, first):
                if not first:
                    new(j, stmt=stmt, listed=True, was=kind)
                cur["was"] = kind
                j = person_item(y, j, cur, person) if y.w[j][0] == "و" and y.w[j] not in NAMES_W else person(j, kind)
                first = False
            else:
                j += 1
                if first:
                    break
        cur["open"] = False

    lastkind, laststmt = None, 0

    i = 0
    while i < y.n:
        w = y.w[i]
        has = cur["name"] is not None or cur["kind"] is not None
        pure = not has and not (cur.get("comment") and y.t[i].p) and y.pure(cur["a"], i) \
            and not (y.t[i].p and y.w[cur["a"]: cur["a"] + 2] == ["قال", "ذلك"])
        lastkind = cur["kind"] or lastkind
        laststmt = cur["stmt"] if cur["kind"] else laststmt
        if i == 0 and y.opens_name(0) and w not in OPEN:  # a year that opens on a name, the verb after it or lost
            i = person(0, "D")
            continue
        if w in PLURAL and not has:
            b = y.body(cur["a"], i)
            if b < i:
                spread(b, i, PLURAL[w])
                i += 1
                continue
        if not has and (w == "فمات" or (w, y.at(i + 1)) in {("وتوفي", "بها"), ("ومات", "بالطريق")}):
            b = y.body(cur["a"], i)
            s = b if y.opens_name(b) else next((j + 1 for j in range(cur["a"], i) if y.w[j] in ("خرج", "حج")), 0) or next(
                (j for j in range(cur["a"], i) if y.w[j] in ("ابو", "ابن") and y.name_end(j) == i), -1)
            if s >= 0:
                person(s, "D")
            i += 1
            continue
        if w == "ومن" and y.at(i + 1) == "ولد" and lastkind:
            kin = next(((k, v) for k, v in KIN if " ".join(y.w[i: i + 8])[1:].startswith(k)), None)
            if kin:
                new(i, kin=kin[1])
                i = person(i + len(kin[0].split()), "D")
                continue
        if w == "وفيها" and y.verb(i + 1) is None and y.at(i + 1) in ("ابن", "ابو") and lastkind and (has or pure):
            new(i)
            i = person(i + 1, lastkind)
            continue
        if pure and lastkind and (y.w[max(cur["a"], i - 2): i] == ["ابو", "سليمان"] or w == "وجابن") and y.w[cur["a"]] == "قال" and y.item(i):  # "قال أبو سليمان وعثمان بن خرزاذ"
            cur["was"] = lastkind
            i = person_item(y, i, cur, person)
            continue
        if i > cur["a"] and y.t[i].p and not pure and not y.joins(i - 1):
            bare = w[0] == "و" and w not in NAMES_W and y.t[i].page[0] == 2 and not y.verb(i) and not y.opens(i) and w[1:] not in NOT_ITEM
            if (y.item(i) or bare) and lastkind:
                new(i, stmt=laststmt, kin=cur["kin"], kind=None, listed=True, was=lastkind)
                i = person_item(y, i, cur, person)
                continue
            if has and (w in STOP - OPEN - TIME - SAID - {"اول", "مات", "هو", "اصابه"} and not y.verb(i)):
                i += 1
                continue
            if not (has and w[0] == "و" and not y.verb(i) and not y.opens(i) and w[1:] in NOT_ITEM - {"لد", "اسم"}):
                new(i)
                has, pure = False, True
        elif i > cur["a"] and not pure and y.opens(i):
            new(i)
            has, pure = False, True
        kind = y.verb(i)
        if kind:
            s = i + 1
            s += KILLERS.get((w, y.at(s)), 0) if y.at(s + 1) not in ("بالله",) else 0
            core = w.lstrip("و") if w not in ("ولد", "ولدت", "ولدنا") else w
            me = core in ("ولدت", "ولدنا", "لدت", "مولدي") and not y.opens_name(s, False)
            dad = y.at(s) == "ابي" and not y.opens_name(s + 1) and y.at(s + 1) not in ("بن", "ابن")
            if y.at(s) == "ابي" and y.at(s + 1) in y.names and y.at(s + 1) != "ابن" and any(x in TELL for x in y.w[cur["a"]: i]) and y.at(i - 1) == "قال":
                s += 1  # "قال مات أبي شعيب"
            if not has and y.at(s)[:1] == "و" and y.at(s) not in NAMES_W and y.item(s) and y.at(i - 1) in TIME:  # "وفيها مات ومصعب بن سعد"
                i = person(s, kind)
                continue
            if y.at(i - 1) == "انه" and not has:  # "قال أبو الميمون بن راشد أنه ولد فيها", "عن جده خبيب بن عبد الله أنه مات"
                j = next((j for j in range(i - 2, cur["a"] - 1, -1) if y.w[j - 1] in TELL | {"قال", "عن", "جده", "ولد"} and y.opens_name(j)), None)
                if j and y.name_end(j) == i - 1 and y.w[j: i - 1] not in SPEAKERS:
                    person(j, kind)
                    i += 1
                    continue
            if me and y.at(s) == "قبل":  # "ولدت قبل الفيل": an age, not a birth of this year
                who = teller(y, cur["a"], i)
                cur.update(comment=True, about=who)
                i += 1
                continue
            if me or dad:
                if has:
                    new(i)
                who = teller(y, cur["a"], i) if any(x in TELL | {"قال"} for x in y.w[cur["a"]: i]) else None
                if who and me:
                    cur.update(name=who, kind=kind)
                elif who:
                    k = next((k for k in range(*who) if y.w[k] in ("بن", "بنت")), None)
                    cur.update(name=(k + 1, who[1]) if k else None, kind=kind, open=True)
                elif y.at(i - 1) in ("فيها", "وفيها") or dad:
                    cur.update(name=None, kind=kind, fixed=AUTHOR if me else FATHER)
                if dad:
                    y.whole.add(s)
                i += 2 if dad else 1
                continue
            if core == "ولدت" and "ابنها" in y.w[s: s + 6]:
                s = y.w.index("ابنها", s) + 1
            far = s
            if not y.opens_name(s, True) or y.at(s) in ("اخوه", "ابنه", "خيار") or w == "نعي" or y.at(i - 1) == "من":
                dated = False
                kin = ""
                rest = " ".join(y.w[s: s + 8])
                for k, v in KIN:
                    if k in rest and rest.index(k) < 6:
                        far, kin = s + len(rest[: rest.index(k)].split()) + len(k.split()), v
                        break
                if y.at(s) == "خيار":  # "مات خيار الأرض جميعا في سنة واحدة مالك وحماد"
                    far = y.w.index("واحده", s) + 1
                    kin = " "
                if w == "نعي":
                    far = next(j for j in range(s, y.n) if y.w[j] in ("للمسلمين", "الينا")) + 1
                    kin = " "
                if y.at(i - 1) == "من":  # "أول من مات من المسلمين … صاحب منزل رسول الله … أبو قيس"
                    far = next((j for j in range(s, y.n) if y.w[j] == "ابو"), far)
                    kin = " "
                while not kin and far < y.n and (y.w[far] in FILL or re.match(r"ب(?!ن$|نت$)", y.w[far]) and y.w[far] not in y.names or y.at(far - 1) in ("مع", "يوم")) and not (y.t[far].p and far > s and (dated or has)):
                    dated |= y.w[far] == "سنه"
                    far += 1
                cur_kin = kin
                if not (far < y.n and y.opens_name(far)) or y.t[far].p and (dated or has) or has and dated:
                    far = -1
            else:
                cur_kin = ""
            before = -1
            if not has and far != s:
                b = y.body(cur["a"], i)
                if b < i and (y.opens_name(b) or y.item(b)):
                    before = b
            if far == s or far > 0 and before < 0:
                if has or not pure:
                    new(i)
                cur["kin"] = cur_kin.rstrip()
                i = person(far, kind)
                continue
            if before >= 0:
                person(before, kind)
            elif not has and y.at(i - 1) == "وفيها" and y.w[cur["a"]] in TELL and teller(y, cur["a"], i - 1):
                cur.update(name=teller(y, cur["a"], i - 1), kind=kind)  # "حدثنا أحمد بن عمران الأخنسي سنة ثمان وعشرين ومائتين وفيها مات"
            elif not has:
                cur["comment"] = True
            i += 1
            continue
        if has:
            if w in CLOSE:
                cur["open"] = False
            if i > cur["name"][1] - 1 if cur["name"] else False:
                fresh = (y.at(i + 1) == "بن" or w == "عبد" and y.at(i + 2) == "بن") and w in y.names and (y.at(i - 1) in NUM | MONTH | {"سنه"} or y.at(i - 1)[1:] in NUM or y.w[i - 2: i] == ["وبه", "يكني"])
                if (fresh or y.known(i)) and y.at(i - 1) not in JOIN | {"علي", "ان", "عليه", "من", "الي", "عن", "وهو", "هو"} and w[0] != "و":
                    new(i)
                    continue
                if y.item(i) and (cur["open"] or cur["name"] and (y.at(i - 1) in {"الاول", "الاخر"} or y.verb(y.name_end(i)) or y.at(y.name_end(i)) == "يكني")):
                    new(i, stmt=cur["stmt"], kin=cur["kin"], listed=True, was=cur["kind"])
                    i = person_item(y, i, cur, person)
                    continue
        elif not pure and not any(x in PLURAL for x in y.w[i: i + 8]) and (y.known(i) or y.at(i + 1) == "بن" and w in y.names and y.at(i - 1)[1:] in NUM) and i > cur["a"] and y.at(i - 1) not in JOIN | {"علي", "ان", "من", "عن", "وهو", "هو", "قال"} \
                and y.body(cur["a"], i + 1) != i and w[0] != "و":
            new(i)
        i += 1
    cur["b"] = y.n
    if y.n:
        pieces.append(cur)
    return pieces


def person_item(y: Year, i: int, cur: dict, person) -> int:
    """The name of a list item stands on a word with `و` before it."""
    whole = y.w[i]
    y.w[i] = whole.lstrip("و") if whole[:2] == "وو" and whole[1:] not in NAMES_W else whole[1:]
    e = person(i, cur["was"])
    y.w[i] = whole
    cur["cutw"] = True
    return e


def key(name: str) -> list[str]:
    n = fold(re.sub(r"[()\[\]]", " ", name))
    n = re.sub(r"\b(عبد|عبيد) ?(?=ال)", r"\1", n).replace("ابي ", "ابو ").replace("ابا ", "ابو ")
    return ["بن" if w == "ابن" else w for w in n.split()]


def same(a: list[str], b: list[str]) -> int:
    """0 different, 1 the same if nobody else fits (one word only), 2 the same."""
    s, l = sorted((a, b), key=len)
    if not s:
        return 0
    for k in range(len(l) - len(s) + 1):
        if l[k: k + len(s)] != s:
            continue
        if k and l[k - 1] in ("بن", "ابو", "ام", "بنت", "ابنه", "مولي"):
            continue
        if s[0] == "بن":
            return 1 if "بن" not in l[:k] else 0
        if "بن" in l[:k] and not s[0].startswith("ال") and s[0] != "ابو":
            continue
        return 1 if len(s) == 1 or s[0] == "ابو" and len(s) == 2 else 2
    return 0


def other_man(r: dict, nm: str) -> bool:
    """"مات إبراهيم … وهو إبراهيم بن يزيد" is not the "إبراهيم بن عبد الرحمن" that follows."""
    k, n = key(r["name"]), key(nm)
    if len(k) != 1 or n[:1] != k or n[1:2] != ["بن"]:
        return False
    m = re.search(rf"\bو?هو {k[0]} بن (.+)", " ".join(key(" ".join(r["parts"]))))
    return bool(m) and m.group(1).split()[0] != n[2]


def text(y: Year, a: int, b: int) -> str:
    return clean(" ".join(t.raw for t in y.t[a:b]))


def tidy(n: str) -> str:
    n = re.sub(r"\s+", " ", re.sub(r"[()\[\]،.]", " ", n)).strip()
    if n[:1] == "و" and fold(n.split()[0]) not in NAMES_W | {"والدتي"}:
        n = n[1:]
    n = re.sub(r"^(?:أمير المؤمنين|أخي|جدي|أخوه|ابنه)\s", "", n)
    return re.sub(r"^(?:أبا|أبي|بو|أو)\s(?!بن\s)", "أبو ", n)


def stated(y: Year, a: int, b: int, head: int) -> tuple[int | None, bool, str]:
    """The first year in figures of speech after `a`, its century from the heading."""
    for i in range(a, b):
        if y.w[i] == "سنه" and y.at(i - 1) not in NUM and y.at(i - 1) not in {"و" + n for n in NUM}:
            k = i + 1
            while k < b and (y.w[k] in NUM or y.w[k][:1] == "و" and y.w[k][1:] in NUM):
                k += 1
            v, approx = parse_number(" ".join(y.w[i + 1: k])) if k > i + 1 and y.w[i + 1] != "واحده" else (None, False)
            if v and v < 10 < head:  # "سنة أربع" under 84
                return (head if head % 10 == v else None), approx, text(y, i + 1, k)
            if v:
                if v < 100 and head > 99:
                    v += min((c for c in (0, 100, 200, 300)), key=lambda c: abs(c + v - head))
                return v, approx, text(y, i + 1, k)
    return None, False, ""


def read() -> list[tuple[int, str, list]]:
    """(year, heading, lines) of every year; a heading may run on into the text."""
    src = next(SRC.glob("0379IbnZabr*"))
    years: list = []
    page = (1, 0)
    for line in src.read_text(encoding="utf-8").splitlines():
        here = (page[0], page[1] + 1)
        m = re.match(r"^### \|+\s*(سنة\s.*)$", line)
        if m:
            ws = re.sub(r"ms\d+", " ", re.sub(r"PageV\d+P\d+", " ", m.group(1))).split()
            k = 1
            while k < len(ws) and (fold(ws[k]) in NUM or fold(ws[k])[:1] == "و" and fold(ws[k])[1:] in NUM):
                k += 1
            v = parse_number(" ".join(ws[1:k]))[0] or 0
            prev = years[-1][0] if years else 0
            if v != prev + 1 and "وتسع وعشرين" not in line:  # "سنة ثلاث وعشرين" with the hundred on the next line, "خمسين وستين ومائتين"
                print(f"  heading {' '.join(ws[:k])!r} read {v}, taken as {prev + 1}")
                v = prev + 1
            elif "وتسع وعشرين" in line:
                v = 29
            years.append((v, " ".join(ws[:k]), []))
            rest = re.sub(r"ms\d+\s*", "", m.group(1)).split(None, k)
            if len(rest) > k:
                years[-1][2].append(("# " + rest[k], here))
        elif line.startswith("### "):
            pass
        elif years and line.strip():
            if not years[-1][2]:  # the hundred the heading lacks
                line = re.sub(r"^# ومائة\s+", "# ", line)
            years[-1][2].append((line, here))
        for v, p in re.findall(r"PageV(\d+)P(\d+)", line):
            page = (int(v), int(p))
    return years


FULL = re.compile(r"(?:^|\s)(?:و?هو|و?اسمه)\s")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    names = name_words()
    out: list[dict] = []
    stats: Counter = Counter()
    lost: list[str] = []
    total = 0
    for head, title, lines in read():
        y = Year(tokens(lines), names)
        total += len(text(y, 0, y.n))
        recs: list[dict] = []
        last: dict | None = None
        seq = cut(y)
        for pc in seq:
            a, b = pc["a"], pc["b"]
            body = text(y, a, b)
            nm = pc.get("fixed") or ""
            if pc["name"]:
                s, e = pc["name"]
                nm = tidy(text(y, s, e))
                if pc.get("cutw") and s == a:
                    nm = tidy(re.sub(r"^و", "", re.sub(r"^[(\[\s]+", "", text(y, s, e))))
                if y.at(e) in ("صاحب", "كاتب") and len(key(nm)) <= 2 + ("ابو عبد" in fold(nm)) and " بن " not in nm:  # "أبو عبد الله صاحب الخليل": nothing else names him
                    nm += " " + text(y, e, e + 2)
                if pc["kin"] and " بن " not in nm:
                    nm += pc["kin"]
            if pc["kind"] and nm and nm not in ("والدتي", "أخي"):
                v, approx, words = stated(y, a, b, head)
                rec = {"name": nm, "kind": pc["kind"], "parts": [body], "page": y.t[a].page, "stmts": {pc["stmt"]}, "a": a,
                       "year": v or head, "approx": approx, "words": words or title.replace("سنة ", "", 1), "stated": bool(v),
                       "listed": pc.get("listed", False), "stmt": pc["stmt"], "end": b}
                # "عمرو وأبان وخالد أبناء سعيد بن العاص": the father closes the list
                e = pc["name"][1] if pc["name"] else a
                if y.at(e) in ("ابنا", "بنو") and y.opens_name(e + 1, True):
                    dad = " بن " + text(y, e + 1, y.name_end(e + 1))
                    for r in [rec] + recs[::-1]:
                        if r["stmt"] != pc["stmt"] or " بن " in r["name"]:
                            break
                        r["name"] += dad
                hit = [(same(key(r["name"]), key(nm)), r) for r in recs
                       if r["kind"] == rec["kind"] and (pc["stmt"] not in r["stmts"] or key(r["name"]) == key(nm) and " بن " in nm) and (r["year"] == rec["year"] or not v)]
                two = [r for g, r in hit if g == 2]
                one = [r for g, r in hit if g == 1 and not other_man(r, nm)]
                got = two[0] if two else one[0] if len(one) == 1 else None
                if got:
                    got["parts"].append(body)
                    got["stmts"].add(pc["stmt"])
                    if len(key(nm)) > len(key(got["name"])):
                        got["name"] = nm
                    last = got
                else:
                    recs.append(rec)
                    last = rec
                continue
            # no birth or death of its own: a remark on somebody already named?
            c = y.body(a, b)
            if y.at(c) in ("اسم", "واسم"):
                c += 1
                e = c + 2 if y.at(c) in ("ابي", "ابو") else c + 1
            else:
                e = y.name_end(c) if c < b else c
            who = None
            if pc.get("about"):
                c, e = pc["about"]
            if c < b and y.opens_name(c) and not nm:
                k = key(tidy(text(y, c, e)))
                hit = [(same(key(r["name"]), k), r) for r in recs]
                two = [r for g, r in hit if g == 2] or [r for g, r in hit if g == 1]
                who = two[-1] if two else None
            elif last and not nm and (pc.get("comment") and y.w[a] not in ("فيها", "وفيها") or y.at(c) in {"اختلاف", "مختلف", "اخطا", "وكان", "كان", "والاول", "ذلك", "هو", "وهو", "اسمه", "واسمه", "يكني", "ويكني", "وفيه", "وهذا", "وهذه", "فيه", "مات", "وصلي"}
                                      or y.at(a) in {"وهكذا", "هكذا", "وكذا"}):
                who = last if y.at(c) != "وفيها" else None
            if who:
                who["parts"].append(body)
                stats["remarks joined"] += 1
                last = who
            else:
                lost.append(f"{head}: {body}")
        if "وغيرها" in fold(lines[0][0]) if lines else False:  # 338 "and others": the later years stand only in the sentences
            now = None
            for k, r in enumerate(recs):
                mate = next((x for x in recs[k:] if x["stmt"] == r["stmt"] and x["stated"]), None)
                now = (mate["year"], mate["words"]) if mate else now
                if now:
                    r["year"], r["words"] = now
        for r in recs:
            r["head"], r["title"] = head, title
            # "واسم أبي مرثد كناز بن الحصين"
            for part in r["parts"][1:]:
                m = re.match(r"و?اسم أبي (\S+) (?:ال\S+ )*((?:عبد |عبيد )?\S+(?: بن (?:أبي |عبد )?\S+)*)", part)
                if m and " بن " not in r["name"] and r["name"].startswith("أبو " + m.group(1)):
                    r["known_as"], r["name"] = r["name"], f"{r['name']} {m.group(2)}"
            # "مات خالد … هو خالد بن مهران أبو المنازل": the full name follows
            if " بن " not in r["name"] and not r["name"].startswith("ابن ") or len(r["name"].split()) < 3:
                for part in r["parts"]:
                    yy = Year(tokens([("# " + part, (1, 1))]), names)
                    at = next((i for i, w in enumerate(yy.w) if w in ("هو", "وهو", "اسمه", "واسمه") and yy.opens_name(i + 1) and yy.at(i + 2) not in NUM), None)
                    if at is None or "ابي" == yy.at(at - 1) or yy.at(at + 1) in ("ابن", "رجل"):
                        continue
                    full = tidy(text(yy, at + 1, yy.name_end(at + 1)))
                    if not full or fold(full) == fold(r["name"]):
                        continue
                    if same(key(r["name"]), key(full)) or fold(r["name"]).split()[0] == fold(full).split()[0] != "ابو":
                        r["known_as"], r["name"] = r["name"], full
                    elif (len(full.split()) > 1 or r["name"].startswith("أبو")) and not (r["name"].startswith("أبو") and full.startswith("أبو")) \
                            and (len(r["name"].split()) == 1 or r["name"].startswith(("أبو", "ال"))):
                        r["known_as"], r["name"] = r["name"], f"{r['name']} {full}"
                    break
            # the sentence, for a name inside a list
            r["said"] = text(y, r["stmt"], r["end"])
            r["lead"] = " ".join(text(y, r["stmt"], r["a"]).split()[:12]) if r["listed"] else None
        out += recs

    seen: Counter = Counter()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    covered = 0
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in out:
            vol, page = r["page"]
            base = f"{WORK}-v{vol:02d}-p{page}"
            seen[base] += 1
            body = "\n".join(r["parts"])
            covered += sum(len(p) for p in r["parts"])
            said = r["said"] if len(r["said"]) <= 160 else r["said"][:70].rsplit(" ", 1)[0] + " … " + r["parts"][0][:85]
            when = {"year": r["year"], "approx": r["approx"], "words": r["words"], "said": said}
            nz = NAZIL.search(body)
            rec = {"id": base + (f"-{seen[base]}" if seen[base] > 1 else ""), "work": WORK, "num": None, "vol": vol, "page": page,
                   "female": " مولى " not in r["name"] and bool(re.search(r"(?:^|\s)(?:بنت|ابنة|أم)\s", r["name"]) and not re.search(r"\sبن\s", r["name"].split(" بنت ")[0].split(" ابنة ")[0])
                                  or re.search(r"(?:ماتت|توفيت)\s+" + re.escape(r["name"].split()[0]), r["parts"][0])),
                   "sigla": [], "name": r["name"], "header": body.split("\n")[0][:300], "section": [r["title"]], "nazil": nz.group(1) if nz else None,
                   "deaths": [when] if r["kind"] == "D" else [], "births": [when] if r["kind"] == "B" else []}
            if r["kind"] == "D":
                rec["death_range"] = [r["year"], r["year"]]
            if r.get("known_as"):
                rec["known_as"] = r["known_as"]
            if r["lead"]:
                rec["lead"] = r["lead"]
            rec["chars"], rec["text"] = len(body), body
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
            stats["deaths" if r["kind"] == "D" else "births"] += 1
            stats["women"] += rec["female"]
            stats["year not the heading's"] += r["year"] != r["head"]
    print(f"{WORK} {len(out):,} records  " + "  ".join(f"{k} {v:,}" for k, v in stats.items()))
    print(f"  text in records {covered:,} of {total:,} characters under the years = {covered / total:.3f}")
    if "--lost" in sys.argv:
        print("\n".join(lost))
    if "--years" in sys.argv:
        print("\n".join(f"{r['head']} -> {r['year']}: {r['name']} | {r['parts'][0][:150]}" for r in out if r["year"] != r["head"]))


if __name__ == "__main__":
    main()
