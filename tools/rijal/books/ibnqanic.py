# -*- coding: utf-8 -*-
"""
Ibn Qani' (d. 351), Mu'jam al-sahaba: one record per Companion.

The book gives, letter by letter, each Companion's lineage and then a few
hadiths of his with their chains.

How it is cut. Every entry has the edition's running number, 1 to 1226, but the
number has no markup of its own: in volume 1 it stands in brackets at the end of
the hadith before it ("… ثلاث قال نعم وما شئت ( ( 3 ) ) أبي بن مالك …"), from
no. 446 on it opens a paragraph ("# 826 عدي الجذامي"), and here and there it is
bare or on a line of its own. So the numbers are followed in order: an entry
starts where the next number due is found. Three are misprinted (342 for 432,
454 for 554, 2704 for 704) and are put right in `num`. The rest of that
paragraph is the header, the hadiths follow until the next number.

Left out:
  - no. 243: the edition lost its number and name, only a hadith is left
  - the letter headings (they go to `section`), and the title pages, chains of
    transmission and catchwords ("يتلوه …") between the eleven parts of the book
  - the closing formula, page and manuscript marks, Quran and verse marks,
    brackets, and stray figures (a closing quotation mark read as "2")

Writes .rijal-sources/derived/works/ibnqanic.jsonl (outside git).

Usage:
    python -X utf8 tools/rijal/books/ibnqanic.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated  # noqa: E402
from split_works import STOP  # noqa: E402

REPO = Path(__file__).resolve().parents[3]
SRC = REPO / ".rijal-sources" / "openiti" / "0351IbnQanic.MucjamSahaba.JK000725-ara1"
OUT = REPO / ".rijal-sources" / "derived" / "works" / "ibnqanic.jsonl"
WORK = "ibnqanic"

MISPRINT = {432: 342, 554: 454, 704: 2704}
LOST = {243}  # number and name missing from the edition
LAST = 1226
SAD = range(446, 469)  # names in sad: their letter heading is not in the file

PAGE = re.compile(r"PageV(\d+)P(\d+)")
CHAPTER = re.compile(r"(?:\n# \| |\$ )(?:[+-] \* )?(باب [ء-ي]+)")
# Where a part of the book closes: catchword, title page or the next letter.
BREAK = re.compile(r"\s(?:آخر الجزء\s|يتلوه\s|آخر كتاب المعجم\s|(?:# \| )?الجزء ال\S+(?: عشر)? من\s)|\n# \| [+-] \* باب ")
# Only at part 11 does the title page fall inside a hadith, which then goes on.
RESUME = re.compile(r"علي بن محمد بن علي الهروي\s+(?=فقام رسول الله)")
MARKS = re.compile(r"@Q[BE]@|[%$|#+*<>/()\[\]{}\d]|(?<=\s)-(?=\s)")
ISNAD = re.compile(r"\s(?=(?:و?[حج]دثنا\S*|حدثني|أخبرنا|نا|أنا|ذكره?|روى|رواه|قال|كذا|هكذا|وفي|في كتابي)\s)")
MORE = re.compile(
    r"\s(?=(?:من|رضي|رضوان|رحمه|وله|وكانت?|كناه|ونسبه|نسبه|لم|ولم|وأمه|وامه|أمه|امه|أخو|اخو|أخوه|أخي|وأخو|حليف|حليفا|خليف|سكن|نزل|استشهد|واسم|واسمه|"
    r"اسمه|وهم|وقد|وقال|وقالوا|ومن|ويكنى|الذي|الذى|الذين|وكنيته|أو|يعني|ابنة|لا|ولا|شهد|قديم|رجل|وأبوه|وأخوه|على|عم|خال|وجده|يختلف|جاهلي|يقول|والد|أبيه|يكنى|سماه|وانما|وإنما|وأخطأ|وجدت|وليس|واسم|وأسمه|اسمه|وأسم|وهذه|أخبرني|أقام|بالغين|أخوة|إخوة|ربيب|بالعين|يماني|حمصي|رضى|وهوصاحب|خالد البراء)\s)")

BINDERS = {"بن", "ابن", "بنت", "أبي", "أبو", "ابو", "ابي", "أبا", "بني", "بنو", "عبد", "أم", "آل"}
# A second form of the first name between it and the lineage: "طهفة ويقال طخفة بن قيس"
ALIAS = re.compile(r"(?<=[ء-ي]) (?:ويقال|وقيل) (?!انه )[ء-ي]+ (?=بن )| يقال ابن مليكة وهي أمه ")

GLUED = re.compile(r"\b[ء-ي]{2,}ر(?=بن )|^عمر(?=ال)")  # "عمربن أبي سلمة"


def tidy(s: str) -> str:
    """The book's words without page marks and the edition's signs."""
    return clean(MARKS.sub(" ", PAGE.sub(" ", re.sub(r"\bms\d+\b", " ", s))))


def numbers(text: str) -> list[tuple[int, int, int]]:
    """(number, start, end) of every entry, found by following the count."""
    blank = re.sub(r"PageV\d+P\d+|\bms\d+", lambda m: "@" * len(m.group()), text)
    found, pos = [], 0
    for n in range(1, LAST + 1):
        if n in LOST:
            continue
        m = re.compile(rf"(?<!\d){MISPRINT.get(n, n)}(?!\d)").search(blank, pos)
        found.append((n, m.start(), m.end()))
        pos = m.end()
    return found


def body_of(gap: str) -> str:
    """The entry's own part of the text between two numbers."""
    b = BREAK.search(gap)
    if not b:
        return gap
    r = RESUME.search(gap, b.start())
    return gap[: b.start()] + (" " + gap[r.end():] if r else "")


def cut(name: str) -> str:
    """The name up to the first word that starts a sentence about the person.
    After "بن", "أبو" … such a word is itself a name: "بن أسلم", "بن سكن"."""
    ends = [m.start() for rx in (ISNAD, STOP, MORE) for m in rx.finditer(name + " ")
            if m.start() and name[: m.start()].split()[-1] not in BINDERS]
    return name[: min(ends)] if ends else name


def name_of(head: str) -> str:
    head = re.sub(r"^(?:ومن قال|و?من حديث|وقيل جد خالد بن معدان|قال القاضي فقد صحب .*? يقال له)\s", "", head)
    head = re.sub(r"\sصلى الله عليه(?: وسلم)?", "", head)
    head = head.replace(" ا ل", " ال")
    head = GLUED.sub(lambda m: m.group() + " ", head)
    if (m := ALIAS.search(head)) and " بن " not in head[: m.start()]:
        head = head[: m.start()] + " " + head[m.end():]
    name = cut(head)
    rest = head[len(name):]
    byname = re.fullmatch(r"أبو \S+ بن \S+(?: ال\S+)*", name) and re.match(r" (?:وقيل |ويقال |قيل )?و?[أا]سمه ", rest)
    if " بن " not in name or byname:
        # The name proper after the byname: "البهزي واسمه زيد بن كعب",
        # "أبو لبابة الانصاري قيل بشير بن عبد المنذر". Both are kept, as the
        # book itself does elsewhere: "أبو عياش الزرقي زيد بن النعمان".
        m = re.match(r" (?:(?:وقيل |ويقال |قيل )?(?:و?[أا]سمه|هو)|وهو|وقيل|قيل|ويقال) (?!من |انه |جد |أبو |ابن |الذي )", rest)
        real = cut(rest[m.end():]) if m else ""
        if " بن " in real or m and re.fullmatch(r" و?[أا]سمه ", m.group()) and name.startswith("أبو") and "مولى" not in name:
            name += " " + real
    if " " not in name:
        # "شجار وهو السليطي", "سالم ولم ينسب وهو الحضرمي", "بشير أو بشير بن الحارث"
        m = re.match(rf"(?: ولم ينسبه?)? وهو (ال[ء-ي]+)| (?:أو|يعني) (?:{name} )?((?:بن|ابن) .*)", rest)
        if m:
            name += " " + cut(m.group(1) or m.group(2))
    words = name.split()
    while len(words) > 1 and (words[-1] in BINDERS or words[-1].startswith("و") and words[-2] not in BINDERS):
        words.pop()  # "أبيض بن حمال المأربي ومأرب [من اليمن]"
    return " ".join(words)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    raw = SRC.read_text(encoding="utf-8").split("#META#Header#End#")[1]
    text = re.sub(r"\n~~", " ", raw)
    marks = numbers(text)
    chapters = [(m.start(), m.group(1)) for m in CHAPTER.finditer(text)]
    out = []
    for i, (num, start, end) in enumerate(marks):
        stop = marks[i + 1][1] if i + 1 < len(marks) else len(text)
        paras = [p for p in map(tidy, body_of(text[end:stop]).split("\n")) if re.search(r"[ء-ي]", p)]
        # a lineage that runs over the line break
        while len(paras) > 1 and re.match(r"(?:بن|ابن)\s", paras[1]) or num in (72, 113, 280) and "\n# + *" in text[end:end + 260] and len(paras) > 1 and not re.match(r"حدثنا", paras[1]):
            paras[:2] = [paras[0] + " " + paras[1]]
        body = "\n".join(paras)
        vol, page = map(int, PAGE.search(text, end).groups())  # the mark closes its page
        sec = [t for at, t in chapters if at < start]
        name = name_of(paras[0])
        out.append({
            "id": f"{WORK}-v{vol:02d}-{num}", "work": WORK, "num": num, "vol": vol, "page": page,
            "female": bool(re.match(r"\S+ (?:بنت|ابنة)\s|أم\s", name)), "sigla": [], "name": name,
            "header": " ".join(paras)[:300], "section": [] if num in SAD else sec[-1:], "nazil": None,
            "deaths": dated(paras, DEATH_RE)[:8], "births": dated(paras, BIRTH_RE)[:4],
            "chars": len(body), "text": body,
        })
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in out:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    letters = lambda s: len(re.findall(r"[ء-ي]", s))  # noqa: E731
    print(f"{WORK}: {len(out):,} people, {letters(' '.join(r['text'] for r in out)) / letters(tidy(text)):.1%} of the text, "
          f"{sum(' ' not in r['name'] for r in out)} with one name only, {sum(bool(r['deaths']) for r in out)} with a year of death")


if __name__ == "__main__":
    main()
