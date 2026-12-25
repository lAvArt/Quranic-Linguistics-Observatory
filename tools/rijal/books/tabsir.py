# -*- coding: utf-8 -*-
"""
Split Ibn Hajar's تبصير المنتبه بتحرير المشتبه (d. 852) into one record per man
named under a spelling — no model.

The book lists names that are written alike. It names a spelling, tells how it
is read, and after a colon gives the men who bear it, one short passage each:
"السمتي ، بالفتح وسكون الميم ثم مثناة : يوسف بن خالد ، عن موسى بن عقبة . |
وخالد بن يوسف المذكور ، عن أبي عوانة . | وبنون وضم أوله … : العماد محمد بن علي
…". A record is one such man with what is said of him; the first man under a
spelling carries the spelling note as well.

How it is cut. The file has no mark for a person, but it keeps the paragraphs of
the print as "|". A paragraph opens a record
  - if a name follows the colon of a spelling note, or "منهم / منها";
  - if it opens with a name ("وفلان بن فلان …") or with "وابنه / وأخوه فلان";
  - if it names a man of a tribe ("وفي الأزد عبرة بن منهب") or one whose spelling
    is disputed ("واختلف في صبيح بن القاسم").
Any other paragraph ("قال ابن نقطة …", a verse, "قلت : ضبطه …") goes on with the
man before it. A paragraph broken by the end of a page is put together again.
Where one paragraph names two or three men in a row ("تميم بن أوس ، وأبو هند ؛
صحابيان", "وابناه : فلان ، وفلان") each has a record with the whole paragraph; where a full
stop parts them ("… بن خيرون . وأخوه عبد الملك") the paragraph is cut there.

Left out: the preface, the list of sources and the colophon at the end,
spellings said only to be common or clear ("ثابت : كثير", "أبان ، بين"),
pointers to another letter, and notes on tribes and places that name no man.

The name is the book's own words, with these helps: "وابنه محمد" takes the father
from the record before ("محمد بن …"); a man under a nisba who is named without it
gets it at the end ("السمتي : يوسف بن خالد" is "يوسف بن خالد السمتي"); "رابغ : ابن
يحيى" is "رابغ ابن يحيى"; أبي at the head of a name is written أبو; "فلان ،
واسمه …" and "سنسن ، لقب أبي سفيان بن العلاء" are named by what follows, with the
first word in known_as. Titles before a name (الحافظ, الشيخ) are not part of it.
Dropped from the text: page and milestone marks, the edition's stray footnote
figures.

Output: .rijal-sources/derived/works/tabsir.jsonl

Usage:
    python -X utf8 tools/rijal/books/tabsir.py [--left] [--on]
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated, fold  # noqa: E402
from split_works import NAZIL, digits, first_words  # noqa: E402

REPO = Path(__file__).resolve().parents[3]
SRC = next((REPO / ".rijal-sources" / "openiti").glob("0852IbnHajarCasqalani.TabsirMuntabih*"))
OUT = REPO / ".rijal-sources" / "derived" / "works" / "tabsir.jsonl"

PAGE = re.compile(r"PageV(\d+)P(\d+)")
HEAD = re.compile(r"^(?:حرف \S+(?: \S+){0,3}|مشتبه (?:النسبة|الأنساب) من .{3,40})$")
PUNCT = set("،؛:.؟?!'")


def words(s: str) -> set[str]:
    return set(fold(s).split())


LINK = words("بن ابن بنت ابنة أبو أبي أبا أم عبد عبيد ذو ذي ذا")
ONE = words("ابنه ابنها ابنته بنته بنتها ابنتها أخوه أخوها أخوهما أخته أختها عمه عمها عمته جده جدها جدته خاله خالته أبوه أبوها أمه والده والدته ولده مولاه مولاته زوجته امرأته حفيده حفيدته سبطه نافلته قريبه قرابته نسيبه")
MORE = words("ابناه ابنتاه بنتاه أخواه أختاه ولداه حفيداه عماه عمتاه أولاده إخوته بنوه أبناؤه")
KIN = ONE | MORE
KIN2 = {(a, b) for a in ("ابن", "بنت", "ابنا", "اخو", "اخت", "عم", "ولد", "والد", "حفيد", "جد", "سبط", "خال", "ام") for b in words("ابنه أخيه عمه أخته ابنته خاله أخيهما عمته هذا المذكور بنته أخيها خالته عمهما هذه")}
WOMAN = words("ابنته بنته بنتها ابنتها أخته أختها عمته جدته خالته أمه والدته مولاته زوجته امرأته حفيدته ابنتاه بنتاه أختاه عمتاه")
CHILD = words("ابنه ابنها ابنته بنته بنتها ابنتها ولده ابناه ابنتاه بنتاه ولداه أولاده بنوه أبناؤه")
SIB = words("أخوه أخوها أخته أختها أخواه أختاه إخوته")
# Words that end a name.
STOP = words("""روى روي يروي يروى تروي روت رويا رووا حدث حدثت حدثا حدثوا حدثنا حدثني يحدث سمع سمعت سمعا سمعوا سمعنا له لها لهما لهم هو هي هم هما وهو قال قالت قاله قالا
 كان كانت كانا مات ماتت توفي توفيت قتل قتلت قتله قتلا استشهد شهد شهدت شهدا ولد ولدت قدم قدمت وفد نزل سكن ولي ولى أسلم أسلمت أدرك أدركت رأى رأت كتب كتبت كتبنا ذكر ذكره ذكرها ذكرهما ذكرته ذكرهم ذكرت
 صاحب صاحبة شاعر شاعرة في عن على إلى مع عند بعد قبل ثم أو أن إن إذا لا ما لم ليس غير مثل كما كذا كذلك هكذا قد أخو أخوه أخت أخي أخوي والد والدة مولى مولاة مولي زوج زوجة امرأة جد جدة عم خال ابنا ابني ابنتا بنتا أخوا
 يقال قيل يعرف تعرف عرف المعروف المعروفة المعروفون يلقب لقب لقبه الملقب الملقبة يكنى كنيته كناه يسمى سمي سماه اسمه اسمها تقدم تقدمت تقدما يأتي نسبه شيخ شيخة شيخنا أحد إحدى رجل امرأة قاض أمير كوفي بصري مدني مكي شامي مصري بغدادي واسطي
 مديني كوفية بصرية خراساني مروزي دمشقي حمصي أندلسي حجازي يماني موصلي بخاري أصبهاني إصبهاني نيسابوري هروي بلخي رازي جاهلي إسلامي جاهلية ثقة ضعيف كثير جماعة قبيلة بطن بطون قرية موضع خليفة كاتب حليف حليفة
 يعد عداده هذا هذه ذاك الذي التي الذين حيث لأنه أخرج أخرجه جميعا أيضا فقال أعتقت أراد حكى أنشد صحابي صحابية تابعي تابعية بايع بايعت هاجر هاجرت غزا كلهم يعني نسبة منسوب انتقل نسب أخذ قرأ قرأت أدركته أجاز أجازت
 روايته حديثه خبره فيه بفتح بضم بكسر بالضم بالفتح بالكسر بالتخفيف بالتشديد بالتصغير أوله آخره قديم متأخر فهو فهي هاهنا جعل ممن استعمله تزوج تزوجها خرج دخل عاش هرب حج وكيل قاضي كنت سمعته يقول أسند أرسل يرسل مرسل
 حدثاه يحدثان يرويان بصريان كوفيان أبناء أولاد ولده منهم منها بها به قائد صديق أديب فقيه محدث ملك وزير غلام مؤذن من مشهور معروف مشهورة معروفة سبط نافلة إمام راوي مؤلف ناظم خادم ناسخ حافظ تفقه درس أملى صنف ضبطه قيده
 متأخرا متروك تابعيان صحابيان المذكور المذكورة المتقدم المقدم الآتي الماضي انتهى مضى سيأتي ينسب نسبوا نسبا ممدوح حدثونا وعنه مجهول شهير والي عامل أمراء رهط انفرد أخبرنا مصنف نقيب شاهد مقرئ قرأه نزيل أصله
 لقيه لقيته أفاده لست سمعوه حكاه أورده أهداه يحكي حكاية فارس زوجها كانوا شهدوا رحل علق جمع تابعه بين حي اسم بالشين بالجيم بالحاء بالخاء بالقاف بالفاء بالنون بالباء بالموحدة بالمعجمة بالمهملة لقن ناب باني أمه النبي الطائفة مخنث راجز المغاربة تعوذوا يسمون عين فسماه لقي تركت وتركت واحدا
 يشتبه يلتبس بلا فرد ومن عنه عنها عنهما عنهم حدثه إليه تأخر تأخرت زاد لأمه لأبيه المشهور المشهورة المعروفان الملقبان كلاهما شرح مدحه هجاه وعن زعم خطأ وهم اختلف سمى عابد زاهد عابدة زاهدة طبيب نحوي لغوي معتزلي
 بمصر ببغداد بدمشق بالبصرة بالكوفة بمكة بواسط بإصبهان ببخارى بنيسابور بالأندلس بالإجازة شريف سيد بدوي خطيب عداد جاء أتى كذاب حنفي شافعي مالكي حنبلي مذكور متقدم استملى قتلته هلك بخراسان واه نقل يكنيان ذكراه أبوها""")
NOT_AL = words("الي الا الذي التي الذين الان اليه اليها اللاتي اللذان الأول الثاني الأكثر الصحيح المذكور المعروف المقدم المعروفة المعروفان الملقب المشهور الباقي الباقون الأولى الآن المتقدم الآتي الماضي الصواب الأصل الظاهر القول النسبة الجميع الجماعة")
LETTERS = (r"ال(?:الف|همز|باء?|تاء?|ثاء?|جيم|حاء?|خاء?|دال|ذال|راء?|زاي|زا|زاء|سين|شين|صاد|ضاد|طاء?|ظاء?|عين|غين|فاء?|قاف|كاف|لام|ميم|نون|هاء?|واو|ياء?|مد|قصر|ضم|فتح|كسر|تشديد|"
           r"تثقيل|تخفيف|سكون|تحريك|تصغير|اهمال|اعجام|موحد|مثلث|مثنا|معجم|مهمل)")
BARE = LETTERS[2:]
SPELL = re.compile(rf"^(?:ا?و?ال)?(?:معجم|مهمل|مفتوح|مضموم|مكسور|ساكن|مشدد|مثقل|ثقيل|خفيف|مخفف|مقصور|ممدود|ممال|منقوط|موحد|مثلث|مثنا[هت])|^و?ب(?:فتح|ضم|كسر|سكون|تشديد|تثقيل|تخفيف|تسكين|تقديم|تاخير|اسكان|تحريك|اعجام|اهمال|نقط|غير|زياد|حذف|وزن|دل$|لا$|ابدال|اثبات|حرك|فتحتين|ضمتين|كسرتين|صيغ|لفظ)"
                   rf"|^و?(?:اوله|اولها|اخره|اخرها|ثانيه|ثالثه|كالاول|كالذي|وزن|مصغر|ومصغر|مثله|ومثله|نون|راء|زاي|دال|ذال|ياء|هاء|واو|الف|لام|ميم|كاف|قاف|فاء|جيم|سين|شين)$|^و?ب(?:{LETTERS}|{BARE})(?:ه|تين|ين|ات)?$|^و?{LETTERS}$")
# "كثير", "واضح", "في الموحدة": what stands for the men of a spelling when none is named.
OUTWORD = words("""كثير كثيرون كثيرة جماعة خلق عدة عدد معروف معروفون معروفة ظاهر واضح واضحة مشهور مشهورون مشهورة بين بينة مفهوم مفهومة تقدم تقدمت تقدموا سيأتي يأتي مضى مضت في فيها فيه طائفة رهط بطن بطون قبيلة قرية قريتان موضع بلد بلدة مدينة نسبة منسوب
 ينسب ما من هم هذا ذكر ذكره ذكرها قال لا لم غير ليس كذا حي قوم فرقة محلة ناحية جبل ماء واد حصن مكان اسم أهل بنو والد والدة أخو جد جدة عم خال مولى قد كان أبعد ينسبون نسبوا وغيرهم وآخرون منها منهم إلى على قلت مر وقع ضبطه قيده ذكرهم أورده لقبيلة وفيهم لها
 بلاد كورة قلعة مثله نهر اثنان ثلاثة أربعة غالب صنعة حرفة بضم بفتح بكسر بالضم بالفتح بالكسر بسكون حيث أقدم آل جمع سكة كل نسب شهير عامة كالأول واحد أكثر الأكثر الجمهور الجادة الباقون المشهور يشتبه""")
# A paragraph opening with one of these is about the man before it.
GOES_ON = words("""روى روي روت يروي حدث حدثنا حدثني سمع قال قالت قالوا وقيل قيل يقال كان وكانت كانت هو هي وهم وهما هم ذكر ذكره وذكره وذكر له لها وروى وحدث وسمع توفي مات قتل اسمه لا ولا لم ولم وقد قد ذلك وذلك كذلك وكذلك
 هذا وهذا هذه وهذه إنما وإنما إن وإن أنه وأنه ليس وليس فقال ثم وعنه عنه عن وعن وغيره وغيرهم وغيرهما غيره قاله وقاله حكى وحكى فيه وفيه وفيها على وعلى إلى وإلى يا وأنا أنا وجدنا ومنه الصواب والصواب الصحيح والصحيح الأول والأول والثاني فإن فإذا إذا
 لعله ولعله وعداده لقبه ولقبه كنيته واختلف شهد نسبه ولي وأنشد أنشد ما وما لقد ولقد كما وكما أو أي حتى فهو يعني رأيت ورأيت يتميزون ويتميزون آخر لقي تركت وتركت واحدا سماه وسماه كناه ولد مولده وكل كل وبعد بعد وزعم زعم وزاد زاد أخبرنا وقول وقوله قوله ويعرف هكذا وهكذا كذا ضبطه وضبطه ضبطها قيده وقيده
 ويقال ووهم وفاته ولكن لكن وتبعه وتعقبه تعقبه بل وجزم وأفاد أفاد وأورده أورده ونقل نقل وصحفه وصوابه صوابه وعندي وأظنه أظنه وأخشى ونسبه وضبطها ومات وتوفي وقتل وكان وهو وهي واسمه وله ولها ورأى وقرأت وظاهر والذي الذي أما فأما هؤلاء وهؤلاء وآخره وآخر ومع ومما
 وإذا وفاة وقولي وحديثه حديثه وروايته وأصله أصله وقع ووقع وقعت وجدته ووجدته وجدت ووجدت رأيته ورأيته جعله وجعله فرق وفرق بينهما وبينهما كتب وكتب عنها وعنها وعنهما أخذ وأخذ والمعروف والمشهور تنبيه وتنبيه لأن سمعت أنهما وإياه يكنى ويكنى وأخطأ وغلط وصحف وفات نعم
 أغفله ذكرت وذكرت ذكرته وذكرته ذكرهما وذكرهما واستدركه ومقتضى وخالفه وتابعه والظاهر والأصح والأكثر وضبط ضبط وهل وأغرب نسبا ومولده وفرغ وسألت سألت حكاه وحكاه أحدهم أحدهما والآخر الآخر وأنهما ومنها ومنهما تفقه مشهور مشهورة صحابي معروف""")
NOBODY = words("وجماعة جماعة وجماعات وخلق وغير وبنو بنو وكثير كثير وعدة وآخرون وآخرين والجماعة ونسبة نسبة وقبيلة وطائفة وإلى وعامة وبطن وموضع وقرية وفي ومن في من ومنهم منهم ومثله مثله وأما ومنسوب وأولاد وبنوه")
TRIBE = words("بطن قبيلة قرية موضع بطون بلد بلدة مدينة ماء جبل واد حي قوم نهر فخذ محلة ناحية حصن رهط حرة لقبيلة مكان")
SONS = words("ابنا ابني ابنتا بنتا بنو أولاد ولدا")
TITLE = words("""خطيبها قاضيها الكبير القدوة المولى الأخ الشيخ شيخنا الحافظ الفقيه الإمام القاضي الشريف السيد الأمير الوزير المحدث الزاهد العلامة المقرئ الأديب الأستاذ الملك الأجل الواعظ صاحبنا الخطيب المسند الرئيس الشاعر الكاتب المعمر الصاحب الصالح السلطان المعظم
 الصوفي الفاضل الحاجب النقيب مولانا الشيخة الحاكم الخليفة المفتي النحوي شيخ الصحابي المحدثان رفيقنا المذكور العالم الثقة الحكيم قاضي الطبيب سيدنا المفسر العابد هو هي هذا لقب لقبه يعني والحافظ منهم منها مثل نحو وهو وهي فهو فهي فمنهم ومنهم ومنها فمنها شهرته أيضا المدعو مؤرخ الشيخان""")
ROLE = words("نقيب قاضي مقرئ حافظ خطيب أمير وزير شيخ مؤرخ إمام عالم مسند مفتي رئيس ملك مؤدب والي نائب")


def key(w: str) -> str:
    return fold(re.sub(r"[^ء-ي]", "", w))


SKEL = str.maketrans({"ت": "ب", "ث": "ب", "ن": "ب", "ي": "ب", "ج": "ح", "خ": "ح", "ذ": "د", "ز": "ر", "ش": "س", "ض": "ص", "ظ": "ط", "غ": "ع", "ق": "ف", "ء": None, "ئ": "ب", "ؤ": "و"})


def skel(k: str) -> str:
    return re.sub("^ال(?=...)", "", k).translate(SKEL)


def paragraphs() -> list[tuple[list[str], tuple[int, int], list[str]]]:
    """(words, page, headings) of every "|" paragraph between preface and appendix."""
    raw = SRC.read_text(encoding="utf-8").split("#META#Header#End#")[1]
    raw = raw[raw.index("| حرف الألف"): raw.index("| فصل | في ذكر الكتب")]
    raw = re.sub(r"\n(?:~~|# ?)?", " ", raw)
    raw = re.sub(r"\bms\d+\b", " ", raw)
    pages = [(int(m[1]), int(m[2])) for m in PAGE.finditer(raw)]
    out: list[tuple[list[str], tuple[int, int], list[str]]] = []
    section: list[str] = []
    pi, broken = 0, False
    for seg in raw.split("|"):
        seg = " ".join(seg.split()).strip()
        seg = re.sub(r"^\.\s*", "", seg)
        if PAGE.fullmatch(seg):
            pi, broken = min(pi + 1, len(pages) - 1), True
            continue
        if not seg:
            continue
        if HEAD.match(seg):
            section = [seg] if seg.startswith("حرف") else section[:1] + [seg]
            broken = False
            continue
        toks = [w for w in re.sub(r"([،؛:؟?!]|(?<!\.)\.(?!\.))", r" \1 ", seg).split()]
        # stray footnote figures; a year follows سنة, عام or another year
        toks = [w for i, w in enumerate(toks) if not w.isdigit() or any(key(x) in ("سنه", "عام", "حدود", "سنتي", "سنين") or key(x).endswith("سنه") for x in toks[max(0, i - 5): i])]
        if not toks:
            continue
        last = out[-1][0] if out else []
        end = last[-1] if last else "."
        cont = broken and end not in ".؟?!" and key(end) != "انتهي" and (not toks[0].startswith("و") or end in "،:" or key(end) in LINK) and key(toks[0]) != "قلت" and ":" not in toks[:4]
        # "وقرية من عمل الري منها :" and the name in the next paragraph
        cont = cont or end == ":" and any(key(w) in ("منها", "منهم", "ومنهم", "ومنها") for w in last[-4:])
        if cont and out:
            last.extend(toks)
        else:
            out.append((toks, pages[pi], list(section)))
        broken = False
    return out


# Things, places and stray words that stand where a name is expected.
THING = words("""بليدة إنها الراوي اللقب تاران أحدا احب برك بساحل تشتبه النوبة معدوم معلوم مربي هدة جملة بخط تردد ثانيهما وثانيهما كنى رجلا يأني مثير مقبرة طريق المراد كرره يا مثلها مواضع أصحاب شجر
 البرود كأبي همز خزيرة يعتقد بقر اشتدي المتبختر الخالق الجبس شيح باسم قاضيها قبائل أربع بئر بيوتها مختلف لرجل ساحل حجبة بأن للماليني منزلة الزراع باليمن بالمدينة منقرى القريتينن مكة حسب بض جناعة
 مدة يذكر حماعة تجيب يذبل بنور جيشان الحيدرية النعال السدي مركب نبي الساحل صلبه فقيل بياع تور أزدشنوءة قزح قردوس أتخرون الجازية جده مدلول فرقة مغن قولهم ضد المتوسط أنشدني يلبس صوت
 الجادة تصحيف أسمعها استخلفه ينتسب يكتب شبب عاصرناه اعترفت كأنه بولد فجاءت شهر متولي ترجم فزق مدرس محلتان جزيرة بليدات""")
# What follows a spelling that names no one man: "نجيح ، جماعة", "بست : مدينة أبي حاتم".
MANY = words("جماعة كثير كثيرون عدة خلق الجادة القبيلة واضح تقدم سيأتي يأتي غفر أسماء تصحيف يكتب") | TRIBE | words("بليدة جيل محلتان جزيرة أخوان موضعا عمل")
BONDS = words("والد والدة جد جدة أم مولى مولاة مرجلة جارية زوج زوجة خادم يهودي راهب")
BORNE = words("عن صحابي صحابية له لها روى روت شاعر شاعرة الشاعرة صاحبة تابعي تابعية حدث حدثت")
HIS = words("ولده أولاده ذريته مشاهيرهم ولدها نسله عقبه أحفاده")
STOP |= THING
GOES_ON |= THING


class Reader:
    def __init__(self, paras: list) -> None:
        after: Counter = Counter()
        for toks, _, _ in paras:
            k = [key(w) for w in toks]
            for a, b in zip(k, k[1:]):
                if a in ("بن", "ابن", "ابو", "ابي") and b:
                    after[b] += 1
        self.isms = {w for w, n in after.items() if n >= 2 and len(w) > 1}
        after = Counter({w: n for w, n in after.items() if not w.startswith("ال")})
        self.names = {w for w, n in after.items() if n >= 2 and len(w) > 1} | {fold(w) for w in first_words()}
        self.names |= words("هبة أمة ست عائشة فاطمة زينب خديجة صفية حبيبة")
        self.names -= (STOP - words("حافظ شاهد عابد خادم خليفة صديق غلام شريف سيد حكيم ملك زوج مشهور جمع خال فارس حي")) | {"بن", "ابن"}
        self.names.add("علي")

    def sentences(self, toks: list[str]) -> list[list[str]]:
        """A paragraph cut where a full stop is followed by another man: "… بن خيرون . وأخوه عبد الملك"."""
        k = [key(w) for w in toks]
        cuts = [0]
        for x in range(3, len(toks) - 2):
            if toks[x] == "." and k[x + 1].startswith("و"):
                w = self.strip_w(k[x + 1])
                if w != k[x + 1] and (k[x + 2] in ("بن", "بنت", "مولي", "مولاه", "جده") or w in KIN and toks[x + 2] not in ".،" or w in ("ابو", "ام", "عبد")) and (w in KIN or not any(y in SONS for y in k[x + 2: x + 7])):
                    cuts.append(x + 1)
        return [toks[a:b] for a, b in zip(cuts, cuts[1:] + [len(toks)])]

    def strip_w(self, w: str) -> str:
        """The word without a joining و."""
        if not w.startswith("و") or len(w) < 3 or w in KIN or w == "والد":
            return w
        rest = w[1:]
        if rest in LINK | KIN | TITLE or rest.startswith("ال") or rest in self.names:
            return rest
        return w if w in self.names else rest

    def load(self, toks: list[str]) -> None:
        self.t, self.k = toks, [key(w) for w in toks]

    def at(self, i: int) -> str:
        return self.k[i] if 0 <= i < len(self.k) else ""

    def namelike(self, i: int, lem: str = "", strong: bool = False) -> bool:
        """Does a man's name open at i? strong: the place itself calls for one."""
        w = self.strip_w(self.at(i))
        if not w:
            return False
        nxt = self.at(i + 1)
        if self.kin(i) or (w, nxt) in KIN2:
            return True
        if nxt in ("بن", "بنت", "ابنه") or nxt == "ابن" and w not in OUTWORD | STOP:
            return not SPELL.match(w) or w in self.isms
        if w in LINK:
            return bool(nxt) and w not in ("بن", "بنت") or w == "بنت" and strong
        if w in STOP and w not in self.names or w in OUTWORD or SPELL.match(w):
            return False
        if w in self.names or lem and skel(w) == skel(lem):
            return True
        if nxt == "الدين":
            return True
        if w.startswith("ال") and len(w) > 4 and w not in NOT_AL:
            return strong or self.namelike(i + 1, lem) and self.at(i + 1).startswith("ال") is False
        return strong

    def kin(self, i: int) -> bool:
        """وأخوه, وابنته, but not "أمة الوهاب" or "ابنة فلان"."""
        return self.strip_w(self.at(i)) in KIN and not self.t[i].endswith("ة")

    def links(self, i: int) -> bool:
        """Does the word at i need the next one? عبيد stands alone too."""
        w = self.strip_w(self.k[i])
        return w in LINK and (w != "عبيد" or self.at(i + 1) == "الله")

    def skip_titles(self, i: int) -> int:
        if self.strip_w(self.at(i)) in ROLE and self.at(i + 1) not in LINK | STOP and self.at(i + 1):  # "وخطيب حواري موسى بن ياسين"
            for m in (i + 2, i + 3):
                if self.at(m + 1) in ("بن", "الدين") and self.at(m) not in LINK or self.at(m) in ("ابو", "عبد"):
                    return m
        while i < len(self.k) and (self.t[i] in PUNCT or (self.strip_w(self.k[i]) in TITLE and self.at(i + 1) not in ("بن", "ابن") and self.namelike(i + 1, strong=True))):
            i += 1
        return i

    def chain(self, i: int) -> int:
        """End of the name that opens at i."""
        k, t, n = self.k, self.t, len(self.k)
        linked = self.links(i)
        j = i + 1
        while j < n:
            w = k[j]
            if t[j] in PUNCT:
                # "محمد بن سعيد ، أبو العباس البحيري ، روى"
                a = self.at(j + 1)
                if t[j] == "،" and j - i > 1 and (a in ("ابو", "ام") or a.startswith("ال") and re.search("ي[هن]?$", a) and a not in NOT_AL | STOP and self.at(j + 2) not in ("بطن", "بن")):
                    j += 1
                    linked = a in LINK
                    j += 1
                    continue
                break
            if not w or not re.search("[ء-ي]", t[j]):
                break
            if linked:
                linked = self.links(j)
                j += 1
                continue
            if w in ("بن", "ابن", "بنت", "ابنه"):
                if w == "ابن" and self.at(j + 1) in words("أخت أخي عم خال بنت عمة خالة أخيه أخته عمه"):
                    break
                linked = True
                j += 1
                continue
            if w == "ام" and self.at(j + 1) == "ولد":  # "حسن أم ولد للإمام أحمد"
                break
            if w in LINK or w == "امه" and t[j].endswith("ة"):
                linked = w == "امه" or self.links(j)
                j += 1
                continue
            if self.at(j + 1) == "بن" and w in self.isms and k[j - 1] not in OUTWORD:  # "السلار مكي بن منصور"
                j += 1
                continue
            if w == "علي" and (t[j] == "علي" and (self.at(j + 1) in ("بن", "ابن") or k[j - 2] in ("ابو", "ابي") or self.at(j + 1).startswith("ال") and k[j - 1] == "الدين" or j + 1 < n and t[j + 1] in PUNCT)):
                j += 1
                continue
            if w in STOP or w in KIN and not t[j].endswith("ة") or w in NOT_AL or SPELL.match(w) and w not in ("العين", "الدال", "السين") or w.startswith("و") and w not in self.names:
                break
            if w.startswith("ال") or w in self.names or j - i <= 2 and k[j - 1] not in LINK:
                j += 1
                continue
            if re.match(r"^(?:ي|ت|ب|ل|ف)", w) and self.at(j + 1) != "بن":  # a verb or a particle
                break
            if self.at(j + 1) in ("بن", "ابن"):
                j += 1
                continue
            break
        while j > i + 1 and (k[j - 1] in LINK - {"عبد", "عبيد"} or t[j - 1] in PUNCT):
            j -= 1
        return j

    def find(self, lem_ok: bool = True) -> tuple[int | None, str, str]:
        """find0, less the spellings that stand for many, and with the men it passed over"""
        i, how, lemma = self.find0(lem_ok)
        k, t, n = self.k, self.t, len(self.k)
        if how == "name":
            if self.chain(i) - i == 1 and not self.kin(i):
                x = i + 1
                while x < n and (t[x] in PUNCT or k[x] == "ايضا"):
                    x += 1
                if self.at(x) == "منهم" and (m := self.among(x)) is not None:  # "وفي الأزد : سبالة ؛ منهم : عبد الجبار"
                    return m, "name", lemma
                if self.at(x) in MANY or self.strip_w(k[i]) in MANY:
                    m = self.among(x)
                    return (None, "out", lemma) if m is None else (m, "name", lemma)
            e = self.chain(i)
            if e - i == 2 and "بن" not in k[i:e] and not self.kin(i) and self.at(e) in ("كثير", "كثيرون", "جماعه", "عده", "خلق"):  # "عبد الباقي كثير"
                return None, "out", lemma
            if k[0] == "ومثل":  # "ومثل المطهر ولده عبد الواحد بن المطهر"
                for x in range(i + 1, min(n - 2, i + 6)):
                    if k[x] in ONE and "بن" in k[x + 1: self.chain(x + 1)]:
                        return x, "name", ""
            if k[0] == "ومثلها":
                return None, "on", ""
            return i, how, lemma
        # "ومن ولده قيس بن الربيع"
        if k[0] == "ومن" and self.at(1) in HIS and self.at(3) in ("بن", "بنت"):
            return 2, "name", ""
        j = 0
        while j < n - 2 and (k[j] == "قلت" or t[j] in PUNCT):
            j += 1
        w = self.strip_w(k[j])
        if how == "on" and len(w) > 2 and t[j + 1] != ":" and w not in STOP | OUTWORD | GOES_ON | TITLE | NOBODY | LINK and k[j] not in STOP | GOES_ON | NOBODY and not SPELL.match(w):
            # "جريرة ، تصغير جرة ، لقب عمر بن محمد بن القطان"
            for x in range(j + 1, min(n - 2, j + 9)):
                if k[x] == "لقب" and self.namelike(x + 1) and "بن" in k[x + 1: self.chain(x + 1)] and not any(y in SAID | GOES_ON for y in k[j + 1: x]):
                    return x + 1, "name", re.sub(r"[^ء-ي]", "", t[j])[len(k[j]) - len(w):]
            # "وحسينة مرجلة عبد الملك بن مروان", "ثميل الأشعري ، عن أبي الدرداء"
            if self.at(j + 1) in BONDS and self.at(j + 2) not in ("القبيله", ""):
                return j, "name", ""
            if re.search("^ال.{2,}ي[هن]?$", self.at(j + 1)) and self.at(j + 1) not in NOT_AL and not w.startswith("ال") and (self.at(j + 2) or self.at(j + 3)) in BORNE:
                return j, "name", ""
        # "وإلى ساباط الخزف ببغداد : أبو الحسن محمد بن الفضل", "وذكر ابن ماكولا النحلي ، بفتح النون … : منيح بن سيف"
        if k[0] in ("والي", "ومن", "ونسبه", "نسبه", "وذكر", "وفاته", "وممن") or how == "on" and re.match("^ال.{2,}ي$", k[0]):  # "الثمامي ، من ولد ثمامة … : أبو علي محمد"
            for c in range(1, min(n - 2, 30)):
                if t[c] == ":" and not any(x in SAID for x in k[max(0, c - 5): c]):
                    s = self.skip_titles(c + 1)
                    if s < n and self.namelike(s) and not self.kin(s) and "بن" in k[s: self.chain(s)]:
                        return s, "name", ""
        return i, how, lemma

    def find0(self, lem_ok: bool = True) -> tuple[int | None, str, str]:
        """(where the name starts, name | on | out, the spelling that heads the paragraph)"""
        k, t, n = self.k, self.t, len(self.k)
        i = 0
        said = False
        while i < n and (t[i] in PUNCT or k[i] in ("قلت", "انتهي", "ز", "فائده")):
            said = said or k[i] == "قلت"
            i += 1
        if i >= n:
            return None, "on", ""
        if "..." in "".join(t[i:]).replace(" ", "") and not self.k[min(i + 1, n - 1)] in ("بن",) and ":" not in t:
            return None, "on", ""
        colons = [c for c in range(i, min(n, i + 70)) if t[c] == ":"]
        first = self.strip_w(k[i])
        nxt = self.at(i + 1)
        c = colons[0] if colons else None
        head = k[i: c if c is not None else min(n, i + 14)]
        note = any(SPELL.match(w) for w in head[:14])
        plain = nxt in ("بن", "بنت") and (not SPELL.match(first) or first in self.isms) and k[i] not in ("ومن", "وفي", "في", "من")
        if first in ("عين", "نور") and nxt in ("الشمس", "العين") and self.at(i + 2) in ("بنت", "ابنه"):
            return i, "name", ""
        # 1. a man named at once: "وخالد بن يوسف المذكور ، عن …"
        if plain:
            return i, "name", ""
        if self.kin(i) or (first, nxt) in KIN2:
            j = i + (1 if first in KIN else 2)
            if j < n and t[j] == ":" or self.namelike(j, strong=first in KIN) or self.skip_titles(j) > j and self.namelike(self.skip_titles(j), strong=True) and self.at(j) not in LINK - words("أبو أم عبد عبيد ابن ذو"):
                return i, "name", ""
            return None, "on", ""
        if k[i] in ("واما", "فاما", "اما") and i + 1 < n:
            for j in range(i + 1, min(n - 1, i + 30)):
                if k[j] in ("فهو", "فهي") and self.namelike(j + 1):
                    return j + 1, "name", ""
            if nxt in ("ابو",) or self.at(i + 2) in ("بن", "ابن"):
                return i + 1, "name", ""
            if c is None:
                return None, "on", ""
        if k[i] in ("ومنهم", "منهم") and self.at(i + 1) not in OUTWORD | STOP and self.namelike(i + 1, strong=True):
            return i + 1, "name", ""
        if k[i] in ("واختلف", "اختلف") and nxt == "في" and (self.at(i + 3) in ("بن", "ابن") or self.at(i + 2) in ("ابي", "عبد")):
            return i + 2, "name", ""
        if k[i] in ("وفي", "في") and not (c is not None and c - i < 12 and note):
            m = self.in_tribe(i)
            if m is not None:
                return m, "name", ""
        # 2. a spelling, then a colon, then the man
        lemma = ""
        opens = c is not None and (note or c - i <= 4 or any(w in ("منها", "منهم", "ومنهم", "ومنها", "نسبه", "ونسبه", "وكالاول") for w in head)) and k[i] not in SAID | words("وذكر آخر ويتميزون يتميزون واختلف ويعرف حدث روى") and (note or k[i] not in GOES_ON)
        if opens and first in LINK and not note and c - i > 3:
            opens = False
        if opens:
            if not SPELL.match(k[i]) and k[i] not in NOBODY | GOES_ON and not said_word(k[i]):
                lemma = re.sub(r"[^ء-ي]", "", t[i])
                if k[i].startswith("و") and first != k[i]:
                    lemma = lemma[1:]
            else:  # "وبضم الهمزة والراء : أترجة ، لقب …" / "وبضم ومثلثة أيان : أبو بكر …"
                w = k[c - 1]
                if not SPELL.match(w) and w not in OUTWORD | STOP | NOT_AL and c - i > 2 and k[c - 2] not in LINK | words("إلى من ثم بعدها بعده قبلها نسبة") and not any(x in ("نسبه", "منها", "منهم") for x in head) and not re.match("^و|^ب?ال(?!.*ي$)", w):
                    lemma = re.sub(r"[^ء-ي]", "", t[c - 1])
            for c2 in colons:
                j = c2 + 1
                if j < n and k[c2 - 1] in ("وقيل", "قيل", "ويقال", "يقال"):
                    continue
                if j >= n or any(x in SAID for x in k[max(i, c2 - 4): c2]):
                    break
                if SPELL.match(k[j]) and self.at(j + 1) != "بن" or k[j] in ("وفتح", "وضم", "وكسر", "وسكون") and self.at(j + 1).startswith("ال"):
                    continue
                if re.match("^و?بم", k[j]) and c2 != colons[-1] and self.at(j + 1) != "بن":  # "متوية : بمثاة ثقيلة : إبراهيم …"
                    continue
                r = self.expect(j, lemma)
                if r is not None:
                    return r, "name", lemma
                if k[j] in SAID:
                    break
                if t[j] and k[j] in words("في فيها تقدم سيأتي يأتي مضى مضت تقدمت"):
                    return None, "out", lemma
            r = self.among(c)
            if r is not None:
                return r, "name", lemma
            if self.at(c + 1) in OUTWORD:  # "من قرى بخارى ، أبو المعالي سهل بن محمود"
                for m in range(c + 3, min(n - 2, c + 14)):
                    if t[m - 1] == "،" and (k[m] == "ابو" or k[m + 1] == "بن") and "بن" in k[m: self.chain(m)]:
                        return m, "name", lemma
            # "نيروز : أحد أكابر الأمراء": the spelling is the man
            a = k[c + 1: c + 2]
            if lemma and not (lemma.startswith("ال") and lemma[-1:] in "يى") and a and (a[0] in words("أحد روى والد والدة أخو أخت جد جدة عم خال مولى شاعر صحابي صحابية له لها جارية امرأة رجل شيخ شيخة زوج تابعي قاضي صاحب ملك حدث سمع كان كانت أم خادم غلام شهد أمير جني اسمه ابنة بنت")):
                if (first == key(lemma)):
                    return i, "name", ""
                return c - 1, "name", ""
            return None, "out", lemma
        # 3. "ومنهم فلان", "ومثله فلان"
        if k[i] in ("ومنهم", "منهم", "ومثله", "مثله", "ومثلهما", "وكذا", "كذا", "ومثلهم", "ومن", "وفي", "وايضا", "وفيهم", "ومنها", "وبه", "وباقي"):
            if k[i] in ("ومن", "وفي"):
                r = self.among(i)
                return (r, "name", "") if r is not None else (None, "on", "")
            j = i + 1
            while j < n and (t[j] in PUNCT or k[j] in ("سواء", "لكن", "ايضا")):
                j += 1
            if j < n and self.namelike(j, strong=k[j].startswith("ال")) and (k[j] not in STOP):
                return j, "name", ""
            return None, "on", ""
        if k[i] in NOBODY:
            r = self.among(i)
            return (r, "name", "") if r is not None else (None, "out" if not said else "on", "")
        if k[i] in GOES_ON or first in GOES_ON and first not in self.names:
            return None, "on", ""
        if c is None and k[i] not in GOES_ON:
            for m in range(i + 1, min(n - 1, i + 22)):
                # "الندبي ، بفتحتين ثم موحدة ، بشر بن حرب"
                if note and t[m - 1] == "،" and k[m + 1] == "بن" and not k[m].startswith("و") and not SPELL.match(k[m]) and k[m] not in STOP | OUTWORD:
                    return m, "name", "" if SPELL.match(k[i]) else re.sub(r"[^ء-ي]", "", t[i])
                # "ديك الجن الشاعر ، واسمه عبد السلام بن رغبان"
                if not note and k[m] in ("واسمه", "اسمه") and "بن" in k[m + 1: self.chain(m + 1)] and not any(x in STOP for x in k[i + 1: min(m, i + 3)]) and k[i] not in SAID | NOBODY:
                    return m + 1, "name", ""
        # 4. a spelling told without a colon: "وأحمر ، بالراء المهملة ، غير ملتبس"
        if note and SPELL.match(k[i]):
            r = self.among(i)
            if r is None:
                for j in range(i + 1, min(n, i + 25)):
                    if not SPELL.match(k[j]) and self.at(j + 1) in ("بن", "بنت") and k[j - 1] not in LINK | words("إلى من ولد"):
                        r = j - 1 if self.at(j - 1) in ("ابو",) else j
                        break
            return (r, "name", "") if r is not None else (None, "out", "")
        if (nxt in OUTWORD or not nxt and self.at(i + 2) in OUTWORD - words("من ما والد مولى ذكره جد أخو كان في له معروف مشهور مشهورة معروفة عم خال")) and not (first in LINK):
            if nxt in TRIBE or nxt in words("يأتي سيأتي تقدم تقدمت مضى في كثير جماعة كثيرون عدة خلق بين واضح طائفة ظاهر") or not nxt:
                r = self.among(i)
                return (r, "name", "") if r is not None else (None, "out", "")
        s = self.skip_titles(i)
        joined = k[i].startswith("و") and first != k[i]
        if self.namelike(s, strong=joined and (s > i or first.startswith("ال"))):
            j = self.chain(s)
            if j < n and k[j] in TRIBE and j - s < 3 or t[j - 1:j] and j < n and t[j] == "،" and self.at(j + 1) in TRIBE and j - s < 3:
                return None, "out", ""
            if j - s == 1 and first.startswith("ال") and (self.at(j) in STOP and self.at(j) in words("ما لا في قد هو أن كما") or note):
                return None, "on", ""
            if j - s == 1 and note:
                return (None, "out", "") if not any(w in STOP - OUTWORD - words("ثم أو أيضا بالضم بالفتح بالكسر بفتح بضم بكسر أوله بلا بالتخفيف بالتشديد بالتصغير نسبة هو به") for w in k[j:]) else (s, "name", "")
            return s, "name", ""
        if joined and first not in STOP | OUTWORD and self.at(i + 1) in words("روى له لها عن حدث روت شاعر صحابي جد والد مولى امرأة أخو مولاة جارية صاحب شيخ أبو زوج صحابية"):
            return i, "name", ""
        if not note and len(first) > 2 and first not in STOP | OUTWORD | NOT_AL | GOES_ON and k[i] not in STOP | OUTWORD | GOES_ON:
            if joined and re.match("^ال.{2,}ي[هن]?$", self.at(i + 1)) or self.at(i + 1) in words("مولى مولاة جارية امرأة"):
                return i, "name", ""
            if joined:  # "وعالم المشرق جمال الدين عبيد الله بن إبراهيم"
                for m in range(i + 1, min(n - 1, i + 4)):
                    if k[m] in STOP or t[m] in PUNCT:
                        break
                    if k[m + 1] in ("بن", "الدين") and k[m - 1] not in LINK:
                        return m, "name", ""
        return None, "on", ""

    def in_tribe(self, i: int) -> int | None:
        """ "وفي الأزد عبرة بن منهب": the man follows the tribe; "وفي أسيد بن شعبة": he is named at once."""
        k = self.k
        far = self.at(i + 1) in words("أجداد نسب")
        if self.at(i + 1) in words("حديث رواية بعض كتاب الصحيح جد ولد أصل اسم ترجمة تاريخ قول باب قصة حرف"):
            return None
        for m in range(i + 1, min(len(k) - 1, i + 9)):
            if self.t[m] in PUNCT and self.t[m] != ":" or k[m] in STOP - {"ايضا"} or k[m].startswith("لل"):
                break
            if m > i + (2 if far else 1) and k[m + 1] in ("بن", "بنت") and k[m - 1] not in LINK | words("بني بنو ولد آل من") and not SPELL.match(k[m]):
                return m - 1 if k[m - 1] == "ابو" else m
        return i + 1 if not far and self.at(i + 2) in ("بن", "بنت") and k[i + 1] not in ("بني",) else None

    def expect(self, j: int, lem: str) -> int | None:
        """A name is expected at j."""
        k = self.k
        if j < len(k) and k[j] in ("لقب", "لقبه", "كنيه", "وهو", "هو", "هي", "فهو", "منهم", "منها", "فمنهم") and self.at(j + 1):
            j += 1
            if self.t[j] == ":":
                j += 1
            if k[j - 1] in ("لقب",) and re.match("^لل?[^ل]", k[j]) and (k[j][1:] in self.names | LINK):
                return j
            if k[j] in ("لقب",):
                return self.expect(j, lem)
        s = self.skip_titles(j)
        if s >= len(k) or self.t[s] in PUNCT or self.t[s].endswith("ابنة"):
            return None
        if k[s].startswith("و") and k[s] not in self.isms and self.at(s + 1) not in ("بن", "ابن") and self.t[s - 1] == ":" and k[s - 2] != "قلت" and not (lem and skel(k[s]) == skel(key(lem))) and k[s][1:] not in LINK and self.chain(s) - s < 2:
            return None
        if k[s] in OUTWORD and self.at(s + 1) not in ("بن", "ابن") or k[s] in STOP and self.at(s + 1) not in ("بن", "ابن") and k[s] not in self.names:
            return None
        if not self.namelike(s, lem, strong=True):
            return None
        e = self.chain(s)
        if e - s == 1:
            x = self.at(e) or self.at(e + 1)
            if k[s].startswith("ال") and k[s] not in self.isms:
                if x in OUTWORD - words("من لقب أهل كان") or x in ("نسبه", "المشهوره") or not x:
                    return self.among(e)
                # "الزري ، أبو الفوارس أحمد بن محمد"
                if e < len(k) and self.t[e] == "،" and self.namelike(e + 1) and self.at(e + 1) not in KIN:
                    return e + 1
            elif k[s] in words("إنه لكن مما أسأل دخلت حتى مغن بيض أنه رجل ينظر نظر يأتي كأنه لعله نعم"):
                return None
        if e - s <= 2 and k[s] not in LINK:  # "نسبة إلى خرق : ببيلقان ؛ منها شمس الدين …"
            if (m := self.among(e)) is not None and "نسبه" in k[:s]:
                return m
        if e - s < 3 and self.at(e) in TRIBE or e - s < 3 and e < len(k) and self.t[e] == "،" and self.at(e + 1) in TRIBE:
            return self.among(e)
        if e - s == 1 and k[s].startswith("ال") and k[s] in NOT_AL:
            return None
        return s

    def among(self, i: int) -> int | None:
        """ "… جماعة منهم فلان" """
        k = self.k
        for j in range(i, min(len(k) - 1, i + 60)):
            if k[j] in ("منهم", "فمنهم", "ومنهم", "منها", "ومنها", "فمنها", "اشهرهم", "منهما", "اقدمهم"):
                m = j + 1
                while m < len(k) and self.t[m] in PUNCT:
                    m += 1
                s = self.skip_titles(m) if m < len(k) else m
                if s < len(k) and k[s] not in OUTWORD | STOP - {"علي"} and self.namelike(s, strong=True) or self.at(s + 1) in ("بن",):
                    return s
        return None

    def raw(self, a: int, b: int) -> str:
        return " ".join(x for x in (re.sub(r"[^ء-ي]", "", w) for w in self.t[a:b]) if x)

    def bearers(self, i: int, lemma: str, before: str) -> list[tuple[str, str | None, bool, int]]:
        """The men named in a row from i on: (name, known_as, female, where)."""
        k, t, n = self.k, self.t, len(self.k)
        w = self.strip_w(k[i])
        kin = None
        if self.kin(i):
            kin, i = w, i + 1
        elif (w, self.at(i + 1)) in KIN2:
            kin, i = "x", i + 2
            woman = w in ("بنت", "اخت", "ام")
            kin = "امه" if woman else "x"
        while i < n and (t[i] in PUNCT or k[i] in TITLE and self.namelike(i + 1, strong=True) and self.at(i + 1) not in ("بن", "ابن")):
            i += 1
        if kin and i < n:
            i = self.skip_titles(i)
        if kin and i < n and self.kin(i):
            return []
        out: list[tuple[str, str | None, bool, int]] = []
        tail = ""
        called = None
        if i < n and not kin:  # "سنسن ، لقب أبي سفيان بن العلاء"
            e = self.chain(i)
            x = e + 1 if e < n and t[e] == "،" else e
            if e - i <= 2 and self.at(x) == "لقب" and self.at(x + 1):
                y = x + 1
                w = re.sub("^لل", "ال", k[y])
                if self.namelike(y) or w[:1] == "ل" and w[1:] in self.names | LINK:
                    called = self.raw(i, e)
                    called = called[1:] if self.strip_w(k[i]) != k[i] and t[i - 1: i] != [":"] else called
                    i = y
        spans: list[tuple[int, int, int]] = []
        a = i
        while a < n:
            a = self.skip_titles(a)
            if a >= n:
                break
            e = self.chain(a)
            w, drop = k[a], 0
            s = self.strip_w(w)
            if not spans and s == w and w[:1] == "ف" and w not in self.names and w[1:] in self.names and k[a + 1: a + 2] == ["بن"]:  # "فخطاب بن سعيد"
                drop = 1
            if s != w and not (not spans and a and t[a - 1] == ":" and k[a - 2] not in ("قلت", "منهم", "منها", "ومنهم") and s not in LINK and not s.startswith("ال")):
                drop = 1
            if (k[a - 1] == "لقب" if a else False) or spans and spans[0][2] >= 10:
                m = re.match("^(و?ل)", w)
                if m and w[len(m[1]):] in self.names | LINK:
                    drop = 10 + len(m[1])
            spans.append((a, e, drop))
            # another man in the same breath: " ، وفلان بن فلان"
            m = e
            comma = m < n and t[m] in "،؛"
            if comma:
                m += 1
            if m >= n or not k[m].startswith("و") or k[m] in GOES_ON | NOBODY or len(spans) > 5:
                break
            s = self.strip_w(k[m])
            many = kin in MORE or spans[0][2] >= 10
            if s == k[m] or s.startswith("لل") and spans[0][2] < 10 or s in KIN or s in STOP | OUTWORD or not (self.namelike(m) or many and self.namelike(m, strong=spans[0][2] >= 10)) or s in TITLE and not many or (s, self.at(m + 1)) in KIN2:
                break
            if not many and self.at(m + 1) not in ("بن", "ابن", "بنت") and s not in ("ابو", "ام", "عبد", "عبيد") and s not in self.names:
                break
            a = m
        if spans:
            e = spans[-1][1]
            if self.at(e) in SONS and len(spans) > 1 or t[e: e + 1] in (["،"], ["؛"]) and self.at(e + 1) in SONS and len(spans) > 1:
                e += t[e] in "،؛"
                if e + 1 < n and self.namelike(e + 1, strong=True):
                    tail = (" بنت " if "ت" in k[e] else " بن ") + self.short(self.raw(e + 1, self.chain(e + 1)))
            elif len(spans) == 1:  # "وأبو بكر أحمد ، وأخوه عمر ، ابنا إبراهيم بن محمد"
                m = next((x for x in range(e, min(n - 1, e + 8)) if k[x] in SONS), None)
                if m and any(x.startswith("و") for x in k[e:m]) and not any(x in STOP | OUTWORD for x in k[e:m]) and self.namelike(m + 1, strong=True):
                    tail = " بن " + self.short(self.raw(m + 1, self.chain(m + 1)))
        for no, (a, e, drop) in enumerate(spans):
            name = re.sub("^أبي (?!بن )", "أبو ", re.sub(r"^\S ", "", self.raw(a, e)[drop % 10:]))
            known = called
            if no == 0 and not known and a and k[a - 1] == "لقب" and lemma and not lemma.startswith("ال"):
                known = lemma
            if no == 0 and len(spans) == 1 and " " not in name and not kin:
                # "دثار ، أو يزيد ، بن عبيد"
                for m in range(e + 1, min(n - 1, e + 7)):
                    if k[m] in ("بن", "بنت") and t[m - 1] in PUNCT and (m == e + 1 or k[e + 1] in ("ويقال", "وقيل", "او")):
                        name += " " + self.raw(m, self.chain(m))
                        break
            parts = fold(name).split()
            if not parts:
                continue
            has = any(p in ("بن", "ابن", "بنت", "ابنه") for p in parts[1:])
            if no == 0 and parts[0] in ("ابن", "بن", "بنت") and lemma and not lemma.startswith("ال") and "نسبه" not in k[:a]:
                name, has = f"{lemma} {name}", True
                parts = fold(name).split()
            if no == 0 and len(parts) == 1 and name.startswith("ال") and parts[0] not in self.isms and not kin:
                if lemma and not re.match("ال.*[يىة]$", lemma):  # "فليت : العامري"
                    name = f"{lemma} {name}"
                elif not any(x in ("واسمه", "اسمه", "وهو") for x in k[e: e + 9]) and not any(k[x] == "اسمه" and t[x - 1] == ":" for x in range(e, min(n, e + 25))) and not (
                        parts[0].endswith("ي") and (self.at(e) or self.at(e + 1)) in words("شاعر روى عن سمع حدث من صحابي شيخ مات له كان")):
                    continue
                parts = fold(name).split()
            if not has and len(spans) == 1 and not called:
                # "الأخطل الشاعر ، واسمه غياث بن غوث"
                for m in range(e, min(n - 2, e + 25)):
                    if m > e + 8 and t[m - 1] != ":":
                        continue
                    if k[m] in ("واسمه", "اسمه", "واسمها", "اسمها", "واسم") or k[m] in ("وهو", "هو") and self.at(m + 2) in ("بن", "ابن"):
                        x = m + 1
                        while x < n - 1 and (t[x] in PUNCT or k[x] in TITLE):
                            x += 1
                        if self.namelike(x) and k[x] not in KIN:
                            known, name = None if name.startswith("لل") else name, self.raw(x, self.chain(x))
                            parts = fold(name).split()
                            has = "بن" in parts[1:]
                        break
            if not has and tail:
                name += tail
                has = True
            nisba = lemma.startswith("ال") and re.search("(?:ي|ى|يه|ية)$", lemma)
            last = parts[-1]
            if kin in CHILD | SIB and not has and before and (not last.startswith("ال") or last == "الدين" or last in self.isms and not last.endswith("ي") or len(parts) > 1 and parts[-2] in ("عبد", "عبيد", "هبه", "امه")):
                father = before if kin in CHILD else (re.split(r"\s(?:بن|ابن)\s", before, maxsplit=1) + [""])[1]
                father = self.short(father)
                if father:
                    p = name.split()
                    if len(p) > 1 and fold(p[-1]) in TITLE and fold(p[-2]) not in LINK:
                        name = " ".join(p[:-1])
                    name += (" بنت " if kin in WOMAN else " بن ") + father
            elif no == 0 and nisba and not kin and known is None and not any(skel(p) == skel(key(lemma)) for p in fold(name).split()):
                name += " " + lemma
            name = name.replace(" بن أبو ", " بن أبي ")
            say = k[e: e + 3]
            if "ابن" in say:  # "ابن أخت ابن طبرزذ"
                say = say[: say.index("ابن")]
            female = kin in WOMAN or parts[1:2] in (["بنت"], ["ابنه"]) or parts[2:3] == ["بنت"] or parts[0] == "ام" or any(x in ("روت", "حدثت", "لها", "سمعت", "صحابيه", "امراه", "جاريه", "زوج", "كانت", "عنها", "شيخه", "ماتت", "تابعيه", "شاعره", "والده", "اخت", "زوجه", "مغنيه") for x in say[:3]) or say[:2] == ["ام", "ولد"]
            out.append((name, known, female, a))
        return out

    def short(self, name: str) -> str:
        """The father as a son names him: without the kunya before his ism."""
        p = name.split()
        if fold(p[0]) == "ابو" if p else False:
            for x in (2, 3):
                if len(p) > x and (fold(p[x]) in self.names or fold(p[x]) in ("عبد", "عبيد")) and not p[x].startswith("ال") and fold(p[x - 1]) not in LINK:
                    return " ".join(p[x:])
        return name


SAID = words("حكى وحكى حكوا المثل قال وقال فقال يقول وقالت قالت أنشد قوله وفيه يقول قالوا وأنشد")


def said_word(k: str) -> bool:
    return k in SAID


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    paras = paragraphs()
    rd = Reader(paras)
    out: list[dict] = []
    left: list[str] = []
    went: list[str] = []
    seen: Counter = Counter()
    cur: list[dict] = []
    before = him = ""
    whole = lost = 0
    pieces = [(s, page, section, no) for toks, page, section in paras for no, s in enumerate(rd.sentences(toks))]
    verse = False
    for toks, page, section, piece in pieces:
        rd.load(toks)
        # "يقول فيها ابن مناذر من أبيات :" and the verse in the next paragraph
        quoted, verse = verse, toks[-1] == ":" and any(w in ("ابيات", "الشاعر", "ينشد") or w == "يقول" and x in ("فيه", "فيها") for w, x in zip(rd.k[-10:], rd.k[-9:]))
        text = clean(" ".join(toks))
        whole += len(text)
        i, how, lemma = rd.find() if not quoted else (None, "on", "")
        # "وبنته هند لها صحبة . وابنه يحيى": his son, not hers
        his = how == "name" and rd.strip_w(rd.k[i]) in KIN and not re.search("ه[ام]", rd.k[i][-2:])
        men = rd.bearers(i, lemma, him if his else before) if how == "name" else []
        men = [m for m in men if len(re.sub(r"[^ء-ي]", "", m[0])) > 1 and fold(m[0]) not in LINK]
        if how == "name" and not men or how == "out" and piece:
            how = "out" if not piece and SPELL.match(rd.k[0]) and ":" in toks[:25] else "on"
        if how == "on" and cur:
            went.append(text)
            for r in cur:
                r["parts"].append(text)
            continue
        if how != "name":
            if how == "out":
                cur = []
            left.append(text)
            lost += len(text)
            continue
        cur = []
        for no, (name, known, female, a) in enumerate(men):
            r = {"id": "", "work": "tabsir", "num": None, "vol": page[0], "page": page[1], "female": female, "sigla": [], "name": name,
                 "header": clean(" ".join(toks[a:]))[:300], "section": section, "nazil": None, "parts": [text]}
            if known:
                r["known_as"] = known
            cur.append(r)
            out.append(r)
        before = men[0][0]
        if not men[0][2]:
            him = before
    for r in out:
        ps = r.pop("parts")
        text = "\n".join(ps)
        known = r.pop("known_as", None)
        nz = NAZIL.search(text[:600])
        r["nazil"] = nz.group(1) if nz else None
        for f, rx in (("deaths", DEATH_RE), ("births", BIRTH_RE)):
            got: list[dict] = []
            for d in dated(ps, rx) + digits(ps, rx, False):
                if d["year"] not in {g["year"] for g in got}:
                    got.append(d)
            r[f] = got
        if known:
            r["known_as"] = known
        r["chars"], r["text"] = len(text), text
        base = f"tabsir-v{r['vol']:02d}-p{r['page']}"
        seen[base] += 1
        r["id"] = base + (f"-{seen[base]}" if seen[base] > 1 else "")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in out:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"tabsir {len(out):,} records from {len(paras):,} paragraphs; {(whole - lost) / whole:.1%} of the {whole:,} characters; {len(left):,} paragraphs left out, {len(went):,} go on with the man before")
    print("  deaths", sum(bool(r["deaths"]) for r in out), " births", sum(bool(r["births"]) for r in out), " women", sum(r["female"] for r in out),
          " one-word names", sum(" " not in r["name"] for r in out))
    if "--left" in sys.argv:
        print("\n".join(left))
    if "--on" in sys.argv:
        print("\n".join(went))


if __name__ == "__main__":
    main()
