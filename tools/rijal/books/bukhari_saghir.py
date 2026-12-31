# -*- coding: utf-8 -*-
"""
Split al-Bukhari's al-Tarikh al-saghir (d. 256; really his al-Tarikh al-Awsat)
into one record per statement about a person — no model.

The book goes by decades of death. The file has headings for the decades only;
under them the text runs on without full stops, and its paragraphs are pages,
not entries. So the cut is made on the wording. A record opens at
  death    "مات / توفي / قتل X", "مات فيها X", "أن X توفي"
  name     "كنية X أبو …", "واسم أبي X …"
  lemma    a name of two elements or more that stands where a sentence ends and
           runs into a rijal formula: "X بن Y عن … منكر الحديث"
  about    "رأيت / لقيت X", "سألت فلانا عن X", "كان X …", "ترك أحمد حديث X",
           "وأما X", "ومنهم X", "قصة X"
together with the chain or the "قال فلان" that leads to it, and runs to the next
such opening. A report with a chain of its own stays in the record only if it
names the person again. Statements that follow each other about one person are
one record; the same person met again later in the book gets another. Where one
verb has several subjects ("مات يزيد وعطاء وعبد الملك سنة …") each gets a record
with the same text.

Name: as the text has it. A single name is filled out from the words of the
record ("وهو بن …", "واسمه …") or from the last record that has it in full.
Deaths: the book mostly writes "سنة خمس وثلاثين"; the decade heading gives the
century (`written` keeps the number as printed). `death_range` is the year of an
obituary, or the decade when it states none; other statements have none.

Left out: the editor's preface, what is told of the Prophet himself, and reports
that are about nobody in particular (hadith variants, events, lengths of reigns).

Output: .rijal-sources/derived/works/bukhari_saghir.jsonl

Usage:
    python -X utf8 tools/rijal/books/bukhari_saghir.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from arabic_numbers import HUNDREDS, TEN, TENS, UNITS, years_in  # noqa: E402
from parse_tahdhib_kamal import BIRTH_RE, clean, dated, fold  # noqa: E402
from split_works import first_words  # noqa: E402

REPO = Path(__file__).resolve().parents[3]
WORK = "bukhari_saghir"
SRC = next((REPO / ".rijal-sources" / "openiti").glob("0256Bukhari.TarikhSaghir*"))
OUT = REPO / ".rijal-sources" / "derived" / "works" / f"{WORK}.jsonl"

# The decades in book order; several headings lost words ("عشر إلى تسعين ومائه").
# None: about the Prophet. A string: the section is about that person.
SECTIONS = [
    ("[رسول الله", None), ("حديث أم كلثوم", "أم كلثوم ابنة رسول الله"), ("حديث زينب", "زينب بنت رسول الله"),
    ("قصة خديجة", "خديجة بنت خويلد"), ("حديث رقية", "رقية بنت رسول الله"), ("وممن مات في عهد", (1, 11)),
    ("وفاة رسول الله", None), ("من مات في خلافة أبي بكر", (11, 23)), ("ذكر من مات في خلافة عثمان", (23, 35)),
    ("ذكر من مات بعد عثمان", (35, 40)), ("ذكر من مات في سنة أربعين", (40, 50)), ("ذكر من كان بعد الخمسين", (50, 60)),
    ("عصر من بين الستين", (60, 70)), ("ذكر من مات من بين السبعين", (70, 80)), ("ما بين الثمانين", (80, 90)),
    ("ذكر من مات ما بين التسعين", (90, 100)), ("ذكر من مات من بين المائة", (100, 110)),
    ("من بين عشر ومائة", (110, 120)), ("ما بين عشرين إلى ثلاثين", (120, 130)), ("", (120, 130)),
    ("عشر إلى أربعين ومائة", (130, 140)), ("عشر ما بين الأربعين", (140, 150)), ("ما بين عشر إلى ستين", (150, 160)),
    ("ما بين عشر إلى سبعين", (160, 170)), ("ما بين عشر إلى الثمانين", (170, 180)), ("عشر إلى تسعين", (180, 190)),
    ("عشر إلى مائتين", (190, 200)), ("عشر إلى عشر ومائتين", (200, 210)), ("عشر إلى عشرين ومائتين", (210, 220)),
    ("من مات فيما بين إحدى عشرة", (211, 215)), ("من مات فيما بين خمس عشرة", (215, 220)),
    ("عشرة إلى ثلاثين ومائتين", (220, 230)), ("عشر إلى أربعين ومائتين", (230, 240)), ("", (240, 250)),
    ("من مات بعد خمسين ومائتين", (250, 260)), ("", (251, 256)), ("من مات في سنة إحدى", (251, 251)),
    ("من مات في سنة اثنين", (252, 252)), ("من مات في ثلاث", (253, 253)), ("من مات في خمس", (255, 255)),
    ("من مات في سنة ست", (256, 256)),
]

W = lambda s: set(s.split())  # noqa: E731
NUM = set(UNITS) | TEN | set(TENS) | set(HUNDREDS) | W("بضع نيف ثمانون سبعون ستون خمسون اربعون ثلاثون عشرون تسعون مايتين ميه مايه")
CHAIN = W("حدثنا حدثني وحدثنا وحدثني حدثتنا حدثتني أخبرنا أخبرني وأخبرنا وأخبرني ثنا وثنا أنا انا أنبأنا نا")
CHAIN_ON = CHAIN | W("قال قالا قالوا قالت سمعت سمع سمعنا عن يقول أنه أخبرهم أخبره حدثه حدثهم يعنى يعني هو وهو وعن و")
SAID = W("قال وقال قالا قالوا وقالوا قالت يقول فقال تقول يقولون وقالت فقالت")
DEATH = W("مات ماتت توفي توفى توفيت قتل قتلت استشهد هلك أصيب")
KIN = {"أبي": "f", "أبى": "f", "عمي": "u", "عمى": "u", "جدي": "g", "جدى": "g", "أخي": "b", "أخى": "b"}
SKIP_AFTER_DEATH = W("فيها فيه بها بعده بعدها قبله قبلها قريبا منه أيضا")
NOT_NAME = W(
    "سنة في قبل بعد رسول النبي نبي وهو هو زمن زمان من عن على إلى يوم رجل الناس بالمدينة بمكة بالبصرة بالكوفة ببغداد بمصر بالشام "
    "و ثم مع عند وقال قال ومات مات أنه أن إن كان وكان بن ابن هذا أول آخر في الليل ليلة وأنا وأنت وله قوم أحد أهل فلان منذ حين "
    "النبي الذي التي الذين الله صلى رضي حتى مظلوما أخي أخوه أبوه ابنه جده عمه أمه أبي أبى ابني لما لا ما غير وفيها فيمن مثله نحوه "
    "شهيدا عام فلم فلما إلا كما بأرض هؤلاء منهم منا بالجابية معه عنه له بها به كلهم الحديث المدينة البصرة الكوفة مكة الشام مصر اليمن "
    "حدثنا حدثني أخبرنا أخبرني ثنا سمع سمعت روى يروى يروي كنية كنيته اسمه اسم أو أي قد لم لن يا كل بعض غيره حديث أحاديث منكر أيام "
    "خلافة إمرة ولاية رمضان شعبان شوال رجب ربيع صفر المحرم الجمل صفين الحرة الفتح بدر خيبر عمره مولى أمير المؤمنين الخليفة قلت "
    "سمعه يعنى يعني يقال ويقال نعم رأيت رأى وهم صاحب زوج امرأة ولد وولد أخو أخت ابنة بنت بنو بنى بني آل أصحاب أمه قاضي قاضى لي لنا "
    "فقال كنا كنت خرج دخل قدم جاء ذكر سألت شهد نزل سكن أصله كوفي بصري مدني مكي شامي ثقة صدوق ضعيف كذاب متروك تركه وتركه "
    "الإسلام الاسلام القرآن الصلاة الصبح الظهر العصر الجمعة السبت الاحد الأحد الاثنين الثلاثاء الأربعاء الخميس الأول الأولى الآخر الآخرة "
    "كناه قرأ أخته عمته أبيه أخيه خاله جدته جدتها ابناه ابنته ابنها ابنه مولاه مولاته مولاها مولاتي الجماعة قران أخيها أمها عمتي خالتي بعضهم بعث "
    "رجلا رجال صلاة أصبح أصح هما هم هي فيما بين دون تحت فوق خلف أمام يحدث كتب كتاب قول قوله")
NOT_NAME |= W("حليف أعتق فكان فقام فتنة فاستعمل وكنيته يجالس فتيا ترك نسبه أظنه ازع كاتب أحدهم بنت فأتى فلقي فلقى فدخل فقتل فرأيت فقلت فسمعت فذكر أراه أحسبه لعله غلام أحدهما والدي عندي منصرفا بعضا بصره ونحن وكنت وذلك فرجع قاتل بمدينة بسمرقند الد عمهم أبوك أخوك ابنك صبرا أناس جماعة رجلان اثنان عامة")
# "على" stands for علي too, which only its place can tell; the others are names as well
NOT_NAME_F = {fold(x) for x in NOT_NAME - W("على ربيع خلف بدر مكي قاتل")}
NISBA_NOT = {fold(x) for x in W("الذي التي النبي الى الحي الأولى الثاني الثالث الرابع الوادي النواحي الأنصاري_ الموالي الليالي الأماني الناس "
                                "المؤمنين الهدي الوحي الكتاب القضاة المهدي_ الأضحى الأخرى القرى المعاصي الموسم الحديث الإسلام الاسلام الله الشئ الشيء الباقي الجاهلي")}
LAQAB = {fold(x) for x in W(
    "الأعور الأحول الأعمش الأعرج الأصم الأزرق الأفرق الأبرش الأشج الأثرم الأكبر الأصغر الطويل الحذاء السمان القطان البزار البزاز الخراز "
    "الخزاز العطار الحناط الخياط الوراق الحمال الخلال الكوسج القاص السراج التمار الزيات الصباغ الصائغ المقرئ المؤدب المؤذن الزاهد العابد "
    "الفقيه الحافظ الضرير الأشقر الفراء الدباغ البكاء الأفوه القناد السقاء القصاب الجزار الطباع الماجشون المعلم الزمن النبيل الشهيد الصقار "
    "الصفار اللحام الجمال الأبح الأحدب الأشدق الأشل الأقطع السمين القارئ الأحمر الأحمس الأفطس الأشعث الأخنس الأحنف الأسود الأصبغ الأنصار "
    "الأمين الصديق الفاروق الحداد الدلال الرزاز الجصاص النجار الهراء الشاعر الكاتب الغساني الامام السماك الناقد الذراع القصير الصغير الكبير النرسي العبد الدقاق الفلاس الأسلع النخاس "
    "القداح الكحال الطحان النحاس اللؤلئي القواس البراد الخباز الرفاء الحجام المقابري المكتب المفلوج الأشرم الأصلع البراء النساج الكيال "
    "الرقاشي الأبلي الضبعي الأشجع الصواف القسام المجدر المطبقي الواسطي الهجري الأعشى الأيلي الأزدي الجسري")}
ABU = W("أبو أبي أبا أبى ابو ابي ابا")
BN = W("بن ابن بنت ابنة")
# words after which a name is an object or part of what goes before
OBJ = W(
    "عن سمع سمعت روى عنه عنها عنهما منه منهم من إلى على مع بن ابن بنت ابنة مولى قال وقال فقال حدثنا حدثني ثنا أخبرنا أخبرني أنا انا رأيت أن إن أنه كان وكان "
    "وهو هو أخو أخي أخت يعنى يعني يقال ويقال نحو بعد قبل زوج امرأة لا يقول بين عند كتب أتى دخل أنكر ترك ضعف تركه كناه نسبه نسبها رماه كناها "
    "قاله اسمه كنيته واسمه وكنيته جد عم خال ابنه أحد صاحب أبو أبي أبا أم عبد حديث أحاديث في تابعه زمن خلافة لقيت سماه سألت لقي رأى أدرك إلا "
    "يا وروى فروى وقد ويروى يروي يروى كنية وكنية اسم واسم آل بنى بني أو أي ثم لقي له إياه فيه خلا سوى مثل وثقه وضعفه كذبه ضعفه يضعف قيل "
    "وقيل وسمع بل حدث حدثه أخبره وعن غير ولد ابنا والد والدة أمه قتله قتلها بنو سأل سألنا لي قلت لنا قالا قالوا تابع خالف خالفه وتابعه مات ومات "
    "توفي توفى وتوفى وتوفي قتل وقتل جاء بلغ ذكر ذكره شهد أتيت أتيته أتينا دخلت حضرت استعمل وولى ولي ولى بعث أمر أرسل دعا فدعا خرج رواه ورواه مر يحيى_ "
    "فقام فجاء فقالت قالت حتى لما فلما حين منذ مثله_ وأبي وأبو ومع ومن وعلى وإلى وأن إنما وإنما ليس عام يوم أيام ليلة بنت_ أهل قول قصة أصحاب لآل وآل مولاة رضيع شرطة شرط يدي جيش")
KINDRED = W("وابنه وأمه عمه وعمه خاله أخوه وأخوه أراه أظنه أحسبه اسمه أسمه سمعه وسمعه نسبة وهرب")
CLOSER = W(
    "الحديث نظر عجائب مناكير عليه حديثه بشئ بشيء يصح كذاب أصح صدوق وسلم عندهم فيه بالوضع يتابع ذلك ونحوها نحوها لين مرسل مثله نحوه بغداد "
    "الكوفة البصرة مكة المدينة الشام مصر اليمن تعالى سمع_ أيضا أحمد يحيى حديثهم سواء ثقة بالحافظ الكوفيين البصريين الشاميين المدنيين المصريين")
STRONG = [W("منكر") | set(), W("سكتوا"), W("متروك"), W("كذاب"), W("تركوه تركه رماه"), W("كناه نسبه"), W("يتكلمون")]
STRONG_W = set().union(*STRONG)
STRONG2 = {"فيه": W("نظر بعض"), "عنده": W("مناكير عجائب"), "لا": W("يتابع يصح يكتب يعرف"), "ليس": W("بشئ بشيء بالقوي بالحافظ بذاك"),
           "في": W("حديثه حديثهم"), "حديثه": W("مضطرب ليس في فيه"), "يخالف": W("في"), "مضطرب": W("الحديث")}
MEDIUM = W("حجازي حجازى عن سمع سمعت روى روت يروى يروي يعد عداده له كوفي بصري بصرى مدني مكي شامي سكن نزل قدم أصله حديثه قاضي قاضى قاص مولى شهد أدرك صاحب عنده يخالف "
           "ضعيف صدوق ثقة هو أخو والد كان يقال رأى حدث لقي ولاه أظنه عامل إمام مولاهم بياع خال ختن لم ليس كنيته وكنيته وهو ويقال")
ABOUT_VERB = W("شهد قتل توفي توفى مات أدرك كان كانت أوصى بلغ ورث أتى قدم عمر ولد رأى هلك أصيب بايع سكن ولي ماتت توفيت لما")
NOT_DEATH_AFTER = W("سنة حين بعد قبل يوم أيام لما فلما زمن منذ حتى عام ليلة الذي إذا كان_ أحدهم بعدما ممن فيمن من التي أن_ ما كيف متى إن ليلة ليلتئذ لولا")
MONTHS_ETC = W("سنة في زمن قبل بعد يوم أيام عام قريبا بمكة بالمدينة بالبصرة بالكوفة بالشام بمصر ببغداد")
VERBISH = W("فقدموا وخلفه وصلى فصلى وروى وسمع ورأى وكنيته عن سمع روى قال وقال حدثنا حدثني كان وكان قلت فقال يقول رأيت ثم وهو هو سمعت يعنى ويروى يروى بين مع ويقال يقال وقيل")
PROPHET = re.compile(r"^(?:رسول|النبي|نبي)\b")


class Text:
    """The words of one section with the page each stands on."""

    def __init__(self, title: str, path: list[str], spec):
        self.title, self.path, self.spec = title, path, spec
        self.w: list[str] = []
        self.page: list[tuple[int, int]] = []
        self.marks: dict[int, str] = {}  # word index -> "item" / "story"


def read() -> list[Text]:
    secs: list[Text] = []
    cur: Text | None = None
    stack: dict[int, str] = {}
    n = 0
    page = (1, 24)
    pending: list[tuple[Text, int]] = []
    for line in SRC.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^### (\|+)\s*(.*)$", line)
        if m or line.startswith("#####"):
            title = clean(m.group(2)) if m else ""
            if not m or title.startswith("EDITOR"):
                cur = None
                continue
            if len(m.group(1)) == 2 and re.match(r"قصة", title):
                cur.marks[len(cur.w)] = "story"
                body = title
            else:
                want, spec = SECTIONS[n]
                assert title.startswith(want), (n, title, want)
                n += 1
                stack = {k: v for k, v in stack.items() if k < len(m.group(1))}
                if title:
                    stack[len(m.group(1))] = title.strip("[] ")
                cur = Text(title, [stack[k] for k in sorted(stack)], spec)
                secs.append(cur)
                continue
        elif cur is None:
            for v, p in re.findall(r"PageV(\d+)P(\d+)", line):
                page = (int(v), int(p))
                for t, i in pending:
                    t.page[i] = page
                pending = []
            continue
        else:
            body = re.sub(r"^(?:#|~~)", "", line)
            body = re.sub(r"بسم الله الرحمن الرحيم|تم الجزء الأول ويليه الجزء الثاني|^إن شاء الله تعالى(?= PageV01P079)|ملاحظة جميعها حواشي|آخر التاريخ والحمد لله رب العالمين", " ", body)
            if line.startswith("#  ومنهم"):
                cur.marks[len(cur.w)] = "item"
            elif re.match(r"^# قصة ", line):
                cur.marks[len(cur.w)] = "story"
        for part in re.split(r"(PageV\d+P\d+)", body):
            pm = re.match(r"PageV(\d+)P(\d+)", part)
            if pm:
                page = (int(pm.group(1)), int(pm.group(2)))
                for t, i in pending:
                    t.page[i] = page
                pending = []
                continue
            for x in clean(part).split():
                # stray note numbers and lone signs are not the book's words
                if re.search(r"[ء-ي]", x):
                    pending.append((cur, len(cur.w)))
                    cur.w.append(x)
                    cur.page.append(page)
    assert n == len(SECTIONS), n
    return secs


class Namer:
    def __init__(self, first: set[str]):
        extra = W("غندر عفان قتادة عكرمة طاوس مجاهد علقمة مسروق عبيدة شريح نافع سالم أنس جابر الحسن الحسين حماد وهيب هشيم معمر مسعر شعبة سفيان وكيع أيوب "
                  "منصور عبيد يحيى عطاء ليث داود يونس خالد عاصم مالك همام أبان حجاج يسار سيف مطرف ميمون دحيم سجادة عمار بندار لوين وهبان وبر وردان واسع وحشي وقاص وليد وابصة وازع طلحة الزبير عائشة حفصة صفية زينب فاطمة")
        self.first = {fold(x) for x in first | extra if x not in ABU | BN and fold(x) not in NOT_NAME_F}

    def nisba(self, x: str) -> bool:
        f = fold(x)
        return f in LAQAB or (len(f) > 4 and f.startswith("ال") and f.endswith("ي") and f not in NISBA_NOT)

    def elem(self, w: list[str], i: int, after_bn: bool = False) -> int:
        """End of the name element opening at i; i itself if there is none."""
        n = len(w)
        if i >= n:
            return i
        x = w[i]
        if x == "على" and not after_bn:
            return i + 1 if i + 1 < n and w[i + 1] in BN else i
        if x == "أبي" and after_bn and i + 1 < n and w[i + 1] in BN:      # "بن أبي بن سلول"
            return i + 1
        if x in ABU or x == "أم":
            if i + 1 >= n or fold(w[i + 1]) in NOT_NAME_F and w[i + 1] not in W("الحديث بصرة"):
                return i
            if w[i + 1] in BN or w[i + 1] in ABU or w[i + 1][0] == "و" and fold(w[i + 1]) not in self.first and fold(w[i + 1][1:]) in self.first:
                return i
            j = i + 1
            return min(n, j + 2) if w[j] == "عبد" else j + 1
        if x == "عبد":
            return i + 2 if i + 1 < n and (w[i + 1].startswith("ال") or w[i + 1] in W("خير ربه مناف يغوث شمس ياليل عمرو عوف عون")) else (i + 1 if after_bn else i)
        if x == "عبيد" and i + 1 < n and w[i + 1] == "الله":
            return i + 2
        if after_bn:
            if x in W("أخي أخت عم بنت ابن أخى خال"):
                return self.elem(w, i + 1, True)
            if fold(x) in NUM or fold(re.sub("^و", "", x)) in NUM and fold(x) not in self.first:
                return i
            return i if fold(x) in NOT_NAME_F and x not in ("بصرة", "سكن") or fold(x) in NISBA_NOT else i + 1
        if x[0] in "وفلب" and fold(x) not in self.first and (x[0] == "و" or fold(x[1:]) in self.first):
            return i
        if fold(x) in self.first or (i + 1 < n and w[i + 1] in BN and fold(x) not in NOT_NAME_F and fold(x) not in NUM and len(x) > 2):
            return i + 1
        return i

    def name(self, w: list[str], i: int, loose: bool = False) -> int:
        """End of the full name opening at i (i if none). `loose`: any word may
        be the name, since the verb before it calls for one."""
        n = len(w)
        if i >= n:
            return i
        kunya = False
        if w[i] in BN:
            j = self.elem(w, i + 1, True)
            if j == i + 1:
                return i
        else:
            j = self.elem(w, i)
            kunya = w[i] in ABU or w[i] == "أم"
            if j == i:
                nis = self.nisba(w[i])
                if not loose and not (i + 1 < n and self.nisba(w[i + 1]) and not nis and fold(w[i]) not in NOT_NAME_F and len(w[i]) > 3
                                      and not re.match(r"[وفبل]|ال", w[i])):
                    return i
                if fold(w[i]) in NOT_NAME_F or fold(w[i]) in NUM or len(w[i]) < 3 and w[i] != "زر" or w[i] == "على":
                    return i
                if w[i][0] in "بلفو" and not nis and not (i + 1 < n and (w[i + 1] in BN or w[i + 1] in ABU or self.nisba(w[i + 1]))):
                    return i
                j = i + 1
        known = fold(w[i]) in self.first
        plain = not kunya and w[i] not in BN  # an ism has been given
        chain = w[i] in BN
        nis_seen = False
        while j < n:
            x = w[j]
            if x in BN and not nis_seen:
                k = self.elem(w, j + 1, True)
                if k == j + 1:
                    break
                j, chain = k, True
            elif x in ABU and w[j - 1] not in BN:
                k = self.elem(w, j)
                if k == j:
                    break
                # "سمع منه وكيع أبو نعيم" does not occur; a kunya belongs to the name before
                j, nis_seen = k, False
            elif self.nisba(x) and not (not chain and j + 1 < n and w[j + 1] in BN and fold(x) in self.first):
                j, nis_seen = j + 1, True
            elif not chain and (kunya and not plain or loose and not known and j == i + 1) and self.elem(w, j) > j:
                j, plain, nis_seen = self.elem(w, j), True, False
            else:
                break
        return j


def full(words: list[str]) -> bool:
    """At least two elements."""
    s = " ".join(words)
    s = re.sub(r"\b(عبد|أبو|أبي|أبا|أبى|أم) (?=\S)", r"\1_", s)
    s = re.sub(r"عبيد الله", "عبيد_الله", s)
    s = re.sub(r"(أب\S)_عبد ", r"\1_عبد_", s)
    return len([x for x in s.split() if x not in ("بن", "ابن", "بنت", "ابنة")]) >= 2


def norm(name: str) -> list[str]:
    f = fold(name)
    f = re.sub(r"\b(?:ابي|ابا)\b", "ابو", f)
    f = re.sub(r"\bابن\b", "بن", f)
    f = re.sub(r"\bعبد (\S)", r"عبد_\1", f)
    f = re.sub(r"\bابو (\S)", r"ابو_\1", f)
    f = re.sub(r"\bام (\S)", r"ام_\1", f)
    return f.replace("عبيد الله", "عبيد_الله").split()


def same(a: str, b: str) -> bool:
    """Could both be one man, seeing that they stand side by side?"""
    x, y = norm(a), norm(b)
    if not x or not y:
        return False
    if x[0] == "بن" or y[0] == "بن":
        p, q = (x, y) if x[0] == "بن" else (y, x)
        return " ".join(p) in " ".join(q)
    if x[0] == y[0]:
        fx = x[2] if len(x) > 2 and x[1] == "بن" else None
        fy = y[2] if len(y) > 2 and y[1] == "بن" else None
        if fx and fy:
            return fx == fy
        nx, ny = {t for t in x[1:] if t.startswith("ال")}, {t for t in y[1:] if t.startswith("ال")}
        return not (nx and ny and not nx & ny) or bool(nx & ny)
    short, long = (x, y) if len(x) <= len(y) else (y, x)
    by_nisba = short[0].startswith("ال") and (short[0].endswith("ي") or short[0] in LAQAB) and "بن" not in short
    return ((short[0].startswith("ابو_") or by_nisba) and short[0] in long) or \
        any(t.startswith("ابو_") and t in long and len(t) > 6 for t in short) and any(t.startswith("ال") and t in long for t in short)


def mentioned(name: str, text: str) -> bool:
    n = norm(name)
    t = " " + " ".join(norm(text)) + " "
    if len(n) > 2 and n[1] == "بن":
        if f" {n[0]} بن {n[2]} " in t or f" و{n[0]} بن {n[2]} " in t or f" بن {n[2]} " in t and not n[2].startswith("ابو_") and n[2] not in COMMON:
            return True
    keys = [k for k in n if k.startswith("ابو_")]
    if n[0] not in ("بن",) and n[0] not in COMMON:
        keys.append(n[0])
    if len(n) > 1 and n[0] == "بن":
        keys.append("بن " + n[1])
    if len(keys) > 1:       # half the book is called so
        keys = [k for k in keys if k not in ("ابو_عبد_الله", "ابو_محمد", "ابو_عبد_الرحمن")]
    if any(f" {k} " in t or f" {k}ا " in t for k in keys):
        return True
    return len(n) > 1 and any(k.startswith("ال") and (f" {n[0]} {k} " in t) for k in n[1:])


# a bare one of these says nothing about who is meant
COMMON = {fold(x).replace(" ", "_") for x in W(
    "محمد أحمد علي عمر عمرو عثمان إبراهيم إسماعيل يحيى الحسن سعيد يزيد موسى إسحاق حماد هشام سفيان خالد عيسى يوسف يعقوب جعفر صالح سليمان "
    "داود عاصم زيد سعد مالك أنس جابر الحسين حسين حسن علقمة نافع سالم عطاء محمود عبدان قتيبة شعبة")} | \
    {"عبد_الله", "عبيد_الله", "عبد_الرحمن", "عبد_الملك", "عبد_العزيز", "عبد_الرزاق", "عبد_الوهاب"}


def cut(t: Text, nm: Namer) -> list[dict]:
    """The openings of a section: [{at, subj: [(a, b)], kind, dv}], and the
    chains that open with no subject ({kind: "chain"})."""
    w, n = t.w, len(t.w)
    ops: list[dict] = []
    lead = 0        # where the chain or "قال فلان" now running began
    lead_end = -1   # the word after it
    teller: tuple[int, int] | None = None
    i = 0
    prev_name_end = -1

    def strip_w(k: int) -> str | None:
        """'وعطاء' -> 'عطاء' where the و joins."""
        x = w[k]
        if len(x) > 2 and x[0] == "و" and fold(x) not in nm.first and x != "وسلم":
            return x[1:]
        return None

    def name_at(k: int, loose=False, joined=False) -> tuple[int, list[str]]:
        if k >= n:
            return k, []
        if joined:
            s = strip_w(k)
            if not s:
                return k, []
            ww = [s] + w[k + 1:k + 24]
        else:
            ww = w[k:k + 24]
            if ww[0] == "على" and k and (w[k - 1] in CHAIN or w[k - 1] in SAID or w[k - 1] in W("مات قتل ومات وقتل كنية")):
                ww[0] = "علي"
        e = nm.name(ww, 0, loose)
        return k + e, ww[:e]

    def start(k: int) -> int:
        """Where the record opens: with the chain that leads here, a few words
        back at most, or with the "قال فلان" right before."""
        gap = k - lead_end if lead_end > 0 else -1
        near = w[lead] in CHAIN and w[k][0] != "و" and w[k] not in W("كنية اسم")
        return lead if gap == 0 or near and 0 < gap <= 8 else k

    def add(at: int, subj: list, kind: str, **kw) -> None:
        subj = [s for s in subj if s and not PROPHET.match(" ".join(s))]
        if subj:
            ops.append({"at": at, "subj": subj, "kind": kind, **kw})

    # two places give names in a row with no verb
    listing = n if t.spec == (211, 215) else min(t.marks, default=0) if t.spec == (1, 11) else 0
    if isinstance(t.spec, str):
        add(0, [t.spec.split()], "about")
        # the last report that names her ends the record; what follows is on other things
        at = [k for k in range(n) if w[k] in CHAIN and w[k - 1] not in SAID | CHAIN] + [n]
        own = [b for a, b in zip(at, at[1:]) if re.search(rf"{t.spec.split()[0]}|{t.spec.split()[1]}|ابنته|ابنة رسول|ابنة النبي", " ".join(w[a:b]))]
        if own and own[-1] < n:
            ops.append({"at": own[-1], "subj": [], "kind": "chain", "note": True})
        return ops
    while i < n:
        x = w[i]
        p = w[i - 1] if i else ""
        if i in t.marks:
            k = i + 1
            while k < n and w[k] in W("في"):
                k += 1
            e, nn = name_at(k, True)
            if nn:
                add(i, [nn], "item" if t.marks[i] == "item" else "about", story=t.marks[i] == "story")
            else:       # "قصة ولد نافع": closes the record before it
                ops.append({"at": i, "subj": [], "kind": "chain"})
                if t.marks[i] == "item":
                    i = e
                    lead_end = -1
                    continue
        if i < listing and (i == 0 or strip_w(i)) and x.lstrip("و") not in DEATH:
            e, nn = name_at(i, joined=i > 0)
            if nn and full(nn) and "بن" in nn:
                add(i, [nn], "death", dv=None)
                i = e
                continue
        if x == "آخر" and i + 1 < n and w[i + 1] == "الجزء":     # the scribe's note between two parts
            ops.append({"at": i, "subj": [], "kind": "chain", "note": True})
        if x in ("منهم", "ومنهم") and (i == 0 or any(m in t.marks for m in range(i - 16, i))):
            e, nn = name_at(i + 1)
            if nn and full(nn):
                add(i, [nn], "item")
                i = e
                prev_name_end, lead_end = e, -1
                continue
        # -- a chain -----------------------------------------------------------
        if x in CHAIN and p not in SAID and not (x in ("أنا", "انا") and i + 1 < n and w[i + 1][0] == "و"):    # "أنا وأمي": I
            lead, k, teller = lead if lead_end == i else i, i, None     # "وقال فلان حدثنا …"
            ops.append({"at": lead, "subj": [], "kind": "chain"})
            broken = False
            while k < n:
                if w[k] in CHAIN_ON or w[k] in CHAIN:
                    # "قال مات", "سمع أبا": a word that is no name ends the chain
                    k += 1
                    continue
                e, nn = name_at(k)
                if nn and teller and teller[1] == k:    # two names with nothing between: the next person
                    broken = True
                    break
                if nn and w[k - 1] not in W("قال قالا يقول أنه"):
                    teller = (k, e)
                elif nn and w[k - 1] in W("قال قالا يقول") and e < n and (w[e] in CHAIN or w[e] in SAID or w[e] in W("سمعت عن")):
                    teller = (k, e)
                elif nn:
                    break
                else:
                    e, nn = name_at(k, joined=True)
                    if not nn or w[k - 1] in W("قال قالا يقول"):
                        break
                k = e
            # step back over connectives that already belong to the report
            while k > i + 1 and w[k - 1] in W("سمع سمعت عن هو وهو أن") and k < n and not name_at(k)[1] and w[k - 1] in W("هو وهو"):
                k -= 1
            lead_end = k
            if teller and teller[1] == k:
                prev_name_end = k
                tn = w[teller[0]:k]
                if k < n and full(tn) and w[k] in W("وكان ويقال نزل سكن أصله كوفي بصرى يعنى") and not set(w[k:k + 9]) & W("قال عن فقال قالا"):
                    add(lead, [tn], "about")    # "حدثني فلان وكان أوثق من أخيه"
                    lead_end = -1
            if broken:
                lead_end = -1
            i = max(k, i + 1)
            continue
        if x in W("سمعت وسمعت") and p not in SAID:
            e, nn = name_at(i + 1)
            if nn and e < n and w[e] in SAID:
                if lead_end != i:
                    lead = i
                teller, lead_end, i, prev_name_end = (i + 1, e), e + 1, e + 1, e
                continue
        # -- "قال فلان" --------------------------------------------------------
        if x in ("قال", "وقال") and p not in SAID:
            k = i + 1
            while k < n and w[k] in W("لي لنا"):
                k += 1
            e, nn = name_at(k)
            if nn:
                nxt = w[e] if e < n else ""
                if len(nn) > 3 and full(nn) and (nxt in ("تركه", "تركوه", "سكتوا") or nxt == "منكر" and e + 1 < n and w[e + 1] == "الحديث"):
                    add(i, [nn], "lemma")
                    i = e
                    continue
                if lead_end != i:
                    lead = i
                teller = (k, e)
                if nxt in W("حدثنا حدثني أخبرنا أخبرني"):       # "قال علي حدثنا …": a report of its own
                    ops.append({"at": lead, "subj": [], "kind": "chain"})
                while e < n and w[e] in SAID | W("سمعت أن أخبرنا أخبرني حدثني حدثنا"):
                    e2, n2 = name_at(e + 1)
                    e += 1
                    if n2 and e2 < n and (w[e2] in SAID or w[e2] in CHAIN_ON or w[e2] in DEATH):
                        teller, e = (e, e2), e2
                    elif n2:
                        break
                lead_end = e
                i = e
                prev_name_end = e
                continue
            if lead_end != i:
                lead = i
            lead_end = i + 1
            i += 1
            continue
        if x in W("ويقال يقال وزعموا زعموا") and i + 1 < n and w[i + 1] in DEATH:
            lead, lead_end = (lead if lead_end == i and x not in ("ويقال", "وزعموا") else i), i + 1
            i += 1
            continue
        # -- a death -----------------------------------------------------------
        core = x if x in DEATH else x[1:] if x[0] in "وف" and x[1:] in DEATH else None
        fiha = x in ("وفيها", "فيها") and i + 1 < n and w[i + 1] in DEATH
        if (core and p not in NOT_DEATH_AFTER) or fiha:
            v = i + 1 if fiha else i
            k = v + 1
            carry = fiha
            while k < n and w[k] in SKIP_AFTER_DEATH:
                carry |= w[k] in ("فيها", "فيه")
                k += 1
            # "ومات فيها في رجب محمد بن بشار"
            if k + 1 < n and w[k] == "في" and w[k + 1] in W("رجب شعبان رمضان شوال"):
                k += 2
            # "وقتل يوم أجنادين من بنى عبد شمس عمرو بن سعيد"
            if k + 2 < n and w[k] == "يوم" and "قتل" in x and x[0] == "و":
                q = k + 2
                if w[q] == "من" and w[q + 1:q + 2] and w[q + 1] in W("بنى بني"):
                    q += 4 if w[q + 2] == "عبد" else 3
                if name_at(q)[1] and full(name_at(q)[1]):
                    k = q
            subj, e = [], k
            if k < n and w[k] in KIN:
                e, nn = name_at(k + 1)
                if nn:
                    subj = [nn]
                elif KIN[w[k]] == "f" and teller:
                    tn = w[teller[0]:teller[1]]
                    if teller[1] < v - 2:       # "عن يزيد بن حميد قال هلك أبي": the teller is the name before the verb
                        tn = next((w[q:v - 1] for q in range(max(0, v - 12), v - 1) if w[v - 1] in SAID and name_at(q)[0] == v - 1),
                                  tn if teller[1] >= v - 5 else [])
                    if tn and tn[0] in BN:
                        subj = [tn[1:]]
                    elif "بن" in tn:
                        subj = [tn[tn.index("بن") + 1:]]
                    e = k + 1
                elif KIN[w[k]] == "g":
                    e = k + 1
            else:
                e, nn = name_at(k, True)
                if nn:
                    subj = [nn]
            if subj and "قتلت" in x and not FEM.match(" ".join(subj[0])):   # "she killed", "you killed"
                subj = []
            if subj and not PROPHET.match(" ".join(subj[0])):
                near = w[e:e + 9]
                dated_ = any(y in MONTHS_ETC for y in near) or carry
                if full(subj[0]) or dated_ or (e < n and w[e][0] == "و"):
                    # more subjects of the same verb, up to "سنة"
                    k, late, tail = e, None, e
                    carry |= "فيها" in w[e:e + 2] or w[e:e + 2] == ["تلك", "السنة"]
                    father = w[v + 1] in KIN        # "هلك أبي … واسمه حميد ويزيد أبو التياح"
                    while k < n and k < e + 90 and not father:
                        if w[k] in VERBISH | W("اسم كنية واسم وكنية") and not (w[k] in ("يقال", "ويقال") and w[k + 1:k + 2] == ["سنة"]) or w[k] in CHAIN or w[k] in DEATH or w[k][1:] in DEATH:
                            break
                        e2, n2 = name_at(k, joined=True)
                        if n2 and n2 != ["أسلم"] and (full(n2) or late is None and (fold(n2[0]) in nm.first or n2[0] in BN or n2[0] in ABU or nm.nisba(n2[0]))) \
                                and w[k - 1] not in OBJ and "والد" not in w[max(e, k - 3):k] and fold(n2[0]) not in NUM:
                            if late is None:
                                subj.append(n2)
                                tail = e2
                            elif "بن" in n2:
                                break
                            k = e2
                            continue
                        if w[k] in W("سنة يوم لثمان لأيام لعشر ليومين بقين ببغداد"):
                            late = k
                        k += 1
                    add(start(i), subj, "death", dv=v, carry=carry, tail=tail)
                    if late is not None and k < n and k < e + 90 and strip_w(k):
                        e2, n2 = name_at(k, joined=True)
                        if n2 and "بن" in n2 and full(n2) and w[k - 1] not in OBJ:
                            nxt = w[e2] if e2 < n else ""
                            add(k, [n2], "death" if nxt not in W("عن سمع يروى روى") else "lemma", dv=None, carry=nxt not in W("عن سمع يروى روى"))
                    i = e
                    prev_name_end = e
                    lead_end = -1
                    continue
            i += 1
            continue
        # -- "كنية X أبو …" / "واسم أبي X …" ----------------------------------
        if x in W("كنية وكنية اسم واسم") and p not in W("عن في من ما"):
            e, nn = name_at(i + 1, True)
            if nn and x.endswith("اسم") and len(nn) >= 1 and nm.nisba(nn[0]):
                e2, n2 = name_at(i + 2)
                if n2 and full(n2):
                    e, nn = e2, n2
            if nn and nn[0] not in ABU or nn and x.endswith("اسم"):
                if x.endswith("اسم") and nn[0] in ABU and all(nm.nisba(q) for q in nn[3 if nn[1] == "عبد" else 2:]):
                    e2, n2 = name_at(e, True)
                    if n2 and n2[0] not in BN and w[e] not in VERBISH:
                        e, nn = e2, nn + n2
                add(start(i), [nn], "name")
                i = e
                prev_name_end, lead_end = e, -1
                continue
            i += 1
            continue
        if x == "وكنيته":       # a slip for "وكنية": "وكنيته الصلت بن دينار الأزدي"
            e, nn = name_at(i + 1)
            if nn and nn[0] not in ABU and "بن" in nn and full(nn):
                add(i, [nn], "name")
                i = e
                prev_name_end, lead_end = e, -1
                continue
        # -- "رأيت X", "سألت فلانا عن X", "كان X", "ترك أحمد حديث X" ----------
        if x in W("رأيت لقيت ولقيت أدركت ورأيت وأما كان وكان فأما تركنا"):
            e, nn = name_at(i + 1)
            if nn and (full(nn)) and (x not in W("كان وكان") or e < n and not re.match(r"ي\S+ه$", w[e]) and w[e] not in W("إذا يقول بن ينكر يضعفه يضعف يتكلم يحدث يقولون ينهى يرمي لا يرى يسميه يثبته يوثقه يحمل يذكر يكره يسأل")):
                add(start(i), [nn], "about")
                i = e
                prev_name_end, lead_end = e, -1
                continue
        if x == "وروى":     # "وروى ربيعة بن سيف أحاديث لا يتابع عليها"
            e, nn = name_at(i + 1)
            if nn and full(nn) and e < n and w[e] in W("أحاديث مناكير"):
                add(i, [nn], "about")
                i = e
                prev_name_end, lead_end = e, -1
                continue
        if x in W("يحدث يحدثان يحدثون أحدث") and p in ("لا", "لم") and i + 1 < n and w[i + 1] == "عن" or x == "من" and "أحدا" in w[max(0, i - 5):i]:
            e, nn = name_at(i + 1 + (x != "من"))
            if nn and full(nn):
                add(start(i - 4) if x == "من" else start(i), [nn], "about")
                i = e
                prev_name_end, lead_end = e, -1
                continue
        if x == "جنازة" or x == "على" and p in W("صليت صلى وصلى صلينا"):
            e, nn = name_at(i + 1)
            if nn and full(nn) and "وهم" not in w[e:e + 2]:
                add(start(i - 1) if start(i - 1) != i - 1 else start(i), [nn], "about")
                i = e
                prev_name_end, lead_end = e, -1
                continue
        if x in W("سألت وسألت سئل"):
            k = i + 1
            e, nn = name_at(k, True)
            k = e if nn else k
            if k < n and w[k] == "عن":
                e, nn = name_at(k + 1)
                if nn and full(nn):
                    add(start(i), [nn], "about")
                    i = e
                    prev_name_end, lead_end = e, -1
                    continue
        if x in W("يوثق ترك وترك تركت ضعف وضعف يضعف يضعفون ضعفوا أنكر تركوا يضعفان"):
            k = i + 1
            for _ in range(6):
                if k < n and w[k] in ("حديث", "أحاديث"):
                    k += 1
                    break
                k += 1
            else:
                k = i + 1
                if x not in W("ضعف يضعف وضعف يوثق"):
                    k = n
                e, nn = name_at(k)
                if nn and not full(nn):     # "ضعف على عمرو بن حكام"
                    k = e
                elif k < n and w[k] in ("على", "علي"):
                    k += 1
            e, nn = name_at(k)
            if nn and full(nn):
                add(start(i), [nn], "about")
                i = e
                prev_name_end, lead_end = e, -1
                continue
        if x in ("أن", "وأن", "إن", "وإن"):
            e, nn = name_at(i + 1)
            if nn and full(nn) and e < n and w[e] in ABOUT_VERB:
                at = lead if lead_end in (i, i - 1) else i + 1
                if lead_end in (i, i - 1) or w[e] in DEATH:
                    add(at, [nn], "death" if w[e] in DEATH else "about", dv=e)
                    i = e + 1
                    prev_name_end, lead_end = e, -1
                    continue
        # -- the next person after a finished date or a list of names ----------
        numbered = i > 1 and p not in W("عثمان أمية") and (fold(p) in NUM or fold(p[1:]) in NUM)
        if numbered:
            e, nn = name_at(i)
            j = not nn
            if j:
                e, nn = name_at(i, joined=True)
            if nn and e < n and nn[0] not in BN and (
                    # "مات هشام سنة سبع وأربعين وإسماعيل سنة خمس وأربعين", "وأشعث قبله بقليل سنة ست"
                    j and (w[e] in W("سنة قبله بعده") or w[e:e + 3] == ["في", "تلك", "السنة"])
                    # "… سنة ثمانين ومائة يوسف بن السفر أبو الفيض كاتب الأوزاعي"
                    or not j and "سنة" in w[max(0, i - 5):i] and nn[0] not in ABU and "بن" in nn and full(nn) and w[e] not in SAID):
                late = j or w[e] in DEATH
                add(i, [nn], "death" if late else "lemma", dv=e if late and w[e] == "سنة" else None, carry=late and w[e] == "في", own=j and w[e] == "سنة")
                i = prev_name_end = e
                lead_end = -1
                continue
        if t.page[i][0] == 2 and p not in OBJ and strip_w(i):
            e, nn = name_at(i, joined=True)
            nx = w[e:e + 2]
            if nn and "بن" in nn and full(nn) and len(nx) == 2 and (
                    nm.nisba(nn[-1]) and (nx in (["سمع", "منه"], ["روى", "عنه"]) or nx[0] in STRONG_W or nx[0] in STRONG2 and nx[1] in STRONG2[nx[0]])
                    or nx == ["هو", "بن"] and nm.nisba(p)):
                add(i, [nn], "lemma", joined=True)
                i = prev_name_end = e
                lead_end = -1
                continue
        # -- a lemma -----------------------------------------------------------
        joined = False
        e, nn = name_at(i)
        if not nn and (p in CLOSER or fold(p) in NUM or fold(p[1:]) in NUM) and strip_w(i):
            e, nn = name_at(i, joined=True)
            joined = True
        if not nn and t.page[i][0] == 2 and prev_name_end != i and p not in OBJ and strip_w(i):
            # "… مجوس أمتي ومحمد بن عيسى العبدي سمع بن المنكدر"
            e2, n2 = name_at(i, joined=True)
            if n2 and "بن" in n2 and full(n2) and nm.nisba(n2[-1]) and e2 < n and w[e2] in W("سمع عن هو وهو"):
                add(i, [n2], "lemma", joined=True)
                i = prev_name_end = e2
                lead_end = -1
                continue
        if not nn and i and (p in CLOSER) and i + 1 < n and nm.nisba(w[i + 1]) and len(x) > 2 and fold(x) not in NOT_NAME_F and x[0] not in "وف":
            e, nn = name_at(i, True)
        if nn:
            nxt = w[e] if e < n else ""
            nx2 = w[e + 1] if e + 1 < n else ""
            strong = nxt in STRONG_W or nxt in STRONG2 and nx2 in STRONG2[nxt]
            led = lead_end == i and lead_end > 0
            closed = p in CLOSER and (p not in W("عليه فيه") or i > 1 and w[i - 2] in W("يتابع يتابعون يتكلمون"))
            sentence = (i == 0 or closed or nm.nisba(p) or prev_name_end == i or fold(p) in NUM or fold(p[1:]) in NUM
                        or p in W("بصرى بصري كوفي كوفى بغدادي بغدادى مدني مكي شامي عجائب"))
            # a name straight after a verdict is always the next person's
            verdict = i > 1 and full(nn) and ("بن" in nn or fold(nn[0]) in nm.first and bool(set(nn) & ABU)) and (
                p in W("تركوه متروك يكذب كذاب أخيرا") or w[i - 2:i] == ["بحديث", "منكر"] or w[i - 2] in W("صاحب يتكلم في تركت فتركت منكر فيه عنده يتكلمون يتابع سكتوا مضطرب ليس يكتب بعض") and p in W("الحديث نظر النظر مناكير عجائب فيه عليه عنه بشئ حديثه بالقوي"))
            # The second volume is mostly notices, so there a full name that runs
            # into "عن" or "سمع" opens one, whatever word stands before it.
            sentence |= verdict or (t.page[i][0] == 2 and not joined and "بن" in nn and p not in OBJ | KINDRED
                                    and nxt in W("عن سمع يقال ويقال روى بصرى منكر مولى كناه"))
            if nxt == "عن" and not verdict and re.match(r"(?:عن (?:\S+ ){1,3}){3,}عن (?:النبي|رسول)", " ".join(w[e:e + 24])):
                ops.append({"at": lead if led else i, "subj": [], "kind": "chain"})     # "عثمان بن عمر عن مالك عن سهيل … عن النبي"
                i = prev_name_end = e
                lead_end = -1
                continue
            # "… يحيى بن آدم شعيب بن الحبحاب مات سنة", "… مائة وستين سنة مجزأة بن ثور أخو شقيق"
            if not joined and "بن" in nn and full(nn) and nn[0] not in BN and p not in OBJ | KINDRED | CHAIN | SAID and i > 1 and w[i - 2] not in ABU and (
                    nxt in DEATH or nxt in W("نزل سكن أصله") or nxt == "له" and nx2 == "صحبة" or nxt == "أخو" and p == "سنة"):
                add(start(i) if led else i, [nn], "death" if nxt in DEATH else "lemma", dv=e if nxt in DEATH else None)
                i = prev_name_end = e
                lead_end = -1
                continue
            # "… حميد بن هلال أبو صالح قيلوية سمع بن عباس": a by-name after the kunya
            if nn[0] in ABU and len(nn) == 2 and prev_name_end == i and p not in OBJ and nx2 in W("سمع عن") and \
                    fold(nxt) not in NOT_NAME_F and nxt[0] != "و" and nxt not in OBJ | MEDIUM:
                add(i, [nn + [nxt]], "lemma")
                i = prev_name_end = e + 1
                lead_end = -1
                continue
            # "… يروى عنه كثير بن عبد الله أبو هاشم الأبلي منكر الحديث"
            verdict |= strong and p in W("عنه عليه") and "بن" in nn and len(nn) > 4 and nm.nisba(nn[-1])
            ok = full(nn) and (p not in OBJ or verdict or led and prev_name_end == i or closed)
            if ok and nn[0] not in BN and not nm.nisba(nn[0]) and (strong or verdict or sentence and (
                    nxt in MEDIUM or nxt == "قال" and "بن" in nn and nm.nisba(nn[-1]))) and not (led and p in SAID and not strong):
                add(start(i) if led else i, [nn], "lemma", joined=joined)
                lead_end = -1
            i = e
            prev_name_end = e
            continue
        e, nn = name_at(i, joined=True)
        if nn:
            if e < n and w[e] in DEATH and len(nn) > 6 and "بن" in nn and nm.nisba(nn[-1]):
                add(i, [nn], "death", dv=e)     # "… وعبد الرحمن بن عوف بن عبد عوف … الزهري مات لست سنين"
            if e < n and w[e] in W("بعده قبله") and full(nn) and "بن" in nn and p not in OBJ:
                add(i, [nn], "death", dv=None)      # "وبشر بن المفضل بعده بشهرين"
            i = e
            prev_name_end = e
            continue
        i += 1
    return ops


FEM = re.compile(r"^(?:أم\s|\S+\s(?:بنت|ابنة)\s)|^(?:عائشة|حفصة|صفية|زينب|فاطمة|ميمونة|سودة|رقية|خديجة|جويرية|أسماء بنت)\b")
AGE = re.compile(r"بن\s(?:\S+\s)?\S*(?:سنة|عشر|ين)\b")


def fill(name: str, body: str, before: list[str], nm: Namer) -> str:
    """A name of one element, filled out from the record or an earlier one."""
    nw = name.split()
    if full(nw) and nw[0] not in BN:
        return name
    ws = body.split()
    for i, x in enumerate(ws):
        if x in ("واسمه", "اسمه") and i < 40 and (nw[0] in BN or nw[0] in ABU):
            e = nm.name(ws, i + 1)
            if e > i + 1:
                got = " ".join(ws[i + 1:e])
                return got if nw[0] in BN else f"{name} {got}"
        if x in ("وهو", "هو"):
            e = nm.name(ws, i + 1)
            got = ws[i + 1:e]
            if not got:
                continue
            if got[0] in BN and nw[0] not in BN and not nw[0] in ABU and i < 45:
                return name + " " + " ".join(got)
            if full(got) and (fold(got[0]) == fold(nw[0]) and nw[0] not in ("عبد", "أبو", "أم")
                              or " ".join(got).startswith(name + " ") or nw[0] in BN and " ".join(nw[1:]) in " ".join(got)):
                return " ".join(got)
    # An earlier record names him in full; not for "بن الزبير" or "محمد", which
    # are many men, nor against the text's own "يعنى الطيالسي".
    meant = re.search(r" يعن[ىي] (ال\S+)", body)
    for b in [] if nw[0] in BN or name == "محمد" else reversed(before):
        if meant and nm.nisba(meant.group(1)) and meant.group(1) not in b.split():
            continue
        if full(b.split()) and b.split()[0] not in BN and same(name, b):
            return b
    if name == "محمد":
        return name
    # named in full later in the same record
    at = next((i for i in range(len(ws)) if ws[i:i + len(nw)] == nw and not (i and ws[i - 1] in CHAIN)), 0)
    for i in range(at, len(ws)):    # not before: there it is the teller's name
        if nw[0] not in BN and ws[i:i + len(nw)] == nw and i + len(nw) < len(ws) and ws[i + len(nw)] in BN:
            e = nm.name(ws, i)
            if e > i + len(nw) + 1:
                return " ".join(ws[i:e])
    return name


OBIT = re.compile(r"(?:^| )[وف]?(?:مات|ماتت|توفي|توفى|توفيت|قتل|قتلت|استشهد|هلك)(?= )")
# where what is said of the death ends
PAST = re.compile(r" (?:و?قال|و?كان|و?كانت|و?سمعت?|و?لقيت|ولقي|و?حج|و?ولد|و?روى|و?يروى|و?حدث\S*|قدم|وقدم|رأيت|و?كنية|و?اسم) ")


# between the death and a year that is then the year of something else
NOT_HIS = re.compile(r"ولد|ولاي|سمع|رأي|رأى|حج|لقي|جالس|الهزيمة|هزيمة|طاعون|الطاعون|خرج|منذ|قدم سنة|حدث|أخبر|بلغ|ومات|بعد|قبل|يدلس|الحديبية")


def year_of(s: str) -> list[tuple[int, bool, str]]:
    """years_in from each "سنة" that is a word of its own (not "حسنة", "السنة")."""
    for m in re.finditer(r"(?:^| )سن[ةه] ", s):
        q = s[m.start():m.start() + 60].replace(" ثنتي ", " اثنتي ")
        v = years_in(q)
        if v and fold(q).replace("ئ", "ي").split()[1:2] == fold(v[0][2]).split()[:1]:
            return v
    return []


def obits(body: str, name: str, nm: Namer, tail: int = 0) -> list[dict]:
    """The years of death stated in `body` for `name`: one to each verb of
    dying that names him or nobody. `tail`: words up to the end of a list."""
    out: list[dict] = []
    ms = list(OBIT.finditer(body))
    for i, m in enumerate(ms):
        s = body[m.start():ms[i + 1].start() if i + 1 < len(ms) else len(body)].strip()
        ws = s.split()
        k = 1
        while k < len(ws) and (ws[k] in SKIP_AFTER_DEATH or ws[k] in KIN):
            k += 1
        e = nm.name(ws, k, True)
        if i and e > k and not same(name, " ".join(ws[k:e])):
            continue
        if i and e == k:        # "ابنه الحسن بن إبراهيم مات سنة …": another man's
            pre = body[:m.start()].split()[-9:]
            own = next((pre[q:] for q in range(len(pre)) if nm.name(pre, q) == len(pre) and "بن" in pre[q + 1:]
                        and not (q and pre[q - 1] in SAID | CHAIN)), None)
            if own and own[0] not in BN and not same(name, " ".join(own)):
                continue
        said = s[:160]
        if not i and tail:
            s = " ".join(["مات"] + body.split()[tail:])
            nxt = OBIT.search(s, 3)
            s = s[:nxt.start()] if nxt else s
        stop = PAST.search(s)
        whole, s = s, s[:stop.start()] if stop else s
        if stop and not year_of(s):     # "مات فلان وقال بعضهم بن يزيد الجزري سنة سبع وثلاثين"
            m2 = re.search(r" سن[ةه] ", whole[stop.start():])
            aside = whole[stop.start():stop.start() + m2.start() + 1] if m2 else ""
            if m2 and len(aside.split()) <= 12 and not NOT_HIS.search(aside):
                s = whole[stop.start() + m2.start():]
        for y, approx, words in year_of(s)[:1]:
            if words == "واحده":        # "in one year"
                continue
            two = re.search(r"سن[ةه] ([ء-ي]+) (?:أو|ويقال|وقيل) ((?:[ء-ي]+ ?){1,4})", s)
            v = years_in("سنة " + two.group(2)) if two and y < 10 and fold(two.group(1)) == fold(words) else []
            if v and v[0][0] >= 10:     # "سنة ثلاث أو أربع وثمانين": the tens belong to both
                second = v[0][0]
                out.append({"year": second - second % 10 + y, "approx": True, "words": two.group(1), "said": said})
                y, approx, words = second, True, v[0][2]
            out.append({"year": y, "approx": approx, "words": words, "said": said})
    return out


def century(d: dict, rng: tuple[int, int]) -> None:
    y = d["year"]
    if y < 100 and rng[1] > 100:
        mid = (rng[0] + rng[1]) / 2
        best = min((c + y for c in (0, 100, 200)), key=lambda v: abs(v - mid))
        unit = [v for v in range(rng[0], rng[1] + 1) if v % 10 == y]
        if y < 10 and unit and not rng[0] - 1 <= best <= rng[1] + 1:   # "سنة ست": the unit alone
            best = unit[0]
        d["written"], d["year"], d["century_source"] = y, best, "decade heading"
    elif y < 10 and rng[0] >= 20:      # no hundreds to add, but the tens are the decade's
        unit = [v for v in range(rng[0], rng[1] + 1) if v % 10 == y]
        if unit:
            d["written"], d["year"], d["century_source"] = y, unit[0], "decade heading"
    if not rng[0] - 1 <= d["year"] <= rng[1] + 1:
        d["off_range"] = True


# words that show that a chain has come to its report
TOLD = W("كان كانت مات ماتت توفي توفى قتل هلك صلى النبي نحوه مثله بهذا منكر نظر الحديث كتب كنت ولدت كنيته وكنية كنية اسم واسم زعم ما رأى رأيت لقيت أدركت سألت ويقال "
         "نزل لقوا جعل قالوا فقال فدخلت فقام يقال روى سكتوا حديثه قدم دخل خرج جاء هرب جنازة والصحيح وقيل بعد قبل في ترك تركه")


# words left at the end of a notice that lead into the next one; the last word is the next one's first
LEADIN = re.compile(
    r"(?:^| )(و?قال (?:غيره|بعضهم)|ويقال|وولد"                       # "وقال غيره | مات يونس"
    r"|و?كان \S+(?: الرحمن| بن \S+)?(?: لا)?(?= (?:يحدث|يضعف|يوثق|يتكلم|ينكر|يرمي|يروي)$)"                  # "وكان يحيى لا | يحدث عن فلان"
    r"|و?قال ال\S+[يى](?= (?:مات|أبو|توفي|توفى))"                    # "قال المقري | مات بن عون"
    r"|و?قال (?:لي )?عل[يى] (?:قيل لابن عيينة|حدثنا سفيان|قال سفيان إني|إن يكن)) \S+$")


def tellers(w: list[str], i: int, end: int, nm: Namer) -> bool:
    """Is w[i:end] "فلان" or "فلان عن فلان"?"""
    while i < end:
        i2 = nm.name(w[:end], i)
        if i2 == i:
            return False
        if i2 == end:
            return True
        if w[i2] != "عن":
            return False
        i = i2 + 1
    return False


def pull(t: Text, q: dict, o: dict, rng: tuple[int, int]) -> None:
    """Open `o` with the chain `q` right before it if nothing but tellers stand
    between, or if its "فيها" points to a year told there."""
    a, b = q["at"], o["at"]
    # the scribe's own chain down to al-Bukhari opens the parts of the book
    a = next((k + 2 for k in range(b - 2, a, -1) if t.w[k] == "البخاري" and t.w[k + 1] == "قال"), a)
    gap, first = t.w[a:b], t.w[b]
    if not 0 < b - a <= 40 or first[0] == "و" and first not in SAID:
        return
    if o["kind"] in ("death", "about") and (first in SAID | DEATH | W("كان رأيت شهدت") or gap[-1] in SAID | W("أن شهدت وصلى")) \
            and not any(x in TOLD or fold(x) in NUM for x in gap):
        o["at"] = a
    elif o["kind"] == "death" and o.get("carry") and (first in DEATH or first == "وقال") and "سنة" in gap and not OBIT.search(" " + " ".join(gap) + " "):
        o["at"] = a
        v = year_of(" ".join(gap))
        if v:
            d = {"year": v[0][0]}
            century(d, rng)
            o["year"] = d["year"]


def main() -> None:
    nm = Namer(first_words())
    out: list[dict] = []
    seen: Counter = Counter()
    total = covered = 0
    for t in read():
        n = len(t.w)
        total += n
        if t.spec is None or not n:
            continue
        rng = t.spec if isinstance(t.spec, tuple) else (1, 11)
        ops = cut(t, nm)
        ops.sort(key=lambda o: o["at"])
        # a chain that leads to a subject is that subject's own opening
        taken = {o["at"] for o in ops if o["subj"]}
        ops = [o for o in ops if o["subj"] or o["at"] not in taken]
        recs: list[dict] = []      # {names, a, b, kinds}
        cur: list[dict] = []       # the records now open (several for a shared obituary)
        year = None
        for o in ops[1:]:   # "وقال فلان", "ويقال" just before an opening belongs to it
            a = o["at"]
            for q in range(a - 1, max(a - 9, 0), -1):
                if t.w[q] in W("قال وقال") and (q == a - 1 or tellers(t.w, q + 1, a, nm)) or q == a - 1 and (
                        t.w[q] in W("فقال ثم") or t.w[q] == "ويقال" and t.w[a] in DEATH):
                    if t.w[a] == "ويقال" and q < a - 1:     # "وقال عيسى بن موسى الأزرق" ends the notice before
                        continue
                    o["at"] = q
                    break
            m = LEADIN.search(" ".join(t.w[max(0, o["at"] - 9):o["at"] + 1]))
            if m and o["subj"]:
                o["at"] -= len(m.group(1).split())
        for q, o in zip(ops, ops[1:]):
            if q["kind"] == "chain" and not q.get("note") and o["subj"]:
                pull(t, q, o, rng)
        for k, o in enumerate(ops):
            a, b = o["at"], ops[k + 1]["at"] if k + 1 < len(ops) else n
            if a >= b:
                continue
            text = " ".join(t.w[a:b])
            if o["kind"] == "chain":
                if len(cur) == 1 and cur[0]["b"] == a and not o.get("note") and (cur[0].get("story") or mentioned(cur[0]["best"], text)):
                    cur[0]["b"] = b
                else:
                    cur = []
                continue
            years = []
            if o["kind"] == "death":
                if o.get("dv") is not None:
                    years = obits(text, " ".join(o["subj"][0]), nm, o.get("tail", a) - a if len(o["subj"]) > 1 else 0)
                    for d in years:
                        century(d, rng)
                if years:
                    year = years[0]["year"]
                elif o.get("year"):
                    year = o["year"]
                if o.get("own"):        # "وإسماعيل سنة خمس وأربعين": the verb stands with the man before
                    years = [{"year": y, "approx": ap, "words": ws, "said": text[:160]} for y, ap, ws in year_of(text)[:1]]
                    for d in years:
                        century(d, rng)
            names = [" ".join(s) for s in o["subj"]]
            two = o["kind"] == "name" and cur and cur[-1]["ops"][-1]["kind"] == "name" and {names[0].split()[0], cur[-1]["best"].split()[0]} <= ABU and \
                norm(names[0])[1:2] != norm(cur[-1]["best"])[1:2]      # "اسم أبي يعفور العبدي … اسم أبي يعفور الصغير"
            if len(names) == 1 and len(cur) == 1 and cur[0]["b"] == a and not two and same(cur[0]["best"], names[0]):
                r = cur[0]
                r["b"] = b
                r["ops"].append(o)
                if len(norm(names[0])) > len(norm(r["best"])) and names[0].split()[0] not in BN and \
                        (not full(r["best"].split()) or " بن " in names[0] and " بن " not in r["best"]):
                    r["best"] = names[0]
                continue
            cur = []
            for nme in names:
                r = {"best": nme, "a": a, "b": b, "ops": [o], "story": o.get("story"), "tail": o.get("tail", a) - a if len(names) > 1 else 0,
                     "carry": year if o.get("carry") and not years else None,
                     "own": years if o.get("own") else None}
                cur.append(r)
                recs.append(r)
        cov = [False] * n
        before: list[str] = []
        for r in recs:
            body = " ".join(t.w[r["a"]:r["b"]])
            for x in range(r["a"], r["b"]):
                cov[x] = True
            name = r["best"] if r["own"] is not None else fill(r["best"], body, before[-8:], nm)
            before.append(name)
            v, p = t.page[r["a"]]
            rec = {"id": "", "work": WORK, "num": None, "vol": v, "page": p, "female": bool(FEM.match(name)), "sigla": [],
                   "name": name, "header": body[:300], "section": t.path, "nazil": None}
            deaths, have = [], set()
            for d in r["own"] if r["own"] is not None else obits(body, r["best"], nm, r["tail"]):
                if r["own"] is None:
                    century(d, rng)
                if (d["year"], d["words"]) not in have:
                    have.add((d["year"], d["words"]))
                    deaths.append(d)
            rec["deaths"] = deaths[:8]
            births = dated([body], BIRTH_RE)[:4] if len(r["ops"]) and len(r["best"]) else []
            for d in births:
                if d["year"] < 100 and rng[1] > 120:
                    mid = (rng[0] + rng[1]) / 2 - 65
                    d["written"], d["century_source"] = d["year"], "decade heading"
                    d["year"] = min((c + d["year"] for c in (0, 100, 200)), key=lambda q: abs(q - mid))
            rec["births"] = births
            if deaths or any(o["kind"] == "death" for o in r["ops"]):
                ys = [d["year"] for d in deaths if not d.get("off_range")] or ([r["carry"]] if r["carry"] else [])
                rec["death_range"] = [min(ys), max(ys)] if ys else list(rng)
            rec["chars"], rec["text"] = len(body), body
            base = f"{WORK}-v{v:02d}-p{p}"
            seen[base] += 1
            rec["id"] = base + (f"-{seen[base]}" if seen[base] > 1 else "")
            out.append(rec)
        covered += sum(cov)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in out:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"{WORK}: {len(out)} records, {covered / total:.1%} of {total} words; "
          f"obituaries {sum('death_range' in r for r in out)}, with a year {sum(bool(r['deaths']) for r in out)}, "
          f"single names {sum(not full(r['name'].split()) for r in out)}")


if __name__ == "__main__":
    main()
