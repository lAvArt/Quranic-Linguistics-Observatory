# -*- coding: utf-8 -*-
"""
Muslim b. al-Hajjaj (d. 261), al-Kuna wa-l-asma — one record per person.

The book lists people by kunya, letter by letter, under "باب أبو X" and, at the
end of a letter, "باب كنى شتى". An entry is one or two lines: the kunya, the
name, whom he heard ("سمع", "عن"), who related from him ("روى عنه"), now and
then a word of judgement.

How it is cut: every entry stands under its own number, "### $ 12-", with the
kunya opening the line below. Seven entries the editor numbered "226م" have no
such line, only "# 226م- أبو …"; they are cut there. Seven numbers are misprinted
(363 for 263, 2339-2341 for 2539-2541 …) and are put right by counting on from
the entry before. Where a number is used twice, or has the "م", the second id ends in "-2".

name: from the kunya up to the first word that says something about the person.
A second kunya set between kunya and name ("أبو مريم ويقال أبو مطرف زر بن حبيش")
is left out of the name and stays in the header and the text. Some entries give
no more than the kunya; there the name is only that.

Left out: headings (the باب goes to `section`), basmalas, "آخر حرف …", the
copyist's "سمعت أبا الحسين … يقول", the footnote figures (the notes themselves are
not in the file), page and milestone marks. Nos. 2233-2245 are missing from the
source: their pages (554-555) hold only the word "ساقطة".

The text is third-party (OpenITI, CC BY-NC-SA 4.0) and stays outside git.

Usage:
    python -X utf8 tools/rijal/books/muslim_kuna.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated, paragraphs  # noqa: E402

WORK = "muslim_kuna"
REPO = Path(__file__).resolve().parents[3]
SRC = REPO / ".rijal-sources" / "openiti"
OUT = REPO / ".rijal-sources" / "derived" / "works" / f"{WORK}.jsonl"

NUM = re.compile(r"^### \$ (\d+)\s*-")
INLINE = re.compile(r"^#\s+(\d+)\s*م\s*-\s*(?=أبو)")
PAGE = re.compile(r"PageV(\d+)P(\d+)")
# lines that belong to the copy, not to a person
FRAME = re.compile(r"^#\s*(?:بسم الله الرحمن|آخر\s*\d*\s*(?:حرف|الكتاب)|أول الجزء|سمعت أبا الحسين مسلم|ساقطة)")
KUNYA = r"[أا]ب[وي]\s?(?:عبد\s\S+|\S+)"
ALSO = re.compile(rf"^({KUNYA})((?:\s(?:ويقال|وقيل|ويكنى|أو)(?:\sله|\sأيضا)?\s{KUNYA})+)(?=\s|$)")
# Where the name stops and the sentence about the person starts.
STOP = re.compile(
    r"(?<!\sبن)\s(?=(?:و?سمع|و?سمعت|سمي|سأل|عن|و?روى|روت|يروي|يروى|و?رأى|أدرك|حدث|حدثنا|و?قال|و?يقال|وقيل|قيل|يعد|"
    r"صاحب|صحب|له|لا|وله|وهو|هو|وهي|وكان|كان|كانت|و?شهد|قتل|مات|توفي|ولد|غزا|قدم|سكن|نزل|نزيل|قاضي|مستملي|أخو|أخ|خال|عم|ختن|كاتب|"
    r"والد|جد|من|في|وقد|واسم|و?اسمه|منكر|متروك|ضعيف|ذاهب|ثقة|صدوق|مجهول|ليس|ترك|تركه|رماه|كذاب|منقطع|مرسل|الذي|"
    r"أحد|إمام|جاء|كتبنا|أن|قوله|قاله|وعن|عمن|و?لقبه|أصله|جليس|رجل|رضيع|يتيم|جار|رضي|رحمه|سيد|بياع|سكتوا|والي|قهرمان|وصي|قاتل|وحاجبه|قايد|فارس|نسبه|أو|يظنون|يرونه|مؤذن|خادم|حليف|زوج|سكت|ابن أخي|بن أخي|ابن أخت|بن أخت|ابن عم|بن عم|جالس|لقي|كناه|يكنى|ويكنى|ويعرف|يعرف|وأبوه|وأمه|وجده)(?:\s|$))")
NAMED = re.compile(r"\s(?:ويقال|يقال|وقيل|وهو|واسمه|اسمه)\s(?:له\s|اسمه\s)?(?!أبو|أبا|ابن|بن|إنه|له|من|ال)(\S.*)$")


def person_name(text: str) -> str:
    t = re.sub(r"\s+", " ", re.sub(r"[()\"]", " ", text)).strip()
    t = ALSO.sub(r"\1", t)
    t = re.sub(r"^([أا]ب[وي])(?=ال|سهل|هاشم)", r"\1 ", t)  # printed as one word: "أبوالحارث"
    t = t.replace("محمدبن ", "محمد بن ").replace("أبو أبو ", "أبو ")
    t = re.sub(rf"^({KUNYA})،(?= )", r"\1", t)  # "أبو العجفا، هرم بن نسيب"
    t = re.split(r"[.،؛:]", t)[0]
    name = STOP.split(t + " ")[0].strip(" -")
    if re.fullmatch(KUNYA, name):  # "أبو معن له صحبة ويقال ينعقد بن يزيد"
        m = NAMED.search(re.split(r"\s(?:سمع|عن|روى)\s", re.split(r"[.،؛:]", text)[0] + " ")[0])
        if m:
            name += " " + STOP.split(m.group(1) + " ")[0].strip()
    return re.sub(r"\s(?:صلى الله|عليه السلام|رضي الله).*$", "", name)


def entries(lines: list[str]) -> list[dict]:
    out: list[dict] = []
    waiting: list[dict] = []  # entries whose page mark has not come yet
    sections: dict[int, str] = {}
    cur = None

    def start(num: int, first: str | None) -> dict:
        e = {"num": num, "lines": [first] if first else [], "page": (1, 0),
             "section": [sections[k] for k in sorted(sections)]}
        out.append(e)
        waiting.append(e)
        return e

    for line in lines:
        if m := NUM.match(line):
            cur = start(int(m.group(1)), None)
        elif m := INLINE.match(line):
            cur = start(int(m.group(1)), "# " + line[m.end():])
        elif m := re.match(r"^### (\|+)\s*(.*)$", line):
            cur, lv = None, len(m.group(1))
            sections = {k: v for k, v in sections.items() if k < lv}
            sections[lv] = clean(re.sub(r"\d+", " ", clean(m.group(2)))).strip(" .")
        elif FRAME.match(line):
            cur = None
        elif cur is not None and line.strip():
            cur["lines"].append(line)
        for v, p in PAGE.findall(line):  # the mark closes its page
            for e in waiting:
                e["page"] = (int(v), int(p))
            waiting.clear()
    return out


def right_numbers(es: list[dict]) -> None:
    """Numbers out of order, up to four in a row, while the count goes on after them."""
    for i in range(1, len(es)):
        prev = es[i - 1]["num"]
        if es[i]["num"] in (prev, prev + 1):
            continue
        if any(es[j]["num"] == prev + 1 + j - i for j in range(i + 1, min(i + 5, len(es)))):
            es[i]["num"] = prev + 1


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    path = next(SRC.glob("0261Muslim.KunaWaAsma*"))
    book = path.read_text(encoding="utf-8").split("#META#Header#End#", 1)[1]
    es = entries(book.splitlines())
    right_numbers(es)
    seen: Counter = Counter()
    recs = []
    for e in es:
        # an entry running over a page is printed as two paragraphs: one again
        text = clean(" ".join(paragraphs(e["lines"])))
        text = clean(re.sub(r"\d+", " ", text))
        text = re.sub(r"^م\s+(?=أبو)", "", text)  # "448- م أبو بسر"
        text = re.sub(r"\s+آخر حرف \S+$", "", text)  # 3525, printed on the entry's own line
        if not text:
            continue
        name = person_name(text)
        base = f"{WORK}-v{e['page'][0]:02d}-{e['num']}"
        seen[base] += 1
        recs.append({
            "id": base + (f"-{seen[base]}" if seen[base] > 1 else ""), "work": WORK, "num": e["num"],
            "vol": e["page"][0], "page": e["page"][1], "female": bool(re.match(r"أم\s|\S+\s\S+\s\S+\sبنت\s", name)),
            "sigla": [], "name": name, "header": text[:300], "section": e["section"], "nazil": None,
            "deaths": dated([text], DEATH_RE), "births": dated([text], BIRTH_RE), "chars": len(text), "text": text,
        })
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in recs:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    letters = lambda s: len(re.findall(r"[ء-ي]", s))  # noqa: E731
    kept, whole = sum(letters(r["text"]) for r in recs), letters(book)
    print(f"{WORK}: {len(recs):,} records, {kept / whole:.3f} of the letters of the book (headings counted in the whole)")


if __name__ == "__main__":
    main()
