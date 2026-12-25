# -*- coding: utf-8 -*-
"""
Split al-Samʿani's الأنساب (d. 562) into one record per person — no model.

The book: about 4,400 nisbas in alphabetical order. Under each stands how it is
spelled, what it comes from (a town, a tribe, a forefather, a craft), and then
the men who bear it, one after another in running text, with no numbers, no
punctuation and mostly no new line.

How it is cut. The nisba headings (### $DIC_NIS$) are the only marks. Inside an
entry the script reads names word by word (kunya, ism, "بن …", nisbas) and asks
of each whether a new man starts there:
  - the first man comes after "منهم", "منها", "والمشهور بهذه النسبة", "جد أبي …"
    or is simply the first name that carries the nisba of the heading;
  - a later man opens with a joined "و" (or a new paragraph, or "ومنهم", "وأما",
    "ومن القدماء", "وابنه", "وأخوه"), and his name carries the nisba of the
    heading, or what follows it is how a life begins ("يروي عن", "سمع", "كان",
    "من أهل" …). Names inside a list of teachers or students ("روى عنه … و…")
    carry neither and stay with the man the list belongs to.
A record runs from the man's name to the next man's name.

Left out: the author's introduction; the spelling and explanation of each nisba
before its first man, and the words that lead from one man to the next ("وأما
المنتسب إلى …"); entries on sects, tribes and places that name no bearer.
Only what the text says of a town is kept from the explanation, as nisba_place
(null if the nisba goes back to several places or to no place).

Output: .rijal-sources/derived/works/ansab.jsonl. Beside the common
fields: nisba (the heading), nisba_place. section is [chapter, nisba].

Usage:
    python -X utf8 tools/rijal/books/ansab.py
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

FILE = "0562Samcani.Ansab*"
OUT = D / "works" / "ansab.jsonl"
MARK = re.compile(r"PageV(\d+)P(\d+)|\bms\d+\b|@Q[BE]@")


def W(s: str) -> set[str]:
    return set(fold(s).split())


BN = W("بن ابن بنت")  # ابنة is read as بنت, see Tok: fold would make it ابنه, "his son"
KUNYA = W("أبو أم")
KUNYA_OBL = W("أبي أبا")
SERVANT = W("عبد عبيد أمة")  # عبد الله, عبيد الله, أمة الله
OF_GOD = W("هبة لطف سعد فتح نصر عون فضل سيف شمس نور عز ضياء شرف تاج جمال كمال مجد فخر زين ركن نظام صدر خير حمد فرج رزق خلف جار عطاء تقي ست ذو ذي عماد بهاء غياث")
SECOND = W("الله الدين الملك الإسلام الدولة النون القرنين الأئمة القضاة النساء الناس")
HONOUR = W("الإمام المقرىء القاضي الشيخ الحافظ الأمير الأستاذ المقري الفقيه السيد الأديب الحاكم الرئيس الوزير الزاهد الخطيب المقرئ الشريف الصاحب "
           "العميد الأجل الواعظ الصوفي الكاتب النقيب الحاجب الشهيد المفتي القاضيان الإمامان الأخوان شيخنا صاحبنا رفيقنا صديقنا أستاذنا "
           "شيخي أستاذي قرابتنا جدي عمي والدي مولانا الشاعر المؤذن السلطان الخليفة")
KIN = W("ابنه حافده أخوه والده أبوه عمه جده حفيده ولده ابناه أخواه أخته ابنته سبطه خاله قرابته أخوهما أخوهم ابنها ابنهما أخوها قريبه نافلته ختنه أبوهما "
        "عمهما والدهما جدهما ولداه زوجته قرابتهما قرابتهم ابناهما ابنهم والدهم جدهم عمهم أخواهما حفيدهما أخوهن شقيقه")
KIN2 = {("ابن", "اخيه"), ("ابن", "عمه"), ("ابن", "ابنه"), ("ابن", "اخته"), ("ابن", "بنته"), ("ابن", "ابنته"), ("ابنا", "اخيه"), ("ابن", "ابن")}
INTRO = W("منهم منم فمنم فمنهم ومنهم منها فمنها ومنها القدماء المتأخرين المتقدمين المتأخرون المشهور فالمشهور والمشهور المعروف والمعروف المنتسب والمنتسب "
          "أشهرهم فأما وأما أما وممن ولده أولاده النسب الانتساب الانتماء المحدثين التابعين الصحابة الأئمة العلماء الشعراء وفيهم فيهم")
# "بها" and the like introduce a man only after "المشهور", "اشتهر", "خرج" …
INTRO_BACK = W("بها به إليها إليه إليهم النسبة بالنسبة بالانتساب ولاء نسبا لقبا القرية البلدة المدينة القبيلة البطن الاسم اللقب الصنعة الحرفة "
               "الصفة الجملة ذلك جماعة هو وهو أيضا بهذا بهذه بذلك المحلة الناحية الموضع السكة العمل الجد وهم جميعا")
INTRO_VERB = re.compile(r"^[وف]?(?:ال)?(?:مشهور|مشهورون|معروف|معروفون|منتسب|منتسبون|منسوب|منسوبون|منتسبين|مشهورين|اشتهر|عرف|يعرف|نسب|ينسب|ينتسب|انتسب|خرج|"
                        r"اختص|مختص|متعارف|مسهور|لقب|يلقب|ملقب|قيل|يقال|عرفوا)$")
OBLIQUE = W("جد لجد أجداد لقب والد مثل اسم أبي")
# after these a name is somebody quoted, or an ancestor
NOT_AFTER = re.compile(
    r"^[وف]?(?:قال|قالت|قاله|ذكر|ذكره|ذكرها|ذكرهم|ذكرته|انشد|انشدنا|انشدني|انشده|عن|عنه|عنها|عنهم|عنهما|حدثنا|حدثني|حدثناه|اخبرنا|اخبرني|انا|ثنا|نا|"
    r"سمع|سمعت|يقول|سئل|سالت|حكي|حكاه|روي|رواه|ضبطه|قيده|كتب|الي|بن|بنت|من|في|علي|مع|عند|بخط|كتاب|قول|اثني|وثقه|راي|"
    r"قتل|قتله|قتلته|ولد|مولي|ابن|اسمه|كنيته|انه|ان|لان|اياه|كان|بني|بنو|ال|بنت|يسمي|يعني|له|لي|لنا|ومات|مات|وتوفي|توفي|قريه|"
    r"شيخنا|عليه|منه|بلفظ|وهب|كلام|سماه|نقلت|رايت|ام|او|قبل|بعد|لما|حتي|زمن|ايام|صاحب|اصحاب|زوج|روايه|يسميه|قاضي|وجد|وجدت|صحب|لقيه|اجازه|هذا|فيه)$")
BIO = W("يروي يروى روى روي سمع كان كانت من حدث سكن قدم مات ماتت توفي توفيت ولد ولدت شاعر ذكره ذكرها شيخ إمام فقيه تابعي له أحد صاحب نزيل أصله "
        "شهد عداده نزيل ولي كتب تفقه رحل أدرك هو وهو وكان هي وهي كانت سمعت لقي روت تروي حدثت أدركته لقيته سمعته رأيته كتبت كتبنا قاضي أخو حافظ ثقة شاب "
        "عالم يعرف المعروف يقال يعد في أول أصبهاني بصري كوفي مصري مدني بغدادي قرأ درس أقام خرج ورد دخل وفد رأى رأيت صحب اسمه واسمه فاضل "
        "أستاذ كاتب والد جد ابن صدوق متروك ضعيف نزل أسلم قتل حليف مولى أمير يحدث كنيته يكنى فإنه فهو فكان وكانت عرف نسب ينسب وله الذي المتوفى "
        "خطيب قيل تميمي أندلسي مروزي نيسابوري رازي بخاري واسطي شامي حمصي دمشقي مكي سمرقندي هروي مولاهم إسناده منها أيضا منسوب المقيم كرامي نسيب روايه راوية رواية ممن أسند يفتي تولى صنف أملى سافر جاور عمر انتقل كتبنا أديب محدث غير أمه نسبة")
STRONG = W("يروي يروى تروي يحدث")
CROWD = W("وغيره وغيرهم وغيرهما وغيرها وجماعة وطبقتهم وطبقته وطبقتهما سواهم آخرون وآخرون آخرين وخلق وطائفة وغيرهن سواهما")
# words that open a list of names: teachers, students, sources
OPENERS = W("عن عنه عنها عنهم عنهما عني لنا منه منها سمع سمعت أبا حدثنا أخبرنا أنا ثنا قال قاله ذكره وروى روى وسمع أدرك لقي بين مثل مع على صحب حدث منهم حدثني "
            "أنشدني حكى رأى قالا جالس شيوخه صاحب وثقه أصحاب كتب كاتب ابنه وابنه")
TOLERATED = W("ببغداد بمكة بمصر بمرو بنيسابور بأصبهان بهراة بدمشق ببلخ ببخارى بالكوفة بالبصرة الحافظان الإمام القاضي الشيخ لنا جماعة أهل ابنه ابنا مثل "
              "الحافظ أيضا أبيه وعن عن وأبيه جده أخيه عمه شيوخ والقاضي والإمام كتاب من البصرة الكوفة بن")
STOP_AL = W("الذي التي الذين الان المذكور المذكورة اليوم السابق الحديث الله الى الا المعروف المعروفة الملقب المشهور المتوفى الموصل المنسوب الف الفاء الراء الميم "
            "المعروفون المنتسب المقدم النسبة الاول الثاني الثالث الكثير الناس الثقات المكنى الترجمة الفوائد الدين")
NOT_ISM = W("بلدة سمي قال كان روى ذكر حدث وكان عن سمع من في إلى أن إن ثم أو لا ما قيل يقال هو هي هذا هذه ابن بن بنت بني بنو آل مات توفي ولد هم مولى حدثنا أخبرنا أنا "
            "حكى سئل منهم منها قتل مع عند رأى كتب اسم اسمه جماعة غيره يعرف المعروف بعض كل رضي الله أبي أبو أبا أم وقال وروى وهو عنه منه له "
            "فيه قد لم مثل بعد قبل يروي أخو أخوه ابنه والد جد جده عم خال نسبة صاحب ختن زوج سبط والد رفيق قرابة حفيد أخت أستاذ أمه أبيه أبوه أمها أمهما أخيه أخته جدته عمه أمهم أباه جمعه الرسول وسلم لقب سنة شهر يوم أهل بها به بين كذلك قرأت سمعت رأيت كتبت غيرهم ولاه يكنى أحدهما الآخر")
FEMALE = W("فاطمة عائشة زينب خديجة مريم أسماء كريمة ستيك حفصة رابعة صفية هند سكينة ضوء عاتكة أمة لبابة جويرية ميمونة سلمى بنت مؤنسة معاذة نفيسة شهدة خولة أم حليمة عمرة نسيبة")
PLACE = re.compile(
    r"نسب[هة]\s+(?:الي|ل)\s*(?:قري[هة]\s+)?((?:[ء-ي]+\s+){1,3}?)(?:و?(?:هي|هو)\s+(?:الان\s+|اسم\s+)?(?:احدي\s+)?(?:من\s+)?)"
    r"(?:قري[هة]|قريتان|قرا|قري|بلد[هة]?|بليد[هة]?|مدين[هة]|محل[هة]|ناحي[هة]|كور[هة]|موضع|سك[هة]|حصن|قلع[هة]|جزير[هة]|نواحي|بلاد|مدن|محال|ولاي[هة]|ضيع[هة]|"
    r"ثغر|صقع|رستاق|بقع[هة]|اقليم|واد|جبل|درب|ربض|قصب[هة])\b")
PLACE2 = re.compile(r"(?:نسب[هة]\s+)?الي\s+(?:بلد[هة]|بليد[هة]|قري[هة]|مدين[هة]|محل[هة]|ناحي[هة]|موضع|حصن|سك[هة]|كور[هة]|جزير[هة])\s+(?:[^\s]+\s+){0,6}?يقال\s+ل(?:ها|ه)\s+([ء-ي]+)")
# what leads from one man to the next and is about neither
LEAD = re.compile(r"^(?:واقدم|ومنهم|ومنها|فمنهم|فمنها|منهم|منها|واما|فاما|والمنتسب|والمشهور|فالمشهور|واشتهر|وممن|ومن|فمن|والمعروف|والمنتسبون|والثاني|والثانيه|والثالث|والرابع|والخامس|والسادس|والسابع|والثامن)$")
# "وأما الأخنسية فهم طائفة", "والقاشي نسبة إلى قاشان أيضا": another sense of the nisba
SENSE = re.compile(r"^(?:فهم|فهي|فطائفه|طائفه|ف?جماعه|ف?نسبه|ف?منسوب|المنسوب|ف?ينسب|فرقه|ففرقه|الي)$")
ORDINAL = W("والثاني والثانية والثالث والثالثة والرابع والخامس والسادس والسابع والثامن")
LEAD2 = W("القدماء المتأخرين المتقدمين المحدثين التابعين الصحابة الأئمة العلماء الشعراء أهل ولده أولاده الأتباع أتباع القبيلة المنتسبين جملة جملتهم")
MANY = re.compile(r"الي\s+(?:موضعين|قريتين|مواضع|اشياء|شيءين|شيئين|ثلاثه|اربعه|بلدتين|بلدين|موضع وجد|رجلين|عده|محلتين|احد)")


# a line that opens with one of these is about a town, a tribe, a sect or the man in hand
NO_MAN = W("بنو بني قرية القرية بلدة البلدة مدينة محلة موضع الفرقة فرقة جماعة الجماعة أهل بطن قبيلة القبيلة نسبة النسبة المشهور المنتسب المنسوب المعروف أما ثم كذا كذلك "
           "قد لم لما إنما ليس إذا كان كانت قيل يقال قال ذكر ذكره حكى روى سمع حدث مات توفي ولد ولي هو هي هذا هذه هم في من عن على إلى ظني الله كتاب باب "
           "بها منها منهم فيهم أكثر جميع سائر كل بعض غيره غيرهم ممن إليه إليها إلى بين والد أخو عم جد مثل اسم لقب الأصح الصحيح الصواب عرف يعرف الذي التي قرأت سمعت رأيت كتبت أنشدني رأى")


# the critics al-Samʿani quotes all the time: a man of the entry only with its nisba
CRITIC = re.compile(r"^(?:يحيي بن معين|احمد بن حنبل|علي بن المديني|يحيي بن سعيد القطان|ابو حاتم بن حبان|ابو (?:بكر )?احمد بن عدي|ابو سعيد بن يونس|"
                    r"احمد بن الحباب|ابو عبد الله الحافظ|ابو حاتم الرازي|ابو زرعه الرازي|ابن ابي حاتم|عبد الرحمن بن ابي حاتم|ابو الحسن الدارقطني|"
                    r"ابو بكر (?:احمد بن علي بن ثابت )?الخطيب|محمد بن سعد|محمد بن جرير|هشام بن الكلبي|ابن الكلبي|ابن حبيب|محمد بن حبيب|احمد بن سيار)")


HEARD = re.compile(r"(?:^| )[وف]?(?:روي|يروي|حدث|يحدث|حدثنا|سمع|سمعت|سمعوا|كتب|تفقه|اخذ)(?: لي| لنا)? (?:عنه|عنها|عنهم|عنهما|عن|منه|منها|منهما|من|عليه)"
                   r"(?: (?!من(?:هم|ها)? )[^ ]+){0,5}?(?: و?(?:جماعه|العراقيون|البصريون|الكوفيون|المراوزه|الناس|خلق|جماعات|عده)(?: [^ ]+){0,3})? منه(?:م|ما|ا)?$"
                   r"|(?:^| )[وف]?(?:روي|حدث|سمع|سمعت|سمعنا|كتب|كتبت|قرات) منه(?:م|ما|ا)?$")


PLACES = W("قرية القرية محلة بلدة بليدة بطن قبيلة موضع مدينة سكة ناحية حصن بقعة قلعة")
MAN_TALK = re.compile(r"^[وف]?(?:روي|يروي|سمع|سمعت|حدث|توفي|مات|ولد|ثقه|كتبت|كان|ولي)$")


class Tok:
    __slots__ = ("w", "f", "page", "para", "verse")

    def __init__(self, w: str, page: tuple[int, int], para: bool, verse: bool):
        self.w, self.f, self.page, self.para, self.verse = w, fold(w), page, para, verse
        if w in ("على", "وعلى", "فعلى"):  # the preposition; fold would make it the name علي
            self.f = w
        if w == "ين":  # a misprint of بن
            self.f = "بن"
        if w == "ابنة":
            self.f = "بنت"


def read() -> list[dict]:
    """The nisba entries, each a list of words that know their page."""
    entries, cur, chapter = [], None, ""
    path = next(SRC.glob(FILE))
    body = path.read_text(encoding="utf-8").split("#META#Header#End#", 1)[1]
    marks = [(int(v), int(p)) for v, p in re.findall(r"PageV(\d+)P(\d+)", body)]
    at = 0
    page = marks[0]
    total = 0
    for line in body.splitlines():
        if line.startswith("### $DIC_NIS$"):
            head = re.sub(r"\bms\d+\b|\d+", " ", line[len("### $DIC_NIS$"):]).split()
            if cur and head and fold(head[0]) in W("منهم منها ومنهم ومنها ووالده"):
                # not a nisba: the first word of a line of the entry before
                cur["toks"] += [Tok(w, page, k == 0, False) for k, w in enumerate(head)]
                total += len("".join(head))
                continue
            cur = {"nisba": " ".join(head[:1]), "chapter": chapter, "toks": []}
            if len(head) > 4:  # the text runs on from the heading
                cur["toks"] = [Tok(w, page, False, False) for w in head[1:]]
            else:
                cur["nisba"] = " ".join(head)
            entries.append(cur)
            total += len("".join(head))
            continue
        if line.startswith("### "):
            t = clean(re.sub(r"^### \|*", "", line))
            if t:
                chapter = t
            cur = None
        para = line.startswith("# ")
        text = re.sub(r"^(?:#\s?|~~)", "", line) if not line.startswith("###") else ""
        verse = text.lstrip().startswith("(") or "%" in text
        pos = 0
        for m in list(MARK.finditer(text)) + [None]:
            chunk = text[pos: m.start() if m else len(text)]
            for w in chunk.split():
                total += len(w)
                if cur is not None:
                    cur["toks"].append(Tok(w, page, para, verse))
                    para = False
            if m:
                pos = m.end()
                if m.group(1):
                    # the mark ends its page: what follows stands on the next one
                    at += 1
                    page = marks[at] if at < len(marks) else page
    read.total = total  # type: ignore[attr-defined]
    return entries


def lost_headings(entries: list[dict]) -> list[dict]:
    """A few nisbas lost their heading: a second "بفتح الكاف … هذه النسبة إلى …"
    stands inside the entry before. The nisba is then the word before it, or the
    first "ال…ي" of that piece that begins like the word it is derived from."""
    out = []
    for e in entries:
        t = e["toks"]
        f = [x.f for x in t]
        cuts = [0]
        for i in range(4, len(t)):
            if f[i] in ("بفتح", "بضم", "بكسر") and f[i + 1: i + 2] and f[i + 1].startswith("ال") and (
                    t[i].para or "النسبه" in f[cuts[-1]: i] and i - cuts[-1] > 30 and "النسبه" in f[i: i + 45]
                    and f[i + 2: i + 3] and re.match(r"^(?:و|ال)", f[i + 2])):
                cuts.append(i)
        cuts.append(len(t))
        for k, (a, b) in enumerate(zip(cuts, cuts[1:])):
            part, nisba = t[a:b], e["nisba"]
            if k:
                g = f[a:b]
                src = next((g[i + 2] for i in range(len(g) - 2) if g[i].endswith("نسبه") and g[i + 1] == "الي"), "")
                if f[a - 1].startswith("ال") and f[a - 1].endswith("ي") and src and f[a - 1][2:4] == src[:2]:
                    nisba = t[a - 1].w
                else:
                    nisba = next((x.w for x in part if src and x.f.startswith("ال" + src[:3]) and x.f.endswith("ي")), "")
                    if not nisba and (not src or fold(e["nisba"])[2:4] == src[:2]):
                        nisba = e["nisba"]  # the same letters, read another way
            out.append({**e, "nisba": nisba, "toks": part})
    return out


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
    # names whose own first letter is و
    isms |= W("وجيه والبة وشاح وردان وقار وثيمة وفاء واسع وابصة واثلة وائل واصل وضاح وهب وهيب وكيع ورقاء وحشي وزير وليد")
    return {w for w in isms if not (w.startswith("ال") and w.endswith("ي"))} - NOT_ISM - KUNYA - KUNYA_OBL - SERVANT


def near(a: str, b: str) -> bool:
    """Same word, or one letter apart (the print is not free of slips)."""
    if a == b:
        return True
    if min(len(a), len(b)) < 6 or abs(len(a) - len(b)) > 1:
        return False
    if a[:-1] == b[:-1] and {a[-1], b[-1]} == {"ي", "ه"}:
        return False  # المصيصة is the town, not the nisba المصيصي
    if a == b + "ي" or b == a + "ي":
        return False  # "بحر القلزم", "شجرة ببوشنج"
    i = 0
    while i < min(len(a), len(b)) and a[i] == b[i]:
        i += 1
    return a[i + 1:] == b[i + 1:] or a[i:] == b[i + 1:] or a[i + 1:] == b[i:]


class Reader:
    def __init__(self, toks: list[Tok], nisba: str, isms: set[str]):
        self.t = toks
        self.f = [x.f for x in toks] + [""] * 6
        self.n = len(toks)
        self.isms = set(isms)
        self.lemma = [w for w in fold(nisba).split() if len(w) > 3]
        self.head = list(self.lemma)
        # a heading that gives the tribe itself ("قتبان"): its men are "القتباني"
        self.lemma += ["ال" + re.sub(r"^و(?=.{4})", "", w).rstrip("ي") + "ي" for w in self.lemma if not w.startswith("ال")]

    def has_lemma(self, i: int) -> bool:
        w = self.f[i]
        w = re.sub(r"^و(?=ال)", "", w)
        forms = {w, "ال" + w[1:] if w.startswith("ب") and not w.startswith("بال") else w, w[1:] if w.startswith("بال") else w}
        return any(near(x, l) for x in forms for l in self.lemma)

    def stem(self, a: int, b: int) -> bool:
        """Does the name hold the forefather the nisba is taken from (دلويي, الدلويي)?"""
        return any(len(l) > 5 and l.startswith("ال") and self.f[q].startswith(l[2:6]) for q in range(a, b) for l in self.lemma)

    def forefather(self, a: int, end: int, w: str) -> bool:
        """"منهم أسد بن عبد العزى", "وهو شقرة بن الحارث": the clan's father, of whom no life is told."""
        return (w not in SERVANT and any(len(l) > 5 and l.startswith("ال") and w[:3] == l[2:5] for l in self.head)
                and self.f[end] not in W("له روى يروي يروى حدث يحدث سمع شهد كان صاحب مولى هو أبو من") and not self.t[a].verse)

    def one(self, i: int, w: str) -> int:
        """Length of the single name (ism or the like) whose first word is w; 0 if none."""
        nx = self.f[i + 1]
        if i and w.startswith("و") and w == self.f[i] and w not in self.isms:
            return 0  # the next name
        if w in SERVANT and nx and nx not in BN:
            return 2
        if w in OF_GOD and nx in SECOND:
            return 2
        if w not in self.isms and len(w) > 3 and w[0] in "لبف" and (w[1:] in self.isms or w[1:] in BN or w[:2] in ("لم", "لع", "لل")):
            return 0  # "لمحمد بن", "بابن"
        if w in self.isms or (nx in ("بن", "بنت") and w and w not in NOT_ISM and w not in KUNYA and not re.match(r"[وف]?قال", w)):
            return 1
        return 0

    def kunya(self, i: int) -> int:
        """After أبو: 1 word, or 2 for أبو عبد الله."""
        w = self.f[i]
        if not w or w in BN or w in NOT_ISM:
            return 0
        return 2 if w in SERVANT and self.f[i + 1] not in BN else 1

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
                if w in ("وقيل", "ويقال") and f[j + 1] in KUNYA:  # "أبو عثمان وقيل أبو عون حريز"
                    j += 1
                    w = f[j]
        if w in BN and links == 0:  # ابن فلان
            if w not in ("ابن", "بنت"):
                return None
        elif (k := self.one(j, w)):
            j, links, ism = j + k, links + 1, True
        elif not (links and (w in BN or w.startswith("ال") or self.has_lemma(j + 1) and w not in BIO and not w.startswith("و"))):
            return None
        nis = False
        while j < self.n:
            w = f[j]
            if j > i and self.t[j].para and w.startswith("و") and w not in self.isms:
                break  # "وابنه محمد بن" and the line ends: the next man
            if w in BN:
                if w == "بن" and f[j + 1] in ("بن", "ابن"):  # printed twice
                    j += 1
                if f[j + 1] in HONOUR and f[j + 2] in KUNYA_OBL:  # "بن الفقيه أبي محمد"
                    j += 1
                nx = f[j + 1]
                if nx and not nx[0].isalpha():
                    break
                if nx in self.lemma and links:  # "عبد الله بن الأصبهاني"
                    nis = True
                if j + 1 < self.n and self.t[j + 1].para and nx.startswith("و") and nx not in self.isms:
                    break
                if nx in W("أخي أخت عم خال") and w != "بن":
                    break
                if nx in W("أخي أخت عم خال"):
                    j += 2
                    continue
                if nx in KUNYA_OBL or nx in KUNYA:
                    k = self.kunya(j + 2)
                    if not k:
                        break
                    j += 2 + k
                elif nx in SERVANT and f[j + 2] not in BN and not (nx == "عبيد" and self.has_lemma(j + 2)) or (nx in OF_GOD and f[j + 2] in SECOND):
                    j += 3
                elif nx and nx not in BN:
                    j += 3 if f[j + 2] in ("الله", "اللات", "مناه", "مناف", "شمس") else 2
                else:
                    break
                links += 1
                # بن أبي بكر محمد بن
                if f[j] not in BN and self.one(j, f[j]) and f[j + self.one(j, f[j])] in BN:
                    j += self.one(j, f[j])
            elif w in STOP_AL or self.t[j].verse:
                break
            elif w.startswith("ال") and len(w) > 3:
                nis |= self.has_lemma(j)
                j += 1
            elif self.has_lemma(j) and not w.startswith("و"):
                nis = True
                j += 1
            elif w == "ثم" and f[j + 1].startswith("ال"):
                j += 1
            elif w in KUNYA and links and self.kunya(j + 1) and (ism or self.one(j + 2, f[j + 2])):
                if f[j + 1 + self.kunya(j + 1)] in BN and ism:
                    break
                j += 1 + self.kunya(j + 1)
            elif not ism and links and j + 1 < self.n and self.has_lemma(j + 1) and f[j + 1].startswith("ال") \
                    and w not in NOT_ISM and w not in BIO and not w.startswith(("و", "ال", "ب")):
                j, ism, links = j + 1, True, links + 1  # a rare ism between kunya and nisba
            elif not ism and self.one(j, w):
                j, ism, links = j + self.one(j, w), True, links + 1
            else:
                break
        # "بن الروز بهان الآجري": a word unknown as a name stands before the nisba
        if not nis and links >= 2:
            for q in range(j, min(j + 3, self.n)):
                if q > j and f[q].startswith("ال") and self.has_lemma(q):
                    j, nis = q + 1, True
                    while j < self.n and f[j].startswith("ال") and len(f[j]) > 4 and f[j] not in STOP_AL and not self.t[j].para:
                        j += 1
                    break
                if re.match(r"و|ب|ل|ف?(?:قيل|سمي|لقب|عرف|نسب|يعرف|يقال)", f[q]) or f[q] in BIO | NOT_ISM | OPENERS | CROWD | STOP_AL | BN or self.t[q].para or self.t[q].verse:
                    break
        # "خبيب بن يساف هو خديجي"
        if not nis and links >= 2 and f[j + (f[j] in ("هو", "وهو"))] in {x[2:] for x in self.lemma if len(x) > 5 and x.startswith("ال")}:
            nis = True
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
        if w in ("وسلم", "واله") and i and self.f[i - 1] in ("عليه", "عليهما"):
            return None  # صلى الله عليه وسلم
        if not w.startswith("و") or len(w) < 3 or w in self.isms or w in ("وعلى", "والد") \
                or i and self.f[i - 1] in BN | KUNYA | KUNYA_OBL | SERVANT and not (self.f[i - 1] == "ابي" and w[1:] in KIN | KUNYA | {"ابن"}):
            return None
        r = w[1:]
        if r in KIN:
            k = 2 if self.f[i + 1] in W("الآخر الأصغر الأكبر الثاني الأوسط") else 1
            return i + k, self.f[i + k], r
        if (r, self.f[i + 1]) in KIN2:
            k = 3 if self.f[i + 1] == "ابن" else 2
            return i + k, self.f[i + k], r
        if r == "اما" and self.f[i + 1] in KIN:
            return i + 2, self.f[i + 2], self.f[i + 1]
        if r in ("اما", "كذلك"):
            return i + 1, self.f[i + 1], ""
        if r in KUNYA or r in HONOUR or r in SERVANT or r in OF_GOD or r in self.isms or self.f[i + 1] in ("بن", "بنت"):
            if r not in KUNYA and r in NOT_ISM | BN:
                return None
            return i, r, ""
        if r not in NOT_ISM and not r.startswith("ال") and len(r) > 2 and self.f[i + 1] == "مولي" and self.client(i, i + 1):
            return i, r, ""  # "وسريع مولى سوادة … يروي عن"
        # a rare ism: "وطفيل المؤذن مؤذن مسجد …", known by the nisba after it
        if r not in NOT_ISM and not r.startswith("ال") and len(r) > 2 and self.f[i + 1].startswith("ال") and self.has_lemma(i + 1) \
                and (self.t[i].para or self.f[i + 2] in STRONG | W("روى سمع حدث")):
            self.isms.add(r)
            return i, r, ""
        return None

    def town(self, q: int) -> bool:
        """"وجوبار من قرى هراة", "وقرية أخرى بمرو يقال لها": a place or a clan is spoken of here."""
        w = self.f[q]
        if not w.startswith("و") or w in ("وهو", "وهي", "وهم"):
            return False
        x = re.sub(r"^ال", "", w[1:])
        if x not in ("قريه", "ثانيه", "ثالثه", "بنو", "محله") and not any(len(x) > 2 and x[:2] == l[2:4] for l in self.lemma):
            return False
        return x in ("قريه", "محله") or any(v in PLACES or v == "من" and self.f[q + n + 1] in ("قري", "نواحي", "اعمال") for n, v in enumerate(self.f[q + 1: q + 4], 1))

    def client(self, s: int, end: int) -> int:
        """End of "الحارث مولى بني سباع" where a life begins after it; 0 if not so."""
        if self.f[end] not in ("مولي", "مولاه"):
            return 0
        for q in range(end + 2, min(end + 12, self.n)):
            w, nx = self.f[q], self.f[q + 1]
            if w in STRONG or w in ("روي", "حدث") and nx == "عن" or w == "من" and nx in ("اهل", "التابعين") or w in ("كنيته", "عداده", "اسمه"):
                return q
            if w in OPENERS or w in BIO - BN - {"مولي"} or w.startswith("و") and w not in self.isms:
                return 0
        return 0

    def plain(self, i: int) -> int:
        """A new line "والغريض المغني", "وابن جباية الشاعر المسلي اسمه": a man known by
        a name that is no common ism, and the nisba right after it. End of the name or 0."""
        w = self.f[i]
        if not self.t[i].para or not w.startswith("و") or len(w) < 4 or w[1:] in NOT_ISM - BN or w[1:] in NO_MAN or w[1:3] == "ال" and w.endswith("ه"):
            return 0
        for q in range(i + 1, min(i + 6, self.n)):
            x = self.f[q]
            if self.has_lemma(q) and x.startswith("ال"):
                q += 1
                while q < self.n and self.f[q].startswith("ال") and len(self.f[q]) > 4 and self.f[q] not in STOP_AL and not self.t[q].para:
                    q += 1
                nx = self.f[q]
                return q if q >= self.n or self.t[q].para or nx in BIO | {"اسمه"} or nx.startswith("و") else 0
            if self.t[q].para or self.t[q].verse or x in BIO - BN - {"شاعر"} or x in OPENERS or x in NO_MAN or x.startswith("و") and x not in self.isms:
                return 0
        return 0

    def intro(self, i: int) -> str:
        """What introduces a name at i: '' nothing, 'yes' a phrase such as منهم,
        'obl' one that puts the name in the oblique case (جد أبي …), 'no' a verb
        that makes it somebody else."""
        if i == 0:
            return ""
        p, back = self.f[i - 1], self.f[max(0, i - 9): i]
        if p in ("منهم", "منها", "منه", "منهما") and HEARD.search(" ".join(back)):
            # "روى عنه جماعة منهم", "وسمع منها": his students, unless one carries the nisba
            return "yes" if self.f[i - 2] in ("واقدم", "اقدم") else "heard"
        if p == "ذلك" and i > 1 and re.match(r"^[وف]?(?:قال|ذكر|حكي|روي)$", self.f[i - 2]):
            return "no"  # "قال ذلك الزبير بن بكار"
        if p == "النسبه" and "وذكره" in back[-3:]:
            return "no"
        if p in W("ولاء") and back[-2:-1] == ["الي"]:
            return "no"  # "فقيه منسوب إلى ولاء عتبة بن أبي سفيان": his patron
        if p == "ذكره" and i > 1 and self.f[i - 2] in ("السابق", "المقدم", "المتقدم"):
            return "yes"  # "وابن عم أبي عبد الله السابق ذكره محمد بن عمر"
        if p in ("هو", "وهو", "فهو") and i > 1 and re.match(r"^و?(?:قيل|يقال)$", self.f[i - 2]):
            return "no"  # "وقيل هو محمد بن عمرو": the same man by another name
        if p in ("هو", "وهو", "فهو"):
            return "is" if any(INTRO_VERB.match(x) or x in ("واما", "فاما") for x in back) else ""
        if p == "منه" and i > 1 and self.f[i - 2] in ("واقدم", "اقدم"):
            return "yes"
        if p in INTRO:
            return "yes" if p != "ولده" or self.f[i - 2] in ("من", "ومن") else ""
        if len(back) > 1 and back[-2] in ("ومن", "فمن") and p.startswith("ال"):
            return "yes"
        if p == "النسبه" and len(back) > 1 and back[-2] in ("وبهذه", "بهذه"):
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
    if not m:
        return bool(ka) and ka == kb
    return m >= (3 if ka and kb else 5) and a[:m] == b[:m]


def cut(e: dict, isms: set[str]) -> list[dict]:
    """The men of one entry: [{start, name (a, b)}]"""
    toks = e["toks"]
    r = Reader(toks, e["nisba"], isms)
    f, out, i, state = r.f, [], 0, "shut"
    last_name: list[str] = []
    since = 0

    def take(at: int, nm: tuple, kin: str = "") -> None:
        nonlocal last_name, state, since
        k = 3 if at > 3 and f[at - 2] in SERVANT else 2
        if nm[0] == at and at >= k and f[at - k] in ("ابي", "ابا", "لابي") and at - k > since and (at == k or f[at - k - 1] not in BN) \
                and not any(toks[q].para or toks[q].verse for q in range(at - k + 1, at + 1)) and f[at - 1] not in NOT_ISM | KUNYA_OBL | {"ابنا"} \
                and not (f[at].startswith("و") and f[at] not in r.isms):
            at -= k  # "هذه النسبة إلى أبي بكر محمد بن إسحاق"
            nm = (at, *nm[1:])
        if f[at - 1] == "ذكره" and f[at - 2] in ("السابق", "المقدم", "المتقدم"):
            # "ووالد السابق ذكره أبو طاهر": these words speak of him already
            q = next((q for q in range(at - 3, max(since, at - 12), -1) if re.match(r"^و(?:ابن|والد|اخو|عم|جد|حفيد|سبط|خال|ابنه|عمه)$", f[q])), None)
            if q:
                at, kin = q, "السابق"
        out.append({"start": at, "name": (nm[0], nm[1]), "kin": kin})
        last_name = [re.sub(r"^و", "", f[nm[0]]) if nm[0] == out[-1]["start"] else f[nm[0]]] + f[nm[0] + 1: nm[1]]
        state, since = "shut", nm[1]

    while i < r.n:
        w = f[i]
        if toks[i].verse:
            i += 1
            continue
        new = toks[i].para
        op = r.opened(i)
        if op:
            at, ww, kin = op
            nm = r.name(at, ww)
            if nm and nm[3] >= 1:
                s, end, nis, links = nm
                nx = f[end]
                bio = nx in BIO and not (nx in ("روي", "حدث", "سمع") and f[end + 1] in W("ذلك هذا"))
                if f[end + 1] in W("منه منهم عنه عنهم عنهما") and nx in W("روى يروي سمع حدث كتب كتبت وروى يروى وحدث"):
                    # "عن فلان وفلان روى عنه …" goes on about the man in hand
                    bio = False
                strong = bio and nx in STRONG or (nx in ("حدث", "روي") and f[end + 1] in ("عن", "ببغداد")) \
                    or (nx == "من" and f[end + 1] in W("أهل ولد أولاد ساكني قرية"))
                if nx == "سمع" and f[end + 1] in W("أبا بن بها ببغداد الحديث من جده أباه بنيسابور بمرو") or nx == "سمع" and f[end + 1] in isms:
                    strong = True
                if nx.startswith("بال") and re.match(r"^(?:ال)?(?:معجمه|مهمله|موحده|منقوطه|ياء)", re.sub("^و", "", f[end + 1])):
                    bio = bio or links >= 3  # "النشوي بالشين المعجمة يروي عن": the spelling of his name
                led = f[i] in ("واما", "وكذلك")
                back = f[end + 1] in W("عنه عنهم عنهما") and nx in W("روى يروي يروى حدث")
                enough = links >= 2 or (nis and links >= 1 and end - s >= 2 and any(x in r.isms or x in SERVANT for x in [ww] + f[s:end]))
                ok = False
                shut = state == "shut"
                accusative = state == "acc" and (ww in KUNYA or ww in HONOUR or kin in ("اخوه", "ابوه"))
                # "الحريري بياع الحرير يروي عن": how his life begins stands a little further on
                soon = next((q for q in range(end, min(end + 6, r.n)) if f[q] in STRONG or f[q] in OPENERS or f[q].startswith("و")), None)
                soon = soon is not None and f[soon] in STRONG and f[soon + 1] == "عن"
                bare = f[end + (nx in ("هو", "وهو"))] in {x[2:] for x in r.lemma if len(x) > 5 and x.startswith("ال")}
                enough |= led and bio and ww in KUNYA and end - s > 2
                if not enough and (far := r.client(s, end)):
                    # "والحارث مولى بني سباع يروي عن", "وسريع مولى سوادة بن الربيع الجرمي يروي عن"
                    if state != "acc" and not (state == "nom" and not new and not nis):
                        take(i, (s, far, nis, links), kin)
                        i = far
                        continue
                if not enough and ww in KUNYA and links == 1 and end - s >= 3 and (new or shut) and out \
                        and "اسمه" in (f[end], f[end + 1], f[end + 2]) and "و" + f[s + 1] != f[i] and f[s + 1] not in last_name[:4]:
                    take(i, nm, kin)  # "وأبو سعيد المقبري والد سعيد اسمه كيسان"
                    i = end
                    continue
                # "وأبو العباس النامي الصغير شاعر آخر": only a kunya and the nisba, but not the kunya in hand
                enough |= nis and bio and ww in KUNYA and shut and bool(out) and f[s + 1] not in last_name[:4] and nx not in W("هو هذا كان")
                if not enough:
                    ok = False
                elif nis and back:
                    ok = state != "acc" or accusative or new
                elif nis and (bio or nx in W("قال ويعرف ويقال وهو وفيه واسم واسمه عن") and (ww in KUNYA or shut) or shut or accusative or new or led):
                    ok = True
                elif nis and (soon or bare):
                    ok = True
                elif nis and links >= 3 and nx and (state != "acc" or accusative) and not nx.startswith("و") \
                        and nx not in CROWD | OPENERS | KIN | W("قال هذا الحافظ الحافظان"):
                    ok = True  # "الجدعاني زوج جبرة", "التبريزي قاطن بغداد"
                elif strong or led and bio:
                    ok = True
                elif new and links >= 2 and ww not in ("ابن", "بنت"):
                    ok = True
                elif shut and bio and out:
                    # "… وكان ثقة" after a list of students is about the teacher
                    ok = not nx.startswith("و") and nx not in W("قال الذي هو ابن في") or bool(kin)
                if ok and not nis and (CRITIC.match(" ".join([ww] + f[s + 1: end])) or f[end: end + 2] == ["كان", "يقول"] or nx == "يقول"):
                    ok = False
                if ok and not nis and not kin and not new and (state == "acc" or shut and not strong and not led and not r.stem(s, end)
                                                               and nx in W("توفي مات ذكره رحل سمعت حدث إمام")):
                    ok = False
                if ok and not nis and not kin and (nx in CROWD or nx[:1] == "و" and (nx[1:] in r.isms | KUNYA | SERVANT)):
                    ok = False  # one more name of a list
                if ok and not nis and not kin and r.forefather(s, end, ww):
                    ok = False
                    if out:  # the man before him ends here
                        out[-1].setdefault("stop", i)
                if ok and out and same(last_name, [ww] + f[s + 1: end]):
                    ok = False
                if ok:
                    take(i, nm, kin)
                i = max(end, i + 1)
                continue
        elif i and f[i - 1] in BN or w == "مصر" and f[i + 1] not in BN:
            pass  # a father, not a man of the entry
        elif len(w) > 2 and w not in r.isms and w not in NOT_ISM | BIO | HONOUR and not w.startswith(("ال", "و", "ب")) and i + 1 < r.n \
                and f[i + 1].startswith("ال") and r.has_lemma(i + 1) and f[i + 2] in STRONG | {"روي", "سمع"} and r.intro(i) == "yes":
            r.isms.add(w)  # "ومن التابعين قرزعة الجمال يروي": read again as a name
            continue
        elif w in KUNYA or w in KUNYA_OBL or w in r.isms or w in SERVANT or w in HONOUR or w in OF_GOD or (f[i + 1] in ("بن", "بنت") and w not in NOT_ISM):
            intro = r.intro(i)
            nm = r.name(i, w, intro in ("obl", "yes") or new)
            if nm:
                s, end, nis, links = nm
                if intro == "heard":
                    intro = "yes" if nis else "no"
                nx = f[end]
                bio = nx in BIO
                enough = links >= 2 or (nis and end - s >= 2)
                ok = False
                p = f[i - 1] if i else ""
                back = f[end + 1] in W("عنه عنهم عنهما")
                if enough and (intro != "no" or new):
                    if intro == "yes":
                        ok = not out or nis or bio or p in W("منهم ومنهم فمنهم منها ومنها فمنها القدماء المتأخرين") or p in W("ولده أولاده") and links >= 3
                    elif intro in ("is", "obl"):
                        ok = (not out or "واما" in f[max(0, i - 6): i]) and (nis or bio or intro == "is" or w in KUNYA_OBL and links >= 3) or intro == "is" and nis
                    elif new:
                        ok = (nis or not out or bio) and state != "acc"
                    elif not out or f[i - 1] == "له" and f[i - 2] in ("يقال", "ويقال"):
                        ok = nis
                    elif (w in KUNYA or (nx in STRONG and f[end + 1] == "عن" or nx == "من" and f[end + 1] in ("التابعين", "الصحابه", "اهل") and i - since > 8 and p not in W("هو وهو فهو أخت ابنا ابني أخو والد")) and f[i - 1] not in BN) and nis and bio and not back and state == "shut":
                        ok = True  # "وببخارى أبو الحسن … الخدامي ينسب إلى جده"
                    elif nis and not back and ("ومن" in f[max(0, i - 5): i] and p != "ومن" or "واما" in f[max(0, i - 14): i] and links >= 2 and bio):
                        ok = True  # "ومن ولد كزمان عرعرة بن البرند … الكزماني"
                if ok and not nis and (CRITIC.match(" ".join(f[s:end])) or f[end: end + 2] == ["كان", "يقول"] or nx in ("يقول", "منهم")):
                    ok = False
                if ok and not nis and r.forefather(s, end, f[s]):
                    ok = False
                if ok and out and not nis and intro != "yes" and nx[:1] == "و" and nx[1:] in r.isms | KUNYA | SERVANT:
                    ok = False  # one more name of a list
                if ok and out and p in ("هو", "وهو", "فهو", "وقيل", "قيل", "ويقال", "يقال") and i - since < 20 and not {"واما", "فاما"} & set(f[since:i]) and set(f[s:end]) & set(last_name) - BN - KUNYA:
                    ok = False  # "أبو عبد الله … البورقي وقال أبو بكر الخطيب هو أبو عبد الله …": his name again
                if ok and out and intro != "yes" and same(last_name, f[s:end]):
                    ok = False
                if ok:
                    take(i, nm)
                    i = max(end, i + 1)
                    continue
                i = max(end, i + 1) if intro != "obl" else i + 1
                continue
        if out and new and state != "acc" and (end := r.plain(i)) and not same(last_name, [w[1:]] + f[i + 1: end]):
            take(i, (i, end, True, 1))
            i = end
            continue
        # follow whether a list of names is running
        b = re.sub(r"^[وف](?=(?:سمع|عن|روي|حدث|قال|ادرك|علي|ببغداد|ب))", "", w)
        if w in CROWD:
            state = "shut"
        elif w in KUNYA_OBL and f[i - 1] not in BN:
            state = "acc"
        elif w == "وابا" or w == "وابي":
            state = "acc"
            i += 1 + r.kunya(i + 1)
            continue
        elif b in OPENERS:
            nxt = f[i + 1]
            state = "acc" if b in ("سمع", "عن", "ادرك", "لقي", "راي") and nxt not in W("منه عنه") else "nom"
        elif w in TOLERATED or w.startswith("ال") or w.startswith("ب") or f[i - 1] in BN or w in BN or w in r.isms or w[1:] in r.isms or w.endswith("ا") and (w[:-1] in r.isms or w[1:-1] in r.isms) or f[i - 1] in KUNYA_OBL | {"وابا", "وابي", "عبد"}:
            pass
        else:
            state = "shut"
        i += 1
    return out


def text_of(toks: list[Tok]) -> str:
    out = ""
    for t in toks:
        out += ("\n" if t.para and out else " " if out else "") + t.w
    return "\n".join(clean(p) for p in out.split("\n")).strip()


EVENT = r"(?<![ء-ي])[وف]?(?:مات|ماتت|توفي|توفيت|قتل|قتلت|استشهد|هلك|وفاته|ولد|ولدت|مولده|مولدها|ولادته)(?![ء-ي])"
ASIDE = re.compile(r"(?<![ء-ي])(?:[وف]?(?:سمعت|كتبت|كتبنا|لقيته|قدم|حدث|سمع|رحل|ولي|دخل|انصرف|كتب|حدثنا|خرج|روى|أدركته)|(?:و?قبل|بعد)\s+(?:موته|وفاته))(?![ء-ي])")


def years(body: str) -> tuple[list[dict], list[dict]]:
    """The text has no full stops, so it is cut at every word of dying or birth
    before `dated` reads the years; a piece ends where another act begins."""
    pos = [m.start() for m in re.finditer(EVENT, body)]
    pieces = []
    for a, b in zip(pos, pos[1:] + [len(body)]):
        p = body[a:b].replace("ولادته", "مولده ولادته", 1) if body[a:b].lstrip("وف").startswith("لادته") else body[a:b]
        p = re.sub(r"\s+", " ", p)
        first = p.split(" ")[0]
        rest = p[len(first):]
        if re.match(r"\s(?:فيها|فيه|أبوه|أبي|أخوه|ابنه|رسول|النبي|والده|أبو|عثمان|علي|الحسين)\b", rest):
            continue
        m = ASIDE.search(rest)
        pieces.append((first + rest[: m.start()] if m else p)[:200])
    d = [x for p in pieces if DEATH_RE.search(p.split(" ")[0]) for x in dated([p], DEATH_RE)[:2]]
    b = [x for p in pieces if BIRTH_RE.search(p.split(" ")[0]) for x in dated([p], BIRTH_RE)[:2]]
    return [x for x in d if x["year"] <= 562][:8], [x for x in b if x["year"] <= 562][:4]


def place(intro: list[Tok]) -> str | None:
    """The town a nisba comes from, in the book's spelling."""
    words = [t for t in intro][:90]
    f = " ".join(t.f for t in words)
    if MANY.search(f):
        return None
    m, g = PLACE.search(f), 1
    m2 = PLACE2.search(f)
    if m2 and (not m or m2.start() < m.start()):
        m = m2
    if not m:
        return None
    a = f[: m.start(g)].count(" ")
    got = " ".join(t.w for t in words[a: a + len(m.group(g).split())])
    if re.match(r"(?:بني|جد|الجد|بيع|عمل|هذه|بعض|رجل|بطن|قبيلة|قرية|بلدة|مدينة|أحد|اسم|موضع|ناحية|محلة)\b", got):
        return None
    return got if got and fold(got) not in W("سكة درب محلة بلاد جبل حصن قلعة") else None


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    entries = lost_headings(read())
    isms = learn_isms(entries, first_words())
    out, seen, stats, covered = [], Counter(), Counter(), 0
    for e in entries:
        toks = e["toks"]
        men = cut(e, isms)
        stats["entries"] += 1
        stats["entries without a person"] += not men
        where = place(toks[: men[0]["start"] + 0] if men else toks)
        for k, m in enumerate(men):
            b = men[k + 1]["start"] if k + 1 < len(men) else len(toks)
            # "ومن القدماء", "ومنهم", "والمشهور" before the next man belongs to him
            if k + 1 < len(men):
                lead = [q for q in range(max(m["name"][1], b - 45), b) if (LEAD.match(toks[q].f) or toks[q].para and toks[q].f == "والي")
                        and (toks[q].f not in ("ومن", "فمن") or toks[q + 1].f in LEAD2)]
                if lead and (toks[b - 1].f in INTRO | INTRO_BACK | {"فهو", "منهم", "فهم"} or b - lead[-1] < 4):
                    b = lead[-1]
                    # "وممن انتسب إلى ولائهم منهم": the lead may begin some words earlier
                    b = next((q for q in lead if q >= b - 30 and not any(MAN_TALK.match(x.f) for x in toks[q:b])), b)
                    if b - 1 > m["name"][1] and toks[b - 1].f in ("ومن", "وممن"):
                        b -= 1
            r = Reader(toks, e["nisba"], isms)
            if k + 1 < len(men) and toks[men[k + 1]["start"] - 1].f in INTRO | INTRO_BACK:
                # "وجوبار من قرى هراة منها أحمد …": the town of the next man
                for q in range(max(m["name"][1] + 3, b - 60), b):
                    if r.town(q) and not any(MAN_TALK.match(x) for x in r.f[q:b]):
                        b = q
                        break
            for q in range(m["name"][1] + 3, b - 2):
                x, y, z = r.f[q], r.f[q + 1], r.f[q + 2]
                if (x in ("واما", "فاما") and (y in W("المنتسب المنسوب المنتسبون المشهور") or y.startswith("ال") and SENSE.match(z))
                        or re.match(r"^وال", x) and (r.has_lemma(q) or x in ORDINAL) and SENSE.match(y if y != "ايضا" else z)):
                    b = q
                    break
            while b > m["name"][1] and r.f[b - 1] in W("أما وأما والمشهور وحافده ومن ومنهم وممن"):
                b -= 1
            if r.f[b - 1] in ("خرج", "وخرج") and r.f[b] in ("منها", "منهم", "منه"):
                b -= 1
            m["end"] = max(m["name"][1], min(b, m.get("stop", b)))
        for m in men:
            part = toks[m["start"]: m["end"]]
            covered += sum(len(t.w) for t in part)
            body = text_of(part)
            if part[0].f == "لابي":
                body = body[1:]
            if part[0].f.startswith("و") and part[0].f not in isms and not m["kin"]:
                body = body[1:]  # the joining و
            a, b = m["name"]
            nm = [t.w for t in toks[a:b]]
            if nm and a == m["start"] and toks[a].f.startswith("و") and toks[a].f not in isms:
                nm[0] = nm[0][1:]
            if nm and fold(nm[0]) in KUNYA_OBL | {"لابي"}:
                nm[0] = "أبو"  # "جد أبي محمد الحسن": the name in its own case
            name = re.sub(r"\s+ثم$", "", clean(" ".join(nm)))
            vol, page = part[0].page
            flat = body.replace("\n", " ")
            nz = NAZIL.search(flat[:600])
            d, bi = years(body)
            ff = [fold(x) for x in nm]
            lead = [x for x in ff if x not in HONOUR][:4]
            female = bool(lead) and (lead[0] == "ام" or "بنت" in lead or m["kin"] in ("اخته", "ابنته", "زوجته")
                                     or (lead[0] in FEMALE and "بنت" in ff))
            rec = {"id": "", "work": "ansab", "num": None, "vol": vol, "page": page, "female": female, "sigla": [],
                   "name": name, "header": flat[:300], "section": [x for x in (e["chapter"], e["nisba"]) if x],
                   "nazil": nz.group(1) if nz else None, "deaths": d, "births": bi,
                   "nisba": e["nisba"], "nisba_place": where, "chars": len(body), "text": body}
            base = f"ansab-v{vol:02d}-p{page}"
            seen[base] += 1
            rec["id"] = base + (f"-{seen[base]}" if seen[base] > 1 else "")
            out.append(rec)
            for key in ("deaths", "births", "nazil", "nisba_place", "female"):
                stats[key] += bool(rec[key])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in out:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"ansab {len(out):,} people  " + "  ".join(f"{k} {v:,}" for k, v in stats.items())
          + f"  share of the text {covered / read.total:.3f}")  # type: ignore[attr-defined]


if __name__ == "__main__":
    main()
