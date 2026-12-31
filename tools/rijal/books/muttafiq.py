# -*- coding: utf-8 -*-
"""
Split al-Khatib al-Baghdadi's المتفق والمفترق (d. 463) into one record per person.

The book gathers men (and four women) who share one name: "أنس بن مالك خمسة",
then the five, one after the other, each with whom he heard from, who heard
from him and a report with him in its chain. Every namesake is a record.

How it is cut. "### ||" is the title of a group (the shared name and how many
bear it); "### $" ("$$" for women) opens a namesake, with a running number for
the whole book (1-1575) and his place in the group: "### $ 17- (1) أحدهما أبو
عاصم الحنفي الكوفي". Two entries have no number (num null, id by page) and two
carry a wrong one, put right from their neighbours (as printed: num_written).
A record runs to the next "###" line.

name     the heading without "منهم", "أحدهما", "والآخر", up to where the sentence
         about him begins. Where the heading leaves the shared name out ("أحدهما
         أبو عاصم الحنفي") it is put before it from the group's title, and where
         it holds the bare shared name, a descent, kunya or nisba that opens the
         text, or that follows the shared name in its first lines, is added. In the chapter of kunyas the ism follows from "واسمه …".
section  [chapter, title of the group]
page     the page the entry opens on. OpenITI marks the end of a page; many marks
         have lost their number (PageV00P000) and are counted back from the next.
text     heading, then the paragraphs; what a page break split is joined again.

Left out: al-Khatib's preface, the few lines that speak of a group as a whole,
and what stands at the seams of the book's 18 parts ("|PARATEXT|": end of the
part, who heard it read, the transmission of the copy). Inside a record only
page marks, manuscript marks and the numbers of the reports are dropped, and a
closing line that merely announces the next man or group.

The text is third-party (OpenITI, CC BY-NC-SA 4.0) and stays outside git.

Usage:
    python -X utf8 tools/rijal/books/muttafiq.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated, fold  # noqa: E402
from split_works import D, RUN_ON, SRC, STOP, TAIL, VERDICT, first_words  # noqa: E402

WORK = "muttafiq"
FILE = "0463KhatibBaghdadi.MuttafiqWaMuftariq*"
OUT = D / "works" / f"{WORK}.jsonl"

COUNT = (r"(?:الثنان|[اإ]ثنان|اثنين|اثنا|اثنتان|ثنتان|امرأتان|رجلان|ثلاثة|أربعة|خمسة|ستة|سبعة|ثمانية|تسعة|عشرة|أحد عشر|إحدى عشر)")
GROUP = re.compile(rf"^(.*?)\s+{COUNT}(?:\s|$)")
ENTRY = re.compile(r"^### (\${1,2})\s+(?:س?(\d+)\s*-\s*)?(?:\(?\d+\)?\s*(?:-\s*)?)?(.*)$")
PAGE = re.compile(r"PageV(\d+)P(\d+)")
REPORT_NO = re.compile(r"^\(?\d+\)\s*")
# "منهم", "أحدهما", "والآخر", "فأما الأول فهو" before the name
ONE_OF = re.compile(
    r"^[\s(:]*(?:و|ف)?(?:أما\s+)?(?:منهم|مهم|منه|منهما|أحدهما|أحدهم|إحداهما|إحدهما|إحداهن|(?:ال)?(?:آخر|أخر|أخرى|أول|أولى|ثاني|ثانية|ثالث|رابع|خامس|سادس|سابع|ثامن|تاسع))"
    r"(?:\s+منهم(?:ا)?)?(?=[\s:)]|$)[\s:]*(?:ف?هو\s+|وهو\s+|ف?هي\s+)?")
NEXT_ONE = re.compile(r"^و?(?:أما\s+)?(?:الصحابي\s+)?(?:الآخر|الثاني|الثالث|الرابع)\.?$")
# Where the name ends, besides STOP, VERDICT and RUN_ON of the sister books.
ENDS = re.compile(
    r"\s(?=(?:و?حدث|و?حدثت|ي?حدث|تحدث|حديثه|و?روى|من|في|كان|و?قيل|و?يقال|و?ذكره?|أظنه|وأظنه|أراه|أحسبه|غير منسوب|لم|و?يكنى|و?كنيته|و?اسمه|واسم|"
    r"و?لقبه|يلقب|و?هو|و?هي|ممن|ليس|شيخ|رجل|قاضي|أمير|و?صاحب|مقرئ|له|لها|وله|أحد|كوفي|بصري|بغدادي|خراساني|حجازي|مدني|مديني|مكي|شامي|مصري|ولي|"
    r"أدرك|عم|والد|أخبرنا|حدثنا|نسبه|نسبته|سكن|نزل|نزيل|قدم|كذا|سماه|يعد|و?يعرف|المعروف|الذي|رضي|صلى|رحمه|أيضا|ايضا|الآخر|فإنه|فهو|بها|وهم|هما|آخر|رحمة|بياع|وكيل|وصي|قاص|قاضيها|بحاء|أصبهاني|خرساني)(?:\s|$))")
KIN = re.compile(r"^(?:بن|ابن|بنت|أبو|أم|مولى|أخو|ال[ء-ي]{2,}[يةن])(?:\s|$)")
MORE = re.compile(r"(?:\s(?:(?:بن|ابن|أبو)\s(?:(?:عبد|أبي)\s)?[ء-ي]+|ال[ء-ي]{2,}(?:ي|ية|ير|ر|ان)(?=\s|$)))*")
# "أبو أيوب وقيل أبو محمد المدني": the other kunya hides the nisba after it
OTHER_KUNYA = re.compile(r"\s(?:وقيل|ويقال)\sأبو\s(?:عبد\s[ء-ي]+|(?!عبد\s)[ء-ي]+)(?=\s(?:ال|مولى\s))")
ISM = re.compile(r"(?:^|\s)(?:و?اسمه|هو)\s+((?!أبو\s)[ء-ي]+\s+(?:بن|الله|الرحمن|الملك)\s.*)$")
# "زيد بن أسلم", "أبي كان": a word after these belongs to the name
IN_NAME = re.compile(r"\s(?:بن|ابن|بنت|أبو|أبي|أبا|أم|عبد|آل|بني)$")


def cut(s: str) -> str:
    """The name at the head of `s`."""
    s = " " + re.split(r"[.،؛:\[(]", OTHER_KUNYA.sub("", s))[0] + " "
    ends = [m.start() for rx in (ENDS, STOP, VERDICT, RUN_ON) for m in rx.finditer(s) if not IN_NAME.search(s[: m.start()])]
    s = s[: min(ends)] if ends else s
    s = re.sub(r"[()\"/\d]", " ", s)
    return TAIL.sub("", re.sub(r"\s+", " ", s).strip(" -"))


def key(s: str) -> str:
    return re.sub(r"\bابن\b", "بن", fold(s))


def shared_name(title: str, first: set[str]) -> str:
    """The name in a group's title: "وعبد الله بن عون أربعة"."""
    m = GROUP.match(title)
    g = re.sub(r"^في \S+\s+", "", m.group(1) if m else title).strip()
    w = g.split()[0]
    return g[1:] if w[0] == "و" and w not in first and (w[1:] in first or w[1:] == "عبد") else g


def longer(text: str, group: str) -> str:
    """The shared name where the text gives it with more after it; only words
    that must belong to a name are taken."""
    for m in re.finditer(re.escape(group) + r"\s", text):
        if re.search(r"(?:ليس|غير|خلاف|سوى)\s[^.]*$", text[: m.start()]):
            continue
        t = MORE.match(" " + cut(text[m.start():])[len(group):].strip())
        if t and t.group(0).strip():
            return group + " " + t.group(0).strip()
    return ""


def person(head: str, group: str, paras: list[str]) -> str:
    """The name of one namesake from his heading, the shared name and the
    words that open the text about him."""
    opening, text = paras[0] if paras else "", " ".join(paras)
    h = ONE_OF.sub("", head.strip(" ()"))
    if not h:  # the heading is a number alone
        h, opening = ONE_OF.sub("", opening), ""
    first, kg = group.split()[0], key(group)
    h = re.sub(rf"^(و?{first})(?:بن|ب ن) ", r"\1 بن ", h)  # "أحمدبن حرب", "سعيدب ن مسروق"
    h = re.sub(rf"^((?:أبو \S+ )?{first}) من ", r"\1 بن ", h)  # "بدر من الهيثم"
    h = re.sub(rf"^[وف]أما\s+(?={first}\s)", "", h)
    if key(h).startswith("و" + key(first)):
        h = h[1:]
    if group.startswith("أبو "):
        name = cut(h)
        name = name if kg in key(name) else group
        m = ISM.search(h) or ISM.search(re.split(r"[.،]", opening)[0])
        ism = cut(m.group(1)) if m else ""
        return f"{name} {ism}".strip() if key(ism) not in key(name) else name
    if kg not in key(cut(h)) and not key(h).startswith(key(first) + " "):
        # "أحدهما له صحبة وهو الحكم بن حزن الكلفي": the name comes later
        for m in re.finditer(rf"(?:أبو \S+\s)?(?<!\S){re.escape(first)}\s", h):
            if kg in key(h[m.start():]) and key(cut(h[m.start():])).find(kg) >= 0:
                h = h[m.start():]
                break
    name = cut(h)
    k, w = key(name), name.split()
    if kg not in k and not k.startswith(key(first) + " "):
        rest = group.split()[1:]
        if len(w) > 2 and "بن" in w[1:3] and key(" ".join(w[1:])).startswith(key(" ".join(rest))):
            # one of the two spells the ism wrong: "عسيى بن سالم", the title "زهرية بن معبد"
            other = " ".join([w[0]] + rest)
            if text.count(other) <= text.count(group):
                name = " ".join([first] + w[1:])
        elif len(w) > 2 and w[0] == "أبو" and first in w and " ".join(w[w.index(first):]).split()[1:2] in (["بن"], ["ابن"]):
            pass  # "أبو عثمان مسلم بن أبي مريم" among those called مسلم بن يسار
        elif w and w[0] == "ابن" and len(rest) > 1 and w[1:len(rest)] == rest[1:]:
            name = f"{first} {name}"  # "ذر بن عبد الله": "أحدهما ابن عبد الله بن زرارة"
        else:
            # "أبو سهل الباهلي الصفار" adds to the shared name; "حدث عن شريح" does not
            name = f"{group} {name}" if KIN.match(name) else group
        k = key(name)
    if k == kg:
        more = cut(opening) if cut(h) == h.strip(" .") else ""
        if KIN.match(more) and len(more.split()) <= 14:
            name = f"{name} {more}"
        else:
            name = longer(" ".join(paras)[:500], group) or name
    return name


def body(lines: list[str]) -> list[str]:
    """Paragraphs, with those joined again that a page or a line broke."""
    out: list[str] = []
    for l in lines:
        s = clean(PAGE.sub(" ", re.sub(r"^(?:#|~~)\s?", "", l)))
        if not s:
            continue
        new = REPORT_NO.match(re.sub(r"^#\s*", "", l))
        s = REPORT_NO.sub("", s) if new else s
        if out and (l.startswith("~~") or not new and not re.search(r"[.؟!]$", out[-1])):
            out[-1] = clean(out[-1] + " " + s)
        elif s:
            out.append(s)
    return out


def number_pages(lines: list[str]) -> list[tuple[int, int]]:
    """For each line the page it stands on: the next numbered mark, less the
    marks in between that lost their number."""
    out, here, lost = [(0, 0)] * len(lines), None, 0
    for i in range(len(lines) - 1, -1, -1):
        for v, p in reversed(PAGE.findall(lines[i])):
            if int(p):
                here, lost = (int(v), int(p)), 0
            elif here:
                lost += 1
        out[i] = (here[0], max(1, here[1] - lost)) if here else (0, 0)
    return out


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    lines = next(SRC.glob(FILE)).read_text(encoding="utf-8").splitlines()
    pages = number_pages(lines)
    entries: list[dict] = []
    cur, chapter, group, start = None, "", "", 0
    for i, line in enumerate(lines):
        if line.startswith("#META#Header#End#"):
            start = i + 1
        if m := ENTRY.match(line):
            cur = {"female": m.group(1) == "$$", "num": int(m.group(2)) if m.group(2) else None, "head": m.group(3),
                   "lines": [], "page": pages[i], "section": [chapter, group]}
            entries.append(cur)
        elif line.startswith("### "):
            cur = None
            if m := re.match(r"^### (\|{1,2})\s+(.*)$", line):
                if len(m.group(1)) == 1:
                    chapter = clean(m.group(2))
                else:
                    group = clean(m.group(2))
        elif cur is not None and line.startswith("# ") and len(line) < 60 and lines[i + 1].startswith("### $") \
                and GROUP.match(clean(line[2:])) and re.search(rf"{COUNT}$", clean(line)):
            group, cur = clean(line[2:]), None  # a group's title that lost its mark
        elif cur is not None and line.strip():
            if line.startswith("~~") and not cur["lines"]:
                cur["head"] += " " + line[2:]  # the heading runs over two lines
            else:
                cur["lines"].append(line)

    fixed = 0
    for a, e, b in zip(entries, entries[1:], entries[2:]):
        if a["num"] and e["num"] and b["num"] and e["num"] != a["num"] + 1 and b["num"] == a["num"] + 2:
            e["num_written"], e["num"] = e["num"], a["num"] + 1
            fixed += 1

    first = first_words()
    out, seen, used = [], Counter(), 0
    for e in entries:
        head = re.sub(r"^\W+(?=[ء-ي])", "", clean(re.sub(r"</?span>", " ", e["head"])))
        paras = body(e["lines"])
        while paras and NEXT_ONE.match(paras[-1]):
            paras.pop()
        name = person(head, shared_name(e["section"][1], first), paras)
        text = "\n".join(p for p in [head] + paras if p)
        # The print has few full stops: a clause starts at each "died" or "was born".
        clauses = [c for p in text.split("\n") for c in re.split(rf"\s(?=و?{DEATH_RE.pattern}|و?{BIRTH_RE.pattern})", p)]
        vol, page = e["page"]
        rec = {"id": "", "work": WORK, "num": e["num"], "vol": vol, "page": page, "female": e["female"], "sigla": [],
               "name": name, "header": text.replace("\n", " ")[:300], "section": e["section"],
               "nazil": None, "deaths": dated(clauses, DEATH_RE)[:8], "births": dated(clauses, BIRTH_RE)[:4],
               "chars": len(text), "text": text}
        if "num_written" in e:
            rec["num_written"] = e["num_written"]
        base = f"{WORK}-v{vol:02d}-" + (str(e["num"]) if e["num"] else f"p{page}")
        seen[base] += 1
        rec["id"] = base + (f"-{seen[base]}" if seen[base] > 1 else "")
        out.append(rec)
        used += len(re.findall(r"[ء-ي]", text))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in out:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    whole = len(re.findall(r"[ء-ي]", " ".join(l for l in lines[start:] if l.strip())))
    nums = [r["num"] for r in out if r["num"]]
    print(f"{len(out):,} people in {len({tuple(r['section']) for r in out})} groups, women {sum(r['female'] for r in out)}, "
          f"numbers {nums[0]}..{nums[-1]}, missing {sorted(set(range(1, nums[-1] + 1)) - set(nums))}, repaired {fixed}; "
          f"no name {sum(not r['name'] for r in out)}; death year {sum(bool(r['deaths']) for r in out)}, "
          f"birth {sum(bool(r['births']) for r in out)}; share of the text {used / whole:.3f}")


if __name__ == "__main__":
    main()
