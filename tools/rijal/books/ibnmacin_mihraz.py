# -*- coding: utf-8 -*-
"""
Split Ibn Muhriz's Maʿrifat al-rijal (questions to Yahya ibn Maʿin, d. 233)
into one record per statement about a person. No model.

The book: what Ahmad ibn Muhammad ibn al-Qasim ibn Muhriz heard from Yahya, and
in the last part from Ali ibn al-Madini, Abu Bakr ibn Abi Shayba, Ibn Numayr and
others. The file has no numbers and no headings: the statements run on within
the page, so one man comes back in many places and gets a record each time.

How it is cut. A statement starts where the student names his source again:
"سمعت يحيى يقول", "وسألت يحيى عن", "وسئل يحيى", "قيل ليحيى", "سمعت عليا",
"حدثنا يحيى" … A few pages turn it round, "أبو فلان اسمه فلان سمعت يحيى يذكر
ذلك"; there the name in front opens the statement.

The person is read from the form of the question or saying: the name after
"عن", "وذكر", "وقيل له", "يقول", "يقول كان", "لم يسمع" …, up to the first word
that cannot belong to a name. A kunya takes the name given in the answer
("قلت اسمه قال …"); its first word is put in the nominative. In a comparison
or a question "did A hear from B" it is A, the one asked about; in "I saw no one
better than X" or "X died in the year …" it is X.

Left out: the book's own chain ("أخبرنا أحمد حدثنا جعفر …"), leaf numbers,
the hearing notes at the end, hadiths, legal opinions, most anecdotes told
with a chain, and statements that name nobody at the start.

The text is third-party (OpenITI, CC BY-NC-SA 4.0) and stays outside git.

Usage:
    python -X utf8 tools/rijal/books/ibnmacin_mihraz.py            # write
    python -X utf8 tools/rijal/books/ibnmacin_mihraz.py --left     # show what is left out
"""

from __future__ import annotations

import json
import re
import sys
from bisect import bisect_right
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, dated, fold  # noqa: E402
from split_works import first_words  # noqa: E402

WORK = "ibnmacin_mihraz"
REPO = Path(__file__).resolve().parents[3]
SRC = REPO / ".rijal-sources" / "openiti" / "0233YahyaIbnMacin.MacrifatRijal.Shamela0000101-ara1"
OUT = REPO / ".rijal-sources" / "derived" / "works" / f"{WORK}.jsonl"

W = r"(?<!\S)"  # start of a word
E = r"(?!\S)"  # end of a word
YA = r"(?:يحيي|يحي|بحبي|يجيي)(?: ا?بن معين|(?! ا?بن (?!عون)| القطان| يعني القطان))"
AGAIN = r"(?: مره(?: اخري)?)?"
# the other teachers of the last part, always heard directly
ELSE = (r"(?:عليا|علي ا?بن المديني|ابا بكر ?ا?بن ابي شي?بي?ب?ه|ابا بكر|ابا عبد الرحمن محمد ا?بن عبد الله بن نمير|"
        r"ابن (?:ال)?نمير|عثمان بن ابي شيبه|ابا خيثمه|ابي خيثمه|احمد بن حنبل|حبيش بن مبشر|عبد الله بن رومي(?: اليمامي)?)")
HEAR = r"(?:سمعت|سنعت|سكعت|سمهت|سالت)"
CHAIN = re.compile(  # the book's own chain, at the head of every quire
    W + r"(?:(?:اخبرنا|انبانا) (?:ابو العباس )?(?:احمد|الفزا[زر]ي)(?: بن محمد الفزاري)?(?: قال:?)? ?حدثنا (?:ابو الفضل )?(?:جعفر|ابو العباس)"
    r"(?:(?! قال (?:و?(?:سمعت|سالت|سئل|حدثنا يحيي|قيل|قلت|حدثني))).){0,170} قال|حدثنا ابن محرز قال|"
    r"اخبرنا ابو عمر محمد بن عباس.{0,420}?بن محرز قال)" + E)
OPEN = re.compile(
    W + r"(?:قال )?(?:"
    rf"(?P<hear>و?{HEAR}{AGAIN} ?(?:{YA}|ابن معين)|و?رايت {YA}|و?وجدت في كتابي عن {YA})|"
    rf"(?P<ask>و?سئل {YA}|و?(?:قيل|قلت) ليحيي(?: بن معين)?)|"
    rf"(?P<else>و?{HEAR} {ELSE})|"
    rf"(?P<lost>{YA}(?= (?:و(?:قلت|قيل) له|وسئل|وسالته) )|ويحيي(?= اشعت الذي)|سمعت(?= مالك النخعي ايش))|"  # the print lost "سمعت"
    rf"(?P<tell>و?(?:حدثنا|حدثني|حدقنا|حجثنا) {YA})|"
    rf"(?P<third>و?(?:حدثنا|حدثني|سمعت|سالت)(?= [ء-ي]))|"
    rf"(?P<again>و?سالته(?: انا)? عن)"
    r")" + E)
# a few statements open with the name alone and the source comes after it: found by reading
TURNED = re.compile(W + r"(?:ابو طلحه الانماري|زكريا بن سياه|ابو الزاهريه|ابو كدينه|زهره بن معبد(?= يكني)|يزيد بن كيسان اليشكري|سعيد بن المسيب(?= يكني)|هارون بن المغيره الرازي|عبد الله بن ابي الهذيل)" + E)
CLOSE = re.compile(W + rf"و?(?:سمعت|حدثناه|حدثنا) (?:{YA}|{ELSE}) (?:يذكر(?:ه)? ذلك|يقول ذلك|يذكره)" + E)

# sayings and hadith talk that name a man without being about him: found by reading
TALK = re.compile(W + r"(?:يقول ل(?:يحيي|حبيش)|من اعتدل يوماه|رغيفي شعير|لا تمكن رجلا|ان عليا افضل من ابي بكر|اسم العصا|تفوته الصلاه)" + E)
# the man asked about, inside a longer story: found by reading
ABOUT = re.compile(W + r"(?:فان اتيتم|سالت ابا عوانه عن|وقيل سفيان يعني الثوري عن اسم)" + E)

KUNYA = {"ابو", "ابا", "ابي", "ام"}
BIN = {"بن", "ابن", "بنت", "ابنه"}
SLAVE = {"خير", "ربه", "مناف", "شمس", "كلال", "يزيد", "قيس", "ياليل", "العزي"}
KIN = {"اخي", "اخت", "بنت", "عم", "ام", "عمه", "خال"}
# words that open or continue a sentence, never a name
NOT = set("""فقال قال يقول قالت قيل قلت فقيل فقلت وقال وقيل وقلت سمعت وسمعت سالت وسالت سئل وسئل سمع يسمع حدث يحدث حدثنا حدثني حديث احاديث
حديثه الحديث الاحاديث روي يروي رواه راي راه لقي ادرك كان كانت كانا كانوا يكون ليس ليسا ليست لم لا ما من عن علي_ الي الا ان اذا اذ اي ايش ايما
ايهما احب اثبت اوثق اكبر اصغر اعلم اضعف افضل اقدم احفظ خير شر هو هي هما هم هذا هذه ذاك ذلك تلك هؤلاء الذي التي الذين اللذين ثقه ثقات ثبت ضعيف
كذاب صدوق صالح_ متروك منكر مرسل شيخ رجل امراه قوم قد لو ثم او ام_ مع كل بعض غير عند عنده عنه عنها عنهم له لها لهم لي لك لنا به بها فيه فيها
نعم بلي مات ماتت توفي ولد ولدت قتل كنيته يكني اسمه اسم يسمي يقال كيف اين متي لقيت رايت كتب كتبت كتبنا اتيت كنت كنا انا انت نحن انه انها
انهم انما كانه يعني وهو وهي وكان وكانت وليس ولم ولا وقد وما ومن وعن وعنه وانما وانه وله ولكن ولكنه فكان فلم فلما فهو جاء ذهب خرج دخل قدم
قرا اخذ جعل اراد اخبرنا اخبرني ضرب ترك تركوا كوفي بصري مدني مديني مكي شامي مصري واسطي حمصي بغدادي خراساني يماني جزري دمشقي في علم اهل
اصحاب صاحب اخو اخ عم مولي قاضي امام اليه اليهم اليك منه منها منهم شيء شيئا بشيء كتاب كتابه كثير_ بعد قبل حين يوم سنه شعر العلم القران
النبي رسول الناس القوم اليوم الساعه الامس امس اليوما يوما مره اخري نحو نحوا مثل مثله جميعا وحده ايضا فقط قط ابدا اليس الله لله والله الايمان
السنه البصره الكوفه المدينه مكه بغداد واسط الشام مصر المسلمين تسال تعرف تعرفه تعرفهم يعرف اعرفه نعرفه وانا فانا بن_ ابيه ابوه ابنه_ امه جده اخوه
ان اني انك لان لانه لما كما كم اما اياي هات هكذا هل هنا ههنا يا ياابا مرجيء قدري يشتم يضع يكذب يحفظ يخطيء يذكر يذكره بلغني زعم زعموا
وابو وابن وابي وابا وعبد حدثكم لقد لقن الحسنات سفره الثبت الثقه الكذاب الضعيف الشيء اليسير الكبير_ الرجل الشيخ المراه السماع الكتاب الكتب
احد احدا بالكوفه بالبصره بالمدينه كتبوا اول يسلم ينشد احفظوا نقله يعطي حدثتني وساله ساله واستفهمه استفهمه اري اراه اراها اصاب جاءني استاذن اخرجني
اغمز انحدرت طائي سالنا الصائم الزكاه زكاه طير المحرم الكلام يقدم كويس فاذا واذا فان وان ترون تحفظ يقولان وكلاهما كلاهما لااعرفه لاادري اعني وبعده مشايخ وقراءه
اخبركم وحدثنا حدثناه وحدثني غيره وغيره واحد كلهم كلها كله مشهور معروف مجهول هاهنا ومات وذكر ذكر وذكروا وروي وحدث وسالته سالته لان واسمه واحسبه
""".split())
NOT = {w for w in NOT if not w.endswith("_")} | {"العصا", "النسب", "الحافظ", "المهاجرين"}
VERDICT = set("""ثقه ليس لم لا كذاب ضعيف صدوق كان ما ثبت صالح لا_ يحدث روي يروي حدث اسمه هو شيخ كوفي بصري مدني مكي شامي مصري سمع قد لقي راي
يكني احب اثبت اوثق اكبر من مات اخو صاحب الذي هذا منكر متروك كيف ثقات رجل عن ابو مديني كنيته وكان ويحدث بن ابن اعلم يخطيء كذابا""".split())
# names that are common words too: taken as names only after "بن"
FATHER = set("""معروف صالح كثير شيخ قيس ثبت بشر حرب سلم شعبه هلال محمد عم مبارك عون حي سعد سعيد حسن علي عمر رجاء زيد شريك صبيح ام اسماء
مجاهد واسط سابق حبيب خير حكيم سيف مالك ذر قدامه نصر موسي عيسي اسد مره واحد كعب وهب سمعان ثابت كيسان ورد امامه مشهور جابر""".split())
# in front of a name inside a saying
LEAD = re.compile(
    r"^(?:(?:(?:و|ف)?(?:كان(?: و?الله)?|قد كان|لقد كان|مات|ماتت|توفي|ولد|قتل|هذا|اما|انما كان|سمع|لم يسمع(?: من)?|ما سمع|لم يلق|لم ير|ما راي|"
    r"راي|لقي|لم يلقي|ما لقي|لم يحدث|لم يكن(?: عند)?|ما كان|ما روي|لم يرو|روي(?: عن)?|حدث(?: عن)?|يحدث|قد رايت|قد سمع|قد راي|رايت مع|رايت|ما رايت|كتبت عن|ما كتبت عن|"
    r"ما كتبنا عن|كتبنا عن|قد كتبت عن|سمعت من|قد سمعت من|لم اسمع من|اسم|ليس|لو كان|ترك|كنا عند|كنت عند|جاء|وثقه|وكان|هؤلاء|اتيت|اتينا|شهدت|سقط|اختلط|كذب|رحم الله|"
    r"قيل|يقال|هجا|انما ترك|ما اختلط|صام|مر|دخلنا علي|كان يقال|مرسلات|ما اتيت|لم يرو|لم يرد|قالوا ان|قالوا|لما قدم|لما مات|غزا|سال|كان صاحبنا|له|لم يدرك|جاءني|استاذن|لم ار|ما ترك|ادرك|قدم|يقولون|زعموا ان|زعم ان|بلغني ان|بلغني عن|بلغ|ذكر|ان|كانت|احاديث|حديث|سماع|اصحاب))\s)+")
# talk about oneself: the speaker is the person
SELF = re.compile(r"^(?:انا )?(?:(?:و?الله )?(?:و?ما|لم|قد|لقد|ربما) )?(?:كنت|كتبت|اكتب|رايت|ولدت|سمعت(?! انه)|لقيت|اتيت|جلست|جالست|قدمت|ادركت|طلبت|حفظت|"
                  r"استودعت|اخرجني|سالنا|سالت|دخلت|اختلفت|حججت|كنا|كتبنا|اسمع|حدثت|شككت|دلست|قعدت|خرجت|اخذت|قرات|عرضت|صحبت)" + E)
SAID = re.compile(r"^(?:وحدثنا|وحدثني|قال لي|قال لنا|قال قال|وقال|قال|زعم|ذكر|سمعت|حدثنا|حدثني|حدثناه|اخبرني|اخبرنا|كان)\s")

JUDGED = re.compile(W + r"(?:ثقه|ثبت|ليس ب[ء-ي]+|ليس هو|ليس هم|ليس له|لم|لا باس|لا اعرفه|ضعيف|صدوق|احب|اوثق|اثبت|اعلم|معروف|هو|وهو|اسمه|مرسل|شيخ|كوفي|بصري|مدني|سمع|لقي|يحدث|حدث|روي|يروي)" + E)
FIRST: set[str] = set()


class Text:
    """The book as words: as printed, folded, and the page each stands on."""

    def __init__(self, raw: str):
        self.words: list[str] = []
        self.f: list[str] = []
        self.pages: list[tuple[int, int]] = []
        self.break_: set[int] = set()  # words that open a page
        raw = raw.split("#META#Header#End#")[1].split("### | آخر كتاب")[0]
        raw = re.sub(r"(?m)^(?:~~|### \|.*$|#(?= ))", " ", raw)
        raw = re.sub(r"\bms\d+\b", " ", raw)
        start = 0
        for m in re.finditer(r"PageV(\d+)P(\d+)", raw):  # the mark stands at the foot of its page
            self.add(raw[start: m.start()], (int(m.group(1)), int(m.group(2))))
            start = m.end()
        self.add(raw[start:], (2, 245))
        self.at: list[int] = []
        pos = 0
        for w in self.f:
            self.at.append(pos)
            pos += len(w) + 1
        self.flat = " ".join(self.f)

    def add(self, s: str, page: tuple[int, int]) -> None:
        s = s.replace("الا حمر", "الاحمر").replace("#", " ").replace("…", " ").replace(":", ": ")
        s = re.sub(r"/?\d+\s?(?:[أإاب](?=[/\s]|أخبرنا|سمعته))?\s?/?", " ", s)  # leaf numbers "7أ/", "/4/"
        self.break_.add(len(self.words))
        for w in s.split():
            for part in GLUED.get(fold(w), (w,)):
                f = fold(re.sub(r"[^\u0621-\u0652]", "", part))
                if f:
                    self.words.append(part)
                    self.f.append(TYPO.get(f, f))
                    self.pages.append(page)

    def index(self, pos: int) -> int:
        return bisect_right(self.at, pos) - 1

    def said(self, a: int, b: int) -> str:
        return " ".join(self.words[a:b])


# words run together in the print, taken apart
GLUED = {"قالوسمعت": ("قال", "وسمعت"), "احمدبن": ("احمد", "بن"), "بشربن": ("بشر", "بن"), "عنهفقيل": ("عنه", "فقيل"), "بخيرسمعت": ("بخير", "سمعت"),
         "ابوسفيان": ("ابو", "سفيان"), "ابوبكر": ("ابو", "بكر"), "يحييبن": ("يحيى", "بن"), "سمعتيحيي": ("سمعت", "يحيى"), "وسمعتيحيي": ("وسمعت", "يحيى"), "حدثناابوالعباس": ("حدثنا", "ابو", "العباس"),
         "جعفرحدثنا": ("جعفر", "حدثنا"), "داودالاودي": ("داود", "الاودى"), "ابا بكروقيل": ("ابا", "بكر", "وقيل"),
         "بكروقيل": ("بكر", "وقيل"), "الملائفقال": ("الملائى", "فقال"), "عمروبن": ("عمرو", "بن"), "بكربن": ("بكر", "بن"),
         "اومحمد": ("او", "محمد"), "عمروقال": ("عمرو", "قال"), "محمدعن": ("محمد", "عن"),
         "لهحميد": ("له", "حميد"), "لهالخفاف": ("له", "الخفاف"), "الحمانياول": ("الحمانى", "اول"), "الكنودالذي": ("الكنود", "الذى"),
         "عمربن": ("عمر", "بن"), "هبيرهبن": ("هبيرة", "بن"), "كثيرعطاء": ("كثير", "عطاء"), "هوقال": ("هو", "قال"), "لاقلت": ("لا", "قلت"),
         "ماترك": ("ما", "ترك"), "مارايت": ("ما", "رايت"), "عنابي": ("عن", "ابى"), "عمرابن": ("عمر", "ابن"), "بنعبد": ("بن", "عبد"), "شبهعن": ("شيبة", "عن"),
         "ويقول": ("يقول",), "اوابو": ("او", "ابو")}

# misprints read as the word meant (the text keeps them)
TYPO = {"وشئل": "وسئل", "يقهل": "يقول", "بقول": "يقول", "ابيي": "ابي", "فقاال": "فقال", "بنا": "بن", "فقاتل": "فقال", "اعني": "يعني", "وقبل": "وقيل", "ابه": "ابو"}
# by-names that have the ism after them
LAQAB = {"سبلان", "دحيم", "درخت", "غندر", "بندار", "قراد", "عارم"}


def elem(f: list[str], i: int, end: int) -> int | None:
    """End of one element of a name at i: "محمد", "عبد الله", "أبي بكر"."""
    if i >= end:
        return None
    w = f[i]
    if w in KUNYA:
        if i + 1 < end and (f[i + 1] not in NOT or f[i + 1] in FATHER or f[i + 1] == "اخي"):
            return elem(f, i + 1, end) if f[i + 1] in ("عبد", "عبيد") else i + 2
        return None
    if w == "عبد" or w == "عبيد" and i + 1 < end and (f[i + 1].startswith("ال") or f[i + 1] in SLAVE) and f[i + 1] not in ("الذي",):
        return i + 2 if i + 1 < end and f[i + 1] not in NOT - {"الله"} else i + 1
    if w in ("ذو", "ذي", "ذا") and i + 1 < end:
        return i + 2
    if w in NOT or len(w) < 2 or w in BIN:
        return None
    return i + 1


def father(f: list[str], i: int, end: int) -> int | None:
    """The element after "بن": here words like معروف, صالح, كثير are names."""
    j = elem(f, i, end)
    if j is None and i < end and f[i] in FATHER:
        return i + 1
    return j


def is_first(w: str) -> bool:
    return w in FIRST or w in ("عبد", "عبيد")


def read_name(f: list[str], i: int, end: int, strict: bool) -> tuple[list[int], int, bool] | None:
    """The name at i: its word numbers, where it ends, whether it holds an ism.
    strict: the place does not vouch for a name, so its first word must."""
    a = i
    keep: list[int] = []
    ism = False
    w = f[i] if i < end else ""
    if w in KUNYA:
        j = elem(f, i, end)
    elif w in ("ابن", "بن", "بنت", "ابنه"):
        j = i + 1
        while j < end and f[j] in KIN:
            j += 1
        j = father(f, j, end)
    else:
        j = elem(f, i, end)
        if j is None:
            return None
        nxt = f[j] if j < end else ""
        nxt2 = f[j + 1] if j + 1 < end else ""
        ism = not w.startswith("ال") and w not in LAQAB or w in ("الحسن", "الحسين", "العباس", "الفضل", "القاسم", "الحارث", "الوليد", "الاسود", "الربيع",
                                              "الضحاك", "النعمان", "الحكم", "الحجاج", "المغيره", "الليث", "النضر", "المنهال", "العلاء",
                                              "المبارك", "المثني", "الهيثم", "الهياج", "المسيب", "السكن", "العوام", "الفضيل", "الجراح",
                                              "الزبير", "القعقاع", "الاشعث", "المختار", "المفضل", "المعافي", "العرباض", "الاحوص")
        if strict and not (is_first(w) or nxt in ("بن",) or nxt == "ابن" and nxt2 not in NOT or nxt == "يعني" and (nxt2 in BIN or is_first(nxt2)) or w in ("ذو", "ذي")
                           or nxt in VERDICT or nxt.startswith("ال") and nxt not in NOT and nxt2 in VERDICT | {"عن"} or w.startswith("ال") and (is_first(nxt) or nxt in VERDICT)):
            return None
    if j is None:
        return None
    keep += range(i, j)
    i = j
    while i < end and i - a < 24:
        w, n = f[i], (f[i + 1] if i + 1 < end else "")
        if w == "يعني" and (n in BIN or n in KUNYA or n.startswith("ال") and n not in NOT or not ism and is_first(n)):
            i += 1
            continue
        if w in BIN:
            j = i + 1
            while j < end and f[j] in KIN and j + 1 < end:
                j += 1
            j = father(f, j, end)
            if j is None:
                break
        elif w in KUNYA and n not in NOT and (f[a] not in KUNYA):
            j = elem(f, i, end)
            if j is None:
                break
        elif w.startswith("ال") and len(w) > 4 and w not in NOT:
            j = i + 1
        elif not ism and (is_first(w) or n in ("بن", "مولي") and i > a) and w not in NOT and f[a] != "ابن":
            j = elem(f, i, end)
            ism = True
            if j is None:
                break
        elif not ism and w in ("اسمه", "هو", "وهو", "واسمه", "اسمة") and (is_first(n) or i + 2 < end and f[i + 2] == "بن"):
            i += 1
            continue
        elif w == "مولي" and n and n not in NOT:
            j = i + 3 if n in ("بني", "لبني", "لابن", "لابي") and i + 2 < end else elem(f, i + 1, end)
            if j is None:
                break
            while j + 1 < end and f[j] in BIN and elem(f, j + 1, end):
                j = elem(f, j + 1, end)
        elif not ism and w == "صاحب" and n and n not in NOT:
            j = elem(f, i + 1, end)
            if j is None:
                break
        else:
            break
        keep += range(i, j)
        i = j
    return keep, i, ism


def find(t: Text, a: int, b: int, asks: bool = False) -> tuple[list[int], int, bool] | None:
    """The person a statement [a, b) is about; a stands after the source."""
    f = t.f
    rest = lambda i: " ".join(f[i:b])  # noqa: E731

    def skip(i: int, rx: str) -> int:
        m = re.match(rf"(?:{rx})(?!\S)", rest(i))
        return i + len(m.group(0).split()) if m else i

    i = a
    for _ in range(4):
        i = skip(i, r"و?انا اسمع|مره اخري|اخري|مره|يوما|غير مره|انا|و?انا عنده|بن معين|في هذا الموضع|يعني ا?بن معين")
    i = skip(i, r"ابا زكريا وانا خيثمه جميعا|وقيل بن معين")
    m = re.match(r"و?(?:قال له|قال لهما|ساله) (?!رجل|عن)", rest(i) + " ")
    if m:  # "وقال له فلان …": the asker, then what he asks about
        j = i + len(m.group(0).split())
        who = read_name(f, j, b, True)
        if who is None:
            return None
        i = who[1]
        i = skip(i, r"فقال|فقال له|قال")
        if i < b and f[i] == "عن":
            return ask(t, skip(i, "عن اسم|عن"), b, True)
        i = skip(i, r"(?:ايما|ايهما) (?:اكثر|احب اليك|اثبت)|اي شيء بلغنا? عن")
        return ask(t, i, b, False)
    # "حدثنا فلان عن أبي فلان، من هو؟"
    m = re.match(r"(?:(?:سالته )?(?:و?(?:قلت|قيل)(?: له)? )|)(?:حدث|حدثنا|روي) ", rest(i) + " ") if asks else None
    if m:
        n = read_name(f, i + len(m.group(0).split()), b, False)
        if n:
            return other_end(t, n, b, True) or n
    # "كان مالك ينقم على أبي الزناد": what Malik held against him
    m = re.match(r"(?:و?(?:قيل|قلت) له )?(?:ما )?كان مالك (?:يعني |اعني )?(?:ا?بن انس )?(?:تقم|ينقم) علي ", rest(i) + " ")
    if m:
        return read_name(f, i + len(m.group(0).split()), b, True)
    i = skip(i, r"او سئل وانا اسمع(?= عن )|سئل يحيي بن سعيد(?: القطان)?(?= عن )|يقول سئل يحيي بن سعيد(?: القطان)?(?= عن )")
    # the question: "وسئل عن", "وسألته أو سئل عن", "وذكر عنده", "وقيل له"
    q = re.match(r"(?:يقول )?(?:(?:و|ف)?(?:سالته|سالت هاو|سئل|سالوه|ساله|سالت|ساله رجل|سالته انا)(?: انا)?(?: رجل)?(?: وانا اسمع)?(?: او سئل| انا او سئل| او سالته)? )?"
                 r"عن (?:اسم |حديث |احاديث )?", rest(i) + " ")
    vouch = False
    if q:
        i += len(q.group(0).split())
        vouch = True
    else:
        m = re.match(r"(?:يقول )?و?(?:ذكر|ذكرت|ذكروا|ذكرنا|ذكره)(?: (?:عنده|له|لي|عنه|من))*(?: يوما)?(?: (?:حديث|حديثا|احاديث)(?: عن)?)? ", rest(i) + " ")
        if m:
            i += len(m.group(0).split())
            vouch = True
        else:
            m = re.match(r"(?:يقول )?(?:(?:سالته |سالته انا |و?سئل )?[فو]?(?:قيل|قلت|قال)(?: له)?(?: رجل)?(?: وانا اسمع)?(?: ان| حديث| في(?! حديث [ء-ي]+ بن)| ما تقول في| كيف حديث| ما حال| اسم| ما اسم| ايش اسم| حديث| (?:ايما|ايهما|من) (?:احب اليك|اثبت|اكثر|اوثق|اكبر)(?: في [ء-ي]+)?| من)?) |وسالوه ", rest(i) + " ")
            if m and not re.match(r"يقول قال|قال ", rest(i)):
                i += len(m.group(0).split())
        if not q and not vouch:
            m = re.match(r"و?(?:سئل|سالته|سالت هاو سئل(?: عن)?|ساله (?:[ء-ي]+ ){1,5}?عن) (?!عن|او|رجل|من )(?:(?:ايما|ايهما) (?:احب|اثبت) اليك )?", rest(i) + " ")
            if m:
                i += len(m.group(0).split())
                vouch = "عن" in m.group(0)
    n = ask(t, i, b, vouch)
    if n and not vouch:
        n = other_end(t, n, b) or n
    return n


FAMOUS = {"الحسن", "عائشه", "الشعبي", "مجاهد", "ابراهيم", "انس", "عطاء", "الزهري", "عكرمه", "نافع", "قتاده", "سالم"}
KNOWN = {"شعبه", "سفيان", "وكيع", "هشيم", "شريك", "جرير", "ابن", "يحيي", "حماد", "الثوري", "مسعر", "ابو"}


def other_end(t: Text, n: tuple[list[int], int, bool], b: int, asks: bool = False):
    """"شعبة حدث عن أبي قزعة، من هو؟": the question is about the second man."""
    f = t.f
    m = re.match(r"(?:و[ء-ي]+ )?(?:(?:هو )?(?:حدث|يحدث|روي|يروي|حدثنا) )?عن (?:عن )?", " ".join(f[n[1]: b]) + " ")
    if not m:
        return None
    x = n[1] + len(m.group(0).split())
    ans = next((y for y in range(x, min(b, x + 40)) if f[y] in ("قال", "فقال")), None)
    o = read_name(f, x, b, ans != x + 1)  # "شريك عن مزادة فقال": any word there is a name
    named = namesake(t, n, x, o, b)
    if named:
        return named
    if asks and "من هو" in " ".join(f[x:b]):  # "حدثنا الحماني عن فلان قال رأيت … من هو؟"
        ans = next(y for y in range(x, b) if f[y] == "من" and f[y + 1] == "هو") + 2
    if not o or not ans or ans < o[1]:
        return None
    asked = " ".join(f[o[1]: ans])
    if "عنه" in f[x:ans]:
        return None
    if " ".join(f[ans + 1: ans + 3]).startswith("هو ال"):  # the last link of the chain
        for y in range(ans - 1, x, -1):
            if f[y] == "عن":
                return read_name(f, y + 1, ans, True) or o
    who = re.search(r"(?: من| اسم) (?!هو|هذا|حدث)([ء-ي]+)(?: ([ء-ي]+))?", " " + asked)
    if who:  # "منصور عن مجاهد عن ليث، من ليث؟"
        for y in range(x, ans):
            if f[y - 1] == "عن" and (f[y] == who.group(1) or f[y] in KUNYA and who.group(1) in KUNYA and f[y + 1] == who.group(2)):
                return read_name(f, y, ans, False)
    if f[x] in KUNYA and any(f[y] in KUNYA and f[y + 1] == f[x + 1] for y in range(ans + 1, min(ans + 5, b - 1))):
        return o
    if re.search(r"اسمه", asked) and not n[2] and f[n[0][0]] not in KNOWN or f[x] in FAMOUS and f[n[0][0]] not in KNOWN:
        return None
    if re.search(r"من هو|اسمه|من هذا|تعرفه|من ابو|هو$", asked):
        return o
    good = " ".join(f[ans + 1: ans + 4])
    if re.match(r"(?:ثقه|كوفي|بصري|شيخ|مدني|ليس به باس|لا باس به|هو |هي |نعم كان (?:كوفي|بصري|مدني|شامي)ا |لا اعرفه|لااعرفه|لا يعرف|ضعيف|مشهور|نعم شيخ|نعم كوفي|نعم قلت اسمه|نعم هو|انما هو|مكي|شامي|واسطي)", good + " ") and \
            (f[n[0][0]] in KNOWN or m.group(0).startswith("عن")):
        return o
    return None


def namesake(t: Text, n, x: int, o, b: int):
    """"A عن B هو فلان", "A عن B، من B؟", "A عن B قال B بن فلان": the statement tells who B is."""
    f = t.f
    if o and f[x] in KUNYA and o[1] < b - 1 and (f[o[1]] == "هو" or f[o[1]] == "اسمه" and n[2]) and f[o[1] + 1] not in NOT:
        return o
    if o and f[x] in KUNYA and any(f[y] == "هو" or f[y] == "اسمه" and n[2] for y in range(x, o[1])):
        return o
    ends = [y for y in range(x, b) if f[y - 1] == "عن"]
    dull = BIN | KUNYA | {"عبد", "الله", "محمد"}
    mine = {f[y] for y in n[0]}
    for h in range(x + 1, b - 2):
        if f[h] in ("هو", "هذا", "قال", "فقال") and f[h + 1] not in NOT:
            told = read_name(f, h + 1, b, True)
            if not told or len(told[0]) < 3 or not any(f[y] == "بن" for y in told[0]) or f[told[1]: told[1] + 2] == ["قال", "لا"]:
                continue
            words = {f[y] for y in told[0]} - dull
            for y in reversed([y for y in ends if y < h]):
                who2 = read_name(f, y, h, True)
                if who2 and words & {f[z] for z in who2[0]} - mine:
                    return told if f[told[0][0]] == f[who2[0][0]] else who2
    who = re.search(r" من ((?:ابو )?(?!هو |هذا |هي |اين )[ء-ي]+)(?: هذا| هو)? (?:قال|فقال) ", " ".join(f[x:b]) + " ")
    if who:
        w = who.group(1).split()
        for y in ends:
            if f[y] == w[0] or len(w) == 2 and f[y] in KUNYA and f[y + 1: y + 2] == w[1:]:
                return read_name(f, y, b, False)
    return None


def ask(t: Text, i: int, b: int, vouch: bool, depth: int = 0, speaker=None, chain: bool = False):
    f = t.f
    while i < b and f[i] in ("يقول", "مره", "اخري", "قال", "يذكر", "ان") and not (f[i] == "قال" and depth < 5 and i + 1 < b and read_name(f, i + 1, b, True)):
        i += 1
    if i >= b:
        return None
    if vouch:
        return read_name(f, i, b, False)
    s = " ".join(f[i:min(b, i + 40)])
    m = re.match(r"قلت ل(?:[ء-ي]+ |[ء-ي]+ بن [ء-ي]+ اخبرني عن )", s)
    if m and depth:  # "قال شعبة قلت ليونس سمع الحسن من …"
        i += len(m.group(0).split())
        s = " ".join(f[i:min(b, i + 40)])
    # "أوثق الناس في قتادة فلان", "ما رأيت أحدا أعلم من فلان"
    m = re.match(r"(?:اوثق|اثبت|اعلم|اكثر) الناس في ", s)
    if m:
        n = read_name(f, i + 3, b, True)
        return n and read_name(f, n[1], b, True)
    if re.match(r"(?:و?ما|ليس|لم)(?: كان| رايت| ار| يكن)? (?:احدا?|بالكوفه|بالبصره|بالمدينه|ثمه) ", s):
        for x in range(i + 2, min(b - 1, i + 18)):
            if f[x] in ("من", "الا", "غير", "مثل") and f[x + 1] not in ("اصحابنا", "خلق"):
                n = read_name(f, x + 1 + 2 * (f[x + 1] == "ذاك"), b, True)
                if n:
                    return n
        return None
    k = s.find("ما اختلط ")
    if k > 0:
        i += len(s[:k].split())
        s = s[k:]
    m = re.match(r"و?(?:ذكر|ذكروا) (?:عنده |له )?", s)
    if m and depth:
        n = read_name(f, i + len(m.group(0).split()), b, True)
        if n and n[1] < b and f[n[1]] in ("قال", "فقال"):
            return n
    # a saying quoted from someone: look inside it, else keep the speaker if he speaks of himself
    m = SAID.match(s + " ")
    if m and depth < 6 and not s.startswith("كان "):
        j = i + len(m.group(0).split())
        who = read_name(f, j, b, True)
        if who:
            k = who[1]
            while k < b and f[k] in ("يقول", "قال", "انا", "سمعته", "وذكر"):
                k += 1
            if f[k: k + 1] == ["وكان"] and f[k + 1: k + 2] != ["انسان"]:
                return who
            if k > who[1] and k < b or f[i] in ("قال", "وقال", "زعم", "ذكر"):
                return ask(t, k, b, False, depth + 1, who, chain)
            if f[k: k + 1] == ["عن"] or f[i] in ("حدثنا", "حدثني", "وحدثنا", "وحدثني", "اخبرنا", "اخبرني", "حدثناه", "سمعت"):
                # a chain "حدثنا فلان عن فلان … قال": after its last "قال"
                for x in range(k, min(b, k + 45)):
                    if f[x] in ("قال", "قالا", "يقول") and x + 1 < b and f[x + 1] not in ("حدثنا", "حدثني", "اخبرنا", "سمعت", "اخبرني"):
                        prev = None
                        for y in range(x - 1, k - 1, -1):
                            if f[y] in ("عن", "حدثنا", "سمعت", "حدثني", "اخبرنا"):
                                prev = read_name(f, y + 1, x, True)
                                break
                        return ask(t, x + 1, b, False, depth + 1, prev or who, True)
                return None
        elif f[i] in ("ذكر",):
            return None
    m = LEAD.match(s + " ")
    own = speaker and SELF.match(s + " ")
    if chain and own:  # a story he tells, unless it is about his own life
        own = re.match(r"(?:ما كتبت|ولدت|ادركت|عرضت)" + E, s)
    if own and not (m and re.match(r"(?:ما |لقد )?رايت", s)):
        return speaker
    if m:
        j = i + len(m.group(0).split())
        if j < b and f[j] == "عن":
            j += 1
        n = read_name(f, j, b, True)
        if n is None and j < b and f[j].startswith("ال") and len(f[j]) > 4:
            n = read_name(f, j, b, False)
        if n is None and j < b and f[j].startswith("ل"):
            n = prefixed(f, j, b, "ل")
        if n:
            return n
    if own:
        return speaker
    n = plain(t, i, b)
    if n is None:
        return None
    after = " ".join(f[n[1]: n[1] + 14])
    if chain and (n[1] >= b or f[n[1]] not in VERDICT - {"لا", "ما", "من", "عن", "ابو", "بن", "ابن"}):
        return None  # the words of a hadith
    if after.startswith("عن ") and after.count("عن ") > 1 and not re.search(r"قال|لم|ليس|ثقه|احب|معروف|ما |هو ", after):
        return None  # a chain
    if f[i - 1] in ("يقول", "وقال") and re.match(r"(?:حدثنا )?(?:ه )?عن ", after) and not JUDGED.search(" ".join(f[n[1]: b])):
        return None  # "فلان عن فلان عن فلان قال …": a hadith or a story, nothing on the man
    return n


def prefixed(f: list[str], i: int, b: int, letters: str = "فو"):
    """"لمحمد بن إسحاق", "والحجاج بن دينار", "فعلي بن الجعد": the name without the joined letter."""
    w = f[i]
    if w in FIRST or len(w) < 3 or w[0] not in letters:
        return None
    g = f[i:b]
    g[0] = w[1:]
    if not (g[0] in KUNYA or g[0] in BIN or is_first(g[0]) or w[0] == "و" and g[0].startswith("ال")):
        return None
    n = read_name(g, 0, len(g), True)
    return n and ([x + i for x in n[0]], n[1] + i, n[2])


def plain(t: Text, i: int, b: int):
    f = t.f
    return prefixed(f, i, b) or read_name(f, i, b, True)


def statements(t: Text) -> list[tuple[int, int, int, str]]:
    """(first word, first word after the source, end, kind) of every statement."""
    s = t.flat
    marks: dict[int, tuple[int, str]] = {}
    chains = [(m.start(), m.end() - 4) for m in CHAIN.finditer(s)]  # its last "قال" goes with the statement
    for a, e in chains:
        marks[t.index(a)] = (t.index(e - 1) + 1, "chain")
        marks.setdefault(t.index(e - 1) + 1, (t.index(e - 1) + 1, "bare"))
    closes = []
    for m in CLOSE.finditer(s):
        closes.append((t.index(m.start()), t.index(m.end() - 1) + 1))
    last_close = {a: e for a, e in closes}
    pos = 0
    while m := OPEN.search(s, pos):
        pos = m.end()
        kind = m.lastgroup
        a, e = t.index(m.start()), t.index(m.end() - 1) + 1
        if any(x <= m.start() < y - 5 for x, y in chains):
            continue
        said = a + 1 if t.f[a] == "قال" and a + 1 < e else a
        before = t.f[a - 1] if a else ""
        if t.f[a] == "قال" and before in ("معين", "المديني"):
            continue
        if said in last_close:
            continue
        if kind == "hear" and before == "ثم":  # "قال ثم سمعت يحيى بعد موته يترحم عليه" goes on
            continue
        if kind == "lost" and "يحيي" == t.f[a] and before in ("سمعت", "وسمعت", "سالت", "وسالت", "اخري", "مره", "رايت", "ورايت", "قال", "فقال", "حدثنا", "حدثني"):
            continue
        if kind == "ask" and "سئل" not in t.f[said]:
            # "قيل ليحيى سمع من فلان؟" goes on with the man before
            if t.f[e: e + 2] == ["وانا", "اسمع"]:
                e += 2
            if not re.match(r"(?:حدث|حدثنا) [ء-ي]+ عن |(?:ف?ابو|ف?ابن|ف?ابي|ان |ما تقول|كيف|حديث|من )", " ".join(t.f[e: e + 6])):
                n = ask(t, e, min(len(t.f), e + 25), False)
                if not n or n[0][0] > e + 2 or t.f[e] in NOT:
                    continue
            elif t.f[e] in ("من", "ان", "كيف"):
                continue
        if kind == "else" and before in ("يقول", "قال") and t.f[a] != "قال" and not (a in marks):
            continue
        if kind == "tell" and before == "يقول":
            continue
        if kind == "third":
            if t.pages[a][0] == 1 and "حدث" in t.f[a] or before in ("له", "قلت", "قيل", "ثم", "من", "يا", "رجل") or t.f[a] == "قال" or before in ("قال", "يقول", "انا", "ما", "وما", "قد", "لم", "او", "اني", "انما", "قل", "كم", "انت", "نعم", "لو", "لا", "الاصمعي", "انه", "ممن", "الذي", "وقد", "هشيم", "طاوس", "شعبه", "كله", "الاعصمي") \
                    or re.match(r"(?:من|منه|منها|عنه|به|بها|بهذا|هذا|هذه|ذلك|ما|انا|انه|حفظته|عن|غير)" + E, " ".join(t.f[e: e + 1])):
                continue
            n = read_name(t.f, e, min(len(t.f), e + 14), True)
            if not n or t.f[n[1]: n[1] + 1] and t.f[n[1]] not in ("قال", "يقول", "عن", "وذكر", "وقيل", "وسئل", "وساله"):
                continue
            e = n[1] if "حدث" not in t.f[a] else a
        if kind == "again":
            prev = " ".join(t.f[max(0, a - 6): a])
            if re.search(r"(?:سمعت|سالت) (?:يحيي|يحي)(?: بن معين)?(?: مره اخري)?(?: يقول)?$", prev) or t.f[a - 1] in ("او", "انما", "اني", "بن"):
                continue
            e -= 1
        marks[a] = (e, kind)
    for m in TURNED.finditer(s):
        a = t.index(m.start())
        if re.search(r"(?:يكني|اسمه|سمعت|حدثناه)", " ".join(t.f[a: a + 8])) and t.f[a - 1] not in ("عن", "بن"):
            marks[a] = (a, "bare")
            for x in range(a + 1, a + 9):
                marks.pop(x, None)
    for a, e in closes:
        marks.setdefault(e, (e, "bare"))
    keys = sorted(marks)
    out = []
    for k, a in enumerate(keys):
        b = keys[k + 1] if k + 1 < len(keys) else len(t.f)
        e, kind = marks[a]
        if kind == "chain":
            out.append((a, e, max(e, a), kind))
            continue
        inside = [c for c in closes if a < c[0] < b]
        if inside and kind != "bare":
            # "… سمعت يحيى يقول كذا  أبو فلان اسمه فلان  سمعت يحيى يذكر ذلك"
            c = inside[0][0]
            cut = back(t, e, c)
            if cut is not None:
                out.append((a, e, cut, kind))
                out.append((cut, cut, b, "bare"))
                continue
        out.append((a, e, b, kind))
    return [x for x in out if x[2] > x[0]]


def back(t: Text, a: int, c: int) -> int | None:
    """Where the turned-round statement that ends at c starts, looking back to a."""
    for i in range(c - 1, a, -1):
        if t.f[i] in ("اسمه", "اسمة", "يكني", "هو"):
            starts = []
            for j in range(i - 1, a, -1):
                w = t.f[j]
                if w in ("فقال", "قلت", "قيل", "نعم", "يقول"):
                    break
                if (w in ("ابو", "وابو") or j in t.break_) and t.f[j - 1] not in ("عن", "بن", "عنه", "حدثنا"):
                    starts.append(j)
                    if j in t.break_:
                        break
            if starts:
                return starts[-1] if i - starts[-1] < 30 else starts[0]
            return None
    return None


NAMED = re.compile(r"(?:(?:ما |ايش )?اسم[هة]|من هو|ما يسمي|يسمي|يقال له|من هذا|وما اسمه|ابن من هو|ما اسمها)(?: يعني)?(?: ا?بن معين)?((?: (?:قال يحيي بن معين|فقال يحيي بن معين|قال|فقال|هو|نعم))*) |(?<!\\S)يعني (?=[ء-ي]+(?: الله)? بن )")


def nominative(words: list[str]) -> str:
    w = words[0]
    f = fold(w)
    if f in ("ابي", "ابا", "ابه", "ابيي"):
        w = "أبو" if w.startswith("أ") else "ابو"
    elif f == "بن":
        w = "ابن"
    elif len(words) == 1 or fold(words[1]) not in BIN:
        # "وذكر عبيدا": the case ending of an object
        if f.endswith("ا") and f[:-1] in FIRST and f not in FIRST:
            w = w[:-1]
    return " ".join([w] + words[1:])


def person(t: Text, a: int, e: int, b: int, kind: str = "") -> tuple[str, bool] | None:
    f = t.f
    if f[a] in ("رايت", "ورايت") and f[a + 1] == "يحيي":
        return "يحيى بن معين", False
    flat = " ".join(f[a:b])
    if TALK.search(flat) or f[a] == "عن":  # or the tail of a chain
        return None
    m = ABOUT.search(flat)
    if m:
        e = a + len(flat[: m.end()].split())
    n = read_name(f, e, b, False) if m else find(t, e, b, kind == "ask" or re.search(r"و?(?:قلت|قيل) له (?:حدث|روي)", " ".join(f[e: e + 4])) is not None)
    if kind == "tell" and f[e] == "عن":
        n = ask(t, a, b, False)
    if n is None or f[n[0][0]] == "نوح" and len(n[0]) == 1:  # the prophet, in a word on the nations
        return None
    keep, end, ism = n
    if [f[x] for x in keep] in (["يحيي"], ["يحيي", "بن", "معين"]) and f[a] not in ("رايت", "ورايت"):
        return None
    # "داود يحدث عن مبارك …؟ قال هو مبارك بن حسان": the answer is about the other one
    ans = next((x for x in range(end, min(b, end + 40)) if f[x] in ("قال", "فقال")), None)
    if ans and ism:
        x = ans + 1
        while x < b and f[x] in ("نعم", "هو", "هذا"):
            x += 1
        other = read_name(f, x, b, True)
        asked = [w.removeprefix("ال") for w in f[end:ans]]
        if other and other[2] and f[x] != f[keep[0]] and is_first(f[x]) and f[x].removeprefix("ال") in asked and len(other[0]) > 1:
            keep, end, ism = other
    words = [t.words[x].strip("()،.:") for x in keep]
    w = f[keep[0]]
    if w[0] in "فول" and w not in FIRST and (w[1:] in FIRST or w[1:] in KUNYA | BIN or w.startswith("وال")):
        words[0] = words[0][1:]
    if not ism:
        # the name of the man of the kunya, given in the answer
        s = " ".join(f[end:b]) + " "
        m = NAMED.search(s)
        if m and "يعني" in m.group(0) and re.search(r"عن |ابنه|ابيه|(?:من|مني|او|و) ?اب[وي] ", s[: m.start()]):
            m = None
        x = end + len(s[: m.end()].split()) if m else None
        if x is None and "اسم" in f[e:keep[0]] and ans:
            x = ans + 1
        if x is None and ans and ans + 1 < b and ans - end < 25:
            y = ans + 1 + (f[ans + 1] in ("هو", "هذا", "ذاك"))
            if y + 1 < b and is_first(f[y]) and f[y + 1] == "بن" and f[y] not in f[end:ans] \
                    and not re.search(r"من (?:حدث|روي|يروي|يحدث)|عمن", " ".join(f[end:ans])):
                x = y
        if x is not None:
            while x < b and f[x] in ("هو", "اسمه", "يقال", "له", "مشهور", "شيخ", "كوفي", "بصري"):
                x += 1
            o = read_name(f, x, b, True)
            if o is None and x < b and f[x] not in NOT and (f[x - 1].startswith("اسم") or "اسم" in f[e:x] and x + 1 >= b - 3):
                o = read_name(f, x, b, False)
                o = o and (o[0], o[1], True)
            if o and [f[y] for y in o[0]][:3] != ["يحيي", "بن", "معين"] and o[2]:
                cut = next((k for k, y in enumerate(o[0]) if k and f[y] in KUNYA and f[o[0][k - 1]] not in BIN | {"مولي"}), len(o[0]))
                o = (o[0][:cut], o[1], True)
                words += [t.words[y].strip("()،.:") for y in o[0]]
    name = nominative(words)
    ff = fold(name).split()
    female = ff[0] == "ام" and ff[1:2] != ["بن"] or len(ff) > 1 and "بنت" in ff[:3] or ff[0] in ("عائشه", "فاطمه", "عمره", "صفيه", "زينب", "حفصه", "بهيه")
    return name, female


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    FIRST.update(fold(w) for w in first_words())
    FIRST.update("غندر فرقد قنان اشعت دادو دثار سبلان درخت دحيم مسعر هشيم وكيع شعبه بندار قراد عفان مسدد عارم هوده".split())
    FIRST.difference_update(NOT | {"ابو", "ابن", "ابي", "ابا", "بن"})
    t = Text(SRC.read_text(encoding="utf-8"))
    out, left = [], []
    seen: Counter = Counter()
    kinds: Counter = Counter()
    for a, e, b, kind in statements(t):
        if t.f[a] == "قال" and a + 1 < b:
            a += 1
        while b > a and t.f[b - 1] == "قال":
            b -= 1
        if b <= a:
            continue
        body = t.said(a, b)
        p = person(t, a, max(e, a), b, kind) if kind != "chain" and b - max(e, a) > 1 else None
        if p is None and kind != "chain" and re.match(r"و?رايت يحيي", " ".join(t.f[a: a + 2])):
            p = ("يحيى بن معين", False)
        if p is None:
            left.append((kind, t.pages[a], body))
            continue
        kinds[kind] += 1
        vol, page = t.pages[a]
        base = f"{WORK}-v{vol:02d}-p{page}"
        seen[base] += 1
        out.append({
            "id": base + (f"-{seen[base]}" if seen[base] > 1 else ""), "work": WORK, "num": None, "vol": vol, "page": page,
            "female": p[1], "sigla": [], "name": p[0], "header": body[:300], "section": [], "nazil": None,
            "deaths": dated([body], DEATH_RE)[:8], "births": dated([body], BIRTH_RE)[:4], "chars": len(body), "text": body})
    if "--left" in sys.argv:
        for x in left:
            if x[0] != "chain":
                print(x[0], x[1], x[2][:230])
        return
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in out:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    whole = len(" ".join(t.words))
    print(f"{WORK}: {len(out):,} records, {sum(r['chars'] for r in out) / whole:.1%} of the text; left out {len(left)} pieces; "
          f"deaths {sum(bool(r['deaths']) for r in out)}, kinds {dict(kinds)}")


if __name__ == "__main__":
    main()
