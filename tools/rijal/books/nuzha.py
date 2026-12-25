# -*- coding: utf-8 -*-
"""
Ibn Hajar al-ʿAsqalani (d. 852), Nuzhat al-albab fi l-alqab: one record per man
listed under a nickname — no model.

The book is in three chapters: nicknames that look like names, trades and
qualities ("الأعمش"), nicknames that look like a kunya, and nicknames that look
like a nisba, each by letter. The editor numbered the men 1-3279, and the file
keeps the numbers ("### $ 13 - ", "$$" for a woman), so the cut is by number;
what the file does not mark is where the nickname stops and the name begins.

How it is cut
  - one number is one record. An unnumbered man on a line of his own under a
    number ("ومحمد بن إسماعيل الفراء …") gets a record too, with "-2" to the id;
  - "الأحدب جماعة منهم" stands at the foot of the number before: it is taken off
    there and put at the head of the first man of the group. The men after him
    ("وآخر", "ومنهم", "والثاني", "ومحمد بن عبيد") take the nickname from it;
  - `known_as` is the nickname without the spelling note ("بفتح أوله");
  - `name` is what follows "هو", "اسمه", "لقب", or opens the next line or the
    sentence like a name. An ism alone takes the nickname with it ("ذو الغرة
    اسمه يعيش" = "يعيش ذو الغرة"). Where the book gives no name ("ذكره ابن منده
    وبيض لاسمه") the nickname as written stands in its place, with no_name;
  - `ism`: "قتيبة بن سعيد يقال اسمه يحيى" keeps the known name, and يحيى here.
What is left out: the preface and the closing note, numbers that only point to
another place ("تقدم في", "يأتي في") or name nobody ("علم الدين كثير جدا"), the
titles of a whole class ("لقب من ملك الصين"), the bare "ومنهم" between two men,
letter titles.

page: only the first page of each letter has its number in the file, the other
page marks are empty (PageV00P000). The page is counted from the last printed
number; at the end of a letter it can be a page or two short.

Writes .rijal-sources/derived/works/nuzha.jsonl (OpenITI text, outside git).

Usage:
    python -X utf8 tools/rijal/books/nuzha.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated  # noqa: E402
from split_works import NAZIL, RUN_ON, STOP, TAIL, VERDICT, digits, first_words  # noqa: E402

REPO = Path(__file__).resolve().parents[3]
SRC = REPO / ".rijal-sources" / "openiti"
OUT = REPO / ".rijal-sources" / "derived" / "works" / "nuzha.jsonl"
WORK = "nuzha"

ENTRY = re.compile(r"^### (\${1,2})\s*(\d+)\s*(?:ms\d+)?\s*-?\s*(.*)$")
PAGE = re.compile(r"PageV(\d+)P(\d+)")
MISPRINT = {(1, 543): (1, 453)}  # between 439 and the end of the volume

SON = {"بن", "ابن", "بنت", "ابنة"}
# "X جماعة منهم", "X اثنان", at the end of a line
MANY = r"(?:جماعة|اثنان|اثنين|إثنان|ثلاثة|أربعة|خمسة|ستة|سبعة|كثير|كثيرون|عدة)"
AMONG = r"(?:و?منهم|و?من (?:أشهرهم|أقدمهم|أولهم|أجلهم)|أشهرهم|أولهم|أقدمهم|فمنهم|و?هما|و?هم|أحدهم|أحدهما|الأول)"
HEAD_END = re.compile(rf"^(?:وأما من لقب\s+)?(.+?)\s+(?:(?:لقب\s+(?:به\s+)?)?{MANY}(?:\s+{AMONG})?|{AMONG})$")
ONLY_AMONG = re.compile(rf"^(?:و?من المتأخرين|و?من القدماء|و?من المحدثين|{AMONG}|{MANY}|و?لقب به(?:ا)?(?:\s+{MANY})?(?:\s+{AMONG})?|و?آخرون)$")
# Spelling notes after a nickname
SPELL = re.compile(
    r"\s(?=(?:بالضم|بالفتح|بالكسر|بقافين|بالتحتاني\S*|بالفوقاني\S*|بالتثنية|بمهملات|بفتح|بضم|بكسر|بفتحات|بفتحتين|بضمتين|بكسرتين|بضمات|بالتصغير|بالتشديد|بالتخفيف|بالتثقيل|بتشديد|بتخفيف|بتثقيل|بموحد\S*|بمهمل\S*|بمعجم\S*|"
    r"بمثنا\S*|بمثلث\S*|بمثله|بنون|بنونين|بنونات|بسكون|بفاء|بقاف|بكاف|بلام|بميم|بميمين|بجيم|بجيمين|بحاء|بخاء|بدال|بذال|براء|بزاي\S*|بسين|بشين|بصاد|بضاد|بطاء|بظاء|"
    r"بعين|بغين|بهاء|بواو|بياء|بتاء|بباء|بألف|بالجيم|بالحاء|بالخاء|بالراء|بالزاي|بالسين|بالشين|بالصاد|بالضاد|بالطاء|بالظاء|بالعين|بالغين|بالفاء|بالقاف|"
    r"بالكاف|بالميم|بالنون|بالهاء|بالياء|بالدال|بالذال|بالباء|بالتاء|بالثاء|بالموحد\S*|بالمهمل\S*|بالمعجم\S*|بالمثنا\S*|بالمثلث\S*|بالمد|بالقصر|بلا هاء|بلا|بغير|بزيادة|بوزن|بلفظ|"
    r"باسم|آخره|وآخره|أوله|وزن|مصغر|مصغرا|بزائين|برائين|بذالين|بالتكبير|مخفف|مخففا|مشدد|مشددا|مثقل|كالأول|كالذي|مثل|بصيغة|بحذف|بإسكان|بصورة|على وزن|مفتوح)(?:\s|$))")
SPELL_WORDS = re.compile(
    r"^(?:و?(?:ب|بال|ال)?(?:فتح\S*|ضم\S*|كسر\S*|سكون|تشديد\S*|تخفيف\S*|تثقيل\S*|تصغير\S*|موحد\S*|مهمل\S*|معجم\S*|مثنا\S*|مثلث\S*|تحتاني\S*|فوقاني\S*|نون\S*|هاء|ياء|"
    r"فاء|قاف|كاف|لام|ميم(?:ين)?|جيم(?:ين)?|حاء|خاء|دال|ذال|راء|زاي(?:ين)?|سين|شين|صاد|ضاد|طاء|ظاء|عين|غين|واو|باء|تاء|ثاء|ألف|همزة|مد|قصر|غير|زيادة|وزن|لفظ|أول\S*|آخر|آخره|ثاني\S*|"
    r"ثقيلة|خفيفة|ثقيل|خفيف|مفتوح\S*|مضموم\S*|مكسور\S*|ساكن\S*|مشدد\S*|مخفف\S*|مثقل\S*|مصغر\S*|ممدود\S*|مقصور\S*|بينهما|بعدها|بعده|قبلها|ثم|و|أيضا|الأولى|الثانية|صيغة|النسبة|اسم|"
    r"الطائر|الحروف|بدل|كالأول|كالذي|قبله|لكن|على|الذي|بلا|في|من|وقد|تبدل|حذف|إسكان|الحيوان|الحيوانات|منونا|تنوين|بمثله|فتحات|فتحتين|ضمتين|بفتحات))$")
# Words that end the nickname, besides the marks above
NICK_END = re.compile(
    rf"\s(?=(?:مثله|تثنية|مخضرم|ثالث|رابع|وقد|الذي|الذين|التي|أول|امرأة|وزير|حاجب|مولى|ممدوح|مغن|تابعي|نائب|ممن|حنفي|قالها|اسمه|و?هو|و?هي|هو\S+|و?اسمه|و?إسمه|و?اسمها|و?لقب|و?لقبه|و?يقال|و?قيل|والد|والدة|أحد|جد|الشاعر|الصحابي|صحابي|شاعر|المشهور|من|كان|كانت|عن|"
    rf"تقدم|يأتي|تأتي|مضى|سيأتي|ذكره|ذكرها|قال|آخر|أيضا|يكنى|كنيته|{MANY}|{AMONG}|له|جاهلي|محدث|شيخ|في|صاحب|اسم|قيل|واسم|النحوي|المحدث|الخليفة|غير|وغيره|روى|"
    rf"بن|ابن|بنت)(?:\s|$))")
IS = re.compile(r"(?:^|\s)(?:و?[اإ]سمه(?:ا)?|و?يسمى)\s+(?!اسم\s|كنيته|أبيه|مختلف|لا\s|غير)(?:(?:أيضا|هو|فيما قيل|قيل|يقال|كان|على الصحيح|في الأصل)\s+)*")
LEAD = re.compile(
    r"^(?:(?:و?اشتهر به(?: من المحدثين)?|وقد لقب ب\S+|و?في عصرنا|و?بالأندلس|و?آخرون|ولده|و?هو|و?هي|و?هما|و?منهم|فمنهم|و?لقب به(?:ا)?(?: أيضا)?|و?يلقب به(?:ا)?|و?لقب|و?آخر|و?الآخر|و?أحدهما|و?أحدهم|و?ثالث|و?رابع|و?الثاني|و?الأول|"
    r"و?ثانيهم(?:ا)?|و?(?:ثالث|رابع|خامس|سادس|سابع|ثامن|تاسع|عاشر)هم|و?ال(?:ثالث|رابع|خامس|سادس|سابع|ثامن|تاسع|عاشر)|(?:الحادي|الثاني|الثالث|الرابع) عشر|"
    r"و?أولهم(?:ا)?|و?أشهرهم|و?أقدمهم|و?آخرهم|و?من (?:أشهرهم|أقدمهم|أولهم|أجلهم|المتأخرين|القدماء|المتقدمين|المحدثين|الشعراء|الرواة|القراء(?: المجودين)?|النحاة|أهل العلم|الصحابة|التابعين)|"
    r"و?في (?:المتأخرين|القدماء|المتقدمين|الرواة|الصحابة|التابعين|الشعراء)|و?كذا|و?كذلك|و?مثله|و?أيضا|و?أما|ثم|جماعة|اثنان|إثنان|ثلاثة|و?يقال|و?قيل|إنه|أنه|"
    r"به|بها|لقب|شيخ آخر|رجل|بغدادي|قديم|هنا|هذا|قلت|و?يعرف به(?:ا)?|و?عرف به(?:ا)?|:|،)\s+)+")
# "أبو" and titles before a name proper
TITLE = re.compile(
    r"^(?:(?:الشيخ|الإمام|الامام|الأمير|الامير|القاضي|الحافظ|الفقيه|الزاهد|الشاعر|المشهور|الخليفة|العباسي|الفاطمي|السلطان|الملك|الوزير|المحدث|النحوي|العلامة|"
    r"شاعر|جاهلي|صحابي|محدث|المقرىء|المقرئ|المغني|الكاتب|الصحابي|التابعي|تابعي|الصوفي|الرئيس|أمير المؤمنين|مغن|مشهور|الراجز|الكاهن|أيضا|الفارس|اللغوي|الأديب|المؤرخ|المتكلم|المعتزلي)\s+)+")
ENDS = re.compile(
    r"\s(?=(?:و?يكن[يى]|و?كنيته|و?كنيتها|و?لقبه|و?يلقب|و?لقب|و?سمي|أخذ|و?نزل|نزيل|أمير|وزير|أحد|والد|والدة|و?جد|جده|أخو|أخت|عم|عمة|خال|خالة|ابن أخي|ابن عم|"
    r"ابن أخت|صاحب|من|في|شيخ|و?شيخه|شاعر|جاهلي|جاهلية|محدث|مخضرم|قديم|متأخر|مشهور|كان|كانت|و?كان|و?هو|و?هي|و?قيل|و?يقال|و?قال|ذكره|ذكرها|ذكرهما|ذكر|ضبطه|سماه|"
    r"كذا|وكذا|قتل|قتله|مات|ماتت|توفي|رضي|عليه|عليها|عليهما|صلى|روى|رو[يى]|يرو[يى]|سمع|سمعه|حدث|عن|وعن|وعنه|وعنها|لأن|لأنه|لكونه|لكثرة|لقوله|لقب|بذلك|ولي|تولى|ملك|"
    r"نحوي|لغوي|بصريان|بغداديان|كوفيان|أصله|اسمه|و?اسمها|و?اسم|و?غيره|و?غيرهم|و?غيرهما|و?لعله|قاله|نسب|فنسب|ختن|مولده|ولد|رآه|كانا|تابعي|صحابي|صحابية|الصحابي|الصحابية|"
    r"الذي|التي|الملقب|ملقب|المعروف|معروف|المشهور|يعرف|و?عرف|جاء|شهد|وفد|أسلم|سكن|قاضي|هكذا|زوج|امرأة|أم المؤمنين|أول|آخر|أيضا|نسيب|بلفظ|رأس|فارس|جزم|أورده|حكاه|حكى|"
    r"ضعيف|ضعفه|متروك|وله|له|لها|لا|لم|وفيه|فيه|بن أخت|ثم|بيض|وبيض|بمصر|ببغداد|بدمشق|بمكة|بأصبهان|بالأندلس|أستاذ|أدرك|و?وفاته|سنة|إلى|على|و?أمه|و?أبوه|و?ابنه|وأخوه|وآخرون|"
    r"وجماعة|مؤلف|راوية|راوي|كاتب|مؤدب|غلام|رفيق|تلميذ|قرأ|أثنى|وثقه|رحل|بفتح|بضم|بكسر|بالتشديد|بالتخفيف|بالتصغير|قيل|يقال|هذا|معاصر|يضرب|كبير|رئيس|سيد|عداده|و?قد|إن|أن|بعد|زمن|"
    r"أيام|قبل|عند|حين|لما|حدثنا|فقيل|فلقب|فعرف|فسمي|فغلب|فغيره|وأنشد|وقع|و?ذلك|وهذا|وهم|المذكور|الماضي|الآتي|خطيب|إمام|جماعة|ولهم|تزوج|رجل|بعض|سمعنا|عمر طويلا|ممدوح|الصدوق|بينهما|بن أخي)(?:\s|$))")
# What stands right after a name here and is not of it ("… الأديب أفاده المنذري")
ENDS_MORE = re.compile(
    r"\s(?=(?:أفاده|نقله|شيعي|حليف|قالوا|عاش|معمر(?!\s+(?:بن|ابن)\s)|لابنه|لأبيه|لجده|صحب|بجامع|بشيراز|تابعيون|رووا|مفتي|مسند|أديب|ناظم|محتسب|خادم|كذلك|ضاع|درس|"
    r"مكثر|كل|كلهم|كلاهما|ثلاثة|رمي|جاهليان|هاشميان|رأيت|أخد|جاور|فأما|قاضيها|امام|دليل)(?:\s|$))")
REF = re.compile(r"(?:^|\s)(?:و?تقدم|و?تقدما|و?تقدمت|و?يأتي|و?سيأتي|و?تأتي|و?يأتيان|و?مضى)(?:\s|$)")
SEE = re.compile(r"^(?:ذو )?\S+(?: المائلة)? في \S+(?: بالفاء)?$")  # "كشمرد في قشمرد"
NOBODY = re.compile(r"كثير جدا|لا يحصى كثرة|من ألقاب إبليس")
NOT_ISM = {"ابنه", "إضافة", "الله", "الدين", "الدولة", "كثير", "طبقة", "الوزراء", "مولى", "حاجب", "بعض", "رجل", "جماعة", "بني", "أهل", "الملوك", "الخلفاء", "المجان", "اسمه", "إلى", "من", "له", "كل", "خطيب", "سبط", "أبي", "أبا", "الشيخ", "شيخ", "سيف", "صاحب", "امرأة", "النبي", "ابن", "ذو", "ذي"}
TWO_WORDS = {"أبو", "ابو", "أم", "ذو", "ذات", "ابن", "بنت", "عبد", "غلام", "أمير", "شيخ", "سيد", "راهب", "دار", "صاحب", "أعشى"}
WAW = {"وكيع", "وهب", "واصل", "ورد", "وردان", "ورقة", "وهبان", "وائل", "واثلة", "ورقاء", "وابصة", "وليد", "وحشي", "وضاح", "وهيب", "وقاص", "وجيه", "وحيد", "وزير", "ورش", "والبة", "والد", "والدة", "ولد", "وقد", "وراق"}
CONNECT = re.compile(
    r"^(?:و?منهم|فمنهم|وقد لقب|ولده|وآخرون|و?آخر|و?الآخر|و?أحدهما|و?أحدهم|و?ثالث|و?رابع|و?الثاني|و?الأول|و?ثانيهما?|و?(?:ثالث|رابع|خامس|سادس|سابع|ثامن|تاسع|عاشر)هم|و?ال(?:ثالث|رابع|خامس|سادس|سابع|ثامن|تاسع|عاشر)|"
    r"الحادي عشر|و?أولهما?|و?أشهرهم|و?أقدمهم|و?آخرهم|و?من (?:أشهرهم|أقدمهم|المتأخرين|القدماء|المتقدمين|المحدثين|الشعراء|الرواة|القراء|النحاة)|وفي|و?كذا|و?كذلك|و?مثله|ثم|ولقب|وهو لقب|و?لقب بها?)(?:\s|$)")

NOTE_IN = re.compile(r"\s(?:بال[ء-ي]+|بمعجم\S*|بمهمل\S*|بموحد\S*|بفتح \S+|بضم \S+|بكسر \S+|بلام|بنون(?: ثم \S+)?)(?=\s(?:بن|ابن)\s)")  # "جارية بالجيم بن عامر"
VERB_F = re.compile(r"(?:خاطب|رفيق|صنف|قرأته|وى|مستملي|حفيد|جليس|خرج|ثار|أكثر|أما|فيما|المتقدم|جمع|كنية|خاتمة|اشتهر|يدعى|كاسم|كناه|يخطب|أنشد|مصنف|كبير|حجازي)$|ف(?:لم$|يسار$|كناه|سم|لقب|عرف|نسب|قيل|غلب|قال|كان|هو|أخط|غير|مات|قتل)\S*$")
NO_NAME = re.compile(r"(?:وراق|ابنه|إضافة|ذي|طبقة|الوزراء|مولى|حاجب|بني|ملوك|الملوك|الخلفاء|حفاظ|بهذا|بذلك|له|مهر|نبي|تملك|إلى|بال|متأخري|المراونيين|المجان|لخليفة|أمهم|اسمه|أخوهم|بلفظ|الأشهر|والد|والدة|غير|من|ممن|لقب|الذي|التي|أخو|أخت|جد|عم|خال|ابن|ابنة|بفتح|بضم|في|على|مشهور|محدث|شاعر|صحابي|تابعي|جاهلي|متروك|ضعيف|ثقة|اسم|عندي|كما|"
                     r"أول|أحد|آخر|لكل|رجل|بغدادي|كوفي|بصري|قديم|شيخ|وهم|الصواب|الأصح|الصحيح|المشهور|المعروف|المذكور|لا|لم|ما|كان|كانت|بها|ثاني|ملك|كل|خطأ|تصحيف|الأول|ممدوح|كذلك|عن|"
                     r"أصح|أشهر|وزير|خارجي|سبط|نائب|صاحب|ذكره|ذكرت|يكنى|اختلف|قال|قالها|جماعة|بمعنى|بالمهملة|بالمعجمة|مضبوط|راوي|رأس|زوج|هو|هي|أيضا|جهني|مؤلف|الأشهر|لبعض|بعض|جماعة|ل\S+ملوك)$")
# A title that is nobody's in particular
TITLE_ONLY = re.compile(r"لقب جماعة من حفاظ|(?:لقب|اسم) (?:لكل|لمن|من (?:ملك|تملك|مهر)|كل من|لبعض ملوك|لملوك|ملوك|رئيس|جماعة من (?:المتأخرين|الخلفاء|الملوك))|من ألقاب ملوك|جماعة متأخرون|(?:الدين|الدولة) كثير$")

# Read by hand: the name stands where no rule looks for it ("" = the book gives none)
BY_HAND = {
    162: "موسى الهادي", 181: "", 233: "عز الدين أبيك", 257: "عمير الأقيشر", 266: "بدر الجمالي", 437: "قيل بن عمرو بن الجهم",
    534: "أبو القاسم علي بن الحسن بن عساكر", 972: "الخليل بن أحمد السجزي أبو سعيد", 1682: "ليلى الشفاء", 1869: "جقمق الظاهر", 1945: "عثمان بن عفان",
    1973: "عبد العزيز ابن أبي فارس", 2044: "عائشة أم المؤمنين", 2629: "العباسي بن موسى الهمداني", 2658: "أيبك التركماني",
    2694: "حكيم المقنع", 2761: "شيخ بن عبد الله المحمودي", 2775: "عبيد الله المهدي", 2904: "", 3023: "علي بن أبي طالب",
    3182: "بنان بن يعقوب النحوي الكندي",
}
WOMEN = {1682, 2044}
LEAVE_OUT = {1688, 2206, 2442}  # "شكاب هو إشكاب تقدم"; two tribes: "قارة لقب بني الهون", "لعقة الدم هم بنو عامر"
# Entries that open like one more man of the group before, but have a nickname of their own
OWN_NICK = {962: "الخطيب", 971: "الخليل", 972: "الخليل", 1181: "ذو الشعر", 1780: "صغدي", 2162: "فضل الكتاب", 2693: "المقنع"}

KIN = {"والد", "أبي", "أخو", "مولى", "صاحب", "زمن", "أيام", "أبو", "عبد", "بني", "قال", "جد", "عم", "خال", "أخي", "عن", "ابن", "بن", "شيخ", "دولة", "ولد", "ختن"}

FIRST: set[str] = set()


def opens(w: list[str], i: int) -> bool:
    """Does a name begin at word i?"""
    if i >= len(w) or w[i] in SON:
        return False
    nxt = w[i + 1] if i + 1 < len(w) else ""
    if w[i] in NOT_ISM and not (w[i] in ("حاجب", "كثير", "بركة", "أسلم") and nxt in SON):
        return False
    if nxt.startswith("بال") and i + 2 < len(w) and w[i + 2] in SON:
        return True
    if w[i] in ("أبو", "ابو", "أم", "عبد", "عبيد"):
        return bool(nxt) and (nxt not in SON or w[i] == "عبيد")
    if nxt in SON:
        return w[i] in FIRST or not (SPELL_WORDS.match(w[i]) or w[i] in KIN or any(rx.match(f" {w[i]} ") for rx in (ENDS, STOP)))
    return w[i] in FIRST and w[i] not in ("أسلم", "أخذ", "قريش", "بركة")


def cut_name(s: str) -> str:
    """The name at the head of s, up to the first word that is not part of it."""
    s = NOTE_IN.sub("", s)
    s = SPELL.split(re.split(r"[.،؛:()\[\]]", s)[0] + " ")[0]
    w = s.split()
    k = 1
    while k < len(w):
        if w[k - 1] not in SON | {"أبو", "أبا", "عبد", "أم", "ابو", "ابي"} and not (w[k - 1] == "أبي" and w[k] not in ("له", "بن")):  # after these any word is a name
            if (w[k].startswith("و") and len(w[k]) > 2 and w[k] not in WAW - {"والد", "والدة", "ولد", "وقد", "وراق"}) or w[k] == "و" or VERB_F.match(w[k]):
                break
            tail = " " + " ".join(w[k:]) + " "
            if any(rx.match(tail) for rx in (ENDS, ENDS_MORE, STOP, RUN_ON, VERDICT)):
                break
        k += 1
    w = w[:k]
    if w[0] == "أبي" and len(w) > 1:  # "لقب أبي ذر الغفاري"
        w[0] = "أبو"
    while len(w) > 1 and (w[-1] in SON or w[-1] in ("أبو", "أبي", "الشاعر", "المشهور", "العلامة", "زاهد", "مبتدع", "الخليفة", "مغن", "الفارس", "أو", "و")
                          or re.match(r"\d", w[-1])):
        w.pop()
    return " ".join(w).strip(" -\"")


def drop_spelling(s: str) -> str:
    """"بفتح أوله وتشديد الموحدة هو …": take the note off the front."""
    w = s.split()
    i = 0
    while i < len(w) and SPELL_WORDS.match(w[i]) and not (i + 1 < len(w) and w[i + 1] in SON):
        i += 2 if re.fullmatch(r"و?(?:ب|على)?وزن", w[i]) else 1
    return " ".join(w[i:]) if i else s


def strip_lead(s: str) -> str:
    for _ in range(4):
        t = TITLE.sub("", drop_spelling(LEAD.sub("", s + " ").strip()) + " ").strip()
        if t == s:
            break
        s = t
    w = s.split()
    if w and w[0].startswith("و") and w[0] not in WAW and len(w[0]) > 2:
        t = [w[0][1:]] + w[1:]
        if opens(t, 0):
            s = " ".join(t)
    return s


def has_father(name: str) -> bool:
    return bool(re.search(r"\s(?:بن|ابن|بنت)\s", name))


def given(tail: str) -> str:
    """The name after "هو" or "اسمه"; "" if a description stands there."""
    raw = tail.split()
    if raw and raw[0] in ("غير", "الذي", "والد", "جد", "لا", "ابن", "أخو", "من", "شاعر", "أول", "أحد", "آخر") and not has_father(cut_name(strip_lead(tail))):
        return ""
    if raw and raw[0] in ("وهو", "وقد", "ولم"):
        return ""
    t = strip_lead(tail)
    w = t.split()
    if w and w[0] == "ابن" and has_father(cut_name(t)):  # "وهو ابن النباش بن زرارة"
        return cut_name(t)
    if w and not (len(w) > 1 and w[1] in SON) and any(rx.match(f" {w[0]} ") for rx in (ENDS, STOP)):
        return ""
    if not w or w[0] in SON or NO_NAME.match(w[0]) or (w[0].startswith("و") and w[0] not in WAW - {"والد", "والدة", "ولد", "وقد", "وراق"}):
        return ""
    return cut_name(t)


def find_name(body: str, line: bool = False) -> str:
    """The person's name in what follows the nickname."""
    body = re.sub(r"(^|\s)هو(?!ذة|ذه|د\s|ازن|لاكو|ى)(?=[ء-ي]{3})", r"\1هو ", body)  # "هوعيسى"
    body = re.sub(r"(?<!\S)على(?= بن )", "علي", body)
    body = re.sub(r"^و?يقال أيضا ل(?=صالح )|^قالها .+? لابنه ", "", body)
    body = re.sub(r"^.*قالها .+? لل(?=\S+ بن )", "ال", body).replace("عبدا لله", "عبد الله")
    body = re.sub(r"^و?كان يقال ل", "", body)
    body = re.sub(r"^وذكر المرزباني جده ", "", body)
    body = re.sub(r"^(?:قاله|قيلت) (?:.+? لأبي (?=مسعود)|ل(?=جابر ))", lambda m: "أبو " if "لأبي" in m.group(0) else "", body)
    body = re.sub(r"تشبها بشعبة ابن الحجاج أمير المؤمنين", "", body)
    body = re.sub(r"\s+", " ", re.sub(r"\([^)]*(?:\)|$)", " ", body)).strip()  # verses
    g = re.match(rf"(?:و?لقب\S*\s+(?:بها?\s+)?)?{MANY}\s.{{0,60}}?(?:منهم|أولهم|آخرهم|أول من لقب به|ولقب به)\s+(?=(.+))", body) or \
        re.match(r"أول من لقب بها? من (?!بني)\S+\s+(?=(.+))", body) or \
        re.match(r"لقب من .{0,60}?(?:منهم|ولقب به)\s+(?=(.+))", body)
    lead = bool(g) or line or body.startswith("و")
    if g:  # "لقب جماعة من الملوك أولهم فناخسرو"
        body = g.group(1)
    s = strip_lead(body)
    w = s.split()
    name = cut_name(s) if opens(w, 0) else ""
    if has_father(name):
        return name
    he, after = None, ""
    for x in re.finditer(r"(?:^|\s)(?<!ليس\s)(?:و?هو|و?هي|لقب)\s+", " ".join(body.split()[:22]) + " "):
        n = given(body[x.end():])
        if n and (not after or has_father(n) and not has_father(after) and "لقب" not in x.group(0)):
            he, after = x, n
    m = IS.search(body)
    ism = given(body[m.end():]) if m else ""
    if ism and after.startswith("ابن "):
        after = ""
    if name:  # a kunya or a bare ism opens the entry; the full name may follow
        for x in (after, ism):
            if x and x not in name and name not in x and (has_father(x) or name.split()[0] in ("أبو", "أم")) and x.split()[0] not in ("أبو",):
                if has_father(x) and name.split()[0] not in ("أبو", "أم"):
                    return x
                if any(t in FIRST for t in name.split()[2 + (name.split()[1] == "عبد"):]):
                    return name  # "أبو العباس أحمد وقيل …"
                return f"{name} {x}"
        return name
    if he and m and after and ism:
        if has_father(after) or he.start() < m.start() and not has_father(ism) and after.split()[0] not in ("أبو", "أم"):
            return after
        return f"{after} {ism}" if after.split()[0] in ("أبو", "أم") and ism.split()[0] != "أبو" else ism
    if ism or after:
        return ism or after
    w = re.split(r"\s(?:و?عن|و?روى|يروي|و?سمع|و?عنه|و?قال|ذكره|ذكر(?! ابن \S+ أن)|لقول\S*|لأن\S*|حدث\S*)\s", s + " ")[0].split()
    for i in range(1, min(len(w), 14)):  # a few words of description first
        if w[i - 1] in ("والد", "جد", "عم", "خال", "أخو", "مولى", "صاحب", "شيخ"):
            break
        if opens(w, i) and w[i - 1] not in SON and w[i - 1] not in KIN:
            n = cut_name(re.sub(r"^و(?=[ء-ي]{3})", "", " ".join(w[i:])) if w[i] not in WAW else " ".join(w[i:]))
            if has_father(n):
                return n
    # a rare name nothing marks, but it stands where a name must: on a line of
    # its own under the nickname, or after "أحدهم", "والثالث", "و"
    t = LEAD.sub("", body + " ").strip()
    if lead or t != body.strip():
        n = given(re.sub(r"^و(?=[ء-ي]{3})", "", t) if t.split()[:1] and t.split()[0] not in WAW else t)
        if n:
            return n
    for i in range(1, min(len(w), 4)):
        if opens(w, i) and w[i - 1] not in SON and w[i - 1] not in KIN and len((n := cut_name(" ".join(w[i:]))).split()) > 1:
            return n
    return ""


def tidy_nick(s: str) -> str:
    s = SPELL.split(" " + s + " ", maxsplit=1)[0]
    w = s.split() or [""]
    k = 3 if w[0] == "غلام" and w[1:2] in (["بن"], ["ابن"]) else 2 if w[0] in ("أبو", "ذو") else 1
    head, tail = " ".join(w[:k]), [" ".join(w[k:])] if w[k:] else []
    s = f"{head} {NICK_END.split(' ' + tail[0] + ' ')[0].strip()}" if tail else head
    return re.sub(r"\s+", " ", s).strip(" .،:-\"()")


def split_nick(paras: list[str]) -> tuple[str, str]:
    """(nickname, what follows it) of an entry that brings its own nickname."""
    first = NOTE_IN.sub("", paras[0])
    rest = " ".join(paras[1:])
    w = first.split()
    # where the nickname can stop at the earliest: "أبو X", "ذو X" are two words
    k = 2 if w[0] in TWO_WORDS else 1
    head, tail = " ".join(w[:k]), " " + " ".join(w[k:]) + " "
    marks = [m.start() for rx in (SPELL, NICK_END) if (m := rx.search(tail))]
    # "أحمر قريش هو عمر": what stands before "هو" is the nickname, though قريش
    # could open a name; the same where the nickname has a line to itself
    said = re.search(r"\s(?:هو|هي|اسمه|اسمها|لقب)\s", tail)
    alone = len(w) <= 4 and len(paras) > 1 and (re.match(r"(?:و?هو|و?اسمه|لقب|هي|يقال)\s?", paras[1]) or opens(paras[1].split(), 0))
    for i in range(k, len(w)):
        if opens(w, i) and w[i - 1] not in SON and w[i - 1] != "بني":
            if not (alone or said and said.start() < 40 and said.start() <= min(marks) and not any(x in SON for x in w[i + 1:i + 3])):
                marks.append(len(" " + " ".join(w[k:i])) if i > k else 0)
            break
    if not marks:
        return first, rest
    at = min(marks)
    if re.match(r"\s(?:بن|ابن|بنت)\s", tail[at:]):  # the nickname has a father's name: "شداد بن الهاد اسمه"
        m = re.search(r"\s(?=(?:و?هو|و?هي|و?اسمه|و?اسمها|و?كنيته|يكنى|لقب|يقال|قيل|والد|كان|صحابي|له|ذكره|أخت|الصحابية|قال|ممن)\s)", tail)
        at = m.start() if m else len(tail)
    return (head + tail[:at]).strip(), (tail[at:].strip() + " " + rest).strip()


def group_head(paras: list[str]) -> tuple[list[str], list[str], bool]:
    """Take from the foot of an entry what belongs to the next one: returns the
    rest, the head of the next group, and whether "ومنهم" stood there."""
    paras = list(paras)
    among = False
    while len(paras) > 1 and ONLY_AMONG.match(paras[-1]):
        paras.pop()
        among = True
    if len(paras) > 1:
        last = paras[-1]
        m = HEAD_END.match(last)
        if m and len(m.group(1).split()) <= 9 and not re.match(r"و?لقب ب(?!ه)", last) and not re.search(r"\s(?:بن|ابن|هو|فهم|نزل|لجلوسه|لأنه)\s", last) \
                and not re.search(r"(?:فيهم|إليهم|بعدهم|سوقهم|وغيرهما|الأول)$", last):
            n = 1
            if SPELL_WORDS.match(last.split()[0]) and len(paras) > 2:
                n = 2
            return paras[:-n], paras[-n:], among
    m = re.search(rf"^(.{{25,}})\s((?:ال)?\S+\s+{MANY}(?:\s+منهم)?)$", paras[-1])
    if m and (len(paras) > 1 or len(paras[-1]) > 60) and not re.search(r"(?:لقب|له|لهم|الأقوال|هذا|عنه|وعنه|هم)\s+\S+$", m.group(1) + " " + m.group(2).split()[0]) \
            and re.search(r"(?:جماعة|اثنان)(?:\s+منهم)?$", m.group(2)) and not m.group(2).startswith("و"):
        return paras[:-1] + [m.group(1)], [m.group(2)], among
    return paras, [], among


def read() -> list[dict]:
    path = next(SRC.glob("0852IbnHajarCasqalani.NuzhatAlbab*"))
    entries: list[dict] = []
    loose: list[str] = []  # lines under a chapter title
    chapter = letter = ""
    cur: dict | None = None
    vol, page = 1, 46
    started = False
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("### |"):
            title = clean(line.lstrip("#| ")).strip(" -()")
            level = len(re.match(r"### (\|+)", line).group(1))
            cur = None
            if level == 1:
                started = "الباب" in title
                chapter, letter = re.split(r"\s+يبدأ", title)[0].strip(" -"), ""
            elif level == 2:
                letter = title
            continue
        m = ENTRY.match(line)
        if m:
            cur = {"female": m.group(1) == "$$", "num": int(m.group(2)), "lines": [], "vol": vol, "page": page + 1,
                   "section": [x for x in (chapter, letter) if x], "loose": loose}
            if clean(m.group(3)):
                cur["lines"].append(clean(m.group(3)))
            loose = []
            entries.append(cur)
            continue
        for v, p in PAGE.findall(line):
            v, p = MISPRINT.get((int(v), int(p)), (int(v), int(p)))
            vol, page = (v, p) if v else (vol, page + 1)
        if line.startswith("PageV") or not line.strip() or not started:
            continue
        body = re.sub(r"^و (?=ال)", "و", clean(re.sub(r"^(?:#|~~)\s*", "", line)).replace("ـ", ""))
        # misprints: "أحمدمن شيوخ", "الأمير علي رأس الستمائة", "مناة ين تميم"
        body = body.replace("أحمدمن ", "أحمد من ").replace(" علي رأس ", " على رأس ").replace(" ين تميم", " بن تميم")
        body = re.sub(r"\s+باب [ء-ي] [ء-ي]$", "", body)  # a letter title at the foot
        if body.startswith("زيد بن مناة بن تميم"):  # his own entry, under the nickname that closes the line
            body = "و" + body
        if not re.search(r"[ء-ي]", body):
            continue
        if re.match(r"و?يبدأ برقم\s|-\s*(?:حرف|باب|الباب)\s", body) and line.startswith("# ") and len(body) < 60:
            cur = None  # the printed title page of the next letter
            continue
        if "نزهة الألباب في الألقاب" in body or re.match(r"صلى الله عليه وسلم صلى الله", body):  # title page of volume 2
            continue
        if cur is None:
            loose.append(body)
        elif cur["lines"] and (line.startswith("~~") or re.search(r"\s(?:مات|مات قبل|مات بعد|سنة)$", cur["lines"][-1])):
            cur["lines"][-1] += " " + body
        else:
            cur["lines"].append(body)
    return entries


def continues(paras: list[str], nick: str, grouped: bool, waw: bool) -> bool:
    """Does the entry go on under the nickname before it?"""
    s = paras[0]
    if CONNECT.match(s):
        return True
    w = " ".join(paras).split()
    if waw and not opens([w[0][1:]] + w[1:], 0) and not w[0].startswith("وال"):
        return False
    if w[0].startswith("و") and w[0] not in WAW and len(w[0]) > 2 and len(w) > 1:
        t = [w[0][1:]] + w[1:]
        if re.sub("^ال", "", t[0]) == re.sub("^ال", "", nick.split(" ")[0]) and t[0] not in FIRST:  # "وأعشى بني سليم" after "الأعشى"
            return s[1:].startswith(nick)
        if t[0].startswith("ال") and t[0] not in FIRST | {"الملك", "الشيخ", "الإمام"} and opens(t, 1):  # "والأشقر أبو القاسم"
            return False
        return not (re.match(r"(?:الدين|الدولة|الملك)$", w[1]) and t[0] != "عبد" and "الدين" not in nick)
    return grouped and len(w) > 1 and opens(w, 0) and w[1] in ("بن", "ابن") and not re.search(r"\s(?:هو|اسمه|لقب)(?:\s|$)", " ".join(paras))


def main() -> None:
    global FIRST
    FIRST = first_words() - {"الشيخ", "شيخ", "سيف", "ذو", "الأعمش", "الأعرج"}
    raw = read()
    FIRST -= NOT_ISM
    out: list[dict] = []
    skipped: Counter = Counter()
    left: list[str] = []
    nick, group, pending, among, grouped = "", "", [], False, False
    total = sum(len(" ".join(e["lines"] + e["loose"])) for e in raw)
    for e in raw:
        paras, nxt, among_next = group_head(e["lines"]) if e["lines"] else ([], [], False)
        if e["loose"]:
            pending = pending + e["loose"]
        if not paras:
            pending, among = nxt, among_next
            skipped["empty"] += 1
            continue
        head = pending
        nick = group
        waw = "الواو" in e["section"][-1]
        if head:
            m = HEAD_END.match(" ".join(head))
            nick = tidy_nick(m.group(1) if m else " ".join(head))
            body, grouped = " ".join(paras), True
        elif among or continues(paras, nick, grouped, waw):
            body = " ".join(paras)
            if nick and re.match(rf"(?:ثم\s|و(?:أما\s)?)?{re.escape(nick)}\s(?!الله)", body):  # "والأخرم محمد بن العباس"
                body = re.sub(r"^(?:ثم\s|و(?:أما\s)?)", "", body)[len(nick):].strip()
        else:
            if paras[0].split()[0] not in WAW and paras[0].startswith("و") and not (waw and not paras[0].startswith("وال")):
                paras[0] = re.sub(r"^و(?:أما\s)?", "", paras[0])
                e["and"] = True
            raw_nick, body = split_nick(paras)
            nick = tidy_nick(raw_nick)
            grouped = bool(re.search(rf"(?:^|\s)(?:{MANY}|هما|أحدهما|منهم)(?:\s|$)", " ".join(paras)[:140]))
            if not body and len(raw_nick.split()) > len(nick.split()):
                body = raw_nick[len(nick):].strip()
            e["phrase"] = raw_nick
        nick = OWN_NICK.get(e["num"], nick)
        # "وأعشى بني سليم" stands inside the group of "الأعشى", which goes on after it
        if not (e.get("and") and re.sub("^ال", "", nick.split(" ")[0]) == re.sub("^ال", "", group.split(" ")[0])):
            group = nick
        pending, among = nxt, among_next
        # an unnumbered man on a line of his own
        extra: list[str] = []
        for i in range(1, len(paras)):
            w = paras[i].split()
            t = [w[0][1:]] + w[1:]
            if w[0].startswith("و") and w[0] not in WAW and t[0] in FIRST and any(x in SON for x in t[1:4]) or \
                    w[0] == "ومنهم" and has_father(find_name(paras[i])) and has_father(find_name(" ".join(paras[:i]))):
                extra, paras = paras[i:], paras[:i]
                body = " ".join(paras) if "phrase" not in e else " ".join(paras)[len(e["phrase"]):].strip()
                break
        whole = " ".join(paras)
        if e.pop("and", False):
            whole = "و" + whole
        line = "phrase" in e and len(paras) > 1 and e["phrase"] == paras[0]
        e["line"] = line
        found = find_name(body, line) if body else ""
        note = drop_spelling(LEAD.sub("", REF.split(body)[0] + " ")) if body else ""
        if e["num"] in LEAVE_OUT or NOBODY.search(whole) or TITLE_ONLY.search(whole) and not re.search(r"منهم|أولهم|أول من|ولقب به|قتله", whole) and not has_father(found) or not found and "phrase" in e and not has_father(e["phrase"]) and len(note.split()) == 0 \
                or not found and len(body.split()) < 2 or REF.match(body) or not has_father(found) and (SEE.match(whole) or 
                len(whole.split()) <= 9 and REF.search(whole) and not find_name(REF.split(body)[0] if body else "")):
            skipped["pointer or nobody"] += 1
            left.append(f"{e['num']}: {whole}")
        else:
            out.append(record(e, nick, body, " ".join(head + [whole]), 1))
        for k, x in enumerate(extra, 2):
            own = re.search(r"\sجاهلي لقبه (\S+)", x)
            out.append(record(e, own.group(1) if own else nick, x, x, k))
    seen: Counter = Counter()
    for r in out:
        seen[r["id"]] += 1
        if seen[r["id"]] > 1:
            r["id"] += f"-{seen[r['id']]}"
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as f:
        for r in out:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    share = sum(r["chars"] for r in out) / total
    print(f"{WORK}: {len(raw)} numbers, {len(out)} records, {share:.3f} of the three chapters; "
          f"name with a father {sum(bool(re.search(r' (?:بن|ابن|بنت) ', r['name'])) for r in out)}, "
          f"name = nickname {sum(r.get('no_name', False) for r in out)}, deaths {sum(bool(r['deaths']) for r in out)}; left out {dict(skipped)}")
    if "--left" in sys.argv:
        print("\n".join(left))


def record(e: dict, nick: str, body: str, text: str, k: int) -> dict:
    name, ism, bare = find_name(body, e["line"] and k == 1), None, False
    phrase = cut_name(re.sub(r"^و(?=[ء-ي]{3})", "", e["phrase"]) if e["phrase"].split()[0] not in WAW else e["phrase"]) if k == 1 and "phrase" in e else ""
    if name and nick.startswith("أبو ") and re.fullmatch(r"أبو (?:عبد )?\S+", name) and "هو" not in body.split():
        name = ""
    if has_father(phrase) and not has_father(name):  # "قتيبة بن سعيد يقال اسمه يحيى"
        name, ism = phrase, name or None
    elif not name:
        name, bare = nick, True
    elif len(name.split()) == 1 or re.fullmatch(r"(?:عبد|أبو|أم|عبيد)\s\S+", name):  # "ذو الغرة اسمه يعيش"
        if not name.endswith(nick) and nick not in name and name not in nick:
            name = f"{name} {nick}"
    if k == 1 and e["num"] in BY_HAND:
        name, ism = BY_HAND[e["num"]] or nick, None
        bare = not BY_HAND[e["num"]]
    n = NAZIL.search(text)
    r = {"id": f"{WORK}-v{e['vol']:02d}-{e['num']}", "work": WORK, "num": e["num"], "vol": e["vol"], "page": e["page"],
         "female": e["female"] or k == 1 and e["num"] in WOMEN or bool(re.match(r"\S+(?: \S+)? بنت\s", name)), "sigla": [], "name": name, "known_as": nick,
         "header": text[:300], "section": e["section"], "nazil": n.group(1) if n else None,
         "deaths": dated([text], DEATH_RE) or digits([text], DEATH_RE, False),
         "births": dated([text], BIRTH_RE) or digits([text], BIRTH_RE, False), "chars": len(text), "text": text}
    if ism:
        r["ism"] = ism
    if bare:
        r["no_name"] = True
    return r


if __name__ == "__main__":
    main()
