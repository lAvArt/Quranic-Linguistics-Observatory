# -*- coding: utf-8 -*-
"""
Ibn Shahin (d. 385), تاريخ أسماء الثقات: the reliable narrators, by letter,
with the verdict of Ibn Maʿin, Ahmad b. Hanbal, ʿUthman b. Abi Shayba and others.
No model.

Cut: the edition's numbers (1-1660) stand on the "### $" lines, one person to a
number. What has no mark is the name: it may open the entry, or follow a chain
("نا فلان نا فلان قال سمعت يحيى يقول …"), a speaker ("قال بن معين …"), a
question ("سئل عن …") or a kunya ("أبو الوداك جبر بن نوف"). The book is ordered by
the letter of the given name, so `candidates` weighs every name that opens with
the letter of the chapter: against it that it is a link of the chain or the critic
who speaks, for it that the entry opens with it, that a verdict follows, that the
neighbours share it. `pick` takes the best, `span` reads the name to its end.

A number that covers several people ("677 - 678") gives one record for each,
with the same text; `known_as` holds the kunya where the name comes after "اسمه".
Some fifty names no rule can read (a misprint, a dropped word, a name given only
inside a remark) are listed in NAMES; the text is never touched.
Left out: the preface, the headings, and the closing pages (1644 on), which are
sayings about hadith and not entries (save those in CLOSING, which are about one
person), and the two numbers in DROP.

Output: .rijal-sources/derived/works/ibnshahin.jsonl

Usage:
    python -X utf8 tools/rijal/books/ibnshahin.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated, fold, paragraphs  # noqa: E402
from split_works import D, NAZIL, SRC, digits, first_words  # noqa: E402

WORK = "ibnshahin"
OUT = D / "works" / f"{WORK}.jsonl"
ENTRY = re.compile(r"^### \$ (\d+(?:\s*-\s*\d+|\s+\d+)*)\s+(.*)$")
LETTER = {"الالف": "ا", "الباء": "ب", "التاء": "ت", "الثاء": "ث", "الجيم": "ج", "الحاء": "ح", "الخاء": "خ", "الدال": "د",
          "الذال": "ذ", "الراء": "ر", "الزاي": "ز", "السين": "س", "الشين": "ش", "الصاد": "ص", "الضاد": "ض", "الطاء": "ط",
          "العين": "ع", "الغين": "غ", "الفاء": "ف", "القاف": "ق", "الكاف": "ك", "اللام": "ل", "الميم": "م", "النون": "ن",
          "الواو": "و", "الهاء": "ه", "الياء": "ي"}
CLOSING: dict[int, str] = {
    1647: "سمرة", 1648: "سمرة", 1649: "عقبة بن نافع القرشي", 1651: "يحيى بن معين", 1652: "يحيى بن معين",
    1657: "يحيى بن عبد الحميد الحماني",
}
LAST = 1643
GROUPS: dict[int, list[str]] = {
    677: ["عبد الله بن شريك", "عبد الله بن جبر"],
    834: ["عبيد الله بن عمر بن حفص بن عاصم بن عمر بن الخطاب", "عبد الله بن عمر بن حفص بن عاصم بن عمر بن الخطاب",
          "عاصم بن عمر بن حفص بن عاصم بن عمر بن الخطاب", "أبو بكر بن عمر بن حفص بن عاصم بن عمر بن الخطاب"],
    885: ["عمارة بن زاذان", "عمارة بن مهران"],
    934: ["عبد العزيز بن أبي حازم", "عبد العزيز الدراوردي"],
    1010: ["عباد بن كثير", "عباد بن كثير المكي"],
    1012: ["عباد بن العوام", "عباد بن عباد"],
    1202: ["محمد بن ثابت", "محمد بن ثابت البناني"],
}
# Names the rules cannot read: the print has a misspelt or a dropped word, the
# name is glued to a preposition, or only a nickname is given.
NAMES: dict[int, str] = {
    28: "أيوب بن عائذ الطائي",  # printed "سفيان بن عائذ", under "من اسمه أيوب"
    109: "أمية بن شبل",  # printed "أمية شبل"
    120: "بشير بن عقبة أبو عقيل الدورقي",  # printed "إن عقبة"
    132: "بكر بن عمرو أبو الصديق الناجي",  # printed "ربن"
    247: "حماد بن زيد",  # "فعليه بحماد بن زيد"
    308: "الحضرمي",
    310: "الحر بن صياح",
    349: "دراج أبو السمح",  # printed "أو السمح"
    495: "سفيان الثوري",
    496: "سفيان بن عيينة",
    590: "صبيح أبو المليح",
    616: "بن عون",
    640: "عبد الله بن شوذب",  # "بن شوذب … واسمه عبد الله"
    667: "أبو نصر",
    713: "عمر بن نبهان",  # printed "عمربن بن"
    774: "المسعودي",
    821: "الأوزاعي",
    849: "عمرو بن دينار",  # "بعمرو بن دينار"
    872: "عامر بن عبد الله بن الزبير",  # printed "الزبي"
    898: "بن جريج",
    916: "عبد الحميد بن أبي العشرين",
    980: "عبد الكريم البصري",  # "والآخر … يعني البصري", after عبد الكريم الجزري
    985: "عبد الصمد بن حبيب",  # "ليس بعبد الصمد بن حبيب بأس"
    1092: "عبد الرزاق",  # printed "الرازاق"
    1191: "بن شهاب",
    1243: "أبو عون عبيد الله",
    1244: "محمد بن يزيد",
    1273: "أبو معاوية",
    1388: "أبو فروة الجهني الكوفي مسلم بن سالم",  # printed "أو فروة", "فسلم"
    1391: "مسلم الحنفي",  # printed "وسمل"
    1428: "مخلد بن حسين",
    1459: "أبو شيبة مورع",
    1462: "أبو خلدة خالد",
    1464: "المعافى بن عمران",
    1466: "أبو القاسم بن منيع",
    1467: "يحيى بن محمد بن صاعد بن كاتب",
    1468: "عبد الله بن سليمان بن الأشعث",
    1493: "أبو حازم نبتل",
    1506: "ورقاء بن عمر أبو بشر",
    1511: "وائل",
    1540: "أبو العجفاء هرم",
    1564: "يزيد بن زريع",
}
# 333 is the first words of the chain of 334, 1362 a remark on a hadith.
DROP = {333, 1362}

# Everything from here on works on folded words (ا for أإآ, ي for ى, ه for ة).
CHAIN = {"نا", "ثنا", "انا", "حدثنا", "حدثني", "حدثناه", "اخبرنا", "اخبرني", "ثني", "انبا", "حدثت", "قالا"}
SAID = {"قال", "وقال", "فقال", "سمعت", "وسمعت", "سال", "سالت", "وسالت", "قلت", "ذكر", "قاله", "روايه", "وعن", "يقول", "قيل", "وقيل", "قولا", "ابنه", "لي",
        "قلنا", "ووثقه", "وثقه", "عند", "وكان", "كان"}
CRITIC = [c.split() for c in (
    "يحيي بن سعيد القطان|يحيي بن سعيد|يحيي القطان|يحيي بن معين|يحيي بن معيد|يحيي|بن معين|ابن معين|احمد بن حنبل|احمد بن صالح المصري|"
    "احمد بن صالح|ابو عبد الله احمد بن حنبل|ابو عبد الله|احمد|عثمان بن ابي شيبه|عثمان|علي بن المديني|بن المديني|علي|بن عثمان بن ابي شيبه|"
    "بن ابي شيبه|بن ابي خيثمه|محمد بن عبد الله بن عمار الموصلي|محمد بن عبد الله بن عمار|بن عمار الموصلي|بن عمار|محمد بن عبد الله بن نمير|"
    "بن نمير|عبد الله بن احمد بن حنبل|عبد الله بن احمد|عبد الله|عبد الرحمن بن مهدي|بن مهدي|سفيان بن عيينه|سفيان الثوري|سفيان|بن عيينه|"
    "بن المبارك|شعبه|وكيع|ابو نعيم|ابو داود|ابي|عباس بن محمد|عباس|العباس بن محمد|العباس|ابو مسهر|يزيد بن هارون|بن شاهين|حماد بن زيد|"
    "مالك بن انس|مالك|الاوزاعي|محمد بن سعد|عبد الرحمن|محمد بن عوف|حماد|اسحاق الكوسج|اسحاق|عبد الرزاق").split("|")]
CRITIC.sort(key=len, reverse=True)
ASKED = re.compile(r"(?:سئل|سالت|سالته|ساله|سالوه|سال|قلت|قال|وعن|رايه|رايك|يعني|رايت)")
VERDICT = {"ثقه", "ثقتان", "ثبت", "ليس", "صالح", "شيخ", "صدوق", "لا", "لم", "ما", "وكان", "كان", "بصري", "كوفي", "مكي", "مدني", "مديني", "شامي",
           "واسطي", "خراساني", "يروي", "روي", "الذي", "رجل", "حدث", "يحدث", "فقال", "من", "قاله", "قال", "مصري", "هو", "وهو", "ارجو", "اثبت",
           "صحيح", "مامون", "وثقه", "شيعي", "يماني", "رازي", "اوثق"}
NOT_ISM = {"مولي", "وروي", "عن", "عنه", "عندنا", "عند", "عندي", "عليه", "علينا", "علم", "علي", "عنده", "عنها", "ليس", "له", "لا", "لم", "لي", "من", "ما", "مثل", "مره",
           "مات", "منه", "كان", "كوفي", "قال", "قيل", "قلت", "في", "فيه", "فقال", "هو", "هذا", "هكذا", "وهو", "وكان", "وقال", "وقد", "وليس", "وفي",
           "يحدث", "يقول", "يروي", "يقال", "شيخ", "شيء", "سئل", "سالت", "سمع", "سمعت", "روي", "رجل", "رايت", "رواه", "روايه", "ثقه", "ثبت", "ثنا",
           "حدث", "حدثنا", "حدثني", "حديث", "حديثه", "حين", "حتي", "بصري", "به", "بن", "ابن", "ابي", "ابو", "ابا", "اخو", "اخا", "اخي", "اخري",
           "انا", "انه", "ان", "او", "اي", "الي", "الا", "الذي", "اسمه", "اثبت", "احب", "احد", "احدا", "ارجو", "اري", "اصحاب", "اهل", "نا", "صدوق",
           "صالح الحديث", "قد", "قاله", "كنا", "كنت", "كل", "كلهم", "مكي", "مدني", "مديني", "نزل", "ولم", "ولا", "وما", "واما", "ومن", "وله",
           "ويروي", "وعن", "وانا", "ياتي", "يعني", "يا", "يوم", "جميعا", "جدا", "بلي", "بعض", "باس", "بعد", "بلغني", "تكلم", "ثم", "الحديث", "الناس"}
KUN = {"ابو", "ابي", "ابا", "ام"}
LAQAB_NO = {"الذي", "التي", "الذين", "الحديث", "الناس", "الا", "الي", "الثقه", "الثقات", "الان", "البصره", "الكوفه", "المدينه", "الشام", "الله", "الف",
            "اليوم", "البصريون", "الكوفه", "الرجل", "الشيخ", "القدماء", "الخير", "الزاهد", "الحنطه", "الذهب"}


def name_part(w: list[str], i: int) -> int:
    """Length of one given name at i: عبد الله, أبي بكر, عبد ربه, or one word."""
    if i >= len(w):
        return 0
    if w[i] in ("عبد", "عبيد", "هبه", "ذو", "ذي", "تيم", "خير") and i + 1 < len(w) and (w[i + 1].startswith("ال") or w[i + 1] in ("ربه", "خير")) \
            and w[i + 1] not in ("الذي", "الا"):
        return 2
    if w[i] in KUN and i + 1 < len(w):
        return 1 + max(1, name_part(w, i + 1))
    return 1


def span(w: list[str], i: int) -> int:
    """End of the name that starts at word i."""
    j = i + name_part(w, i)
    while j < len(w):
        x = w[j]
        if x in ("بن", "ابن", "بنت") and j + 1 < len(w):
            if w[j + 1] in ("اخي", "اخت", "عم", "بنت", "ابنه"):  # بن أخت سفيان الثوري
                k = j + 2
                if k < len(w) and w[k] not in VERDICT:
                    j = k + name_part(w, k)
                    continue
                break
            if w[j + 1] in ("من", "ثقه"):
                break
            j += 1 + name_part(w, j + 1)
        elif j + 1 < len(w) and (x == "ابو" or x == "ابي" and w[j + 1] not in NOT_ISM):
            j += name_part(w, j)
        elif x == "مولي" and j + 1 < len(w):
            j += 1
            if w[j] in ("بني", "لال", "ال", "لبني"):
                j += 1
            j += 1 + name_part(w, j + 1) if w[j] == "بن" else name_part(w, j)
        elif x.startswith("ال") and len(x) > 3 and x not in LAQAB_NO:
            j += 1
        elif x == "يعني" and j + 1 < len(w) and (w[j + 1] == "بن" or w[j + 1].startswith("ال") and w[j + 1] not in LAQAB_NO):
            j += 1
        elif x in ("اخو", "بياع") and j + 1 < len(w) and j - i == 1:
            j = span(w, j + 1)
        elif x == "صاحب" and j + 1 < len(w) and w[j + 1].startswith("ال") and w[j + 1] not in LAQAB_NO:
            j += 2
        else:
            break
    return j


def critic_at(w: list[str], i: int) -> int:
    for c in CRITIC:
        if w[i:i + len(c)] == c:
            return len(c)
    return 0


def ism(word: str) -> str:
    return word[2:] if word.startswith("ال") and len(word) > 4 else word


def candidates(w: list[str], letter: str, isms: set[str], near: Counter, title: str) -> list[tuple[float, int, str]]:
    """Every place where a name with the chapter's letter opens, with how much
    speaks for its being the person of the entry."""
    out = []
    for i, raw in enumerate(w):
        x, joined = raw, False
        if x.startswith("وال") or not (ism(x)[:1] == letter and (x in isms or ism(x) in isms)) and x[:1] in "وف" and len(x) > 3:
            x, joined = x[1:], True
        g = ism(x)
        if g[:1] != letter or x in NOT_ISM and not (x == "علي" and i + 1 < len(w) and (i == 0 or w[i + 1] == "بن")):
            continue
        nxt = w[i + 1] if i + 1 < len(w) else ""
        if not (x in isms or g in isms or nxt == "بن" and x not in LAQAB_NO):
            continue
        prev = w[i - 1] if i else ""
        if prev in ("بن", "ابن", "ابي", "ابو", "ابا", "بنت", "عبد", "ام", "اخي", "اخو", "اخا", "اخت", "مولي", "بني", "ال", "عم", "والد"):
            continue
        v = [x] + w[i + 1:]
        end = i + span(v, 0)
        after = w[end] if end < len(w) else ""
        s = -0.05 * min(i, 60)
        if i == 0:
            s += 5
        if title and g == title:
            s += 6
        s += min(3, near[g])
        if after in VERDICT:
            s += 2
        if prev in ("اسمه", "واسمه", "اسم"):
            s += 6
        if prev in CHAIN:
            s += -6 + (9 if after in ("وكان", "الثقه") else 0)
        if prev in ("عن", "في", "علي", "من", "مثل", "وذكر"):
            s += 3 if any(ASKED.fullmatch(z.lstrip("و")) or z in ("ساله", "سئل", "وسئل") for z in w[max(0, i - 9): i - 1]) else 0
        c = critic_at(v, 0)
        if c >= end - i and (prev in SAID | CHAIN | {"عن", "رواية", "روايه", "فيه"} or i == 0 and after not in VERDICT):
            s -= 7
            if prev in ("قاله", "عن") or c > 1:
                s -= 2
        if prev in ("قاله", "وثقه", "ووثقه", "وثقة", "عنه", "روايه"):
            s -= 6
        if end - i > 1:
            s += 1
        out.append((s, i, g))
    return out


def lead_in(w: list[str]) -> int:
    """Words before the name when nothing with the right letter was found."""
    i = 0
    while i < len(w):
        if w[i].lstrip("وف") in ("قال", "قاله", "يقول", "عنه", "قالا", "سئل", "سمعت", "كان", "يعني", "فيه", "سالت", "سالته", "عن", "في", "ان"):
            i += 1
        elif critic_at(w, i) and i:
            i += critic_at(w, i)
        elif w[i] == "روايه":
            i += 2
        elif w[i] in CHAIN:
            i = span(w, i + 1)
        else:
            break
    return i if i < len(w) else 0


def pick(w: list[str], raw: list[str], cands: list, letter: str) -> tuple[str, str | None, bool]:
    """name, the kunya that stands before "اسمه", and whether a name was found."""
    given = next((k + 1 for k, x in enumerate(w[:-1]) if x in ("اسمه", "واسمه")), 0)
    if not cands and given:  # a rare name, or one under another letter: "أبو صالح … اسمه ميزان"
        j = span(w, given)
        k = next((k for k in range(given) if w[k].lstrip("و") in KUN), None)
        words = raw[k:span(["ابو"] + w[k + 1:given - 1], 0) + k] if k is not None else []
        words = [words[0].lstrip("و")] + words[1:] if words else []
        return " ".join((words if j == given + 1 else []) + raw[given:j]), " ".join(words) or None, False
    if not cands:
        i = lead_in(w)
        v = w[:]
        if v[i].startswith("و") and (v[i][1:] in KUN | {"بن"} or v[i][1:2] == letter):
            v[i] = v[i][1:]
        j = span(v, i) if v[i] != "بن" else span(["س"] + v[i:], 0) - 1 + i
        first = raw[i][1:] if v[i] != w[i] else raw[i]
        return " ".join([first] + raw[i + 1:j]), None, False
    _, i, g = max(cands, key=lambda c: c[0])

    def read(i: int, g: str) -> list[str]:
        head = w[i] if ism(w[i]) == g and not w[i].startswith("وال") else w[i][1:]
        j = span([head] + w[i + 1:], 0) + i
        words = [raw[i] if head == w[i] else raw[i][1:]] + raw[i + 1:j]
        return [x for x in words if x != "يعني"]

    name = read(i, g)
    # The same name may stand fuller elsewhere in the entry ("أيوب … أيوب السختياني").
    more = [read(k, h) for _, k, h in cands if h == g and not (critic_at(w, k) and w[k - 1] in SAID | CHAIN)]
    more = [m for m in more if len(m) > len(name) and fold(ism(" ".join(m[:len(name)]))) == fold(ism(" ".join(name)))
            and (len(name) > 1 or len(m) > 1)]
    if more:
        name = max(more, key=len) if len(name) > 2 else more[0]
    known = None
    for k in range(i - 1, -1, -1):  # "أبو الوداك جبر بن نوف", "أبو هاشم الرماني ثقة اسمه يحيى"
        opens = w[k] in ("ابو", "ابي", "ابا") or w[k] in ("وابو", "وابي")
        if not opens or w[k + 1] in NOT_ISM and w[k + 1] != "علي" or k and w[k - 1] in ("بن", "ابن", "اخي", "اخو", "عن", "مولي"):
            continue
        j = span(["ابو"] + w[k + 1:i], 0) + k
        if j == i or "اسمه" in w[j:i] or "واسمه" in w[j:i]:
            words = [raw[k].lstrip("و")] + raw[k + 1:j]
            known = " ".join(words)
            if j == i:
                name = words + name
                known = None
            elif len(name) == 1 or name[0] in ("عبد", "عبيد") and len(name) == 2:
                name = words + name
        break
    return " ".join(name), known, True


def read_entries() -> list[dict]:
    path = next(SRC.glob("0385IbnShahin*"))
    entries, cur, page, chapter, section = [], None, (1, 0), "", ""
    for line in path.read_text(encoding="utf-8").splitlines():
        m = ENTRY.match(line)
        if m:
            cur = {"nums": [int(x) for x in re.findall(r"\d+", m.group(1))], "lines": ["# " + m.group(2)], "page": page,
                   "chapter": chapter, "section": section}
            entries.append(cur)
        elif line.startswith("### |") or line.startswith("# ( من اسمه"):
            cur = None
            title = clean(re.sub(r"^[#| ]+", "", line)).strip(" ()").replace(" )", "").strip()
            if re.search(r"باب|حرف", title):
                chapter, section = title, ""
            else:
                section = title
        elif cur is not None and line.startswith("~~"):
            cur["lines"].append(line)
        elif line.startswith("#"):
            cur = None
        for v, p in re.findall(r"PageV(\d+)P(\d+)", line):
            page = (int(v), int(p))
    return entries


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    entries = read_entries()
    common = {fold(x) for x in first_words()}
    opening: Counter = Counter()
    for e in entries:
        e["text"] = clean(paragraphs(e["lines"])[0])
        e["raw"] = re.sub(r"\bنا(?=(?:محمود|مكرم|يزيد|علي|ابن) )", "نا ", e["text"]).split()  # "نامكرم": two words printed as one
        e["w"] = [fold(x) for x in e["raw"]]
        e["letter"] = next((LETTER[x] for x in fold(e["chapter"]).split() if x in LETTER), "")
        o = e["w"][0]
        e["open"] = next((ism(x) for x in (o, o[1:]) if x and ism(x)[:1] == e["letter"] and x not in NOT_ISM - {"علي"}), "")
        opening[e["open"]] += 1
    isms = {x for x in common if x not in ("بن",)} | {k for k in opening if len(k) > 2}
    isms |= {ism(x) for x in isms}
    out, seen, bad = [], Counter(), []
    total = sum(len(e["text"]) for e in entries)
    for n, e in enumerate(entries):
        if e["nums"][0] in DROP or e["nums"][0] > LAST and e["nums"][0] not in CLOSING:
            continue
        near = Counter(x["open"] for x in entries[max(0, n - 4): n + 5] if x is not e and x["letter"] == e["letter"] and x["open"])
        t = fold(e["section"])
        t = ism(t.split("اسمه")[-1].split()[0]) if "اسمه" in t else ""
        cands = candidates(e["w"], e["letter"], isms, near, t)
        name, known, sure = pick(e["w"], e["raw"], cands, e["letter"])
        num = e["nums"][0]
        name = CLOSING.get(num) or NAMES.get(num) or name
        if not sure and num not in CLOSING and num not in NAMES:
            bad.append(num)
        body = e["text"]
        if t and t not in fold(name):  # a "من اسمه" heading that the next names have left without a new one
            e["section"] = ""
        nz = NAZIL.search(body)
        for k, num in enumerate(e["nums"]):
            rec = {"id": f"{WORK}-v{e['page'][0]:02d}-{num}", "work": WORK, "num": num, "vol": e["page"][0], "page": e["page"][1] + 1,
                   "female": False, "sigla": [], "name": GROUPS[e["nums"][0]][k] if len(e["nums"]) > 1 else name,
                   "header": body[:300], "section": [s for s in (e["chapter"], e["section"]) if s], "nazil": nz.group(1) if nz else None,
                   "deaths": dated([body], DEATH_RE)[:8], "births": dated([body], BIRTH_RE)[:4]}
            if known and len(e["nums"]) == 1 and num not in NAMES:
                rec["known_as"] = known
            for side, rx in (("deaths", DEATH_RE), ("births", BIRTH_RE)):
                have = {d["year"] for d in rec[side]}
                rec[side] += [d for d in digits([body], rx, False)[:4] if d["year"] not in have]
            rec["chars"], rec["text"] = len(body), body
            seen[rec["id"]] += 1
            out.append(rec)
    assert max(seen.values()) == 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in out:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    used = sum({r["text"]: r["chars"] for r in out}.values())
    print(f"{WORK} {len(out):,} people from {len(entries):,} entries, {used / total:.3f} of the entries' text; no name by letter: {len(bad)} {bad}")


if __name__ == "__main__":
    main()
