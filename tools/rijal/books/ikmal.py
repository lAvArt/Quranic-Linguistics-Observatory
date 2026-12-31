# -*- coding: utf-8 -*-
"""
Split Ibn Makula's الإكمال (d. 475) into one record per man named — no model.

The book lists names that are written alike. A chapter ("باب رباح ورياح") takes
each spelling in turn: "أما رباح بفتح الراء … فهو رباح بن فلان روى عن …", then
"وفلان بن رباح …", one man after another. A record is one such man with what is
said of him; the first man under a spelling carries the spelling note as well.

How it is cut. The file has no mark for a person, only paragraphs, and half the
time several men share one. A record opens
  - at "أما / وأما X … فهو", wherever it stands;
  - at a paragraph, if it opens with a name, with "ابنه / أخوه …", or with
    "ومنهم / وقال ابن الكلبي / وفي تميم" and a name;
  - inside a paragraph at "وفلان …", if that name holds the spelling the chapter
    is about. Inside a list of teachers or students this is not enough: there
    the name must itself open with the spelling or be followed by a sentence
    of its own.
  - after a ")" that closes nothing, which volumes 2 and 3 set between two men,
    and at "وفي تميم / وقال ابن حبيب في قيس" followed by such a name.
A paragraph that opens with a verb or a verse goes on with the man before it.

Left out: the author's preface, the colophon, spellings said only to be common
("فكثير", "فجماعة"), and notes on tribes and places that name no man.

The name is the book's own words, with three helps: "وابنه حفص" and "وأخوه حفص"
take the father from the record before ("حفص بن …"), "خبية وجواد ابنا أثير" is
named "خبية بن أثير", and "فلان واسمه …" is named by what follows, with the
first word in known_as. Titles before a name (القاضي, الشيخ) are not part of it.
A second man who has neither the spelling in his name nor a paragraph of his own
may still stand in the text of the man before him. Dropped from the text: page and milestone
marks, the edition's footnote figures, verse and Quran marks.

Output: .rijal-sources/derived/works/ikmal.jsonl

Usage:
    python -X utf8 tools/rijal/books/ikmal.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated, fold  # noqa: E402
from split_works import HONOUR, NAZIL, first_words  # noqa: E402

REPO = Path(__file__).resolve().parents[3]
SRC = next((REPO / ".rijal-sources" / "openiti").glob("0475IbnMakula*"))
OUT = REPO / ".rijal-sources" / "derived" / "works" / "ikmal.jsonl"

MARKS = re.compile(r"@Q[BE]@|PageV\w+?P\d+|\bms\d+\b|[@%*]|\d+|(?<!\S)-+(?!\S)")
LINK = {"بن", "ابن", "بنت", "ابنت", "ابو", "ابي", "ام", "عبد", "عبيد", "ذو", "ذي", "ذا", "ال", "ابنه", "امه"}
KIN = {"ابنه", "ابنها", "ابنته", "ابنتها", "ابناه", "ابنهما", "اخوه", "اخوها", "اخوهما", "اخوهم", "اخواه", "اخته", "اختها", "عمه", "عمها", "عمته",
       "جده", "جدها", "جدته", "خاله", "خالته", "ابوه", "ابوها", "امه", "والده", "ولده", "مولاه", "مولاته", "زوجته", "امراته", "حفيده", "ابنتاه", "اختاه", "شيخنا"}
KIN2 = {("ابن", "ابنه"), ("ابن", "اخيه"), ("ابن", "عمه"), ("ابن", "اخته"), ("ابن", "اخيهما"), ("ابن", "ابنته"), ("بنت", "ابنه")}
WOMAN = {"ابنته", "ابنتها", "اخته", "اختها", "عمته", "جدته", "خالته", "امه", "مولاته", "زوجته", "امراته", "ابنتاه", "اختاه"}
# Words that end a name, folded.
STOP = set(fold("""روى روي يروي يروى تروي روت رويا رووا حدث حدثت حدثا حدثنا حدثني يحدث سمع سمعت سمعا سمعنا له لها لهما هو هي هم هما وهو قال قالت قاله قالا
 كان كانت كانا مات ماتت توفي توفيت قتل قتلت قتله استشهد شهد شهدت شهدا ولد ولدت قدم قدمت وفد نزل سكن ولي ولى اسلم اسلمت ادرك ادركت راى رات كتب كتبت كتبنا ذكر ذكره ذكرها ذكرهما ذكرته ذكرناه
 صاحب صاحبة شاعر شاعرة فارس من في عن على الى مع عند بعد قبل ثم او ان اذا لا ما لم ليس غير مثل كما كذا كذلك هكذا قد اخو اخوه اخت اخي والد والدة ام_ولد مولى مولاة مولي زوج زوجة امراة جد جدة عم خال ابنا ابني اخوا
 يقال ويقال وقيل قيل يعرف تعرف عرف المعروف المعروفة يلقب لقب لقبه الملقب يكنى كنيته كناه يسمى سمي سماه اسمه اسمها واسمه تقدم تقدمت ياتي نسبه ذكرهم ذكرت شيخ شيخنا احد احدى رجل امراة قاض امير كوفي بصري مدني مكي شامي مصري بغدادي واسطي
 مديني كوفية بصرية خراساني مروزي دمشقي حمصي اندلسي حجازي يماني موصلي بخاري اصبهاني نيسابوري هروي بلخي رازي جاهلي اسلامي جاهلية ثقة ضعيف كثير جماعة قبيلة بطن بطون قرية موضع خليفة كاتب وال حليف حليفة
 يعد عداده هذا هذه ذاك الذي التي الذين حيث لانه اخرج اخرجه جميعا ايضا فقال وقال اعتقت اراد حكى حكي انشد صحابي تابعي بايع بايعت هاجر هاجرت غزا كلهم وفيه مات_ يعني نسبة منسوب لست رايت لقيته انتقل نسب وجدت اخذ قرا قرات ادركته
 روايته حديثه خبره فيه بفتح بضم بكسر بالضم بالفتح بالكسر اوله اخره قديم متاخر فهو فهي هاهنا جعل ممن استعمله استخلفه تزوج تزوجها خرج دخل عاش عمر_ هرب حج وكيل قاضي مقرىء كنت سمعته كتبت لي يقول تقول اسند ارسل يرسل مرسل نا انا ثنا انبا
 حدثاه رويت يحدثان يرويان بصريان كوفيان ابناء اولاد ولده منهم منها فمن بها به وفي قتلا ماتا قائد صديق اديب فقيه محدث ملك وزير غلام قبيل مؤمن مؤذن وكيلا""").split())
STOP_PRE = re.compile(r"^(?:حدث|روي(?!م|ح|ف|ب|س|ش|د|ه)|يروي|سمع(?!ا|ي|و)|توفي)")
NOT_AL = {"الي", "الا", "الذي", "التي", "الذين", "الان", "اليه", "اليها", "اللاتي", "الاول", "الثاني", "الاكثر", "الصحيح", "المذكور", "المعروف", "المقدم", "المعروفه", "المعروفان", "الملقب", "المشهور"}
# Words about letters: they tell a spelling note from an ordinary "أما".
SPELL = re.compile(r"^(?:ا?و?ال)?(?:معجم|مهمل|مفتوح|مضموم|مكسور|ساكن|مشدد|مخفف|مقصور|ممدود|منقوط)|^و?ب(?:فتح|ضم|كسر|سكون|تشديد|تخفيف|تسكين|تقديم|اسكان|نقط|غير|زياد|لا$)|^و?(?:اوله|اولها|اخره|اخرها)$"
                   r"|^و?بال(?:الف|همز|باء?|تاء?|ثاء?|جيم|حاء?|خاء?|دال|ذال|راء?|زاي|زا|سين|شين|صاد|ضاد|طاء?|ظاء?|عين|غين|فاء?|قاف|كاف|لام|ميم|نون|هاء?|واو|ياء?|مد|قصر|ضم|فتح|كسر|تشديد|تخفيف)(?:ه)?$")
MANY = re.compile(r"^ف?(?:كثير|كثيرون|كثيره|جماعه|خلق|عده|عدد|معروف|معروفون|ظاهر|واضح|مشهور|كثر)$")
# Words after which a list of teachers or students is over.
CLOSED = set(fold("""وغيره وغيرهم وغيرهما وغيرها وغيرهن وجماعة قاله سنة وقال قال ذكره وخلق وآخرون ومائتين مائتين وثلاثمائة وثلثمائة ومائة مائة وأربعمائة
 توفي وتوفي مات ومات كان وكان قتل شهد ولي يعرف يكنى شاعر فارس صحبة قوله ذكر اسمه واسمه نظرائه ونظرائه ونظرائهم وأقرانه أقرانه وأقرانهم وطبقته طبقته وطبقتهم""").split())
# What is said of a man right after his name.
TOLD = {"شاعر", "فارس", "له", "كوفي", "بصري", "مصري", "مدني", "مكي", "بغدادي", "شامي", "مروزي", "اندلسي", "سمع", "شهد", "قتل", "كان", "ولي", "مولي", "احد", "احدي", "من", "ذكره", "عن", "حدثت", "روت"}
AMMA = {"اما", "واما", "فاما"}
GO = {"فهو", "فه", "فهي", "فهما", "فهم", "فمنهم", "فمنها"}
# A paragraph opening with one of these goes on with the man before it.
GOES_ON = set(fold("""روى روي روت يروي حدث حدثنا حدثني سمع قال قالت قالوا وقالوا وقيل ويقال قيل يقال ومن من وكان كان وكانت كانت وهو هو وهي هي وهم وهما هم ذكر ذكره وذكره وذكر وله له ولها لها وروى وروي وحدث وسمع
 وتوفي توفي ومات مات وقتل قتل واسمه اسمه ولا لا ولم لم وقد قد وذلك ذلك وكذلك كذلك وهذا هذا وهذه وانما انما وان ان انه وانه وليس فقال فقالت فلما ثم وعنه عنه عن وعن وغيره وغيرهم وغيرهما غيره قلت وقلت قاله وقاله
 وحكى حكى وفيه فيه وفيها على وعلى الى والى يا وانا انا وجدنا ومنه ومنها واول والصواب والصحيح والاول الاول والثاني الثاني فان فاذا اذا واذا ولعله لعله وعداده ولقبه لقبه وكنيته كنيته وقتله قتله واختلف وشهد شهد ونسبه نسبه وولي ولي وانشد انشد وما ما لقد ولقد فيا كما وكما او اي حتى فما فمن فهو يعني اراد
 وروايته حديثه وحديثه وجدته ووجدته وجدت ووجدت رايت ورايت وسماه وكناه وقرات ومولده مولده ومنهم وفي في وقال قالوه ومن_ وكنت كنت وكل كل وبعد بعد والله وكانا كانا وكانوا كانوا وزعم وزاد اخبرنا اخبرني وقولهم وقول وقوله ويكنى يكنى ويعرف يعرف""").split())
NOBODY = set(fold("وجماعة جماعة وجماعات وخلق خلق وغير وبنو بنو وولده وكثير وعدة وآخرون وآخرين والجماعة ومثله ونسبة نسبة وقبيلة النسبة").split())
PRON = set(fold("وهو هو وهي هي وهما وقيل قيل ويقال يقال وقال قال ومن من ولا وفي في وعن عن ثم وهذا هذا وان ان وكان كان واسمه اسمه وانه انه انما وانما").split())
VERB = {"روي", "يروي", "حدث", "ذكر", "قال", "كان", "سمع", "له", "من", "هو", "وهو", "عن"}  # never a man's name, whatever follows
SAYS = {"قال", "وقال", "فقال"}
SKEL = str.maketrans({"ت": "ٮ", "ث": "ٮ", "ب": "ٮ", "ن": "ٮ", "ي": "ٮ", "ئ": "ٮ", "ج": "ح", "خ": "ح", "ذ": "د", "ز": "ر", "ش": "س", "ض": "ص", "ظ": "ط",
                      "غ": "ع", "ق": "ڡ", "ف": "ڡ", "ك": "ك", "ؤ": "و"})


def key(w: str) -> str:
    """A word for comparison: letters only, folded."""
    k = fold(re.sub(r"[^ء-ي]", "", w))
    return "بن" if k == "ين" else k  # a misprint


def skel(k: str) -> str:
    """The word without its dots: what the names of one chapter share."""
    k = re.sub("^ال(?=...)", "", k).replace("ء", "")
    out = k.translate(SKEL)
    if k and k[-1] in "ن":  # final nun and final ya are not written alike
        out = out[:-1] + "ں"
    elif k and k[-1] == "ي":
        out = out[:-1] + "ى"
    return out


class Book:
    def __init__(self) -> None:
        raw = SRC.read_text(encoding="utf-8").split("#META#Header#End#")[1]
        raw = re.sub(r"(?<!\S)(و?[أا]ما)(?=ال[ء-ي]{3})", r"\1 ", raw)  # "وأماالغداء"
        raw = re.sub(r"(?<!\S)(و?[أا]ما)(?=[ء-ي]{3,}\s+ب(?:ضم|فتح|كسر|ال))(?!ما(?:مة|ن|كن|لي))", r"\1 ", raw)
        raw = re.sub(r"(?<!\S)(و?[أا]بو)(?=ال[ء-ي]{3})", r"\1 ", raw)  # "وأبوالعجفاء"
        self.chapters: list[dict] = []
        self.whole = 0
        pages = [(m.start(), int(m.group(1)), int(m.group(2))) for m in re.finditer(r"PageV(\d+)P(\d+)", raw)]
        pi = pos = 0
        section: dict[int, str] = {}
        cur: dict | None = None
        for line in raw.splitlines(keepends=True):
            h = re.match(r"^### (\|+)(.*)$", line)
            if h:
                lv, title = len(h.group(1)), " ".join(MARKS.sub(" ", h.group(2)).strip(" ()[]*|\n").split())
                if "EDITOR" in title or "PARATEXT" in title:
                    cur = None
                else:
                    section = {k: v for k, v in section.items() if k < lv}
                    section[lv] = title
                    up = cur
                    cur = {"section": [section[k] for k in sorted(section) if section[k]], "t": [], "page": [], "para": [], "title": title, "lv": lv}
                    # "الكنى والآباء" below a chapter goes on with its spellings
                    cur["parent"] = up if up and lv > 2 and "باب" not in title and len(self.chapters) else None
                    self.chapters.append(cur)
            elif cur is not None and line[:2] in ("# ", "~~") and cur["section"]:
                body = MARKS.sub(lambda m: " " * len(m.group(0)), line[2:])
                fresh, held = line[:2] == "# ", ""
                if fresh:  # the heading "الآباء" run into the first name under it
                    body = re.sub(r"^\s*(?:ال?كنى\s+)?و?ال[أا]ب[اآ]ء(?=\s+(?!بن\b|ابن\b)[ء-ي])", lambda m: " " * len(m.group(0)), body)
                for m in re.finditer(r"\S+", body):
                    w, at = m.group(0), pos + 2 + m.start()
                    while pi < len(pages) - 1 and pages[pi][0] < at:
                        pi += 1
                    if not key(w) and w not in "()[]" or set(w) <= set("()[]") and not cur["t"]:
                        continue
                    if not key(w):  # a bracket by itself goes with its neighbour, so that it parts no name
                        if fresh:
                            held += w + " "
                        else:
                            cur["t"][-1] += " " + w
                        continue
                    w, held = held + w, ""
                    if cur["t"] and key(cur["t"][-1]) == "و" and not fresh and key(w) and not w.startswith("و"):
                        cur["t"][-1] = cur["t"][-1].rstrip(" )") + " " + w  # "و حارثة": one word, as elsewhere
                        continue
                    cur["t"].append(w)
                    cur["page"].append(pages[pi][1:])
                    cur["para"].append(fresh)
                    fresh = False
            pos += len(line)
        # the preface stands under the first, empty heading and never opens a chapter
        self.chapters = [c for c in self.chapters if c["t"]]
        self.whole = sum(len(" ".join(c["t"])) for c in self.chapters)
        after: Counter = Counter()
        for c in self.chapters:
            c["k"] = [key(w) for w in c["t"]]
            for a, b in zip(c["k"], c["k"][1:]):
                if a in ("بن", "ابن", "ابو", "ابي"):
                    after[b] += 1
        self.names = {w for w, n in after.items() if n >= 3 and len(w) > 1} | {fold(w) for w in first_words()}
        self.names -= STOP | {"بن", "ابن"}
        self.names.add("علي")  # folded like "على", which ends a name
        self.common = {skel(w) for w, n in after.most_common(110)}


def lemmas_of(words: list[str], title: bool = False) -> set[str]:
    """The spellings among the words; in a title "باب رباح ورياح" the و only joins."""
    out = set()
    for n, w in enumerate(words):
        for v in (w[1:] if title and n > 1 and w.startswith("و") and len(w) > 3 else w,):
            if len(v) > 1 and v not in ("باب", "الباب", "بن", "ابن", "ابو", "ابي", "ام", "عبد", "عبيد", "الله", "الرحمن", "اما", "واما", "الكني", "الاباء", "الكنيه", "الي",
                                        "الاسماء", "النسبه", "مشتبه", "من", "هذا", "الحرف", "حرف", "في", "النساء", "الاب", "الالقاب", "ما", "علي", "محمد"):
                out.add(v)
    return out


class Cutter:
    def __init__(self, book: Book, ch: dict, first: set[str]) -> None:
        self.b, self.c, self.t, self.k, self.para = book, ch, ch["t"], ch["k"], ch["para"]
        self.lem = lemmas_of([key(w) for w in ch["title"].split() if key(w)], title=True)
        self.sk = {skel(x) for x in self.lem} - book.common
        self.dotted = {re.sub("^ال", "", x) for x in self.lem}
        # in volumes 2 and 3 a ")" that closes nothing stands between two men
        self.after_mark: set[int] = set()
        depth, mark = 0, False
        for i, w in enumerate(self.t):
            word = re.search("[ء-ي]", w)
            for n, x in enumerate(w):
                if word and n == word.start():
                    if mark:
                        self.after_mark.add(i)
                    mark = False
                if x == "(":
                    depth += 1
                elif x == ")":
                    mark = mark or not depth
                    depth = max(0, depth - 1)
        for i, w in enumerate(self.k):
            if w in AMMA and self.note(i):
                self.lem |= lemmas_of(self.spelled(i))
        if ch["parent"]:
            self.lem |= ch["parent"].get("lem", set())
        ch["lem"] = self.lem
        self.sk = {skel(x) for x in self.lem} - book.common
        self.dotted = {re.sub("^ال", "", x) for x in self.lem}

    def spelled(self, i: int) -> list[str]:
        out = []
        for w in self.k[i + 1: i + 5]:
            if SPELL.match(w) or w in GO or w in STOP or MANY.match(w):
                break
            out.append(w)
        return out

    def note(self, i: int) -> bool:
        """Is the "أما" at i the start of a spelling, not of a sentence?"""
        if any(self.para[x: x + 1] == [True] or x == len(self.k) for x in range(i + 1, i + 5)) and i + 1 <= len(self.k):
            return True  # "… وأما الباشاني" at the end of a paragraph
        if i + 1 < len(self.k) and self.is_lem(self.k[i + 1]):
            return True
        near = self.k[i + 1: i + 14]
        return any(SPELL.match(w) for w in near) or any(w in GO or MANY.match(w) and w.startswith("ف") for w in near)

    def is_lem(self, w: str) -> bool:
        return bool(w) and (re.sub("^ال", "", w) in self.dotted or skel(w) in self.sk)

    def strip_w(self, i: int) -> str:
        """The word at i without a joining و."""
        w = self.k[i]
        if not w.startswith("و") or len(w) < 3:
            return w
        rest = w[1:]
        if rest in ("اقع", "ليد", "اصل", "ائل", "كيع"):
            return w
        if rest in LINK:
            return rest
        if self.is_lem(w) and (not self.is_lem(rest) or rest not in self.b.names):
            return w
        if rest in self.b.names or rest in LINK or rest in KIN or self.is_lem(rest) or rest.startswith("ال"):
            return rest
        return w if w in self.b.names else rest

    def chain(self, i: int, end: int | None = None) -> int:
        """End of the name that opens at i."""
        k, n = self.k, end or len(self.k)
        j = i + 1
        first = self.strip_w(i)
        linked = first in LINK or first.startswith("ف") and first[1:] in LINK
        if first in KIN and j < n and (k[j] not in STOP or k[j] == "علي"):
            linked = k[j] in LINK
            j += 1
        while j < n and not (self.para[j] and not linked):
            w = k[j]
            if not w:  # a bracket
                j += 1
                continue
            if linked:
                if w in VERB and k[j + 1: j + 2] != ["بن"]:
                    break  # "ابن أبي وهو …", the name is missing in the print
                if k[j - 1] == "عبيد" and w != "علي" and (w in STOP or w.startswith("و") and w not in self.b.names):
                    break  # "قريع بن عبيد عداده في أهل مرو"
                linked = w in LINK
                j += 1
                continue
            if w in LINK:
                if w == "ابنه" or w == "امه" or w == "ابن" and j + 1 < n and k[j + 1] in ("اخي", "اخت", "عم", "خال", "بنت"):
                    break
                linked = True
                j += 1
                continue
            if w == "علي" and j + 1 < n and k[j + 1] in ("بن", "ابن"):
                j += 1
                continue
            if w in STOP or w in NOT_AL or STOP_PRE.match(w) and w not in self.b.names or w in KIN or w.startswith("و") and not (k[j - 1] in LINK):
                break
            if w.startswith("ال") and len(w) > 3 or w in self.b.names or self.is_lem(w) or (
                    j + 1 < n and k[j + 1] == "بن" and not self.para[j + 1] and not (w[0] in "لبف" and w[1:] in self.b.names)):
                j += 1
                continue
            break
        while j > i + 1 and k[j - 1] in LINK and not (k[j - 1] == "عبيد" and k[j - 2] == "بن"):
            j -= 1
        return j

    def namelike(self, i: int) -> bool:
        w = self.strip_w(i)
        nxt = next((x for x in self.k[i + 1: i + 3] if x), "")
        if w in KIN and w != "امه":
            return bool(nxt)
        if w in STOP and nxt not in ("بن", "ابن") or w in VERB and nxt != "بن":
            return False
        return (w in self.b.names or w in ("ابو", "ابن", "ام", "عبد", "عبيد", "ذو") or self.is_lem(w)
                or w == "امرو" or i + 2 < len(self.k) and self.k[i + 2] in ("بن", "ابن", "بنت") and nxt not in STOP and self.para[i]
                or nxt in ("بن", "بنت", "ابن", "ابو") or w.startswith("ال") and len(w) > 4 and w not in NOT_AL)

    def in_list(self, start: int, i: int) -> str:
        """Which list is open at i: "عن" teachers, "عنه" students, or none."""
        k = self.k
        for j in range(i - 1, start - 1, -1):
            w = k[j]
            if w in CLOSED:
                return ""
            if w in ("عنه", "عنها", "عنهما", "عنهم") and k[j - 1] in ("الله", "لله", "تعالي"):
                continue  # رضي الله عنه
            if w in ("عنه", "عنها", "عنهما"):
                return "عنه"
            if w in ("عن", "سمع") or w == "من" and j and k[j - 1] in ("سمع", "سمعت"):
                return "عن"
        return ""

    def opens(self, start: int, i: int) -> bool:
        """Does "وفلان" at i, inside a paragraph, start another man?"""
        k = self.k
        if i in self.after_mark and i > start:
            if k[i] in ("وفي", "وفيها", "ومنهم", "وقال", "ومن"):
                return True
            w = self.strip_w(i)
            if w in ("ابن", "بن", "بنت") or k[i] in NOBODY or k[i - 1] in LINK - {"امه", "ابنه"}:
                return False
            return self.namelike(i) and (w != k[i] or self.plain_name(i))
        if k[i] in ("وفي", "وفيها", "وقال") and i > start + 2:  # "وفي تميم قريع بن عوف"
            near = range(i + 1, min(len(k) - 1, i + (10 if k[i] == "وقال" else 7)))
            hit = next((j for j in near if self.is_lem(k[j]) and k[j + 1] == "بن" and k[j - 1] not in LINK), None)
            return hit is not None and (k[i] != "وقال" or "في" in k[i + 1: hit]) and not any(self.para[i + 1: hit + 1])
        if k[i][1:] in ("ابي", "بعدها", "بعده", "بعد", "قبلها", "قبله", "اوله", "اولها", "اخره", "اخرها", "بينهما"):
            return False
        if k[i] == "ومنهم" and i + 1 < len(k) and self.namelike(i + 1):
            return any(self.is_lem(x) for x in k[i + 1: self.chain(i + 1)])
        if i > start + 4 and not k[i].startswith("و") and (k[i] in ("ابو", "ام") and self.is_lem(k[i + 1] if i + 1 < len(k) else "") or self.is_lem(k[i]) and self.plain_name(i)):
            # the joining و is missing: "… فقد صحف أبو كبشة السلولي روى عن"
            j = self.chain(i)
            return (j - i > 2 and j + 1 < len(k) and k[i - 2] not in LINK and k[i - 1] not in STOP | LINK and not self.in_list(start, i)
                    and (k[j] in ("له", "لها", "شاعر") or k[j] in ("حدث", "روي", "يروي", "يروى") and k[j + 1] == "عن"))
        if (i > start + 4 and k[i - 1] in ("يونس", "كتبهم", "الصوري", "البخاري", "الدارقطني") and "قال" not in k[i - 4: i] and "وقال" not in k[i - 4: i]
                and self.plain_name(i) and any(re.sub("^ال", "", x) in self.dotted for x in k[i: self.chain(i)])):
            return True  # "قاله ابن يونس إبراهيم بن حبان …"
        if not k[i].startswith("و") or i == start or k[i - 1] in LINK or k[i - 1] in ("بين", "عن", "من", "مولي", "قال", "سمع") or not self.namelike(i):
            return False
        w = self.strip_w(i)
        if w == k[i]:
            return False
        j = self.chain(i)
        own = [x for x in k[i:j]]
        own[0] = w
        if w in KIN:
            own = own[1:] or [""]
        nxt = k[j] if j < len(k) and not self.para[j] else ""
        nxt2 = k[j + 1] if j + 1 < len(k) and not self.para[j + 1] else ""
        if nxt in ("يعرف", "ويعرف", "المعروف", "يلقب", "ويلقب", "تعرف") and w not in KIN and len(own) > 2 and any(
                self.is_lem(re.sub("^ب", "", x)) for x in k[j + 1: j + 4]):
            return True  # "ومحمد بن حمدويه … يعرف بالفازي"
        if nxt in ("حدث", "روي", "يروي", "يروى", "يحدث") and nxt2 == "عن" and w not in KIN and any(x in ("بن", "ابن") for x in own[1:]):
            return True  # whoever is named in a list has no "روى عن" of his own
        if not any(self.is_lem(x) for x in own):
            # no list is open, he has a father, and something is said of him
            return ((w in KIN - {"امه", "ابوه", "ولده"} or any(x in ("بن", "ابن") for x in own[1:])) and not self.in_list(start, i)
                    and (nxt in TOLD or w in KIN and "بن" in own or nxt in ("حدث", "روي", "يروي", "يروى", "يحدث") and nxt2 == "عن"))
        if nxt in ("رويا", "حدثا", "يرويان", "يحدثان", "ابنا", "ابني", "لهما", "شهدا", "بصريان", "كوفيان", "اخوان", "قتلا", "كانا", "اخوا", "سمعا"):
            return False
        lst = self.in_list(start, i)
        if lst and w not in KIN and len(own) > 1 and (lst == "عنه" or nxt in ("عن", "وكان", "كان", "وهو") or own.count("بن") > 1) and any(re.sub("^ال", "", x) in self.dotted for x in own):
            return True  # a student who bears the spelling of the chapter is the next man
        if not lst:
            return len(own) > 1 or bool(nxt)
        if w not in KIN and self.is_lem(own[0]) and (len(own) > 1 or nxt and not nxt.startswith("و")):
            return True
        if own.count("بن") + own.count("ابن") > 3:
            return True  # nobody is named so fully inside a list
        if w in KIN and lst == "عن" and nxt in ("مات", "توفي", "يكني", "كان"):
            return True
        if not nxt or nxt.startswith("و"):
            return w not in KIN and lst == "عنه" and nxt in ("وقيل", "ويقال", "واسمه", "ويكني")
        if nxt in ("روي", "حدث", "يروي", "روت", "حدثت", "تروي", "يحدث") or STOP_PRE.match(nxt):
            back = nxt2 in ("عنه", "عنها")
            return lst == "عنه" if back else True
        return nxt not in ("في", "عن", "من", "ذكره", "قاله", "قال", "ثم", "كذلك", "هكذا", "كذا", "علي", "الي", "ان", "انه", "مات", "توفي")

    def plain_list(self, i: int, e: int) -> bool:
        """A paragraph of names closed by "وغيرهم": the tail of a list cut in two."""
        ks = [w for w in self.k[i:e] if w]
        if not ks or ks[-1] not in ("وغيرهم", "وغيرهما", "وغيره", "وغيرها"):
            return False
        return not any(w in STOP - {"علي", "في"} or STOP_PRE.match(w) for w in ks)

    def pieces(self) -> list[tuple[int, int, int | None, int | None]]:
        """(start, end, where the name starts, where the search began)."""
        n = len(self.k)
        starts: list[int] = []
        cur = 0
        for i in range(n):
            if self.para[i] or self.k[i] in AMMA and self.note(i) or self.opens(cur, i):
                j = i
                if self.para[i] and i > cur and self.k[i] not in AMMA and (self.k[i - 1] in LINK or self.k[i] in ("بن", "بنت")):
                    continue  # a name broken into two paragraphs
                if self.para[i] and i > cur and self.k[cur] in AMMA and self.note(cur) and i - cur < 25 and not any(
                        w.startswith("ف") and not self.is_lem(w) or w in SAYS or w in ("هو", "وهو", "جماعه") for w in self.k[cur + 1: i]) \
                        and self.k[i] not in AMMA and not self.plain_name(i):
                    continue  # a spelling note broken into two paragraphs
                # "وأما" or "و" left at the end of the paragraph before
                while self.para[i] and j - 1 >= cur and self.k[j - 1] in AMMA | {"و"}:
                    j -= 1
                starts.append(j)
                cur = j
        starts = sorted(set(starts))
        return [(a, b) for a, b in zip(starts, starts[1:] + [n])]

    def find_name(self, a: int, b: int) -> tuple[int | None, str]:
        """Where the name in the piece a..b starts: (index, how).
        how: name | on (goes on with the man before) | out (about nobody)."""
        k = self.k
        i = a
        while i < b and (not k[i] or k[i] == "و"):
            i += 1
        if i >= b:
            return None, "on"
        head = k[i: min(b, i + 60)]
        go = next((x for x, w in enumerate(head) if w in GO and not (x and head[x - 1] in LINK)), None)
        if go is None:
            go = next((x for x, w in enumerate(head[:-1]) if x and w in ("هو", "وهو", "وهي") and head[x + 1] != "ابن" and head[x + 1][:1] != "و" and self.namelike(i + x + 1)), None)
        spelled = k[i] in AMMA and self.note(i) or go is not None and any(SPELL.match(w) for w in head[:go]) and not self.plain_name(i) \
            or not self.plain_name(i) and any(SPELL.match(w) for w in head[1:3])
        if spelled:
            many = next((x for x, w in enumerate(head) if x and (MANY.match(w) and (w.startswith("ف") or head[x - 1] in GO or go is None and x < 14) or w == "فغير")), None)
            if many is not None and (go is None or many <= go + 1):
                go = None
                return self.among(i + many, b)
            if go is not None:
                return self.settle(i + go + 1, b)
            for x, w in enumerate(head):  # "وأما الأمين فمحمد بن هارون", "فميسون بنت بحدل"
                if x and w.startswith("ف") and (w[1:] in self.b.names or w[1:] in ("ابو", "عبد", "ام") or self.is_lem(w[1:])) and not (self.is_lem(w) and not self.plain_name(i + x)):
                    return i + x, "name"
                if x and head[x - 1] not in LINK and w in ("فبطن", "فبنو", "فقبيله", "فمنسوب", "فنسبه", "فهم"):
                    return self.among(i + x, b)
            says = next((x for x, w in enumerate(head) if w in SAYS), None)
            if says is not None:
                r = self.said(i + says, b)
                if r[1] == "name":
                    return r
                for j in range(i + says + 2, b - 1):  # "فقال سيف … سهم بن المسافر بن هزمة"
                    if self.plain_name(j) and k[j - 1] not in LINK and any(self.is_lem(x) for x in k[j: self.chain(j, b)]):
                        return j, "name"
                return None, "out"
            r = self.lemma_name(i + 1 + len(self.spelled(i)), b)
            if r[1] == "name":
                return r
            last = max((x for x, w in enumerate(head[:40]) if SPELL.match(w)), default=0)
            for j in range(i + last + 1, min(b, i + last + 6)):  # the note runs straight into the name
                if last and self.plain_name(j) and k[j - 1] not in LINK:
                    return j, "name"
            return None, "out"
        if k[i] in AMMA:
            return (i + 1, "name") if i + 1 < b and self.namelike(i + 1) else (None, "on")
        if k[i] in ("والد", "والده") and not self.is_lem(k[i]):
            return None, "on"  # "تركة … / والد قابوس بن تركة"
        if k[i] in ("ومنهم", "منهم", "فمنهم"):
            return self.settle(i + 1, b)
        if k[i] in SAYS:
            return self.said(i, b)
        if k[i] in ("ومن", "من") and i + 2 < b and k[i + 1] in ("ولده", "ولدها") and self.namelike(i + 2):
            return i + 2, "name"
        if k[i] in ("ومن", "من") and i + 1 < b and re.match(r"^(?:ولد|بني|اولاد|نسل|ولدها|موالي|رهط)", k[i + 1]):
            r = self.lemma_name(i + 2, b)
            return r if r[1] == "name" else (None, "on")
        if k[i] in ("وفي", "في", "وفيها", "فيها", "وفيهم"):
            r = self.lemma_name(i + 1, b)
            return r if r[1] == "name" else (None, "on")
        if k[i] in NOBODY and not self.plain_name(i):
            return self.among(i, b)
        w, nxt = self.strip_w(i), next((x for x in k[i + 1: min(b, i + 3)] if x), "")
        if nxt in ("وهو", "واسمه") and k[i] not in GOES_ON | STOP and i + 2 < b and self.plain_name(i + 2):
            return i, "name"  # "ومهوش وهو ربيعة بن حوط"
        if w not in LINK | KIN and nxt in ("جماعه", "كثير", "كثيرون", "خلق", "عده"):
            return self.among(i + 1, b)  # "وشبيل جماعة"
        if k[i] in GOES_ON and (k[i] in PRON or not self.plain_name(i)) or not self.namelike(i):
            return None, "on"
        if w not in LINK | KIN and (nxt in ("امه", "امها", "التي", "الذي", "في", "عندي", "اصح", "هذا") or not nxt) and not any(k[m] in ("وهو", "هو") and self.plain_name(m + 1) for m in range(i + 1, min(b - 1, i + 12))):
            return None, "on"  # "والسلكة أمه", "والقرية التي نسب إليها"
        if w not in KIN and self.plain_list(i, b):
            return None, "on"
        return self.settle(i, b)

    def plain_name(self, i: int) -> bool:
        return self.namelike(i) and next((x for x in self.k[i + 1: i + 3] if x), "") in ("بن", "ابن", "بنت")

    def settle(self, i: int, b: int) -> tuple[int | None, str]:
        """A name is expected at i; a tribe or a place gives way to "منهم"."""
        k = self.k
        while i < b and not k[i]:
            i += 1
        if i >= b:
            return None, "out"
        if MANY.match(k[i]) or re.match("(?:ال)?منسوب", k[i]) or k[i] in ("بطن", "قبيله", "قريه", "موضع", "بلد", "نسبه", "منسوب", "جماعه", "ما", "من", "الذي", "مدينه", "ينسب", "اسم", "لقب", "في", "بنو"):
            if k[i] in ("لقب", "من", "في", "اسم"):
                r = self.lemma_name(i + 1, b)
                if r[1] == "name":
                    return r
                if k[i] in ("لقب", "اسم") and i + 1 < b and self.namelike(i + 1):
                    return i + 1, "name"
            return self.among(i, b)
        j = self.chain(i, b)
        if j - i == 1 and j < b and k[j] in ("بطن", "قبيله", "قريه", "موضع", "بطون", "في", "من", "جد", "بلد"):
            r = self.among(j, b)
            return r if r[1] == "name" else (None, "out") if k[j] not in ("من", "في", "جد") else (i, "name")
        if k[i] in STOP and not self.is_lem(k[i]) and k[i + 1: i + 2] not in (["بن"], ["ابن"]):
            r = self.lemma_name(i, b)
            if r[1] == "name":
                return r
            if self.k[i] in GO:  # "فهو فهو"
                return self.settle(i + 1, b)
            # "فهو شاعر محدث … واسمه أبو عبد الله الحسين"
            for m in range(i, min(b - 2, i + 40)):
                if k[m] in ("واسمه", "اسمه"):
                    m += k[m + 1] == "هو"
                    if self.namelike(m + 1):
                        return m + 1, "name"
            # else he is known by the spelling alone: "أما اليعقوبي … فهو شاعر"
            for m in range(i - 1, max(i - 45, -1), -1):
                if k[m] in AMMA:
                    return (m + 1, "name") if self.spelled(m) else (None, "out")
            return None, "out"
        return i, "name"

    def among(self, i: int, b: int) -> tuple[int | None, str]:
        """ "… جماعة منهم فلان" """
        for j in range(i, b - 1):
            if self.k[j] in ("منهم", "فمنهم", "ومنهم") and self.namelike(j + 1) and self.k[j + 1] not in NOBODY and not self.k[j + 1].startswith("من"):
                return j + 1, "name"
        for j in range(i, b):  # "فهو نسبة إلى قرية … فهو أبو القاسم"
            if self.k[j] == "فهو" and j + 1 < b and self.namelike(j + 1):
                return j + 1, "name"
        if i + 2 < b and self.k[i] == "فكثير" and (self.k[i + 1] == "ابو" or self.plain_name(i + 1)):
            return i + 1, "name"
        return None, "out"

    def said(self, i: int, b: int) -> tuple[int | None, str]:
        """ "وقال ابن الكلبي في تميم الفزع بن عبد الله": the man, not the authority."""
        r = self.lemma_name(i + 1, b, 26)
        return r if r[1] == "name" else (None, "on")

    def lemma_name(self, i: int, b: int, far: int = 40) -> tuple[int | None, str]:
        """The first name that opens with the spelling and has a father."""
        k = self.k
        for j in range(i, min(b, i + far)):
            if j and k[j - 1] in LINK - {"ابو", "ام"}:
                continue
            w = self.strip_w(j)
            if self.is_lem(w) and j + 1 < b and k[j + 1] in ("بن", "ابن", "بنت"):
                return (j - 1 if k[j - 1] in ("ابو", "ام") and j > i else j), "name"
        return None, "out"

    def show(self, a: int, b: int) -> str:
        s = " ".join(self.t[a:b])
        for o, c in ("()", "[]"):
            if s.count(o) != s.count(c) or s.find(c) < s.find(o):
                s = s.replace(o, " ").replace(c, " ")
        s = re.sub(r"\(\s*\)|\[\s*\]", " ", s)
        return clean(s)

    def name_at(self, i: int, b: int, before: str) -> tuple[str, str | None, bool]:
        """name, known_as, female"""
        k = self.k
        kin = None
        w = self.strip_w(i)
        cut_w = w != k[i]
        if w in KIN:
            kin, i, cut_w = w, i + 1, False
        elif i + 1 < b and (w, k[i + 1]) in KIN2:
            kin, i, cut_w = "x", i + 2, False
        while i < b and not k[i]:
            i += 1
        if i >= b:
            return "", None, False
        if k[i].startswith("ف") and k[i - 1] not in GO and (k[i][1:] in self.b.names | {"ابو", "عبد", "ام"} or self.is_lem(k[i][1:])) and k[i] not in self.b.names and not self.is_lem(k[i]):
            cut_w = True  # "فمحمد بن هارون"
        j = self.chain(i, b)

        def words(x: int, y: int, drop: bool) -> str:
            s = " ".join("بن" if w == "ين" else re.sub(r"[^ء-ي ]", "", w) for w in self.t[x:y])
            s = " ".join(s.split())
            return re.sub(r"^و (?=[ء-ي])", "و", s[1:].strip() if drop else s)

        name, known = words(i, j, cut_w), None
        # "الأبيرق واسمه الحارث بن عمرو"
        if j - i <= 2 and " بن " not in f" {name} " and " ابن " not in f" {name} ":
            m = j
            if m < b and k[m] in ("واسمه", "اسمه", "واسمها", "اسمها", "وهو", "هو", "وهي", "هي"):
                if m + 1 < b and self.namelike(m + 1) and k[m + 1] not in STOP | KIN | {"ابن"} and not k[m + 1].startswith("ال"):
                    e = self.chain(m + 1, b)
                    if e - m > 2:
                        known, name = name, words(m + 1, e, False)
        if known is None and len(name.split()) <= 2 and " بن" not in name:
            for m in range(j, min(b - 2, j + 60)):
                # "ومغيث عن سلمان … وهو مغيث بن خالد"
                if k[m] in ("وهو", "هو", "واسمه") and k[m + 1] == key(name) and k[m + 2] in ("بن", "ابن"):
                    name = words(m + 1, self.chain(m + 1, b), False)
                    break
                # "خبية وجواد ابنا أثير بن جواد"
                if k[m] in ("ابنا", "ابني", "ابنتا") and m <= j + 6 and k[j].startswith("و") and not any(w in STOP - {"ابنا", "ابني"} for w in k[j:m]):
                    name += (" بنت " if k[m] == "ابنتا" else " بن ") + words(m + 1, self.chain(m + 1, b), False)
                    break
        short = HONOUR.sub("", name)
        name = short if len(short) > 3 and not re.match(r"(?:بن|ابن|بنت)\s", short) else name
        parts = fold(name).split()
        if kin in ("ابنه", "ابنته", "ابناه", "اخوه", "اخته", "اخواه") and len(parts) == 1 and before:
            tail = before if kin.startswith("ابن") else (re.split(r"\s(?:بن|ابن)\s", before, maxsplit=1) + [""])[1]
            if tail:
                name += (" بنت " if kin in WOMAN else " بن ") + tail
                parts = fold(name).split()
        female = kin in WOMAN or "بنت" in parts[1:3] or parts[:1] == ["ام"] or bool(i and k[i - 1] == "فهي")
        return name, known, female


def dates(text: str) -> tuple[list[dict], list[dict]]:
    """The book has no full stops: read each "مات" and "ولد" by itself."""
    out = []
    for rx in (DEATH_RE, BIRTH_RE):
        at = [m.start() for m in rx.finditer(text) if m.start() == 0 or text[m.start() - 1] in " و"]
        got: list[dict] = []
        for a, z in zip(at, at[1:] + [len(text)]):
            got += [d for d in dated([text[a:z]], rx) if d["year"] not in {g["year"] for g in got}]
        out.append(got)
    return out[0][:8], out[1][:4]


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    first = first_words()
    book = Book()
    out: list[dict] = []
    seen: Counter = Counter()
    left: list[str] = []
    for ch in book.chapters:
        c = Cutter(book, ch, first)
        cur: dict | None = None
        for a, b in c.pieces():
            i, how = c.find_name(a, b)
            if how == "name":
                name, known, female = c.name_at(i, b, cur["name"] if cur else "")
                if len(re.sub(r"[^ء-ي]", "", name)) < 2:
                    how = "on"
                elif cur and c.k[c.chain(i, b): c.chain(i, b) + 2][:1] in (["هذا"], ["هذه"]) and fold(cur["name"]).startswith(fold(name)):
                    how = "on"  # "وأبو نصير هذا مجهول"
                elif fold(name) in LINK:  # "فهو أبو" and the line breaks off
                    how = "out"
            if how == "on":
                if cur is None:
                    left.append(c.show(a, b))
                else:
                    cur["parts"].append(c.show(a, b))
                continue
            if how == "out":
                left.append(c.show(a, b))
                cur = None
                continue
            vol, page = ch["page"][a]
            cur = {"id": "", "work": "ikmal", "num": None, "vol": vol, "page": page, "female": female, "sigla": [], "name": name,
                   "header": c.show(i, b)[:300], "section": ch["section"], "nazil": None, "parts": [c.show(a, b)]}
            if known:
                cur["known_as"] = known
            out.append(cur)
    for r in out:
        text = "\n".join(p for p in r.pop("parts") if p)
        known = r.pop("known_as", None)
        nz = NAZIL.search(text[:600])
        r["nazil"] = nz.group(1) if nz else None
        r["deaths"], r["births"] = dates(text)
        if known:
            r["known_as"] = known
        r["chars"], r["text"] = len(text), text
        base = f"ikmal-v{r['vol']:02d}-p{r['page']}"
        seen[base] += 1
        r["id"] = base + (f"-{seen[base]}" if seen[base] > 1 else "")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in out:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    chars, lost = sum(r["chars"] for r in out), sum(map(len, left))
    print(f"ikmal {len(out):,} records  {chars:,} characters, {chars / (chars + lost):.1%} of the chapters' text; {len(left):,} pieces left out")
    print("  deaths", sum(bool(r["deaths"]) for r in out), " births", sum(bool(r["births"]) for r in out), " women", sum(r["female"] for r in out),
          " one-word names", sum(" " not in r["name"] for r in out))
    if "--left" in sys.argv:
        print("\n".join(left))


if __name__ == "__main__":
    main()
