# -*- coding: utf-8 -*-
"""
Split Ibn al-Athir's اللباب في تهذيب الأنساب (d. 630) into one record per
person — no model.

The book: al-Samʿani's al-Ansab cut down to a few lines a nisba, with the
author's own corrections ("قلت …") and the nisbas his source missed ("قلت فاته
…"). Under each nisba stands how it is spelled, what it comes from, and then the
men who bear it in running text, with no numbers and almost no punctuation.

How it is cut. The nisba headings (### $DIC_NIS$) are the only marks.
  - An entry is first cut into stretches: "قلت فاته الطريفي بفتح …" and "وفاته
    النسبة إلى …" open a new nisba or a new origin, "والثاني نسبة إلى …" a second
    origin, "قلت …" a remark by the author.
  - In each stretch names are read word by word, with the reader made for the
    sister book (ansab.py; copied here, so that each script serves its own
    print). The first man is the one after "منهم", "منها", "ينسب إليه", "جد
    أبي …" or the first whose name carries the nisba; a later one opens with a
    joined "و" (or "ومنهم", "وأما", "وابنه") while no list of teachers or students
    is running, and carries the nisba or is followed by how a life begins ("يروي
    عن", "سمع", "كان", "له صحبة" …).
  - "مالك ومتمم ابنا نويرة بن …" gives one record per brother, over the same text.
A record is one man: from his name to the next man's name, or to the end of the
stretch. A remark goes with the man before it only if it speaks of him.

Left out: spelling and origin of each nisba, remarks on the nisba itself, and
entries (tribes, sects, pointers) that name no bearer. Of the origin only the
town is kept, as nisba_place (null when it is a tribe, a forefather, a craft, or
not told apart).

Output: .rijal-sources/derived/works/lubab.jsonl. Beside the common
fields: nisba, nisba_place, added (true: a nisba or man al-Samʿani had missed).
section is [letter, chapter, nisba].

Known faults, by eye about 3 records in 100: a man with neither the nisba nor a
known verb behind his name stays in the text of the man before him, and now and
then a line on another place of the same name does too.

Usage:
    python -X utf8 tools/rijal/books/lubab.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated, fold  # noqa: E402
from split_works import D, NAZIL, SRC, first_words  # noqa: E402

FILE = "0630IbnAthirCizzDin.Lubab*"
OUT = D / "works" / "lubab.jsonl"
ALI = "عليّ"  # fold makes one word of the name علي and the preposition على; the print keeps them apart


# ---- reading names, as in ansab.py (a copy: that script serves its own book) ----

def W(s: str) -> set[str]:
    return set(fold(s).split())


BN = W("بن ابن بنت ابنة")
KUNYA = W("أبو أم")
KUNYA_OBL = W("أبي أبا")
SERVANT = W("عبد عبيد أمة")  # عبد الله, عبيد الله, أمة الله
OF_GOD = W("هبة سعد فتح نصر عون فضل سيف شمس نور عز ضياء شرف تاج جمال كمال مجد فخر زين ركن نظام صدر خير حمد فرج رزق خلف جار عطاء تقي ست ذو ذي عماد بهاء غياث عميد عتيق قوام أمين معين مؤيد ناصر محيي علم زعيم سديد")
SECOND = W("الله الدين الملك الإسلام الدولة النون القرنين الأئمة القضاة النساء الناس")
HONOUR = W("الإمام القاضي الشيخ الحافظ الأمير الأستاذ الفقيه السيد الأديب الحاكم الرئيس الوزير الزاهد الخطيب المقرئ الشريف الصاحب "
           "العميد الأجل الواعظ الصوفي الكاتب النقيب الحاجب الشهيد المفتي القاضيان الإمامان الأخوان شيخنا صاحبنا رفيقنا صديقنا أستاذنا "
           "شيخي أستاذي قرابتنا جدي عمي والدي مولانا الشاعر المؤذن السلطان الخليفة")
KIN = W("ابنه أخوه والده أبوه عمه جده حفيده ولده ابناه أخواه أخته ابنته سبطه خاله قرابته أخوهما أخوهم ابنها ابنهما أخوها قريبه نافلته ختنه أبوهما "
        "عمهما والدهما جدهما ولداه زوجته")
KIN2 = {("ابن", "اخيه"), ("ابن", "عمه"), ("ابن", "ابنه"), ("ابن", "اخته"), ("ابن", "بنته"), ("ابن", "ابنته"), ("ابنا", "اخيه"), ("ابن", "ابن")}
INTRO = W("منهم فمنهم ومنهم منها فمنها ومنها القدماء المتأخرين المتقدمين المتأخرون المشهور فالمشهور والمشهور المعروف والمعروف المنتسب والمنتسب "
          "أشهرهم أولهم فأما وأما أما وممن ولده أولاده النسب الانتساب الانتماء المحدثين التابعين الصحابة الأئمة العلماء الشعراء وفيهم فيهم")
# "بها" and the like introduce a man only after "المشهور", "اشتهر", "خرج" …
INTRO_BACK = W("بها به إليها إليه إليهم النسبة بالنسبة بالانتساب ولاء نسبا لقبا القرية البلدة المدينة القبيلة البطن الاسم اللقب الصنعة الحرفة "
               "الصفة الجملة ذلك جماعة هو وهو أيضا بهذا بهذه بذلك المحلة الناحية الموضع السكة العمل الجد وهم جميعا")
INTRO_VERB = re.compile(r"^[وف]?(?:ال)?(?:مشهور|مشهورون|معروف|معروفون|منتسب|منتسبون|منسوب|منسوبون|منتسبين|مشهورين|اشتهر|عرف|يعرف|نسب|ينسب|ينتسب|انتسب|خرج|"
                        r"اختص|مختص|متعارف|مسهور|لقب|يلقب|ملقب|قيل|يقال|عرفوا)$")
OBLIQUE = W("جد لجد أجداد لقب والد مثل اسم")
# after these a name is somebody quoted, or an ancestor
NOT_AFTER = re.compile(
    r"^[وف]?(?:قال|قالت|قاله|ذكر|ذكره|ذكرها|ذكرهم|ذكرته|انشد|انشدنا|انشدني|انشده|عن|عنه|عنها|عنهم|عنهما|حدثنا|حدثني|حدثناه|اخبرنا|اخبرني|انا|ثنا|نا|"
    r"سمع|سمعت|يقول|سئل|سالت|حكي|حكاه|روي|رواه|ضبطه|قيده|كتب|الي|بن|بنت|من|في|علي|مع|عند|بخط|كتاب|قول|اثني|وثقه|راي|"
    r"قتل|قتله|قتلته|ولد|مولي|ابن|اسمه|كنيته|انه|ان|لان|اياه|كان|بني|بنو|ال|بنت|يسمي|يعني|له|لي|لنا|ومات|مات|وتوفي|توفي|قريه|"
    r"شيخنا|عليه|منه|بلفظ|وهب|كلام|سماه|نقلت|رايت|ام|او|قبل|بعد|لما|حتي|زمن|ايام|صاحب|اصحاب|زوج|روايه|يسميه|قاضي|وجد|وجدت|صحب|لقيه|اجازه|هذا|فيه)$")
BIO = W("يروي يروى روى روي سمع كان كانت من حدث سكن قدم مات ماتت توفي توفيت ولد ولدت شاعر ذكره ذكرها شيخ إمام فقيه تابعي له أحد صاحب نزيل أصله "
        "شهد عداده نزيل ولي كتب تفقه رحل أدرك هو وهو وكان هي وهي كانت سمعت لقي روت تروي حدثت أدركته لقيته سمعته رأيته كتبت كتبنا قاضي أخو حافظ ثقة شاب "
        "عالم يعرف المعروف يقال يعد في أول أصبهاني بصري كوفي مصري مدني بغدادي قرأ درس أقام خرج ورد دخل وفد رأى رأيت صحب اسمه واسمه أحفظ فاضل "
        "أستاذ كاتب والد جد ابن صدوق متروك ضعيف نزل أسلم قتل حليف مولى أمير يحدث كنيته يكنى فإنه فهو فكان وكانت عرف نسب ينسب وله الذي المتوفى "
        "منها أيضا منسوب المقيم كرامي نسيب روايه راوية رواية ممن أسند يفتي تولى صنف أملى سافر جاور عمر انتقل كتبنا أديب محدث غير أمه نسبة")
STRONG = W("يروي يروى تروي يحدث")
CROWD = W("وغيره وغيرهم وغيرهما وغيرها وجماعة وطبقتهم وطبقته وطبقتهما سواهم آخرون وآخرون آخرين وخلق وطائفة وغيرهن سواهما")
# words that open a list of names: teachers, students, sources
OPENERS = W("عن عنه عنها عنهم عنهما عني لنا منه منها سمع سمعت أبا حدثنا أخبرنا أنا ثنا قال قاله ذكره وروى روى وسمع أدرك لقي بين مثل مع على صحب حدث منهم حدثني "
            "أنشدني حكى رأى قالا جالس شيوخه صاحب وثقه أصحاب كتب كاتب ابنه وابنه")
TOLERATED = W("ببغداد بمكة بمصر بمرو بنيسابور بأصبهان بهراة بدمشق ببلخ ببخارى بالكوفة بالبصرة الحافظان الإمام القاضي الشيخ لنا جماعة أهل ابنه ابنا مثل "
              "الحافظ أيضا أبيه وعن عن وأبيه جده أخيه عمه شيوخ والقاضي والإمام كتاب من البصرة الكوفة بن")
STOP_AL = W("الذي التي الذين الان المذكور المذكورة اليوم السابق الحديث الله الى الا المعروف المعروفة الملقب المشهور المتوفى الموصل المنسوب الف الفاء الراء الميم "
            "المعروفون المنتسب المقدم النسبة الاول الثاني الثالث الكثير الناس الثقات المكنى الترجمة الفوائد الدين إليه إليها إليهم")
NOT_ISM = W("قال كان روى ذكر حدث وكان عن سمع من في إلى أن إن ثم أو لا ما قيل يقال هو هي هذا هذه ابن بن بنت بني بنو آل مات توفي ولد هم مولى حدثنا أخبرنا أنا "
            "حكى سئل منهم منها قتل مع عند رأى كتب اسم اسمه جماعة غيره يعرف المعروف بعض كل رضي الله أبي أبو أبا أم وقال وروى وهو عنه منه له "
            "فيه قد لم مثل بعد قبل يروي أخو أخوه ابنه والد جد جده عم خال نسبة صاحب ختن زوج سبط والد رفيق قرابة حفيد أخت أستاذ لقب سنة شهر يوم أهل بها به بين كذلك قرأت سمعت رأيت كتبت غيرهم ولاه يكنى أحدهما الآخر")
FEMALE = W("فاطمة عائشة زينب خديجة مريم أسماء كريمة ستيك حفصة رابعة صفية هند سكينة ضوء عاتكة أمة لبابة جويرية ميمونة سلمى بنت مؤنسة معاذة نفيسة شهدة خولة أم حليمة عمرة نسيبة")


class Tok:
    __slots__ = ("w", "f", "page", "para", "verse")

    def __init__(self, w: str, page: tuple[int, int], para: bool, verse: bool):
        self.w, self.f, self.page, self.para, self.verse = w, fold(w), page, para, verse
        if w in ("على", "وعلى", "فعلى"):  # the preposition; fold would make it the name علي
            self.f = w


def learn_isms(entries: list[dict], first: set[str]) -> set[str]:
    """Words that are names: those that stand between two بن in this book."""
    c: Counter = Counter()
    for e in entries:
        f = [t.f for t in e["toks"]]
        for a, b, d in zip(f, f[1:], f[2:]):
            if a in BN and d in BN:
                c[b] += 1
    isms = {w for w, k in c.items() if k >= 2 and len(w) > 1} | {fold(w) for w in first}
    # "وأبو", "ومحمد" are a joined و and a name; "وهب", "وكيع" are names
    known = isms | KUNYA | KUNYA_OBL | SERVANT | HONOUR | KIN | OF_GOD | BN
    isms = {w for w in isms if not (w.startswith("و") and w[1:] in known)}
    return {w for w in isms if not (w.startswith("ال") and w.endswith("ي"))} - NOT_ISM - KUNYA - KUNYA_OBL - SERVANT


def near(a: str, b: str) -> bool:
    """Same word, or one letter apart (the print is not free of slips)."""
    if a == b:
        return True
    if min(len(a), len(b)) < 6 or abs(len(a) - len(b)) > 1:
        return False
    i = 0
    while i < min(len(a), len(b)) and a[i] == b[i]:
        i += 1
    return a[i + 1:] == b[i + 1:] or a[i:] == b[i + 1:] or a[i + 1:] == b[i:]


class Reader:
    def __init__(self, toks: list[Tok], nisba: str, isms: set[str]):
        self.t = toks
        self.f = [x.f for x in toks] + [""] * 6
        self.n = len(toks)
        self.isms = isms
        self.lemma = [w for w in fold(nisba).split() if len(w) > 3]

    def has_lemma(self, i: int) -> bool:
        w = self.f[i]
        w = re.sub(r"^و(?=ال)", "", w)
        forms = {w, "ال" + w[1:] if w.startswith("ب") and not w.startswith("بال") else w, w[1:] if w.startswith("بال") else w}
        return any(near(x, l) for x in forms for l in self.lemma)

    def one(self, i: int, w: str) -> int:
        """Length of the single name (ism or the like) whose first word is w; 0 if none."""
        nx = self.f[i + 1]
        if i and w.startswith("و") and w == self.f[i] and w not in self.isms:
            return 0  # the next name
        if w in SERVANT and nx in BN:
            return 1
        if w in SERVANT and nx:
            return 1 if w == "عبيد" and nx != "الله" else 2
        if w in OF_GOD and nx in SECOND:
            return 2
        if w in self.isms or (nx in ("بن", "ابن", "بنت") and w and w not in NOT_ISM and w not in KUNYA and not re.match(r"[وف]?قال", w)):
            return 1
        return 0

    def kunya(self, i: int) -> int:
        """After أبو: 1 word, or 2 for أبو عبد الله."""
        w = self.f[i]
        if not w or w in BN or w in NOT_ISM:
            return 0
        return 2 if w in SERVANT and not (w == "عبيد" and self.f[i + 1] != "الله") else 1

    def name(self, i: int, w: str, oblique: bool = False) -> tuple[int, int, bool, int] | None:
        """Read a name at i, its first word being w (a joined و taken off).
        Returns start of the name proper, end, whether it carries the nisba, and
        how many links (ism, بن …, kunya) it has."""
        j, f = i, self.f
        while w in HONOUR or (w.startswith("ال") and f[j + 1] in KUNYA and j > i):
            j += 1
            w = f[j]
            if j - i > 5:
                return None
        start, links, ism = j, 0, False
        for _ in range(2):
            if w in KUNYA or (oblique and w in KUNYA_OBL):
                k = self.kunya(j + 1)
                if not k:
                    return None
                j += 1 + k
                links += 1
                w = f[j]
        if w in BN and links == 0:  # ابن فلان
            if w not in ("ابن", "بنت"):
                return None
            ism = True
        elif (k := self.one(j, w)):
            j, links, ism = j + k, links + 1, True
        elif not (links and (w in BN or w.startswith("ال"))):
            return None
        nis = False
        while j < self.n:
            w = f[j]
            if w in BN:
                nx = f[j + 1]
                if nx in W("أخي أخت عم خال"):
                    j += 2
                    continue
                if nx in KUNYA_OBL or nx in KUNYA:
                    k = self.kunya(j + 2)
                    if not k:
                        break
                    j += 2 + k
                elif nx in SERVANT and not (nx == "عبيد" and f[j + 2] != "الله" or f[j + 2] in BN) or (nx in OF_GOD and f[j + 2] in SECOND):
                    j += 3
                elif f[j + 2] in ("الله", "اللات", "مناه", "كرب", "يكرب", "القيس", "عيلان") and nx not in BN:  # تيم الله, زيد مناة, معدي كرب
                    j += 3
                elif nx and nx not in BN:
                    j += 2
                else:
                    break
                links += 1
                # بن أبي بكر محمد بن
                # or بن أبي بكر محمد البلدي
                if f[j] not in BN and (k := self.one(j, f[j])) and (f[j + k] in BN or f[j - 2] in KUNYA_OBL | SERVANT and f[j] in self.isms | SERVANT and f[j + k].startswith("ال") and f[j + k].endswith("ي")):
                    j += k
            elif w in ("%", ".") and any(self.has_lemma(k) for k in range(j + 1, min(j + 4, self.n))):
                j += 1  # a gap in the print: "بن % % . السلمويي"
            elif w in STOP_AL or self.t[j].verse:
                break
            elif w.startswith("ال") and len(w) > 3:
                nis |= self.has_lemma(j)
                j += 1
            elif self.has_lemma(j):
                nis = True
                j += 1
            elif w == "ثم" and f[j + 1].startswith("ال"):
                j += 1
            elif w in KUNYA and links and self.kunya(j + 1) and (ism or self.one(j + 2, f[j + 2])):
                if f[j + 1 + self.kunya(j + 1)] in BN and ism:
                    break
                j += 1 + self.kunya(j + 1)
            elif not ism and self.one(j, w):
                j, ism, links = j + self.one(j, w), True, links + 1
            else:
                break
        # "مولى بني زهرة الزهري", "المعروف بابن فلان الزهري": the nisba may come after
        k = j
        if not nis and f[k] in W("مولى المعروف يعرف الملقب المشهور ويعرف يلقب المعروفة وهو الملقبة"):
            for q in range(k + 1, min(k + 7, self.n)):
                if self.has_lemma(q):
                    nis = True
                    break
                if f[q] in BIO or f[q] in OPENERS:
                    break
        return start, min(j, self.n), nis, links

    def opened(self, i: int) -> tuple[int, str, str] | None:
        """Is there a joined و + name at i? (index of name, its first word, kin)"""
        w = self.f[i]
        if not w.startswith("و") or len(w) < 3 or w in self.isms or w == "وعلى" \
                or i and self.f[i - 1] in BN | KUNYA | KUNYA_OBL | SERVANT:
            return None
        r = w[1:]
        if r in KIN:
            return i + 1, self.f[i + 1], r
        if (r, self.f[i + 1]) in KIN2:
            k = 3 if self.f[i + 1] == "ابن" else 2
            return i + k, self.f[i + k], r
        if r in ("اما", "كذلك"):
            return i + 1, self.f[i + 1], ""
        if r in KUNYA or r in HONOUR or r in SERVANT or r in OF_GOD or r in self.isms or self.f[i + 1] in ("بن", "بنت"):
            if r not in KUNYA and r in NOT_ISM | BN:
                return None
            return i, r, ""
        return None

    def intro(self, i: int) -> str:
        """What introduces a name at i: '' nothing, 'yes' a phrase such as منهم,
        'obl' one that puts the name in the oblique case (جد أبي …), 'no' a verb
        that makes it somebody else."""
        if i == 0:
            return ""
        p, back = self.f[i - 1], self.f[max(0, i - 9): i]
        if p in ("هو", "وهو", "فهو"):
            return "is" if any(INTRO_VERB.match(x) for x in back) else ""
        if p in INTRO:
            return "yes" if p != "ولده" or self.f[i - 2] in ("من", "ومن") else ""
        if len(back) > 1 and back[-2] in ("ومن", "فمن") and p.startswith("ال"):
            return "yes"
        if p in INTRO_BACK or p.startswith("به"):
            if any(INTRO_VERB.match(x) for x in back):
                return "yes"
        if p in OBLIQUE:
            return "obl"
        if p in self.f[max(0, i - 1): i] and NOT_AFTER.match(p):
            return "no"
        return ""


def same(a: list[str], b: list[str]) -> bool:
    """The man of the open record named again: the same kunya where both have
    one, the same ism and the same fathers as far as the shorter name goes."""
    def key(x: list[str]) -> tuple[str, list[str]]:
        x = [w for w in x if w not in HONOUR]
        k = ""
        if x and x[0] in KUNYA | KUNYA_OBL:
            n = 3 if len(x) > 1 and x[1] in SERVANT else 2
            k, x = " ".join(x[1:n]), x[n:]
        chain = []
        for w in x:
            if w.startswith("ال") and w.endswith("ي"):
                break
            chain.append(w)
        return k, chain
    (ka, a), (kb, b) = key(a), key(b)
    if ka and kb and ka != kb:
        return False
    m = min(len(a), len(b), 9)
    return m >= 3 and a[:m] == b[:m] if m else bool(ka) and ka == kb


def text_of(toks: list[Tok]) -> str:
    out = ""
    for t in toks:
        out += ("\n" if t.para and out else " " if out else "") + t.w
    return "\n".join(clean(p) for p in out.split("\n")).strip()


EVENT = r"(?<![ء-ي])[وف]?(?:مات|ماتت|توفي|توفيت|قتل|قتلت|استشهد|هلك|وفاته|ولد|ولدت|مولده|مولدها|ولادته)(?![ء-ي])"
ASIDE = re.compile(r"(?<![ء-ي])(?:[وف]?(?:سمعت|كتبت|كتبنا|لقيته|قدم|حدث|سمع|رحل|ولي|دخل|انصرف|كتب|حدثنا|خرج|روى|أدركته)|(?:و?قبل|بعد)\s+(?:موته|وفاته))(?![ء-ي])")


# ---- this book ----

SPELT = re.compile(r"^(?:بفتح|بضم|بكسر|بالفتح|بالضم|بالكسر|بسكون|بمد|نسبه|النسبه|مثل|ينسب|هذه|بال.+|بعد|وهو|وهي|بتشديد|بتخفيف|بعين|بغين|-)$")
ORDINAL = W("والثاني والثانية والثالث والثالثة والرابع والرابعة والخامس والخامسة والسادس والسابع")
ALSO = W("ونسبة والنسبة وهي وهو وأيضا وينسب وهذه وقد")
LIFE = BIO | W("بصري شهد المقدم قائد الفارس فارس صاحبة أحد استعمله وفد بايع بعثه الخارجي ولاه الذي التي لهما لهم كلاهما وهما حدثا ورويا رويا "
               "سمعا يرويان وله ولي مات أسلم جاهلي إسلامي صحب هاجر قتله ملك رئيس سيد مفتي مقرئ روي قيل ويقال لا ولا بغدادي نيسابوري مروزي رازي لعله واسم ذكروه بياع بائع إمام أيضا")
NOT_HERE = W("بطن قبيلة نسبة هذه فأما وأما جماعة كثير خلق بلاد نهر باب دار قرية بلدة مدينة ترجمة مثل غير بعض جميع يقال قيل لقب أجداد اسم نسب عرف لهم وهم أهل درب آل ذو تسمى حرف فهم قطيعة فاته وفاته أمهم أمه_ أمها لها له ذكرنا سموا سميت سمي فسمي عمل للسقاء لأصحابه هكذا كذا كما إليه إليها إليهم عليه بها به قوله لأن بحر رأس سوق سكة مربعة نزلها فهي يبيعه يدعي مذهب قلعة جلود لسكنى فاء ياء تاء باء حاء خاء راء زاي")
NEVER = W("فإن وإن أمهم أمه_ أمها فاته وفاته إليه إليها إليهم لها له عليه بها به ذكرنا سموا سميت سمي")
VERBAL = re.compile(r"^(?:[يت][ء-ي]{2,}ون|يرون|يحفظ|يعمل|يبيع|تمشي|فقال.*|فسم.*|فقيل|تقدم|قالوا|كانوا|نزلوا)$")
GROUP = W("ابنا بنو ابني بني أبناء")


KIND = (r"(?:قري[هة]|قريتان|قريتين|قرا|قري|بلد[هة]?|بليد[هة]?|مدين[هة]|محل[هة]|ناحي[هة]|كور[هة]|موضع|سك[هة]|حصن|قلع[هة]|جزير[هة]|نواحي|بلاد|مدن|محال|ولاي[هة]|ضيع[هة]|"
        r"ثغر|صقع|رستاق|بقع[هة]|اقليم|واد|جبل|درب|ربض|قصب[هة]|باب|نهر|مخلاف|عمل|بلدان)")


def runs_on(toks: list[Tok]) -> bool:
    f = [t.f for t in toks[:3]]
    if f[0].startswith("ال") and f[0].endswith("ي") and len(f[0]) > 4 and not any(SPELT.match(x) for x in f[1:]):
        return True
    return f[0] in W("يروي روى سمع كان من عن وكان وروى حدث توفي مات سكن ومنهم")


def read() -> tuple[list[dict], int]:
    """The nisba entries, each a list of words that know their page; and how many
    letters the book has."""
    entries, cur, letter, chapter, pending, total = [], None, "", "", [], 0
    body = next(SRC.glob(FILE)).read_text(encoding="utf-8").split("#META#Header#End#", 1)[1]
    after_verse = False
    for line in body.splitlines():
        if line.startswith("### "):
            head = clean(re.sub(r"\bms\d+\b|\d+", " ", re.sub(r"^### (?:\$DIC_NIS\$|\|*(?:PARATEXT\|)?)", "", line)))
            if not line.startswith("### $DIC_NIS$"):
                if line.startswith("### || "):
                    chapter = head
                elif head:
                    letter, chapter = head, ""
                head = ""
            total += len(head.replace(" ", ""))
            run_on = head.split()[1:] if len(head.split()) > 3 else []
            cur = {"nisba": head.split()[0] if run_on else head, "section": [x for x in (letter, chapter) if x], "toks": [Tok(w, (0, 0), False, False) for w in run_on]}
            pending += cur["toks"]
            entries.append(cur)
            continue
        text = re.sub(r"^(?:#\s?|~~)", "", line)
        verse = bool(re.match(r"\s*\(.*%|.*%.*\)\s*$", text))
        text = re.sub(r"\b([وف]?[أا]ب[ويا])(عبد|بكر|علي)\b", r"\1 \2", text)  # "أبوعبد الله"
        words = [w for w in re.sub(r"\bms\d+\b", " ", text).split() if w != "#"]
        # many a "#" only follows a turned page; the real new lines open a remark or a verse
        para = line.startswith("# ") and bool(words) and (
            verse or after_verse or fold(words[0]) in ("قلت", "وفاته", "فاته") or cur is not None and not cur["toks"])
        for w in words:
            if m := re.fullmatch(r"PageV(\d+)P(\d+)", w):  # the mark closes its page
                for t in pending:
                    t.page = (int(m.group(1)), int(m.group(2)))
                pending = []
                continue
            total += len(w)
            if cur is None:
                continue
            t = Tok(w, (0, 0), para, verse)
            t.f = {"علي": ALI, "وعلي": "و" + ALI, "أمه": "امه_", "وأمه": "وامه_"}.get(w, t.f)
            cur["toks"].append(t)
            pending.append(t)
            para = False
        if words:
            after_verse = verse
    # A nisba at the head of a line was sometimes taken for a heading: "… السكري /
    # النفري الشاعر أصله من نفر". Such an entry goes on with the one before.
    whole: list[dict] = []
    for e in entries:
        if whole and e["nisba"] and e["toks"] and runs_on(e["toks"]):
            whole[-1]["toks"] += [Tok(w, e["toks"][0].page, False, False) for w in e["nisba"].split()] + e["toks"]
            e["toks"][0].para = False
        else:
            whole.append(e)
    return whole, total


class Lubab(Reader):
    """The Reader of al-Ansab, with what this print needs beside it."""

    def one(self, i: int, w: str) -> int:
        if w.startswith("و") and w not in self.isms and len(w) > 3 and (w[1:] in self.isms or w[1:].startswith("ال") or w[1:] in KUNYA | SERVANT):
            return 0
        if w in NEVER or w in NOT_HERE and self.f[i + 1] not in BN or VERBAL.match(w) and w not in self.isms:
            return 0
        if w.startswith("ال") and self.f[i + 1] in BN and self.has_lemma(i):
            return 0
        if w[:1] in ("ب", "ل", "ك") and w not in self.isms and w[1:] in self.isms | SERVANT | KUNYA_OBL:
            return 0  # "المعروف بعبد بن حميد"
        if w in ("معدي", "معد") and self.f[i + 1] in ("يكرب", "كرب"):
            return 2
        if w.startswith("امر") and len(w) < 6 and self.f[i + 1] == "القيس":
            return 2
        if w.startswith("فال") and self.f[i + 1] in BN:
            return 0
        n = super().one(i, w)
        if not n and len(w) > 1 and not w.startswith(("ال", "و", "ب", "ل", "ف")) and self.f[i + 1].startswith("ال") and self.has_lemma(i + 1) \
                and (self.f[i + 1].endswith("ي") or i > 2 and (self.f[i - 2] in KUNYA or self.f[i - 3] in KUNYA)) \
                and w not in NOT_ISM | LIFE | OPENERS | KUNYA | KUNYA_OBL | HONOUR | BN | INTRO | INTRO_BACK | NOT_HERE:
            return 1  # a rare ism, known by the nisba behind it: "حمة الفاخراني"
        return n

    def name(self, i, w, oblique=False):
        got = super().name(i, w, oblique)
        if self.f[i + 1] in W("الدولة الدين الملك الإسلام الأمة السنة الملة") and w and not w.startswith("ال"):  # "سيف الدولة علي بن …": the title, then the name
            k = i + 2
            while self.f[k] in HONOUR:
                k += 1
            more = self.name(k, self.f[k], oblique) if self.f[k] in KUNYA | self.isms | SERVANT | OF_GOD or self.f[k + 1] in BN else None
            if more:
                got = (i, more[1], more[2], more[3] + 1)
        if got and not got[2] and any(self.has_lemma(k) for k in range(got[0], got[1]) if self.f[k].startswith("ال")):
            got = (got[0], got[1], True, got[3])  # "بن المنبوزي": the nisba inside the pedigree
        if got:  # a nisba is never "وال…"
            s, end, nis, links = got
            for k in range(s + 1, end):
                if self.f[k].startswith("وال") and self.f[k] not in self.isms:
                    return (s, k, any(self.has_lemma(q) for q in range(s, k)), links) if k - s >= 1 else None
        return got

    def opened(self, i):
        got = super().opened(i)
        w = self.f[i]
        if not got and i and w.startswith("و") and len(w) > 3 and not w.startswith(("وال", "وي")) and self.f[i + 1] == "ابن" and self.f[i - 1] not in BN | KUNYA | KUNYA_OBL \
                and w not in self.isms and not any(w in l for l in self.lemma) and w[1:] not in NOT_ISM | LIFE | OPENERS | NOT_HERE | BN | KIN | KUNYA | KUNYA_OBL and any(self.has_lemma(k) for k in range(i + 2, min(i + 14, self.n))):
            return i, w[1:], ""  # "وعابس ابن ربيعة القظيفي"
        if not got and i and w.startswith("و") and len(w) > 3 and w not in self.isms and not w.startswith(("وال", "وي")) and self.f[i + 1].startswith("ال") and self.has_lemma(i + 1) \
                and self.f[i + 2] in W("يروي روى سمع حدث من له مات توفي كان") and self.one(i + 1, w[1:]) == 0 and w[1:] not in NOT_ISM | LIFE | OPENERS | NOT_HERE | BN \
                and w[1:] not in KUNYA | KUNYA_OBL and self.f[i - 1] not in BN:
            self.isms = self.isms | {w[1:]}  # "ورشيد الهجري يروي عن …": a rare name
            return i, w[1:], ""
        return got

    def group(self, i: int) -> tuple[list[int], int, int] | None:
        """"مالك ومتمم ابنا نويرة بن …": the brothers, and where the father's name runs."""
        f, k, men = self.f, i, []
        while k < self.n and len(men) < 9:
            w = f[k][1:] if (men or f[k] not in self.isms) and f[k].startswith("و") else f[k]
            if men and not f[k].startswith("و"):
                break
            if w in KUNYA:
                step = 1 + self.kunya(k + 1)
                if f[k + step] in self.isms:
                    step += 1
            elif w in SERVANT:
                step = 2
            elif w in self.isms:
                step = 1
            else:
                break
            men.append((k, k + step))
            k += step
        if len(men) < 2 or f[k] not in GROUP:
            return None
        nm = self.name(k + 1, f[k + 1], True)
        end = nm[1] if nm else k + 2
        return men, k + 1, end


def new_origin(t: list[Tok], f: list[str], i: int, nisba: str, isms: set[str]) -> bool:
    """Other words that leave the man before and turn to another origin of the nisba."""
    w, a, b = f[i], f[i + 1], f[i + 2]
    stem = re.sub(r"^ال|[يه]$", "", fold(nisba))
    if t[i].w in ("وإلى", "والى"):  # "وإلى ضنة بن الحلاف": hardly ever a journey here
        near_by = f[max(0, i - 12): i]
        return not any(re.match(r"^[وف]?(?:رحل|سافر|خرج|قدم|انتقل|دخل|ارتحل|الرحله|رحله|مضي|توجه|كتب|عاد|رجع|سار|رسولا)$", x) for x in near_by)
    if w == "واما":
        if a in W("الأول الثاني الثالث الرابع الخامس السادس الموضع الرجل الرجال الصناعة الجد المحلة القبيلة القرية") or a.startswith("ال") and a.endswith("يه") and len(a) > 6:
            return True
        return len(stem) > 2 and a.startswith(stem) and len(a) - len(stem) < 2 and b not in BN and not b.startswith("ف")
    if w in ("ومنهم", "ومنها") and a == stem and b in BN:  # "ومنهم محارب بن عمرو … منهم": a clan, not a bearer
        return bool({"منهم", "بطن", "قبيله", "ينسب"} & set(f[i + 3: i + 16]))
    if w == "وفي" and len(stem) > 2 and any(f[k] == stem and f[k + 1] in BN | {"وهو", "ايضا"} for k in (i + 2, i + 3)):
        return True  # "وفي قيس عيلان جسر وهو …"
    if w == "ومن" and len(stem) > 2 and (re.sub("^ال", "", a) == stem and b not in BN and f[i + 3] not in BN | {"في"} or a == "بني" and re.sub("^ال", "", b) == stem):
        return True  # "ومن ثور همدان الحسن بن صالح"
    if w == "وجد":  # "وجد أبي العباس …": the forefather of one more bearer
        return (a in KUNYA_OBL or b in BN) and any(stem and stem in x and x.startswith("ال") for x in f[i + 2: i + 20])
    if w in ("والمنتسب", "والمنسوب") and a in ("الي", "اليه", "اليها") or w in ("واشتهر", "والمشهور") and a in ("بهذه", "بها", "بذلك"):
        return True
    if re.match(r"^وب[ء-ي]{3,}$", w) and w not in isms and (a in ("ايضا", "سكه", "محله", "قريه", "بلده")) or w == "وفي" and "ايضا" in (b, f[i + 3]) and stem and any(stem in x for x in f[i + 2: i + 6]):
        return True
    return w.startswith("وال") and stem in w and a == "ايضا" and b in ("اسم", "منسوب", "نسبه", "فرقه")


def stretches(e: dict, isms: set[str]) -> list[dict]:
    """The entry cut where a new nisba, a new origin or a remark begins."""
    t, cuts = e["toks"], [(0, "head", e["nisba"])]
    f = [x.f for x in t] + [""] * 6
    for i in range(len(t)):
        w, q = f[i], None
        if t[i].verse:
            continue
        if w in ("فاته", "وفاته") and (f[i - 1] in ("قلت", "وقد", "وقلت") if i else True):
            q = i
        elif w in ("فاته", "وفاته") and (t[i].para or f[i + 1] in ("النسبه", "نسبه", "ايضا", "ابو") or f[i + 1].startswith("ال") and SPELT.match(f[i + 2])):
            q = i if f[i + 1] not in W("سنة في بعد قبل") and not re.match(r"^ب", f[i + 1]) else None
        if q is not None:
            a = i - 1 if i and f[i - 1] in ("قلت", "وقد", "وقلت") else i
            if a and f[a - 1] == "قلت":
                a -= 1
            k = i + 1
            while f[k] in ("ايضا", "ذكر", "من", "هذه"):
                k += 1
            sub = e["nisba"]
            if f[k].startswith("ال") and len(f[k]) > 4 and f[k] != "النسبه" and SPELT.match(f[k + 1]):
                sub = t[k].w
            cuts.append((a, "added", sub))
        elif w == "قلت" and f[i + 1] not in ("فاته", "وفاته") and f[i + 2] != "فاته" and f[i + 1] not in W("له لها لهم يا لأبي لأحمد") \
                and f[i - 1] not in W("قال فقال ثم حتى قد لما كنت شئت"):
            cuts.append((i, "remark", e["nisba"]))
        elif w in ORDINAL and f[i + 1] not in W("من عشر عشرة والعشرين والعشر") and f[i - 1] not in W("الأول الأولى المحرم ربيع جمادى"):
            cuts.append((i, "origin", cuts[-1][2]))
        elif i and w[0:1] == "و" and f[i + 1] in ("بطن", "قبيله") and w not in ("وهو", "وهي", "وهم", "ومن", "وفي") and not w.startswith("وال"):
            cuts.append((i, "origin", cuts[-1][2]))
        elif i and t[i].w in ("وإلى", "والى") and re.search(r"(?:ينسب الي|ومنه |منهم |منها )", " ".join(f[i + 1: i + 25])) and "الي" not in f[max(0, i - 5): i]:
            cuts.append((i, "origin", cuts[-1][2]))
        elif i and t[i].w in ("وإلى", "والى") and f[i + 1] in W("جد الجد قرية بطن رجل بلدة بليدة محلة موضع قبيلة مدينة سكة ناحية جماعة أبي بني بيع") and f[i - 1] not in ("نسبه", "النسبه") \
                and re.search(r"(?:ينسب|منها|منهم|وهو|جد|اليها)", " ".join(f[i + 1: i + 25])):
            cuts.append((i, "origin", cuts[-1][2]))
        elif i and new_origin(t, f, i, e["nisba"], isms):
            cuts.append((i, "origin", cuts[-1][2]))
        elif i and w == "ومنها" and (f[i + 1] == "الي" or f[i + 1] not in isms | KUNYA | SERVANT and "ينسب" in f[i + 1: i + 14]):
            cuts.append((i, "origin", cuts[-1][2]))  # "ومنها تل محرى من أعمال … ينسب إليه"
        elif i and w.startswith("و") and f[i + 1] == "ايضا" and re.match(KIND + "$", f[i + 2]) or \
                i and w == "واما" and (f[i + 1] in W("المنسوب المنتسب المنسوبون المنتسبون النسبة") or f[i + 1: i + 3] == ["من", "ينسب"]):
            cuts.append((i, "origin", cuts[-1][2]))
        elif i and w == "واما" and re.search(r"(?:فمنها|فمنهم|فاليها|فينسب|فالي|ينسب|فنسبه|فهي|فهو نسبه|فالمنسوب|فالمشهور|فهو|فهم|فانتسب)", " ".join(f[i + 2: i + 7])) \
                and f[i + 1] not in isms | KUNYA | SERVANT:
            cuts.append((i, "origin", cuts[-1][2]))
        elif i and w in ALSO and any(x in ("نسبه", "النسبه", "ينسب") for x in f[i: i + 3]) | (w == "وينسب") and "الي" in f[i + 1: i + 5] and \
                ("ايضا" in f[i: i + 5] or w == "ونسبه"):
            cuts.append((i, "origin", cuts[-1][2]))
    out = []
    for (a, kind, nis), b in zip(cuts, [c[0] for c in cuts[1:]] + [len(t)]):
        if b > a:
            out.append({"toks": t[a:b], "kind": kind, "nisba": nis})
    return out


NAMED = re.compile(r"^(?:و|ف)?(?:منهم|منها|منه)$")


def in_list(f: list[str], i: int) -> bool:
    """Do the words before "منهم" tell of teachers or students?"""
    if f[i] in ("جماعه", "الناس", "خلق") and any(re.match(r"^[وف]?(?:روي|رووا)$", x) for x in f[max(0, i - 6): i]):
        return True  # "وروى مقطعات من شعره جماعة منهم"
    for x in reversed(f[max(0, i - 13): i + 1]):
        if re.match(r"^[وف]?(?:عنه|عنها|عن|سمع|سمعه|حدث|شيوخه|وسمع)$", x):
            return True
        if x in W("ينسب ينتسب إليه إليها إليهم النسبة نسبة بطن قبيلة بها به سنة نسب خرج اشتهر واشتهر الاسم"):
            return False
    return False


def cut(s: dict, isms: set[str]) -> list[dict]:
    """The men of one stretch: [{start, name (a, b)}]. After ansab.cut."""
    toks, r = s["toks"], None
    r = Lubab(toks, s["nisba"] or "", isms)
    f, out, i, state = r.f, [], 0, "shut"
    last: list[str] = []
    added = s["kind"] == "added"

    def take(at: int, nm: tuple, kin: str = "") -> int:
        nonlocal last, state
        out.append({"start": at, "name": (nm[0], nm[1]), "kin": kin})
        last = [re.sub(r"^و", "", f[nm[0]]) if nm[0] == at and f[nm[0]] not in isms else f[nm[0]]] + f[nm[0] + 1: nm[1]]
        state = "shut"
        return max(nm[1], at + 1)

    while i < r.n:
        w = f[i]
        if toks[i].verse:
            i += 1
            continue
        # "منهم فلان" names a bearer; "سمع منه فلان" and "روى عنه جماعة منهم فلان" name students
        named = i > 0 and bool(NAMED.match(f[i - 1])) and not re.match(r"^(?:و|.*هما|.*هم)?(?:سمع|سمعت|سمعوا|كتب|كتبت|كتبنا|اخذ|تعلم|طلب|استفاد|قرا|شيء|قريب|بدلا|انشدني)$", f[i - 2] if i > 1 else "") \
            and not (f[i - 1] in ("منهم", "منه") and in_list(f, i - 2)) and not (f[i - 1] == "منه" and out)
        # brothers named together
        if (named or state == "shut") and (w in isms or w in KUNYA | SERVANT or w.startswith("و") and len(w) > 2) and (named or out or f[i - 1] in ("اليه", "اليها", "اليهم")):
            g = r.group(i)
            if g:
                men, fa, end = g
                father = " ".join(x.w for x in toks[fa:end])
                for a, b in men:
                    nm = " ".join(x.w for x in toks[a:b])
                    if f[a].startswith("و") and f[a] not in isms or a != men[0][0]:
                        nm = nm[1:]
                    out.append({"start": i, "name": (a, b), "kin": "", "said": f"{nm} بن {father}", "group": men[0][0]})
                last, state, i = [], "shut", max(end, i + 1)
                continue
        op = r.opened(i)
        if op:
            at, ww, kin = op
            nm = r.name(at, ww)
            if not nm and kin and state == "shut" and out and ww in KUNYA and (k := r.kunya(at + 1)) and (f[at + 1 + k] in LIFE - W("وهو هو في") or kin == "اخواه"):
                nm = (at, at + 1 + k, False, 1)  # "وأخوه أبو بكر سمع …"
            if nm and nm[3] >= 1:
                a, end, nis, links = nm
                nx, n2 = f[end], f[end + 1]
                bio = nx in LIFE and not (nx in ("روي", "حدث", "سمع") and n2 in W("ذلك هذا"))
                if nx == "سمع" and n2 in W("منه منهم"):
                    bio = nis or state == "shut"
                strong = nx in STRONG or (nx in ("حدث", "روي") and n2 in ("عن", "ببغداد")) or (nx == "من" and n2 in W("أهل ولد أولاد ساكني قرية")) \
                    or (nx in ("له", "لهما") and n2 == "صحبه") or (nx == "سمع" and (n2 in W("أبا بن بها ببغداد الحديث من جده أباه بنيسابور بمرو") or n2 in isms))
                enough = links >= 2 or (nis and end - a >= 2) or (kin and links >= 1)
                shut = state == "shut"
                accusative = state == "acc" and (ww in KUNYA or ww in HONOUR)
                led = f[i] in ("واما", "وكذلك")
                long = links >= 3 and shut and bool(out) and (added or nx == "" or nx.startswith("و"))
                last_of_list = nx in CROWD or nx.startswith("و") and nx not in LIFE | W("ولد وقيل ولم وقد وله وكان وهو")
                ok = enough and (nis and (bio or shut or accusative or led or links >= 2 and not last_of_list) or strong or led and bio or shut and bio and (bool(out) or added)
                                 and nx not in W("قال وقال وهو هو ابن في") or long or bool(kin) and shut and bool(out))
                if ok and nx in W("ذكره") and not nis and not shut:
                    ok = False
                if ok and not nis and not kin and nx in CROWD and any(x in ("عنه", "عنها", "عنهما", "سمع", "عن") for x in f[max(0, i - 10): i]):
                    ok = False  # "روى عنه مطين ومحمد بن إسحاق بن خزيمة وغيرهما": a student
                if ok and last and same(last, [ww] + f[a + 1: end]):
                    ok = False
                i = take(i, nm, kin) if ok else max(end, i + 1)
                continue
        elif w in KUNYA or w in KUNYA_OBL or w in isms or w in SERVANT or w in HONOUR or w in OF_GOD or w in ("ابن", "بنت") or r.one(i, w):
            intro = r.intro(i)
            p = f[i - 1] if i else ""
            if p in W("أجداد نسب لنسب نسبة جد لجد لقب") or added and not out and p in ("فاته", "ذكر", "وفاته", "ايضا"):
                intro = "obl"
            if p == "ولاء" and f[i - 2] == "الي":  # "ينسب إلى ولاء عتبة"
                intro = "no"
            if p == "وجد" and i == 1:
                intro = "obl"
            if p in W("أن") and w in HONOUR | KUNYA_OBL and not out:
                intro = "obl?"
            if p.lstrip("و") in W("ومن المتأخرين المتقدمين المتأخرون القدماء") and w.startswith("ال"):
                intro = "yes"
            nm = r.name(i, w, intro.startswith("obl") or named)
            if intro == "no" and not named:  # quoted, or in a list: read past him
                i = max(nm[1], i + 1) if nm else i + 1
                continue
            if nm:
                a, end, nis, links = nm
                nx = f[end]
                bio = nx in LIFE
                enough = links >= 2 or (nis and end - a >= 2) or named and end > a
                ok = False
                if intro == "yes" or named:
                    ok = enough and (not out or nis or bio or named)
                elif intro == "obl":
                    # "جد أبي …" is about the bearer; "جد بطن" or a forefather's own forefather is not
                    ok = enough and not out and (nis or links >= 2 and nx not in ("بطن", "قبيله", "وهو", "وهي", "وهم")) and (nis or bio or added or p != "نسبه")
                    if not ok and not out and w in KUNYA_OBL and p in W("أجداد لجد جد لقب") and links >= 2 and nx not in ("بطن", "قبيله"):
                        ok = True
                elif intro == "obl?":
                    ok = enough and nis and not out
                elif intro == "is":
                    ok = enough and not out and (nis or bio)
                elif not out:
                    ok = enough and nis and f[i - 1] not in BN
                if ok and p == "ومنها" and not nis and any(near(f[a].rstrip("ه"), re.sub(r"^ال|[يه]$", "", l).rstrip("يه")) for l in r.lemma):
                    ok = False  # "ومنها وائلة بن الظرب": another clan of the name
                if named and not nis and r.lemma and f[a] == re.sub(r"^ال|ي$", "", r.lemma[0]) and {"منهم", "بطن", "قبيله", "ينسب"} & set(f[end: end + 4]):
                    ok = False  # "ومنهم محارب بن خصفة بن قيس عيلان منهم …": a clan
                if end == a + 1 and f[a] in ("كثير", "خلق", "انمار"):
                    ok = False
                if end == a + 1 and not nis and nx not in W("الذي واسمه وهو"):
                    ok = False  # "منها كلب وبلي": tribes
                if "السمعاني" in f[a:end] and "ابو سعد" in " ".join(f[a:end]) and not nis:
                    ok = False  # the author of al-Ansab, as a student
                if ok and last and same(last, f[a:end]):
                    ok = False
                if ok and i and not out and f[i - 1] in KUNYA | KUNYA_OBL and a == i:  # "ينسب إلى … أبي جعفر الإسكافي"
                    i, nm = i - 1, (i - 1, *nm[1:])
                if ok:
                    i = take(i, nm)
                    continue
                i = max(end, i + 1) if not intro.startswith("obl") else i + 1
                continue
        elif w[1:] in ("ابي", "ابو") and (w[0] == "ل" and not out or w[0] == "ف") or \
                w[0] == "ل" and not out and w[1:] in isms | SERVANT and BN & set(f[i + 1: i + 3]) and f[i - 1] in W("تقال يقال النسبة نسبة اللفظة لقب الصفة الحرفة هذا") or \
                w[0] == "ف" and w[1:] in isms | SERVANT and BN & set(f[i + 1: i + 3]) and any(x in W("المنسوب المنتسب ينسب نسب جد الجد") for x in f[max(0, i - 7): i]):
            # "هذه النسبة لأبي القاسم …", "وأما من ينسب إلى جد فأبو بكر …"
            f[i] = w[1:]
            nm = r.name(i, f[i], True)
            if nm and nm[3] >= 2:
                i = take(i, nm)
                out[-1]["for"] = True
                continue
        # is a list of teachers, students or sources running?
        b = re.sub(r"^[وف](?=(?:سمع|عن|روي|حدث|قال|ادرك|علي|ببغداد|ب))", "", w)
        if w in CROWD:
            state = "shut"
        elif w in KUNYA_OBL and f[i - 1] not in BN:
            state = "acc"
        elif w in ("وابا", "وابي"):
            state = "acc"
            i += 1 + r.kunya(i + 1)
            continue
        elif b in OPENERS or w == "ووثقه":
            state = "acc" if b in ("سمع", "عن", "ادرك", "لقي") and f[i + 1] not in W("منه عنه") else "nom"
        elif w in TOLERATED or w in KUNYA | SERVANT | OF_GOD | HONOUR or w[1:] in KUNYA | SERVANT | OF_GOD or w.startswith(("ال", "وال")) or w.startswith("ب") or w in BN or w in ("وابن", "وبنت") or f[i - 1] == "وابن" or w in isms or w[1:] in isms or f[i - 1] in BN | KUNYA_OBL | {"وابا", "وابي", "عبد"}:
            pass
        else:
            state = "shut"
        i += 1
    return out




def halves(got: list[dict]) -> list[dict]:
    """"سنة ثلاث وقيل سنة ثمان ومائة": the first takes its hundreds from the last."""
    for v, w in zip(got, got[1:]):
        if v["year"] < 100 <= w["year"]:
            v["partial"] = True
    return got


def years(body: str) -> tuple[list[dict], list[dict]]:
    """Years of death and birth. No full stops here, so the text is cut at every
    word of dying or birth, and a piece ends where another act begins."""
    body = re.sub(r"(?<![ء-ي])(و?(?:ال)?)ثلثما", r"\1ثلاثما", body)
    pos = [m.start() for m in re.finditer(EVENT, body)]
    d, b = [], []
    for x, y in zip(pos, pos[1:] + [len(body)]):
        p = re.sub(r"\s+", " ", body[x:y])
        if p.lstrip("وف").startswith("لادته"):
            p = "مولده " + p
        first = p.split(" ")[0]
        rest = p[len(first):]
        if re.match(r"\s(?:أبوه|أبي|أخوه|ابنه|رسول|النبي|والده|أبو|عثمان|علي|الحسين)\b", rest) or re.search(r"(?:قبل|بعد|عند)\s*$", body[:x]):
            continue
        m = ASIDE.search(rest)
        p = (first + rest[: m.start()] if m else p)[:200]
        if DEATH_RE.search(first):
            d += halves(dated([p], DEATH_RE))[:3]
        elif BIRTH_RE.search(first):
            b += halves(dated([p], BIRTH_RE))[:3]
    return [v for v in d if v["year"] <= 630][:4], [v for v in b if v["year"] <= 630][:3]


LEAD = r"(?:نسب[هة]\s+(?:ايضا\s+)?|منسوب[هة]?\s+|ينسب(?:ون)?\s+|احد(?:هما|اهما|ها)\s+(?:نسب[هة]\s+)?|(?:ال(?:ثاني|ثالث|رابع)[هة]?)\s+(?:نسب[هة]\s+)?)"
P1 = re.compile(LEAD + rf"(?:الي\s+|ل)(?!{KIND}\s)((?:[ء-يّ]+\s+){{1,3}}?)(?:و(?:هي|هو)\s+|-\s+)?(?:(?:الان|اسم|احدي|ايضا|من|علي|في)\s+)*{KIND}(?![ء-ي])")
P2 = re.compile(LEAD + rf"الي\s+{KIND}\s+(?:[^\s]+\s+){{0,8}}?(?:يقال|تسمي|يسمي|اسمها|تعرف|يعرف)\s*(?:ل(?:ها|ه)\s+|ب)?([ء-ي]+)")
P3 = re.compile(LEAD + r"الي\s+(?:مدينه|قريه|بلده|بليده|محله|قلعه|جزيره|حصن|سكه|درب|باب|نهر)\s+([ء-ي]{3,})")
NO_PLACE = re.compile(r"^(?:بني|بنو|جد|الجد|بيع|عمل|هذه|بعض|رجل|بطن|قبيله|قريه|بلده|مدينه|احد|اسم|موضع|ناحيه|محله|موضعين|شيئين|من|علي|في|كبيره|بنواحي|عده|ثلاثه|اربعه|اشياء|مواضع|قريتين|"
                      r"بلدتين|بلدين|رجلين|اجداد|لقب|حرفه|صنعه|ما|غير|هذا|اول|اربع|ثلاث|مواضعين|بالعراق|قديمه|يقال|بلاد|باب|بمرو|درب|سكه|خمس|حصن|قلعه|نهر|رستاق|كوره|جزيره|كل|ذلك|جماعه|عمله|خمسه|بيعه|حفظ|شراء)$")


def place(toks: list[Tok], nisba: str) -> str | None:
    """The town a nisba comes from, in the book's spelling."""
    words = toks[:90]
    f = " ".join(t.f if t.f != ALI else "علي" for t in words)
    best = None
    for rx in (P1, P2, P3):
        m = rx.search(f)
        if m and (best is None or m.start() < best.start()):
            best = m
    if best is None:
        return None
    if f[best.end(1):].split(" ")[:2][0 if f[best.end(1) - 1] == " " else 1:][:1] in (["بن"], ["ابن"]):
        return None
    a = f[: best.start(1)].count(" ")
    n = len(best.group(1).split())
    got = [t.w for t in words[a: a + n]]
    if not got or fold(got[0]) == "اشهر" or any(NO_PLACE.match(fold(x)) for x in got) or fold(got[0]).startswith("و") and (len(got) > 1 or NO_PLACE.match(fold(got[0])[1:])):
        return None
    if f[best.start(1) - 1: best.start(1)] == "ل" and best.re is P1:
        got[0] = got[0][1:]
    if len(got) > 1:  # "همذان وهي أشهر"
        got = got[: next((k for k, x in enumerate(got) if k and fold(x).startswith("و")), len(got))]
    # the town and the nisba made from it begin alike
    stem = {re.sub(r"^(?:ال)?", "", fold(x))[:1] for x in got if not fold(x).startswith("بال")}
    if re.sub(r"^ال", "", fold(nisba))[:1] not in stem:
        return None
    return " ".join(got)


STOPWORD = BN | KUNYA | KUNYA_OBL | SERVANT | HONOUR | W("الله محمد أحمد الدين")


def speaks_of(remark: list[Tok], man: list[Tok], r: Lubab) -> bool:
    """Does the author's remark talk about this man rather than about the nisba?"""
    said = {re.sub(r"^[وفب](?=ا)", "", t.f) for t in remark}
    nm = [t.f for t in man]
    key = {x for k, x in enumerate(nm) if x not in STOPWORD and not (x.startswith("ال") and r.has_lemma(k))}
    hit = {x for x in key if x in said}
    talk = " ".join(t.f for t in remark[:12])
    return len(hit) >= 2 or len(hit) == 1 and len(key) <= 2 or bool(re.search(r"\b(?:مات|توفي|موته|وفاته|نسبه الي جده|هذا الرجل)\b", talk))


JOIN = re.compile(r"^(?:ومنهم|ومنها|فمنهم|منهم|منها|واما|القدماء|المتاخرين|المتقدمين|ومن|وممن|والمشهور|ينسب|وينسب|اليها|اليه|اليهم|بها|بهذه|النسبه|جماعه|واشتهر|خرج|وخرج|كثيره|خلق|كثير)$")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    entries, total = read()
    isms = learn_isms(entries, first_words()) | {ALI}
    isms -= {"وفاته", "النسبه", "ابنا", "بنو", "قرا"} | NOT_HERE | ((LIFE | OPENERS | CROWD) - W("عمر فارس شيخ أسلم"))
    out, seen, stats, used = [], Counter(), Counter(), set()

    def emit(e, s, m, part, where):
        body = re.sub(r"\s+م$", "", text_of(part))
        joined = part[0].f.startswith("و") and part[0].f not in isms and not m["kin"]
        if joined or m.get("for"):
            body = re.sub(r"^أما\s+", "", body[1:])
        a, b = m["name"]
        nm = [t.w for t in s["toks"][a:b]]
        if nm and a == m["start"] and (joined or m.get("for")):
            nm[0] = nm[0][1:]
        name = clean(re.sub(r"(?:\s+(?:ثم|بن|ابن|ابن (?:أخي|أخت|عم|اخي)|إليه|إليها))+$", "", m.get("said") or " ".join(nm)))
        name = re.sub(r"\s+(?:بن\s+)?%[\s%.]*", " ", name).strip()
        vol, page = part[0].page
        flat = body.replace("\n", " ")
        nz = NAZIL.search(flat[:600])
        d, bi = years(body)
        ff = [fold(x) for x in name.split()]
        lead = [x for x in ff if x not in HONOUR][:4]
        female = bool(lead) and (lead[0] == "ام" or "بنت" in lead or m["kin"] in ("اخته", "ابنته", "زوجته") or lead[0] in FEMALE and "بنت" in ff)
        rec = {"id": "", "work": "lubab", "num": None, "vol": vol, "page": page, "female": female, "sigla": [], "name": name, "header": flat[:300],
               "section": [x for x in (*e["section"], s["nisba"]) if x], "nazil": nz.group(1) if nz else None, "deaths": d, "births": bi,
               "nisba": s["nisba"], "nisba_place": where, "added": s["kind"] == "added" or s["kind"] != "remark" and e.get("missed", False), "chars": len(body), "text": body}
        base = f"lubab-v{vol:02d}-p{page}"
        seen[base] += 1
        rec["id"] = base + (f"-{seen[base]}" if seen[base] > 1 else "")
        out.append(rec)
        used.update(id(t) for t in part)
        for key in ("deaths", "births", "nazil", "nisba_place", "female", "added"):
            stats[key] += bool(rec[key])

    # "قلت فاته" at the foot of an entry speaks of the heading that follows
    for e, nxt in zip(entries, entries[1:]):
        foot = [t.f for t in e["toks"][-2:]] or fold(e["nisba"]).split()
        nxt["missed"] = bool(foot) and foot[-1] in ("فاته", "وفاته")

    for e in entries:
        if not e["toks"]:
            continue
        e["men"], open_, where = [], None, None  # open_: the man a remark may belong to
        for s in stretches(e, isms):
            men = cut(s, isms)
            t = s["toks"]
            if s["kind"] == "remark":
                known = [o[2] for o in e["men"]]
                men = [m for m in men if not any(same([x.f for x in t[slice(*m["name"])]], k) for k in known)]
                r = Lubab(t, s["nisba"], isms)
                lead = t[: men[0]["start"]] if men else t
                if open_ and speaks_of(lead, open_["man"], Lubab(open_["man"], s["nisba"], isms)):
                    open_["part"] += lead
                here = place(lead, s["nisba"]) or where
            elif s["kind"] == "origin" and not men and open_:
                if t[0].f in ("وينسب", "وهو", "وقد", "وايضا") or not re.match(r"^(?:والي|واما|وجد|والم.*|واشتهر|وفي|ومن|وب.*)$", t[0].f) and any(re.match(r"^و?(?:يروي|روي|سمع|توفي|مات|حدث)$", x.f) for x in t):
                    open_["part"] += t  # an aside in his life; else an origin that names nobody
                continue
            else:
                here = place(t[: men[0]["start"]] if men else t, s["nisba"])
                if s["kind"] == "added" and s["nisba"] == e["nisba"] and here is None and men and men[0]["start"] < 6:
                    here = where
                where = here if s["kind"] != "added" else where
            starts = sorted({m["start"] for m in men}) + [len(t)]
            for m in men:
                b = starts[starts.index(m["start"]) + 1]
                while b < len(t) and b - 1 > m["name"][1] and JOIN.match(t[b - 1].f):
                    b -= 1
                part = list(t[m["start"]: b])
                item = {"e": e, "s": s, "m": m, "part": part, "where": here, "man": t[slice(*m["name"])]}
                e["men"].append((item, None, [x.f for x in item["man"]]))
                open_ = item
            if not men and s["kind"] == "added":
                open_ = None
        stats["entries"] += 1
        stats["entries without a person"] += not e["men"]
        for item, _, _ in e["men"]:
            emit(item["e"], item["s"], item["m"], item["part"], item["where"])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in out:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    covered = sum(len(t.w) for e in entries for t in e["toks"] if id(t) in used)
    print(f"lubab {len(out):,} people  " + "  ".join(f"{k} {v:,}" for k, v in stats.items()) + f"  share of the text {covered / total:.3f}")
    return entries, used


if __name__ == "__main__":
    main()
