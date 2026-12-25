# -*- coding: utf-8 -*-
"""
Read the teachers and students that the other books name in running text:
"يروي عن ابن عمر وجابر روى عنه عمارة بن غزية وفليح بن سليمان وأهل المدينة".

No model. A list opens with a fixed wording ("روى عن", "سمع", "حدث ببغداد عن",
"وعنه", "روى عنه", "حدثنا عنه") and runs to the next opening, a full stop or a
word that starts another statement ("قال", "ثقة", "مات", "وكان"). The books that
write a bare "عن" right after the name (al-Dhahabi, al-Bukhari, Ibn Hajar) are
in BARE. Tarikh al-Islam and al-Jarh have their lists from split_works.py.

A critic's own "كتبت عنه", and a denial ("لم يرو عنه"), open nothing.

Output: .rijal-sources/derived/lists-text.jsonl
  {id, work, lists: [{side, at, open, items: [{n, rel?, n_only?, flags?}]}]}
  `at` is how far into the entry the list opens, in characters.

Usage:
    python -X utf8 tools/rijal/read_lists.py [work ...]
"""

from __future__ import annotations

import json
import re
import sys
import time
from collections import Counter
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from parse_tahdhib_kamal import parse_item, split_items  # noqa: E402
from split_works import ALL, SUPPORT, first_words  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
D = REPO / ".rijal-sources" / "derived"
DONE = {"jarh", "tarikhislam"}
BARE = {"tadhhib", "kashif", "mizan", "lisan", "kabir", "takmil", "tajil", "rijalbukhari", "mughni", "diwan", "uqayli",
        "ibnhibban_majruhin", "ibnjawzi_ducafa", "tadhkira", "tahdhib"}
REACH = 2500  # characters of an entry that are read

BLESS = re.compile(r"(?:رض[يى] الله (?:تعالى )?عن(?:ه|ها|هما|هم|هن|ا)|رحمه(?:ما|م|ا)? الله(?: تعالى)?|عليه السلام)")
SPACE = re.compile(r"\s+")
B, E = r"(?<![ء-ي])", r"(?![ء-ي])"
TELL = r"(?:روى|روت|روي|يروي|يروى|تروي|حدث|حدثت|يحدث|حكى)"
STUDENTS = re.compile(
    rf"{B}(?:[وف]?(?:{TELL}|حدثنا|حدثني|حدثونا|ثنا|نا|أخبرنا|أخبرني|أنبأنا|سمع|كتب)\s+(?:لنا\s+)?(?:عنه|عنها|منه|منها)(?:\s+أيضا)?|وعنه|وعنها|،\s*عنه){E}"
    rf"\s*[:،]?\s*(?:جماعة\s+منهم\s*:?)?")
TEACHERS = re.compile(
    rf"{B}[وف]?(?:{TELL}(?:\s+(?:أيضا|بها|الحديث|ب[ء-ي]+))?\s*،?\s*عن|(?:وسمع|سمع|يسمع|سمعت)(?:\s+(?:بها|ب[ء-ي]+))?(?:\s+من)?){E}\s*:?\s*")
FIRST_ABN = re.compile(rf"(?:[.،:]\s*|\s)عن{E}\s*:?\s*")
NOT = {"لم", "ما", "لا", "ولم", "ولا", "وما", "من", "الذي", "ممن", "عمن", "أن", "كان", "فلم", "هل", "التي", "كما", "أكثر", "لمن"}
# a new statement
HARD = re.compile(
    rf"{B}[وف]?(?:قال|قاله|قالت|يقال|قيل|يقول|مات|ماتت|توفي|توفيت|قتل|ولد|مولده|ثقة|ثقه|صدوق|ضعيف|وثق|وثقه|وثقوه|ضعفه|ضعفوه|كان|كانت|قلت|ذكره|ذكر|ذكرته|"
    rf"سمعت|سألت|سألته|لم|لا|ليس|ليست|لست|ما|منكر|متروك|مجهول|لين|واه|حديثه|حديثها|حديثا|أحاديث|حديث|له|لها|يعد|عداده|عداده|سكن|هو|هي|هذا|هذه|الذي|التي|سنة|أخرج|"
    rf"أدرك|يكنى|كنيته|يخطئ|يخالف|يغرب|ربما|مستقيم|سئل|رواه|كذا|كتبت|كتبنا|رأيت|رأيته|إن|أن|أنه|إنه|قد|وقد|غير|إلا|حيث|حين|لما|بعد|قبل|ثم|أو|تكلم|تفرد|"
    rf"مستور|معروف|محله|شيخ|يحتج|يعتبر|يعرف|معدود|عاش|وفاته|ثبت|حجة|حافظ|فقيه|سيئ|كذاب|دجال|اتهم|متهم|تركه|تركوه|كذبه|أخبرنا|أنبأنا|حدثنا|أخبرني|حدثني|نا|ثنا|أنا|روى|يروي|يروى|حدث|"
    rf"قرأت|بلغني|نسبه|سماه|مرسل|منقطع|وهم|أصله|قدم|ولي|رحل|حج|مخضرم|صحابي|تابعي|صح|قرأ|تفقه|صنف|أجاز|انتهى|يأتي|تقدم|راجع|انظر|بالموضوعات|بالمناكير|المناكير|الموضوعات|عن){E}")
# the rest of the item is about the hadith, the list goes on
SOFT = re.compile(rf"\s(?:في|أيضا|ب(?:حديث|خبر|مكة|بغداد|البصرة|الكوفة|مصر|دمشق)|قوله|مناكير|أشياء|شيئا|يسيرا|كثيرا|فقط|وحده|بالإجازة|إجازة|من|ممن|نسخة|كتاب|كتابه|عدة)(?![ء-ي]).*$")
CROWD = re.compile(r"^(?:أهل|الناس|الكوفيون|البصريون|المصريون|الشاميون|العراقيون|الحجازيون|المدنيون|البغداديون|أصحاب|جماعة|غير|غيره|آخرون|قوم|رجل|رجال|شيوخ|الشيوخ|نفر|بنوه|"
                   r"الأئمة|الحفاظ|الثقات|الكبار|عدة|واحد|أبناؤه|المتأخرون|جماعات|خلائق|عالم|أهلها|طبقته|طبقتهم|مشايخ|الضعفاء|المجاهيل|أهله)(?![ء-ي])")


def tidy(text: str) -> str:
    t = text.replace("<span>", " ").replace("</span>", " ")
    t = re.sub(r"\[[^\]]{0,25}\]|\(\d+\s*/?\s*\d*\)|[«»\"“”*~#]|\d+", " ", t)
    t = re.sub(r"\((?=[^)]{8,})|(?<=[ء-ي]{3})\)", " ", t)
    t = t.replace(",", "،").replace("؛", "،").replace(";", "،")
    t = BLESS.sub(" ", t)
    t = SPACE.sub(" ", t)
    t = re.sub(r"\s+([،.:])", r"\1", t)
    t = re.sub(rf"{B}و\s+(?=[ء-ي])", "و", t)  # "زيد بن اسلم و يعمر"
    t = re.sub(rf"(?<=\s)وبن(?=\s)", "وابن", t)
    t = re.sub(rf"(?:(?<=عن )|(?<=عنه )|(?<=سمع )|(?<=، ))بن(?=\s)", "ابن", t)
    return re.sub(r"(?<=[ء-ي])[،.]?\s+وعن(?=\s)(?!ه)", " وعن", t)


def read(text: str, name_len: int, bare: bool, female: bool, first: set[str]) -> list[dict]:
    t = tidy(text[:REACH])
    opens: list[tuple[int, int, str, str]] = []
    for m in STUDENTS.finditer(t):
        opens.append((m.start(), m.end(), "students", m.group(0).strip(" :،")))
    for m in TEACHERS.finditer(t):
        w = m.group(0)
        if "سمعت" in w and not female:
            continue
        opens.append((m.start(), m.end(), "teachers", w.strip(" :،")))
    opens.sort()
    if bare:
        m = FIRST_ABN.search(t, min(name_len, len(t)))
        lead = t[min(name_len, len(t)):m.start()] if m else ""
        if m and m.start() < name_len + 160 and (not opens or m.start() < opens[0][0]) \
                and not re.search(rf"{B}(?:قال|حدثنا|أخبرنا|نا|ثنا|رواه|له|حديث|حديثه){E}", lead):
            opens.insert(0, (m.start(), m.end(), "teachers", "عن"))
    out = []
    for k, (a, b, side, how) in enumerate(opens):
        before = t[:a].split()
        if before and before[-1].strip("،.:") in NOT or a < 2:
            continue
        end = opens[k + 1][0] if k + 1 < len(opens) else len(t)
        if end <= b:
            continue
        seg = t[b:end]
        if side == "teachers":
            seg = re.sub(rf"{B}وعن(?=\s)", "و", seg)
            seg = re.sub(r"\sو\s+", " و", seg)
            seg = re.sub(rf"{B}وبن(?=\s)", "وابن", seg)
        m = re.search(r"\.(?!\S)", seg)
        if m:
            seg = seg[: m.start()]
        m = HARD.search(seg)
        cut = bool(m)
        if m:
            seg = seg[: m.start()]
        seg = seg.strip(" ،:-.")
        if not seg:
            continue
        items = []
        for raw in split_items(seg, first):
            raw = SOFT.sub("", " " + raw).strip(" ،:-.()")
            raw = re.sub(r"^بن\s", "ابن ", raw)
            if not raw or CROWD.match(raw) or len(raw.split("،")[0].split()) > 14:
                continue
            it = parse_item(raw)
            if it:
                it.pop("raw", None)
                it.pop("books", None)
                items.append(it)
        if items:
            out.append({"side": side, "at": a, "open": how, "items": items})
    return out


_first: set[str] = set()


def init() -> None:
    global _first
    _first = first_words()


def one(work: str) -> tuple[str, list[str], Counter]:
    out, c = [], Counter()
    for l in (D / f"works/{work}.jsonl").open(encoding="utf-8"):
        r = json.loads(l)
        if r.get("kind") or not r["name"]:
            continue
        c["entries"] += 1
        got = read(r["text"], len(r["name"]), work in BARE, bool(r["female"]), _first)
        if got:
            c["with a list"] += 1
            for g in got:
                c[g["side"]] += len(g["items"])
            out.append(json.dumps({"id": r["id"], "work": work, "lists": got}, ensure_ascii=False))
    return work, out, c


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    t0 = time.time()
    works = sys.argv[1:] or [w for w in ALL if w not in DONE and w not in SUPPORT]
    works.sort(key=lambda w: -(D / f"works/{w}.jsonl").stat().st_size)
    got, total = {}, Counter()
    with Pool(11, initializer=init) as pool:
        for w, out, c in pool.imap_unordered(one, works):
            got[w] = out
            total += c
            print(f"{w:20} {c['entries']:7,} entries, {c['with a list']:7,} with a list: {c['teachers']:7,} teachers {c['students']:7,} students")
    if not sys.argv[1:]:
        with (D / "lists-text.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
            for w in sorted(got):
                fh.writelines(x + "\n" for x in got[w])
    else:
        import random
        for w in works:
            for x in random.Random(5).sample(got[w], min(12, len(got[w]))):
                r = json.loads(x)
                print(r["id"], *(f"\n   {g['at']} {g['open']} [{g['side'][0]}] " + " | ".join(i["n"] for i in g["items"]) for g in r["lists"]))
    print(dict(total), f"[{time.time() - t0:.0f}s]")


if __name__ == "__main__":
    main()
