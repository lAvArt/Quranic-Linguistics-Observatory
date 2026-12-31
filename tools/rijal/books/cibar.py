# -*- coding: utf-8 -*-
"""
al-Dhahabi (d. 748), al-ʿIbar fi khabar man ghabar: the obituaries of each year.

The book is an annal, one heading per year from 1 to 764: al-ʿIbar itself to 700,
al-Dhahabi's own continuation to 740, al-Husayni's to 764. A year gives first its
events, then its dead. No mark sets the dead apart, and the wording changes:
  to about 400   every one opens with "وفيها" (he died in it), with or without a
                 verb: "وفيها توفي …", "وفيها أبو يزيد البسطامي، …"
  400 to 700     the first opens with "وفيها توفي", the rest with "و" + the name:
                 "وأبو سهل الحفصي، …", "والشيخ موفق الدين …"
  from 701       "ومات بدمشق في رجب … فلان"

How it is cut. The text is read sentence by sentence. A sentence opens a record
if, after "وفيها" or a verb of dying (and the date and place that may follow), or
after "و" in a year whose list of dead has begun, comes something that names a
person: أبو/ابن/أم, a first name (learned from the book and from Tahdhib
al-Kamal), or a title or office with a name behind it. "وفيها" with anything else
is an event and closes the record. What follows up to the next opening belongs to
the record. Names with no father ("سنجر", "دقاق") are few and stand in RARE. In
the first two centuries the names of a list ("قتل … منهم: …") get a record each.
In 401-700 full stops are sometimes lost, so the next man is also looked for
inside a sentence ("توفي في شعبان عن بضع وسبعين والصاحب فتح الدين محمد ابن …").

A record is one person under the year he is put under. `header` starts at the
name (the text keeps "وفيها توفي"), `known_as` is the short form the book leads
with ("ابن الأنماطي") when the full name comes after it, `section` is the year
heading and death_range that year.

Left out: the author's preface, all events (battles, appointments, floods,
births), the roll of those who fought at Siffin, and people whose death is only
mentioned inside an event.

Writes .rijal-sources/derived/works/cibar.jsonl (outside git).

Usage: python -X utf8 tools/rijal/books/cibar.py [--events]   (also list what is left out)
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from arabic_numbers import HUNDREDS, TEN, TENS, UNITS, VAGUE  # noqa: E402
from split_works import D, DEATH_RE, BIRTH_RE, SRC, clean, dated, first_words, fold, real_name, with_century, years_in  # noqa: E402

WORK = "cibar"
OUT = D / "works" / f"{WORK}.jsonl"
PAGE = re.compile(r"PageV(\d+)P(\d+)")
YEAR_HEAD = re.compile(r"^### \|\| (.*)$")

DIE = {"توفي", "توفيت", "مات", "ماتت", "قتل", "قتلت", "استشهد", "استشهدت", "هلك", "هلكت", "درج", "صلب", "غرق", "مقتل"}
FEM = {"توفيت", "ماتت", "قتلت", "استشهدت", "هلكت"}
KUN = {"ابو", "ام", "ابن", "ابنه", "بنت", "ست", "ذو", "اخو", "ابا"}
LINK = {"بن", "ابن", "بنت", "ابنه"}
# offices and titles that stand before a name without the article
ROLE = {"قاضي", "محدث", "صاحب", "شيخ", "شيخه", "مسند", "مسنده", "مقري", "مقريء", "مقرىء", "فقيه", "خطيب", "امير", "زاهد", "نقيب", "سلطان", "ملك", "وزير", "كاتب", "شاعر",
        "نحوي", "عالم", "عالمه", "امام", "حافظ", "مفتي", "رييس", "مدرس", "مؤذن", "واعظ", "مورخ", "متولي", "نايب", "حاجب", "طاغيه", "عابد", "عابده", "مؤرخ", "مدرسه",
        "لغوي", "اديب", "راويه", "راوي", "مولانا", "شيخنا", "شيخنا", "شيختنا", "صاحبنا", "سيد", "سيده", "رباني", "مقدم", "كبير", "والي", "ناظر", "بقيه", "رييسه",
        "فارس", "بطل", "حبر", "مولي", "الخليفه", "امين", "ترجمان", "خليفه", "سيف", "رفيقنا", "رييس", "طبيب", "غلام", "اتابك", "نديم",
        "حافظه", "داعي", "متكلم", "فيلسوف", "مؤلف", "مصنف", "معلم", "صدر", "خادم", "زين", "عز", "شمس", "شهاب", "جمال", "كمال", "تقي", "نجم", "علاء", "بدر", "تاج", "نور",
        "صلاح", "شرف", "فخر", "مجد", "ضياء", "عماد", "بهاء", "عفيف", "موفق", "معين", "قطب", "سعد", "ركن", "محيي", "محب", "برهان", "سراج", "ناصر", "صفي", "عضد",
        "نظام", "نصير", "امه", "اسد", "مويد", "رشيد", "حسام", "جلال", "ولي", "رضي", "شجاع", "ظهير", "ملكه", "زوجه", "مقريه", "قايد", "راس", "ريس", "الملك", "دويدار",
        "حفيد", "اخو", "جد", "والد", "عم", "والده", "سبط", "نحويه", "مهندس", "عميد", "بركه", "المعمر", "ولد", "معمر", "خطيبها", "قاضيها", "مسندها", "مقريها", "محدثها",
        "مفتيها", "شيخها", "مدرسها", "ناظرها", "مفيد", "معيد", "خاتون", "حاكم", "بترك", "عظيم", "احد", "وكيل", "قاريء", "قاري", "مجود", "مدبر", "محتشم"}
ROLE_THE = {"الخليفه", "السلطان", "الملك", "الشيخ", "الشيخه", "القاضي", "الامير", "الامام", "الحافظ", "الفقيه", "العلامه", "الوزير", "الزاهد", "المحدث", "الشريف", "الصاحب",
            "الاديب", "الكبير", "القدوه", "الصدر", "السيد", "السيده", "الرييس", "الواعظ", "المعمر", "المعمره", "المسند", "المسنده", "الزاهده", "العابده", "الصالح", "الصالحه", "المفتي", "الخطيب"}
MONTH = {"المحرم", "محرم", "صفر", "ربيع", "جمادي", "رجب", "شعبان", "رمضان", "شوال", "القعده", "الحجه", "الاول", "الاولي", "الاخر", "الاخره", "الثاني", "الثانيه",
         "الفرد", "المبارك"}
NUM = set(UNITS) | TEN | set(TENS) | set(HUNDREDS) | VAGUE
NUM |= {"و" + n for n in NUM}
DAY = {"الجمعه", "السبت", "الاحد", "الاثنين", "الثلاثاء", "الاربعاء", "الخميس", "ليله", "يوم", "صبيحه", "بكره", "سلخ", "مستهل", "غره", "اول", "اوله", "اولها", "اواخر", "اوايل",
       "اخر", "اخرها", "منتصف", "نصف", "وسط", "وسطها", "اثناء", "عاشر", "ثاني", "ثالث", "رابع", "خامس", "سادس", "سابع", "ثامن", "تاسع", "حادي", "العشر", "عيد", "الفطر", "النحر",
       "الاضحي", "عرفه", "عاشوراء", "العام", "السنه", "الماضي", "الماضيه", "الاتي", "الاتيه", "سنه", "عام", "شهر", "الشهر", "الاوسط", "الاوايل", "العشرين", "حدود", "حدودها",
       "العشرون", "الثامن", "التاسع", "السابع", "السادس", "الخامس", "الرابع", "الثالث", "الحادي", "ليال", "خلون", "بقين", "خلت", "هذه", "الحرام", "التروية", "الترويه"}
# what may stand between the verb and the name
FILL = MONTH | DAY | NUM | {"في", "ذي", "من", "او", "ايضا", "تقريبا", "ظنا", "فجاه", "شهيدا", "شابا", "كهلا", "شيخا", "مقتولا", "صبرا", "معه", "بعده", "بعدها", "قبلها", "قبله", "فيها",
                            "علي", "الصحيح", "الاصح", "الاشهر", "قول", "قيل", "وقيل", "التي", "تليها", "قبل", "بعد", "مضت", "غريقا", "محرما", "حاجا", "قريبا", "راجعا", "يوميذ", "شيخ_",
                            "مسموما", "غريبا", "ودفن", "بها", "به", "ظلما", "معهم", "الذي", "الي", "رحمه", "رحمة", "الله", "تعالي", "عن", "كذلك", "تلك", "الايام", "تليه", "بضع", "خلق", "طريق",
                            "الحج", "الصحيح", "يقال", "وفي", "بخلف", "بخلاف", "بلا", "شك", "المذكور", "المذكوره", "سجنه", "سجن", "الطاعون", "طاعون", "الجمل", "بين", "اسر", "قول", "ساجدا", "مرابطا", "قتلا", "غازيا", "الايام", "جوعا", "كما", "استفاض", "مخنوقا", "عطشا", "فيما", "ان", "شاء", "قبيلها", "نحوها", "بعيدها", "يسير", "ثم", "كلاهما", "منها", "مبطونا", "سنتها", "اولا", "السجن", "الواقعه"}
OFF = {"اللهم", "الله", "التي", "الذي", "الذين", "النبي", "اليوم", "المسلمون", "الناس", "العرب", "الروم", "التتار", "الفرنج", "القرامطه", "الوباء", "الغلاء", "الحج", "الجيش",
       "العسكر", "الغز", "الترك", "الخوارج", "الزنج", "الطاعون", "الديلم", "العساكر", "المصريون", "الامراء", "الخبر", "الاسلام", "الدين", "الا", "البلد", "الركب", "الرافضه",
       "السنه", "القحط", "البلاء", "الحرب", "الي", "الان", "المدينه", "القاهره", "الحمد", "المسلمين", "الجميع", "الاخري", "البرد", "النيل", "الشام", "العراق", "الملاحده", "الباطنيه", "الجماعه", "العهد", "الهوي", "الاوان",
       "الارمن", "الكرج", "الخوارزميه", "الاكراد", "القطيعه", "الامر", "التقوا", "التجا", "التف", "البرطيل", "الفتنه", "المصاف", "البحريه", "الشيعه", "الحنابله", "النصاري", "اليهود"}
# first words of sentences that go on about somebody (used from 701 on, where
# news of the living stands between the dead without "وفيها")
MORE = {"كان", "كانت", "له", "لها", "حدث", "حدثت", "سمع", "سمعت", "سمعه", "قال", "توفي", "توفيت", "ولد", "ولدت", "روي", "روت", "قرا", "درس", "افتي", "عاش", "عاشت", "هو", "هي", "كتب", "اجاز",
        "قلت", "رحمه", "تفقه", "صنف", "دفن", "دفنت", "تفرد", "تفردت", "لم", "ما", "خرج", "خرجت", "مولده", "حج", "ناب", "برع", "رحل", "نسخ", "ولي", "قدم", "خلف", "قد", "شيعه", "حضر", "حضرت", "ثم", "فكان",
        "كتبت", "سيل", "حفظ", "اشتغل", "نشا", "اخذ", "تلا", "طلب", "عني", "حصل", "لي", "عمل", "كثر", "انتهت", "انقطع", "مات", "ماتت", "رايته", "رثاه", "عمر", "شيوخ", "تصدر", "اقرا", "صحب", "غيره", "اضر", "استوعب",
        "عن", "من", "في", "صلي", "تاسف", "اثني", "اقام", "ذكر", "وله", "لازم", "جمع", "تخرج", "نظم", "باشر", "خطب", "انتفع", "اكثر", "عبد", "مليح", "ذا", "فيه", "سكن", "يلقب", "يعرف", "قيل", "غسل", "عزل"}
AFTER_WA = {"وله", "وهو", "وهي", "ولم", "وما", "وقد", "وكان", "وكانت"}

# before a nisba these are no names: "هاج الهوى", "استوزر الراضي"
NO_NAME = {"عاد", "عزم", "رجع", "خرج", "بعث", "مرض", "اشتد", "مع", "هاج", "ظهور", "استوزر", "كبس", "زار", "نقض", "جعل", "فتنه", "محنه", "وسط", "استولي", "الد", "اعوان", "امراء", "باب", "غالب", "رجل", "جمع", "ابدا", "اوان", "قول", "غزوه",
           "كاتب", "سار", "قصد", "دخل", "ظفر", "حبس", "خلع", "عزل", "قلد", "اخذ", "ملك", "نازل", "حاصر", "وثب", "وقع", "انفذ", "ارسل", "كتب", "هرب", "هزم", "اسر", "لقب", "عقد", "راس"}
# names that stand once or twice and with no father, in the lists of 370-700;
# collected by reading the paragraphs that were first left inside another man's record
RARE = {"حسينك", "جوهر", "صريع", "صردر", "بيبي", "اقسنقر", "تتش", "دقاق", "بركياروق", "خوروست", "هزار", "سنجر", "كوتاه", "شهردار", "ياغي", "فورجه", "الذكر", "قايماز", "تقيه",
        "قزل", "قلج", "قراقوش", "صنيعه", "عفيفه", "جهاركس", "ايدغمش", "خوارزم", "كافور", "صواب", "شعرانه", "ياسمين", "قشتمر", "سعيده", "عجيبه", "اقطايا", "شعله", "تورانشاه",
        "خواجا", "جيعانه", "طرنطاي", "سلامش", "جاعان", "كرت", "ايدمر", "ازدمر", "معمربن", "ابومحمد", "ابوبكر", "اوب", "رزق الله", "عين القضاه", "امه الله", "امه الواحد", "الب ارسلان", "شاميه", "قراد", "الامر باحكام", "ابي النرسي", "او عبد",
        "التقي عبد", "اخوها جعفر"}
# the same after "وفيها"
RARE_IN = {"دحيم", "عارم", "تمتام", "سحنون", "قالون", "كافور", "فاتك", "بغدوين", "بغا"}
REGNAL = re.compile(r"ال\S+ (?:على الله|بالله|لله|بأمر الله|لأمر الله|لدين الله|بأحكام الله)")
ROLE = {fold(w).replace("ئ", "ي") for w in ROLE}


def norm(w: str) -> str:
    return re.sub(r"[^ء-ي]", "", fold(w)).replace("ئ", "ي")


class Reader:
    """Tells whether a run of words names a person."""

    def __init__(self, text: str):
        c = Counter(norm(m) for m in re.findall(r"(?<![ء-ي])([ء-ي]+) (?:بن|بنت) ", re.sub(r"\s+", " ", text)))
        w1 = Counter(norm(m) for m in re.findall(r"(?<![ء-ي])(?:بن|بنت) ([ء-ي]+)", re.sub(r"\s+", " ", text)))
        # a word seen before "بن" and after it is a first name
        self.ism = {w for w, k in c.items() if k >= 2 and w1[w] >= 2 and len(w) > 2}
        self.ism |= {norm(w) for w in first_words()} | {"ياقوت", "مسيلمه", "زينب", "فاطمه", "كريمه", "خديجه", "شهده", "صفيه", "هبه", "عبد", "عبيد", "المبارك", "المويد", "المظفر", "المسلم"}
        self.ism -= {"الله", "الدين", "ابي", "ابو", "ابن", "وقال", "قال", "روي", "عنه", "كان", "من", "علي_", "قرا", "ست", "ولي", "كاتب", "المدايني", "الحدث", "اول", "ثم", "او", "توفي", "مات", "السلطان", "الملك", "الملوك", "الامير", "احمدبن", "سمع", "له", "ولد", "وابو", "وابن"}
        self.ism -= {w for w in self.ism if w.startswith("ال") and c[w] < 5 and w not in {norm(x) for x in first_words()}}
        self.ism -= {w for w in self.ism if w.startswith("و") and w[1:] in self.ism and c[w] < 40 and w not in ("واثله", "وهب", "وايل", "ورقاء", "واصل", "وليد", "وهيب", "وضاح", "وكيع", "ورش", "وراد")}

        # words that open a sentence without "و" and are no names
        self.verbs = {norm(x) for x in re.findall(r"(?:\n# |\. )([ء-ي]+)", RAW[0])} - self.ism

    def starts(self, w: list[str], raw: list[str], i: int, strict: bool = False, place: bool = False) -> bool:
        """Does a person's name begin at word i? `strict`: only on good evidence."""
        if i >= len(w) or not w[i]:
            return False
        a, nxt = w[i], w[i + 1] if i + 1 < len(w) else ""
        # the name must come before the sentence ends
        end = i
        while end < len(w) - 1 and end < i + 26 and not re.search(r"[.؟!]$", raw[end]):
            end += 1
        near = w[i + 1: end + 1]
        named = any(x in LINK or x in ("ابو", "عبد") or x in ("الدين", "الدوله") for x in near[:16])
        if a == "ست" and (not nxt.startswith("ال") or i and w[i - 1] in ("سنه", "في", "عن", "وله")):
            return False
        if a in ("هو", "اكثر", "عدد", "خلق", "بعض", "جماعه") or raw[i].startswith("التقى") or a == "التقي" and not nxt.startswith("ال") and nxt not in LINK or a in DIE:
            return False
        if a in ("عمر", "صالح", "ولي", "سعد", "نصر", "قدم", "حمل", "سلم", "حج") and (nxt in ("الملك", "السلطان", "النايب", "الي", "حتي", "دهرا", "طويلا", "بعد", "في", "من", "عن", "علي", "ابو", "اهل", "القضاء", "نحو", "تسعين", "مييه") or a == "ولي" and nxt not in ("الدين", "الدوله", "الله", "العهد")):
            return False
        if a == "كثير" and nxt == "من":
            return False
        if a in KUN:
            if a in ("ابن", "بنت", "ابنه", "اخو") and (not nxt or nxt.startswith(("اخي", "عم", "خال"))):
                return named and not strict
            if a in ("اخو", "ابن", "ابنه", "بنت") and nxt not in self.ism and not nxt.startswith("ال") and not named and (i + 2 >= len(w) or a == "اخو"):
                return False
            return bool(nxt) and nxt not in ("عشر", "عشرين", "بعده", "الناس", "عليه", "ولد", "سنه") and not (a == "اخو" and re.search(r"[.؟!]$", raw[i + 1]))
        if nxt == "بن" and len(a) > 2 and a not in MORE | OFF | LINK | FILL and a not in ("وقال", "سنه", "وكان", "بيعه", "وقعه", "خلافه", "وابن"):
            return True  # "جمح بن القاسم"
        if a in ("ابوه", "ابنه", "اخوه", "امه"):
            return False
        if a in self.ism and (a not in FILL or a in ("علي", "المبارك", "شهر") and nxt in LINK):
            if nxt in LINK or nxt == "ابو" or nxt.startswith("ال") or a in ("عبد", "عبيد", "هبه"):
                return True
            return any(x in LINK for x in near[:4]) or not strict and named
        if REGNAL.match(" ".join(raw[i: i + 4]).replace("،", "")):
            return True
        if a in OFF or a in FILL:
            return False
        if a == "ازدمر" or nxt == "الحاج" and named and a not in self.verbs | MORE | DIE and not a.startswith(("ال", "ب")):
            return True  # "أزدمر الحاج عز الدين"
        if a.startswith("ال") and len(a) > 4:
            if a in ROLE_THE and nxt and not strict and a not in ("الملك", "السلطان", "الصالح", "الكبير"):
                return named or nxt in self.ism or i + 2 < len(w) and w[i + 2] in self.ism and nxt.startswith("ال")
            if a in ("السلطان", "الملك", "الخليفه"):
                return named or nxt.startswith("ال") or nxt in self.ism
            # "المسعودي المؤرخ", "القطامي الشاعر", "الحبيس النصراني"
            return named or bool(NISBA.match(raw[i].strip("،.:"))) and nxt != "" and (raw[i + 1].strip("،.:") in TITLE or raw[i].endswith("،")) \
                or bool(nxt) and bool(NISBA.match(raw[i + 1].strip("،.:"))) and a not in FILL and not strict
        if a in ROLE and nxt == "الناس" or a == "ملك" and set(w[i + 2: i + 3]) & {"الدوله", "الدين"} or a == "راس" and "يوميذ" in near[:4]:
            return False
        if a in ROLE and nxt == "القضاه":
            return True
        if a in ROLE:
            return named or not strict and nxt.startswith("ال") and any(x in self.ism for x in near[:8])
        # a name with no father to it: "سبكتكين حاجب معز الدولة", "ياقوت الرومي"
        if not place and len(a) > 2 and nxt and a not in self.verbs | MORE | LINK and not re.search(r"[.،:]$", raw[i]) and not a.startswith("ب") and not (a.endswith("ت") and a != "ياقوت") and a not in NO_NAME \
                and not re.match(r"\S+ [^\s،.:]+ (?:[^\s،.:]+ )?(?:على|إلى|في) ", " ".join(raw[i: i + 5])) \
                and nxt not in ("القاضي", "المفتي", "الامير", "السلطان"):
            return bool(NISBA.match(raw[i + 1].strip("،.:"))) and nxt not in ("الذي", "التي") or raw[i + 1].strip("،.:") in ("الزاهد", "القدوة", "الخادم", "حاجب", "صاحب", "المقرئ", "مولى")
        return False

    def skip(self, w: list[str], raw: list[str], i: int) -> int | None:
        """From i, pass over date, place and manner; the place where a name begins."""
        loose = 0  # words of a place still allowed: "بظاهر دمشق", "في غزوة الهند"
        for j in range(i, min(len(w), i + 22)):
            if self.starts(w, raw, j, place=j > i) and not (loose and w[j].startswith("ال") and w[j] not in ROLE_THE and w[j + 1: j + 2] != ["بن"] and not REGNAL.match(" ".join(raw[j: j + 4]))):
                return j
            a = w[j]
            if a == "بن" and j == i:
                continue  # "توفي بن إبراهيم بن المنذر"
            if a == "مع" and j == i:
                loose = 2
                continue  # "وقتل مع علي: جندب بن زهير"
            if a in FILL or a.isdigit() or not a:
                loose = 2 if a in ("في", "بين", "من", "هذه", "تلك") else 0
            elif a.startswith(("ب", "لل", "ل")) and len(a) > 2 and (a not in self.ism):
                loose = 1
            elif loose:
                loose -= 1
            else:
                return None
            if raw[j].endswith(":"):
                loose = 0
            if re.search(r"[.؟!]$", raw[j]):
                return None
        return None


READ: Reader
RAW = [""]

HEAD = re.compile(r"^(?:وو|و|ف)?في(?:ها|ه)(?=[\s،:]|$)")
THEM = re.compile(r"(?:منهم|فمنهم|وهم|ممن (?:قتل|استشهد|توفي|مات)[^:.]{0,25})\s?:\s*")


def opening(sent: str, para: bool, state: str, dead: bool, year: int) -> tuple[str, int]:
    """("person", offset of the name) | ("event", 0) | ("more", 0)."""
    raw = sent.split()
    if not raw:
        return "more", 0
    at = [m.start() for m in re.finditer(r"\S+", sent)]
    w = [norm(x) for x in raw]
    plain = w[0][1:] if w[0].startswith("و") and w[0] not in ("ولد", "ولي", "وهب", "وكيع", "ورد", "وزر", "وقع", "وصل", "وفاه") else w[0]

    def got(i: int, j: int | None = None) -> tuple[str, int]:
        return "person", at[i] + (1 if j else 0)

    # "وفيها …": somebody, or an event
    if HEAD.match(sent) and w[0] in ("وفيها", "ووفيها", "فيها", "وفيه", "فيه"):
        i = 1
        lead = 0
        if w[1:2] == ["قاله"]:  # "وفيها: قاله خليفة: أبو مجلز"
            i = next((x + 1 for x in range(1, min(6, len(w))) if raw[x].endswith((":", "،"))), 1)
        while i < len(w) and lead < 26:
            if w[i] in DIE or w[i].startswith("و") and w[i][1:] in DIE:
                j = victim(w, raw, i)
                return got(j) if j is not None else ("event", 0)
            if w[i] in ("ولد", "ولي", "وقعه", "كاتب", "وزر") and i == 1:
                return "event", 0
            if w[i].startswith("ال") and w[i + 1: i + 2] and w[i + 1] in ("توفي", "توفيت"):
                i += 1  # "وفيها قال المدائني توفي فضالة بن عبيد"
                continue
            if READ.starts(w, raw, i) or w[i] in RARE_IN:
                return got(i)
            if w[i] in FILL or w[i][:1] == "ل" and w[i][1:] in NUM or w[i] in {"ويقال", "السنه", "وقيل", "بل", "قاله", "او"} or w[i].startswith("ب") and len(w[i]) > 3 and w[i] not in ("بعث", "بويع", "بني", "بنيت", "بلغ", "بدا", "بايع", "بطل", "بيعت"):
                i += 1
                lead += 1
                continue
            break
        # "وفيها، في قول أبي معشر وجماعة، توفي أبو هريرة"
        for j in range(1, min(len(w), 22)):
            if w[j] in ("توفي", "توفيت", "مات", "ماتت"):
                k = victim(w, raw, j)
                return got(k) if k is not None and READ.starts(w, raw, k) else ("event", 0)
        return "event", 0
    if "تسمية من" in sent[:60]:
        return "roll", 0
    # "وفي هذا العام مات الخليفة …", "وبعدها توفي سيد الأوس سعد بن معاذ"
    if w[0] in ("وفي", "وبعدها", "وبعده", "وبعد", "وخر", "ثم") and (para or w[:2] == ["وبعدها", "توفي"]):
        for j in range(1, min(len(w), 15)):
            if w[j] in ("توفي", "توفيت", "مات", "ماتت"):
                k = victim(w, raw, j)
                if k is not None and READ.starts(w, raw, k):
                    return got(k)
                break
    # a verb of dying
    if plain in DIE or w[0] in ("وممن", "فممن", "ممن") and len(w) > 1 and w[1] in DIE or w[0] in ("فقتل", "فاستشهد") and not para:
        i = 1 if w[0] in ("وممن", "فممن", "ممن") else 0
        j = victim(w, raw, i)
        if j is not None and state == "person" and w[j].startswith("ال") and re.search(r"[.؟!]$", raw[j]):
            return "more", 0  # "وقتل المستنصر.": the man already spoken of
        if j is not None and state == "person" and w[0] == plain and year < 701 and not (j == i + 1 and set(w[j: j + 9]) & LINK):
            return "more", 0  # "توفي بخانكاه سعيد السعداء"
        if j is not None and not (state == "person" and not para and w[i] in ("توفي", "مات") and w[0] == plain and j > i + 1):
            return got(j)
        return "more", 0
    # "وفي ذي القعدة سليمان بن طرخان", "وفي رمضان بعث الملك …"
    if w[0] in ("وفي", "في") and len(w) > 2 and (w[1] in MONTH | DAY or w[1] == "ذي"):
        i = 1
        while i < len(w) and w[i] in FILL and w[i] not in ("عن", "بعد"):
            i += 1
        if i < len(w) and w[i] in DIE:
            j = victim(w, raw, i)
            return got(j) if j is not None else ("more" if state == "person" else "event", 0)
        if READ.starts(w, raw, i, True) and state != "" and dead:
            return got(i)
        return ("event", 0) if para and w[0] == "وفي" else ("more", 0)
    # the list goes on: "وأبو سهل الحفصي، …"
    if not dead and state == "event" and para and 370 < year < 701 and w[0].startswith("و") and not HEAD.match(sent):
        # the list begins without "وفيها توفي"
        v, r = [w[0][1:]] + w[1:], [raw[0][1:]] + raw[1:]
        if (v[0] in ("ابو", "ابن") or v[0] in READ.ism or v[0].startswith("ال")) and "،" not in raw[0] and set(v[1:9]) & LINK and proper(sent) is not None and not set(v[:7]) & DIE \
                and not re.search(r"\s(?:على|إلى|في|من|عن|مع)\s", " ".join(r[:7])) and v[0] not in READ.verbs | OFF | MORE and READ.starts(v, r, 0):
            return got(0, 1)
    after_event = state == "event" and para and set(w[1:11 if w[0][1:] in ROLE_THE else 7]) & (LINK | {"ابو"}) and not set(w[1:5]) & {"علي", "الي", "في", "من"}
    if dead and (state == "person" or after_event) and w[0].startswith("و") and len(w[0]) > 2 and w[0] not in AFTER_WA:
        whole = w[0] in READ.ism and w[0][1:] not in READ.ism and len(w) > 1 and w[1] in LINK
        v = w if whole else [w[0][1:]] + w[1:]
        r = raw if whole else [raw[0][1:]] + raw[1:]
        if para and (v[0] in RARE or " ".join(v[:2]) in RARE or v[1:2] in (["الدين"], ["الدوله"]) and v[0] not in READ.verbs | MORE | OFF) and not goes_on(v):
            return got(0, 0 if whole else 1)
        if para and v[0] != "الد" and READ.starts(v, r, 0) and not goes_on(v):
            return got(0, 0 if whole else 1)
        if not para and (v[0] in ("ابو", "ابن", "ام") or v[0] in READ.ism) and READ.starts(v, r, 0, True) and not goes_on(v) and not whole:
            return "maybe", at[0] + 1
    if para and dead and state == "person" and len(w) > 2 and 400 < year < 701:
        # the joining "و" is missing
        if w[0] in READ.ism and (w[1] in LINK or w[0] == "عبد" and w[2] in LINK) or w[0] in ("الشيخ", "الحاج", "القاضي", "الشريف", "الامير", "ابو", "الفقيه") and READ.starts(w, raw, 0):
            return got(0)
    if para and year >= 701:
        if plain not in MORE and w[0] not in MORE:
            return "event", 0
        if w[0] in ("وولي", "وقدم", "وخرج", "وعزل", "وباشر", "وخطب", "ودرس", "واخذ", "وحج", "وصلي", "وعمل", "وذكر", "وحضر", "وحصل", "وكثر") and not re.match(r"\S+ (?:وله|سنة|عن|من|مشيخة|القضاء|قضاء|كثيرا|مرات|غير)", sent):
            return "event", 0
    return "more", 0



def goes_on(v: list[str]) -> bool:
    """"وصاحب تصانيف", "وعمر دهرا", "وشيخ الصوفية": the same man still."""
    return v[0] in ("صاحب", "ولد", "احد", "ولي", "كبير", "والد", "عم", "جد", "حافظ", "امام", "اخو", "بقيه", "معلم", "مقدم", "مولي", "خادم") and len(v) < 5


def victim(w: list[str], raw: list[str], i: int) -> int | None:
    """Where the name of the one who died begins, the verb being at i."""
    if re.search(r"[.؟!]$", raw[i]):
        return None
    k = i + 1
    c = next((x for x in range(k, min(k + 9, len(raw))) if raw[x].endswith("منهم:")), None)
    if c is not None and READ.starts(w, raw, c + 1):
        return c + 1  # "توفي كثير من الأعيان منهم: السيف بن المجد"
    # "قتل الحجاج محمد بن سعد": the first name is the killer's
    if w[i] in ("قتل", "صلب") and k + 2 < len(w) and w[k].startswith("ال") and w[k] not in ROLE_THE and w[k] not in ROLE and w[k + 1] in READ.ism and w[k + 2] in LINK:
        return k + 1
    j = READ.skip(w, raw, k)
    if w[k: k + 1] and w[k] in RARE_IN:
        return k
    if "قاله" in w and "زين العابدين علي" in " ".join(w):  # "توفي ليلة الثلاثاء … قاله يحيى بن عبد الله …: زين العابدين"
        return w.index("العابدين") - 1
    if j is None and w[k: k + 2] == ["امراء", "الجيش"]:  # "ثلاثتهم: زيد بن حارثة …"
        j = next((x + 1 for x in range(k, k + 4) if raw[x].endswith(":")), None)
    if j is None and k < len(w) and w[k] not in FILL and not w[k].startswith(("ب", "و", "ل", "ف")) and w[i] != "قتل" and w[k] not in OFF and w[k] not in MORE | NO_NAME \
            and not w[k].endswith(("ه", "هم")) and w[k] not in ("خلق", "عدد", "اكثر", "هو", "زمن", "بعض", "جماعه", "طايفه", "عن", "في", "نحو", "مييه", "كثير", "منهم", "عالم"):
        c = next((x for x in range(k, min(k + 5, len(raw))) if raw[x].endswith(":")), None)
        if c is not None:  # "توفي أخباريان كبيران: عبد الله بن عياش"
            return c + 1 if READ.starts(w, raw, c + 1) else None
        if w[k] in ROLE and w[k + 1: k + 3] and re.search(r"[.؟!]$", raw[min(k + 1, len(raw) - 1)]):
            return None
        # an unusual name straight after the verb: "مات أحمديل صاحب مراغة"
        return k
    return j


# ---- the name -------------------------------------------------------------------
CUT = re.compile(
    r"\s(?=(?:صاحب|صاحبه|نزيل|نزيلة|نزل|أحد|إحدى|احد|روى|روي|روت|روا|يروي|يروى|سمع|سمعت|سمعه|حدث|حدثت|عن|وعن|وله|ولها|وهو|وهي|وهذا|هو|له|لها|كان|كانت|وكان|وكانت|واسمه|واسمها|اسمه|واسم|"
    r"ولد|ولدت|توفي|توفيت|وتوفي|مات|وقيل|قيل|وقد|قد|ويعرف|يعرف|المعروف|المعروفة|الذي|التي|(?:الشهير|المشهور)(?! \S+ بن)|راوي|راوية|مسند|مسندة|محدث|شيخ|شيخة|قاضي|خطيب|مقرئ|مقرىء|"
    r"مفتي|مؤلف|مصنف|مؤرخ|مدرس|مؤذن|كاتب|وزير|شاعر|عالم|فقيه|إمام|حليف|رأس|من|ممن|في|على|رضي|رحمه|رحمها|ببغداد|بدمشق|بمصر|بمكة|بالمدينة|بالبصرة|بالكوفة|بنيسابور|بالقاهرة|"
    r"بالإسكندرية|بأصبهان|بإصبهان|بالقدس|بحلب|بهمذان|بواسط|بالرملة|بالري|بمرو|بخراسان|أمير|أمين|متولي|سبط|مؤدب|أخو|أخي|أخت|والد|والدة|زوجة|زوج|حفيد|عم|خال|ابن عم|ابن أخي|ابن أخت|ابن خال|"
    r"شهيدا|كهلا|شابا|وأخوه|وابنه|ولي|تفقه|قرأ|أسلم|وأسلم|رحل|سيد|بقية|عاش|وعاش|شهد|قتل|قتله|قدم|عقبي|غسيل|أمه|كنيته|وكنيته|ويكنى|يكنى|لقبه|ولقبه|ويلقب|الملقب|ويقال|يقال|"
    r"جد|والمؤذن|ومحدثها|وعالمها|ثقة|صدوق|سنة|لم|ولم|لا|ولا|بل|قال|وقال|أول|آخر|أسعد_|ناظر|نائب|حاجب|طبيب|ملك|مولى|مولاهم|مولاة|ومولى|تلميذ|رفيق|غلام|سمي|وسمي|أدرك|وولي|"
    r"وصلى|وسمع|وروى|أكثر|حامل|تملك|درس|برع|صحب|لقي|عارف|فارس|كبير|بالطاعون|بالرحبة|بطوس|بالشام|بالعراق|ابن أبي_|أخذ|وأخذ|أجاز|أجازت|حضر|رفيقنا|نحوي|لغوي|طبع_|مدح|وممن|مقدم|عابد|زاهد|ولم|عدل|سكن|"
    r"و[ء-ي]{2,}|بال[ء-ي]{3,}|بلا|كما|أن|أنه|حتى|فلما|المدعي|أصابه|بحصن|بقرب|خلف|حج|طواشي|فتى|أعطاه|زمن|مع|وفارس|إلى|بعد|قبل|معه|كهف|حافظ|واعظ|جليل|دين|صالح الحديث|متكلم|مشهور|الراوي|بهراة|بالموصل|ببخارى|بحمص|بالأندلس|بقرطبة|بسمرقند|وحضر|واستشهد|حين|لما|وعمه|وأبوه|ابنا|كذا|أظنه|حكى|بحران|بقزوين|بأذنة|بطرسوس|بالثغر)[\s،.])")
TITLE = {"الحافظ", "الفقيه", "الإمام", "القاضي", "الشيخ", "العلامة", "الواعظ", "الزاهد", "العابد", "المحدث", "المقرئ", "المقرىء", "القارئ", "القارىء", "الأديب", "الشاعر", "الكاتب", "النحوي", "اللغوي", "المفسر", "الأمير",
         "السلطان", "الوزير", "الصالح", "القدوة", "الكبير", "المسند", "المسندة", "المعمر", "المعمرة", "المفتي", "الرئيس", "العارف", "الشريف", "الخطيب", "الأستاذ", "الضرير", "المشهور", "المؤرخ",
         "الأخباري", "المتكلم", "الأصولي", "الشهيد", "العدل", "الأوحد", "البارع", "السيد", "الصدر", "المؤدب", "القدوةالزاهد", "المعدل", "الرباني", "الصحابي", "الأعمى", "المؤذن", "الجليل", "العالم", "الورع", "الثقة", "الناسك",
         "الشيخة", "الصالحة", "العابدة", "الجوال", "الرحال", "الطبيب", "المصنف", "الأجل", "الأنبل", "النبيل", "المتقن", "الحبر", "البحر", "السخي", "الجواد", "المجود", "الولي", "الفاضل", "الكامل", "المعبر", "المناظر", "النسابة",
         "الفرضي", "الحاسب", "المنشئ", "الفيلسوف", "البليغ", "المحقق", "المقرئة", "العالمة", "الحاكم", "القطب", "المفيد", "المتقي", "الأثري", "العلم", "الصاحب", "الواعظة", "الزاهدة", "الأصيل", "الأصيلة", "الرحالة", "الحجة",
         "المجتهد", "العامل", "الخاشع", "المنقطع", "الأخيار", "الأول", "المفوه", "الأعلام", "المؤرخة", "الحسيب", "الحنبلي_", "النظار", "الناقد", "الخير", "الدين_", "مولانا", "شيخنا", "شيخ", "الإسلام", "قاضي", "القضاة", "الإمامي_"}
KUNYA = r"(?:أبو|ابو) (?:عبد |عبيد )?[ء-ي]+"


def proper(s: str, start: int = 0) -> int | None:
    """Where "فلان بن" stands in s, not counting "أبو محمد بن …"."""
    s = " " + s + " "
    for m in re.finditer(r"(?<=\s)(?=((?:(?:عبد|عبيد|هبة|أمة|عطاء|نصر|سعد|ضياء|شرف)\s+(?:ال[ء-ي]+|رب [ء-ي]+)|[ء-ي]+)\s+(?:بن|ابن|بنت|ابنة|ابنت)\s))", s):
        w = m.group(1).split()
        prev = s[: m.start()].split()[-1:] or [""]
        if w[-1] == "ابن" and norm(w[0]) not in READ.ism and w[0] not in ("عبد", "عبيد", "هبة"):
            continue  # "صاحب حلب ابن تاج الدولة"
        if m.start() - 1 >= start and w[0] not in ("أبو", "أبي", "ابو", "ابن", "بن", "بنت", "أخي", "الله", "الدين", "الدولة", "ثم", "ويقال") and prev[0] not in ("بعبد", "أبو", "ابو", "أبي", "أم", "ابن", "بن", "عبد", "عبيد", "بنت", "أخي"):
            return m.start() - 1
    return None


NISBA = re.compile(r"^ال[ء-ي]+[يى]$|^ال[ء-ي]+ية$")


def trim(name: str) -> str:
    w = name.split()
    while len(w) > 1 and not (len(w) == 2 and w[0].startswith("ال") and w[1].startswith("ال") and w[0] not in TITLE) and not (len(w) < 5 and w[-1] in TITLE and w[-1].startswith("ال") and w[-2] in ("بن", "ابن")) and not (w[-2] == "أم" and w[-1].startswith("ال")) and (w[-1] in TITLE or w[-1] in ("نقيب", "بن", "ابن", "أبو", "أبي", "ثم", "و", "عبد", "بنت", "أو", "وأبو", "أم", "ابنة", "ولد", "كاتب", "ويقال") or w[-1] == "-"):
        w.pop()
    while len(w) > 2 and w[0] in TITLE and w[1] != "بن" and not REGNAL.match(" ".join(w[:3])):  # not "الحافظ لدين الله"
        w.pop(0)
    if w and w[0].startswith("و") and len(w[0]) > 3 and norm(w[0][1:]) in READ.ism and norm(w[0]) not in READ.ism:
        w[0] = w[0][1:]
    return " ".join(w)


def upto(s: str) -> str:
    """The segment as far as it names; a stop word after بن or أبو is a name."""
    s = " " + s + " "
    for m in CUT.finditer(s):
        before = s[: m.start()].split()
        if re.match(r"\s*\S+ (?:بن|أبو)\s", s[m.start():]) and not re.match(r"\s*(?:و|ابن|عن|من|هو|حدث|كان|روى|سمع)\S* ", s[m.start():]):
            continue  # "أسلم بن عبد العزيز", "حاجب بن أحمد"
        if re.match(r"\s*\S+ (?:الدين|الدولة)\s", s[m.start():]):
            continue  # "رضي الدين", "أمين الدولة"
        if (x := re.match(r"\s?(و[ء-ي]+)|\s?(ب[ء-ي]+)", s[m.start():])) and norm(x.group().strip()) in READ.ism:
            continue
        if before and before[-1] not in ("بن", "ابن", "أبو", "أبي", "بنت", "عبد", "أم", "آل", "بني", "ثم", "ابنة", "ذو", "ذي", "ابو", "ابي"):
            return s[: m.start()].strip()
        if not before:
            return ""
    return s.strip()


# what follows a name with no comma between: places, manner, a verb the list of CUT lacks
TAIL = {"بقبرس", "بسرف", "بقرقيسيا", "بعمان", "بعسقلان", "ببيروت", "بأيلة", "بتونس", "بزاويته", "بتعز", "بسلمية", "بأسوان", "بقوص", "بجيرون", "بترزجة", "بهراه", "بقراءة", "بضاد", "بصنعاء", "فجأة", "ظلما",
        "غازيا", "معتقلا", "جاء", "أيضا", "حدثنا", "أسند", "تزيل", "أنفق", "سلمت", "قضاء", "سلطان", "رئيس", "خازن", "قارئ", "قارىء", "مفيد", "معيد", "اخت", "اخو", "مباركة", "عليه", "بقليل", "ليلة", "فيما", "الرجل"}


def cut_tail(name: str) -> str:
    w = name.split()
    k = next((i for i in range(1, len(w)) if w[i] in TAIL and w[i - 1] not in ("بن", "ابن", "أبو", "أبي", "بنت", "أم") and w[i + 1: i + 2] not in (["بن"], ["الدين"], ["الدولة"])), None)
    if not k or k == 1 and w[0] in TITLE or set(w[k + 1:]) & {"بن", "ابن", "أبو"} and w[k] != "عليه":
        return name  # "رئيس دمشق أبو المعالي أسعد بن المظفر": the full name is still to come
    return trim(" ".join(w[:k]))


# "وابن حيويه، وأبي الطاهر", "وابن الطلاية وتفقه": the end of a list of teachers
NOT_MAN = re.compile(r"(?:ابن|أبو) [ء-ي]+،? (?:وأبي|وغيره|وغيرهما|وغيرهم|وتفقه|وسمع|سنة|شيخ الحنابلة، وصلى)(?=[\s،.])")


def after_office(s: str) -> str:
    """"عالم أهل الكوفة أبو زكريا يحيى بن أبي زائدة": the name behind the office."""
    w = s.split()
    n = [norm(x) for x in w]
    if n[0] == "صاحب" and n[1:2] in (["النبي"], ["رسول"]):
        k = next((i for i in range(2, len(w)) if n[i + 1: i + 2] == ["بن"] or n[i] == "ابو"), 0)
        return " ".join(w[k:])
    if n[0] not in ROLE or n[0] in ("اخو", "جد", "والد", "عم", "والده", "سبط", "ولد", "حفيد", "زوجه", "امه", "غلام") or n[0] in READ.ism or len(w) > 1 and n[1] in ("الدين", "الدوله", "الاسلام") and n[0] not in ("شيخ",):
        return s
    for i in range(1, min(len(w), 14)):
        if i > 1 and i + 1 < len(w) and w[i] in TITLE and w[i].startswith("ال") and n[i] in ROLE_THE and w[i - 1] not in TITLE:
            return " ".join(w[i + 1:])  # "زاهد الإسكندرية الشيخ ياقوت"
        if n[i] in ("ابو", "ام", "ابن") or n[i + 1: i + 2] in (["الدين"], ["الدوله"]) or (n[i] in READ.ism or n[i + 1: i + 2] == ["بن"]) and n[i - 1] not in ("بن", "ابن", "ابي", "عبد", "بني", "ال"):
            if n[i] in ("امام", "الجماعه", "القضاه") or w[i - 1] in ("بن", "ابن"):
                continue
            return " ".join(w[i:])
    return s


TELLS = re.compile(r"\s(?:روى|روي|سمع|عن|ولد|وله|حدث|قال|قرأ|وكان|كان|توفي|مات|قتل|له|الذي|وهو|أخذ|تفقه|درس|من)\s")


def deeper(name: str, known: str | None, first: str) -> tuple[str, str | None]:
    """The full name behind titles and offices: "الإمام شيخ الإسلام خطيب العقيبة
    صدر الدين سليمان بن …", "الخشوعي مسند الشام أبو طاهر بركات بن إبراهيم"."""
    s = re.sub(r"\s+", " ", re.sub(r"[،,.\"()]", " ", first[:230]))
    if m := TELLS.search(s, len(name)):
        s = s[: m.start()]
    p = proper(s)
    w = s.split()
    if w[1:2] in (["الدولة"], ["الدين"]) and p is None:
        return name, known
    if p is not None:
        k = len(s[:p].split())
    else:
        k = next((i for i in range(1, len(w) - 2) if w[i + 1] in ("الدين", "الدولة")), None)
        if k is None or " " in name and name.split()[0] not in TITLE and norm(name.split()[0]) not in ROLE:
            return name, known
    # back over "صدر الدين", "أبو طاهر", "أبو عبد الله" and nisbas
    while True:
        if k >= 2 and w[k - 1] in ("الدين", "الدولة") and w[k - 2] not in ("بن", "ابن"):
            k -= 2
        elif k >= 2 and w[k - 2] in ("أبو", "ابو") and w[k - 1] != "عبد":
            k -= 2
        elif k >= 3 and w[k - 3] in ("أبو", "ابو") and w[k - 2] in ("عبد", "عبيد"):
            k -= 3
        else:
            break
    j = k
    while j and (w[j - 1] in TITLE or w[j - 1] == "ملكهم"):
        j -= 1
    if j > 1 and w[j - 1] == "الملك" and w[j - 2] in ("بن", "ابن"):
        return name, known
    if j and w[j - 1] in ("بن", "ابن", "أخو", "ولد", "أبي", "بنت", "والد", "سبط", "صاحب", "مولى", "عم", "خال", "جد", "تلميذ", "طواشي", "فتى", "مملوك", "عن", "وابن", "أخي", "زوجة", "زوج"):
        q = next((i for i in range(j) if w[i] == "أبو"), None)
        if q and (norm(name.split()[0]) in ROLE or name.split()[1:2] == ["الدين"]):  # "مظفر الدين صاحب إربل … أبو سعيد كوكبوري ابن الأمير …"
            return trim(upto(" ".join(w[q:]))), known
        return name, known
    full = trim(upto(" ".join(w[k:])))
    if not full:
        return name, known
    short = trim(name)
    if short.startswith(("ابن ", "أبو ")) or short.startswith("ال") and " " not in short and short not in TITLE:
        known = short
    return full, known


def name_of(head: str) -> tuple[str, str | None]:
    """The name as the book gives it, and the short form before it if any."""
    head = re.sub(r"\bوهو(?=[ء-ي]{4})", "وهو ", head)
    head = re.sub(r"(?<!\sالمصري)، (?=بن\s)", " ", head)  # "أبو الحسين عمر، بن قاضي القضاة"
    head = re.sub(r"، وقيل [ء-ي]+(?= بن\s)", "", head)
    first = re.split(r"(?<!قاضي القضاة)[.؟!:]\s", head + " ")[0]
    if first in TITLE or first.startswith("ال") and " " not in first or re.fullmatch(r"\S+ الكبير|قاضي القضاة", first):
        first = re.split(r"[.؟!]\s", re.sub(r"[.:](?=\s)", " ", head, count=1) + " ")[0]  # "والحربي: أبو الحسن علي …"
    rest = re.split(r"[.؟!:]\s", head[len(first) + 2:] + " ")[0]
    if len(first.split()) < 6 and proper(first) is None and first.startswith(("أبو ", "ابو ", "ابن ", "وأبو ")) and " " in rest and not re.match(r"(?:و|قال|روى|سمع|أحد|له|كان|صاحب|توفي|من|في|مات|حدث|ولي)", rest) \
            and proper(" ".join(rest.split()[:5])) is not None:
        first = f"{first} {rest}"  # "أبو زرعة. عبيد الله بن عبد الكريم"
    elif re.fullmatch(r"ال\S+[يى] (?:قاضي|صاحب|شيخ|محدث|مقرئ) \S+", first) and rest.startswith("أبو ") and proper(rest) is not None:
        first = f"{first}، {rest}"  # "الواقدي قاضي بغداد. أبو عبد الله محمد بن …"
    first = re.sub(r"\s(?:صلى الله علي[هة] وسلم|رضي الله عنه(?:ما|ا)?)", "", first)
    first = re.sub(r"[\"()\[\]*]|(?<=\s)-\s[^-]{1,60}\s-(?=[\s،])", " ", first)
    segs = [re.sub(r"\s+", " ", s).strip(" .-:") for s in re.split(r"[،,؛]", first)]
    segs = [s for s in segs if s][:7]
    while len(segs) > 1 and (set(segs[0].split()) <= TITLE and segs[1].split()[0] not in ("في", "وله", "وكان") or segs[0] in ("قاضيها", "كان")):
        segs.pop(0)  # "القدوة العارف، خير النساج أبو الحسن"
    if segs[0].startswith("وخطيبها "):
        segs[0] = segs[0][1:]
    if not segs:
        return "", None
    segs[0] = after_office(segs[0])
    name, known, lead = "", None, upto(segs[0])
    if not lead:  # "نائب طرابلس كشتيه الناصري"
        lead = segs[0] if len(segs[0].split()) < 6 else " ".join(segs[0].split()[:4])
    pick = 0
    if m := REGNAL.match(segs[0]):  # "المعتمد على الله وله خمسون سنة"
        lead = upto(segs[0][m.end():]).strip()
        lead = f"{m.group()} {lead}".strip()
    if proper(lead) is None:
        for i, s in enumerate(segs[1:6], 1):
            t = upto(s)
            if proper(t) is not None and not re.match(r"(?:و|عن|سمع|أخو|والد|ابن أخ|من|في|ف)(?:\S* )?", t.split()[0] + " ") and not re.search(r"\s(?:عن|سمع|من)\s", s[: s.find(t) + 1]):
                name, pick = t, i
                break
        if not name and not REGNAL.match(segs[0]):  # "واسمه طيفور ابن عيسى"
            m = re.search(r"\s?(?:و?[اأ]سمه|و?[اأ]سمها|وهو|وهي|(?<=\.\s)هو)\s+((?!من |أحد |ابن |آخر |والد |أخو |في |أول |الذي |صاحب )[^،.]{3,90})", head[:260])
            if m:
                t = trim(upto(after_office(m.group(1))))
                if (proper(t) is not None or "سم" in m.group(0)[:8]) and len(t) > 2:
                    name, pick = t, -1
        if not name and norm(segs[0].split()[0]) in ROLE and not re.search(r"(?:الدين|الدولة|أبو|ابن|بن)(?:\s|$)", segs[0]) and not any(norm(x) in READ.ism for x in segs[0].split()):
            for i, s in enumerate(segs[1:3], 1):
                t = trim(upto(after_office(s)))
                if t.startswith("أبو ") or t.split()[1:2] in (["الدين"], ["الدولة"]) or t and norm(t.split()[0]) in READ.ism:
                    segs[i], name, lead, pick = t, t, "", i
                    break
    if name:
        head_part = trim(lead)
        name = trim(name)
        if (m := re.match(rf"({KUNYA}) (?:بن|ابن) ", head_part + " ")) and not name.startswith(("أبو ", "أم ")):
            name, known = f"{m.group(1)} {name}", head_part  # "أبو بكر بن السني، الحافظ أحمد بن محمد"
        elif head_part.startswith(("أبو ", "ابو ", "أم ")) and not name.startswith(("أبو ", "أم ")):
            name = f"{head_part} {name}"
        else:
            known = head_part
    else:
        name = lead
        # "ابن الأنماطي الحافظ تقي الدين أبو الطاهر إسماعيل بن …"
        p = proper(name)
        if p and (m := re.match(rf"({KUNYA}) (?:بن|ابن) (.*)$", name[:p].strip())):
            # "أبو يعلى بن الهبارية محمد بن محمد"
            known, name = trim(name[:p]), f"{m.group(1)} {name[p:]}"
        elif p and re.match(r"(?:ابن|بن)\s", name):
            w = name.split()
            k = next((i for i in range(2, len(w)) if w[i] in TITLE or i + 1 < len(w) and w[i + 1] == "الدين" or w[i] in ("أبو", "ابو") or norm(w[i]) in READ.ism and w[i - 1] not in ("عبد", "أبي", "بن", "ابن", "أبو")), None)
            rest = trim(" ".join(w[k:])) if k else ""
            if rest and proper(rest) is not None:
                known, name = trim(" ".join(w[:k])), rest
        name = trim(name)
    if proper(name) is None and pick == 0:
        name, known = deeper(name, known, first)
    if " " not in name:  # "مقسم مولى ابن عباس", "رضوان صاحب حلب"
        m = re.match(rf"{re.escape(name)}((?: (?:مولى|صاحب|عم|ملك|ولد|بن|ابن)) (?:ابن |أبي |بني |رسول |عبد |أم )?[ء-ي]+)", head)
        if m:
            name += m.group(1)
        elif (m := re.match(rf"{re.escape(name)}[،:]\s([^،:.]+)", head)) and (x := trim(upto(m.group(1)))) and re.match(r"أبو |ال\S+[ يى]|\S+ (?:الدين|الدولة|الملوك)", x + " "):
            name += " " + x  # "بركياروق: السلطان ركن الدين …"
    # the kunya and the nisba after a comma belong to the name
    k = pick
    while 0 <= k and k + 1 < len(segs) and k < pick + 2:
        t = trim(upto(segs[k + 1]))
        w = t.split()
        lead_w = next((x for x in segs[k + 1].split() if x not in TITLE), "")
        if t and lead_w == w[0] and (w[0] in ("أبو", "أم", "ابو") and " أبو " not in f" {name} " or NISBA.match(w[0]) and w[0] not in TITLE and len(w) < 5 and "بن" not in w):
            name += " " + t
            k += 1
        else:
            break
    name = cut_tail(re.sub(r"\s+", " ", trim(name.split(":")[0])).strip(" -.،"))
    if known and known.split()[0] in ("القضاة", "الإسلام", "المالكية"):
        known = None
    # "غازي السلطان سيف الدين صاحب الموصل وابن صاحبها قطب الدين مودود بن …": the first word is his name
    a = re.split(r"[\s،:.]", head)[0]
    if a not in name and a not in (known or "") and a not in TITLE and not a.startswith("ال") and norm(a) not in ROLE | KUN and (norm(a) in READ.ism or norm(a) in RARE or a == "آسية" or head.startswith("ألب أرسلان")) and head.split()[1:2] not in (["الدين"], ["الدولة"]):
        own = upto(segs[0]) if head.startswith(segs[0]) else a
        name, known = (own if " " in own else f"{a} {name}"), None
    w = name.split()
    k = next((i for i, x in enumerate(w[:3]) if x in TITLE), 0)
    if 0 < k < 3 and all(x.startswith("ال") for x in w[:k]):  # "القزويني العلامة رضي الدين …"
        j = k
        while j < len(w) and w[j] in TITLE:
            j += 1
        if len(w) - j > 2 and (w[j + 1] in ("الدين", "الدولة", "بن") or w[j] in ("أبو", "عبد")):
            name, known = " ".join(w[j:]), known or " ".join(w[:k])
    return name, known if known and known != name else None


# ---- reading the book -----------------------------------------------------------
# "…سمعه أبوه من وابن الحاجب العلامة": the rest of the sentence is lost and the next man begins
LOST = r"(?<=توفي إلى)\s+(?=والعماد\s)|(?<=\s(?:من|عن|بن|في))\s+(?=و(?:أبو|ابن|أم|ال[ء-ي]+|عبد|محمد|أحمد|علي)\s)|(?<=\sوعاش)\s+(?=وأبو\s)|(?:(?<=توفي)|(?<=توفي في))\s+(?=و(?:أبو|ابن|[ء-ي]+ (?:بن|الدين|غدي))\s)"
SENT = re.compile(LOST + r"|(?<=[.؟!])\s+(?!\d)|(?<=\S)\s+(?=وفيها[\s:،])|(?<=[.؟!] ms\d\d\d)\s+")


TITLE_LINE = re.compile(r"(?:وقعة|خلافة|بيعة|غزوة|وفاة|عام|حجة|طاعون|ثم بويع)\s[^.]{0,60}$")
VOLUME = re.compile(r"^(?:### \| |# العبر في خبر من غبر|.*ذيول العبر|# انتهى الكتاب)", re.M)  # title pages between the volumes


def years(text: str) -> list[tuple[int, str, int, int]]:
    """(year, heading, start, end) of the text under every year. A few headings
    were set inside a sentence of the year before, which ends where the year
    is written out again; the heading of 340 is missing."""
    heads = [(m.start(), m.end(), clean(m.group(1))) for m in re.finditer(YEAR_HEAD.pattern, text, re.M)]
    out: list[tuple[int, str, int, int]] = []
    year = 0
    for i, (_, end, title) in enumerate(heads):
        stop = heads[i + 1][0] if i + 1 < len(heads) else len(text)
        if v := VOLUME.search(text, end, stop):
            stop = v.start()
        year += 1
        plain = re.compile(r"^# (سنة [^\n.،]{3,30})$", re.M)
        for m in plain.finditer(text, end, stop):
            y = [v for v, *_ in years_in(m.group(1))]
            if y == [year] and out:  # what stands before it is the year before
                out[-1] = out[-1][:3] + (m.start(),)
                end = m.end()
            elif y == [year + 1]:
                out.append((year, title, end, m.start()))
                year, title, end = year + 1, clean(m.group(1)), m.end()
        out.append((year, title, end, stop))
    return out


def raw_prep(s: str) -> bool:
    return bool(re.search(r"\s(?:على|عن|من)\s", " ".join(s.split()[:6])))


def joined(line: str, a: int, b: int, year: int) -> list[int]:
    """Where the next man follows inside a sentence, the full stop being lost:
    "توفي في شعبان عن بضع وسبعين والصاحب فتح الدين محمد ابن …". Looked for only
    in 401-700, and never where teachers or relations are being listed."""
    if not 400 < year < 701:
        return []
    out, frm = [], a
    for m in re.finditer(r"\s(?=و(?:أبو|ابن|ال[ء-ي]+|[ء-ي]+ (?:بن|الدين))\s)", line[a:b]):
        at = a + m.start()
        before, after = clean(line[frm:at]), clean(line[at:b])
        w, r = [norm(x) for x in after.split()], after.split()
        if len(before.split()) < 3 or not READ.starts([w[0][1:]] + w[1:], [r[0][1:]] + r[1:], 0) or goes_on([w[0][1:]] + w[1:]):
            continue
        if w[0].startswith("والد") or HEAD.match(before) or re.match(r"وابن \S*(?:ها|هم)[\s،]", after) or re.search(r"أبو \S+$", before) \
                or not (proper(before) is not None or re.match(r"و?(?:توفي|توفيت|مات|ماتت|عاش|عاشت|كتب وحصل|لم يرو)\s", before) or re.search(r"شيوخه \S+ \S+ \S+$", before)):
            continue
        near = [norm(x) for x in re.split(r"[،.]", after)[0].split()]
        if not set(near[1:9]) & {"بن", "ابن"} or set(near[1:5]) & {"علي", "عن", "من", "فاكثر"} and raw_prep(after) or w[1] == "بن" and w[0][1:] not in READ.ism:
            continue
        if re.match(r"و?(?:توفي|توفيت|مات|ماتت|عاش|عاشت|قتل)\s", before):
            known = re.sub(r"\b(?:من|عن)(?= (?:ذي|ربيع|شعبان|رجب|شوال|رمضان|صفر|جمادى|المحرم|السنة|العام|\S*(?:ين|ون|سنة|ست|سبع|ثمان|تسع|خمس|أربع|بضع|نيف|إحدى|اثنت|ثلاث)))", " ", before)
        else:
            known = before
        if re.search(r"(?:^|\s)(?:و|ف)?(?:من|عن|سمع|سمعت|سمعه|روى|روت|أجاز|له|لها|لقي|أخذ|قرأ|قرأت|تفقه|صحب|على|مثل|بين|حدث|حدثت|أخو|أخت|كان|وزر|مع|مدح|هو|إلى|رأى|أدرك|حضر|حضرت|والد|جد|قال|وثقه|ذكره|ولي|شيخنا|رثاه|آخر|ولد|ومن)\s", " " + known + " "):
            continue
        out.append(at + 1)
        frm = at
    return out


def items(s: str) -> list[str]:
    """The names of a list: "عياش بن أبي ربيعة، وعكرمة ابن أبي جهل، …"."""
    name = r"(?=(?:أبو|ابو|أم|عبد|[ء-ي]+ (?:بن|ابن|بنت))\s)"
    return [x.strip() for x in re.split(rf"[،,.]\s*و{name}|\s(?<!\sعن )و{name}", s) if x.strip()]


def main() -> None:
    isms = first_words()
    global READ
    sys.stdout.reconfigure(encoding="utf-8")
    raw = next(SRC.glob("0748Dhahabi.CibarFiKhabar*")).read_text(encoding="utf-8").split("#META#Header#End#")[1]
    text = raw.replace("\n~~", "   ")
    RAW[0] = text
    READ = Reader(clean(re.sub(r"[#~]", " ", text)))
    out: list[dict] = []
    left: list[str] = []
    seen: Counter = Counter()
    for year, title, start, end in years(text):
        cur: dict | None = None
        state, dead = "", False
        for pm in re.finditer(r"[^\n]+", text[start:end]):
            line = pm.group()
            if line.startswith("### |||"):
                cur, state = None, "month"
                left.append(clean(line[7:]))
                continue
            if line.startswith("PageV"):
                continue
            pos = start + pm.start() + (2 if line.startswith("# ") else 0)
            line = line[2:] if line.startswith("# ") else line
            if year < 100 and TITLE_LINE.match(clean(line)):
                cur, state = None, "event"
                left.append(clean(line))
                continue
            cuts = [0] + [m.end() for m in SENT.finditer(line)] + [len(line)]
            lost = {k for a, b in zip(cuts, cuts[1:]) for k in joined(line, a, b, year)}
            cuts = sorted(set(cuts) | lost)
            if "--joined" in sys.argv:
                for k in sorted(lost):
                    print("JOINED", year, clean(line[max(0, k - 70):k]), "@@", clean(line[k:k + 90]))
            prev = ""
            fresh = True  # no words of this paragraph read yet
            for a, b in zip(cuts, cuts[1:]):
                sent = clean(line[a:b])
                if not re.search(r"[ء-ي]", sent):
                    if cur and sent and not fresh:
                        cur["parts"][-1] += sent if sent in ".؟!" else " " + sent
                    continue
                kind, at = opening(sent, fresh or a in lost or bool(re.search(r"\s(?:من|عن|بن|في|وعاش|توفي|توفي إلى)$", " " + prev)), state, dead, year)
                if kind == "event" and not fresh and prev and not re.search(r"[.؟!»\"]$", prev) and sent.startswith("وفيها") and cur and not re.match(r"وفيها (?:أخذ|سار|ولي|ك)", sent):
                    kind = "more"  # "صنف التصانيف … وفيها أشياء منكرة"
                if kind in ("person", "maybe") and cur and (NOT_MAN.match(sent[at:]) or re.search(r"\s(?:بن|ابن)$", cur["parts"][-1]) and not sent.startswith("و")):
                    kind = "more"  # the second: "نصر بن محمد بن / محمد بن عبد الكريم", one name in two paragraphs
                if kind == "event" and cur and re.match(r"وفي سنة |و?فيه (?:ضعف|لين|تشيع|جبروت|كرم)", sent):
                    kind = "more"  # another year of the same man's life
                if kind in ("maybe", "more") and year > 400 and not fresh and cur and re.match(r"و(?!ابن|أبو)[ء-ي]+ بن [ء-ي]+ بن ", sent):
                    kind, at = "person", 1
                if kind == "maybe":
                    # inside a paragraph "وأبو فلان" may go on with a list of teachers
                    kind = "person" if year <= 200 and not re.search(r"\b(?:عن|سمع|من|عنه|لقي|مثل|بين)\b", prev) else "more"
                listed = THEM.search(sent) if kind != "event" and re.search(r"قتل|استشهد|توفي|مات|منهم", prev[-160:] + " " + sent) else None
                if kind == "roll":
                    cur, state = None, "roll"
                    left.append(sent)
                elif listed and re.search(r"قتل|استشهد|توفي|مات", (prev[-160:] + " " + sent[: listed.end()])) and year < 200:
                    left.append(sent[: listed.end()])
                    for it in items(sent[listed.end():]):
                        cur = {"year": year, "title": title, "pos": pos + a, "at": 0, "parts": [it], "verb": "", "list": True}
                        out.append(cur)
                    state, dead = "person", True
                elif kind == "person" and cur and cur.get("list") and at < 2 and len(items(sent[at:])) > 1:
                    for it in items(sent[at:]):
                        cur = {"year": year, "title": title, "pos": pos + a, "at": 0, "parts": [it], "verb": "", "list": True}
                        out.append(cur)
                elif kind == "person":
                    cur = {"year": year, "title": title, "pos": pos + a, "at": at, "parts": [sent], "verb": sent[:at]}
                    out.append(cur)
                    state, dead = "person", True
                elif kind == "event":
                    cur, state = None, "event"
                    left.append(sent)
                elif cur:
                    if fresh:
                        cur["parts"].append(sent)
                    else:
                        cur["parts"][-1] += " " + sent
                else:
                    left.append(sent)
                fresh = False
                prev = sent
    recs = []
    for r in out:
        body = "\n".join(r["parts"])
        head = body[r["at"]:].replace("\n", " ")
        name, known = name_of(head)
        pg = PAGE.search(text, r["pos"]) or list(PAGE.finditer(text))[-1]
        vol, page = map(int, pg.groups())
        base = f"{WORK}-v{vol:02d}-p{page}"
        seen[base] += 1
        fem = bool(re.match(r"(?:أم|بنت|ست|ابنة|شيخة)\s|\S+(?: \S+)? (?:بنت|ابنة|ابنت)\s", name) or set(map(norm, r["verb"].split())) & (FEM | {"و" + f for f in FEM})
                   or re.search(r"(?:^|\n|\. )و?(?:توفيت|روت|عاشت) ", body))
        if not fem and not re.match(r"\S+ الدين (?!ابن |بن )", name):
            name, lead = real_name(name, isms)
            known = known or lead
        rec = {"id": base + (f"-{seen[base]}" if seen[base] > 1 else ""), "work": WORK, "num": None, "vol": vol, "page": page,
               "female": fem, "sigla": [], "name": name, "header": head[:300], "section": [r["title"]], "nazil": None,
               "deaths": dated(r["parts"], DEATH_RE)[:8], "births": dated(r["parts"], BIRTH_RE)[:4], "death_range": [r["year"], r["year"]]}
        if known:
            rec["known_as"] = known
        for d in rec["deaths"]:
            with_century(d, rec["death_range"])
        rec["chars"], rec["text"] = len(body), body
        recs.append(rec)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in recs:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")

    def letters(s: str) -> int:
        return len(re.findall(r"[ء-ي]", s))

    share = sum(letters(r["text"]) for r in recs) / letters(clean(re.sub(r"#|~~", " ", text)))
    print(f"{WORK}: {len(recs):,} people, {share:.1%} of the text, {sum(' ' not in r['name'] for r in recs)} with one name only, "
          f"{sum(r['female'] for r in recs)} women, {sum(bool(r['deaths']) for r in recs):,} with a year of death in the text")
    if "--events" in sys.argv:
        print("\n".join(left))


if __name__ == "__main__":
    main()
