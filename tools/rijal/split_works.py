# -*- coding: utf-8 -*-
"""
Split the other rijal works (OpenITI) into one record per person — no model.

Each work marks its entries in its own way; WORKS below holds the differences.
Common output, .rijal-sources/derived/works/<work>.jsonl:
  id, work, num, vol, page, female, name, header, section, chars, text
  deaths / births   years stated in the entry [{year, approx, words, said}]
  nazil             "نزيل X": the town the person settled in
and where the work gives them in a fixed form:
  death_range       Tarikh al-Islam's own layer, "[الوفاة: 261 - 270 ه]"
  qism              al-Isaba's four classes: 1 Companion by report, 2 child in
                    the Prophet's lifetime, 3 alive then but never met him,
                    4 listed as a Companion by mistake
  known_as          the title over an entry whose name stands below it (al-Wafi)
  kind              "gloss" (an entry of a list of nisbas or titles), "ref" (one
                    name pointing to another), "event" (a year-book entry that
                    names nobody), "mubham" (a nameless person); absent for a person
  form              al-Fasawi and al-Dulabi: what sort of passage it is
  teachers/students marked lists (Tarikh al-Islam) and the fixed sentence
                    "روى عن … روى عنه …" (al-Jarh wa-l-Taʿdil)

The text is third-party (OpenITI, CC BY-NC-SA 4.0) and stays outside git.

Usage:
    python -X utf8 tools/rijal/split_works.py            # all, in parallel
    python -X utf8 tools/rijal/split_works.py --work isaba
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from parse_tahdhib_kamal import (  # noqa: E402
    BIRTH_RE, DEATH_RE, SIG, clean, dated, fold, paragraphs, parse_item, split_items, years_in,
)

REPO = Path(__file__).resolve().parents[2]
SRC = REPO / ".rijal-sources" / "openiti"
D = REPO / ".rijal-sources" / "derived"
OUT = D / "works"

# head: where the name is. "line" = on the ### line and running on into the
# text; "title" = the ### line is a title, the text repeats the name;
# "below" = the ### line is empty or a bare number, the name opens the text.
WORKS = {
    "isaba": {"file": "0852IbnHajarCasqalani.IsabaFiTamyiz*", "head": "line"},
    "istiab": {"file": "0463IbnCabdBarr.Isticab*", "head": "line"},
    "usd": {"file": "0630IbnAthirCizzDin.UsdGhaba*", "head": "title"},
    "ibnsaad": {"file": "0230IbnSacd.TabaqatKubra*", "head": "title"},
    "jarh": {"file": "0327IbnAbiHatimRazi.JarhWaTacdil*", "head": "below"},
    "kabir": {"file": "0256Bukhari.TarikhKabir*", "head": "line"},
    "baghdad": {"file": "0463KhatibBaghdadi.TarikhBaghdad*", "head": "line"},
    "dimashq": {"file": "0571IbnCasakir.TarikhDimashq*", "head": "line"},
    "tarikhislam": {"file": "0748Dhahabi.TarikhIslam*", "head": "below"},
    "tadhkira": {"file": "0748Dhahabi.TadhkiratHuffaz*", "head": "line"},
    "wafayat": {"file": "0681IbnKhallikan.Wafayat*", "head": "title"},
    "tahdhib": {"file": "0852IbnHajarCasqalani.TahdhibTahdhib*", "head": "line"},
}
# The rest of the shelf (fetch_openiti.py): one person to an entry, the name on
# the ### line or, where that holds only a number, opening the text ("auto").
SHELF = {
    # grading
    "ijli": "0261AbuHasanCijli.*", "uqayli": "0322AbuJacfar*", "ibnhibban_thiqat": "0354IbnHibbanBusti.Thiqat*",
    "ibnhibban_majruhin": "0354IbnHibbanBusti.Majruhin*", "ibnadi": "0365IbnCadi*", "ibnjawzi_ducafa": "0597IbnJawzi.*",
    "mizan": "0748Dhahabi.Mizan*", "mughni": "0748Dhahabi.Mughni*", "diwan": "0748Dhahabi.Diwan*",
    "lisan": "0852IbnHajarCasqalani.Lisan*", "ibnqutlubugha": "0879IbnQutlubugha*", "takmil": "0774IbnKathir.Takmil*",
    # narrators of the hadith books
    "kashif": "0748Dhahabi.Kashif*", "tadhhib": "0748Dhahabi.Tadhhib*", "mughultay": "0762Mughultay*",
    "tajil": "0852IbnHajarCasqalani.Tacjil*", "rijalbukhari": "0398AbuNasr*", "rijalmuslim": "0428IbnManjuwayh*",
    "taqyid": "0629IbnNuqta*", "dhayltaqyid": "0832TaqiFasi*",
    # broken chains
    "jamictahsil": "0761IbnKaykaldi*", "tuhfattahsil": "0826IbnCiraqi*",
    # early layers, Companions
    "khalifa": "0240IbnKhayyatCusfuri.Tabaqat*", "irshad": "0446AbuYacla*", "baghawi": "0317AbuQasim*",
    "ibnmanda": "0395IbnManda*", "abunuaym_sahaba": "0430AbuNucaymIsbahani.Macrifat*",
    # cities and regions
    "misr": "0347IbnYunus*", "isbahan_shaykh": "0369AbuShaykh*", "andalus": "0403IbnFaradi*", "jurjan": "0427Sahmi*",
    "isbahan": "0430AbuNucaymIsbahani.TarikhIsbahan*", "sila": "0578IbnBashkuwal*", "dubaythi": "0637IbnDubaythi*",
    "irbil": "0637IbnMustawfi*", "naysabur": "0641Sarifini*", "ibnnajjar": "0643IbnNajjar*", "takmilasila": "0658IbnAbbar*",
    "halab": "0660IbnCadim*",
    # schools and disciplines
    "hanabila": "0526IbnAbiYacla*", "dhaylhanabila": "0795IbnRajab*", "madarik": "0544QadiCiyad*",
    "dibaj": "0799IbnFarhun*", "shaficiyya": "0771TajDinSubki*", "hanafiyya": "0775IbnAbiWafa*",
    "qurra": "0748Dhahabi.MacrifaQurra*", "ghaya": "0833IbnJazari*", "mufassirin": "0945ShamsDin*",
    "hilya": "0430AbuNucaymIsbahani.Hilyat*",
    # later centuries
    "mundhiri": "0656IbnCabdQawi*", "dhahabi_shuyukh": "0748Dhahabi.MucjamShuyukh*", "fawat": "0764IbnShakir*",
    "wafi": "0764Safadi*", "durar": "0852IbnHajarCasqalani.Durar*", "daw": "0902Sakhawi*", "shadharat": "1089IbnCimad*",
    "badrtalic": "1255Shawkani*",
}
WORKS.update({k: {"file": v, "head": "auto"} for k, v in SHELF.items()})
# Books without a mark per person, each cut by its own script, books/<name>.py.
# {name: the period of the deaths in it}
EXTRA = {
    "ibnshahin": (0, 385), "ibnqanic": (0, 120), "khulasa": (0, 320), "muttafiq": (0, 463), "ibnzabr": (0, 379), "cibar": (0, 748),
    "bukhari_saghir": (0, 256), "muslim_kuna": (0, 261), "ansab": (0, 562), "bardhaci": (0, 292), "ajurri": (0, 275), "ibnmacin_mihraz": (0, 233),
    "ahmad_cilal": (0, 241), "fasawi": (0, 277), "abuzurca_dimashqi": (0, 281), "khalifa_tarikh": (0, 232), "dulabi": (0, 310),
    "lubab": (0, 630), "ikmal": (0, 487), "tawdih": (0, 842), "tabsir": (0, 852), "nuzha": (0, 852),
}
# These speak of one man in several places, or name him in passing. Two of their
# records can well be one person, and one of them alone makes no new person.
MENTIONS = {"bardhaci", "ajurri", "ibnmacin_mihraz", "ahmad_cilal", "fasawi", "abuzurca_dimashqi", "khalifa_tarikh", "dulabi", "bukhari_saghir",
            "ibnzabr", "lubab", "ikmal", "tawdih", "tabsir", "nuzha"}
# Cut less cleanly (a reader found 35 of 40 records right; some run on into another man):
# good for recognising somebody, not for his years, places or teachers.
SUPPORT = {"tawdih"}
ALL = [*WORKS, *EXTRA]
# marks other than ### $ for a person
MARK = {"ibnadi": re.compile(r"^### (\|{4})\s*(\d+\s*-.*)$")}
ENTRY = re.compile(r"^### (\$BIO_(?:MAN|WOM)\$|\${1,2}(?!\$|B))\s*(.*)$")
HEAD_NUM = re.compile(r"^\W*(\d+)\s*[-–]?\s*")
RANGE = re.compile(r"\[\s*الوفاة\s*:\s*(\d+)\s*(?:-\s*(\d+))?\s*ه?ـ?\s*\]")
QISM = {"الاول": 1, "الثاني": 2, "الثالث": 3, "الرابع": 4}
NAZIL = re.compile(r"نزيل\s+([ء-ي]+(?:\s+(?:المقدس|النهر))?)")
# Where a name stops and the sentence about the person starts.
STOP = re.compile(
    r"\s(?=(?:ذكر[هت]?|ذكرها|قال|قالت|وقال|روى|روي|روت|سمع|سمعت|سكن|شهد|شهدت|يأتي|تأتي|تقدم|تقدمت|حدث|استدركه|أدرك|"
    r"أسلم|أسلمت|له|لها|كان|كانت|وكان|وكانت|مات|توفي|قتل|بايع|بايعت|وهو|وهي|هو|هي|من أهل|عداده|يروي|عن|كذا|"
    r"أحد|إحدى|ولد|قدم|كتب|حكى|وفد|صحابي|تابعي|مجهول|ثقة|اختلف|وحدث|ولي|في الصحابة|قلت|رأى|أورده|أخرجه|جاء|يعد|"
    r"ويقال|وقيل|يقال|قيل|يعرف|المعروف|صاحب)\s)")
# In the short verdict books the judgement follows the name with no full stop.
VERDICT = re.compile(
    r"\s(?=(?:و?وثقه|و?ضعفه|و?تركه|و?كذبه|ضعيف|متروك|صدوق|صالح الحديث|منكر الحديث|مجهول|كذاب|لا يعرف|لا يدرى|ليس|كنيته|يكنى|"
    r"يعد في|حديثه|روايته|فيه|بخبر|لم يصح|لا يصح|وعنه|وعن|بن أخي(?= [ء-ي]+ يروي)|شيخ(?= يروي)|له صحبة|يقال له|"
    r"كوفي|كوفى|بصري|بصرى|مدني|مدنى|مكي|مكى|شامي|شامى|مصري|مصرى|واسطي|تابعي|تابعى)(?:\s|$))")
NOISE = re.compile(r"\[[^\]\[]{0,14}\]|«\d+»|\(\s*[\dز]+\s*\)|\(ز\)|\bمكرر\b|\{[^}]{0,6}\}")
# Only in the books of SHELF ----------------------------------------------------
# al-Dhahabi's and Ibn Hajar's book sigla in brackets, whole or cut: "( خ عو )", "ت ) - ( صح )"
SIGLA_IN = re.compile(rf"\(\s*(?:(?:{SIG}|صح|عو|خت|تم|سي|هـ|ه|\d+)[\s،,]*)+(?:\)|$)")
SIGLA_CUT = re.compile(rf"^\W*(?:(?:{SIG}|صح|عو|خت|تمييز|تم|سي|عس|ز|ه|فع|أ|هب|كن|بخ|\d+)[\s،,]*)+[)،:-][\s)(-]*(?=[ء-ي])")
# The year-books open with the date: "وفي ليلة الثالث من صفر توفي الشيخ …"
DATE_LEAD = re.compile(r"^و?في(?:ها|\s)[^.]{0,150}?\b(?:توفي|توفيت|مات|ماتت|قتل|قتلت|استشهد|درج)\b\s*(?:إلى رحمة الله\s*(?:تعالى)?)?")
YEAR_LEAD = re.compile(r"^و?فيها\b\s*،?\s*(?:أو في (?:التي|الماضية|التي قبلها|التي تليها|التي بعدها)[^،]*،\s*)?(?:على الصحيح\s*،?|أيضا\s*،?|تقريبا\s*،?|ظنا\s*،?)?\s*")
YEARBOOK = {"mundhiri", "shadharat"}
HONOUR = re.compile(
    r"^(?:(?:ال(?:شيخ|شيخة|إمام|فقيه|فقيهة|قاضي|حافظ|أجل|أجلة|صالح|صالحة|أصيل|أصيلة|علامة|شريف|شريفة|سيد|أمير|عالم|زاهد|عابد|مقرئ|"
    r"أديب|محدث|كبير|فاضل|ثقة|مسند|مسندة|معمر|معمرة|صدر|رئيس|خطيب|جليل|عدل|حاجب|وزير|مولى|كاتب|واعظ|حاج|عارف|بارع|مفتي|"
    r"سلطان|ملك|سيدة|رضي|إمام|امام|كمال)|مولانا|شيخنا|سيدي)\s+)+(?=[ء-ي])")
EVENT = re.compile(r"^(?:كان|كانت|وقع|وقعت|أخذ|أخذت|سار|غزا|حج|فتح|فتحت|ظهر|ظهرت|أمر|حصل|وصل|عزل|ولي|خرج|جاء|دخل|زلزلت|هبت|"
                   r"استولى|نزل|قدم|عاد|جرى|جرت|ابتدئ|أمطرت|احترق|احترقت|غلا|اشتد|استهلت)\s")
# In a shelf book a name runs on into these before any full stop.
RUN_ON = re.compile(
    r"\s(?=(?:ويعرف|ممن|مولده|ومولده|الماضي|الماضية|الآتي|الآتية|ولدت|ماتت|توفيت|وتوفي|سبط|شيخ يرو[يى]|يرو[يى]|ترو[يى]|بفتح|بضم|بكسر|"
    r"وسكن|أصله|ويلقب|الملقب|لقبه|سمعت|أجاز|أجازت|نشأ|عرف|وعرف|المشهور|نقل|هكذا|نسبة|رحمه|المتوفى|قاله|وروى|وسمع|ودخل)\s)")
TAIL = re.compile(r"(?:\s(?:يروى|يروي|شيخ|من|أو|بن|ابن|في|أخو|ولد|الذي|هو|وهو|أبو|رجل|كان|ثم|قديم|على|إلى))+$")
XREF = re.compile(r"^(?:ال\S+|ابن \S+|أبو \S+|أبو \S+ ال\S+)\s*[:=]\s*(?:هو\s+)?([ء-ي]+\s+بن\s.+|أبو\s.+|عبد\s.+)$")
DIGIT_YEAR = re.compile(r"(?:سنة|عام)\s*\(?\s*(\d{1,4})\b")
BARE_YEAR = re.compile(r"^\w+[.،]?\s+(\d{2,3})\b")  # al-Kashif: "مات 236"
JARH = re.compile(r"(?:روى\s+عن|(?<![ء-ي])سمع(?:\s+من)?)\s+(?!ه\b|منه\b|أبي\s+يقول)(.+?)(?=\sروى\s+عنه|\sسمعت|\sسئل|\sسألت|\sنا\s|\sحدثنا|\sقال|\sيعد|\.\s|\n|$)")
JARH_S = re.compile(r"روى\s+عنه\s+(.+?)(?=\s[وف]?روى\s+عن(?:ه)?\s|\sسمعت|\sسئل|\sسألت|\sنا\s|\sحدثنا|\sأنا\s|\sقال|\sوقال|\sيعد|\.\s|\n|$)")


# Sigla before a name: "خ د ت: محمد …" (Tarikh al-Islam) and, in Tahdhib
# al-Tahdhib, sigla followed by the same books written out.
BOOK = (r"(?:البخاري|مسلم|أبي داود|أبو داود|الترمذي|النسائي|ابن ماجة|بن ماجة|ابن ماجه|بن ماجه|الأربعة|الستة|الجماعة|"
        r"التعاليق|التعليق|الأدب المفرد|الأدب|القدر|المراسيل|الشمائل|اليوم والليلة|اليوم والليله|عمل اليوم والليلة|التفسير|خصائص علي|"
        r"مسند مالك|مسند علي|خلق أفعال العباد|خلق افعال العباد|جزء القراءة خلف الإمام|جزء القراءة|جزء رفع اليدين|رفع اليدين|السنة|اليوم الليلة|المقدمة|الناسخ والمنسوخ|التفرد|المسائل|فضائل الأنصار)")
SIGLA_LEAD = re.compile(rf"^\W*(?:{SIG}|تمييز|ن|سن|\d)(?:[\s،,()]+(?:{SIG}|تمييز|ن|سن|\d))*\s*[):\-]*\s+(?=[ء-ي])")
BOOKS_LEAD = re.compile(rf"^(?:(?:و\s?|في\s|وفي\s|في كتاب\s)*{BOOK}\s+)+")


def bare_name(full: str) -> tuple[str, list[str]]:
    """Drop leading sigla; return them with the rest of the header."""
    m = SIGLA_LEAD.match(full)
    if not m:
        return full, []
    return no_books(full[m.end():]), re.findall(SIG, m.group(0))


def no_books(rest: str) -> str:
    """Without the books written out after the sigla."""
    books = BOOKS_LEAD.match(rest)
    if not books:
        return rest
    rest = rest[books.end():]
    # "ع الستة مسلم بن إبراهيم": the last "book" was the man's own name
    if re.match(r"(?:ابن|بن)\s", rest) and books.group(0).split()[-1] == "مسلم":
        rest = "مسلم " + rest
    return rest


def with_century(d: dict, rng: list[int]) -> None:
    """"سنة إحدى وستين" under the heading 261-270: the heading gives the
    century. Filled in only if exactly one century fits; the words stay as is."""
    if d["year"] >= 100:
        d["off_range"] = not rng[0] - 1 <= d["year"] <= rng[1] + 1
        return
    fit = [c + d["year"] for c in range(0, 1000, 100) if rng[0] <= c + d["year"] <= rng[1]]
    if not fit and d["year"] < 10 and rng[1] - rng[0] < 10:
        # "توفي سنة ست أيضا" under 291-300: only the unit is written
        fit = [y for y in range(rng[0], rng[1] + 1) if y % 10 == d["year"]]
    if len(fit) == 1:
        d["written"], d["year"], d["century_source"] = d["year"], fit[0], "layer heading"
    else:
        d["off_range"] = True


def digits(paras: list[str], rx: re.Pattern, bare: bool) -> list[dict]:
    """Years written in figures, which `dated` does not read."""
    found = []
    for p in paras:
        for m in rx.finditer(p):
            tail = p[m.start(): m.start() + 110]
            other = (BIRTH_RE if rx is DEATH_RE else DEATH_RE).search(tail, m.end() - m.start())
            tail = tail[: other.start()] if other else tail
            y = DIGIT_YEAR.search(tail) or (BARE_YEAR.match(tail) if bare else None)
            if y and 0 < int(y.group(1)) <= 1400:
                found.append({"year": int(y.group(1)), "approx": False, "words": y.group(1), "said": clean(tail)})
    return found


SHORT_NAMES = {"ذو", "ذي", "حي", "حى", "ست", "أم", "ام", "مي", "جد", "عم", "قس", "أخ", "طي", "آق", "ود", "بر"}
SIGLA_LONG = {"تمييز", "تميز", "بخ", "فع", "فه", "عب", "عه", "غا", "مب", "خت", "سي", "عس", "قد", "كد", "عخ", "كن", "فق", "تم", "صح"}


def drop_sigla(full: str, first: set[str]) -> str:
    """Leading sigla with no bracket to mark them: "ك س ف محمد بن …". They go
    only if a word that opens names, or a nisba, follows."""
    t = full.split(" ")
    for i, w in enumerate(t[:9]):
        core = re.sub(r"[^ء-ي]", "", w)
        if core in first or core in ("أبو", "ابن", "أم", "ابو"):
            return " ".join(t[i:])
        if len(core) > 2 and core not in SIGLA_LONG or core in SHORT_NAMES:
            # the figure 1 read as an alif: "اعبد الله", "اأبو الشماخ"
            if core[0] == "ا" and (core[1:] in first or core[1:] == "أبو"):
                t[i] = core[1:]
            return " ".join(t[i:])
    return full


# Books that open an entry with the name a man was known by: "بن خزيمة الحافظ الكبير
# إمام الأئمة شيخ الإسلام أبو بكر محمد بن إسحاق بن خزيمة", "ابن بقية محمد بن محمد".
# Elsewhere such a line is a pointer to the entry under the real name.
BYNAME_FIRST = {"wafi", "fawat", "shadharat", "tadhkira", "hilya", "tarikhislam", "madarik", "dibaj", "mundhiri", "cibar"}
RELATION = {"بن", "ابن", "إبن", "بنت", "ابنة", "ابنا", "أبي", "أخو", "أخي", "أخت", "والد", "والدة", "مولى", "مولاة", "زوج", "زوجة", "امرأة",
            "جد", "جدة", "عم", "عمة", "خال", "خالة", "أم", "سبط", "صاحب", "جارية", "حفيد", "عن", "من", "إلى", "في", "على", "مع", "بني", "آل", "بين"}


def real_name(name: str, first: set[str]) -> tuple[str, str | None]:
    """The name proper and what stood before it."""
    t = name.split()
    if len(t) < 4 or t[0] in first and t[0] not in RELATION or t[0] in ("أبو", "ابو", "أم", "ام", "بنت", "ابنة"):
        return name, None
    i, kunya = 1, None
    if t[0] in RELATION:
        if t[0] not in ("بن", "ابن", "إبن"):
            return name, None
        i = 3 if t[1] in ("أبي", "أخي", "أخت", "بنت", "أم", "عبد") else 2
    while i < len(t) - 2:
        if t[i] in ("أبو", "ابو", "وأبو"):
            kunya = i if kunya is None else kunya
            i += 3 if t[i + 1] in ("عبد", "عبيد") else 2
            continue
        if t[i] in RELATION:
            return name, None
        two = t[i] in ("عبد", "عبيد")
        if (two or t[i] in first) and t[i + 1 + two] in ("بن", "ابن"):
            if t[0] in ("بن", "ابن") and i + 3 + two < len(t) and t[i + 2 + two] == "أم":  # عبد الله بن أم عبد: the byname has the father
                t[i + 2 + two:i + 4 + two] = [t[1]]
            at = kunya if kunya is not None else i
            return " ".join(t[at:]).removeprefix("و"), " ".join(["ابن" if t[0] == "بن" else t[0], *t[1:at]])
        i += 1
    return name, None


# Books that give a short heading and go on with the name on the next line: "محمد بن
# يعقوب" / "ابن الحجاج التيمي المعدل", "أحمد بن رضوان:" / "أبو الفضل البرمكي، سمع".
GOES_ON = {"qurra", "hilya", "irbil", "halab", "shaficiyya", "madarik", "wafi", "fawat", "dhaylhanabila", "dibaj", "badrtalic", "mufassirin",
           "taqyid", "baghawi", "ibnmanda", "abunuaym_sahaba"}


def goes_on(name: str, p: str, first: set[str]) -> tuple[str, bool]:
    """The name with what the next line adds, and whether that line still names him."""
    part = STOP.split(re.split(r"[.،؛:()\[|]", re.sub(r"\s\d+(?=\s)", "", p))[0][:200] + " ")[0].strip()
    if re.match(r"(?:بن|ابن)\s(?!عم |عمه|أخي|أخت|ابن |بنت |ابنة |ابنه |خال|الإمام |الشيخ |القاضي |الحافظ )", part):
        base = re.sub(r"(?:(?<!\sبن)(?<!\sابن)(?<!\sبنت)(?<!عبد)(?<!عبيد)(?<!أبي)(?<!أبو)\s(?!الله|الرحمن)ال\S+)+$", "", name) if " " in name else name
        two = base.split()
        if two and two[-1] in ("عبد", "عبيد"):
            base = name
        return base + " " + part, True
    if re.match(r"(?:أبو|أم|ال[^ذ]\S+)\s", part):
        return name, True
    if re.match(r"(?:و?هو|واسمه|ومنهم|ومنهن|ومهم)\s", p):
        ism = next((w for w in name.split() if w in first), None)
        said = re.sub(r"\s\d+(?=\s)", "", p)[:260]
        m = ism and re.search(rf"(?:(?:أبو|أبي)\s(?:عبد\s|عبيد\s)?\S+\s)?\b{re.escape(ism)}\s(?:ال\S+\s)?\S+", said)
        if m:
            full = STOP.split(re.split(r"[.،؛:()\[|]", said[m.start():])[0] + " ")[0].strip()
            if len(re.findall(r"\s(?:بن|ابن)\s", full)) >= max(1, len(re.findall(r"\s(?:بن|ابن)\s", name))):
                return full, True
        return name, p.startswith(("هو ", "وهو ", "واسمه "))
    return name, False


def shelf_name(work: str, full: str, lines: list[str], first: set[str], section: list[str]) -> tuple[str, str, str | None, str | None]:
    """name, header, kind and known_as of an entry in one of the SHELF books."""
    kind = known = None
    full = re.sub(r"\s+", " ", SIGLA_CUT.sub("", SIGLA_IN.sub(" ", full))).strip()
    full = drop_sigla(full, first)
    if work in YEARBOOK:
        short = DATE_LEAD.sub("", full, count=1).strip(" ،")
        short = YEAR_LEAD.sub("", short, count=1).strip(" ،")
        if EVENT.match(short):
            kind = "event"
        base = HONOUR.sub("", short)
    else:
        base = HONOUR.sub("", full)
    if work in ("wafi", "fawat") and lines:
        below = clean(next((p for p in paragraphs(lines) if re.search(r"[ء-ي]", p)), ""))
        lead = STOP.split(re.split(r"[.،؛:\[]", below)[0] + " ")[0].strip()
        if re.search(r"\s(?:بن|ابن|بنت)\s", lead) and lead.split()[0] in first:
            known, base = full, below
    x = XREF.match(base.strip(" ."))
    if x and len(base) < 90:
        kind, known, base = "ref", re.split(r"[:=]", base)[0].strip(), x.group(1)
    w = base.split(" ")[0]
    if w.startswith("و") and w not in first and w[1:] in first:  # Khalifa's lists: "وعروة بن مضرس"
        base = base[1:]
    if work == "hanafiyya" and section and re.match(r"كتاب (?:الأنساب|الألقاب|من عرف)", section[0]):
        kind = "gloss"
    segs = [x.strip() for x in re.split(r"[.،؛:\[]", re.split(r"\.\s", base)[0])]
    name = segs[0]
    if work in YEARBOOK and not re.search(r"\sبن\s", name):
        # "الرماني، شيخ العربية، أبو الحسن علي بن عيسى": the name proper comes later
        for t in segs[1:4]:
            t = HONOUR.sub("", t)
            if re.search(r"\sبن\s", STOP.split(t + " ")[0]) and not re.match(r"(?:و|عن|سمع|روى|أخو|والد|صاحب|ابن)", t):
                known, name = name, t
                break
    name = STOP.split(name + " ")[0]
    name = VERDICT.split(name + " ")[0]
    name = RUN_ON.split(name + " ")[0]
    name = re.sub(r"\s\d+(?=\s|$)", "", re.sub(r"[()\"/]", " ", name))
    name = TAIL.sub("", re.sub(r"\s+", " ", name).strip(" -"))
    if kind == "event":
        name = ""
    return name, full, kind, known


def first_words() -> set[str]:
    """How names open, learned from Tahdhib al-Kamal's comma-separated lists."""
    c: Counter = Counter()
    for l in (D / "tahdhib-kamal.jsonl").read_text(encoding="utf-8").splitlines():
        r = json.loads(l)
        c.update(i["n"].split()[0] for i in r["teachers"] + r["students"])
    return {w for w, k in c.items() if k >= 12 and len(w) > 2}


def names(text: str, first: set[str]) -> list[dict]:
    return [r for it in split_items(clean(text), first) if (r := parse_item(it))]


def unglue(text: str, first: set[str]) -> str:
    """al-Jarh is printed without commas and often without hamza: "الثوري وابن عيينة",
    "شعبة وابراهيم بن سعد وأبى أمية". A comma goes before the "و" of a new name."""
    known = {fold(w) for w in first} - {"سلم", "عن", "قال", "كان", "روي", "سمع", "كتب", "له", "من", "لا"}

    def comma(m: re.Match) -> str:
        w, after = m.group(1), m.group(2)
        f = fold(w)
        if f in ("ابن", "ابو", "ابي", "ابا", "ام"):
            return "، و" + w + after
        if f.startswith("ال"):
            return m.group(0) if re.match(r"ال(?:د|ده|دها|دي|ي|له|ا)$", f) else "، و" + w + after
        if f not in known or fold("و" + w) in known:  # وهب, واقد, وكيع
            return m.group(0)
        if f in ("علي", "عبد", "عبيد") and not re.match(r"\s+(?:[اأ]?بن|ال)", after + text[m.end():m.end() + 12]):
            return m.group(0)
        return "، و" + w + after
    text = re.sub(r"\sو\s+(?=[ء-ي])", " و", re.sub(r"\sوعن\s", "، و", text))
    # what he heard or when he died is no part of the name
    text = re.sub(r"\s(?:عن النبي|عن رسول|يقول|قوله|توف[يى]|مات|ودخل|وسألته|في الرحلة|بالشام|مرسلا?)(?![ء-ي]).*?(?=،|$)", "", text)
    return re.sub(r"(?<=[ء-ي)]) و([ء-ي]+)(?= |$)()", comma, text)


# "روى عنه: ..." opens the students, "روى عن: ..." the teachers, also in the middle of a block
FROM_HIM = re.compile(r"(?:(?:^|(?<=[.،,؛:]) ?)\s*و?(?:(?:روى|روت|رووا|حدث|حدثنا|يروي)(?: (?:القراءة|العلم|الفقه|الحديث))?\s+)?(?:عنه|عنها|عنهما)|"
                      r"(?:^|(?<=[.]) ?)\s*و?(?:أخذ|تفقه|كتب|سمع|قرأ|أسند|أرسل)(?: (?:القراءة|العلم|الفقه|الحديث))?\s+(?:عنه|عنها|عنهما|منه|منها|عليه|عليها))"  # "، سمع منه المسند" is still his teacher
                      r"(?![ء-ي])\s*(?:أيضا|بالإجازة|إجازة)?\s*:?")
HE_FROM = re.compile(r"(?:^|(?<=[.،,؛]) ?)\s*و?(?:(?:روى|روت|حدث|يروي|أخذ|تفقه|كتب|قرأ|أسند|أرسل)(?: (?:القراءة|العلم|الفقه|الحديث))?\s+(?:عن|من|على)|سمع(?:ت)?(?: من)?|عن)(?![ء-ي])\s*:?")


def marked_lists(raw: list[str], first: set[str]) -> dict[str, list[dict]]:
    """Tarikh al-Islam: `# --- teachers/students #` opens the block and
    `#~:students:` switches; the block ends at the next plain paragraph. The first
    marker stands before either kind of list, so the words decide which it is."""
    blocks: list[list[str]] = []
    on = False
    for l in raw:
        if re.match(r"^# --- teachers", l):
            blocks.append(["teachers", ""])
            on = True
        elif re.match(r"^#~:(teachers|students):", l):
            blocks.append([re.match(r"^#~:(\w+):", l).group(1), ""])
            on = True
        elif l.startswith("# ") or l.startswith("#~:"):
            on = False
        elif on and l.startswith("~~"):
            blocks[-1][1] += " " + l[2:]
    out: dict[str, list[dict]] = {"teachers": [], "students": []}
    for side, t in blocks:
        t = clean(t).strip()
        # "روى عن زيد ابنه أسامة" under the students' marker is about him: keep the marker's side
        marks = [(m.start(), m.end(), "students") for m in FROM_HIM.finditer(t)]
        marks += [(m.start(), m.end(), "teachers") for m in HE_FROM.finditer(t) if side == "teachers" and not any(a <= m.start() < b for a, b, _ in marks)]
        marks.sort()
        if not marks or marks[0][0] > 0:
            marks.insert(0, (0, 0, side))
        for (_, a, who), (b, _, _) in zip(marks, [*marks[1:], (len(t), 0, "")]):
            piece = t[a:b].strip(" :")
            cut = re.search(r"\.\s", piece + " ")  # what follows the full stop is comment
            piece = piece[: cut.start()] if cut else piece
            if piece:
                out[who] += [x for x in names(piece, first) if x not in out[who]]
    return out


def split(work: str) -> str:
    cfg = WORKS[work]
    path = next(SRC.glob(cfg["file"]))
    first = first_words()
    entries: list[dict] = []
    cur = None
    page = (1, 0)
    sections: dict[int, str] = {}
    qism = None
    for line in path.read_text(encoding="utf-8").splitlines():
        m = MARK.get(work, ENTRY).match(line)
        if m:
            cur = {"female": m.group(1) in ("$$", "$BIO_WOM$"), "head": m.group(2), "lines": [],
                   "page": page, "section": [sections[k] for k in sorted(sections)], "qism": qism}
            entries.append(cur)
        elif line.startswith("### "):
            cur = None
            s = re.match(r"^### (\|+)\s*(.*)$", line)
            if s:
                lv, title = len(s.group(1)), clean(s.group(2)).strip(" ()")
                sections = {k: v for k, v in sections.items() if k < lv}
                sections[lv] = title
                if work == "isaba":
                    q = re.search(r"القسم\s+(الاول|الثاني|الثالث|الرابع)", fold(title).replace("القسم الأول", "القسم الاول"))
                    if q and "خالي" not in title:
                        qism = QISM[q.group(1)]
                    elif "حرف" in title:
                        qism = 1  # every letter opens with the first class
        elif cur is not None and line.strip():
            cur["lines"].append(line)
        for v, p in re.findall(r"PageV(\d+)P(\d+)", line):
            page = (int(v), int(p))

    out = []
    seen: Counter = Counter()
    stats: Counter = Counter()
    for e in entries:
        head = e["head"]
        lines = list(e["lines"])
        if cfg["head"] == "line":
            while lines and lines[0].startswith("~~"):
                head += " " + lines.pop(0)[2:]
        elif cfg["head"] == "below" and lines:
            head += " " + re.sub(r"^#\s*", "", lines.pop(0))
            while lines and lines[0].startswith("~~"):
                head += " " + lines.pop(0)[2:]
        elif cfg["head"] == "auto":
            while lines and lines[0].startswith("~~"):
                head += " " + lines.pop(0)[2:]
            head = NOISE.sub(" ", clean(head))
            if len(re.findall(r"[ء-ي]", re.sub(SIG, "", head))) < 4:  # a number, perhaps sigla: the name is below
                while lines and not re.search(r"[ء-ي]", clean(lines[0])):
                    lines.pop(0)
                if lines:
                    head += " " + re.sub(r"^(?:#|~~)\s*", "", lines.pop(0))
                while lines and lines[0].startswith("~~"):
                    head += " " + lines.pop(0)[2:]
            head = re.sub(r"\s+", " ", NOISE.sub(" ", head)).strip()
        head = clean(head)
        rng = RANGE.search(head)
        full = clean(RANGE.sub(" ", head))
        n = HEAD_NUM.match(full)
        num = int(n.group(1)) if n else None
        full = full[n.end():] if n else full
        full = re.sub(r"^[^ء-ي]+", "", full)
        if not full and lines:  # a number alone on the ### line
            full = re.sub(r"^[^ء-ي]+", "", clean(paragraphs(lines)[0]))
        full, sigla = bare_name(full) if work in ("tarikhislam", "tahdhib", "tadhkira", "jarh") or cfg["head"] == "auto" else (full, [])
        if cfg["head"] == "title":
            # "جبير بن النعمان" as title, "بن أمية." opening the text
            for p in paragraphs(lines)[:4]:
                p = clean(p)
                if re.match(r"(?:بن|بنت|ابن)\s", p):
                    full = re.sub(r"\s+(?:بن|بنت)$", "", full.rstrip(" .")) + " " + re.split(r"[.،]", p)[0]
                    break
        kind = known = None
        if work == "wafayat":
            # titled "الخوافي", "ابن بانة"; the text opens with the name: "أبو المظفر أحمد بن محمد"
            if re.match(r"ترجمة|زيادة|.*الترجمة رقم|.*\(ترجمة", full):
                kind = "ref"  # the editor's additions to an entry
            p = next((x for x in map(clean, paragraphs(lines)) if re.match(r"[ء-ي]{2}", x)), "")
            p = re.sub(r"^(?:(?:الإمام|الحافظ|الشيخ|القاضي|الأمير|الوزير|السلطان|الأستاذ|الصاحب|الفقيه|الشريف|الملك \S+)\s)+(?=أبو )", "", p.lstrip("["))
            lead = re.split(r"[.،؛:()\[]|\s-|\s(?:الملقب|المعروف|المنعوت|المشهور)\s", p)[0]
            lead = STOP.split(lead + " ")[0].strip()
            if len(lead.split()) > 1 and (lead.split()[0] in first and re.search(r"\s(?:بن|ابن|بنت)\s", lead) or re.match(r"(?:أبو|أم)\s\S+(?:\s\S+)?\s\S", lead)):
                known, full = full, p
        if cfg["head"] == "auto":
            name, full, kind, known = shelf_name(work, full, lines, first, e["section"])
            whole = full
        else:
            if work == "tahdhib":  # "الأربعة أحمد بن خالد": the figure 4 before it is already gone
                full = no_books(re.sub(r"^(?:قد|عس|سي|كد|ق|س|ز)\s+(?:(?:ق|س|ت|د)\s+)*(?=[ء-ي]{2})", "", full))
                full = no_books(re.sub(rf"^(?:(?:[خمدتسقعزكفبجلصيى]{{1,4}}|ح|ن|سن)\s+){{1,5}}(?=(?:في |وفي |و)?{BOOK}\s)", "", full))
            if work == "jarh":
                full = re.sub(r"^[ء-ي]{1,2}\)\s*", "", full)
            whole, full = full, re.sub(r"\s\d+(?=\s)", "", full)
            name = STOP.split(re.split(r"[.،:\[]", full)[0] + " ")[0].strip()
            if work == "wafayat" and known:
                name = lead
        paras = [clean(p) for p in paragraphs([l for l in lines if not re.match(r"^#( ---|~:)", l)])]
        if work in GOES_ON and not kind and paras and len(full) < 110:
            name, more = goes_on(name, paras[0], first)
            if more:
                full = (full + " " + paras[0])[:300]
        body = "\n".join(p for p in ([whole] if cfg["head"] != "title" else []) + paras if p)
        if not kind and work not in BYNAME_FIRST and re.match(r"(?:ابن|بن) ", name) and len(body) < 130 and not re.search(r"\s(?:و?عن|و?روى|و?سمع|حدث|يروي)\s|\sعنه", body):
            kind = "ref"  # "ابن وارة هو محمد بن مسلم" points to his entry
        if not kind and work in BYNAME_FIRST and not e["female"] and not re.match(r"\S+ الدين (?!ابن |بن )", name):
            name, lead = real_name(name, first)
            known = known or lead
        rec = {"id": "", "work": work, "num": num, "vol": e["page"][0], "page": e["page"][1] + 1,
               "female": e["female"], "sigla": sigla, "name": name, "header": full[:300], "section": e["section"]}
        nz = NAZIL.search(body[:600])
        rec["nazil"] = nz.group(1) if nz else None
        scan = body.split("\n")
        rec["deaths"], rec["births"] = dated(scan, DEATH_RE)[:8], dated(scan, BIRTH_RE)[:4]
        for side, rx in (("deaths", DEATH_RE), ("births", BIRTH_RE)):
            have = {d["year"] for d in rec[side]}
            rec[side] += [d for d in digits(scan, rx, work == "kashif")[:4] if d["year"] not in have]
        if known:
            rec["known_as"] = known
        if kind:
            rec["kind"] = kind
        if cfg["head"] == "auto":
            if work in YEARBOOK and e["section"] and kind != "event":
                ys = [y for y, *_ in years_in(e["section"][-1])]
                if ys and ys[0] > 9:
                    rec["death_range"] = [ys[0], ys[0]]
                    for d in rec["deaths"]:
                        with_century(d, rec["death_range"])
        if rng:
            rec["death_range"] = [int(rng.group(1)), int(rng.group(2) or rng.group(1))]
            for d in rec["deaths"]:
                with_century(d, rec["death_range"])
        if work == "isaba":
            rec["qism"] = e["qism"]
        if work == "tarikhislam":
            rec.update(marked_lists(e["lines"], first))
        if work == "jarh":
            flat = re.sub(r"\n(?=ابن |بن |و|~)", " ", body)  # a line may break inside a name
            flat = re.sub(r"[\[(]([^\])\n]{1,40}?)\s*-\s*\d+\s*[\])]", r"\1", flat.replace("~~", " "))  # "روى [عنه - 6]"
            flat = re.sub(r"\s[وف]?(?:روى|روت|كتب|سمع|حدث|يروي|يروى|أخذ)\s+(?:عنه|عنها|منه|منها)(?=\s)", " روى عنه", flat)
            t, s = JARH.search(flat), JARH_S.search(flat)
            rec["teachers"] = names(unglue(t.group(1), first), first) if t else []
            rec["students"] = names(unglue(s.group(1), first), first) if s else []
        rec["chars"], rec["text"] = len(body), body
        base = f"{work}-v{rec['vol']:02d}-" + (str(num) if num is not None else f"p{rec['page']}")
        seen[base] += 1
        rec["id"] = base + (f"-{seen[base]}" if seen[base] > 1 else "")
        out.append(rec)
        for k in ("deaths", "births", "nazil", "death_range", "teachers", "students"):
            stats[k] += bool(rec.get(k))
        stats["relations"] += len(rec.get("teachers", [])) + len(rec.get("students", []))
        stats["women"] += rec["female"]
        stats["no name"] += not name and kind != "event"
        stats[kind or "person"] += 1
        stats["long name"] += len(name) > 120
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT / f"{work}.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for r in out:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    q = f" qism {dict(sorted(Counter(r['qism'] or 0 for r in out).items()))}" if work == "isaba" else ""
    return f"{work:12} {len(out):6,} people  " + "  ".join(f"{k} {v:,}" for k, v in stats.items() if v) + q


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--work", choices=list(WORKS))
    ap.add_argument("--shelf", action="store_true", help="only the books of SHELF")
    args = ap.parse_args()
    todo = [args.work] if args.work else list(SHELF) if args.shelf else list(WORKS)
    todo.sort(key=lambda w: -next(SRC.glob(WORKS[w]["file"])).stat().st_size)  # the long books first
    with Pool(min(8, len(todo))) as pool:
        for line in pool.imap_unordered(split, todo):
            print(line, flush=True)


if __name__ == "__main__":
    main()
