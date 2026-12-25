# -*- coding: utf-8 -*-
"""
Split al-Khazraji's خلاصة تذهيب تهذيب الكمال (d. after 923) into one record per
person - no model.

The book: al-Dhahabi's Tadhhib al-Tahdhib cut down to a few lines a narrator.
Men by name, men by kunya, men known as "Ibn so-and-so", by nisba, by title,
unnamed men whose name is known; then the same for women. The entries have no
number: an entry is a paragraph that opens with the sigla of the books in
brackets, "(خ م د) أحمد بن …".

How it is cut
  - A paragraph is an entry. The page breaks cut paragraphs in two (the file
    leaves the word "هامش" there); the second half is joined to the first when
    it does not open an entry, or when the first ends in the middle of a phrase
    ("وعنه", "بن", a bracket of sigla alone).
  - Some paragraphs hold several entries: they are cut before a bracket of sigla
    with a name after it, unless a word before it asks for the books ("وعنه (خ)").
  - Namesakes put in one entry to be told apart ("عباس بن الفضل بن أبي رافع …
    وعباس بن الفضل العدني … ذكروا تمييزا") are cut where the name comes again.
  - The lists of short forms ("أبو الزناد عبد الله بن ذكوان", "الأعرج عبد الرحمن
    بن هرمز") often run on in one line. There the chapter's letter gives the cut:
    under the letter waw a new item opens with "الو…", "أبو و…" or "ابن و…".

A record is one person as the book enters him. Beside the common fields:
  tamyiz    true: not a narrator of the Six Books, put in to be told apart
  kind      "ref": a pointer from one form of a name to another ("عباس المروزي
            في ابن عبد العظيم"); known_as is the short form of the lists and see
            the form pointed to
            "mubham": a person left unnamed in a chain; name is the name the book
            gives him, known_as the word in the chain ("خاله", "رجل")
  sigla     as printed, the four Sunan ("ع أ" in this file) written 4
  name      without the spelling notes ("بضم المهملة") and honorifics that stand
            inside it; header and text keep them

Left out: preface, closing words and the printer's notice on Ibn Hajar's Fath
al-Bari, the remark on which Hammad is meant, unnamed people the book does not
name or only guesses at ("لعله"), pointers that lead to no name,
footnote numbers and the word "هامش".

Usage: python -X utf8 tools/rijal/books/khulasa.py [--check]
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated, fold  # noqa: E402
from split_works import D, SRC, first_words  # noqa: E402

WORK = "khulasa"
OUT = D / "works" / f"{WORK}.jsonl"


def W(s: str) -> set[str]:
    return set(fold(s).split())


SIGLA = "خت خد خ مد مق م د تم ت سي س صد ص عس عخ ع كن كد ق فق بخ ز ي ل ف قد 4".split()
SIGLA_BY_LENGTH = sorted(SIGLA, key=len, reverse=True)
TAMYIZ = {"تمييز", "تميز", "تمييزا"}
SIG_WORD = r"(?:[ء-ي]{1,2}|دفق|قدس|دعس|زعس|زيج|أس|أم|تمييزا?|تميز|مقرونا|\d+)"
BRACKET = re.compile(rf"(?:(?<!\S)\(|^)\s*({SIG_WORD}(?:[\s،]+{SIG_WORD})*)\s*\)?\)(?:\s*{SIG_WORD}\))?")
# after these a bracket of sigla belongs to the sentence
ASKS = W("وعنه عنه وعنها عنها في له لها وله ولها عند عنده وروى روى وقال قال أن إن ان عن و وعن به فيه ورواه رواه وفي أخرج علق علقه من وعنده وثقه أو "
         "حديث شيخ وشيخ هو سمع غير سوى إلا مع لكن رمز وأخرج على قول وقول كتاب عندهم قوله")
STRICT = W("وعنه عنه وعنها عنها عند وعند عنده في وفي له روى وروى أن عن و انفرد وانفرد أخرجه رواه وقال قال أو")  # even if a name follows the bracket
ENDS = W("به حديث سنة شيخ")  # may close an entry as well
OPEN_END = ASKS | W("بن ابن أبي أبو أبا بنت عبد عبيد أم وأبي وأبو وابن ومحمد ابنه وابنه مولى سنة ومائة_ وعنه مات توفي قاله وعمرو_ البخاري_ بضم بفتح بكسر آخره")
LETTERS = {"الالف": "ا", "الباء": "ب", "التاء": "ت", "الثاء": "ث", "الجيم": "ج", "الحاء": "ح", "الخاء": "خ", "الدال": "د", "الذال": "ذ",
           "الراء": "ر", "الزاي": "ز", "السين": "س", "الشين": "ش", "الصاد": "ص", "الضاد": "ض", "الطاء": "ط", "الظاء": "ظ", "العين": "ع",
           "الغين": "غ", "الفاء": "ف", "القاف": "ق", "الكاف": "ك", "اللام": "ل", "الميم": "م", "النون": "ن", "الهاء": "ه", "الواو": "و", "الياء": "ي"}

# ---- the name ------------------------------------------------------------------
GLOSS_IN = re.compile(r"^(?:و?ب(?:ال)?(?:واحده|ضم|فتح|كسر|سكون|اسكان|تشديد|تخفيف|موحد|مهمل|معجم|تحتاني|مثنا|مثلث|فوقاني|نون|جيم|زاي|زاء|راء|لام|ميم|قاف|كاف|فاء|هاء|"
                      r"حاء|خاء|طاء|ظاء|عين|غين|صاد|ضاد|سين|شين|دال|ذال|واو|ياء|همز|الف|تصغير|فتحت|ضمت|كسرت|لفظ|وزن|اعجام|اهمال|تثقيل|تحريك|ضبط|"
                      r"مد|قصر)[هةنيات]*|مصغرا?|مكبرا?|اوله|اخره|واخره|تصغير|مخففا?|مشددا?|بوزن|بزنه|وزن)$")
GLOSS_ON = W("""بين بعدهما قبلهما الأولتين ألفين لامين أوله وأوله آخره وآخره ثانيه وثانيه ثالثه وثالثه رابعه أولهما أولهما ثانيهما الأول والأول الأولى والأولى الثاني والثاني الثانية والثانية الثالثة والثالثة
 الأولين الآخر الأخيرة الأخير ثم بعدها وبعدها بعد بعده وبعده قبلها وقبلها قبل قبله بينهما وبينهما بينها معا فيهما فيها منهما وكلاهما كلاهما مفتوحة مفتوحتين مكسورة مضمومة ساكنة مشددة مخففة
 مفتوح مكسور مضموم ساكن مشدد مخفف ساكنتين مكسورتين خفيفة ثقيلة الخفيفة الثقيلة المشددة المخففة المفتوحة المكسورة الساكنة المضمومة خفيف والتشديد والتخفيف التشديد والمد والقصر المد القصر
 الهمزة همزة وهمزة والهمزة الموحدة موحدة وموحدة والموحدة موحدتين الموحدتين وموحدتين المهملة مهملة ومهملة والمهملة مهملتين المهملتين والمهملتين ومهملتين المهملات مهملات المعجمة معجمة ومعجمة والمعجمة معجمتين المعجمتين والمعجمتين ومعجمتين
 المثناة مثناة ومثناة والمثناة المثلثة مثلثة ومثلثة والمثلثة التحتانية تحتانية وتحتانية والتحتانية تحتانيتين التحتانيتين الفوقانية فوقانية وفوقانية والفوقانية فوق تحت من نقطتين
 النون نون ونون والنون نونين النونين ونونين الجيم جيم وجيم والجيم جيمين الجيمين الزاي زاي وزاي والزاي الراء راء وراء والراء اللام لام ولام واللام الميم ميم وميم والميم ميمين الميمين القاف قاف وقاف والقاف قافين
 الكاف كاف وكاف والكاف الفاء فاء وفاء والفاء فاءين الهاء هاء وهاء والهاء الواو واو وواو والواو الياء ياء وياء والياء الألف ألف وألف والألف العين عين وعين والعين الغين غين وغين والغين الحاء حاء وحاء والحاء الخاء خاء وخاء والخاء
 الطاء طاء وطاء والطاء الظاء ظاء الصاد صاد وصاد والصاد الضاد ضاد وضاد والضاد السين سين وسين والسين الشين شين وشين والشين الدال دال ودال والدال الذال ذال وذال والذال التاء تاء وتاء والتاء الباء باء وباء والباء
 المهملتان معجمتان وسكون وإسكان وضم وفتح وكسر وتشديد وتخفيف وتثقيل وقد تفتح وقد تضم وقد تكسر وضمها وفتحها وكسرها وسكونها وتشديدها تشديد سكون إسكان ضم فتح كسر الكل كله الحروف حروف
 أيضا وبالضم وبالفتح وبالكسر وبالتشديد وبالتخفيف وبنون وبنونين وبموحدة وبموحدتين وبمهملة وبمعجمة وبمثناة وبمثلثة وبتحتانية وبجيم وبزاي وبراء وبفاء وبقاف وباللام وبميم وبواو وبضم وبفتح وبكسر وبسكون مصغر مصغرا مكبر مكبرا بلا بغير إضافة
 نسبة منقوطة العين الفوقية فوقية المفتوحتين المكسورتين المضمومتين مضمومتين المشالة وتحتانيتين وهاءين ثقيل الثقيل الخاء اسم الفاعل المفعول""")
STOP = W("""وحديث مجهولان أخذ تالف عن وعن وعنه وعنها عنه عنها روى روت يروي تروي له لها ولها وله قال وقال قالت في وفي هو وهو هي وهي صحابي صحابية الصحابي_ تابعي وثقه ووثقه ضعفه مات ماتت توفي توفيت قتل ولد أسلم أسلمت شهد شهدت
 نزيل نزل سكن أحد أخو أخت والد والدة جد جدة عم عمة خال خالة صاحب صاحبة ابنا كان كانت وكان وكانت أمير قاضي قاضيها إمام خطيب مجهول مجهولة ثقة صدوق ضعيف متروك موثق شيخ أرسل سمع سماعه رأى أدرك هاجر هاجرت بايع بايعت
 حليف سيد ذكره ذكر ذكروا ذكرا صوابه الصواب والصواب يأتي تقدم مر قيل وقيل ويقال يقال اسمه واسمه اسمها واسمها يكنى يعرف المعروف المشهور وهم مقل لا لم ليس ما كذا لعله وليس مستور حدث وفد ولي عداده عداده_ قدم أعتقه ختن ربيب ابنه
 زوج امرأة أم_ زوجة وزوجته حاضنة خادم خادمة خادمه كاتب حاجب مؤذن حجة حافظ رضي صلى رجل بخط كأنه من ممن استشهد غسيل الذي التي قديم مختلف أثنى روايته حديثه منكر كذاب صالح_ مؤدب مستملي وراق_ أول فارس
 لقبه لقب ولقبه الملقب يلقب ابنته مولده وأبوه وأمه أمه أبوه ثم_ عامل مفتي والي مشهور فقيه عالم عابد زاهد واسم أصله واه لين متهم وضعفه وأخوه فقط بصحابي عنهما حكى حكت وحدث بخبر كتب صح ضبطه قرأ
 وعم وجد ووالد وأخو نسبه نسب إن إذا مرسل مرسلا حديثها حديث وصاحب أبوها أخوها كنيته كنيتها وكنيته وكنيتها ولعله قلت تفرد انفرد غير ومولاهم_ مولاه مولاته_ وآخر فرد آخر أصغر مصنف رحال شيعي رافضي قدري ناصبي مرجئ ينسب وينسب أذن يرسل يدلس ويدلس مدلس تكلم متكلم وتكلم لزم سأل فرق سماه عمي صنف حدثنا ثنا أظنه محدث شاعر اسم بينه عالمها أميرها وليها غزا وغزا سيدهم سيدة قاص قبيلة موضع والمربد رضيع حفيد كبير قرية بطن وأحد أصح نسيج ووقع نسبة المفسر_ مدلسة رحل حج قرأ هكذا مثل وكيل خرساني_ مكاتب_ محله رأى يقلب بينهما رأس خدم شبيه عده وصاحبه وحبر دخل قد وقد وسماه وسماها حنكه رمي متأخر يتيم عقبي وفارس فارس إلى على ومن وهما هما بايعا وشهد ومات وتوفي وثق وكذا كذلك زاد وزاد وقد ذكرته وحديثه وروايته نزلت نزلوا ضعفوه وضعف أجمعوا اتفقوا وهاجر وأسلم وأسلمت وصاحبته وشيخ وجاء جاء قرأت وجماعة روي وروي بصيغة أخرج أخرجه وأخرجه سمعت وسمع وقاضي وقاضيها ويعرف وعرف عرف ونزل ولم ولا ولاه حكاه معدود مخضرم مذكور مذكورة خلط قاله جمع يلبس يتجر أكثر حجازي_ معلق مشترك جماعة وجماعة وخلق كلاهما نسيبة_ بلغني يعد يقولون سبط استصغر جليل صحابيان بنت_""")
STOP = {w for w in STOP if not w.endswith("_")}
STOP |= W("""زعم سبته اختلط بآخره لأبيه يصغر سأله أكبر فيمن غرق نشأ معناه جالس أقدم دعا كذبه دخلت سمي ثلاثة أحدهم عرقبه ضل ضربة عمل مؤلف لعبادته راو راوي
 تابعية تصغر إحدى تبدل قاتل أولاد أنه أنها إنه إنها""")
HONOUR = W("الحافظ الإمام الحجة العلم الحبر الصحابي الصحابية الفقيه الأمير الزاهد العابد العالم الثقة الثبت الحافظة القاضي العلامة المجتهد الشهيد المجاهد الناسك الولي الصادق")
PARTICLE = W("بن ابن بنت ابنة أبو أبي أبا أم عبد عبيد مولى مولاة ذو ذي ذات أخي أو ثم الله")
BY_KIN = W("أخو أخت والد والدة جد جدة عم عمة خال خالة ابنة ابن بنت مولى مولاة زوج امرأة أم زوجة صاحب حاضنة خادم خادمة")


GLOSS_LONE = GLOSS_ON - W("ثم من في اسم الأول والأول الثاني والثاني الآخر الأخير العين والعين فوق تحت كله الكل قبل بعد كلاهما وكلاهما معا أيضا بلا بغير نسبة الواو إضافة فيها منهما الراء لام اللام ميم عين الهاء") | W("وبعد مثله ممدودة ممدود مثقل مثقلة مصغرة ومد وشدد ولاء وضبطه والجسم تحتية وبالمد وبزيادة بزيادة ومثلثتين وراءين ولامين وزايين وفتحات ومومحدتين مهلمة مضمومين لمهملة لكسر مصعر بمثلة وبعكس ويعكس الممدودة مولدا أصلا بدل مع")
LIKE = re.compile(r"ك(?:معظم|عظيم|علي|زبير|امير|محمد|احمر|كتاب|غراب|جعفر|عنب|زفر|عمر|كريم|سحاب|شداد|صبور|حمزه|تنور|سكين|عليه|دحرج|معلم|جهينه|حذيفه|جهني|حسين|منبر|مسجد|محسن|مقعد|احمد|مطيع|جبار|ضراب|مضارب|مكحول|مدحرج|مخاصم|اعلم)$")  # "كعظيم": spelled like that word


VARIANT = {"او", "وقيل", "ويقال"}


def drop_glosses(t: list[str]) -> list[str]:
    out, i = [], 0
    while i < len(t):
        f = fold(t[i])
        if out and (GLOSS_IN.match(f) or f in GLOSS_LONE or LIKE.match(f)) and fold(t[i - 1]) not in ("بن", "ابن", "ابي"):
            i += 1
            if f in ("بلفظ", "بوزن", "بزنه", "وزن", "تصغير", "بتصغير"):  # and the word it is likened to
                i += 1
            while i < len(t) and (fold(t[i]) in GLOSS_ON or GLOSS_IN.match(fold(t[i]))):
                i += 1
            if fold(out[-1]) in VARIANT and len(out) > 1:  # "وقيل بكسر اللام": another spelling, not another name
                out.pop()
            continue
        out.append(t[i])
        i += 1
    return out


HARD = W("عن وعنه وعنها عنه في روى صحابي صحابية قال اسمه اسمها")  # end a name even after "عبد" or "بن"


def after_variant(t: list[str], k: int, out: list[str], first: set[str]) -> int | None:
    """Where the name goes on after a second form of a part of it that starts at k;
    None when no form of a name stands there or the name does not go on."""
    f = [fold(x) for x in t[k:k + 40]] + [""] * 4

    def whole(j: int) -> int:
        while f[j] in ("ابي", "ابو", "ام", "عبد", "عبيد") and f[j + 1] not in ("بن", "ابن", ""):
            j += 1
        return j + (2 if f[j:j + 2] == ["رب", "العزه"] else 1)
    if not f[0] or f[0] in STOP | HARD:
        return None
    if f[0] == "مولي":
        j = whole(1)
    elif f[0].startswith("ال") and len(f[0]) > 4 and f[1] not in ("بن", "ابن"):
        j = 1
    elif f[0] in ("ابو", "ام"):
        j = whole(0)
    else:
        j = whole(1 if f[0] in ("بن", "ابن", "بنت") else 0)
        # a spelling of the same word: the descent after it is the person's own
        same = f[0] not in ("بن", "ابن", "بنت") and SequenceMatcher(None, f[j - 1], fold(out[-1])).ratio() >= 0.5
        # and so when no father was named yet: "بشير أو رفاعة بن عبد المنذر", but not "بلال أو داود بن بلال"
        lone = f[0] not in ("بن", "ابن", "بنت") and fold(out[-1]) in first and f[j + 1] != fold(out[-1]) \
            and (fold(t[k - 1]) == "او" if len(out) == 1 else out[0] in ("أبو", "أم") and fold(out[-2]) not in PARTICLE)
        if (same or lone) and f[j] in ("بن", "ابن"):
            return k + j
        while f[j] in ("بن", "ابن"):
            j = whole(j + 1)
    return k + j if f[j].startswith("ال") or f[j] in VARIANT | {"ابو", "ام", "مولي", "مولاهم"} \
        or out[0] in ("أبو", "أم", "ابن") and f[j] in first else None


def name_of(text: str, first: set[str] = frozenset()) -> str:
    """The name that opens an entry, without spelling notes and honorifics."""
    t = [w for w in re.sub(r"[()«»\"،.:؛\[\]/-]", " ", text[:700]).split() if not w.isdigit()]
    t = drop_glosses(t)
    out: list[str] = []
    i = -1
    while i + 1 < min(len(t), 60):
        i += 1
        w, f = t[i], fold(t[i])
        nxt = fold(t[i + 1]) if i + 1 < len(t) else ""
        last = fold(out[-1]) if out else ""
        joined = last in PARTICLE - {"الله"}
        if out and f in VARIANT:  # "بن مخارق أو مخراق الضبعي", "بن سليم وقيل ابن سليمان التجيبي": the first form is kept
            k = after_variant(t, i + 1, out, first)
            if k is None:
                break
            i = k - 1
            continue
        if out and joined and f in HARD:
            break
        if out and not joined and f in ("اسمه", "واسمه", "اسمها", "واسمها") and out[0] in ("أبو", "أم", "ابن") and nxt not in STOP:
            rest = name_of(" ".join(t[i + 1:]), first)  # "أبو العلانية اسمه مسلم"
            return " ".join(out + [rest]) if rest and not rest.startswith(("كنيته", "أبو")) else " ".join(out)
        if out and not joined and f in STOP:
            if len(out) == 1 and f in BY_KIN and nxt != "اهل":  # "سعد جد هود": the kinship is all there is
                out += t[i:i + 2]
                if nxt in PARTICLE:
                    out += t[i + 2:i + 3]
            break
        if out and not joined and f in HONOUR:
            continue
        if out and not joined and re.match(r"و[ء-ي]{3}", f) and f not in first and f not in ("والد", "وزير"):  # "الخازكي وخازك من سواحل البصرة"
            if f.startswith("وال") and f.endswith("ي") and out[0] not in ("ابن", "أبو"):
                if not last.startswith("ال"):  # "داود بن نصير والطائي", a misprint
                    out.append(w[1:])
                continue  # "العجلي والأزدي الكوفي"
            break
        if out and not joined and re.match(r"و(?:ابو|ابي|ابن|عبد|محمد|احمد|ام|اخ|غير|جماع|هذا|هذه)", f):
            break
        if out and not joined and f[0] == "و" and f[1:] in first and f not in first:  # "عبد الرحمن وابناه", "إبراهيم وعلي"
            break
        out.append(w)
    while out and fold(out[-1]) in PARTICLE - {"الله", "عبيد"} | {"و"} and not (len(out) > 1 and out[-1] == "عبد" and out[-2] == "بن"):
        out.pop()
    return " ".join(out)


def sigla_of(s: str) -> tuple[list[str], bool]:
    s = re.sub(r"[()،]", " ", s)
    s = re.sub(r"(?<!\S)ع\s+أ(?=\s|$|م\s|س\s)", " 4 ", s)
    out = []
    for w in s.split():
        if w in TAMYIZ or w == "مقرونا" or w.isdigit() and w != "4":
            continue
        while w:  # "دفق" is د فق
            hit = next((x for x in SIGLA_BY_LENGTH if w.startswith(x)), None)
            if hit:
                out.append(hit)
            w = w[len(hit):] if hit else w[1:]
    return out, any(x in s for x in TAMYIZ)


# ---- the book ------------------------------------------------------------------
def tidy(s: str) -> str:
    s = re.sub(r"</?span>|(?<!\S)هامش(?!\S)", "", s)
    s = re.sub(r"\(\s*\d+\s*(?=[ء-ي])", "", s)
    s = clean(re.sub(r"(\([^()]{0,30}?)\s*\(\d+\)(?!\))", r"\1", s) if re.match(r"\([ء-ي\s]{1,20}\(\d+\)", s) else s)
    return s


def mode_of(sec: list[str]) -> str:
    """entry, ref, mubham or "" (nothing to take) for the chapter one stands in."""
    s = " / ".join(fold(x) for x in sec)
    if "كتاب" not in s and "الخاتمه" not in s and "خاتمه" not in s:
        return ""
    if "الفصل الثامن" in s or "المجهولات" in s:
        return "mubham"
    if re.search(r"وتقدم اسم|تقدم اسمه$|فيمن تقدم اسم|فيمن لقب|الالقاب", s):
        return "ref"
    return "entry"


def paragraphs_of(path: Path) -> list[dict]:
    """The paragraphs with their page and chapter; those cut by a page break
    are still in two."""
    out: list[dict] = []
    page, broke = 1, False
    sections: dict[int, str] = {}
    head = None  # the heading just read, for the ones that run on into a paragraph
    started = False
    for line in path.read_text(encoding="utf-8").splitlines():
        m = re.search(r"PageV\d+P(\d+)", line)
        if line.startswith("### |"):
            s = re.match(r"^### (\|+)\s*(.*)$", line)
            title = clean(s.group(2)).strip()
            lv = len(s.group(1))
            if title.startswith("كتاب"):
                started, sections = True, {}
            if re.match(r"الفصل|\(?النوع", title):
                lv = 2 if title.startswith("الفصل") else 3
            elif title.startswith("توابع"):
                lv = 4
            elif title.startswith(("القسم", "كتاب", "الخاتمة", "خاتمة")):
                lv = 1 if title[0] != "ك" else 0
                sections = {k: v for k, v in sections.items() if k == 0}
            elif title.startswith("ومن كني") or title == "فصل":
                continue
            sections = {k: v for k, v in sections.items() if k < lv}
            sections[lv] = title
            head, broke = lv, False
        elif line.startswith("# ") and started:
            t = line[2:]
            if head is not None:
                h = tidy(t)
                if re.match(r"[ء-ي]*\d?\)$", h) or not h or GLOSS_IN.match(fold(h.split()[0])) and len(h) < 60 or h.startswith("النوع"):
                    if h.startswith("النوع"):
                        sections[3] = h
                    elif h:
                        sections[head] = (sections[head] + ("" if h == "ان)" else " ") + h).strip()
                    out.append({"skip": True, "raw": "", "sec": [], "page": page, "broke": False})
                    if m:
                        page = int(m.group(1)) + 1
                    continue
            if re.match(r"-?\s*حرف ", tidy(t)):
                sections[4] = tidy(t)
                continue
            bare = fold(tidy(t))
            if re.sub(r"[()]", "", bare) in LETTERS:
                sections[4] = re.sub(r"[()]", "", tidy(t))
                continue
            lead = re.match(r"^\(?(ال[ء-ي]+)\)\s*", bare)
            if lead and lead.group(1) in LETTERS:
                sections[4] = tidy(t).split(")")[0].strip("( ")
                t = t[t.index(")") + 1:]
            head = None
            out.append({"raw": t, "sec": [sections[k] for k in sorted(sections)], "page": page, "broke": broke})
            broke = False
        elif line.startswith("~~") and out:
            out[-1]["raw"] += " " + line[2:]
        if m:
            page, broke = int(m.group(1)) + 1, True
    for p in out:
        p["cut"] = bool(re.search(r"هامش\s*(?:PageV\w+)?\s*$", p["raw"]))
        p["text"] = tidy(re.sub(r"(?:\s*هامش)+\s*(?:PageV\w+)?\s*$", "", p["raw"]))
        if p["text"] == "-" or p["text"] == "مرجى":
            p["text"] = ""
    return [p for p in out if p["text"]]


def chapter_name(sec: list[str]) -> str | None:
    m = re.search(r"من اسم(?:ه|ها)\s+([^)]*)", sec[-1]) if sec else None
    return fold(m.group(1)).replace("(", "").strip() if m else None


def opens(text: str, sec: list[str], first: set[str]) -> bool:
    """Does this text (sigla taken off) open with a person's name?"""
    f = re.sub(r"^اسحق ", "اسحاق ", re.sub(r"^اسمعيل ", "اسماعيل ", fold(text)))
    ch = chapter_name(sec)
    if ch and (f + " ").startswith(ch + " "):
        return True
    w = f.split()
    if not w:
        return False
    if ch and len(w) > 1:
        return False
    return w[0] in first or w[0] in ("ابو", "ام", "ابن", "عبد", "عبيد")


POINTER = re.compile(r"^(?P<n>.{3,90}?)\s+(?:يأتي\s+|مر\s+)?(?:هو\s+)?في\s+(?:ترجمة\s+)?(?P<see>(?:ابن|ابي|أبي|الكنى|عبد|عبيد|محمد|[ء-ي]+)(?:\s+\S+){0,6})$")
IS = re.compile(r"^(?P<n>.{3,60}?)\s+(?:هو|هي|الصواب|صوابه)\s+(?P<see>(?!الذي)(?:ابن|أبو|أم|[ء-ي]+)(?:\s+\S+){0,5})$")


# a rare name after its sigla: "بور بضم أوله آخره راء ابن أصرم"
LIKE_NAME = re.compile(r"^(?!(?:و|قال|له|فرد|في|هو|هي|عن|قوله|ثقة|موثق|تعليق|حديث|روى|بواسطة|بواحد|بآخر|بحديث|بثلاث|بأربع|بخمس|بست|بسبع|بثمان|بتسع|بأحد|باثن)[ء-ي]*\s)[ء-ي]{2,}\s(?:\S+\s){0,12}?(?:ابن|بن|بنت|صحابي|صحابية|عن)\s")
COMPLETE = re.compile(r"(?:حبان|حديث|ومائة|ومائتين|معين|النسائي|حاتم|زرعة|ثقة|مجهول|في ابن \S+( \S+)?|البخاري)$")


def join(paras: list[dict], first: set[str], log: list | None = None) -> list[dict]:
    """Put the halves of a paragraph together again."""
    out: list[dict] = []
    for p in paras:
        prev = out[-1] if out else None
        t = p["text"]
        b = BRACKET.match(t)
        if prev and prev["sec"] == p["sec"] and mode_of(p["sec"]):
            words = prev["text"].split()
            tail = fold(words[-1])
            only_sigla = bool(re.fullmatch(r"\([ء-ي\s\d(]{1,26}\)?", prev["text"]))
            ref = bool(POINTER.match(t) or IS.match(t)) and opens(t, p["sec"], first)
            after = p["broke"] or prev["cut"]
            why = ""
            if only_sigla:
                why = "sigla alone"
            elif b:
                rest = t[b.end():].strip()
                asks = tail in W("وعنه وعنها عند في له روى") or tail == "عنه" and fold(words[-2]) != "الله"
                asks = asks or tail in W("وانفرد انفرد قرنه وصحح صحح حسن وحسن") or bool(re.match(r"ب(?:واحد|آخر|حديث|ثلاث|أربع|خمس|ست|سبع|ثمان|تسع|أحد|اثني|اثنين|فرد)", rest))
                if asks and not opens(rest, p["sec"], first) and not LIKE_NAME.match(rest):
                    why = "sigla inside"
            elif t.startswith(("(", "إذا روى")):
                pass  # sigla cut by the page break, or a name in brackets
            elif after and tail in HARD | {"ابي", "عبد"}:
                why = "open end"
            elif not after and (mode_of(p["sec"]) != "entry" or ref or POINTER.match(t) and not chapter_name(p["sec"])
                                or re.match(r"[ء-ي]+ (?:بالفتح |بالضم )?(?:الله |الرحمن )?(?:بن|بنت) |(?:أبو|أم) ", t) and tail not in OPEN_END - ENDS):
                pass
            elif tail in ("بن", "ابن") or tail in OPEN_END and words[-1] != "علي" and not ref and not (tail in ENDS and opens(t, p["sec"], first)):
                why = "open end"
            elif mode_of(p["sec"]) == "entry":
                if not opens(t, p["sec"], first) and not re.match(r"(?:سي|بخ|خت|عس)\s", t):
                    why = "page" if p["broke"] or prev["cut"] else "no name"
                elif (p["broke"] or prev["cut"]) and not ref and not COMPLETE.search(prev["text"]):
                    why = "page, name"
            elif prev["cut"] and mode_of(p["sec"]) == "ref" and not re.match(r"(?:أبو|أم|ابن|ال)", t):
                why = "page ref"
            if why:
                if log is not None:
                    log.append((why, prev["text"][-50:], t[:70]))
                prev["text"] += " " + t
                prev["cut"] = p["cut"]
                continue
        out.append(dict(p))
    return out


def cut_inline(p: dict, first: set[str], log: list | None = None) -> list[str]:
    t = p["text"]
    at = [0]
    for m in BRACKET.finditer(t):
        before = fold(t[:m.start()]).split()
        rest = t[m.end():].strip()
        if m.start() == 0 or not before or before[-1] in (STRICT if opens(rest, p["sec"], first) else ASKS | STRICT):
            continue
        good = opens(rest, p["sec"], first) and not re.match(r"(?:ابن|أبو) [^ ]+ (?:و|في)", rest) or LIKE_NAME.match(rest) and not chapter_name(p["sec"])
        if log is not None and not good:
            log.append(("not cut", t[max(0, m.start() - 40):m.start()], t[m.start():m.end() + 45]))
        if good:
            if log is not None:
                log.append(("inline", t[max(0, m.start() - 40):m.start()], t[m.start():m.end() + 45]))
            at.append(m.start())
    if "الكنى" in " ".join(p["sec"]):  # a kunya with no sigla before it
        at += [m.end() for m in re.finditer(r"(?:حبان|مجهول|حديث|ثابت|حاتم|النسائي) (?=أبو \S+ (?:ال\S+ ){0,2}(?:عن|صحابي) )", t)]
    if mode_of(p["sec"]) == "entry":  # namesakes in one entry: "عباس بن الفضل بن أبي رافع … وعباس بن الفضل العدني …"
        b = BRACKET.match(t)
        n = re.match(r"((?:عبد |عبيد )?\S+ بن (?:(?:أبي|عبد|عبيد|أم) )?\S+) ", t[b.end():].strip() if b else t)
        if n and " وهو " not in t[:160]:
            at += [m.start() + 1 for m in re.finditer(rf" و{re.escape(n.group(1))} ", t)]
    at = sorted(set(at))
    return [t[a:b].strip() for a, b in zip(at, at[1:] + [len(t)])]


def cut_refs(t: str, sec: list[str], first: set[str]) -> list[str]:
    """Items of a list of short forms that stand in one line."""
    letter = next((v for k, v in LETTERS.items() if re.search(rf"\b{k}\b", fold(sec[-1]))), None)
    w = t.split()
    f = [fold(x) for x in w]
    title = re.search(r"نسب|القاب", fold(" ".join(sec)))
    isms = first | {"عبد", "عبيد", "ابو", "اسمه", "قيل", "في", "مختلف", "لقب", "معروف", "الحرث", "الحسن", "الحسين", "الفضل", "القاسم", "العباس", "الوليد", "المغيرة"}
    at = [0]
    for i in range(1, len(w) - 1):
        if not letter or f[i] in ("بن", "بنت", "الله") or f[i - 1] in ("بن", "ابن", "ابي", "ابو", "عبد", "بنت", "ام", "اسمه", "عبيد", "ابنا", "الي"):
            continue
        core = lambda x: x[2:] if x.startswith("ال") and len(x) > 4 else x  # noqa: E731
        if f[i] in ("ابو", "ابن", "ام") and not title:
            n = f[i + 1]
            if n in ("ابي", "ام") and i + 2 < len(w):
                n = f[i + 2]
            if core(n).startswith(letter) and f[i] == f[0]:
                at.append(i)
        elif title and (f[i].startswith("ال") and core(f[i]).startswith(letter) or not f[i].startswith("ال") and f[i].startswith(letter) and f[i] not in first):
            if (f[i + 1] in isms or f[i].startswith("ال") and not f[i + 1].startswith("ال")) and i - at[-1] > 1 and f[i] not in ("ابو", "اسمه", "اسماعيل"):
                at.append(i)
    return [" ".join(w[a:b]) for a, b in zip(at, at[1:] + [len(w)])]


def short_end(f: list[str], title: bool, first: set[str]) -> int:
    """How many words of a pointer are the short form: "أبو العلاء بن سنان الشامي | برد"."""
    def whole(i: int) -> int:  # the word at i with what it leans on
        while i < len(f) and f[i] in ("ابي", "ابو", "عبد", "عبيد", "ام", "ابن", "بن", "بنت", "بني", "ال") and i + 1 < len(f) and f[i + 1] not in ("بن", "بنت"):
            i += 1
        return i + 1
    if title:
        return next((i for i in range(1, len(f)) if (f[i] in first or f[i] in ("عبد", "عبيد", "ابو")) and f[i - 1] not in ("بن", "ابو", "ابي", "عبد")), 1)
    i = start = whole(0)
    back = i
    while i < len(f) and (f[i] in ("بن", "بنت", "مولي") or f[i].startswith("ال") and len(f[i]) > 4):
        if f[i].startswith("ال") and i + 1 < len(f) and (f[i + 1] == "بن" or f[i + 1] == "ابن" and f[i] in first):  # a nisba has no "بن" after it: "النعمان بن ثابت"
            return i
        back = i if f[i].startswith("ال") else back
        i = whole(i) if f[i] != "مولي" else whole(i + 1)
    return i if i < len(f) else back if back < len(f) else start


def cut_chain(t: str, sec: list[str], first: set[str]) -> list[str]:
    """Chapter of the unnamed: "… هي صفية بنت أبي عمرو إسماعيل بن إبراهيم عن رجل …"."""
    letter = next((v for k, v in LETTERS.items() if re.search(rf"\b{k}\b", fold(sec[-1]))), None)
    w = t.split()
    f = [fold(x) for x in w]
    at = [0]
    for i in range(3, len(w) - 2):
        if letter and f[i].startswith(letter) and f[i] in first | {"عبد"} and f[i - 1] not in PARTICLE | W("عن هو هي قال اسمه اسمها حدثنا إلى في") - {"الله"} \
                and re.match(r"(?:\S+ ){1,6}?(?:عن|حدثني|حدثنا|قال) ", " ".join(w[i:]) + " ") and re.search(r"(?:هو|هي|اسمه|اسمها|في) ", " ".join(w[at[-1]:i])):
            at.append(i)
    return [" ".join(w[a:b]) for a, b in zip(at, at[1:] + [len(w)])]


# "عن رجل هو ثعلبة بن زهدم", "عن أمه هي أم سليم وعن خالته هي أم حرام"
MUBHAM = re.compile(r"(?:^|\s)(?P<who>(?:و?عن|قال|و?آخر|و?حدثني|و?حدثنا|أن|و?أخبرني|بلغني|الذي)\s(?:(?!و?عن\s)\S+\s){0,8}?|(?:و?عمن|و?ممن)\s(?:\S+\s){1,4}?|^)"
                    r"(?:قيل\s|يقال\s|الصواب\s)?(?:هو|هي|اسمه|اسمها|سماها البيهقي)\s+(?P<n>\S.*?)(?=\sو(?:عن|عمن|الذي|حدثني|آخر|أخبرت)\s|$)")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    log: list | None = [] if "--check" in sys.argv else None
    first = {w for w in map(fold, first_words()) if len(w) > 2}
    paras = paragraphs_of(next(SRC.glob("0923IbnCabdAllahKhazraji*")))
    total = sum(len(p["text"]) for p in paras if mode_of(p["sec"]))
    recs, left, taken = [], [], 0
    seen: Counter = Counter()
    for p in join(paras, first, log):
        mode = mode_of(p["sec"])
        if not mode:
            continue
        if re.match(r"وهذا آخر الكتاب", p["text"]):
            break
        if p["text"].startswith("اني ") and p["sec"][-1].startswith("ال"):  # the file took "السين" of "السيناني" for a heading
            p["text"] = p["sec"][-1] + p["text"]
        items = cut_inline(p, first, log)
        if mode == "ref":
            items = [x for it in items for x in cut_refs(it, p["sec"], first)]
        elif mode == "mubham":
            if p["text"].startswith("قال الحافظ المزي"):
                continue
            items = [x for it in items for x in cut_chain(it, p["sec"], first)]
        for it in items:
            m = BRACKET.match(it)
            sigla, tamyiz = sigla_of(m.group(0)) if m else ([], False)
            body = it[m.end():].strip() if m else it
            if re.match(r"و(?:[ء-ي]+ )", body) and mode == "entry" and fold(body.split()[0])[1:] in first and fold(body.split()[0]) not in first:
                body, tamyiz = body[1:], True
            if body.startswith("إذا "):  # which Hammad is meant
                left.append(it)
                continue
            u = re.match(r"^((?:خت|بخ|سي|عس|مد|قد|فق)\s)+(?=[ء-ي]{3})", body) if not m and mode == "entry" else None
            if u:  # "سي عبيد الله بن …" printed without its bracket
                sigla, body = u.group(0).split(), body[u.end():]
            rec = {"id": "", "work": WORK, "num": None, "vol": 1, "page": p["page"], "female": "النساء" in p["sec"][0], "sigla": sigla,
                   "name": "", "header": body[:300], "section": [re.sub(r"^[-\s]+", "", s).strip(" ()") for s in p["sec"]], "nazil": None}
            extra: dict = {"tamyiz": True} if tamyiz else {}
            people = []  # name and what goes with it
            if mode == "mubham":
                for x in MUBHAM.finditer(body):
                    who = re.sub(r"^(?:و?عن|قال|و?حدثني|و?حدثنا|أن|و?أخبرني|قال قال)\s", "", x.group("who")).split(" الذي")[0].strip()
                    name = name_of(x.group("n"), first)
                    if name and fold(name).split()[0] not in W("لا في من عن مجهول أو ابن_ أخوه أبوه جده عمه لعله هو"):
                        people.append((name, {"kind": "mubham", "known_as": who or None}))
            elif mode == "ref":
                w = drop_glosses(body.split())
                title = bool(re.search(r"نسب|القاب", fold(" ".join(p["sec"]))))
                k = short_end([fold(x) for x in w], title, first)
                see = re.sub(r"^(?:اسمه|قيل هي|هو|هي|و?قيل اسمه|وقيل|قيل|في ترجمة|في|يكنى)\s+", "", " ".join(w[k:]))
                x = re.match(r"عن\s.*?\s(هو|في)\s+(?:ترجمة\s+)?(.+)$", see)  # "أبو فروة عن ابن خلاد هو يزيد بن سنان"
                see = x.group(2) if x else see
                # "أبو مالك بن ثعلبة تقدم في الأسماء", "أبو مسكين شيخ لقيه طلحة": no other name is given
                bare = x and x.group(1) == "في" or not x and re.match(r"(?:في الأسماء|آخر|شيخ|عن|تقدم|يأتي|قال|وعنه|صحابي|صحابيان|اثنان|لعله|كأنه|ترجمة|غير)\s", " ".join(w[k:]) + " ")
                if see and fold(see) not in W("جماعة خلق وجماعة"):
                    people.append((" ".join(w[:k] if bare else [*w[:k], name_of(see, first)]).strip(), {"kind": "ref", "known_as": " ".join(w[:k]), "see": see}))
            else:
                x = POINTER.match(body) or IS.match(body)
                if x and not re.search(r"(?:^|\s)(?:و?عنه|و?عنها|عن|صحابي|روى|وثقه|مات|ليس|له|قال|وقيل|ويقال)\s", body + " "):
                    extra |= {"kind": "ref", "known_as": None, "see": re.sub(r"\s+(?:يأتي|تقدم|مر)$", "", x.group("see"))}
                people.append((name_of(body, first), {}))
            people = [q for q in people if q[0] and len(body) > 3]
            if not people or body.startswith("فيه ترجمة"):
                left.append(it)
                continue
            taken += len(it)
            deaths, births = dated([body], DEATH_RE)[:8], dated([body], BIRTH_RE)[:4]
            for name, more in people:
                base = f"{WORK}-v01-p{p['page']}"
                seen[base] += 1
                recs.append(rec | extra | more | {"id": base + (f"-{seen[base]}" if seen[base] > 1 else ""), "name": name,
                                                  "deaths": deaths, "births": births, "chars": len(it), "text": it})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in recs:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    kinds = Counter(r.get("kind", "person") for r in recs)
    print(f"{WORK} {len(recs):,} records  {dict(kinds)}  women {sum(r['female'] for r in recs):,}  deaths {sum(bool(r['deaths']) for r in recs):,}"
          f"  one-word names {sum(' ' not in r['name'] for r in recs):,}  share of text {taken / total:.3f}  left out {len(left)}")
    if log is not None:
        for row in log:
            print(" | ".join(row))
        for x in left:
            print("LEFT |", x[:150])


if __name__ == "__main__":
    main()
