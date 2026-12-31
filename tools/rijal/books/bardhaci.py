# -*- coding: utf-8 -*-
"""
Split al-Bardhaʿi's questions to Abu Zurʿa al-Razi (d. 264) into one record per
person or per statement about a person. No model.

The book: Saʿid ibn ʿAmr al-Bardhaʿi (d. 292) asks Abu Zurʿa, now and then Abu
Hatim, about weak narrators, and adds what others told him. Inside it stands
Abu Zurʿa's own list, "Asami al-duʿafa" (512-899), by letter, a line to a man.

How it is cut. The file has no ### marks, but the edition numbers every item,
"# 2- قلت : سيف بن عمر ؟", in one run from 1 to 1059, and the script checks that
the run is whole. An item is a record; `num` is that number. The same man comes
back in many places and gets a record each time.

The person is read from the form of the sentence: the name after "قلت :", "سألت
أبا زرعة عن", "ذكر", "يقول :" …, up to the first word that cannot belong to a
name; a kunya takes the name given in the answer ("اسمه …"). In a report with a
chain ("حدثنا … قال : سمعت …") it is the man of the item before, if he is named
again, or else the one the last speaker talks about. Where the wording is one of
a kind, CUES gives the words of the item after which the name stands; the name
itself is always cut from the text. Where an item names two men side by side it
is the first; a paragraph that passes to another man with a verdict of his own
("وسعاد ، ضعيف") is a record "-2". An item that goes on about the man before
and names nobody ("قلت : حدث عن …") is joined to the item before it.

Left out: title page, chain of the book and colophon, the letter headings
(kept as `section`), leaf numbers and note numbers; and the items that are about
no one narrator (NOBODY, and those where no name is found): defects of a single
hadith, manners of hadith study, anecdotes.

The text is third-party (OpenITI, CC BY-NC-SA 4.0) and stays outside git.

Usage:
    python -X utf8 tools/rijal/books/bardhaci.py            # write
    python -X utf8 tools/rijal/books/bardhaci.py --left     # show what is left out
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated, fold, paragraphs  # noqa: E402
from split_works import first_words  # noqa: E402

WORK = "bardhaci"
REPO = Path(__file__).resolve().parents[3]
SRC = REPO / ".rijal-sources" / "openiti" / "0292SacidBardhaci.SualatLiAbiZurca.ShamAY0034145-ara1"
OUT = REPO / ".rijal-sources" / "derived" / "works" / f"{WORK}.jsonl"

ITEM = re.compile(r"^(?:# |~~)(\d+)\s*-\s*(.*)$")
PAGE = re.compile(r"PageV(\d+)P(\d+)")
LEAF = re.compile(r"\[\s*\d+/[أب]\s*\]")
LETTER = re.compile(r"^\[\s*(ال[ء-ي]+)\s*\]\s*\.?$")
LIST = (512, 899)  # Abu Zurʿa's own list
END = re.compile(r"^(?:آخر الأسامي|\[ آخر الجزء)")

# --- reading a name (on folded words) ---------------------------------------
KUNYA = {"ابو", "ابا", "ابي", "ام"}
BIN = {"بن", "ابن", "ابنا", "ابني"}
KIN = {"اخي", "اخت", "عم", "بنت"}
NOT = set("""فقال قال يقول قالا قلت فقلت قيل فقيل سمعت سمع يسمع سالت سئل حدث يحدث حدثنا حدثني حدثناه حديث احاديث حديثه الحديث روي يروي يروى راي
رايت كان كانت كانا يكون ليس لم لا ما من عن علي_ الي الا ان اذا اي ايش احب هو هي هما هم هذا هذه ذاك ذلك الذي التي اللذين ثقه ضعيف كذاب صدوق
متروك منكر شيخ رجل رجلا انسان ثم او مع كل بعض غير عند عنه له لها لهم لي به فيه فيها نعم مات ولد اسمه يسمي يقال كيف اين متي كتب كتبت ترك
يعني وهو وهي وكان وليس ولم ولا وقد وما ومن وعن فهو جاء قدم اخبرنا اخبرني كوفي بصري مدني مكي شامي مصري خراساني في اهل صاحب اخو والد خال قاضي
وكيل قهرمان حين يوم سنه النبي رسول الاول الاخر شيئا كتاب مره اخري مثل فقط قط اليس تعرفه اختلط تغير اخوان سماع واهي واه قدري مرجئا زنديق كنيته
وكنيته ولقبه لقبه الا انما انه انها فلم فحرك فكلح فضحك فوهن فاساء فغلظ فاوميء فجعله فضعفاه وضعفه حدثه انا اما وانا وذكر ذكر ويقال وقال وقلت كلهم
كلها لين مجهول لست لو كما بمره جميعا ايضا الشيخ القران الناس وغيره وفلان فلان قرابه قلنا الينا وسئل رحمه رضي ابيه اخيه جده باب اللهم المسلمون
بحديث باحاديث بشيء احدا اصح كذا كلمه حتي بعد قبل افه رافضي داعيه يريد وقع يوما بمصر ببغداد بالري المرجئه القضاه كنت كنا اتينا لما بلغني اظن ربما
الخيل الحديثان كذبا جهميا جهمي يكذب يضع يخطيء يهم يصحف كافر الاقران حديثا ويحدث يحدثه نفيس تكلم اراد معتزليا غيلانيا فتبسم سكت فسكت الشان
قرات وقرات شهدت حضرت دخلت وجدت فكيف يعقل اخبركم اخرج""".split())
NOT -= {w for w in NOT if w.endswith("_")}
# honest names that are common words too: names only after بن or a kunya
FATHER = {"صالح", "كثير", "معروف", "عم", "مره", "باب", "انسان", "خير", "ادريس", "نافع"}
NISBA_NOT = {"الذي", "التي", "الذين", "اللذين", "الحديث", "الا", "الي", "النبي", "الشيخ", "الكذاب", "القدر", "الرجل", "الكتاب", "الصغير", "الكبار",
             "الوضوء", "الارجاء", "الله", "الضعيف", "الناس", "الكتب", "المسلمون", "المرجئه", "القضاه", "الخيل", "الجزور", "الاقران", "الدنيا", "العراق", "الاحاديث", "الري",
             "البصره", "الكوفه", "الشام", "الوقت"}
WORD = re.compile(r"[^\s،.:؛؟!,\"]+|[،.:؛؟!,\"]")
FIRST = {fold(w) for w in first_words()} | {"عبد", "عبيد"}


def toks(s: str) -> list[tuple[str, str, int]]:
    """(folded, as printed, position)"""
    return [(fold(m.group(0)), m.group(0), m.start()) for m in WORD.finditer(s)]


def element(t: list, i: int, after_bin: bool = False) -> int | None:
    """End of one element at i: "محمد", "عبد الله", "أبي بكر"."""
    if i >= len(t):
        return None
    w = t[i][0]
    if w in "،.:؛؟!,\"":
        return None
    if w in KUNYA:
        j = element(t, i + 1, True)
        return j
    if w in ("عبد", "عبيد") and i + 1 < len(t) and (w == "عبد" or t[i + 1][0] == "الله"):
        return i + 2 if t[i + 1][0] not in "،.:؛؟" else i + 1
    if w == "عائذ" and i + 1 < len(t) and t[i + 1][0] == "الله":
        return i + 2
    if w in ("ذو", "ذي") and i + 1 < len(t):
        return i + 2
    if after_bin and w in FATHER:
        return i + 1
    if w in NOT or w in BIN or w in NISBA_NOT or len(w) < 2 or w.isdigit():
        return None
    return i + 1


def read_name(s: str, at: int = 0, listed: bool = False, strict: bool = False) -> tuple[str, int] | None:
    """The name that opens s[at:] and the position where it ends. strict: the
    place does not vouch for a name, so the words themselves must."""
    t = toks(s[at:])
    i, keep = 0, []
    if t and t[0][0] in BIN:
        j = 1
        while j < len(t) and t[j][0] in KIN | {"ابن"}:
            j += 1
        i = element(t, j, True) or 0
    elif t:
        i = element(t, 0) or 0
    if not i:
        return None
    if strict:
        w, nxt = t[0][0], t[i][0] if i < len(t) else ""
        if not (w in FIRST or w in KUNYA or w in BIN or nxt == "بن"
                or w.startswith("ال") and (nxt in "،" or nxt in FIRST or nxt == "بن")):
            return None
    keep += range(i)
    while i < len(t) and len(keep) < 22:
        w = t[i][0]
        n = t[i + 1][0] if i + 1 < len(t) else ""
        comma = False
        if w == "،" and n in ("يعني", "اعني") and i + 2 < len(t):
            w3 = t[i + 2][0]  # "زياد ، يعني ابن أبي حسان"
            if w3 in KUNYA or w3 == "ابن" or w3.startswith("ال") and w3 not in NISBA_NOT:
                i += 1
                continue
            break
        if w == "،" or w == ",":
            # "محمد بن سليم ، أبو هلال": a kunya, nisba or "ابن" after a comma goes on with the name
            j = None
            if n in KUNYA or listed and n in BIN and not (i + 2 < len(t) and t[i + 2][0] in KIN):
                j = element(t, i + (1 if n in KUNYA else 2), n in BIN)
            elif n.startswith("ال") and n not in NISBA_NOT and len(n) > 4 and not (n in FIRST and not listed):
                j = i + 2
            elif listed and n in FIRST and t[0][0] in KUNYA and i + 2 < len(t) and t[i + 2][0] in BIN:
                j = i + 2
            elif n == "مولي" and listed or n in ("صاحب", "والد") and listed and i == 1:
                j = element(t, i + (3 if i + 2 < len(t) and t[i + 2][0] in ("ابن", "بني") else 2), True)  # "مولى بني هاشم"
                while j and j + 1 < len(t) and t[j][0] in BIN | {"،"} and (t[j][0] != "،") and element(t, j + 1, True):
                    j = element(t, j + 1, True)
            if j is None or not listed and j < len(t) and (t[j][0] not in "،.؟:" and t[j][0] not in NOT and t[j][0] not in BIN):
                break
            if not listed and j < len(t) and t[j][0] == "،" and re.match(r"و(?!اهي|اه|لا|هو|كان|ليس|لقبه)", t[j + 1][0] if j + 1 < len(t) else ""):
                break  # a list of men, not one man
            keep += range(i + 1, j)
            i = j
            continue
        if w in ("يعني", "اعني") and (n in BIN or n in KUNYA or n.startswith("ال") and n not in NISBA_NOT):
            i += 1
            continue
        if w in BIN:
            j = i + 1
            while j < len(t) and t[j][0] in KIN | {"ابن", "بن"}:
                j += 1
            j = element(t, j, True)
        elif w in KUNYA:
            j = element(t, i)
        elif w.startswith("ال") and len(w) > 4 and w not in NISBA_NOT:
            j = i + 1
        elif w == "مولي" and n:
            j = element(t, i + (2 if n in ("ابن", "بني") else 1), True)
            if j and j < len(t) and t[j][0] == "بن":
                j = element(t, j + 1, True)
        elif w == "كاتب" and n == "الليث":
            j = i + 2
        elif w in FIRST and w not in NOT and (t[0][0] in KUNYA or t[0][0].startswith("ال")) and not any(t[k][0] == "بن" for k in keep):
            j = element(t, i)  # "أبو اليقظان عثمان بن عمير"
        else:
            break
        if j is None:
            break
        keep += range(i, j)
        i = j
    words = [t[k][1] for k in keep]
    for k, w in enumerate(words):  # "ذكر أبا قتادة": the case comes from the sentence
        if fold(w) in ("ابا", "ابي") and (not k or fold(words[k - 1]) not in BIN | KIN | {"مولي", "والد", "صاحب", "بني"}):
            words[k] = "أبو"
    end = at + (t[i - 1][2] + len(t[i - 1][1]))
    return " ".join(words), end


# --- who an item is about ----------------------------------------------------
AZ = r"(?:ل?أب[اوي] ?زرعة(?: عبيد الله بن عبد الكريم(?: الرازي)?)?|ل?أب[اوي] ?حاتم(?: الرازي)?|محمد بن إدريس(?: أبو حاتم)?|سعيد بن عمرو|أبو عثمان)"
S = r"\s*[:،,]?\s*"
AGAIN = rf"(?:{S}-?\s*(?:مرة أخرى|وأنا شاهده?|وكان (?:حاضرا|شاهدا)|بعد ذلك)\s*-?)?"
SAID = rf"(?:و|ثم |ف)?(?:قال(?: لي)?|سمعته|سمعت|شهدت|شهدته|رأيت|حضرت|سألته|سألتهما)(?: {AZ})?{AGAIN}(?: يقول| يذكر| يحكي)?(?: لي)?"
ASK = rf"(?:و|ف)?(?:قلت|قيل)(?: له| {AZ})?(?:{S}(?:وأنا شاهد|مرة أخرى|أو قال له غيري))?{S}"
QUAL = r"(?:يقال{S}(?:إن|أن) |يروى{S}عن يحيى القطان أنه قال{S}|كتبت عن |بلغك أن أحمد بن حنبل كان يضعف |في حديث |أحاديث |حديث رواه |إن سماع )".replace("{S}", S)
# places that vouch for a name, in the order they are tried
VOUCH = [re.compile(p) for p in (
    rf"^{ASK}(?:{QUAL})?(?:[فو](?=[أا]بو |[أا]بي |[أا]بن |محمد |شعبة |شبابة |داود |إسماعيل |بشر |العباس |الخفاف ))?",
    rf"^(?:{SAID}{S})?(?:و|ف)?(?:أنا أسمع{S})?(?:سألت|سألته|سألتهما|سئل)(?: {AZ})?(?:{S}وأب[اي] حاتم)?(?:{AGAIN})?{S}(?:أبو زرعة{S}وأنا شاهد{S})?عن (?:اسم )?",
    rf"^(?:{SAID}{S})?و?(?:ذكرنا|ذكرت|ذكر)(?: له| عند أبي زرعة| {AZ}| أصحاب مالك{S}فذكرت)?(?: في حديث جرى عنده)?{S}",
    rf"^(?:{SAID}{S})?(?:مرة أخرى{S})?في (?!حديث |أحاديث |كتاب|\")",
    r"^و?رأيت أبا زرعة يسيء (?:القول|الرأي) في ",
    r"^(?:شهدت أبا زرعة |و)?مر بحديث ل",
    r"^وحديث أهل العراق ، عن ",
)]
VERDICT = (r"(?:و?واهي|و?واه|ضعيف|ضعيفان|واهيان|لين|ليس|لا|لم|متروك|منكر|ثقة|صدوق|صدوقان|شيخ|كذاب|كان|يخطىء|يهم|يحدث|يروي|زنديق|رجل|آفة|هالك|يكذب|ذاهب|هو|من|"
           r"قدري|عندي|سمع|سكتوا|إنما|يقاربون|أيوب|يقال|تغير|يحتاج|ما)")
# weaker places: the words must look like a name, and a predicate follow
WEAK = [re.compile(p) for p in (
    rf"^(?:{SAID}{S})?(?:و)?",
    rf"^{SAID}{S}(?:كان|لم يكن|لم يسمع|ما تركت الكتاب عن|أظن|يريبني أمر|وهم|لما مات|بلغني أنك لقيت|حدثنا يحيى بن المغيرة{S}حدثنا جرير{S}عن رقبة{S}قال{S}كان) ",
)]
# a report with a chain: what the last speaker says
CHAIN = re.compile(r"^(?:قال أبو عثمان\s*[:،]\s*)?(?:و)?(?:حدثن[ايى]|حدثني|أخبرنا|سمعت|قال أبو عثمان|وقلت لسليمان|قال أحمد بن طاهر|قال لي أحمد بن الفرات|وقال ابن أبي حاتم)")
TOLD = [re.compile(p) for p in (
    r"(?:سألت|سئل|وسئل|سألته|فسألناه|سألوه)[^.؟]{0,40}?\sعن (?:الرواية عن |حديث من حديث )?",
    r"ما تقول في (?:حال )?",
    r"(?:ذكر له|وذكرت له|ذكر يوما يزيد بن هارون|وذكر|ذكر) ",
    r"(?:يقول|قال|قالا)\s*:?\s*(?:كنت أجالس|كان|لم يكن|قدم|اجتمع|اشترى|تركت أحاديث|لقيت|لقينا|أتيت|جلست إلى|إن|أن|مات) ",
    r"(?:يقول|قال)\s*[:،]?\s*",
    r"(?:يعني|وذكرت له|لا يسوي حديث|عليك ب|من حديث|استعديت على|بالله أن|أكتب عن|تأتي) ?",
)]
# the judged man of a passage that opens with a hadith or a story
INSIDE = [re.compile(p) for p in (
    r"[؟\"]\s*\.?\s*(?:فقال|قال)\s*:\s*(?:هذا|ذاك)(?: عيسى)? (?=إسماعيل بن|سيف بن|محمد بن دينار)",
    r"في حديث ذكرناه ، فقال : هذا ",
    r"هذا من ناصح ، يعني من ", r"هذا من (?=ناصح)",
    r"يقال له : ", r"رواه (?=عبد الرحمن بن مالك)", r"فقلت : (?=سلم بن سالم)",
    r"من حديث (?=أحمد بن عبد الرحمن)", r"سمعتها من ",
    r"يرويه (?=كثير بن سليم)", r"فكلمه أن يقبل ", r"عندك في ", r"بعد ذلك ، في ", r"بشيء عن محمد بن عوف ، عن ",
    r"أدخلت في هذا الجزء : ", r"إن أحاديث (?=ابن حميد)", r"حدثنا (?=بزيع)",
)]
CRITICS = {"أبو زرعة", "أبو حاتم", "أبو عثمان", "يحيى بن معين", "أحمد بن حنبل", "شعبة", "سفيان", "يحيى", "علي بن المديني", "أحمد"}
# goes on about the man before and names nobody
GOES_ON = re.compile(rf"^(?:{ASK}(?:حدث |يحدث )|قال أبو زرعة : (?:وقال يحيى بن معين : هو|لم تحترق كتبه)|وأما إبراهيم بن موسى ، فسمعته|"
                     r"وحدثنا أبو زرعة ، عن شيخ له ، عن علي ، بحديث|حدثنا علي بن عبد المؤمن بن علي ، قال : سمعت دبيس|سمعت أبا زرعة يقول : كذاب يكذب على من لقي)")
# Wordings that come once: the words of the item right before the name.
CUES = {
    12: "لا تحدث عن ", 291: "القاصي الدار ، كان ", 4: "ورميت به ، منهم : ", 14: "أبو زرعة : كان ", 27: "متى مات ", 41: "يقول : كان ", 48: "احترق حصن ل", 50: "يقول : سماع ",
    51: "شعبة ، وسفيان ، ف", 54: "حدثنا عن ", 58: "زرعة : كان ", 59: "ليس على ", 69: "معين ، حديث ", 85: "تكثر عن ", 86: "أو عن ",
    87: "قال : حديث ", 90: "التل ، يعني ", 92: "قال : هو ", 115: "قال : ", 118: "لبررت أن ", 123: "احتججت عليه ، عن ", 135: "معين يقول : ",
    136: "عن يحيى كان ", 142: "كنت سمعت ", 143: "ينكر حديث ", 147: "حديث رواه ", 157: "حنبل في ", 167: "استعديت على ", 176: "رقبة ، أن ",
    177: "قلت لأبي زرعة : ", 178: "فقلت : عن ", 182: "زرعة ، في ", 194: "مئة حديث ، عن ", 265: "، هو ", 272: "كنا عند ",
    280: "يضعان الحديث : ", 281: "يقول : ", 288: "أخطأ فيه ", 294: "وقال لي ", 297: "اشترى ", 302: "قال : ذاك ", 317: "قلت ل", 321: "قال : ",
    322: "سئل عن ", 323: "وقال يوما ", 332: "حنبل : بين ", 333: "ذات يوم ", 334: "نعم . قلت : ", 335: "يقال له ", 345: "قلت : عن ",
    354: "عمرو بن علي ، حدثنا ", 362: "يقال له ا : ل", 370: "دفع إلى ", 378: "لو جوزنا ", 379: "قلت : حديث ", 386: "بحديث ، عن ",
    409: "فقال : ", 421: "حنبل : كان ", 429: "قال لي : من ، ", 443: "مسائل ", 468: "لا يرى الكتابة عن ", 473: "أسد ، حدثنا ",
    476: "في أمر ", 480: "العلجان ، يعني ", 481: "زرعة : قال ", 482: "قلت : ", 486: "حاتم : قال لي ", 491: "زرعة حديث ", 497: "\" ، حديث ",
    498: "حنبل يقول : ", 502: "زرعة : إن ", 503: "روى هذا الحديث ", 504: "فقلت له : حدثنا به ", 507: "\" ، حديث ", 509: "شعبة في ",
    510: "الشعبي ، قال : حدثني ", 900: "الذي ألفه ", 902: "من هو ؟ قال : ", 903: "ضبة ؟ قالوا : من هو ؟ قال : ", 906: "أطعن في الرجال من ",
    908: "جويبر ، عن ", 909: "قال : قلت لل", 910: "قال : قلت لل", 915: "أخبرني ", 933: "زرعة : حديث ", 936: "الذي رواه ", 937: "قال : سألت ",
    938: "قال رجل ل", 939: "متى لقيت ", 942: "عن حديث ", 956: "يعنى بإسناد ", 958: "معين عن ", 960: "إدريس : قال ",
    962: "يزيد يقول : سمعت ", 963: "سئل عن ", 964: "يسميه : ", 965: "حدثنا أبو بكر ، عن ", 966: "ودخل على ", 968: "ما تقول في ",
    972: "يرويه ", 973: "كان عندنا ، يسمى ", 979: "كتب معي ", 981: "يقول : قال ", 982: "يقول : قال ", 983: "ذكر له عن ", 986: "حنبل ، عن ",
    987: "وقلت : سمعت ", 988: "أبو مسعود : كان ", 989: "يزيد بن هارون ", 992: "لأبي عاصم : إن ", 993: "الهيثم ، يعني ", 994: "كتاب قيس ، من ",
    995: "زرعة : كان ", 996: "حدثكم به ", 1003: "بن إسماعيل ، قال : سمعت ", 1004: "يحيى ، ذكر ", 1005: "بن يونس ، عن ", 1008: "منها ل",
    1009: "رأيت أسباب ", 1010: "قال : لقيني ", 1021: "زرعة : لقي ", 1024: "زرعة ، في ", 1029: "وهو عندي ", 1030: "سترت على ",
    1031: "حنبل عن حديث ", 1042: "إن سماع ", 1043: "جاء رجل إلى ", 1046: "أسكت ، أخطأ ", 1050: "يعني في ", 1053: "\" : كان ",
    1056: "وقال لنا أبو زرعة : ", 1058: "عن عبد العزيز بن الخطاب ، عن ",
}
# Read as if about a man, but about a hadith, a point of method or a story.
NOBODY = {56, 134, 196, 410, 500, 907, 917, 922, 926, 948, 984, 990, 1048}
THROUGH = re.compile(r"^\s*،?\s*(?:عن(?! [^؟]{0,40}(?:منكرات|غير))|حدثنا|حدثهم)\s")
ISMU = re.compile(r"(?:اسمه|واسمه|يسمى|، هو\s*:|ذلك)\s*:?\s*(?!يقول)")


def find_name(num: int, s: str, before: str | None) -> tuple[str, str] | None:
    """(name, how it was found) for one item, s without square brackets."""
    if num in NOBODY:
        return None
    if num in CUES:
        cue = CUES[num]
        at = s.index(cue) + len(cue)  # stops the run if the words are not there
        if cue.endswith("لل"):  # "للضحاك"
            s = s[:at] + "ال" + s[at:]
        n = read_name(s, at)
        assert n, f"no name after the cue of {num}"
        return n[0], "cue"
    s = re.sub(r"\s*-\s*وأنا شاهد\s*-\s*", " ", s)
    chain = CHAIN.match(s) and not re.match(rf"^{SAID}(?=[^ء-ي])", s) and not re.match(rf"^(?:و)?سمعت (?:{AZ})", s)
    if chain:
        if before and (hit := again(s, before)):
            return hit, "again"
        for rx in TOLD:
            for m in reversed(list(rx.finditer(s[:420]))):
                n = read_name(s, m.end(), strict=True)
                if n and n[0] not in CRITICS and not re.match(r"\s*(?:[:،]\s*)?(?:حدثن|سمعت|أخبرن|عن |قال|يقول|:)", s[n[1]:]):
                    return n[0], "told"
        return None
    for k, rx in enumerate(VOUCH):
        m = rx.match(s)
        if m and (n := read_name(s, m.end())):
            f = fold(n[0]).split()[0]
            if n[0] in CRITICS or f[0] == "ل" and f not in FIRST and (f[1:] in FIRST or f[1:] in KUNYA) or k < 2 and THROUGH.match(s[n[1]:]) and "أحاديث" not in m.group(0) and "في حديث" not in m.group(0):
                continue
            return n[0], f"vouch{k}"
    for rx in INSIDE:
        m = rx.search(s)
        if m and (n := read_name(s, m.end())):
            return n[0], "inside"
    for k, rx in enumerate(WEAK):
        for m in filter(None, [rx.match(s)]):
            n = read_name(s, m.end(), strict=True)
            if n and n[0] not in CRITICS and (k or re.match(rf"\s*[،,]?\s*(?:و[^،]{{3,40}}،?\s*)*{VERDICT}(?![ء-ي])", s[n[1]:])):
                return n[0], f"weak{k}"
    if before and (hit := again(s, before)):
        return hit, "again"
    return None


def again(s: str, before: str) -> str | None:
    """The man of the item before, named again: "أبان بن أبي عياش" … "أبان"."""
    f = re.sub(r"(?<![ء-ي])ال", "", fold(before)).split()
    tries = [f[:5], f[:4], f[:3], f[:2]] if len(f) > 1 else [f]
    if len(f) > 3 and f[1] == "بن" and "بن" in f[3:]:
        k = f.index("بن", 3)
        tries.append(["ابن"] + f[k + 1: k + 2])
    if f[0] not in ("ابو", "ابن", "عبد", "محمد", "علي", "عمر", "سعيد", "عبيد") and len(f) > 2:
        tries.append(f[:1])
    t = toks(s)
    bare = [re.sub(r"^ال", "", w[0]) for w in t]
    for q in tries:
        if q[-1] in ("بن", "ابو", "ابي", "عبد") or len(q) == 2 and q[0] in ("عبد", "عبيد"):
            continue
        for i in range(len(t) - len(q) + 1):
            x = bare[i: i + len(q)]
            if len(q) == 1 and (i and t[i - 1][0] in BIN | KUNYA or i + 1 < len(t) and t[i + 1][0] == "بن" and len(f) > 1):
                continue
            if x == q or q[0] == "ابو" and x[0] in ("ابا", "ابي") and x[1:] == q[1:]:
                n = read_name(s, t[i][2])
                return n[0] if n else None
    return None


def with_ism(name: str, s: str) -> str:
    """"أبو سنان … واسمه عيسى بن سنان القسملي": the kunya with its name."""
    if fold(name).split()[0] not in KUNYA or " بن " in name:
        return name
    for m in ISMU.finditer(s[:330]):
        n = read_name(s, m.end(), strict=not re.match(r".*سم", m.group(0)))
        if n and fold(n[0]).split()[0] not in KUNYA:
            return f"{name} {n[0]}"
    return name


def of_two(name: str, s: str) -> str:
    """"حارثة ، وعبد الرحمن ابنا أبي الرجال": the first with the father of both."""
    if " " in name:
        return name
    m = re.search(rf"{re.escape(name)} ، و\S+(?: \S+)? (?:ابنا|ابني) ", s)
    n = read_name(s, m.end()) if m else None
    return f"{name} بن " + re.sub(r"^أبو ", "أبي ", n[0]) if n else name


def other_man(p: str) -> str | None:
    """A later paragraph that passes to another man: "وسعاد ، ضعيف ." """
    s = spaced(p)
    m = re.match(r"^و(?:أمرني أبو زرعة أن أضرب على حديث )?", s)
    n = read_name(s, m.end()) if m else None
    return n[0] if n and re.match(r"\s*(?:، ضعيف|من أهل مرو ليس من أهل العلم|وأبى أن يقرأ)", s[n[1]:]) else None


def spaced(t: str) -> str:
    """For reading only: the editor's brackets off, a space before every stop."""
    return re.sub(r"\s+", " ", re.sub(r"([،.:؛؟,])", r" \1 ", re.sub(r"[\[\]]", " ", t))).strip()


def items() -> tuple[list[dict], int]:
    """The numbered items, and the size of the whole book in letters."""
    book = SRC.read_text(encoding="utf-8").split("#META#Header#End#")[1]
    out: list[dict] = []
    waiting: list[dict] = []
    letter = None
    for line in book.splitlines():
        for m in PAGE.finditer(line):  # the mark closes its page
            for it in waiting:
                it["page"] = (int(m.group(1)), int(m.group(2)))
            waiting = []
        line = LEAF.sub(" ", PAGE.sub(" ", line))
        body = re.sub(r"^(?:#|~~)\s*", "", line).strip()
        if m := LETTER.match(clean(body)):
            letter = m.group(1)
            continue
        m = ITEM.match(line)
        if m:
            n = int(m.group(1))
            assert n == len(out) + 1, f"the run of numbers breaks at {n}"
            out.append({"num": n, "lines": [m.group(2)], "page": None, "letter": letter if LIST[0] <= n <= LIST[1] else None})
            waiting.append(out[-1])
        elif END.match(clean(body)):
            out[-1]["closed"] = True
        elif out and body and not line.startswith("###") and not out[-1].get("closed"):
            if re.match(r"^كتاب أسامي الضعفاء", body):  # the title page of the list
                out[-1]["closed"] = True
                continue
            out[-1]["lines"].append(line)
    return out, len(re.sub(r"[^ء-ي]", "", re.sub(r"ms\d+|\(\d+\)", "", book)))


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    its, size = items()
    out: list[dict] = []
    left: list[tuple[int, str]] = []
    before, last = None, -1  # the man of the item before, and its number
    for it in its:
        paras = [p for p in (clean(p) for p in paragraphs(it["lines"])) if re.search(r"[ء-ي]", p)]
        num, listed = it["num"], LIST[0] <= it["num"] <= LIST[1]
        text = "\n".join(paras)
        s = spaced(" ".join(paras))
        if listed:
            n = read_name(spaced(paras[0]), listed=True)
            hit = (n[0], "list") if n else None
        elif last == num - 1 and out and GOES_ON.match(s):
            out[-1]["text"] += "\n" + text
            last = num
            continue
        else:
            near = last == num - 1 or CHAIN.match(s) and num - last < 8
            hit = find_name(num, s, before if near else None)
        if not hit:
            left.append((num, text))
            continue
        name = re.sub(r"\bبن بن\b", "بن", hit[0] if listed else of_two(with_ism(hit[0], s), s))
        cut = next((k for k, p in enumerate(paras) if k and not listed and other_man(p)), None)
        second = "\n".join(paras[cut:]) if cut else None
        if cut:
            text = "\n".join(paras[:cut])
        before, last = name, num
        vol, page = it["page"]
        for k, (who, body) in enumerate([(name, text)] + ([(other_man(paras[cut]), second)] if cut else [])):
            out.append({
                "id": f"{WORK}-v{vol:02d}-{num}" + ("-2" if k else ""), "work": WORK, "num": num, "vol": vol, "page": page,
                "female": False, "sigla": [], "name": who, "header": body.replace("\n", " ")[:300],
                "section": ["أسامي الضعفاء", it["letter"]] if listed else [], "nazil": None,
                "deaths": [], "births": [], "chars": 0, "text": body, "_how": hit[1],
            })
    how = {r["num"]: r.pop("_how") for r in out}
    for r in out:
        scan = r["text"].split("\n")
        r["deaths"], r["births"] = dated(scan, DEATH_RE)[:8], dated(scan, BIRTH_RE)[:4]
        r["chars"] = len(r["text"])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in out:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    kept = sum(len(re.sub(r"[^ء-ي]", "", r["text"])) for r in out)
    if "--left" in sys.argv:
        for n, t in left:
            print(n, t.replace("\n", " / ")[:400])
    if "--names" in sys.argv:
        for r in out:
            print(r["num"], how[r["num"]], "|", r["name"], "|", r["header"][:110])
    print(f"{WORK}: {len(out)} records from {len(its)} items, {len(left)} left out, {kept / size:.1%} of the text")


if __name__ == "__main__":
    main()
