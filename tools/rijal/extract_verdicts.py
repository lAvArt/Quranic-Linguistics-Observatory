# -*- coding: utf-8 -*-
"""
Who graded whom, and how: the verdicts of الجرح والتعديل, read from the books
without a model. Only fixed wordings are taken, each with its own words kept:

  "وثقه ابن معين والنسائي"          a verb that is itself the verdict
  "قال أبو حاتم: صدوق"              a known critic, then a known verdict
  "سألت أبي عنه فقال: لا بأس به"    al-Jarh wa-l-Taʿdil: the father is Abu Hatim
  "ذكره ابن حبان في الثقات"         a listing, step null: he lists men he does not know
  "كوفي ثقة"                        the author's own word, in the books that
                                    give one (OWN, BUKHARI)
  "قلت: فلان؟ قال: ضعيف الحديث"     the books of questions (ASKING): the answer is
                                    his whom the pupil asks, unless another is named

A verdict is kept as written and placed on a scale of nine steps:
   4 ثقة ثبت   3 ثقة   2 صدوق, لا بأس به   1 صالح, شيخ, يكتب حديثه
  -1 لين, ليس بالقوي   -2 ضعيف   -3 ضعيف جدا, منكر الحديث, واه   -4 متروك
  -5 كذاب, يضع الحديث       0 مجهول (not known: neither praise nor blame)
The step is ours; the words are the critic's. al-Bukhari's "فيه نظر" and "سكتوا
عنه" are harsher than they sound (step -3), as the later critics explain.

Output: .rijal-sources/derived/verdicts.jsonl
  {id, person, grade, critic, words, step, book, quote}
  person/grade  the link of the entry (links-works, links-company, links-shelf);
                null when the entry is not linked

Tests printed at the end (none of them used to choose the rules):
  twice      the same critic on the same person, quoted in two books: how often
             the two books give the same side
  taqrib     Ibn Hajar's own grade in Taqrib against the mean of the critics

Usage:
    python -X utf8 tools/rijal/extract_verdicts.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from parse_tahdhib_kamal import fold  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
D = REPO / ".rijal-sources" / "derived"

BOOKS = ["tahdhib", "jarh", "tarikhislam", "baghdad", "tadhkira", "kabir", "ijli", "uqayli", "ibnhibban_majruhin",
         "ibnadi", "ibnjawzi_ducafa", "mizan", "mughni", "diwan", "lisan", "ibnqutlubugha", "takmil", "kashif",
         "tadhhib", "mughultay", "tajil", "tuhfattahsil", "misr", "irshad",
         "bardhaci", "ajurri", "ibnmacin_mihraz", "ahmad_cilal", "ibnshahin", "abuzurca_dimashqi", "fasawi", "bukhari_saghir", "khulasa",
         "muttafiq", "ansab", "dimashq"]

# Verdicts, on folded text (ا for أ إ آ, ي for ى, ه for ة). Longest first; a
# denial stands before the word it denies.
STEPS: list[tuple[int, str]] = [
    (-5, r"كذاب|يكذب|كان يكذب|يضع الحديث|وضاع|يضع|دجال|كذابا|متهم بالوضع|متهم بالكذب|متهم"),
    (-4, r"متروك الحديث|متروك|ذاهب الحديث|ساقط الحديث|ساقط|هالك|تركوه|ليس بثقه ولا مامون|لا يكتب حديثه|ترك حديثه|ليس بثقه|غير ثقه|لم يكن بثقه|لم يكن ثقه"),
    (-3, r"ضعيف جدا|ضعيف الحديث جدا|منكر الحديث|منكر الحديث جدا|واهي الحديث|واه|واهي|فيه نظر|في حديثه نظر|سكتوا عنه|ليس بشيء|ليس بشئ|ليس حديثه بشيء|لا شيء|لا شئ|لا يساوي شيئا|مطرح|"
         r"مضطرب الحديث جدا|لا تحل الروايه عنه|لا يحل الاحتجاج به|عنده مناكير|له مناكير|يروي المناكير"),
    (-2, r"ضعيف الحديث|ضعيف|ضعيفا|مضطرب الحديث|لا يحتج به|لا يحتج بحديثه|لا يتابع عليه|لا يتابع علي حديثه|لا يصح حديثه|ليس بحجه|في حديثه ضعف|فيه ضعف|ضعفوه|يضعف|يخالف في حديثه|لا يجوز الاحتجاج به"),
    (-1, r"لين الحديث|لين|فيه لين|ليس بالقوي|ليس بقوي|ليس بذاك القوي|ليس بذاك|ليس بذلك|ليس بالمتين|ليس بالحافظ|لم يكن بالقوي|غيره اوثق منه|سيء الحفظ|سيئ الحفظ|تعرف وتنكر|يعرف وينكر|غير قوي|تكلموا فيه|فيه مقال"),
    (0, r"مجهول|لا يعرف|لا اعرفه|لا ادري من هو|لا يدري من هو|مجهول الحال|لا يعرف حاله|لا تعرف حاله|لم اعرفه|غير معروف|ليس بالمشهور|ليس بمعروف|ليس بالمعروف|فيه جهاله|مستور|نكره"),
    (4, r"ثقه ثقه|ثقه ثبت|ثقه مامون|ثقه حافظ|ثقه متقن|ثقه حجه|ثقه امام|ثبت ثقه|اوثق الناس|ثقه ثبتا|ثقه ثبت حجه|كان ثقه ثبتا|من اوثق الناس|ثقه جبل|ثقه وزياده"),
    (3, r"ثقه|كان ثقه|ثبت|حجه|متقن|وكان ثقه|من الثقات|ثقه صدوق|ثقه صالح|ثقه رجل صالح|ثقه لا باس به|مستقيم الحديث|ثقه ان شاء الله"),
    (2, r"صدوق|صدوقا|كان صدوقا|لا باس به|ليس به باس|لم يكن به باس|ما به باس|ليس بحديثه باس|لا اري به باسا|ما اري به باسا|ارجو انه لا باس به|ارجو ان لا يكون به باس|محله الصدق|حسن الحديث|جيد الحديث|صدوق ثقه|مقبول"),
    (1, r"صالح الحديث|صالح|صويلح|شيخ|وسط|مقارب الحديث|يكتب حديثه|يعتبر به|شيخ صالح|جائز الحديث"),
]
WORD_STEP = {w: s for s, alt in STEPS for w in alt.split("|")}
VERDICT = "(?:" + "|".join(re.escape(w) for w in sorted(WORD_STEP, key=len, reverse=True)) + ")"
# "صدوق سيئ الحفظ", "ثقة ليس به بأس", "صالح ليس بالقوي": the words that follow are kept in the quote
VERBS = {"وثقه": 3, "وثقها": 3, "ضعفه": -2, "ضعفها": -2, "تركه": -4, "كذبه": -5, "لينه": -1, "وهاه": -3, "قواه": 2,
         "مشاه": 1, "اتهمه": -5, "جهله": 0}

# The critics, by every way the books name them (folded). "بن" for "ابن" and a
# joined و are handled below. Bare "يحيى" is Ibn Maʿin and bare "أحمد" Ibn
# Hanbal in these books; "يحيى القطان" and the like come first.
CRITICS = {
    "ابن معين": r"ابن معين|يحيي بن معين|يحيي(?! بن| القطان| ابن| ا[^ل])",
    "أحمد بن حنبل": r"احمد بن حنبل|احمد بن محمد بن حنبل|ابو عبد الله احمد|احمد(?! بن| العجلي| ابن| و?ابن صالح)",
    "أبو حاتم": r"ابو حاتم الرازي|ابو حاتم(?! بن| ابن)",
    "أبو زرعة": r"ابو زرعه الرازي|ابو زرعه(?! الدمشقي| ابن| بن)",
    "النسائي": r"النسائي|ابو عبد الرحمن النسائي",
    "البخاري": r"البخاري|محمد بن اسماعيل البخاري",
    "أبو داود": r"ابو داود(?! الطيالسي)|ابو داوود",
    "الدارقطني": r"الدارقطني|الدار قطني",
    "ابن حبان": r"ابن حبان|ابو حاتم ابن حبان|ابو حاتم بن حبان",
    "ابن عدي": r"ابن عدي|ابو احمد بن عدي",
    "العجلي": r"العجلي|احمد العجلي|احمد بن عبد الله العجلي",
    "ابن سعد": r"ابن سعد|محمد بن سعد",
    "ابن المديني": r"ابن المديني|علي بن المديني|علي ابن المديني",
    "يحيى القطان": r"يحيي القطان|يحيي بن سعيد القطان|يحيي بن سعيد|يحيي(?= وعبد الرحمن| وابن مهدي)",
    "ابن مهدي": r"ابن مهدي|عبد الرحمن بن مهدي",
    "شعبة": r"شعبه", "مالك": r"مالك(?! بن)", "ابن المبارك": r"ابن المبارك|عبد الله بن المبارك",
    "ابن عيينة": r"ابن عيينه|سفيان بن عيينه", "وكيع": r"وكيع",
    "الجوزجاني": r"الجوزجاني|ابراهيم الجوزجاني|السعدي|ابراهيم بن يعقوب الجوزجاني",
    "يعقوب بن شيبة": r"يعقوب بن شيبه", "الفسوي": r"يعقوب بن سفيان|الفسوي",
    "الترمذي": r"الترمذي", "ابن خزيمة": r"ابن خزيمه", "البزار": r"البزار|ابو بكر البزار",
    "العقيلي": r"العقيلي", "الساجي": r"الساجي|زكريا الساجي", "ابن نمير": r"ابن نمير|محمد بن عبد الله بن نمير",
    "أبو نعيم الأصبهاني": r"ابو نعيم الاصبهاني|ابو نعيم الحافظ", "الحاكم": r"الحاكم(?! ابو احمد)|الحاكم ابو عبد الله",
    "أبو أحمد الحاكم": r"ابو احمد الحاكم|الحاكم ابو احمد", "الخطيب": r"الخطيب|ابو بكر الخطيب",
    "الأزدي": r"الازدي|ابو الفتح الازدي", "ابن يونس": r"ابن يونس|ابو سعيد بن يونس",
    "صالح جزرة": r"صالح جزره|صالح بن محمد جزره|صالح بن محمد", "ابن خراش": r"ابن خراش", "دحيم": r"دحيم",
    "مسلمة بن قاسم": r"مسلمه بن قاسم|مسلمه(?! بن| ال)", "ابن عبد البر": r"ابن عبد البر|ابو عمر بن عبد البر",
    "ابن حزم": r"ابن حزم", "ابن القطان الفاسي": r"ابن القطان|ابو الحسن بن القطان", "الخليلي": r"الخليلي",
    "ابن شاهين": r"ابن شاهين", "أحمد بن صالح المصري": r"احمد بن صالح|احمد بن صالح المصري", "مسلم": r"مسلم(?! بن)",
    "ابن قانع": r"ابن قانع", "البيهقي": r"البيهقي", "الذهبي": r"الذهبي", "أبو مسهر": r"ابو مسهر",
    "عمرو بن علي الفلاس": r"عمرو بن علي(?: الفلاس)?|الفلاس", "ابن الجنيد": r"علي بن الجنيد|ابن الجنيد",
    "أبو زرعة الدمشقي": r"ابو زرعه الدمشقي", "عثمان بن أبي شيبة": r"عثمان بن ابي شيبه",
}
_ALIAS = sorted(((a, k) for k, v in CRITICS.items() for a in re.split(r"\|(?![^()]*\))", v)), key=lambda x: -len(x[0]))
# (the longest alias is tried first: "يحيي(?= وعبد الرحمن…)" before bare "يحيي")
CRIT = "(?:" + "|".join(f"(?P<c{i}>{a.replace('ابن ', 'ا?بن ')})" for i, (a, _) in enumerate(_ALIAS)) + r")(?=[\s.،:؛)]|$)"
CRIT_RE = re.compile(CRIT)
SAY = re.compile(r"(?<![ء-ي])(?:و|ف)?قال\s+(?:فيه\s+)?")
VERB_RE = re.compile(r"(?<![ء-ي])و?(" + "|".join(VERBS) + r")\s+(?:جدا\s+)?")
V_RE = re.compile(rf"(?P<v>{VERDICT})(?=[\s.،:؛)\]]|$)(?P<more>\s+جدا)?")
# between the critic and the verdict: "في رواية الدوري عنه", "مرة", "هو", "كوفي", "كان"
REPORT = (r"(?:\s*[:،]?\s*(?:فيما|في (?:روايه|موضع اخر|موضع|التاريخ|الضعفاء|الكني|التمييز|كتاب التمييز)(?:\s+[ء-ي]+){0,2}?|مره|ايضا|وغيره|وغير واحد|وجماعه|"
          r"هو|كان|هذا|انه|وهو|عنه|كوفي|بصري|مدني|مكي|شامي|مصري|واسطي|بغدادي|رجل|شيخ(?=\s+(?:ثقه|صدوق|صالح))|تابعي|حديثه|فيه))*\s*[:،]?\s*")
REPORT_RE = re.compile(REPORT)
LISTED = re.compile(r"(?<![ء-ي])و?ذكره\s+(?:ا?بن حبان|ابو حاتم بن حبان)\s+(?:ايضا\s+)?في\s+(?:كتاب\s+)?(?:الثقات|ثقاته)")
# One critic through a pupil: "عباس الدوري عن يحيى", "إسحاق بن منصور عن ابن معين"
VIA = re.compile(r"(?:[ء-ي]+\s+){1,5}?عن\s+")
# "قال أبو حاتم الرازي: سألت ابن معين عنه فقال": the judge is the one asked
FATHER = re.compile(r"(?:سمعت|سالت|سئل)\s+(ابي|ابا زرعه|ابو زرعه|يحيي بن معين)\b[^.]{0,60}?(?:فقال|قال|يقول)\s*[:؟]?\s*")
# "سمعت أبي يقول ذلك ويقول: هو مجهول"
ALSO = re.compile(r"سمعت ابي يقول ذلك\.?\s+(?:وسمعته يقول|ويقول|وقال|وسالته عنه فقال|سالت ابي عنه فقال)\s*:?\s*")
# "عن يحيى بن معين أنه قال: فلان بن فلان ثقة": the name between may not cross a
# word that starts another sentence; one-word praise that is also a name is left out
NAMED = re.compile(
    r"(يحيي بن معين|احمد بن حنبل|علي بن المديني)\s+(?:انه\s+)?(?:قال|يقول)\s*:?\s+"
    rf"(?:(?!عن\b|روي|حدث|قال|فقال|كان|سمع|اثبت|احب|من\b|او\b|و[ء-ي]+\b)[ء-ي]+\s+){{0,7}}(?=(?:{VERDICT})(?:[\s.،]|$))")
WEAK_WORDS = {"شيخ", "صالح", "وسط", "حجه", "ثبت", "متقن", "لين", "واه", "واهي", "يضع", "يضعف", "ساقط"}
MINE = re.compile(r"(?:كتبت|كتبنا|سمعت|سمعنا|كتب)\s+(?:[ء-ي]+\s+){0,9}?(?:وهو|وكان|محله)\s+(?=ثقه|صدوق|الصدق)")
# praise at once taken back: "يكتب حديثه ولا يحتج به", "شيخ ليس بالقوي"
BUT = re.compile(r"(?:\s+(?:و?يكتب حديثه|في الحديث))?\s*،?\s+و?(لا يحتج به|لا يحتج بحديثه|ليس بالقوي|ليس بقوي|ليس بذاك|ليس بذلك|ليس بالمتين|فيه ضعف|فيه لين)(?=[\s.،]|$)")
ASKED = {"ابي": "أبو حاتم", "ابا زرعه": "أبو زرعة", "ابو زرعه": "أبو زرعة", "يحيي بن معين": "ابن معين"}
# Books whose author judges in his own voice, and where in the entry he does.
OWN = {"ijli": ("العجلي", "head"), "kashif": ("الذهبي", "end"), "mughni": ("الذهبي", "head"), "diwan": ("الذهبي", "head")}
OWN_OK = {"ijli": {3, 4, 2, 1, -1, -2, -4, -5}, "kashif": {4, 3, 2, 0, -1, -2, -3, -4, -5}, "mughni": {0, 2, 3, -2, -3, -4, -5}, "diwan": {0, 2, 3, -2, -3, -4, -5}}


# al-Bukhari's own words in his two histories, where nobody else is speaking
BUKHARI = re.compile(r"(?<![ء-ي])(?<!حديث )(?P<v>منكر الحديث جدا|منكر الحديث|فيه نظر|في حديثه نظر|سكتوا عنه|تركوه|متروك الحديث|ذاهب الحديث|ليس بالقوي)(?=[\s.،]|$)")
OTHER = re.compile(r"(?<![ء-ي])(?:و|ف)?(?:قال|يقول|رماه|ضعفه|عند|عن) (?!البخاري|ابو عبد الله|محمد بن اسماعيل)[^.]{0,40}$")
# Books of questions: who answers when nobody is named, and what else "أبي" may mean
ASKING = {"bardhaci": "أبو زرعة", "ajurri": "أبو داود", "ibnmacin_mihraz": "ابن معين", "ahmad_cilal": "أحمد بن حنبل", "ibnshahin": "ابن شاهين",
          # here only an answer whose speaker is named counts
          "abuzurca_dimashqi": None, "fasawi": None, "muttafiq": None, "baghdad": None, "dimashq": None, "mughultay": None}
ANSWER = re.compile(r"(?<![ء-ي])[وف]?(?:قال|يقول|فيقول)(?:\s+لي)?\s*[:؟،]?\s*")
TURN = re.compile(r"(?<![ء-ي])[وف]?(?:(?P<him>سالته|سمعته|قلت له|قيل له|قلت|ساله|سئل عن)(?![ء-ي])|(?:سمعت|سالت|سئل|سال رجل|قلت|قيل|ذكرت|حدثني|حدثنا|اخبرنا|قال|عن)\s+(?=(?P<whom>[^.:؟]{2,45})))")
FILL = {"هو", "كان", "هذا", "ذاك", "ذلك", "رجل", "كوفي", "بصري", "مدني", "مكي", "شامي", "مصري", "واسطي", "بغدادي", "هي", "عندي", "انه", "شيخ", "نعم", "ما", "حديثه", "في", "الحديث", "كنيته",
        ":", "،", "؟", "-"}


def named(t: str) -> str | None:
    """The critic a phrase begins with, in any case: "أبا داود", "لأبي زرعة"."""
    c = CRIT_RE.match(re.sub(r"^ل?(?:ابا|ابي) (?=[ء-ي])", "ابو ", re.sub(r"^ل(?=يحيي|احمد)", "", t)))
    return who(c) if c else None


def answers(book: str, t: str, name: str) -> list[tuple[str, int, int]]:
    """(critic, start, where the verdict stands) for every answer in a book of questions."""
    own, out = set(name.split()) | FILL, []
    for m in ANSWER.finditer(t):
        i, speaker = m.end(), None
        if book == "ahmad_cilal" and t.startswith("ابي ", i):
            speaker, i = "أحمد بن حنبل", i + 4
        elif (c := CRIT_RE.match(t, i)) and not (set(c[0].split()) <= own):  # "قال مسلمة الخشني متروك": the man himself
            speaker, i = who(c), c.end()
        for _ in range(12):  # "سمعت أبا داود يقول: كان مهدي بن هلال كذابا"
            while i < len(t) and t[i] in " :،؟-":
                i += 1
            if V_RE.match(t, i):
                break
            w = re.compile(r"[ء-ي]+").match(t, i)
            if not w or w[0] not in own:
                break
            i = w.end()
        v = V_RE.match(t, i)
        if v and v["v"] in ("شيخ", "صالح") and (w := V_RE.match(t, v.end() + 1)):
            v, i = w, w.start()
        if not v or v["v"] in ("شيخ", "صالح") and ASKING[book] is None:
            continue
        if speaker is None:
            for u in reversed(list(TURN.finditer(t, 0, m.start()))):
                if u["him"]:
                    if ASKING[book]:
                        speaker = ASKING[book]
                        break
                    continue
                if book == "ahmad_cilal" and re.match(r"ابي(?: |$)", u["whom"]):
                    speaker = "أحمد بن حنبل"
                    break
                if speaker := named(u["whom"]):
                    break
                # "سألت أبا داود عن غيلان بن جامع فقال": the man asked about, not the one who answers
                if u["whom"].split()[0] not in own and not (ASKING[book] and u[0].split()[0] in ("عن", "قال")):
                    break
            else:
                speaker = ASKING[book]
        if speaker:
            out.append((speaker, m.start(), i))
    return out


def who(m: re.Match) -> str:
    return next(_ALIAS[int(k[1:])][1] for k, v in m.groupdict().items() if v and k[0] == "c")


def read(book: str, text: str, name: str = "") -> list[dict]:
    """All verdicts in one entry. `text` keeps its spelling for the quote; the
    rules run on the folded words, matched to it word by word."""
    words = text.replace("\n", " ").split()
    folded = [fold(w) for w in words]
    keep = [i for i, w in enumerate(folded) if w]
    t = " ".join(folded[i] for i in keep)
    starts, at = [], 0
    for i in keep:
        starts.append(at)
        at += len(folded[i]) + 1

    def quote(a: int, b: int) -> str:
        i = max(k for k, s in enumerate(starts) if s <= a)
        j = max(k for k, s in enumerate(starts) if s < b)
        return " ".join(words[keep[i]: keep[min(j + 4, len(keep) - 1)] + 1])

    def add(critic: str, step: int | None, w: str, a: int, b: int, how: str) -> None:
        out.append({"critic": critic, "words": w, "step": step, "how": how, "quote": quote(a, b)})

    def judge(v: re.Match) -> tuple[int, str, int]:
        step, end = WORD_STEP[v["v"]], v.end()
        if step in (1, 2) and (b := BUT.match(t, end)):
            return -1, t[v.start(): b.end()], b.end()
        return step - bool(v["more"] and step == -2), v[0], end

    out: list[dict] = []
    for m in VERB_RE.finditer(t):
        i = m.end()
        while c := CRIT_RE.match(t, i):  # "أحمد وابن معين والنسائي"
            add(who(c), VERBS[m.group(1)], m.group(1), m.start(), c.end(), "verb")
            n = re.match(r"\s*،?\s*و\s?", t[c.end():])
            if not n:
                break
            i = c.end() + n.end()
    if m := LISTED.search(t):
        add("ابن حبان", None, "ذكره في الثقات", m.start(), m.end(), "listed")
    for m in SAY.finditer(t):
        i = m.end()
        c = CRIT_RE.match(t, i)
        if not c:
            v = VIA.match(t, i)
            c = v and CRIT_RE.match(t, v.end())
            if not c:
                continue
        names, end = [who(c)], c.end()
        while (n := re.match(r"\s*و", t[end:])) and (d := CRIT_RE.match(t, end + n.end())):
            names.append(who(d))
            end = d.end()
        g = REPORT_RE.match(t, end)
        v = V_RE.match(t, g.end())
        if v:
            step, w, end = judge(v)
            for x in names:
                add(x, step, w, m.start(), end, "said")
    if book == "jarh":
        for m in FATHER.finditer(t):
            v = V_RE.match(t, REPORT_RE.match(t, m.end()).end())
            if v:
                step, w, end = judge(v)
                add(ASKED[m.group(1)], step, w, m.start(), end, "asked")
        for m in ALSO.finditer(t):
            if v := V_RE.match(t, REPORT_RE.match(t, m.end()).end()):
                step, w, end = judge(v)
                add("أبو حاتم", step, w, m.start(), end, "asked")
        for m in NAMED.finditer(t):
            v = V_RE.match(t, m.end())
            if v and v["v"] not in WEAK_WORDS:
                step, w, end = judge(v)
                add({"ي": "ابن معين", "ا": "أحمد بن حنبل", "ع": "ابن المديني"}[m.group(1)[0]], step, w, m.start(), end, "named")
        for m in MINE.finditer(t):
            if v := V_RE.match(t, m.end()):
                add("ابن أبي حاتم", WORD_STEP[v["v"]], v[0], m.start(), v.end(), "own")
    if book in ASKING:
        for critic, a, i in answers(book, t, " ".join(fold(w) for w in name.split())):
            step, w, end = judge(V_RE.match(t, i))
            add(critic, step, w, a, end, "asked")
        if book == "ibnshahin" and not out:  # he collects the sound ones: "وأشعث بن درهم ثقة"
            m = re.match(r"و?" + re.escape(" ".join(fold(w) for w in name.split())) + r"\s+", t)
            if m and (v := V_RE.match(t, m.end())):
                c = re.compile(r"\s+(?:قاله|كذا قال|قال ذلك) ").match(t, v.end())  # "علي بن مدرك ثقة قاله يحيى"
                c = c and CRIT_RE.match(t, c.end())
                add(who(c) if c else "ابن شاهين", WORD_STEP[v["v"]], v[0], m.start(), v.end(), "own")
    if book in ("kabir", "bukhari_saghir"):
        for v in BUKHARI.finditer(t):
            if not OTHER.search(t[max(0, v.start() - 60): v.start()]):
                add("البخاري", WORD_STEP[v["v"]], v["v"], max(0, v.start() - 25), v.end(), "own")
    if book in OWN:
        critic, where = OWN[book]
        first = SAY.search(t)
        span = t[: first.start() if first else None]
        if where == "end":
            # al-Kashif closes with his word: "… وعنه فلان، ثقة. خ م"
            hits = list(re.finditer(rf"[،.]?\s(?:و?كان\s)?(?P<v>{VERDICT})(?=\s*[.،]|\s+[ء-ي]{{1,2}}\b|\s*$)", t))
            hits = [h for h in hits if not re.search(r"قال\s[^.]{0,60}$", t[: h.start()])][-1:]
        else:
            hits = [h for h in V_RE.finditer(span) if h.start() == 0 or t[h.start() - 1] == " "][:1]
        for h in hits:
            s = WORD_STEP[h["v"]]
            if s in OWN_OK[book] and h["v"] not in ("شيخ", "صالح", "يضع", "وسط", "ثبت", "حجه"):
                add(critic, s, h["v"], max(0, h.start("v") - 25), h.end("v"), "own")
    seen, uniq = set(), []
    for o in out:
        k = (o["critic"], o["words"])
        if k not in seen:
            seen.add(k)
            uniq.append(o)
    return uniq


def run(job: tuple[str, int, int]) -> tuple[str, list[dict]]:
    book, a, b = job
    lines = (D / f"works/{book}.jsonl").read_text(encoding="utf-8").splitlines()[a:b]
    out = []
    for l in lines:
        r = json.loads(l)
        if not r.get("kind"):
            out += [{"id": r["id"], "book": book, **v} for v in read(book, r["text"][:60000], r["name"] or "")]
    return book, out


def links() -> dict[str, tuple[str, str]]:
    got: dict[str, tuple[str, str]] = {}
    for f in ("links-shelf.jsonl", "links-works.jsonl", "links-company.jsonl"):  # the last word wins
        for l in (D / f).read_text(encoding="utf-8").splitlines():
            r = json.loads(l)
            if r.get("person") and not (r["id"] in got and r.get("grade") == "weak"):
                got[r["id"]] = (r["person"], r.get("grade", "company"))
    return got


def side(step: float) -> int:
    return (step > 0) - (step < 0)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    jobs = []
    for b in BOOKS:
        n = sum(1 for _ in (D / f"works/{b}.jsonl").open(encoding="utf-8"))
        jobs += [(b, k, k + 1500) for k in range(0, n, 1500)]
    rows: list[dict] = []
    with Pool(8) as pool:
        for _, out in pool.imap_unordered(run, jobs):
            rows += out
    link = links()
    for r in rows:
        r["person"], r["grade"] = link.get(r["id"], (None, None))
    rows.sort(key=lambda r: (BOOKS.index(r["book"]), r["id"]))
    with (D / "verdicts.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"{len(rows):,} verdicts on {len({r['id'] for r in rows}):,} entries; "
          f"{sum(r['person'] is not None for r in rows):,} on {len({r['person'] for r in rows if r['person']}):,} linked people")
    print("by book:", dict(Counter(r["book"] for r in rows).most_common()))
    print("by critic:", dict(Counter(r["critic"] for r in rows).most_common(24)))
    print("by step:", dict(sorted(Counter(r["step"] for r in rows if r["step"] is not None).items())))

    solid = [r for r in rows if r["person"] and r["grade"] != "weak" and r["step"] is not None]
    # the same critic on the same person in two books
    by: dict[tuple[str, str], dict[str, list[int]]] = defaultdict(lambda: defaultdict(list))
    for r in solid:
        by[r["critic"], r["person"]][r["book"]].append(r["step"])
    one: dict[str, Counter] = defaultdict(Counter)  # each book against the others
    same = near = tot = 0
    for books in by.values():
        ks = sorted(books)
        for i, a in enumerate(ks):
            for b in ks[i + 1:]:
                tot += 1
                ok = any(side(x) == side(y) for x in books[a] for y in books[b])
                for z in (a, b):
                    one[z][ok] += 1
                same += any(side(x) == side(y) for x in books[a] for y in books[b])
                near += any(abs(x - y) <= 1 for x in books[a] for y in books[b])
    print(f"twice: {tot:,} pairs of books quote one critic on one person; same side {100 * same / tot:.1f}%, "
          f"within one step {100 * near / tot:.1f}%")

    print("  by book:", ", ".join(f"{b} {100 * c[True] / c.total():.0f}% of {c.total():,}" for b, c in one.items() if c.total() > 60))

    taq = {json.loads(l)["id"]: json.loads(l) for l in (D / "taqrib-reconciled.jsonl").read_text(encoding="utf-8").splitlines()}
    of = {p["person"]: p["taqrib"] for p in map(json.loads, (D / "backbone.jsonl").read_text(encoding="utf-8").splitlines())}
    mean: dict[str, list[int]] = defaultdict(list)
    for (c, p), books in by.items():
        mean[p] += [s for s in {x for v in books.values() for x in v} if s]
    table: dict[str, list[float]] = defaultdict(list)
    for p, v in mean.items():
        g = (taq.get(of.get(p)) or {}).get("grade")
        if g and v:
            table[g].append(sum(v) / len(v))
    print("taqrib: Ibn Hajar's grade, people, mean step of the critics, share on the favourable side")
    for g, v in sorted(table.items(), key=lambda kv: -sum(kv[1]) / len(kv[1])):
        if len(v) >= 15:
            print(f"  {g:14} {len(v):5,}  {sum(v) / len(v):5.2f}  {100 * sum(x > 0 for x in v) / len(v):4.0f}%")


if __name__ == "__main__":
    main()
