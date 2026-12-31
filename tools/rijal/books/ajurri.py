# -*- coding: utf-8 -*-
"""
Su'alat al-Ajurri: what Abu Dawud al-Sijistani (d. 275) answered when Abu
ʿUbayd al-Ajurri asked him about narrators. One record per answer about a person.

How it is cut. The edition numbers the questions 1-1973, at the head of a line
or run on inside one ("… فسكت 1929 - سألت أبا داود عن …"). A number is a cut if
it opens a line or continues the sequence. A paragraph without a number stays
with the question above it, unless the next number is missing or it asks Abu
Dawud about somebody the entry has not named: then it is a record of its own
("-2" after the same number).

Whom it is about. "سألت أبا داود عن X فقال" names the person outright. In
the free forms ("سمعت أبا داود يقول: كان X …", "قلت لأبي داود: X سمع من Y؟")
the opening formula and the reporters ("سمعت أحمد يقول") are peeled off
and the first name after them is taken, read word by word against the names of
the sister books. Asked to compare two men, the record goes under the first.
A bare "واصل" is filled out where the same answer says "واصل بن السائب", and a
kunya where the answer gives the man's name.

Left out: the title pages and hearing notes of the five parts, the headings
("ذكر أهل البصرة", kept as `section`), and answers that name nobody or
discuss a hadith and not a person ("سألت أبا داود عن حديث X عن Y عن Z"). Footnote marks, folio strokes and page marks
are dropped from the text; every other word is the book's.

Usage:
    python -X utf8 tools/rijal/books/ajurri.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated, fold  # noqa: E402

REPO = Path(__file__).resolve().parents[3]
SRC = REPO / ".rijal-sources" / "openiti" / "0275AbuDawudSijistani.SualatAjurri.Shia001929Vols-ara1"
D = REPO / ".rijal-sources" / "derived"
OUT = D / "works" / "ajurri.jsonl"
WORK = "ajurri"

NUM = re.compile(r"(?<![\d(/])(\d{1,4})(?:(?:\s+م)?\s*[-–]+(?=[\s.])|\s+(?=[/\s]*و?(?:سمعت|سألت|سئل|قلت|قيل|ق ?لت)\s))")
MARKS = re.compile(r"\((?:\s|\*|\d)*\)|\[\s*\d+\s*[أب]\s*\]|\bms\d+\b|(?<=\s)/(?=\s)|^/\s|\s/$")
SECTION = re.compile(r"\(?\s*(ذكر أهل [ء-ي]+(?: وغيرها)?)\s*[:)]?\s*$")
ENDS = re.compile(r"\s*آخر الجزء (?:الأول|الثاني|الثالث|الرابع)\s.*$")  # after it only title pages and hearing notes
PART = re.compile(r"^\W*(?:و?في )?(?:آخر الجزء|الجزء (?:الأول|الثاني|الثالث|الرابع|الخامس)|سؤالات أبي عبيد|القسم الثاني|بلغت قراءة|\d+ مكتبة دار|\[وآخر دعوانا)")


# --- names -------------------------------------------------------------------
KUNYA = {"ابو", "ابي", "ابا", "ام"}
SON = {"بن", "ابن", "بنت", "ابنه"}
KIN = {"مولي", "صاحب", "اخو", "اخي", "اخا", "اخت", "خال", "خاله", "عم", "والد", "ختن", "كاتب", "قاضي", "جد", "سبط", "قائد", "خادم", "بنت"}
OPENS = {"مولي", "اخو", "اخي", "اخا", "ختن", "كاتب", "قائد", "خادم"}  # may open a name: "قائد الأعمش"
NOT_NAME = set(fold(
    "قال كان ثقة حديث سمع سمعت روى ما هو من عن في لا ليس أحد رجل له لم إلى إلا عليهم إليه إليهم إليهما أن كل شيخ بصري كوفي مدني مكي حدث "
    "الحديث الناس القول النبي الذي التي الله رسول القرآن السنة القدر البصرة الكوفة المدينة الشام الري اليوم العلم الحجاز "
    "العراق اليمن مكة مصر بغداد واسط خراسان الجنة النار الإسلام الصلاة المسجد الثقات الكتاب الكتب الرجال القوم الذين الأحاديث "
    "الارجاء الإرجاء القضاء العشرة التابعين الصحابة الأمر الباب السلطان الخوارج الرافضة القدرية المرجئة المشرق المغرب "
    "قوم غير ذكر قدم مات ولد كتب رأى رأيت أصحاب أصحابنا أهل هذا ذاك ذلك منكر ضعيف متروك صدوق نعم سنة بلغني اسم أول "
    "أي أيما أيش أعلى أحب أثبت أحفظ أعلم أكبر أقدم فوق دون مثل عند عنده أنه إنه إني إنما يعني جاء خرج دخل ولي قتل عاش "
    "حدثنا حدثني ثنا نا أنا أخبرنا قيل سئل سألت قلت يحدث يروي يقول يحب آخر بعد قبل ثم أو أم حتى إذا لما قد "
    "مرسل مراسيل سماع كتاب خير شيئا شئ شيء بأس باس الأصل الأول الثاني الثالث الرابع الجمل صفين الحرة الجماجم "
    "العدو الليل النهار الدار السماء الأرض الخمر النبيذ الوضوء الحج الدنيا الآخرة جدا مرة جلس نزل أصله معروف مشهور مجهول "
    "كثير\u200c كذاب حافظ عالم قاص إمام ابنه أخوه أبوه أبيه أخيه جده عمه أمه غيره بني بنو هما هم هي كلهم "
    "العشاء الغداة المغرب الفجر الجمعة الحائط السواد السيف الطريق السوق البيت الباقي الواحد الاثنين الغرائب المناكير "
    "الأخرى الأولى الأخرين الباقين المسلمين المؤمنين المشركين الكذب الصدق الحفظ الرأي الفقه التفسير الفتنة الجهمية الاباضية الأباضية "
    "وهم شيطان ضعفة أثبتهم اسمه عربي عربيا أعبد أيهما أيهم خيار الموت اليمامة الصغرى الايمان بقي ختم ختمت أدخل التقى جاءني جاءنا ضرب قطع دفن أودع حضر أخذ قرأ قضى رحم أخطأ تغير وفاة موت حج صلى ترك لقي أدرك سكن كنا كانوا كانت يكون يرى أرى أراه لهم منهم فيه فيهم فلان بعض جميعا اثنان أربعة ثلاثة خمسة ستة سبعة عشرة"
    ).split()) | {"الحديث"}


def vocabulary() -> tuple[set[str], set[str]]:
    """Personal names (first, or after بن) and nisbas, from the sister books."""
    ism, nisba = Counter(), Counter()
    files = [D / "tahdhib-kamal.jsonl"] + [D / "works" / f"{w}.jsonl" for w in ("jarh", "kashif", "kabir", "mizan")]
    for f in files:
        for line in f.read_text(encoding="utf-8").splitlines():
            t = re.sub(r"[^ء-ي ]", " ", fold(json.loads(line).get("name") or "")).split()
            for i, w in enumerate(t[:12]):
                if (i == 0 or t[i - 1] in SON) and len(w) > 2:
                    ism[w] += 1
                if w.startswith("ال") and len(w) > 4 and i and t[i - 1] not in SON | {"عبد", "عبيد"}:
                    nisba[w] += 1
    bad = NOT_NAME | KUNYA | SON | KIN | {"عبد"}
    bad |= {w for w, c in ism.items() if w[0] in "ولبف" and ism[w[1:]] > 5 * c}  # "ومحمد", "لعمر"
    return {w for w, c in ism.items() if c >= 2 and w not in bad}, {w for w, c in nisba.items() if c >= 2 and 3 * c > ism[w] and w not in bad}


ISM: set[str] = set()
NISBA: set[str] = set()
TOKEN = re.compile(r"[ء-ي]+|[^ء-ي\s]+")


def is_nisba(w: str) -> bool:
    return w.startswith("ال") and w not in NOT_NAME and w not in ("الحسن", "الحسين") and (w in NISBA or w not in ISM and len(w) > 5 and w.endswith("ي"))


def is_ism(w: str) -> str | None:
    """The word if it is a personal name, without the accusative alif."""
    if w in NOT_NAME or w in KUNYA or w in SON:
        return None
    if w in ISM:
        return w
    return w[:-1] if w.endswith("ا") and w[:-1] in ISM and len(w) > 4 and w != "كثيرا" else None


def unit(t: list[str], i: int) -> int:
    """How many words the name starting at t[i] takes: عبد الله, أبي بكر, سعيد."""
    if i >= len(t) or not re.match(r"[ء-ي]", t[i]):
        return 0
    w, nxt = fold(t[i]), fold(t[i + 1]) if i + 1 < len(t) else ""
    if w in KUNYA and re.match(r"[ء-ي]{2}", nxt) and nxt not in NOT_NAME and not (
            nxt[0] == "و" and len(nxt) > 3 and nxt not in ISM):
        return 1 + (unit(t, i + 1) or 1 if nxt in {"عبد", "عبيد"} | KUNYA else 1)
    if w in ("عبد", "عبيد") and nxt.startswith("ال"):
        return 2
    if w in ("عبد", "عبيد") and nxt in ("ربه", "خير", "ياليل", "مناف", "شمس", "الاعلي"):
        return 2
    if w == "عبد" or t[i] in ("على", "الى", "إلى", "عليه"):  # the preposition, not علي
        return 0
    if nxt == "بن" and len(w) > 2 and (w not in NOT_NAME or w in ("مره", "كثير", "اول", "معروف")):
        return 1  # whatever stands before بن is a name
    if w == "مره" and is_nisba(nxt):
        return 1
    return 1 if is_ism(w) else 0


def read_name(t: list[str], i: int) -> int:
    """End of the name that starts at t[i]; i itself if none does."""
    w = fold(t[i])
    j, has_ism = i, False
    nxt, prev = fold(t[i + 1]) if i + 1 < len(t) else "", fold(t[i - 1]) if i else ""
    if (w, nxt) in {("بدر", "الصغري"), ("بدر", "الكبري"), ("خلف", "ابن")} or w == "سمي" and nxt in KUNYA:
        return i  # the battle; "left behind"; "was called"
    if prev == "اشهد" or (prev, w) in {("الايمان", "يزيد"), ("بنو", "العباس"), ("بني", "العباس")}:
        return i
    if w in SON:  # ابن أبي ليلى, ابن عون
        n = unit(t, i + 1) or (1 if w in ("ابن", "ابنه") and i + 1 < len(t) and is_nisba(fold(t[i + 1])) else 0)
        if not n or w == "بن":
            return i
        j, has_ism = i + 1 + n, True
    elif n := unit(t, i):
        j, has_ism = i + n, w not in KUNYA
    elif is_nisba(w):
        j, has_ism = i + 1, True
    elif w in OPENS and i + 1 < len(t) and (n := unit(t, i + 1) or int(is_nisba(fold(t[i + 1])))):
        j, has_ism = i + 1 + n, True
    elif i == 0 and len(t) > 1 and len(w) > 2 and w not in NOT_NAME | KIN and (is_nisba(nxt) or nxt == "مولي") and not w.startswith("ال"):
        j, has_ism = 2, True  # a rare name with its nisba, opening the passage
    else:
        return i
    while j < len(t) and re.match(r"[ء-ي]", t[j]):
        w = fold(t[j])
        if w in SON:
            n = unit(t, j + 1)
            if w == "ابن" and i and prev in ("سمع", "لقي", "راي", "ادرك", "ذكر", "علي") and (any(fold(x) in SON for x in t[i:j]) or is_nisba(fold(t[j - 1]))) and not (j + 1 < len(t) and fold(t[j + 1]) in KIN):
                break  # "سمع حبيب بن أبي ثابت ابن عباس", "ذكر خالد الحذاء ابن سيرين"
            if j + 1 < len(t) and fold(t[j + 1]) in KIN:
                n = 1 + (unit(t, j + 2) or 1)
            if not n and j + 1 < len(t) and (re.match(r"[ء-ي]{3}", t[j + 1]) or fold(t[j + 1]) in ("ذر", "مل", "حي")) and fold(t[j + 1]) not in NOT_NAME | KIN:
                n = 1  # after بن any word is a name
            if not n:
                break
            j += 1 + n
        elif is_nisba(w):
            j += 1
        elif w in KUNYA and (n := unit(t, j)):
            if t[j] == "أبا" and prev in ("ترك", "سمع", "لقي", "راي", "ضرب", "ذكر"):
                break  # "ترك شعبة أبا غالب"
            j += n
        elif w in KIN and j + 1 < len(t) and (n := unit(t, j + 1) or int(is_nisba(fold(t[j + 1])))):
            j += 1 + n
        elif not has_ism and (w in ISM or w in ("عبد", "عبيد")) and (n := unit(t, j)):
            j, has_ism = j + n, True
        else:
            break
    return j


def spell(words: list[str]) -> str:
    """A name taken out of its sentence: nominative, no accusative alif."""
    w = list(words)
    if fold(w[0]) in ("ابي", "ابا"):
        w[0] = "أبو"
    elif fold(w[0]) in ("اخي", "اخا"):
        w[0] = "أخو"
    elif fold(w[0]) not in ISM and is_ism(fold(w[0])):
        w[0] = w[0][:-1]
    for i in range(1, len(w)):
        if w[i] in ("أبا", "أبي") and fold(w[i - 1]) not in SON | KIN | KUNYA | {"امراه"}:
            w[i] = "أبو"
    return " ".join(w)


def first_name(text: str, reach: int = 14) -> tuple[str, str] | None:
    """The first name in the text, and the words before it."""
    t = TOKEN.findall(text)
    for i in range(min(len(t), reach)):
        if not re.match(r"[ء-ي]", t[i]):
            continue
        w = fold(t[i])
        if w[0] in "ولف" and w not in ISM and w not in NOT_NAME and (
                w[1:] in KUNYA | SON | {"عبد", "عبيد", "علي"} and w != "وابن من" or len(w) > 3 and is_ism(w[1:]) or is_nisba(w[1:])):
            t[i] = t[i][1:]  # "لوكيع", "وحبيب", "وأبو العميس"
        elif w.startswith("لل") and is_nisba("ا" + w[1:]):
            t[i] = "ا" + t[i][1:]  # "للثوري"
        j = read_name(t, i)
        if j > i:
            return spell(t[i:j]), " ".join(t[:i])
    return None


AUTHOR = "سليمان بن الأشعث أبو داود السجستاني"


# --- whom a passage is about ---------------------------------------------------
AD = r"(?:(?:ابا|ابو|ابي|لابي|يعني ابا)\s+(?:داود|دود)(?:\s+سليمان بن الاشعث)?|ابن الاشعث)"
ABOUT = re.compile(rf"^\W*(?:[وف])?(?:سالته|سالت|سئل|سعت|سمعت|ذكر|وذكر|سمعته|قلت|قيل|قال)\s*(?:له\s*)?(?:{AD})?\W*(?:مره اخري\s*)?"
                   r"(?:يقول\W*(?=و?سئل))?(?:و?سئل|ذكر|يسال|يتكلم)?\W*(?:عن|في)\s+(?=[\[ء-ي])")
MENTION = re.compile(rf"^\W*و?(?:سمعت\s+{AD}\s+(?:مره اخري\s+)?(?:و?ذكر|يثني علي|يذكر|يضعف|يوثق)|ذكر\s+{AD})\s+")
LEAD = re.compile(rf"^\W*(?:[وف])?(?:(?:سمعت|سعت|حضرت|شهدت|قلت|قال|قيل|سئل|سالت|حدثنا|ثنا|نا|اخبرنا)\s*:?\s*(?:له\s+|لي\s+)?{AD}|قال ابو عبيد|سمعته|قلت له|قلت)"
                  r"(?:\s+السجستاني)?(?:\s+مره اخري)?(?:\s+(?:قال|يقول|سئل|فقال|و?ذكر|يحدث\b[^:]{0,75}?(?:قال|:))\b)?\W*")
SAID = r"(?:قالا|قال|يقول|يقولون|قالوا|قالت|فقال)"
SENDER = re.compile(r"^\W*[وف]?(?:(?:اظن )?(?:سمعت|حدثنا|حدثني|ثنا|نا|اخبرنا|انا|حدثونا|بلغني|سالت|سمعنا)\b|(?:قلت|قيل) ل(?=[ء-ي]{3}))")
NESTED = re.compile(r"^\W*[وف]?(?:(?:سالت|سئل|سال)\s+[^.:؟]{2,40}?\s+عن|سمعت\s+[^.:؟]{2,40}?\s+و?(?:ذكر|سئل عن))\s+")
OWN = re.compile(r"^\W*(?:ما |لم |لا |اني )?(?:دخلت|ندمت|صنفت|كنت|اني|هو|انا اكبر|كتبت|اودعت|اقاتل|اقائل|عدوا)\b")
SAYS = re.compile(r"^\W*[وف]?(?:قال|قالت)\s+(?:لي\s+|لنا\s+)?")
CUT = re.compile(r"\s*(?:[،:؟.؛\"(]|\s-\s|(?<!\S)(?:فقال|قال|فقلت|قلت|روي|روى|يروي|حدث|يحدث|حدثنا|الذي|حديث|فوهاه|فجعل|فلم|فذكر|فاثني|فسكت|هو|في|عن|من|ما|ليس|"
                 r"كان|سمع|ايما|فضعفه|فوثقه|وقال|فاساء|لم|لا|ثقه|هل|ابن من|قلنا|بحديث|يقول|يعني|او)(?![ء-ي]))")


def folded(s: str) -> str:
    """fold() letter by letter, so positions stay those of the text."""
    return s.translate(str.maketrans("أإآٱىة", "ااااايه"[:4] + "يه"))


def cut_name(rest: str) -> str | None:
    """"… عن X فقال": everything up to the answer is the name."""
    rest = re.sub(r"[\[\]]", "", rest).replace(" ين ", " بن ")  # a misprint
    rest = re.sub(r"^\W*(?:اسم|حال|سن|موت)\s+", "", rest)
    f = folded(rest)
    m = CUT.search(f)
    t = TOKEN.findall(rest[: m.start()] if m else rest)[:12]
    if not t or not re.match(r"[ء-ي]", t[0]) or fold(t[0]) in NOT_NAME and fold(t[0]) not in KIN:
        return None
    j = read_name(t, 0)
    if j and len(t) - j > 3:
        t = t[:j]
    for k in range(j or 1, len(t)):  # "عن هدبة وشيبان", "عن بكر الأعنق فرفعه"
        if t[k][0] in "وف" and fold(t[k - 1]) not in SON | KUNYA or fold(t[k]) == "مره" and fold(t[k - 1]) not in SON or fold(t[k]) in ("ايهما", "ايهم", "ين"):
            t = t[:k]
            break
    return spell(t) if len(t) <= 9 else None


def peel(text: str, question: bool = False) -> tuple[str, str | None]:
    """Take off "سمعت أحمد بن حنبل يقول:" and the like; also give the last reporter."""
    who = None
    for _ in range(6):
        f = folded(text)
        if NESTED.match(f):
            break
        if m := SENDER.match(f):
            says = re.compile(rf"\s{SAID}\b(?!\W*ابو داود)\s*:?\s*|:\s*").search(f, m.end())
            if not says or says.start() > 170 or "." in f[m.end():says.start()].rstrip(" ."):
                break
            if n := first_name(re.split(r"\s(?:و?(?:ثنا|نا|انا|حدثنا|حدثني|سمعت)|عن)\s", re.sub(r"^ل(?=[ء-ي]{4})", "ال", text[m.end(): says.start()]))[-1]):
                who = n[0]
            text = text[says.end():]
        elif m := SAYS.match(f):
            t = TOKEN.findall(text[m.end():])
            j = read_name(t, 0) if t else 0
            if not j:
                break
            who = spell(t[:j])
            at = m.end()
            for w in t[:j]:
                at = text.index(w, at) + len(w)
            text = re.sub(r"^\W+", "", text[at:])
            if re.match(r"عن\s", text) and (n := re.search(r"\sقال\b\s*:?", text[:90])):
                text = text[n.end():]
        elif not question and (m := re.match(r"^\W*(?:[ء-ي ]{3,40}?|عن [ء-ي ]{3,30}،)\s(?:يقول|قال)\s*:\s*", f)):
            n = first_name(re.sub(r"^\W*(?:كان|عن)\s+", "", text), 1)  # "أحمد يقول: …", "كان سفيان يقول: …"
            if not n:
                break
            who, text = n[0], text[m.end():]
        else:
            break
    return text, who


def subject(text: str) -> tuple[str | None, str]:
    """The person a passage is about, and by which form he was found."""
    text = re.sub(r"[\[\]()]", "", re.sub(r"\.{2,}", " ", text.replace("\n", " ")))
    text = re.sub(r"صلى الله (?:و?عليه (?:وآله )?وسلم)|رضي الله عنهما?|رضي الله عنها", " ", text)
    text = re.sub(r"^\W*(?:حدثنا أبو عبيد\s+قال\W*|و?قال أبو عبيد(?: في موضع آخر)?\s*:?\s*(?=و?سألت|و?سمعت)|قال أبو عبيد: أملى علينا أبو داود[^:]*:|"
                  r"قال أبو عبيد: حدث أبو داود بحديث[^:]*: رأي[^:]*:|خط أبو داود على حديث|ما (?=سمعت أبا داود ذكر)|و?قال\s*:\s*(?=و?بلغني|و?سمعت|و?سألت|و?سالت|وقال))", "", text)
    if re.search(r"أبا داود يقول: ولدت|يعنى أبا داود", text):
        return AUTHOR, "himself"
    if re.match(r"^\W*بن\s", text):  # the first answer: the man's own name is lost
        return None, "none|"
    f = folded(text)
    m = re.match(rf"^.{{0,45}}?(?:عن|ذكر|يقول:|وذكر|قيل لابي داود:)\s+(?:حديث|حديثا عن)\s+(?!اهل)(?=[^.؟]{{3,60}}?\s(?:عن|وابن)\s)", f) or re.match(r"^\W*شهدت [^:]{5,20} عرض عليه: عن\s+", f)
    if m:
        return on_hadith(text[m.end():])
    if (m := ABOUT.match(f)) or (m := MENTION.match(f)):
        name = cut_name(text[m.end():])
        if name:
            return name, "asked"
        got = first_name(text[m.end():], 8)
        return (got[0], "asked-far") if got else (None, "asked")
    rest = text
    if m := LEAD.match(f):
        rest = text[m.end():]
    f = folded(rest)
    if m := NESTED.match(f):
        name = cut_name(rest[m.end():])
        if name:
            return name, "nested"
    first = re.split(r"\.\s", rest)[0]
    if m := re.search(r"\sمن\s+(أبو\s+[ء-ي]+(?: [ء-ي]+)?)\s*؟", text[:260]):  # "سماك عن أبي صالح، من أبو صالح؟"
        return m.group(1), "who-is"
    if (m := re.search(r"قلت\W+من\s+([^؟.،]{5,40}?)\s*؟", text)) and (n := cut_name(m.group(1))) and " " in n:
        return n, "who-is"
    if (m := re.search(r"\sف(?:سالت|سئل)ه?\s+عن\s+(?!ه)", folded(rest)[:200])) and (n := cut_name(rest[m.end():])):
        return n, "nested"
    if n := meant(rest):
        return n, "meant"
    if n := second(rest):
        return n, "second"
    rest, who = peel(rest, bool(re.match(r"^\W*[وف]?(?:قلت|قيل|سالت|سئل)", folded(text))))
    f = folded(rest)
    if SENDER.match(f):  # a chain that never comes to a "said": its last man
        last = first_name(re.split(r"\s(?:عن|ثنا|نا|حدثنا)\s", re.split(r"\.\s", rest)[0])[-1])
        if last:
            return last[0], "chain"
    if m := NESTED.match(f):
        if name := cut_name(rest[m.end():]):
            return name, "nested"
    if who and (m := re.match(r"^\W*(?:ما )?كتبت عن (?:احد ما كتبت عن )?(?!احد|شيخ)", f)) and (n := first_name(rest[m.end():], 1)):
        return n[0], "wrote from"  # "سمعت أحمد يقول: كتبت عن ابن كثير عشرة أحاديث"
    if who and OWN.match(f):
        return who, "own words"
    parts = re.split(r"\.\s", rest)
    got = first_name(parts[0]) or (first_name(parts[1]) if len(parts) > 1 and len(parts[0]) < 25 else None)
    if who and re.search(r"قال أبو داود\W+و?هو\s", text):
        return who, "chain"
    if got and fold(got[0]) not in ("ابو داود", "ابو عبيد"):
        return got[0], "free"
    if m := re.match(r"^\W*([^\Wو][ء-ي]{3,})\s+(?:ثقة|حجة|ضعيف|ليس|ثبت|صدوق|كان)\s", parts[0]):  # a byname: "دحيم حجة"
        if fold(m.group(1)) not in NOT_NAME:
            return m.group(1), "byname"
    return None, f"none|{who}"


LINK = re.compile(r"^\W*(?:(?:حدث|روي)\s+)?(?P<x>[^؟.:]{3,45}?)\s+(?:(?:حدث|روي|يحدث|يروي)\s+)?عن\s+(?P<y>[^؟.:]{3,60}?)(?:\s*[؟:]|\s*[.،]?\s*(?=فقال|قال|فعرف))")


def second(rest: str) -> str | None:
    """"شعبة عن عبد الرحمن بن سعيد؟ قال: ابن سعيد بن وهب": X only leads to Y, and
    the answer says who Y is. It does if it opens with Y's own name, does not know
    Y, or gives a bare son-of or kunya to a question that has nothing but "X عن Y"."""
    f = folded(rest)
    m = LINK.match(f)
    if not m or not first_name(rest[m.start("x"): m.end("x")], 1):
        return None
    ask = re.split(r"\s(?:عن|حديثا|حديثين|أحاديث)\s", rest[m.start("y"): m.end("y")] + " ")[0]
    y = cut_name(ask)
    if not y:
        return None
    says = re.compile(r"(?:فقال|قال)\W+").search(f, m.end() - 1)
    if not says or says.start() - m.end() > 30:
        return None
    answer = re.sub(r"^(?:هو|هذا|اظنه)\s+", "", f[says.end():])
    w = [x.removeprefix("ال") for x in fold(y).replace("ابي ", "ابو ").split()]
    a = [x.removeprefix("ال") for x in fold(answer[:60]).replace(".", " ").replace(":", " ").split()]
    k = 2 if w[0] in KUNYA | SON | {"عبد", "عبيد"} else 1
    bare = not re.search(r"(?:حدث|روي|يحدث|يروي)\s", f[: m.end()])
    if a[:k] == w[:k] or re.match(rf"لا ادري من (?:هو|{re.escape(fold(y))})", answer):
        return y
    if bare and (re.match(r"(?:ابن|ابو)\s", f[says.end():]) or w[0] == "ابو" and re.match(r"(?:اظنه|هذا هو|لا ادري)", f[says.end():])):
        return y
    if re.match(r"^\W*(?:حدث|روي)\s", f) and re.match(r"نعم، كان|هو (?:حسن الحديث|ثقه|ضعيف)|[^.]{3,40}قلت: كيف هو", answer if answer.startswith("نعم") else f[says.end():]):
        return y
    return None


def on_hadith(rest: str) -> tuple[str | None, str]:
    """"عن حديث خالد بن الحارث عن شعبة عن …": the chain names many, the answer is
    about a hadith. A record only if the answer judges somebody or says who he is."""
    asked = first_name(rest, 4)
    m = re.search(r"(?:^|\s)ف?قال\s*:?\s*(?!قال)", rest)
    if not m:
        return None, "none|hadith"
    t = TOKEN.findall(rest[m.end():])[:30]
    for i in range(len(t)):
        if not re.match(r"[ء-ي]", t[i]):
            continue
        if fold(t[i][1:]) in KUNYA and t[i][0] == "و":
            t[i] = t[i][1:]
        j = read_name(t, i)
        if j > i and j < len(t) and (fold(t[j]) in ("ثقه", "ضعيف", "متروك", "هذا") or i == 0 and j - i > 2):
            got = spell(t[i:j])
            return (asked[0] if asked and asked[0].split()[0] == got else got), "hadith"
    return None, "none|hadith"


def meant(rest: str) -> str | None:
    """"قطع الحجاج يده ورجله، وصلبه. يعني أبا صالح": whom the pronoun means. Not
    "عثمان بن عمير يعني أبا اليقظان", which explains the name just before it."""
    m = re.search(r"([ء-ي]+)[\s.،؟:\-]+(?:و(?:هو)?\s)?يعني\s+", rest[:260])
    if not m or m.group(1) in ("على",):
        return None
    before = TOKEN.findall(rest[: m.end(1)])
    before[-1] = re.sub("^و(?=[ء-ي]{4})", "", before[-1])
    if not re.search(r"(?:عنه|منه)\s", rest[: m.end(1)]) and any(read_name(before, k) == len(before) for k in range(max(0, len(before) - 6), len(before))):
        return None
    t = TOKEN.findall(rest[m.end():])
    j = read_name(t, 0) if t else 0
    if not j or is_nisba(fold(t[0])) and fold(t[0]) not in ISM or j < len(t) and re.match(r"[ء-ي]", t[j]) and fold(t[j]) in ("سمع", "عن", "يقول", "قال"):
        return None
    return spell(t[:j])


def fill_out(name: str, text: str) -> str:
    """"واصل" -> "واصل بن السائب" if the passage has it; a kunya, nisba or lone
    name + "هو/اسمه X بن Y" said in the answer."""
    t, w = TOKEN.findall(re.sub(r"[\[\]()]", "", text)), name.split()
    if len(w) == 1 and name.endswith("ا") and name[:-1] in t:
        return name[:-1]  # "ذكر معضدا … معضد العجلي"
    if fold(w[0]) not in ISM or len(w) > 2 and " بن " not in name:
        return name
    best = name
    for i in range(len(t) - 1):
        if fold(t[i]) != fold(w[0]) or i and fold(t[i - 1]) in SON | KUNYA:
            continue
        j = read_name(t, i)
        got = " ".join(t[i:j])
        if len(w) == 2 and is_nisba(fold(w[1])) and f" {fold(w[1])} " not in f" {fold(got)} " and "بن" not in t[i:j]:
            continue
        if (len(w) < 3 or fold(got).startswith(fold(name) + " ")) and len(got) > len(best) and (len(w) < 3 or i < 40):
            best = got
            if len(w) < 3 and "بن" in t[i:j]:
                break
    return best


def answer_name(name: str, text: str) -> str:
    """A kunya or nisba alone, and the answer opens with the name proper."""
    text = re.sub(r"[\[\]()]", "", text.replace("\n", " "))
    w = fold(name).split()
    if m := re.search(r"ابن من\s*؟\s*(?:ف?قال)?\W*(?:هو\s+)?(ابن\s+[ء-ي]+(?: [ء-ي]+)?)\s*[.،]", text[:160]):
        return name if " بن " in name else f"{name} {m.group(1)}"
    if w[0] not in KUNYA and not is_nisba(w[0]) or " بن " in name or any(x in ISM for x in w[2:]):
        return name
    opening = re.search(rf"(?:يقول|قال)\s*:\s*{re.escape(name)}(?:\s*[:،]\s*|\s+)", text[:120])  # "القري: مسلم بن مخراق."
    if opening:
        t = TOKEN.findall(text[opening.end():])
        j = read_name(t, 0) if t else 0
        if j > 2 and "بن" in t[:j] and fold(t[0]) not in KUNYA and (j == len(t) or t[j][0] == "."):
            return f"{name} {' '.join(t[:j])}"
    for m in re.finditer(r"(?:؟\W*(?:ف?قال)?|فقال|اسمه|يعني)\W*(?:اسمه|هو|هذا)?\s*(?=[ء-ي])", text[:220]):
        t = TOKEN.findall(text[m.end():])
        j = read_name(t, 0) if t else 0
        if j < 3 or j < len(t) and re.match(r"[ء-ي]", t[j]) or fold(t[0]) in KUNYA or "بن" not in t[:j]:
            continue
        return f"{name} {' '.join(t[:j])}"
    return name


# --- the book -------------------------------------------------------------------
def lay_out() -> list[dict]:
    """Paragraphs with their page; a number inside a line starts a new one."""
    body = SRC.read_text(encoding="utf-8").split("#META#Header#End#")[1]
    # the page mark stands at the end of its page, so a word's page is the next mark
    marks = [(m.start(), int(m.group(1)), int(m.group(2))) for m in re.finditer(r"PageV(\d+)P(\d+)", body)]
    out, pos, k = [], 0, 0
    expected = 1
    for raw in re.split(r"\n(?!~~)", body):
        start = pos
        pos += len(raw) + 1
        if not raw.startswith("#"):
            continue
        # keep the length, so that offsets still find the page
        flat = raw.replace("\n~~", "   ")
        flat = re.sub(r"PageV\d+P\d+|\bms\d+\b|\((?:\s|\*|\d)*\)|^#", lambda m: " " * len(m.group(0)), flat)
        cuts = [(0, None)]
        for m in NUM.finditer(flat):
            n = int(m.group(1))
            if not flat[: m.start()].strip():
                cuts = [(m.end(), n)]
            elif 0 <= n - expected < 4:
                cuts.append((m.end(), n))
            else:
                continue
            expected = n + 1
        for (a, n), b in zip(cuts, [c for c, _ in cuts[1:]] + [len(flat)]):
            piece = flat[a:b]
            if b < len(flat):
                piece = re.sub(r"\d+(?:\s+م)?\s*[-–]+$", "", piece)
            at = start + a + len(piece) - len(piece.lstrip())
            while k < len(marks) - 1 and marks[k][0] < at:
                k += 1
            out.append({"num": n, "vol": marks[k][1], "page": marks[k][2], "text": tidy(piece)})
    return out


def tidy(s: str) -> str:
    for _ in range(2):
        s = MARKS.sub(" ", s)
    return clean(re.sub(r"^[\s/،]+", "", s))


def mend(entries: list[dict]) -> None:
    """A number printed twice whose neighbour is missing is that neighbour; one
    out of line between n-1 and n+1 is n."""
    for a, b, c in zip(entries, entries[1:], entries[2:]):
        if c["num"] - a["num"] == 2 and not a["num"] <= b["num"] <= c["num"]:
            b["num"] = a["num"] + 1
    have = Counter(e["num"] for e in entries)
    for e in entries:
        n = e["num"]
        if have[n] > 1:
            twins = [x for x in entries if x["num"] == n]
            if not have[n - 1] and e is twins[0]:
                e["num"] = n - 1
            elif not have[n + 1] and e is twins[-1]:
                e["num"] = n + 1
            have = Counter(x["num"] for x in entries)


def same(name: str, other: str) -> bool:
    skip = {"بن", "ابن", "ابو", "ابي", "عبد", "الله", "محمد"}
    return bool({w for w in fold(name).split()} - skip & {w for w in fold(other).split()} - skip) or fold(name) in fold(other)


def book() -> tuple[list[dict], list[dict], int]:
    ISM.update(vocabulary()[0])
    NISBA.update(vocabulary()[1])
    entries: list[dict] = []
    section: list[str] = []
    skipping, total = True, 0
    for p in lay_out():
        if PART.match(p["text"]):
            skipping = True
        elif p["num"] is not None:
            skipping = False
        closing = not skipping and ENDS.search(p["text"])
        if closing:
            p["text"] = p["text"][: closing.start()]
        head = SECTION.search(p["text"])
        if head and (p["num"] is None or len(p["text"]) > 30):
            section = [head.group(1)]
            p["text"] = p["text"][: head.start()].strip()
            if entries and p["text"] and not skipping:
                entries[-1]["paras"].append(p["text"]) if p["num"] is None else entries.append({**p, "paras": [p["text"]], "section": entries[-1]["section"]})
            continue
        quiet, skipping = skipping, skipping or bool(closing)
        if quiet or not re.search(r"[ء-ي]", p["text"]):
            continue
        total += len(p["text"])
        if p["num"] is not None:
            entries.append({**p, "paras": [p["text"]], "section": section})
            continue
        cur = entries[-1]
        if "يعنى أبا داود" in p["text"]:  # the note on Abu Dawud's own death
            entries.append({**p, "num": cur["num"], "paras": [p["text"]], "section": cur["section"]})
            continue
        if re.match(rf"^\W*و?(?:سالت|سئل|سمعت|قلت|قيل|سمعت)\s+{AD}", folded(p["text"])):
            name, how = subject(p["text"])
            if name and how in ("asked",) or name and how == "free" and re.search(r"يقول\W+(?:كان )?$", p["text"].split(name.split()[-1])[0][-14:]):
                before = " ".join(cur["paras"])
                old = subject(cur["paras"][0])[0]
                if old and not same(name, before) and not same(name, old):
                    entries.append({**p, "num": cur["num"], "paras": [p["text"]], "section": cur["section"]})
                    continue
        cur["paras"].append(p["text"])
    mend(entries)
    for i in range(len(entries) - 2, -1, -1):  # a number the scan lost: its question stands unnumbered under the one before
        e, nxt = entries[i], entries[i + 1]
        at = [k for k, t in enumerate(e["paras"]) if k and re.match(rf"^\W*و?(?:سالت|سئل|سمعت|قلت)\s+{AD}", folded(t))]
        if nxt["num"] == e["num"] + 2 and at:
            entries.insert(i + 1, {**e, "num": e["num"] + 1, "paras": e["paras"][at[-1]:]})
            e["paras"] = e["paras"][: at[-1]]
    kept, left = [], []
    for e in entries:
        text = "\n".join(e["paras"])
        name, how = subject(text)
        if name and fold(name) == "ابو داود":
            name = None
        if name:
            name = answer_name(fill_out(name, text), text)
        e.update(name=name, how=how, full=text)
        (kept if name else left).append(e)
    return kept, left, total


def years(paras: list[str], rx: re.Pattern) -> list[dict]:
    """dated(), without "في سنة واحدة" (one and the same year) and without a
    short year next to a full one ("ولدت سنة اثنتين ومائتين، وصليت … سنة عشرين")."""
    found = [d for d in dated(paras, rx) if d["year"] > 1]
    full = {d["said"] for d in found if d["year"] >= 100}
    return [d for d in found if d["year"] >= 100 or d["said"] not in full]


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    kept, left, total = book()
    seen: Counter = Counter()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for e in kept:
            base = f"{WORK}-v{e['vol']:02d}-{e['num']}"
            seen[base] += 1
            scan = e["full"].split("\n")
            rec = {"id": base + (f"-{seen[base]}" if seen[base] > 1 else ""), "work": WORK, "num": e["num"],
                   "vol": e["vol"], "page": e["page"], "female": bool(re.match(r"أم |.* بنت ", e["name"])),
                   "sigla": [], "name": e["name"], "header": e["full"].replace("\n", " ")[:300],
                   "section": e["section"], "nazil": None,
                   "deaths": years(scan, DEATH_RE), "births": years(scan, BIRTH_RE),
                   "chars": len(e["full"]), "text": e["full"]}
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
    got = sum(len(e["full"]) for e in kept)
    print(f"{len(kept):,} records, {len(left)} answers left out, {got / total:.1%} of the text; {OUT.relative_to(REPO)}")


if __name__ == "__main__":
    main()
