# -*- coding: utf-8 -*-
"""
Split al-Fasawi (d. 277), al-Maʿrifa wa-l-tārīkh, into one record per person or
per statement about a person — no model.

The book has four kinds of text, and each is cut in its own way:
  1. Annals (years 135-241, and what later books quote from the lost volume,
     years 11-134): one record for each death notice. The heading gives the
     year (`death_range`). A notice that lists several dead gives one record for
     each, with the same text.
  2. People under a heading of their own (Companions, Successors by town and
     clan, "ومنهم: …"): one record to a heading, with all that stands under it.
  3. Long chapters on one man ("[أخبار …]", mostly the editor's headings). They
     drift to other people, so only the reports that name the man are kept.
  4. Everything else (chapters by town, weak narrators, names and kunyas): one
     record for each short statement about a named person: a verdict, "اسم أبي
     فلان …", an answer to "سألته عن فلان", a death with its year, "كان فلان …".
`form` tells them apart: obituary, entry, chapter, statement.

Left out: hadith and reports that say nothing of a narrator, political events,
letters, the sīra and the Kitāb al-sunna quotations, and list lines whose name
the script cannot read safely.

The text is third-party (OpenITI) and stays outside git.

Usage:
    python -X utf8 tools/rijal/books/fasawi.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from arabic_numbers import years_in  # noqa: E402
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated, fold  # noqa: E402

REPO = Path(__file__).resolve().parents[3]
SRC = next((REPO / ".rijal-sources" / "openiti").glob("0277IbnSufyanFasawi.Macrifa*"))
D = REPO / ".rijal-sources" / "derived"
OUT = D / "works" / "fasawi.jsonl"

FOLIO = re.compile(r"[(\[]\s*(?:ق\s*)?\d+\s*[أب]\s*[)\]]")
PAGE = re.compile(r"PageV(\d+)P(\d+)")
END = re.compile(r"[.؟!:»]\s*(?:\[\d+\]\s*)*[.»]?\s*$")

# --- how names are read -------------------------------------------------------
NOT_ISM = set("""كان كانت سنة قال رجل ابن بن من عن في على إلى ما لا لم هو هي هذا ثم أو أن إن قد كل بعض غير مثل يوم حديث
شيخ ثقة ضعيف صاحب مولى أخو أخت أخي امرأة عم خال جد والد ولد بنو بني أهل أول آخر رسول نبي الله النبي قوم ناس أصحاب
جاء خرج دخل كنت كنا قلت سألت سمعت رأيت حدثنا حدثني أخبرنا وقد وهو ولم ومن وما وكان وقال فقال اسم اسمه مات توفي قتل
ليس له لها عنه منه فيه بها به ذلك تلك أنا نحن أنت بيت باب كتاب ولي قاضي أمير جعل أخذ ذكر روى يروي صلى سلم رضي رحمه
كوفي بصري مكي مدني شامي مصري واسطي عند بعد قبل بين أي أبي أبو أبا أم عبد عبيد شهر حج نا ثنا أنا جدي أبيه أمه عمه
أحد إحدى رجلا امرأته يقال يعني لما حين حتى إذا كما فلان وفلان والله غزا سئل كنية رأى سمع""".split()) - {"عبيد"}
LAQAB_STOP = set("الذي التي الذين الى إلى إلا الا الحديث اليوم الناس الله النبي الرجل القرآن السنة الليل الليلة القوم الصلاة "
                 "العلم الكتاب الرسول المسلمين الآن الآخر الغالب الجنة النار المسجد الشمس الدنيا اللهم الأول الثقات "
                 "اليمن الشام العراق الكوفة البصرة المدينة الجزيرة الحجاز".split())
NUMBER = set("ثلاث أربع خمس ست سبع ثمان ثماني تسع عشر عشرين ثلاثين أربعين خمسين ستين سبعين ثمانين تسعين مائة إحدى اثنتين اثنين ثنتين نيف بضع كم".split())
LINK = {"مولى", "أخو", "أخي", "أخا", "أخت", "صاحب", "امرأة", "مؤذن", "قاضي", "كاتب", "خادم", "حليف", "زوج", "جد"}
KUNYA = {"أبو": "أبو", "أبي": "أبو", "أبا": "أبو", "ابو": "أبو", "ابا": "أبو", "ابي": "أبو", "أم": "أم", "ام": "أم"}
SON = {"بن", "ابن", "بنت", "ابنة", "ابني"}
NASAB_AL = re.compile(r"^ال[ء-ي]{2,}$")
TOK = re.compile(r"[ء-ي]+|[^\sء-ي]+")
ISM: set[str] = set()


def load_isms() -> set[str]:
    """Words that open names, from the sister books: "X بن …"."""
    c: Counter = Counter()
    for w in ("kashif", "tahdhib", "jarh", "kabir", "ibnhibban_thiqat", "isaba"):
        p = D / "works" / f"{w}.jsonl"
        if not p.exists():
            continue
        with p.open(encoding="utf-8") as fh:
            for l in fh:
                n = json.loads(l)["name"].split()
                if len(n) > 1 and (n[1] in ("بن", "ابن", "بنت") or n[1].startswith("ال") and n[1].endswith("ي")):
                    c[n[0]] += 1
    out = {w for w, k in c.items() if k >= 2 and len(w) > 2 and not w.startswith("ال")} | {"أبي", "حي"}
    out |= {"مكحول", "الحسن", "الحسين", "العباس", "الحارث", "الفضل", "القاسم", "الوليد", "الربيع", "الزبير", "الضحاك",
            "الأسود", "الأشعث", "الحكم", "الحجاج", "النعمان", "المغيرة", "المختار", "البراء", "العلاء", "الهيثم", "المعلى",
            "السري", "السائب", "الأصبغ", "الليث", "الأحنف", "المسور", "المطلب", "النضر", "المنهال", "المسيب", "المثنى", "الصلت",
            "المنذر", "الأوزاعي", "الأعمش", "الزهري", "الشعبي", "قتادة", "نافع", "طاوس", "طاووس"}
    # "وسعيد" in a list is "and Saʿid": a و belongs to the name only in these
    waw = set("وهب وكيع وائل واصل ورقاء وقاص واقد وبرة واثلة وهيب وابصة وحشي وراد واسع وداعة وفاء والان وقدان وضاح وديعة وهبان واهب ورد وازع".split())
    out = {w for w in out if not w.startswith("و")} | waw
    return out - NOT_ISM - {"اصل", "ائل", "كيع"}


def is_ism(w: str) -> bool:
    return w in ISM or (len(w) > 4 and w.endswith("ا") and w[:-1] in ISM and w[:-1] + "ا" not in ISM)


def words(s: str) -> list[tuple[str, int, int]]:
    return [(m.group(0), m.start(), m.end()) for m in TOK.finditer(s) if m.group(0) not in ("[", "]")]


def name_at(s: str, loose: bool = False) -> tuple[str, int]:
    """The name that opens `s`, and where it ends. "" if none opens it.
    `loose`: `s` comes from a list of names, so an unknown ism is taken too."""
    t = words(s)
    out: list[str] = []
    i, end, last = 0, 0, ""

    def group(i: int) -> int:
        """Length of one name element at i: عبد X, أبو X, أبو عبد X, X."""
        if i >= len(t):
            return 0
        w = t[i][0]
        if w in KUNYA:
            k = group(i + 1) if i + 1 < len(t) and t[i + 1][0] not in KUNYA else 0
            return 1 + k if k else 0
        if w in ("عبد", "عبيد") and i + 1 < len(t) and re.match(r"^(?:ال[ء-ي]+|رب|ربه|مناف|شمس|خير|يزيد|ياليل|يغوث)$", t[i + 1][0]):
            return 2
        if w in ("ذو", "ذي") and i + 1 < len(t):
            return 2
        if not re.fullmatch(r"[ء-ي]{2,}", w) or w in LAQAB_STOP or w in NOT_ISM and w not in ("أبي", "عبيد"):
            return 0
        return 1

    while i < len(t):
        w = t[i][0]
        n = 0
        if out and w[0] == "و" and len(w) > 3 and w not in ISM and w != "واسمه" and out[-1] not in SON:
            break  # "أبي شهاب وإسماعيل بن زكريا": "and Ismaʿil", another man
        if not out:
            if w in KUNYA:
                n = group(i)
                last = "kunya"
                if not n and w == "أبي" and i + 1 < len(t) and t[i + 1][0] == "بن":
                    n, last = 1, "ism"
            elif w == "ابن":
                k = group(i + 1) if i + 1 < len(t) and t[i + 1][0] not in NUMBER else 0
                n, last = (1 + k if k else 0), "ism"
            elif w in ("عبد", "عبيد", "ذو", "ذي"):
                n, last = group(i), "ism"
            elif is_ism(w) or (i + 1 < len(t) and t[i + 1][0] in ("بن", "بنت") and w[0] != "و" and group(i)):
                n, last = 1, "ism"
            elif loose and NASAB_AL.match(w) and w not in LAQAB_STOP:
                n, last = 1, "nisba"
            if not n:
                return "", 0
        elif w in SON:
            k = group(i + 1)
            n = 1 + k if k else 0
            last = "ism"
        elif w in KUNYA:
            n, last = group(i), "kunya"
        elif w in LINK:
            k = group(i + 1)
            # "صاحب نعيم", "مولى ابن عباس": the other man's name goes along
            if i + 1 < len(t) and t[i + 1][0] in ("ابن", "بني", "بنت", "آل", "بنو"):
                k = 1 + group(i + 2) if group(i + 2) else 0
            nxt = t[i + 1][0] if i + 1 < len(t) else ""
            if w == "صاحب" and not (nxt in KUNYA or nxt == "ابن" or is_ism(nxt) or nxt.startswith("ال")):
                k = 0
            n, last = (1 + k if k else 0), "link"
        elif w == "الله" and out[-1] in ("عائذ", "زيد", "هبة", "تيم", "عبيد", "سعد"):
            n = 1
        elif w in ("اسمه", "واسمه") and i + 1 < len(t):
            k = group(i + 1)
            if k:
                i += 1
                n, last = k, "ism"
            else:
                break
        elif NASAB_AL.match(w) and w not in LAQAB_STOP:
            n = 1
            last = "ism" if w in ISM and last == "kunya" else "nisba"
        elif w == "ثم" and last == "nisba" and i + 1 < len(t) and NASAB_AL.match(t[i + 1][0]):
            n = 2
        elif last in ("kunya", "nisba") and group(i) and out and KUNYA.get(out[0]) and not any(x in SON for x in out) and (
                w in ("عبد", "عبيد") or is_ism(w) or loose and len(w) > 2 and w[-1] != "ا" or i + 1 < len(t) and t[i + 1][0] == "بن"):
            n, last = group(i), "ism"
        if not n:
            break
        out += [x[0] for x in t[i:i + n]]
        end = t[i + n - 1][2]
        i += n
        if len(out) > 22:
            break
    if out and out[0] in KUNYA and not (out[0] == "أبي" and len(out) > 1 and out[1] == "بن"):
        out[0] = KUNYA[out[0]]
    elif out and out[0] not in ISM and out[0].endswith("ا") and out[0][:-1] in ISM:
        out[0] = out[0][:-1]
    return " ".join(out), end


def whole(name: str) -> bool:
    """More than an ism alone ("عبد الله" is an ism alone)."""
    return len(re.sub(r"^عبي?د\s", "", name).split()) > 1


def fuller(name: str, text: str) -> str:
    """An ism alone ("علي ثقة", "مات عبد الرحمن"): the fuller form, if the same text gives one."""
    if whole(name) or not name:
        return name
    for m in re.finditer(rf"(?<![ء-ي])و?({re.escape(name)})\s+(?:-\s*يعني\s+)?(?:بن|ابن)\s", re.sub(r"(?<=[ء-ي])-", " -", text)):
        s = m.string
        if not re.search(r"(?:بن|ابن|أبي|أبو|أم)\s+$", s[: m.start()]):
            # "علقمة- يعني ابن قيس النخعي-"
            return name_at(name + re.sub(r"^\s*-\s*يعني\s+ا?بن\s", " بن ", s[m.end(1):]))[0] or name
    return name


# --- the source ----------------------------------------------------------------
def tidy(s: str) -> str:
    s = clean(FOLIO.sub(" ", s))
    s = re.sub(r"\(\s*(أبي|أبو|بن|ابن)\s*\)", r"[\1]", s)
    s = re.sub(r"«\s+", "«", re.sub(r"\s+»", "»", s))
    return re.sub(r"\s+", " ", s).strip()


def read() -> list[dict]:
    """Headings and paragraphs in order. A paragraph cut by a page end is one."""
    items: list[dict] = []
    page = (1, 114)
    started = False
    for no, line in enumerate(SRC.read_text(encoding="utf-8").splitlines(), 1):
        if line.startswith("### "):
            started = True
            m = re.match(r"^### (\$+|\|+)(\S*)\s*(.*)$", line)
            if m and "EDITOR" not in line and "PARATEXT" not in line:
                items.append({"h": m.group(1), "t": tidy(m.group(3)), "raw": m.group(3), "page": page, "no": no})
        elif started and line.strip():
            if line.startswith("~~") and items and "p" in items[-1]:
                items[-1]["p"] += " " + line[2:]
            elif line.startswith("~~"):
                items.append({"p": line[2:], "page": page, "no": no})
            else:
                body = re.sub(r"^#\s?", "", line)
                prev = items[-1] if items and "p" in items[-1] else None
                if prev and re.search(r"PageV\d+P\d+\s*$", prev["p"]) and not END.search(PAGE.sub("", prev["p"]).strip()):
                    prev["p"] += " " + body
                else:
                    items.append({"p": body, "page": page, "no": no})
        for v, p in PAGE.findall(line):
            page = (int(v), int(p))
    return items


TELL = r"(?:حدثنا|حدثني|حدثناه|أخبرنا|أخبرني|أنبأ|أنبأنا|سمعت|سألت|سئل)"
CUT = re.compile(
    rf"(?<!قال)(?<!قالا)(?<!قالوا)(?<=[.»؟])\s*\.?\s+(?=«?و?{TELL}\s)|"
    r"(?<=[.»])\s*\.?\s+(?=«?و?(?:قال|روى|أخرج|أورد|ذكر)\s+(?:يعقوب|الفسوي|ابن سفيان|علي بن المديني|أحمد بن حنبل)\b)")
GOES_ON = re.compile(r"^[\-\s«(]*(?:ف[ء-ي]+|قال: (?!و?(?:حدث|سمعت|سألت|قال|أخبر))|قلت|قالت|كنت|كنا|ثم|يا|بلى|لا|نعم|إن|إنه|إنا|إني|أن|لو|هل|وإن|حتى|اللهم)\s")
LETTER = re.compile(r"[ء-ي]")


def units(items: list[dict]) -> list[dict]:
    """Paragraphs cut into statements; a paragraph that goes on with a report
    (after a colon, "فقال …") stays with it."""
    out: list[dict] = []
    for it in items:
        if "h" in it:
            out.append(it)
            continue
        text = tidy(it["p"])
        # a statement in the second half of a long paragraph may be a page on
        first = True
        for piece in CUT.split(text):
            piece = piece.strip()
            if len(LETTER.findall(piece)) < 4:
                continue
            prev = out[-1] if out and "u" in out[-1] else None
            if first and prev and (prev["u"].endswith(":") or GOES_ON.match(piece) and not is_ism(piece.strip("«-( ").split()[0])) and len(prev["u"]) < 6000:
                prev["u"] += "\n" + piece
            else:
                out.append({"u": piece, "page": it["page"], "no": it["no"]})
            first = False
    return out


# --- 1. death notices -----------------------------------------------------------
DIED = r"(?:مات|ماتت|توفي|توفيت|قتل|قتلت|هلك|هلكت|استشهد|نعي لنا)"
OBIT = re.compile(rf"(?:^|(?<=[\s«:،.\-]))[وف]?{DIED}(?:\s*-\s*يعني\s|\s+)(?:فيها\s+)?")
SUBJ = re.compile(rf"\s{DIED}(?=[\s.،])")
AFTER = re.compile(r"^[\s،»\]\-]*(?:$|[.\n(]|و?(?:في|سنة|أول|يوم|ليلة|ب[ء-ي]+|قبل|بعد|وهو|وهي|وكان|وكنيته|وولد|ومولده|ها هنا|ليال|لخمس|لست|لثلاث|"
                   r"لسبع|لأربع|لثمان|لعشر|لنصف|للنصف|غرة|آخر|رحمه|رضي|عن|على|من|و|بمكة|وصلى|مدخل|عام|زمن|قبله|فيها|كأنه|أو|وأنا|يكنى)(?![ء-ي])|و[ء-ي])")
ASIDE = re.compile(r"^\s*-[^\-\n]{1,60}-(?=\s*(?:سنة|في|يوم|ليلة)\s)")  # "الصنعاني- صنعاء الشام- سنة …"
# "ولد فلان - ويكنى أبا فلان - سنة …، وتوفي سنة …": one man, named with his birth
LIVED = re.compile(r"(?:^|(?<=[\s«:،]))و?ولد\s+(?:أبي\s+)?")
THEN_DIED = re.compile(r"[\s،]و(?:توفي|مات)\s+(?=(?:\[?سنة|في|يوم|ليلة|ل[ء-ي]+\s+(?:بقي|خل|مض))(?![ء-ي]{3}))")
PASSIVE = re.compile(r"^[\s،»]*(?:$|[.\n]|(?:في|سنة|أول|يوم|ليلة|ها هنا|رحمه|وهو|بال?[ء-ي]+|مدخل|عام)(?![ء-ي]))")
MORE = re.compile(r"^[\s،»]*و\s?(?::\s*)?(?=[ء-ي])")


def born(u: str, name: str) -> list[dict]:
    """Birth years said of him: "وولد سنة …", "مولده …", "ولد <his name> سنة …"."""
    out = []
    for m in BIRTH_RE.finditer(u):
        rest = u[m.end():]
        nm, e = name_at(rest.strip())
        if re.match(r"\s*(?:في|سنة|عام)\s", rest) or nm and set(nm.split()) <= set(name.split()):
            out += dated([u[m.start(): m.start() + 120].split("\n")[0]], BIRTH_RE)[:2]
    return [d for d in out if not d.get("partial") and d["year"] > 9][:4]


def pieces(u: str) -> list[str]:
    """"وسماك أبو زميل الحنفي. وأبو بحر الهلالي.": a line that lists several people."""
    out: list[str] = []
    for x in re.split(r"(?<=\.)\s+", u):
        y = x.lstrip("« ")
        nm, e = name_at(y)
        if not nm and y[:1] == "و":
            nm, e = name_at(y[1:])
            e += 1
        if out and not (" " in nm and not SPEAKS.match(y[e:]) and name_starts(out[0])):
            out[-1] += " " + x
        else:
            out.append(x)
    return out


def name_starts(u: str) -> bool:
    y = NAMES.sub("", u, count=1)
    return bool(name_at(y)[0] or y[:1] == "و" and name_at(y[1:])[0] or NAMED.match(y))


def obituaries(u: str, year: int | None, no: int = 0) -> list[tuple[str, dict]]:
    """[(name, fields)] for every dead person the statement names."""
    found: list[tuple[str, int, int, int]] = []  # name, its start, end of clause start
    for m in OBIT.finditer(u):
        pos = m.end()
        nm, e = name_at(u[pos:], loose=True)
        if re.search(r"(?:حتى|لما|قد|وقد|أن|منذ|يوم|هل|قبل|بعدما)\s*$", u[: m.start()]) and not re.search(r"سنة", u[pos:pos + e + 40]):
            continue
        aside = ASIDE.match(u[pos + e:])
        if not nm or not aside and not AFTER.match(u[pos + e:]):
            continue
        if "قتل" in m.group(0) and not PASSIVE.match(u[pos + e:]):
            continue
        if re.match(r"\[?أبي\]?\s", u[pos:]):  # "توفي أبي إسماعيل": the speaker's father
            nm = nm.split(" ", 1)[1]
        got = [(nm, pos)]
        pos += e
        while True:  # "مات فلان وفلان وفلان سنة …"
            k = MORE.match(re.sub(r"^\s*-[^-]*-", "", u[pos:])) if u[pos:pos + 3].strip().startswith("-") else MORE.match(u[pos:])
            if not k:
                break
            nm, e = name_at(u[pos + k.end():], loose=True)
            if not nm or nm.split()[0] in ("الي", "المدينة") or not AFTER.match(u[pos + k.end() + e:]):
                break
            got.append((nm, pos + k.end()))
            pos += k.end() + e
        found += [(n, m.start(), pos, a) for n, a in got]
    for m in SUBJ.finditer(u):  # "أن عمرو بن مهاجر مات سنة …"
        left = u[: m.start()]
        for b in reversed(list(re.finditer(r"(?:^|\sأن\s|[:.،؟«]\s*|\sو(?=[ء-ي]))", left))[-3:]):
            nm, e = name_at(left[b.end():])
            if nm and " " in nm and re.fullmatch(r"\s*(?:ثقة|قد|وقد)?\s*", left[b.end() + e:]):
                found.append((nm, m.start(), m.end(), b.end()))
                break
    for m in LIVED.finditer(u):
        nm, e = name_at(u[m.end():])
        rest = u[m.end() + e: m.end() + e + 260]
        d = THEN_DIED.search(rest) if nm else None
        if d and not re.search(rf"[.؟\n]|{DIED}\s|\sولد\s", rest[: d.start()]):
            at = m.end() + e
            found.append((nm, at + d.start(), at + d.end(), m.end()))
    out = []
    for nm, a, b, _ in found:
        nm = fuller(nm, u)
        stop = OBIT.search(u, b)
        tail = u[a: min(stop.start() if stop else len(u), b + 150)].split("\n")[0]
        deaths = dated([tail], DEATH_RE)[:2]
        if not deaths and year is None:
            continue
        rng = [year, year] if year and (deaths or no < 26119 or re.search(r"فيها|هذه السنة", u)) else None
        if not deaths and not rng:
            continue
        for d in deaths:
            if d["year"] < 10 and year and year > 100:  # "سنة ست أو سبع وستين": only the unit is written
                fit = [y for y in range(year - 6, year + 4) if y % 10 == d["year"]]
                if fit:
                    d["written"], d["year"], d["century_source"] = d["year"], fit[0], "year heading"
                    d.pop("partial", None)
            if d["year"] < 100 and year and year >= 100:
                fit = min((c + d["year"] for c in range(0, 300, 100)), key=lambda y: abs(y - year))
                if abs(fit - year) <= 15:
                    d["written"], d["year"], d["century_source"] = d["year"], fit, "year heading"
        deaths = [d for d in deaths if d["year"] > 10 or len(deaths) == 1]  # "ستين … وخمسة أشهر"
        if deaths and year and not any(d["year"] == year for d in deaths):
            rng = [deaths[0]["year"]] * 2 if deaths[0]["year"] >= 100 or year < 100 else None
        out.append((nm, {"deaths": deaths, "death_range": rng}))
    if len({n for n, _ in out}) == 1:
        out[0][1]["births"] = born(u, out[0][0])
    return out


# --- 4. statements ---------------------------------------------------------------
VERDICT = (r"(?:ثقة|ثقتان|ثبت|صدوق|لا بأس به|ليس به بأس|لا بأس بحديثه|ضعيف|ضعيفان|لين|لين الحديث|متروك|منكر الحديث|كذاب|كان كذابا|"
           r"ليس بشيء|ليس حديثه بشيء|ليس بالقوي|ليس بثقة|ليس بذاك|مجهول|صالح الحديث|مستقيم الحديث|شيخ|كوفي|بصري|مكي|مدني|مديني|شامي|مصري|"
           r"حمصي|دمشقي|واسطي|يماني|جزري|خراساني|بدري|صحابي|مشهور|قديم|شريف|ليست له صحبة|ليس له صحبة|له صحبة|لا يكتب حديثه|في حديثه لين)")
JUDGE = re.compile(rf"[\s،\-»«]+(?:وهو\s+|وهي\s+|وكان\s+|هو\s+|كان\s+|و)?{VERDICT}(?=[\s.،؛»\-)؟:\n]|$)")
BEFORE = re.compile(r"(?:^|[.:؟\n]\s*|\s(?:عن|حدثنا|ثنا|حدثني|أخبرنا|أخبرني|أنبأ|نا|أن|سمع|سمعت|قال|يقول|هو|كان|وكان|لنا)\s+)[«\-\s]*(?=[ء-ي«])")
ASKED = re.compile(r"(?:سألت|وسألت|سألته|وسألته|سئل|وسئل|سألنا|فسألته)\b[^.؟:\n]{0,60}?\sعن\s+")
WAS = re.compile(
    r"(?:(?:قال|يقول|قالت|أنه قال)\s*:?\s+|^|[.]\s+)«?(?:و?كان|و?رأيت|لم يسمع|لم يلق|لم يدرك|ولم يسمع|ما رأيت مثل|قدم علينا|لقيت|أدركت|ولد|"
    r"و?كنية|كان يكنى)\s+")
NAMES = re.compile(r"^[«\-\s]*(?:(?:قال|وقال)\s+(?:علي|أحمد|محمد|يعقوب|الفسوي|أبو يوسف|يعقوب بن سفيان|علي بن المديني)\s*:\s*)?[«\s]*(?:قال:\s*)?")
SPEAKS = re.compile(r"^[\s،\-»]*(?:قال|قالا|يقول|يحدث|حدث|حدثنا|حدثني|ثنا|عن|أن|أنه|سمع|كنا|رفعه|في قوله|إلى|على أن|أخبر|:)(?![ء-ي])")
NAMED = re.compile(r"^[«\s]*و?اسم\s+(?=(?:أبي|أبو|أم)\s)")


def statements(u: str, lists: bool) -> list[str]:
    """Names of the people a short statement is about."""
    out: list[str] = []
    s = u[NAMES.match(u).end():]
    head = s
    named = NAMED.match(head)
    if named:
        head = head[named.end():]
        nm, e = name_at(head, loose=True)
        rest = head[e:]
        more = re.match(r"^\s*(?:الذي [^:.،]*)?[:،]?\s*(?:اسمه\s+)?", rest)
        nm2, e2 = name_at(rest[more.end():], loose=True)
        if nm:
            return [nm if not nm2 or nm2 in nm else f"{nm} {nm2}"]
    for lead in (head, head[1:] if head.startswith("و") else ""):
        nm, e = name_at(lead)
        if nm:
            rest = lead[e:]
            verdict = JUDGE.match(rest)
            answer = s is not u and re.match(r"^[«\s]*قال:", u) and (not lists or re.search(r"فقلت|صلى الله", u))
            if verdict or (not answer and not SPEAKS.match(rest) and whole(nm) and len(u) < 420 and (
                    lists or re.match(r"^\s*(?:$|[.،]|واسمه|اسمه|يكنى|ويكنى|روى عنه|يروي|الذي|وهو|هو)", rest))):
                x = re.match(r"^\s*الذي [^.،]{0,60}?\sاسمه\s+", rest)
                known = name_at(rest[x.end():], loose=True)[0] if x and nm.startswith("أبو ") else ""
                out.append(f"{nm} {known}".strip())
            break
    # "حدثنا سفيان عن أجلح، كوفي ثقة": the name that ends where the verdict begins
    for m in JUDGE.finditer(u):
        left = u[: m.start()]
        for b in reversed(list(BEFORE.finditer(left))[-4:]):
            at = b.end()
            nm, e = name_at(left[at:])
            if not nm and left[at:at + 1] == "و":
                at += 1
                nm, e = name_at(left[at:])
            tail = left[at + e:]
            said = re.split(r"[.\n]", left[:at])[-1]
            if nm and re.search(r"(?:يروي|روى|وروى)\s", said) and not re.search(r"حدثنا|ثنا|حدثني", said):
                break  # "فائد، يروي عن ابن أبي أوفى، منكر الحديث": the verdict is on فائد
            if nm and re.fullmatch(r"[\s،\-«»]*(?:(?:وهو|هو|وكان)\s*)?(?:" + VERDICT + r"[\s،]*)*", tail):
                out.append(nm)
                break
    for m in ASKED.finditer(u):
        nm, e = name_at(u[m.end():])
        if nm and (" " in nm or re.match(r"\s*[؟.،:]|\s*(?:فقال|قال)", u[m.end() + e:])):
            out.append(nm)
    for m in WAS.finditer(u):
        nm, e = name_at(u[m.end():])
        if re.search(r"يلق|يسمع|يدرك", m.group(0)):  # "لم يلق أبو مخلد سمرة": سمرة is the other man
            nm = re.sub(r"^(أبو (?:عبد )?\S+(?: ال\S+)*) (?!ال)[^ ]+$", r"\1", nm)
        if nm and whole(nm) and not re.match(r"\s+(?:يقول|يقرأ|يحدث|يروي|قال)(?![ء-ي])", u[m.end() + e:]):
            out.append(nm)
    return out


PROPHETS = re.compile(r"^(?:أبو القاسم صلى|موسى بن عمران|عيسى بن مريم|عيسى ابن مريم|محمد رسول)")


# --- 2, 3. headings ----------------------------------------------------------------
TOPIC = re.compile(r"فقهاء|من جمع|شرط|العبادلة|^باب سعد|من روى|تابعي |التابعون|رواة|معرفة القضاة|رسالة|أسماء حواري|وممن سمع|وهؤلاء|ثقات|"
                   r"والحجاج|ابن سمعان|فضل أبي بكر وعمر|انقضى|آخر تراجم|ومن الأنصار|ومن الموالي|من بني|ومن بني|حديث|تراجم")
LEAD = re.compile(r"^(?:و?منهم\s*:?\s*|\*|-|باب في|باب|أول أخبار|أخبار|خبر|ما جاء في|فضائل|فضل|و\s*:|و\s(?=[ء-ي])|رجل من الأنصار يقال له|ورجل من الأنصار يقال له|[\s«])+")


def heading_names(t: str) -> list[str]:
    """Names in a heading: one as a rule, sometimes several joined by "و"."""
    t = re.sub(r"[\[\]()«»]", " ", t)
    t = LEAD.sub("", re.sub(r"\s+", " ", t).strip()).strip(" .")
    if t.startswith("و") and not is_ism(t.split()[0]):
        t = t[1:].strip()
    out = []
    while t:
        nm, e = name_at(t, loose=True)
        if not nm:
            # a heading is a name even where the ism is unknown
            if not out and len(t.split()) <= 6 and not TOPIC.search(t):
                out.append(t)
            break
        if re.match(r"\s*بن\s", t[e:]) and len(t.split()) < 9:  # an ism not known as one: "أبو عثمان بن سنة"
            out.append(t)
            break
        out.append(nm)
        k = MORE.match(t[e:])
        if not k:
            break
        t = t[e + k.end():]
    out = [re.sub(r"\s+(?:رضي|وأخباره)$", "", n) for n in out]
    return out


def keys(name: str) -> re.Pattern:
    """How a chapter refers to its man: by ism, kunya, "ابن …" or nisba."""
    w = name.split()
    pats = []
    kun = [i for i, x in enumerate(w) if x in KUNYA and (i == 0 or w[i - 1] not in SON)]
    for i in kun:
        k = r"\s+".join(map(re.escape, w[i + 1:i + (3 if w[i + 1:i + 2] in (["عبد"], ["عبيد"]) else 2)]))
        pats.append(rf"(?:أبو|أبي|أبا|ابو|ابي|ابا)\s+{k}")
    rest = [x for i, x in enumerate(w) if not any(k <= i <= k + (2 if w[k + 1:k + 2] in (["عبد"], ["عبيد"]) else 1) for k in kun)]
    if rest and rest[0] not in SON:
        if rest[0] in ("عبد", "عبيد") and len(rest) > 1:
            full = " ".join(rest[:5 if len(rest) > 3 and rest[3] in ("عبد", "أبي") else 4])
            pats.append(re.escape(full))
        else:  # the bare ism, unless another father follows
            father = rf"(?!\s+(?:بن|ابن)\s+(?!{re.escape(rest[2])}))" if len(rest) > 2 and rest[1] in SON else ""
            pats.append(rf"(?<!بن )(?<!ابن )(?<!أبي )(?<!أبو )(?<!أبا )(?<!أم ){re.escape(rest[0])}ا?(?![ء-ي]){father}")
    for a, b in zip(rest, rest[1:]):
        if a in SON and b not in ("عبد", "أبي", "عبيد"):
            pats.append(rf"(?<![ء-ي] )ابن\s+{re.escape(b)}|\sابن\s+{re.escape(b)}")
            break
        if a in SON:
            nxt = rest[rest.index(b) + 1:rest.index(b) + 2]
            pats.append(rf"\sابن\s+{b}\s+{re.escape(nxt[0]) if nxt else ''}")
            break
    pats += [re.escape(x) for x in rest[1:] if NASAB_AL.match(x) and x.endswith("ي")
             and x not in ("الأنصاري", "القرشي", "المخزومي", "النخعي", "البصري", "الليثي") and rest[rest.index(x) - 1] not in SON]
    pats += [re.escape(x) for x in rest if x in ("الأعمش", "الأوزاعي", "الزهري", "الشعبي", "النخعي")]
    return re.compile(r"(?<![ء-ي])[وفبلك]?(?:" + "|".join(p for p in pats if p) + r")(?![ء-ي])")


WOMEN = re.compile(r"^(?:أم\s|عائشة|خديجة|فاطمة|حفصة|زينب|أسماء بنت|ميمونة|مليكة|مارية|صفية|جويرية)|^(?!ابن\s)\S+\s+(?:بنت|ابنة)\s")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ISM.update(load_isms())
    us = units(read())
    total = sum(len(u.get("u", "")) for u in us)
    recs: list[dict] = []
    covered: set[int] = set()
    sections: dict[int, str] = {}
    zone = "annals"
    year: int | None = None
    entry: dict | None = None   # the open person heading
    waiting: list[dict] = []    # headings with no text of their own yet

    def add(kind: str, name: str, text: str, page: tuple, sect: list[str], no: int, **more) -> None:
        name = re.sub(r"\s+", " ", name).strip(" .،-")
        rec = {"id": "", "work": "fasawi", "num": None, "vol": page[0], "page": page[1] + 1, "female": bool(WOMEN.search(name)),
               "sigla": [], "name": name, "header": text.replace("\n", " ")[:300], "section": sect, "nazil": None}
        text = re.sub(r"\s*(?<![ء-ي])و?منهم\s*:[\s\-]*$|\n\s*ومنهم\W*$", "", text)  # it opens the next person
        paras = text.split("\n")
        rec["deaths"] = more.pop("deaths", None)
        if rec["deaths"] is None:
            rx = keys(name)
            rec["deaths"] = [d for p in paras for n, f in obituaries(p, None) if rx.search(n) for d in f["deaths"]][:8]
        rec["births"] = more.pop("births", None) or (born(text, name) if kind == "statement" else [])
        if more.get("death_range"):
            rec["death_range"] = more["death_range"]
        rec["form"], rec["chars"], rec["text"] = kind, len(text), text
        rec["_no"] = no
        recs.append(rec)

    def close() -> None:
        nonlocal entry
        if not entry:
            return
        e, entry = entry, None
        body = e["units"]
        for k, nm in enumerate(e["names"]):
            rx = keys(nm)
            if e["chapter"]:
                mine = [i for i in body if rx.search(us[i]["u"])]
                text = "\n".join(us[i]["u"] for i in mine)
                if not mine:
                    continue
                at = us[mine[0]]["page"]
            else:
                mine = body if len(e["names"]) == 1 or k == len(e["names"]) - 1 else [i for i in body if rx.search(us[i]["u"])]
                text = "\n".join([e["t"]] + [us[i]["u"] for i in mine])
                at = e["page"]
            covered.update(mine)
            full = nm
            if not e["chapter"] and body and k == len(e["names"]) - 1:
                # the lineage goes on in the text: "ابن عبد المطلب، …"
                first = re.sub(r"[\[\]]", "", us[body[0]]["u"])
                if re.match(r"(?:ابن|بن)\s", first) and not re.search(r"\sال[ء-ي]+ي$", nm):
                    more, _ = name_at("محمد " + re.sub(r"^ابن", "بن", first))
                    parts = re.split(r"\s(?=بن\s)", more)[1:4]
                    full = f"{nm} {' '.join(parts)}"
            add("chapter" if e["chapter"] else "entry", full, text, at, e["section"], e["no"])
        for i in body:
            if i not in covered:
                loose_units(i, e["section"] + [e["t"]])

    def loose_units(i: int, sect: list[str]) -> None:
        u = us[i]
        got: dict[str, dict] = {}
        for nm, f in obituaries(u["u"], year if zone == "annals" else None, u["no"]):
            one = got.setdefault(nm, {**f, "kind": "obituary"})
            if f["deaths"] and not one["deaths"]:  # named twice in one notice
                one.update({k: v for k, v in f.items() if v})
        if zone != "annals":
            short = u["u"] if len(u["u"]) <= 900 else ""
            for piece in pieces(short) if short else [p for p in re.split(r"\n|(?<=\.)\s", u["u"]) if len(p) < 700]:
                for nm in statements(piece, zone in ("lists", "names")):
                    nm = fuller(nm, u["u"])
                    if nm not in got and not any(g.startswith(nm + " ") for g in got):
                        got[nm] = {"kind": "statement", "text": piece}
        for nm, f in got.items():
            if PROPHETS.match(nm) or len(nm) < 3:
                continue
            covered.add(i)
            add(f.pop("kind"), nm, f.pop("text", u["u"]), u["page"], sect, u["no"], **f)

    for i, u in enumerate(us):
        if "h" not in u:
            if zone == "skip":
                continue
            if entry is not None:
                entry["units"].append(i)
            else:
                loose_units(i, [sections[k] for k in sorted(sections)])
            if zone == "annals" and "سمعت هشام بن عمار في سنة اثنتين وأربعين" in u["u"]:
                year, zone = None, "after"  # the annals end here; burials without years follow
            continue
        close()
        t = u["t"]
        lv = len(u["h"]) if u["h"][0] == "|" else 9
        if lv < 9:
            sections = {k: v for k, v in sections.items() if k < lv}
        if lv == 1:
            zone = ("skip" if re.search(r"كتاب السنة|نصوص أخرى|نص يرويه|نصوص عن يعقوب|الحوليات|فضل المدينة", t) else
                    "names" if "الكنى والأسامي" in t else "lists" if "من يرغب" in t or "شيوخ البصريين" in t else
                    "annals" if re.search(r"سنة\s", t) and u["no"] < 2100 else "text")
        if u["no"] > 26119 and u["no"] < 27968:
            if "عصر الراشدين" in t:
                zone = "annals"
        if zone == "annals":
            # "سنة ثنتي عشرة" is not read as it stands; "سنة وسبعين ومائة" (177) lost its unit in print
            said = t.replace("ثنتي عشرة", "اثنتي عشرة").replace("سنة وسبعين ومائة", "سنة سبع وسبعين ومائة")
            y = [v for v, *_ in years_in(said)] if "سنة" in t else []
            if u["no"] > 26119 and y == [19] and (year or 0) > 100:  # "سنة تسع عشرة" after 117
                y = [119]
            if y:
                year = y[0]
            elif lv <= 3 and u["no"] > 26119:
                year = None
        else:
            year = None
        person = zone != "skip" and zone != "annals" and (lv == 9 or lv == 2 or lv == 1 and t.startswith("[ا") is False and
                                                          re.search(r"حجاج بن أرطأة|الحسن بن صالح|سلمة الأفطس", t))
        names = heading_names(t) if person and not TOPIC.search(t) else []
        names = [n for n in names if len(n) > 2]
        if names:
            tight = lv == 9 or 14794 < u["no"] < 15590 or 17437 < u["no"] < 18060 or 5226 < u["no"] < 5260
            entry = {"names": names, "chapter": not tight, "units": [], "page": u["page"], "t": t, "no": u["no"],
                     "section": [sections[k] for k in sorted(sections)]}
        elif lv < 9:
            sections[lv] = t.strip("[] ")
    close()

    # chapters are closed after their loose statements: put all in book order
    recs.sort(key=lambda r: (r["vol"], r["page"], r["_no"]))
    seen: Counter = Counter()
    for r in recs:
        del r["_no"]
        base = f"fasawi-v{r['vol']:02d}-p{r['page']}"
        seen[base] += 1
        r["id"] = base + (f"-{seen[base]}" if seen[base] > 1 else "")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in recs:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    share = sum(len(us[i]["u"]) for i in covered) / total
    print(f"{len(recs):,} records", dict(Counter(r["form"] for r in recs)), f"| share of the text {share:.2f}")
    print("deaths", sum(bool(r["deaths"]) for r in recs), "| death_range", sum("death_range" in r for r in recs),
          "| births", sum(bool(r["births"]) for r in recs), "| women", sum(r["female"] for r in recs),
          "| one-word names", sum(" " not in r["name"] for r in recs))


if __name__ == "__main__":
    main()
