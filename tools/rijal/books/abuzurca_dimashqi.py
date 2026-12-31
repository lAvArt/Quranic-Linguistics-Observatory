# -*- coding: utf-8 -*-
"""
Abu Zurʿa al-Dimashqi (d. 281), al-Tarikh: one record per report about a person — no model.

The book. About 3,000 short paragraphs, nearly all a chain and one report:
"حدثنا أبو زرعة قال: حدثنا X عن Y قال: مات واثلة بن الأسقع سنة ثلاث وثمانين".
No numbers and no lemmas; the headings name subjects ("ذكر القضاة"), not people.

How it is cut. A paragraph that opens with a word of transmission ("حدثنا",
"أخبرني", "سمعت", "قال أبو زرعة", "قلت ل…") begins a report; one that does not,
or that follows a colon, goes on with the report before it. The chain is walked
off link by link, and what is left is tried against a few fixed openings:
  death/birth   "مات X سنة …", "توفي X …"; each such clause is a record of its
                own, and two men in one clause get a record each
  question      "ما تقول في X؟", "سألت … عن X"; likewise one for each question
  topic         "X بن Y: مولى …", "أن X كان …", "أما X ف…"; "أبو X اسمه: Y"
                gives name Y and known_as أبو X
  verb          "كان X …", "رأيت X …", "ولي X …", "قدم X …"; "أنه رأى X …" too is about X
  praise        "ما رأيت أحدا أعلم من X"
  self          "عن X قال: أدركت …", "عن X: أنه كان …": the last man of the
                chain about himself
A report with no name of its own ("قتل سنة ست وثلاثين ومائة") belongs to the
person of the report right before it, and neighbouring reports about the same
person are one record.

The name is as the report gives it ("مكحول" stays "مكحول"); only the case is
set right: "أبا / أبي مسلم" -> "أبو مسلم", "مكحولا" -> "مكحول".

Left out: the life of the Prophet, hadiths and sayings (they are by a person, not
about one), talk about chains and books, events, and every report whose person
these openings do not show.

Output: .rijal-sources/derived/works/abuzurca_dimashqi.jsonl
Usage:  python -X utf8 tools/rijal/books/abuzurca_dimashqi.py [--missed FILE]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated, fold  # noqa: E402
from split_works import D, NAZIL, SRC, digits, first_words  # noqa: E402

WORK = "abuzurca_dimashqi"
FILE = "0281AbuZurcaDimashqi.Tarikh*"
OUT = D / "works" / f"{WORK}.jsonl"

# ---------------------------------------------------------------- reports
TELL = r"(?:بلغني|حدثنا|حدثني|حدثنيه|حدثناه|حدثا|حدثن|حثنا|حدقنا|حدثوا|حدثتنا|حدثتني|أخبرنا|أخبرني|أخبرنيه|أخبرناه|أنبأنا|سمعت|سمعنا)"
OPENS = re.compile(
    rf"^\W*[وف]?(?:قد\s)?(?:{TELL}|حدثت|قال أبو زرعة|قال(?: لي| لنا)? (?:محمد|ابن أبي عمر|أحمد|أبو نعيم|يحيى|عبد الرحمن بن إبراهيم)|"
    r"قال [^:.،؟]{3,40}:(?:\s[وف]?(?:حدثن|أخبرن|سمعت)|\s*$)|قيل له - يعني|أملى علي|قلت ل|سألت|(?:قال: )?وسألته عن|قلت له: ف|قرأت|رأيت|ذكرت|ناظرت|ذاكرت|ذكر)")
LIST_ITEM = re.compile(r"^و?(?:(?:أبو|أم)\s[^:]{3,110}:\s|(?:اسم|ابن)\s[^:]{3,50}:\s)")  # "وأبو عقيل التيمي - من قريش -: زهرة بن معبد،"
PAGE = re.compile(r"PageV(\d+)P(\d+)")

# ---------------------------------------------------------------- names
NOT_NAMES = set("""أبوه أبيه أخته أخوه أخيه أمه ابناه ابنته ابنه ابنها الجماعة الد القاضي النبي امرأة بعض بقي بدل بيان تمام جده جدته
جميع خاله خير رجل عمته عمه قرأ قريش كناه مات مولاته مولاه مولاها مولى أبو أبي ابن شهر أبراهيم حدير كامل غالب صالح جابر عائذ سالم
حرام بدر أسلم عمر العلماء الناس الحديث الشام الكتاب القضاء حديث حدثنا رأيت سمعت سألت قدم اليرموك الأنصار""".split()) - set("صالح جابر سالم عائذ أسلم عمر كامل غالب".split())
KNOWN = set("""الأوزاعي الشعبي الأعمش الثوري الأعرج السفاح الزهري القرظي النخعي الصنابحي الأشتر الأحوص الفريابي المهلب المسعودي غيلان
كعب شريح خيثمة وداعة مغيث عبدة ثور حريز نمير جناح القاسم هشيم أيفع كلثوم عمير كريب ثمامة بسر فضالة ربيع عمارة الأشدق الهقل الوضين المعافى
صهيب نوفل حويطب مخنف يرفأ مرثد عسعس""".split())
STOP = set("""قال قالت قالا قالوا يقول تقول يذكر يحدث أنه أنها أن إن إنه عن من في على إلى مع عند هو هي وهو كان كانت كانوا سنة سنين عام يوم
حين بعد قبل ثم حتى إذا إذ لما لم لا ما ليس قد كم ثلاث ثلاثة أربع أربعة خمس خمسة ست ستة سبع سبعة ثمان ثماني ثمانية تسع تسعة عشر عشرة
عشرين ثلاثين أربعين خمسين ستين سبعين ثمانين تسعين مائة إحدى اثنتين ثنتين اثنين أخي أختي عمي خالي أخته أخيه أخت عم عمه خال أبيه
رسول الله النبي المؤمنين هذا هذه ذلك ذاك الذي التي رحمه رحمة رضي صلى يعني قلت فقال فقلت له لي لنا بها به فيه منه وكان أو أي نا
يسأل يسمي ينسب يا شيء حديث بين كل غير بنا قتل توفي مات ولد أخبرني حدثني كنت كتب رأى روى سمع وقد أول آخر سوى مثل أنا نحن أهل معنا معه معها وعمي وأمي عليك رديفا العلماء بعض أحد""".split())
NUMBER = re.compile(r"^و?(?:ثلاث|أربع|خمس|ست|سبع|ثمان|تسع|عشر|إحدى|اثنت|ثنت|ثمانين|بضع|نيف)")
NISBA = re.compile(r"^ال[ء-ي]{2,}(?:ي|ية|ىء|ئ)$")
NOT_NISBA = set("الذي التي النبي الماضي الوالي الثاني العالي الليالي الموالي النواحي الأراضي الباقي الحواري الآتي المهاجري القضاة اللاتي التقي الشامي".split()) - {"الشامي", "الحواري"}
BYNAME = set("""الأحبار الأكبر الأصغر الأعور الأعرج الزاهد الأقطع القارئ القارىء القاري الصديق الكاتب الأعمى الأحول الطويل الأزدي السفاح المقرىء
الحاجب الأفطس الأبرش الأشدق البطين الأصم الحداد الأزرق السراج الخواص الفقير الصائغ العطار الأسود الأسدية الفاروق الناجي الأبيض
الكبرى الصغرى الصواف المكتب المعلم الأحمر الحذاء السمان الزيات القطان""".split())
PUNCT = "،.:؟؛!\"()[]-"


class Names:
    """Reads a personal name at a given place of the text."""

    def __init__(self, book: str):
        self.first = {w for w in first_words() if w not in NOT_NAMES and w not in STOP and len(w) > 2} | KNOWN
        # the book's own names: the word before "بن"
        c = Counter(re.findall(r"(?<!\S)([ء-ي]{3,})\s(?:بن|بنت|ابنة)\s", book))
        joined = {w for w in c if w[0] in "لبوف" and w[1:] in self.first}
        self.first |= {w for w, k in c.items() if k >= 2 and w not in joined and w not in STOP and w not in NOT_NAMES and w[0] not in "وف"
                       and not w.endswith("ا")}

    def ism(self, w: str) -> str | None:
        if w in self.first:
            return w
        if w.endswith("ا") and w[:-1] in self.first and len(w) > 3:
            return w[:-1]
        return None

    @staticmethod
    def tokens(text: str, at: int) -> list[tuple[str, int, bool]]:
        """(word, end, name may go on after it)"""
        out = []
        for m in re.finditer(r"\S+", text[at: at + 160]):
            raw = m.group(0)
            core = raw.strip(PUNCT)
            out.append((core, at + m.start() + raw.find(core) + len(core) if core else at + m.end(), raw.endswith(core) and bool(core)))
            if len(out) > 22:
                break
        return out

    def element(self, t, i, free: bool) -> tuple[int, str] | None:
        """One link: "أبي زكريا", "عبد الله", "واثلة". -> (tokens used, text)"""
        if i >= len(t):
            return None
        w, _, on = t[i]
        if w in ("أبو", "أبي", "أبا", "أبى", "أم", "ابن", "ابنة", "بنت"):
            if not on or i + 1 >= len(t) or t[i + 1][0] in STOP or NUMBER.match(t[i + 1][0]) or t[i + 1][0] in ("بن", "ابن"):
                if w == "أبي" and on and i + 1 < len(t) and t[i + 1][0] == "بن":
                    return 1, "أبي"  # Ubayy b. Kaʿb
                return None
            nxt = self.element(t, i + 1, True)
            return (1 + nxt[0], w + " " + nxt[1]) if nxt else None
        if w in ("عايذ", "عائذ") and on and i + 1 < len(t) and t[i + 1][0] == "الله":
            return 2, w + " الله"
        if free and w == "سنة" and on and i + 1 < len(t) and t[i + 1][0].startswith("ال"):
            return 1, w  # Abu ʿUthman b. Sanna al-Khuzaʿi
        if w == "معدي" and on and i + 1 < len(t) and t[i + 1][0] == "كرب":
            return 2, "معدي كرب"
        if w in ("عبد", "عبيد") and on and i + 1 < len(t) and (t[i + 1][0].startswith("ال") or t[i + 1][0] in ("رب", "ربه", "مناف", "شمس", "خير", "يزيد", "يغوث", "كلال", "ود", "لرحمن")):
            n = 2
            if t[i + 1][0] == "رب" and t[i + 1][2] and i + 2 < len(t) and t[i + 2][0] == "العزة":
                n = 3
            return n, " ".join(x[0] for x in t[i: i + n])
        if w == "ذي" or w == "ذو":
            return (2, w + " " + t[i + 1][0]) if on and i + 1 < len(t) else None
        if not re.fullmatch(r"[ء-ي]{2,}", w) or w in STOP or NUMBER.match(w):
            return None
        if free:
            # "كان أبي يدخل": my father, and a verb
            return None if re.match(r"ي(?!ز|ع|وس|س|حي|حم|ا|قظ|ث|خ|م)", w) and w not in self.first else (1, w)
        if w not in self.first and w[0] in "لبو" and w[1:] in self.first:  # "ليزيد بن يزيد"
            return 1, w[1:]
        name = self.ism(w)
        if name:
            return 1, name
        # an unknown word, but "بن" follows it
        if on and i + 1 < len(t) and t[i + 1][0] in ("بن", "بنت", "ابنة") and len(w) > 2:
            return 1, w
        return None

    def read(self, text: str, at: int, alone: bool = False) -> tuple[str, int, int] | None:
        """-> (name, where it ends, number of elements). `alone`: no object can
        follow, so in "أبو العباس عبد الله بن محمد" the second part is his too."""
        t = self.tokens(text, at)
        if not t:
            return None
        e = self.element(t, 0, False)
        if not e:
            return None
        i, parts, n = e[0], [e[1]], 1
        parts[0] = re.sub(r"^(?:أبا|أبي|أبى)\s", "أبو ", parts[0])
        if parts[0].split()[0] in ("أبو", "أم", "ابن"):
            n = 2  # a kunya is no lone ism
        while i < len(t) and t[i - 1][2]:
            w = t[i][0]
            if w in ("بن", "ابن", "بنت", "ابنة") and t[i][2]:
                if i + 1 < len(t) and t[i + 1][0] in ("أخت", "أخي", "عم"):
                    nx = self.element(t, i + 2, True)
                    if not nx:
                        break
                    parts += [w, t[i + 1][0], nx[1]]
                    i, n = i + 2 + nx[0], n + 1
                    continue
                nx = self.element(t, i + 1, True)
                if not nx:
                    break
                parts += [w, nx[1]]
                i, n = i + 1 + nx[0], n + 1
            elif alone and i == e[0] and parts[0].startswith("أبو ") and (nx := self.element(t, i, False)) \
                    and i + nx[0] < len(t) and t[i + nx[0] - 1][2] and t[i + nx[0]][0] == "بن":
                parts.append(nx[1])
                i, n = i + nx[0], n + 1
            elif w == "أبو":
                nx = self.element(t, i, True)
                if not nx:
                    break
                parts.append(nx[1])
                i, n = i + nx[0], n + 1
            elif (NISBA.match(w) and w not in NOT_NISBA) or w in BYNAME:
                parts.append(w)
                i, n = i + 1, n + 1
            elif w == "مولى" and len(parts) == 1 and t[i][2] and i + 1 < len(t) and not re.match(r"ل|بني$|آل$", t[i + 1][0]):
                nx = self.element(t, i + 1, True)
                if not nx:
                    break
                parts += [w, nx[1]]
                i, n = i + 1 + nx[0], n + 1
                if i < len(t) and t[i - 1][2] and t[i][0] in ("بن", "بنت"):
                    continue
                break
            else:
                break
        return re.sub(r"عبد (?:لرحمن|الحمن|الرحم)(?!\S)", "عبد الرحمن", " ".join(parts)), t[i - 1][1], n

    def several(self, text: str, at: int, alone: bool = False) -> tuple[list[tuple[str, int]], int] | None:
        """One name or "X، وY، وZ" -> ([(name, elements)], end)"""
        r = self.read(text, at, alone)
        if not r:
            return None
        got, end = [(r[0], r[2])], r[1]
        while len(got) < 14:
            m = re.match(r"\s*،?\s*و\s?(?=[ء-ي])", text[end:])
            r = self.read(text, end + m.end()) if m else None
            if not r or (r[2] == 1 and r[0].split()[0] not in self.first and not r[0].startswith("عبد ")):
                break
            got.append((r[0], r[2]))
            end = r[1]
        return got, end


# ---------------------------------------------------------------- the chain
END = r"(?=\s(?:عن|قال|قالا|قالوا|قالت|يقول|تقول|يقولان|يذكر|يحدث|يسأل|يسمي|ينسب|ينسبه|ينسبان|أنه|أنها|أنهما|أنهم|أن|إن|إنه|إنها|وسئل|سمع|،?\s?سمى)(?=[\s:])|\s*:)"
LINK = re.compile(
    rf"\W*[وف]?(?:قد\s)?(?:{TELL}|حدثت|سمع|سمعا|عن|(?:أخبر|حدث)(?:ه|هم|هما|ك)(?:ا|وا)?)\s(?:من\s|عن\s|أيضا\s)?(?P<who>(?:(?!\s-\s)[^:؟.]){{2,150}}?)(?:\s-\s[^:]{{2,60}}?\s-)?{END}")
SAYS = re.compile(rf"\W*[وف]?(?:قال|قالت|ذكر|أخبر|حدث)\s(?:لي\s|لنا\s|له\s)?(?P<who>[^:؟.،]{{2,60}}?){END}")
JOIN = re.compile(r"\s*(?::\s*)?[وف]?(قالا|قالوا|قالت|قال|يقولان|يقول|تقول|(?:يذكر|يحدث)(?=\s(?:عن|أن|أنه)\s|\s?:)|أنهما|أنهم|أنها|أنه|أن|إنها|إنه|إن)(?=[\s:])(?:\s(?:لي|لنا))?\s*:?\s*")


def chain(text: str, names: Names) -> tuple[int, str, str, int]:
    """-> (where the report itself begins, last narrator, the word that joins it, links)"""
    at, who, join, n = 0, "", "", 0
    while n < 25:
        m = LINK.match(text, at)
        if not m:
            m = SAYS.match(text, at)
            if m and not (names.read(m["who"], 0) or m["who"] in ("أبي", "لي أبي", "أصحابنا")):
                m = None
        if not m:
            break
        who, at, n, join = m["who"], m.end(), n + 1, ""
        while j := JOIN.match(text, at):
            # "قال مكحول: …" is the next link, not a joint
            if j.group(1) in ("قال", "قالت") and (s := SAYS.match(text, at)) and names.read(s["who"], 0):
                break
            if join in ("قال", "يقول", "قالت") and j.group(1) in ("قال", "قالت") and ":" not in j.group(0) and (r := names.read(text, j.end())):
                who, at, join = r[0], r[1], "قال"  # "قال: قال عمر بن عبد العزيز إذا ذهب هذا …": a saying
                break
            join, at = j.group(1), j.end()
        c = re.match(r"\s*:?\s*", text[at:])
        at += c.end()
    return at, who, join, n


# ---------------------------------------------------------------- what a report is about
B = r"(?:^|(?<=[\s،.:؟؛]))"
VITAL = re.compile(
    B + r"(?P<lead>[وف]|ثم\s)?(?:قد\s)?(?:مات|ماتت|توفي|توفيت|قتل|قتلت|استشهد|هلك|ولد|ولدت|شهدت جنازة|شهدنا جنازة|متى مات|متى توفي|قبر|نعي إلينا|صلب)\s(?:(?:بالشام|بدمشق|بالمدينة|فيها|بها|يومئذ|من بني [ء-ي ]{2,20})\s?:?\s?){0,2}(?=[ء-ي])"
    # "ومن بني مخزوم: عكرمة بن أبي جهل، وسلمة بن هشام"
    r"|" + B + r"(?P<lead2>[وف])?من (?:بني [ء-ي]+(?: [ء-ي]+)?|الأوس|الخزرج):\s(?=[ء-ي])")
ASK = re.compile(
    B + r"[وف]?(?:(?:ما|فما)\s(?:تقول|تقولون|قولك|رأيك)\sفي\s|(?:سألت|سألته|سئل|سألنا|سألوه|يسأل)(?:\s(?!عن)[ء-ي]+){0,6}?\sعن\s(?:اسم\s|نسب\s|موت\s|تاريخ موت\s)?|ما اسم\s|ما كنية\s|أين\sمات\s)(?=[ء-ي])")
SO = re.compile(r"(?:^|(?<=[:؟]\s)|(?<=\.\s))(?:قلت|فقلت|قيل)(?:\sل[ء-ي ]{1,40}?)?:\s?ف(?=[ء-ي]{3,}[^؟:]{0,60}؟)")
REIGN = re.compile(B + r"(?:[وف]|ثم\s)?(?:استخلف|بويع)\s(?=[ء-ي])")
PRAISE = re.compile(r"^[وف]?(?:ما|لم|لا)\s[^.:؟]{0,70}?(?:أحد|أحدا|رجلا|رأيت|أدركت|أفضل|أعلم|أفقه)\b")
THAN = re.compile(r"\s(?:من|مثل|على|إلا)\s(?=[ء-ي])")
NOT_HIS = re.compile(r"\s(?:ذكر|سمى|روى عنه حديث)\s")  # "أن الزهري ذكر بشير بن عبد الرحمن": it is about the other man
BEFORE = re.compile(r"(?:(?<![ء-ي])ب?ما (?:قال|أخبرني|حدثني)(?: لي)?|سمع منه)[\s:]*$")
FIRST = re.compile(r"^[وف]?(?:أول من|آخر من|أحفظ|أثبت|أعلم|أفقه)\s[^:.،؟]{3,60}:\s*(?=[ء-ي])")
MEANT = re.compile(r"(?<![ء-ي])(?<!قلت )(?<!قيل )(?<!قال )(?:منه|مثله|له|هذا|فيه|عليه|به|عنه|كان)[.،]?\s(?:-\s)?يعني:?\s(?=[ء-ي])")
VERB = re.compile(
    r"^[وف]?(?:قد\s)?(?:(?:كان|كانت|لم يكن|لم يزل|قدم علينا|قدم|قدمت|رأيت على|رأيت|رأينا|ولي|ثم ولي|خرج|دخل|جاء|جاءنا|جلس|أقام|غزا|حج|شهد|شهدت|بويع|كبر|أوصى|تزوج|"
    r"طلق|نزل|سكن|لقي|لقيت|أدرك|أدركت|عزل|ولى|أتيت|أتى|مرض|خضب|اشترى|قرأ|أسلم|أسلمت|جالست|جالسنا|صليت خلف|صلى|صليت مع|صليت وراء|صحبت|صحب|دخلت على|دخلنا على|"
    r"كنت إذا رأيت|كنت إذا لقيت|كنا عند|كنت عند|كنت مع|كنا مع|كنت أجالس|كنت آتي|كنت أجلس إلى|أتينا|انتهيت إلى|حضرت|ضعف|اسم|كنية|استخلف|سمى|يسمي|ينسب|ينسبه:|حججت مع|"
    r"غزوت مع|كأني أنظر إلى|رأيت خاتم|ولينا|أوصت|هاجر|هاجرت|أوصى إلي|بعثني|أعتق|كتب|بعث|أرسل|أمر|عهد|جعل|ختم|استقضي|استعمل|استتيب|استتب)\s)(?=[ء-ي])")
AGENT = re.compile(r"^[وف]?(?:قد\s)?(?:بعث|أرسل|ولى|أمر|استخلف|عهد|كتب|جعل|عزل|استعمل)")
TOPIC = re.compile(r"^(?:[وف]?أما\s|[وف]?(?:أن|إن)\s|[وف](?=أب|عب|اب|ال|أم\s)|[وف])?")
AFTER = re.compile(r"^\s*(?:-[^-]{2,80}-)?\s*(?:هذا\s)?(.{0,60})", re.S)
SAYING = re.compile(r"^[،:]?\s*ف?(?:رضي الله عنه[ام]*\s|رحمه الله\s|رحمة الله عليه\s)?ف?(?:قال|يقول|كان يقول|قالت|تقول|قالا|يقولان|كانا يقولان|كانت تقول)(?=[\s:])|^\s*:?\s*(?:حدثنا|أخبرنا|عن\s|أخبره|حدثه|حدثهم|أخبرهم|حدث\s|سمع)")
SELF = re.compile(
    r"^[وف]?(?:قد\s|لقد\s|إني\s)?(?:أدركت(?! ذاك| خلافة)|ولدت(?! ال)|لقيت|عتقت|قدمت|غزوت|حججت|ختنت|كنت (?:عبدا|غلاما|يوم|ابن|رجلا|صغيرا|كمل|ممن|فيمن|من|عاملا|قاضيا|على|في|أ(?!سمع|رى|جلس|عجب|نظر|ظن)|لا)|ولاني|استعملني|بعثني|أسلمت|شهدت(?! جنازة)|صحبت|عقلت|أتت علي|أتى علي|ما لي كتاب|احتلمت|"
    r"كبرت|هاجرت|بايعت|أقمت|استقضيت|وليت|قرأت على|صليت (?:خلف|مع)|رأيتني|سماني|دخلت على|سمعت من|رأيت (?=(?:النبي|رسول|أبا|عمر|عثمان|علي)))")
HE = re.compile(r"^[وف]?(?:قد\s)?(?:كان(?! أحنف)|كانت|أدرك|أدركت|رأى|رأت|شهد|حضر|صلى|دخل|قدم|كره|غزا|حج|ولي|لقي|ولد|سمع من|قرأ|خرج|خضب|لم(?! يكن يقص)|مات|بايع|كتب|أتى|وفد|سأل|جالس|صحب|ممن|أسلم|هاجر)(?=\s)")
NOBODY = re.compile(r"^(?:و|ف)?(?:أبيه|أبي|جده|أمه|عمه|أخيه|خاله|رجل|بعض|أصحابنا|شيخ|جدي|عمي|جدته|غير|من|أشياخ|أبيها|جد|أحد|عمته|أناس|ناس|قوم)\b")
AGAIN = re.compile(
    r"^[وف]?(?:قد\s)?(?:(?:قتل|مات|توفي|توفيت|ماتت|ولد|هلك)\s(?:في|سنة|قبل|بعد|و|ب|ليالي|زمن|يوم|على|أول|آخر|وهو)|(?:هو|هي)\s(?!الذي|أصح|عندي|حديث|من حسان)|اسمه|يكنى|كنيته|سنة\s|"
    r"أنه (?:قتل|مات|توفي|ولد|كان)|وكان (?:قاضيا|ثقة|رجلا|قديما|من|على|يكنى)|وهو\s(?!الذي|أصح|حديث|من حسان)|خرج غازيا|يوثقه|يضعفه|مولده|وكان مولده|أنه سنة|[وف]?هذا (?:شيخ|رجل|ثقة|من)|(?:من|رجل من) أهل|ثقة|في خلافة|في إمرة|في ولاية|وقد (?:روى|سمع|أدرك|حدث) عن)")
NAMING = re.compile(r"^\s*-\s?[^:]{2,90}:\s*(?=[ء-ي])|^\s*،?\s*(?:الذي|صاحب|مولى|يحدث عن|يروي عن|روى عن|الراوي)[^:]{2,100}:\s*(?=[ء-ي])|^،?\s*هو:\s*(?=[ء-ي])|^\s*(?:-(?P<x>[^-]{2,60})-)?\s*(?:هو\s?|اسمه\s?|واسمه\s?)?:\s*(?=[ء-ي])|^\s*(?:-(?P<y>[^-]{2,60})-)?\s*(?:اسمه|هو)\s:?\s*(?=[ء-ي])")
SHARED = {"محمد", "أحمد", "عبد الله", "عبد الرحمن", "أبي", "رجل"}


ALONE = set("عمر عثمان علي معاوية عائشة حفصة ميمونة أنس طلحة الزبير حذيفة علقمة مسروق شريح الحسن الحسين مكحول الحجاج نافع طاووس مجاهد عكرمة غيلان ضمرة".split())
NOBODY_NAMES = {"عبد", "محمد بن عبد الله بن عبد المطلب"}
MANY: set[str] = set()  # isms the book gives to four men or more; filled in main()


def good(name: str, n: int) -> bool:
    """A lone ism that could be anybody does not count as a name."""
    if name in NOBODY_NAMES or name in SHARED or re.fullmatch(r"(?:ابن|أبو) (?:أخ|أم|ابن|أب)", name):
        return False
    if n == 1 and name in MANY and name not in ALONE:
        return False
    return not re.search(r"\b(?:ال|بن|ابن|أبي|أم)$", name)


def speaker_at(body: str, low: int, at: int) -> int:
    """"…، فقال: سمعت سعيدا يقول: ولد الأوزاعي": the clause begins with the man who says it."""
    m = re.search(r"(?:^|[.،؟:\n])\s*([^.،؟:\n-]{2,60}:\s*)$", body[low:at])
    return at - len(m[1]) if m else at


def about(body: str, names: Names) -> list[dict]:
    """The people of one report: [{names, start, end, known, how}] over `body`."""
    at, who, join, links = chain(body, names)
    matn = body[at:]
    out = []

    def add(people, start, end, how, known=None):
        people = [p for p in people if good(*p)]
        if people:
            out.append({"names": [p[0] for p in people], "n": [p[1] for p in people], "start": start, "end": end, "how": how, "known": known})

    # "استخلف أبو العباس …، وبويع أبو جعفر …": a list of caliphs, a clause each
    reigns = [m for m in REIGN.finditer(body, at)]
    # clauses that repeat: deaths and births, questions
    hits, spans, more = [], [], []
    for rx, how in ((VITAL, "vital"), (ASK, "ask"), (SO, "ask")):
        for m in rx.finditer(body, at):
            if how == "vital" and m.start() > at and not (m["lead"] or m["lead2"]) and body[: m.start()].rstrip()[-1:] not in "،.:؟؛-":
                continue  # "حين قتل عثمان"
            r = names.several(body, m.end(), True)
            if r and (how != "ask" or not re.match(r"\s*(?:عن|حديث|، أو رجل عن)\s", body[r[1]:])):
                if re.search(r"قتل\s$", m.group(0)) and body[r[1]: r[1] + 1] == " " and (slain := names.read(body, r[1] + 1)) and slain[2] > 1:
                    r = [(slain[0], slain[2])], slain[1]  # "قتل الصقر بن حبيب عمير بن هانىء": the second is the dead man
                hits.append((m.start(), r[0], how))
                spans.append((m.start(), r[1]))
    # "مات شعيب سنة تسع …، وعمر بن عبد الواحد سنة مائتين": the verb is not said again
    for m in re.finditer(r"،\s(?=و[ء-ي])", body[at:]):
        k = at + m.end()
        if DEATH_RE.search(body, at, k) and not any(a <= k < b for a, b in spans) and (r := names.several(body, k + 1)) \
                and r[0][0][1] > 1 and re.match(r"\s(?:في\s)?سنة\s", body[r[1]:]):
            hits.append((k, r[0], "vital"))
            more.append((k, r[0]))
    if len(reigns) > 1 and reigns[0].start() == at:
        hits = [(m.start(), r[0][:1], "verb") for m in reigns if (r := names.several(body, m.end(), True))]
    hits = [h for h in hits if any(good(*p) for p in h[1])]
    hits.sort(key=lambda h: h[0])
    if hits:
        early = hits[0][0] <= at + 3 or hits[0][2] == "ask"
        if early:
            for k, (s, people, how) in enumerate(hits):
                add(people, 0 if k == 0 else speaker_at(body, hits[k - 1][0] + 1, s), hits[k + 1][0] if k + 1 < len(hits) else len(body), how)
            return out

    if BEFORE.search(body[:at]):
        return out
    lead = TOPIC.match(matn).end()
    if lead == 1 and (w := re.match(r"[ء-ي]+", matn)) and (w.group(0) in names.first or w.group(0)[1:] not in names.first and w.group(0)[1:3] not in ("أب", "أم", "عب", "اب", "ال")
                                                          and not re.match(r"[ء-ي]+ بن ", matn)):
        lead = 0  # the letter is his own: "فضالة", "وكيع"
    r = names.several(matn, lead, True)
    marked = join in ("أن", "إن") or bool(re.match(r"[وف]?(?:أما|أن|إن)\s", matn))
    if r is None and lead:
        lead = 0
        r = names.several(matn, 0, True)
    if r:
        people, end = r
        rest = matn[end:]
        if re.match(r"\s*:\s*[وف]?(?:مات|توفي|ولد|قتل)\s", rest) and hits:  # "بقية: مات صفوان": he tells it
            for k, (s, dead, how) in enumerate(hits):
                add(dead, 0 if k == 0 else s, hits[k + 1][0] if k + 1 < len(hits) else len(body), how)
            return out
        nm = NAMING.match(rest) if len(people) == 1 else None
        if nm:
            real = names.read(matn, end + nm.end())
            kunya = re.match(r"(?:أبو|أم|ابن)\s", people[0][0])
            if not kunya and not re.match(r"،?\s*(?:هو|اسمه)\b", rest) or re.search(r"منهم|أئمة|جماعة", nm.group(0)):
                real = None
            elif kunya and not real and (w := re.match(r"[ء-ي]{3,}(?=\s*(?:[.،\n]|$))", matn[end + nm.end():])) and w.group(0) not in STOP:
                real = (w.group(0), 0, 1)
            if real and not re.match(r"(?:أبو|ابن)\s", real[0]) and (real[2] > 1 or re.match(r"(?:أبو|أم|ابن)\s", people[0][0])):
                add([(real[0], real[2])], 0, len(body), "naming", people[0][0])
                return out
        if NOT_HIS.match(rest) or re.search(r"قال\s*$", body[:at]) and re.match(r"\s*(?:-[^-]{2,60}-|ف[ء-ي]+ت\s)", rest):
            return out  # "قال مطرف بن طريف - لا أدري سمعته منه -: ما يسرني": he speaks
        if not SAYING.match(rest) and (marked or people[0][1] >= 2 or links and re.match(r"\s*(?:-|:|ثقة|أ\S+|مولى|هذا|مات|ولد|توفي|كان|قتل|ثقة)", rest)) \
                and not re.match(r"\s*عن\s", rest):
            more = [x for x in more if x[0] > at + end] if DEATH_RE.match(rest.strip()) else []
            add(people, 0, more[0][0] if more else len(body), "topic")
            for k, (s, dead) in enumerate(more):
                add(dead, s, more[k + 1][0] if k + 1 < len(more) else len(body), "vital")
            return out
        if SAYING.match(rest):
            return out
    if PRAISE.match(matn):
        said = re.split(r"[.:؟]", matn)[0]
        for m in reversed(list(THAN.finditer(said))):
            if r := names.several(matn, m.end()):
                add(r[0], 0, len(body), "praise")
                return out
    m = FIRST.match(matn) or MEANT.search(matn[:160])
    if m and (r := names.several(matn, m.end())):
        add(r[0], 0, len(body), "praise")
        return out
    m = VERB.match(matn)
    if m and (r := names.several(matn, m.end())):
        if re.match(r"[وف]?اسم\s(?:أبي|أم)\s", matn) and (lone := re.match(r"\s*:\s*([ء-ي]{3,})\s*[.،]?\s*$", matn[r[1]:])):
            add([(lone[1], 2)], 0, len(body), "naming", r[0][0][0])  # "واسم أبي ثعلبة الخشني: جرثوم."
            return out
        if re.match(r"[وف]?(?:اسم|كنية|سمى|يسمي)\s", matn) and (nm := NAMING.match(matn[r[1]:])) and (real := names.read(matn, r[1] + nm.end())) \
                and not re.match(r"(?:أبو|ابن)\s", real[0]):
            add([(real[0], real[2])], 0, len(body), "naming", r[0][0][0])
            return out
        if re.match(r"[وف]?(?:كن[تا]|دخل|انتهيت|أتي)", matn) and re.search(r"(?:توفي|مات|قتل|فقال: قال)\s", matn[r[1]:]):
            return out  # a sitting where somebody else is spoken of
        if re.match(r"[وف]?جعل\s", matn) and matn[r[1]:].startswith(" قاضيا") and (w := r[0][0][0].split())[-1] in KNOWN and len(w) > 3:
            r[0][0] = (w[-1], 2)  # "جعل يزيد بن عبد الملك الزهري قاضيا"
        if re.match(r"[وف]?(?:قد\s)?رأيت", matn) and re.search(r"تقديم|يقدم|ينكر|يضعف|يبطل|يذهب إلى|رأيا في", matn[r[1]: r[1] + 60]):
            return out  # what a critic holds about another man
        if not SAYING.match(matn[r[1]:]) or re.match(r"[وف]?(?:رأيت|لقيت|أدركت)", matn):
            add(r[0], 0, len(body), "verb")
            return out
        return out
    # "حدثني إبراهيم بن عبد الله بن العلاء قال: ولد أبي سنة …": the father is in the son's name
    if re.match(r"[وف]?(?:مات|توفي|ولد|قتل|هلك)\sأبي\s(?!بن\s)", matn) and (son := names.read(who, 0)) \
            and (f := re.match(r"^(?:عبد )?[ء-ي]+ (?:بن|ابنة|بنت) (.+)$", son[0])):
        add([(re.sub(r"^أبي ", "أبو ", f.group(1)), son[2] - 1)], 0, len(body), "vital")
        return out
    # "حدثني عنبسة: أنه رأى مروان يصلي في جبة": it is about the man seen
    if join in ("أنه", "أنها") and (m := re.match(r"(?:رأى|رأت|لم ير)\s(?:على\s)?", matn)) and (r := names.several(matn, m.end())):
        add(r[0], 0, len(body), "verb")
        return out
    speaker = None if NOBODY.match(who) or "،" in who else names.read(who, 0)
    if join in ("أنها", "إنها") and speaker and not re.match(r"أم\s|عائشة|حفصة|أسماء|زينب|\S+ (?:بنت|ابنة)\s", speaker[0]):
        speaker = None
    if speaker and links >= 2 and speaker[2] >= 1:
        if join in ("قال", "قالت", "يقول", "تقول") and SELF.match(matn) or join in ("أنه", "أنها", "إنه", "إنها") and HE.match(matn):
            add([(speaker[0], speaker[2])], 0, len(body), "self")
            return out
    for k, (s, people, how) in enumerate(hits):
        add(people, speaker_at(body, hits[k - 1][0] + 1 if k else 0, s), hits[k + 1][0] if k + 1 < len(hits) else len(body), how)
    if not out and (AGAIN.match(matn) or join in ("أنه", "أنها") and links == 1 and HE.match(matn)):
        out.append({"names": None, "start": 0, "end": len(body), "how": "again", "known": None})
    return out


def own(said: str, rx: re.Pattern, name: str, names: Names) -> bool:
    """Is the date in this sentence his, or that of another man named after the verb?"""
    m = rx.search(said)
    r = names.read(said, m.end() + 1) if m else None
    return not r or fold(r[0].split()[0] + r[0].split()[-1]) == fold(name.split()[0] + name.split()[-1]) or fold(name).startswith(fold(r[0])) \
        or fold(r[0]).startswith(fold(name))


UNIT = r"(?:إحدى|اثنتين|ثنتين|ثلاث|أربع|خمس|ست|سبع|ثمان|تسع)"
EITHER = re.compile(rf"(سنة {UNIT})،? أو {UNIT}(?= و)")


def whole(dates: list[dict], rx: re.Pattern) -> list[dict]:
    """"سنة إحدى أو اثنتين وخمسين ومائة" is read as year 1: read it again without the "or"."""
    out = []
    for d in dates:
        if d["year"] < 10:
            again = dated([EITHER.sub(r"\1", d["said"])], rx)
            if not again or again[0]["year"] < 10:
                continue
            d = {**again[0], "said": d["said"]}
        out.append(d)
    return out


# "… سنة إحدى وستين. قال ضمرة:", "قال: ثقة، قلت:": the last words open the next report
TAIL = re.compile(r"[\s.،]*(?:[وف]?(?:قال|قلت)(?: له| [ء-ي]{3,}(?: بن [ء-ي]+)?)?:|[وف]?(?:قال|قلت)|ثم)?$")


# ---------------------------------------------------------------- the book
def reports(lines: list[str]) -> list[dict]:
    paras: list[dict] = []
    page, section = (1, 0), {}
    fresh = True
    for line in lines:
        if line.startswith("### "):
            s = re.match(r"^### (\|+)\s*(.*)$", line)
            lv = len(s.group(1))
            section = {k: v for k, v in section.items() if k < lv}
            section[lv] = clean(s.group(2)).strip(" ()")
            fresh = True
        elif line.startswith("~~") and paras and not fresh:
            paras[-1]["raw"] += " " + line[2:]
        elif line.strip():
            # PageV01P023 closes page 23, so what follows it is on 24
            paras.append({"raw": re.sub(r"^#\s?", "", line), "vol": page[0], "page": page[1] + 1,
                          "section": [section[k] for k in sorted(section)], "fresh": fresh})
            fresh = False
        for v, p in PAGE.findall(line):
            page = (int(v), int(p))
    out: list[dict] = []
    for p in paras:
        t = clean(p["raw"]).replace("%~%", "…")
        if not re.search(r"[ء-ي]", t):
            continue
        prev = out[-1]["paras"][-1] if out else ""
        listed = LIST_ITEM.match(t)
        if out and not p["fresh"] and (prev.endswith(":") and not (listed and len(out[-1]["paras"]) > 1) or not (OPENS.match(t) or listed or VITAL.match(t))):
            out[-1]["paras"].append(t)
        else:
            out.append({**p, "paras": [t]})
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--missed", help="write the reports left out to this file")
    args = ap.parse_args()
    raw = next(SRC.glob(FILE)).read_text(encoding="utf-8").split("#META#Header#End#", 1)[1]
    names = Names(clean(re.sub(r"\n~~", " ", raw)))
    fathers: dict[str, set] = {}
    for w, f in re.findall(r"(?<!\S)(عبد [ء-ي]+|[ء-ي]{3,}) بن ((?:أبي |عبد )?[ء-ي]+)", clean(re.sub(r"\n~~", " ", raw))):
        fathers.setdefault(w, set()).add(f)
    MANY.update(w for w, f in fathers.items() if len(f) >= 4)
    reps = reports(raw.splitlines())
    recs: list[dict] = []
    missed, how, total, covered = [], Counter(), 0, 0
    last: list[dict] = []  # the records of the report just before
    for u in reps:
        body = "\n".join(u["paras"])
        if re.search(r"النبي|رسول الله", u["section"][-1]) and not re.search(r"أزواج|أصحاب", u["section"][-1]):
            last = []
            continue
        total += len(body)
        found = about(body, names)
        now: list[dict] = []
        spans = []
        for f in found:
            text = body[f["start"]: f["end"]].strip(" ،\n")
            stop = "." if text.endswith(".") else ""
            while (cut := TAIL.sub("", text)) != text:
                text = cut
            text += stop
            if f["names"] is None:
                if len(last) != 1:
                    continue
                last[0]["parts"].append(text)
                now = last
                spans.append((f["start"], f["end"]))
                how["again"] += 1
                continue
            spans.append((f["start"], f["end"]))
            how[f["how"]] += 1
            for name in dict.fromkeys(f["names"]):
                if len(found) == 1 and len(f["names"]) == 1 and len(last) == 1 and fold(last[0]["name"]) == fold(name):
                    last[0]["parts"].append(text)
                    last[0]["selfs"] += [text] if f["how"] == "self" else []
                    now = last
                    continue
                if f["known"] and not f["known"].startswith("ابن ") and re.match(r"(?:أبو|أم)\s", f["known"]):
                    name += " " + f["known"]
                rec = {"name": name, "known": f["known"], "parts": [text], "how": f["how"], "selfs": [text] if f["how"] == "self" else [], **{k: u[k] for k in ("vol", "page", "section")}}
                recs.append(rec)
                now.append(rec)
        covered += sum(b - a for a, b in spans)
        last = now
        if not found or not spans:
            missed.append(body)

    seen: Counter = Counter()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in recs:
            text = "\n".join(r["parts"])
            base = f"{WORK}-v{r['vol']:02d}-p{r['page']}"
            seen[base] += 1
            nz = NAZIL.search(text[:600])
            paras = text.split("\n")
            female = bool(re.match(r"أم\s|\S+(?:\s\S+)?\s(?:بنت|ابنة)\s", r["name"]) or r["name"].split()[0] in
                          ("عائشة", "فاطمة", "حفصة", "أسماء", "زينب", "صفية", "ميمونة", "جويرية", "خديجة", "سودة", "عمرة"))
            rec = {"id": base + (f"-{seen[base]}" if seen[base] > 1 else ""), "work": WORK, "num": None, "vol": r["vol"], "page": r["page"],
                   "female": female, "sigla": [], "name": r["name"], "header": paras[0][:300], "section": r["section"],
                   "nazil": nz.group(1) if nz else None, "deaths": dated(paras, DEATH_RE)[:8], "births": dated(paras, BIRTH_RE)[:4]}
            for side, rx in (("deaths", DEATH_RE), ("births", BIRTH_RE)):
                if r["how"] != "vital":
                    rec[side] = [d for d in rec[side] if own(d["said"], rx, r["name"], names)
                                 and not (side == "deaths" and any(d["said"][:60] in clean(t) for t in r["selfs"]))]
                have = {d["year"] for d in rec[side]}
                if side == "deaths" and not have and r["how"] == "vital" and not rx.search(text) and "سنة" in text:
                    # "…، وعمر بن عبد الواحد سنة مائتين": the verb stands in the clause before
                    rec[side] = [{**d, "said": text[:160]} for d in dated(["مات " + text], rx)[:1]]
                    have = {d["year"] for d in rec[side]}
                rec[side] += [d for d in digits(paras, rx, False)[:4] if d["year"] not in have and own(d["said"], rx, r["name"], names)]
                rec[side] = whole(rec[side], rx)
            if r["known"]:
                rec["known_as"] = r["known"]
            rec["chars"], rec["text"] = len(text), text
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
    if args.missed:
        Path(args.missed).write_text("\n\n".join(missed), encoding="utf-8")
    print(f"{WORK}: {len(reps):,} reports, {len(recs):,} records, {covered / total:.1%} of the text; left out {len(missed):,} reports")
    print("  ".join(f"{k} {v}" for k, v in how.most_common()))


if __name__ == "__main__":
    main()
