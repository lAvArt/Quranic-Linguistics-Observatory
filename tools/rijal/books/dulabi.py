# -*- coding: utf-8 -*-
"""
al-Dulabi (d. 310), al-Kuna wa-l-asma: one record per man listed — no model.

The book gives men by their kunya, in three stretches: Companions known by the
kunya, Companions known by the name, then the Successors and all after them.
In each chapter comes first the list, one man to a line ("### $ * وأبو سلمة
حماد بن سلمة ."), and under it the proofs: words of Yahya b. Maʿin, Ahmad and
others, and numbered hadiths in whose chain one of the listed men stands with
his kunya. Among the Companions most men also have a heading of their own.

How it is cut
  - every list line is a record; the name is the kunya and what follows it, up
    to the first comma or verb;
  - a Companion's own heading, with all that stands under it, is joined to his
    list line in the same chapter (same kunya, no clash of names); without such
    a line it is a record by itself;
  - a passage under a list goes to the listed man it names: his kunya must stand
    beside his name, or he be named and then addressed by it ("يا أبا محمد"); the
    kunya alone is enough only where one man of the chapter bears it;
  - a critic's statement on somebody the list lacks ("أبو حفص العبدي ليس بشيء")
    is a record of its own (`form: "statement"`).
What is left out: the opening chapters on the Prophet's own names and kunya, the
chains of transmission of the book itself, chapter titles, and passages that
name no listed man, or several alike. Men who only stand in a chain get nothing.

deaths/births are read from the list lines and the critics' words, not from the
numbered hadiths, where the year is mostly somebody else's.

Writes .rijal-sources/derived/works/dulabi.jsonl (OpenITI text, outside git).

Usage:
    python -X utf8 tools/rijal/books/dulabi.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated, fold  # noqa: E402
from split_works import NAZIL, RUN_ON, STOP, TAIL, VERDICT, digits, first_words  # noqa: E402

REPO = Path(__file__).resolve().parents[3]
SRC = REPO / ".rijal-sources" / "openiti"
OUT = REPO / ".rijal-sources" / "derived" / "works" / "dulabi.jsonl"
WORK = "dulabi"

PAGE = re.compile(r"PageV(\d+)P(\d+)")
FOLIO = re.compile(r"\bms\d+\b|\(\s*\d+\s*/\s*\d+\s*\)|@Q[BE]@|%~%|\^")
HONOUR = re.compile(r"رضي الله (?:تعالى )?(?:عنهما|عنهم|عنها|عنه)|رضي الله|صلى الله عليه وسلم|عليه السلام")
GROUP = re.compile(r"كنيته|كنية من|باب|حرف|المفاريد|ذكر |أبو العنبس، وأبو العنبر")
NUMBERED = re.compile(r"^\[?\s*\d+\s*-")
REPORT = re.compile(r"^(?:و\s?)?(?:أخبرنا|أخبرني|حدثنا|حدثني|سمعت|أنبأ|أنبأنا)\s")
# what ends a name here besides the marks of split_works
ENDS = re.compile(
    r"\s(?=(?:و?يحدث|تحدث|و?يرو[يى]|عنه|خرج|رو[يى]|رواه|حدثنا|حدثني|حدثه|أخبرنا|أن|أنه|الذي|الذين|التي|كناه|قاله|كنيته|وكنيته|ويكنى|يكنى|كان|وكان|"
    r"وكذا|هكذا|هذا|وليس|ليس|أظنه|أراه|اسمه|واسمه|واسم|وهو|هو|ويقال|يقال|وقيل|لا|ما|لم|ثقة|ثبت|صدوق|ضعيف|ضعفه|منكر|سمعه|"
    r"قاضي|أصله|سكن|ينزل|نزل|من|في|رحمه|ومن معه|وغيره|لقي|شهد|صلى|كوفي|بصري|مدني|مديني|مكي|شامي|واسطي|مصري|حمصي|حراني|"
    r"خراساني|دمشقي|جزري|بغدادي|رازي|يماني|ختن|سماه|بدري|هجيمي|سألت|سأل|بلغني|مررت|يقولون|ويقول|يقول|قال|مات|أيضا|آخر|يا|وعندي|أخبرني|إذا|قد|وقد)(?:\s|$))")
KIN = re.compile(r"\s(?=(?:والد|جد|أخو|أخي|خال|عم|ابن أخي|ابن عم|ابن أخت|زوج)\s)")
# "واسمه: X", with at most two words before it ("هو بكائي اسمه …")
NAMED = re.compile(r"^(?:(?!عن|والد|جد|أخو)\S+\s){0,2}?و?اسمه\s*:?\s+")
OWN_W = {"وهب", "وكيع", "واثلة", "وائل", "ورقاء", "وابصة", "وليد", "وحشي", "واصل", "وديعة", "ورد", "وبرة", "وضاح", "وهيب", "وقاء",
         "وقدان", "وثاب", "وداع", "وساج", "وردان"}
NOT_ISM = {"ابو", "ابن", "بن", "مولي", "والد", "جد", "اخو", "خال", "عم", "صاحب", "جار", "ختن", "رجل", "شيخ", "غير", "سمع", "روي", "عن"}


def words(s: str) -> list[str]:
    """Folded words; ابن and بن are one, and the cases of أبو are one."""
    out = []
    for w in re.findall(r"[ء-ي]+", fold(re.sub(r"\bأبو(?=ال)", "أبو ", s).replace("ؤ", "و"))):
        if w == "الله" and out and out[-1] == "عبيد":  # one word, or عبيد is taken for عبيد الله
            out[-1] = "عبيدالله"
            continue
        if out and out[-1] == "ابو" and w.startswith("ال") and len(w) > 4:
            w = w[2:]  # أبو المحجل and أبو محجل
        w = {"ابن": "بن", "ابا": "ابو", "ابي": "ابو", "وابو": "ابو", "وابي": "ابو", "وابا": "ابو", "يابا": "ابو"}.get(w, w)
        out.append(w)
    return out


def parts(name: str) -> tuple[list[str], list[str]]:
    """(kunya, the rest) of a name, folded: ([سلمه], [حماد, بن, سلمه])."""
    w = words(name)
    at = next((i for i, x in enumerate(w) if x == "ابو" and (i == 0 or w[i - 1] != "بن")), None)
    if at is None or at + 1 >= len(w):
        return [], w
    n = len(ism(w[at + 1:]))
    return w[at + 1: at + 1 + n], w[:at] + w[at + 1 + n:]


def core(rest: list[str]) -> list[str]:
    """The name without by-names set before it: الحنفي قيس بن عباية."""
    i = next((i for i, x in enumerate(rest) if not is_nisba(x)), 0)
    return rest[i:]


def ism(rest: list[str]) -> list[str]:
    return rest[: 2 if rest[:1] == ["عبد"] else 1]  # عبد الله is two words here


def upto_father(r: list[str]) -> list[str]:
    """Ism, بن and the father's own name, two words in "محمد بن عبد الله"."""
    n = len(ism(r))
    if len(r) < n + 2 or r[n] != "بن":
        return []
    return r[: n + 1 + len(ism(r[n + 1:]))]


def depth(a: dict, w: list[str]) -> int:
    """How many words of the listed name stand together in w."""
    return next((n for n in range(len(a["r"]), 0, -1) if find(w, a["r"][:n]) >= 0), 0)


def is_nisba(w: str) -> bool:
    """A by-name with the article (البصري, الشاعر), not an ism such as الحسن."""
    return w.startswith("ال") and (w.endswith("ي") or w not in FIRST)


FIRST: set[str] = set()  # how names open, folded; filled in main
KIN_WORD = re.compile(r"^\s*[،:]?\s*((?:والد|جد|أخو|أخي|خال|عم|صاحب|مولى|شيخ من|ابن أخي|ابن عم|ابن أخت|زوج)\s.+)$")


def find(hay: list[str], needle: list[str]) -> int:
    n = len(needle)
    return next((i for i in range(len(hay) - n + 1) if hay[i: i + n] == needle), -1) if n else -1


def cut_name(s: str) -> str:
    s = " " + s + " "
    # أسلم and سكن are names here as well as verbs
    s = re.sub(r"\sأسلم(?=\s(?!قبل|يوم|مع|قديما|عام))", " أسل_م", s)
    s = re.sub(r"\sسكن(?=\s+(?:بن|أبو|أبي)\s)", " سك_ن", s)
    s = re.sub(r"(?<=\sمولى )ولد(?=\s)", "ول_د", s)
    for rx in (ENDS, STOP, VERDICT, RUN_ON):
        s = rx.split(s)[0] + " "
    return s.replace("_", "").strip(" -:*.")


def name_of(line: str) -> str:
    """The name in a list line, a heading or a critic's sentence."""
    s = HONOUR.sub(" ", re.sub(r"[\[\]()*'\"]", " ", line))
    s = re.sub(r"\s+", " ", s).strip(" .،:-")
    s = re.sub(r"^\d+\s*-\s*", "", s)
    s = re.sub(r"^(?:قال|وقال)(?:\s\S+){0,2}?\s*:\s*", "", s)
    s = re.sub(r"^و\s+", "", s)
    s = re.sub(r"\sو\s+(?=اسمه\s)", " و", s)  # "القراظ [ و ] اسمه دينار"
    s = re.sub(r"^و?(?:اسم|كنية|حديث(?=\s+أب[يو]\s))\s+", "", s)
    s = re.sub(r"^(?:و?أبي|وآبي|أو)\s(?!بن\s)", lambda m: m.group(0) if "آ" in m.group(0) else "أبو ", s)
    w = s.split(" ")[0]
    if w.startswith("و") and w not in OWN_W and len(w) > 2:
        s = s[1:]
    s = re.sub(r"^(?:أبو|ابو)(?=\s)", "أبو", s)
    s = re.sub(r"^أبو(?=[ء-ي]{3,}\s)", "أبو ", s)  # "أبولاس", "أبوالأصبغ"
    s = re.sub(r"\sهو(?=ال)", " هو ", s)
    s = re.sub(r"\s:", ":", s)
    segs = re.split(r"\s*[،.؟]\s*", s)
    first = segs[0]
    # "أبو نملة، واسمه: عمارة بن معاذ" and "أبو المليح اسمه: عامر بن أسامة"
    head = cut_name(first.replace(":", " : "))
    after = re.sub(r"\s+", " ", first.replace(":", " : ")).strip()[len(head):].strip(" :")
    name = re.sub(r"\s*:\s*", " ", head)
    k, rest = parts(name)
    if k and not [x for x in rest if not is_nisba(x)]:
        more = ""
        for t in [after] + segs[1:4]:
            m = NAMED.match(t)
            if m:
                more = cut_name(t[m.end():].replace(":", " "))
                break
        if not more:
            for t in [after] + ([] if after else segs[1:2]):  # "هو خالد بن طهمان"; "أبو جزء، عميرة بن كوهان"
                t2 = re.sub(r"^و?هو\s*:?\s+", "", t)
                w = fold(t2.split(" ")[0])
                named = re.match(r"[ء-ي]+\s(?:[ء-ي]+\s)?بن\s", t2) and not w.startswith("و")
                if w not in NOT_ISM and (w in FIRST and t2 != t or named):
                    more = cut_name(t2.replace(":", " "))
                    break
        if more and words(more) and words(more)[0] not in ("بن", "ابو", "مولي", "رجل", "شيخ", "كنيته"):
            name += " " + more
        if not parts(name)[1]:  # nothing but the kunya: "والد عمير بن سعد" tells who he is
            m = KIN_WORD.match(after or (segs[1] if len(segs) > 1 else ""))
            if m:
                w = m.group(1).split(" ")
                name += " " + w[0] + " " + cut_name(" ".join(w[1:]).replace(":", " "))
    elif not k:
        # "سعد بن أبي وقاص، أبو إسحاق"; "نافع بن جبير كنيته أبو محمد"
        for t in [after] + segs[1:3]:
            m = re.match(r"(?:و?هو\s+)?(?:و?كنيته|و?يكنى)?\s*:?\s*(أب[واي]\s.+)$", t)
            if m:
                name += " " + cut_name(re.sub(r"^أب[اي]", "أبو", m.group(1)))
                break
    if any(not is_nisba(x) and x not in ("والد", "جد", "اخو", "اخي", "خال", "عم", "بن", "زوج", "صاحب", "شيخ") for x in parts(name)[1][:1]):
        name = KIN.split(name)[0]
    if "أبو " not in name and not re.search(r"(?:بن|مولى) أب[اي]\s\S+$", name):
        name = re.sub(r"\bأب[اي]\s(?=\S+$)", "أبو ", name)
    w = name.split(" ")  # "أبو حسان ويزيد الرقاشي": the next man
    for i in range(2, len(w)):
        if w[i].startswith("و") and w[i] not in OWN_W | {"والد"} and fold(w[i][1:]) in FIRST and w[i - 1] not in ("بن", "ابن", "عبد", "أبي", "أبو"):
            name = " ".join(w[:i])
            break
    return TAIL.sub("", re.sub(r"\s+", " ", name)).strip(" -:")


def subject(note: str, first: set[str]) -> str:
    """Whom a critic's statement is about: the first place, at its opening or
    after "قال" / "يقول", where a man is named together with his kunya."""
    s = re.sub(r"\s+", " ", re.sub(r"[\[\]]", " ", note)).strip()
    starts = [0] + [m.end() for m in re.finditer(r"(?:(?:قال|يقول|يقولان|يحيى|معين|آخر|أبي|أبيه)\s?[:،]|(?:يقول|قال|معين))\s+", s)]
    for a in starts:
        t = s[a:]
        w = t.split(" ")[0]
        t = re.sub(r"^(أبو \S+(?: \S+)?) (?:أيضا|آخر|الآخر،?|هذا)\s", r"\1 ", t)
        clause = re.split(r"[.،؟]", t)[0]
        said = re.search(r"قال:?\s+$", s[:a])
        if said and ":" in clause and not re.match(r"و?(?:اسم|كنية)\s", t) and not re.search(r"اسمه|كنيته|هو", clause.split(":")[0]) and fold(clause.split(":")[1].strip().split(" ")[0]) not in FIRST:
            continue  # "قال أبو بكر: …" — the speaker
        if said and ":" not in said.group(0) and (a < 8 and re.match(r"أبو [^.]*?[،:]", t) or not re.match(r"و?(?:أبو|اسم|كنية)\s", t)):
            continue
        if re.match(r"أبو (?:حفص|الفضل|بشر|عبد الرحمن)\s?[،:]", t):  # the speaker, not the subject
            continue
        if re.match(r"و?أبو\s", t) or re.match(r"(?:و?اسم\s+أبي|و?كنية)\s", t):
            pass
        elif (m := re.match(r"((?:[ء-ي]+\s){1,7}?)(?:هذا\s)?(?:و?كنيته|يكنى)\s?:?\s(أب[وا]\s.+)$", t)) and cut_name(m.group(1)) == m.group(1).strip():
            t = m.group(1) + "كنيته " + m.group(2)
        elif w in first or w[1:] in first and w.startswith("و"):
            m = re.search(r"\s(?:و?كنيته|يكنى)?\s*:?\s*أب[وا]\s", clause)
            if not m or not re.fullmatch(r"(?:(?:و?[ء-ي]+)\s*){1,8}", clause[: m.start()]) or \
                    cut_name(clause[: m.start()]) != clause[: m.start()].strip():
                continue
        else:
            continue
        n = name_of(t)
        k, rest = parts(n)
        if k and rest and rest[0] not in ("مولي", "صاحب", "والد"):
            return n
    return ""


def split_note(note: str, first: set[str]) -> list[str]:
    """Two statements run together, "… يزيد بن حميد، قال: وأبو تحيى حكيم بن سعد"."""
    out = [note]
    for m in reversed(list(re.finditer(r"(?<=[.،\]])\s(?=(?:و?قال:?\s+)?وأبو\s|و?اسم أبي\s|و[ء-ي]+ (?:[ء-ي]+ ){1,5}كنيته\s|سمعت العباس|\[?\s?حدثنا العباس)", note))):
        a, b = out[0][: m.start()], out[0][m.end():]
        if subject(a, first) and subject(b, first):
            out[0:1] = [a, b]
    return out


def same(a: dict, name: str) -> bool:
    """Same kunya and the names do not clash (one may lack the ism)."""
    k, r = parts(name)[0], core(parts(name)[1])
    if not k or k != a["k"]:
        return False
    if not r or not a["r"]:
        return True
    ra, rn = parts(a["name"])[1], parts(name)[1]
    for short, long in ((rn, ra), (ra, rn)):
        if all(is_nisba(x) for x in short):  # "أبو محذورة الجمحي" heads "أبو محذورة الجمحي: سمرة بن معير"
            return short[0] in long
    ia, ib = ism(a["r"]), ism(r)
    return ia == ib or bool(find(r, ia) >= 0 or find(a["r"], ib) >= 0)


def mentions(a: dict, w: list[str], alone: bool, hadith: bool) -> int:
    """How surely the passage (folded words w) names the listed man: 3 kunya next to
    the name with the father's name (anywhere, in a critic's words), 2 kunya beside the ism, 1 the kunya alone."""
    k, r = a["k"], a["r"]
    kun = ["ابو"] + k
    at = [i for i in range(len(w) - len(kun) + 1) if w[i: i + len(kun)] == kun and (i == 0 or w[i - 1] != "بن")]
    if not k or not at:
        return 0
    i = ism(r)
    if i:
        full = upto_father(r)
        if full:
            f = find(w, full)
            for p in at if f >= 0 else []:
                gap = w[f + len(full): p] if p > f else w[p + len(kun): f]
                # side by side in the chain, or addressed: "سعيد بن المسيب … يا أبا محمد"
                if not hadith or len(gap) <= 6 and not {"عن", "قال", "حدثنا", "ثنا"} & set(gap) or p > f and w[p - 1] == "يا":
                    return 3
        for p in at:
            q = p + len(kun) + len(i)
            if w[p + len(kun): q] == i:
                # another man if the father's name differs
                if full and w[q: q + 1] == ["بن"] and w[q + 1: q + len(full) - len(i)] != full[len(i) + 1:]:
                    continue
                return 2
            if p > len(i) and w[p - len(i): p] == i and w[p - len(i) - 1] != "بن":
                return 2
            j = p - 2 - len(i)
            if not full and p >= 2 and w[p - 2] == "بن" and j >= 0 and w[j: p - 2] == i and w[j - 1: j] != ["بن"]:
                return 2  # listed as "مكي", in the chain "مكي بن إبراهيم أبو السكن"
    if alone:
        nxt = [w[p + len(kun)] if p + len(kun) < len(w) else "" for p in at]
        if any(x in LINK or x in r for x in nxt):
            return 1
    return 0


LINK = {"", "قال", "عن", "ان", "انه", "يقول", "وهو", "هو", "هذا", "حدثنا", "ثنا", "سمع", "سمعت", "الذي", "يروي", "وكان", "كان", "اخبرنا", "ثقه", "روي", "يحدث"}


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    first = first_words() | {"مسلم", "أسلم", "ضريب", "عائذ", "ماهان"}
    FIRST.update(fold(w) for w in first)
    raw = next(SRC.glob("0310IbnAhmadDulabi.KunaWaAsma*")).read_text(encoding="utf-8").split("#META#Header#End#")[1].splitlines()
    # paragraphs, each with the page it opens on: the marker closes its page
    paras: list[list] = []
    for line in raw:
        if line.startswith("~~") and paras:
            paras[-1][0] += " " + line[2:]
        elif line.strip():
            paras.append([line, None])
    page = (3, 1205)
    for p in reversed(paras):
        m = PAGE.findall(p[0])
        if m:
            page = (int(m[0][0]), int(m[0][1]))
        p[1] = page
        p[0] = clean(FOLIO.sub(" ", PAGE.sub(" ", p[0])))

    recs: list[dict] = []
    stats: Counter = Counter()
    total = 0

    def new(line: str, name: str, pg, section, kind=None) -> dict:
        k, r = parts(name)[0], core(parts(name)[1])
        a = {"name": name, "k": k, "r": r, "line": line, "notes": [], "page": pg, "section": list(section), "kind": kind, "headed": False}
        recs.append(a)
        return a

    zone = 0  # 1 Companions, 2 the rest
    sections: dict[int, str] = {}
    chapter: list[dict] = []  # men of the running chapter
    person = None  # the Companion whose heading we stand under
    mixed = False
    for text, pg in paras:
        if not text.startswith("### $"):
            body = re.sub(r"^#+\s*\|*\s*", "", text)
        else:
            body = re.sub(r"^### \$\s*(?:و\s)?\s*\*?\s*", "", text)
        total += len(body)
        if text.startswith("### |"):
            lv = len(re.match(r"### (\|+)", text).group(1))
            if "ذكر المعروفين بالكنى" in body:
                zone = 1
            elif "أول أخبار التابعين" in body:
                zone, person, chapter = 2, None, []
            if not body or "وغيره" in body and zone == 2 and not GROUP.search(body):
                continue
            opening = zone == 0 and re.match(r"(?:اسم أبي بكر|كنية (?!رسول))", body)
            if zone == 2 or zone == 0 and not opening or GROUP.search(body) and not (body.startswith("كنية ") and "كنية من" not in body):
                title = HONOUR.sub("", re.sub(r"[\[\]()]", " ", body))
                sections = {k: v for k, v in sections.items() if k < lv}
                sections[lv] = re.sub(r"\s+", " ", title).strip()
                person = None
                if zone != 1 or re.search(r"ابتد|أول كنيته", body):
                    chapter = []
                continue
            name = name_of(body)
            k = parts(name)[0]
            men = [a for a in chapter if not a["headed"] and a["kind"] is None and same(a, name)]
            exact = [a for a in men if a["r"] and ism(a["r"]) == ism(core(parts(name)[1]))]
            alike = [a for a in chapter if a["k"] == k and a["kind"] is None]
            hit = exact[0] if exact else men[0] if len(men) == 1 and men[0]["r"] and parts(name)[1] else men[0] if len(men) == 1 and len(alike) == 1 else None
            if hit is None and len(alike) == 1 and not alike[0]["headed"] and k and find(words(body), ism(alike[0]["r"])) >= 0:
                hit = alike[0]
            sec = [sections[x] for x in sorted(sections) if x < lv]
            if hit is None:
                hit = new(body, name, pg, sec)
                chapter.append(hit)
                stats["heading only"] += 1
            else:
                hit["notes"].append((body, False))
                if len(name.split()) > len(hit["name"].split()):
                    hit["name"] = name
                    hit["k"], hit["r"] = parts(name)[0], core(parts(name)[1])
                stats["heading joined"] += 1
            hit["headed"] = True
            person, mixed = hit, "ومن معه" in body
            continue
        if text.startswith("### $") and not REPORT.match(re.sub(r"^[\[\s]+", "", body)):
            person = None
            if re.match(r"\[?\s*من كنيته", body):
                continue
            if re.match(r"(?:روى|يروي) عنه", body) and chapter:  # a line broken off from the one above
                chapter[-1]["notes"].append((body, False))
                continue
            # two men on one line: "وأبو عبيد، وأبو عبيدة جد مالك بن عبيدة."
            two = re.fullmatch(r"([^،:.]+?)،?\s+(و\s?أبو\s[^،:.]+)\.?", body)
            for piece in ([two.group(1), two.group(2)] if two and re.match(r"و?أبو\s", two.group(1)) and (len(two.group(1).split()) < 4 or "،" not in body) else [body]):
                chapter.append(new(piece, name_of(piece), pg, [sections[x] for x in sorted(sections)]))
                stats["list line"] += 1
            continue
        if zone == 0 and not person:
            stats["left out: the Prophet, the book's own chain"] += 1
            continue
        # a passage under a list or a heading
        num = bool(NUMBERED.match(body))
        for note in [body] if num else split_note(body, first):
            who = "" if num else subject(note, first)
            if person and not mixed:
                k = parts(who)[0] if who else []
                if who and k != person["k"] and ism(core(parts(who)[1])) != ism(person["r"]) and find(words(person["line"]), ism(core(parts(who)[1]))) < 0:
                    other = [a for a in chapter if a is not person and same(a, who)]
                    other = [a for a in other if ism(a["r"]) == ism(core(parts(who)[1]))] or other
                    if other:
                        other[0]["notes"].append((note, num))
                        stats["passage to another man"] += 1
                    else:
                        chapter.append(new(note, who, pg, [sections[x] for x in sorted(sections)], "statement"))
                        stats["statement"] += 1
                    continue
                person["notes"].append((note, num))
                stats["passage under a heading"] += 1
                continue
            target = None
            if who:
                k, r = parts(who)[0], core(parts(who)[1])
                men = [a for a in chapter if a["k"] == k and a["r"] and ism(a["r"]) == ism(r)]
                n = len(ism(r))
                father = upto_father(r)
                men = [a for a in men if father and upto_father(a["r"]) == father] or \
                      [a for a in men if (not father or a["r"][n: n + 1] != ["بن"]) and (len(men) == 1 or a["r"] == r)]
                if not men and all(is_nisba(x) for x in r):  # "أبو سلمة الحمصي": by nisba
                    men = [a for a in chapter if a["k"] == k and r[0] in parts(a["name"])[1]]
                    men = men if len(men) == 1 else []
                if men and not re.search(r"أب[وي] \S+ الآخر", note):
                    target = max(men, key=lambda a: depth(a, r))
            if target is None and not who:
                w = words(note)
                alone = Counter(tuple(a["k"]) for a in chapter)
                score = [(mentions(a, w, alone[tuple(a["k"])] == 1, num), a) for a in chapter]
                top = max((s for s, _ in score), default=0)
                best = [a for s, a in score if s == top] if top else []
                if top == 3 and len(best) > 1:  # one ism and one father: the longer match
                    far = max(depth(a, w) for a in best)
                    best = [a for a in best if depth(a, w) == far]
                if best and len({(tuple(a["k"]), tuple(ism(a["r"]))) for a in best}) == 1 and \
                        (top != 2 or len({tuple(a["r"][:4]) for a in best}) == 1):
                    target = best[0]
                elif best:
                    stats["passage left: several men"] += 1
                    continue
            if target is not None:
                target["notes"].append((note, num))
                stats["passage to a listed man"] += 1
            elif who:
                chapter.append(new(note, who, pg, [sections[x] for x in sorted(sections)], "statement"))
                stats["statement"] += 1
            else:
                stats["passage left: names no listed man" + (" (numbered)" if num else "")] += 1

    seen: Counter = Counter()
    kept = 0
    OUT.parent.mkdir(parents=True, exist_ok=True)
    recs.sort(key=lambda a: a["page"])
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for a in recs:
            body = "\n".join([a["line"]] + [n for n, _ in a["notes"]])
            scan = [a["line"]] + [n for n, hadith in a["notes"] if not hadith]
            base = f"{WORK}-v{a['page'][0]:02d}-p{a['page'][1]}"
            seen[base] += 1
            nz = NAZIL.search(a["line"][:600])
            rec = {"id": base + (f"-{seen[base]}" if seen[base] > 1 else ""), "work": WORK, "num": None,
                   "vol": a["page"][0], "page": a["page"][1], "female": bool(re.match(r"أم\s|\S+ بنت\s", a["name"])), "sigla": [],
                   "name": a["name"], "header": a["line"][:300], "section": a["section"], "nazil": nz.group(1) if nz else None}
            for side, rx in (("deaths", DEATH_RE), ("births", BIRTH_RE)):
                rec[side] = dated(scan, rx)[:8]
                have = {d["year"] for d in rec[side]}
                rec[side] += [d for d in digits(scan, rx, False)[:4] if d["year"] not in have]
            if a["kind"]:
                rec["form"] = a["kind"]
            rec["chars"], rec["text"] = len(body), body
            kept += len(body)
            stats["no name"] += not a["name"]
            stats["deaths"] += bool(rec["deaths"])
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
    print(f"{WORK} {len(recs):,} records, {kept / total:.3f} of the text")
    for k, v in stats.items():
        print(f"  {k}: {v:,}")


if __name__ == "__main__":
    main()
