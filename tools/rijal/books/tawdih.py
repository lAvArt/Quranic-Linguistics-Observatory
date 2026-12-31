# -*- coding: utf-8 -*-
"""
Split Ibn Nasir al-Din's توضيح المشتبه (d. 842) into one record per man named.

The book is al-Dhahabi's المشتبه with a commentary. It goes by names and nisbas
that are written alike: "قال : الزرقي ." (al-Dhahabi gives the spelling), "قلت :
بضم أوله …" (Ibn Nasir al-Din vowels it), then the men who bear it, one after
the other, each followed by what the commentator adds about him ("قلت : توفي
سنة …"). A record is one such man, with everything said until the next man or
the next spelling.

How it is cut. The file has no mark for a person. Two thirds of it have a
paragraph for each step, but under nine letters (خ س ش ص ض ف ق ك ل) and in
parts of others the paragraphs have run together, the commas with them. So the
text is first taken apart at every "قال :" / "قلت :", at a spelling in brackets
("و [ الرزقي ]") and at full stops; each piece is then one of three things:
  - a spelling: a bracketed word, a word alone, a word and how it is vowelled.
    It closes the man before it. It goes, with the note on it, to the first man
    named under it;
  - a man: the piece opens with a name ("وأبو بكر سعيد بن …", "وابنه عمر"),
    or names him after "منهم", "منها", "ومن هذه النسبة", "هو", or after the
    spelling and its vowels;
  - anything else (a verb, "كذا", "هو", an isnad, a verse) goes on with the man
    before it.
Inside a paragraph that has kept its form a full stop is not enough: there the
name must also hold the spelling the place is about, or be "ابنه / أخوه …".

name     up to where the sentence about him begins. "وابنه عمر" gets the name of
         the father from the record before ("عمر بن …"), "وأخوه …" the common
         father; a man called by a bare nisba gets the name from "هو … بن …" in
         his own text. Nothing is added to the text.
section  [letter, spelling]
page     the page the record opens on (the mark in the file ends a page).

In two stretches (vol. 1 from p. 350, vol. 5 from p. 350) the full stops are
gone as well; there a man also begins at "وفلان بن …" in mid-line, if the name
holds the spelling and something is told of him, and no list of teachers or
students is open.

Left out: both prefaces, a leaf that stands twice in the file, spellings said
only to be common ("جماعة", "بين"), notes on places and tribes that name no
man, and the long discussion of one hadith after the last name. Dropped from the text: page and manuscript marks,
the line bars and the verse signs. Several men in one sentence ("ابناه محمد
وعلي") stay in one record, under the first.

The text is third-party (OpenITI, CC BY-NC-SA 4.0) and stays outside git.

Usage:
    python -X utf8 tools/rijal/books/tawdih.py
"""

from __future__ import annotations

import json
import re
import sys
from bisect import bisect_right
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated, fold  # noqa: E402
from split_works import D, SRC, first_words  # noqa: E402

WORK = "tawdih"
FILE = "0842IbnNasirDinDimashqi.TawdihMushtabih*"
OUT = D / "works" / f"{WORK}.jsonl"

PAGE = re.compile(r"PageV(\d+)P(\d+)")
SPEAKER = re.compile(r"^\W*و?(قال|وقال|قلت)\s*(?::|(?=و(?:أبو|ابن|[ء-ي]+(?: الله)? بن)\s))\s*\]?\s*")
LINK = {"بن", "ابن", "بنت", "ابنه", "ابو", "ابي", "ابا", "ام", "عبد", "عبيد", "ذو", "ذي", "ال", "اخت", "اخي", "ست", "امه"}
SONS = {"بن", "ابن", "بنت"}
KIN = set(fold("""ابنه ابنها ابنهما ابنته ابنتها ابناه أخوه أخوها أخوهما أخوهم أخواه أخته أختها عمه عمها عمته جده جدها جدته خاله خالته أبوه أبوها
 أمه والده والدته ولده ولداه ولدها حفيده حفيدها حافده سبطه مولاه مولاته زوجته قريبه نسيبه نافلته عمهما حفيدته جدهم أبوهم أخوهن خالها أبوهما والدهما ابنتاه أختاه بنته""").split())
WOMAN = set(fold("ابنته ابنتها أخته أختها عمته جدته خالته أمه والدته مولاته زوجته ابنتاه أختاه بنته").split())
FATHER = set(fold("أبوه والده أبوها أبوهما والدهما").split())
SON = set(fold("ابنه ابنها ابنهما ابناه ولده ولدها ولداه").split())
DAUGHTER = set(fold("ابنته ابنتها ابنتاه بنته").split())
BROTHER = set(fold("أخوه أخوها أخوهما أخواه أخوهم").split())
SISTER = set(fold("أخته أختها أختاه").split())
# Words that end a name.
STOP = set(fold("""روى روي يروي تروي روت رويا روينا حدث حدثت حدثا حدثنا حدثني يحدث سمع سمعت سمعا سمعنا له لها لهما لهم هو هي هم هما وهو قال قالت قاله
 كان كانت كانا مات ماتت توفي توفيت قتل قتلت استشهد شهد شهدت ولد ولدت قدم وفد نزل سكن ولي أسلم أدرك رأى رأت كتب كتبت ذكر ذكره ذكرها ذكرهما ذكرته
 صاحب صاحبة شاعر شاعرة فارس من في عن على إلى مع عند بعد قبل ثم أو أن إذا لا ما لم ليس غير مثل كما كذا كذلك هكذا قد أخو والد والدة مولى مولاة زوج امرأة جد جدة عم خال
 يقال ويقال وقيل قيل يعرف تعرف عرف عرفت المعروف المعروفة يلقب لقب لقبه الملقب الملقبة يكنى كنيته يسمى سمي سماه كناه اسمه اسمها واسمه تقدم تقدمت يأتي شيخ شيخة شيخنا أحد إحدى رجل قاض قاضي أمير
 كوفي بصري مدني مكي شامي مصري بغدادي واسطي مديني خراساني مروزي دمشقي حمصي أندلسي حجازي يماني موصلي بخاري أصبهاني نيسابوري هروي بلخي رازي جاهلي إسلامي مغربي قرطبي حراني
 ثقة ضعيف كثير جماعة قبيلة بطن قرية موضع خليفة كاتب وال حليف يعد عداده هذا هذه ذاك الذي التي حيث أيضا فقال وقال حكى حكاه أنشد صحابي صحابية تابعي تابعية بايعت هاجر يعني نسبة منسوب
 بفتح بضم بكسر بالضم بالفتح بالكسر أوله آخره قديم متأخر فهو فهي ممن خرج دخل عاش حج أخذ قرأ أجاز أجازت أملى صدوق متروك واه لين مجهول معروف مشهور مشهورة مشهوران فقيه محدث مقرئ حافظ نحوي أديب
 زعم ضبطه قيده جزم وجدته بخط بن_ شهيد بدري ملك وزير نزيل نزيلة مؤلف مصنف راوي تفقه درس صنف ناظر استوطن لازم رحل انتقل كنت لقيه لقيته رآه وجد وغيره وخلق وآخرون وجماعة وعدة سبط حفيد جميعا كلاهما اخوان معاصر عاصر
 مدرس خطيب إمام مؤدب مؤذن معدل ولقبه مقدم شهيد حليفة عتيق_ متهم كذاب صوفي زاهد تلميذ بياع خادم أول هؤلاء وعنه وعنها أمه أبوه جده بها به فيه منه فيما كبير مسند زاهدة ومن وفي وعن سيد جاءت جاء أتى وفيه تفرد طلب استملى اختلف صح
 قرئ سيأتي حديثه خبره أخباري علامة أم_ولد متقدم عالم أخرج أخرجه لقي بمصر ببغداد بدمشق بمكة بالكوفة بالبصرة بأصبهان بنيسابور بمرو قبيل عداده راويه رواه والي فوق واسع متأخرة مولده مولدها لعله فقد كاتبة محدثة أنه انتهى سنة شويعر عابد
 سامع ينسب نسب نسبه والدها أحسبه أظنه أراه زوجة فذكره واسم ولكن لكن أما حيث إنما إن حتى بلا مكثر رحال جوال أمير خازن قاص واعظ بخاء بحاء بجيم بالتخفيف بالتشديد قائد أجازه حضر توفيا وقد وكان ولم وله وروى وحدث وذكره وتوفي ومات وسمع""").split()) - {"علي"} | {"@علي"}
NOT_AL = set(fold("""الرابع الخامس السادس إلى إلا الذي التي الذين الآن إليه إليها الأول الثاني الثالث الأكثر الصحيح المذكور المعروف المعروفة المعروفان الملقب المشهور المذكورة الآتي الآتية الأولى الأعلى
 الثانية المقدم الراوي الصواب الموحدة المهملة المعجمة المثلثة الياء الباء التاء الثاء الجيم الحاء الخاء الدال الذال الراء الزاي السين الشين الصاد الضاد الطاء الظاء العين الغين الفاء القاف الكاف اللام
 الميم النون الهاء الواو الألف الهمزة الباقي الحرف المصنف الأمير الجميع الحديث النسبة القول الاسم الترجمة والله الجماعة السلام المشددة المخففة المضمومة المفتوحة المكسورة الساكنة الأشهر الحروف""").split())
# How a word is vowelled.
SPELL = re.compile(r"^(?:ا?و?ال)?(?:معجم|مهمل|مفتوح|مضموم|مكسور|ساكن|مشدد|مخفف|مقصور|ممدود|منقوط|مثقل|موحد|مثنا|مثلث|مصغر|تصغير|بمعجم|بمهمل|بمثلث|بمثنا|بموحد|بمثقل)"
                   r"|^و?(?:ب|مع )?(?:فتح|ضم|كسر|سكون|تشديد|تخفيف|تسكين|تقديم|اسكان|نقط|زياد|اهمال|اعجام|تثقيل)(?:ه|تين|هما|ها|هم|تي)?$|^و?(?:اوله|اولها|اخره|اخرها|ثانيه|ثالثه)$"
                   r"|^و?ب(?:ال)?(?:الف|همز|باء?|ياء|يا|تاء?|ثاء?|جيم|حاء?|خاء?|دال|ذال|راء?|زاي|زا|سين|شين|صاد|ضاد|طاء?|ظاء?|عين|غين|فاء?|قاف|كاف|لام|ميم|نون|نونين|هاء?|واو|مد|قصر|ضم|فتح|كسر|تشديد|تخفيف|سكون|تثقيل|اسكان|تحريك|تصغير|ضمتين|فتحتين|كسرتين)(?:ه|ين)?$")
MANY = set(fold("واسع أولاده أولادهم أقاربهم تلميذه شعرائهم بنتاه بنوهم جيدا تليها غيره بنوه أقاربه واقاربه غيرهم غيرهما ابناه_ جماعة كثير كثيرون كثيرة خلق عدة عدد معروف معروفون معروفة ظاهر واضح بين مفهوم مشهور مشهورون وجماعة وخلق وآخرون آخرون وعدة الجادة جادة").split())
# After a name: the piece speaks about someone already named, or cites him.
# Something is said of him alone.
OWN = set(fold("عن له من حدث سمع شاعر تابعي صحابي توفي مات روى يروي مولى ينسب يعرف المعروف").split())
ABOUT = set(fold("هذا هذه هو هي جد جده المذكور المذكورة قيده ضبطه حكاه جزم صحفه قال ذكره ذكر فقال نص تبع وهم اسمه اسمها كنيته ضبط قيد زعم وهذا أيضا_ لقب_ جدته نسبه نسب_ فهو وجدته بالضم بالفتح أخطأ قاله صحف سماه تقدم كذا ذكراه").split())
AUTHORITY = re.compile(r"^(?:ابن (?:نقطه|ماكولا|السمعاني|الجوزي|الصابوني|الكلبي|حبيب|منده|يونس|عساكر|الدبيثي|النجار|طاهر|حبان|عدي|ابي حاتم|معين|سعد|عبد البر|سليم|الاثير|ناصر|الفرضي)|الامير|المصنف|البخاري|الدارقطني|الخطيب|الحاكم|"
                       r"الذهبي|الفرضي|ابو (?:العلاء الفرضي|موسي المديني|سعد السمعاني|سعد ابن السمعاني|سعد بن السمعاني|حامد ابن الصابوني|حامد بن الصابوني|نعيم|بكر ابن نقطه|بكر بن نقطه|بكر الخطيب|نصر بن ماكولا|نصر ابن ماكولا|حاتم|زرعه|داود|احمد العسكري|القاسم بن منده|القاسم ابن منده|الفضل بن طاهر|عبيد البكري))$")
# After a man called by one word something of a man must follow, …
TELLS = re.compile(r"^(?:و?عن|و?عنه|و?عنها|و?روي|روت|يروي|تروي|و?حدث|حدثت|سمع|سمعت|له|لها|لهما|شاعره?|صحابيه?|تابعيه?|موليه?|مولاه?|والده?|جده?|ابو|ام|امراه|زوجه?|صاحبه?|كان|كانت|شيخ|شيخه|رجل|وكيل|شهد|لقب|لقبه|امير|مغنيه|"
                   r"غلام|خادم|فارس|قاضي|قاض|محدثه?|مقرئ|وزير|ثقه|ضعيف|جاريه|قيل|و?اسمه|و?اسمها|و?كنيته|هو|هي|كاتب|رضي|رحمه|رضيع|نحوي|لغوي|وابوه|وابنه|واخوه|ابن|بنت|مات|توفي|قتل|قتلت|ادرك|ذكره|ذكرها|ذكر|جاهلي|مجهول|مشهوره?|معروفه?|كوفي|بصري|مصري|شامي|مدني|مكي|"
                   r"بغدادي|دمشقي|حمصي|واسطي|من|احد|اخو|اخت|عم|خال|حليف|ملك|وفد|قدم|راوي|راويه|متاخر|قديم|حكي|حكت|التي|الذي|وفد|اسلم|اسلمت|نزل|سكن|ولي|تزوجها|قال|قالت|طبيب|اديب|فقيه|كاهن|بدري|مخنث|حافظ)$")
# … and this makes the word a place, a tribe or a thing.
THING = re.compile(r"^(?:ا?يضا )?(?:بالضم |بالفتح |بالكسر |هو |هي |اسم |فهو |فهي )*(?:قريه|محله|موضع|مدينه|بلده?|بليده|نهر|حصن|رباط|ماء|جبل|واد|وادي|ناحيه|ارض|قلعه|معلوم|في النساء|في الانساب|في التنزيل|ثلاثه|اربعه|خمسه|سته|موضعان|من مدينه|من قريه|من قري|من بلد|من جبل|من ناحيه|"
                   r"من عمل|من اعمال|من نواحي|من السدر|صنم|قبيله|بطن|حي من|نسبه|منسوب|مر|مضي|تقدم|ياتي|جزيره|كوره|صقع|سكه|درب|باب|بين|عند|انه|ان|كثير|جماعه|لقب جماعه|لقب ويقال|بالفارسيه|معروف$|معروف (?:قلت|وهو)|من محله|من محال|مواضع|اماكن|يوم|فرس|سيف|طائر|شجر|ضرب|نوع)(?:\s|$)")
NOT_NAME = set(fold("علق معه كناه علقه حركه خرجه رحمه فرق المسك شبهه نقله صححه اشد معنى").split())
PLACE = set(fold("قصر زاب قلم حفر درب نهر جبل دير تل بئر سوق مرج وادي رصافة قلعة مدينة كتاب يوم دار بيت محلة قرية جامع مسجد باب_ شارع خليج").split())
TITLES = set(fold("""الشيخ الشيخة الإمام الفقيه القاضي الحافظ الأمير الشريف الشريفة السيد الوزير الخطيب المحدث المقرئ العلامة الصاحب الرئيس العدل الحاج الزاهد المسند المسندة شيخنا شيختنا صاحبنا رفيقنا سيدنا سيدي الأستاذ
 الصالح الملك السلطان الأديب الكاتب النقيب الواعظ الأجل المعمر قاضي_القضاة العالم الكبير الشاعر الأخوان الأديبة الصالحة""").split())
# "منهم فلان", "ومن هذه النسبة فلان", "وفي الأعلام : فلان"
LEAD = re.compile(
    r"(?:^|(?<=\s))(?:و|ف)?(?:منهم|منها|منه|منهما|منهن|إليها|إليه|إليهم|بها|من هذه النسبة|من هذه البلدة|من هذه القرية|من هذه المدينة|من هذه القبيلة|من هذا البطن|من هذه الترجمة|ممن ينسب إليها|من هؤلاء|من ولده|من أهلها|من المتأخرين|من ذريته|من القدماء|"
    r"من النساء|من الرجال|في الأعلام|في الأسماء|في النساء|في الصحابة|في التابعين|في الكنى|أيضا|أحدهما|أحدهم|الثاني|الثالث|الرابع|الخامس|الأول|فالأول|أشهرهم|المشهور|عرف بها|عرف بذلك|عرف به|المتقدم|لقب)(?:\s+أيضا)?\s*[:،]?\s+(?=[ء-ي\[])")
OPEN_LEAD = re.compile(r"^(?:و|ف)?(?:(?:[أا]ما )?(?:الأول|الثاني|الثالث|الرابع|الخامس|الآخر) (?:ف?هو|:)|مثله|مثلها|آخرون منهم|منهم|منهن|منها|فيهم|منه|منهما|من\s\S+(?:\s\S+){0,3}?|ممن\s\S+(?:\s\S+){0,3}?|في\s\S+(?:\s\S+){0,2}?|كذلك|كذا|[أا]ما|أحدهما|أحدهم|الأول|الثاني|الثالث|الرابع|الخامس|السادس|الآخر|لقب|بالفتح|بالضم|بالكسر|بالتخفيف|بالتشديد|بالتعريف|بالتنكير)"
                       r"(?:\s+أيضا)?\s*[:،]?\s+(?=(?:أبو|أبي|ابن|أم|عبد|[ء-ي]+)\s)")
# "ونسبة إلى الجد : فلان بن …", "وفي عذرة : ضنة بن …", "ومن بني غنم : سهل بن …"
TOPIC = re.compile(r"^(?:و|ف)?(?:نسبة إلى|إلى|في|من)\s([^:.،'\[(]{2,60}?)\s?:\s(?=[ء-ي])")
CITED = re.compile(r"تاريخ|كتاب|معجم|نسخ|حديث|رواي|[إا]كمال|بخط|[أا]نساب|جمهرة|اسم|سند|موضع|تجريد|صحيح|طبقات|قال|قول|ميزان|كلام|طريق|شعر|تهذيب")
# "و [ سنبر ] … : والد هشام …": the spelling itself is the man's name
IS_KIN = re.compile(r"^\s*(?:هو |هي )?(?:والد|والدة|جد|جدة)\s(?!لجماعة|جماعة|قبيلة)")
LETTER = re.compile(r"^\W*(?:قال\s*:\s*)?\W*حرف\s+(?:ال)?([ء-ي ]{2,12}?)(?:\s+حرف [ء-ي ]+)?[\s\])(.]*$")
END = "هذا آخر ما ذكره المصنف في هذا الكتاب"


def key(w: str) -> str:
    w = re.sub(r"[^ء-ي]", "", w)
    return "@علي" if w == "على" else fold(w)  # not the name علي


SKEL = str.maketrans({**dict.fromkeys("تثبنيئ", "ٮ"), "ج": "ح", "خ": "ح", "ذ": "د", "ز": "ر", "ش": "س", "ض": "ص", "ظ": "ط", "غ": "ع", "ق": "ڡ", "ف": "ڡ", "ؤ": "و"})


def skel(k: str) -> str:
    """The word without its dots: what the spellings of one place share."""
    return re.sub("^ال(?=...)", "", k).translate(SKEL)


class Names:
    """What can stand in a name: learned from the book itself (words after بن
    and أبو) and from Tahdhib al-Kamal."""

    def __init__(self, text: str) -> None:
        c: Counter = Counter()
        ks = [key(w) for w in text.split()]
        for a, b in zip(ks, ks[1:]):
            if a in ("بن", "ابن"):
                c[b] += 1
        opening: Counter = Counter(a for a, b in zip(ks, ks[1:]) if b == "بن")
        self.words = {w for w, n in c.items() if n >= 3 and len(w) > 1} | {fold(w) for w in first_words()}
        self.words |= {w for w, n in opening.items() if n >= 4 and len(w) > 2 and not w.startswith("و")}
        self.words -= STOP | SONS | ABOUT | {"ابي", "بني", "ولد", "اسم"}

    def bare(self, w: str) -> str:
        """A folded word without the و that joins it."""
        if w.startswith("و") and len(w) > 2 and w not in self.words:
            return w[1:]
        if w in ("وابو", "وابن", "وام", "وعبد", "وعبيد", "وذو"):
            return w[1:]
        return w

    def split_tokens(self, s: str) -> list[tuple[str, int, int]]:
        return [(m.group(0), m.start(), m.end()) for m in re.finditer(r"\S+", s)]

    def read(self, s: str, lemma: set[str] = frozenset()) -> tuple[str, str, int]:
        """The name that opens s (its joining و is taken off), the word after
        it, and where that word stands; ("", …) if s opens with no name."""
        toks = self.split_tokens(s)[:70]
        ks = [key(t[0]) for t in toks]
        while toks and not ks[0]:
            toks, ks = toks[1:], ks[1:]
        if not toks:
            return "", "", 0
        w0 = self.bare(ks[0])
        joined = w0 != ks[0]
        out: list[str] = []
        titled = True
        linked = False
        end = 0
        for i, (t, a, b) in enumerate(toks):
            k = w0 if i == 0 else ks[i]
            word = re.sub(r"[^ء-ي]", "", t)
            if i == 0 and joined:
                word = word[1:]
            if "مئه" in (k, ks[i + 1] if i + 1 < len(ks) else ""):
                end = a
                break
            if not k:
                if t in "[]":
                    end = b
                    continue
                break
            nxt = next((x for x in ks[i + 1: i + 3] if x), "")
            ok = False
            stopped = re.search(r"[،.:؛)]$", t)
            if linked:
                ok = k not in ("هو", "من", "عن", "في") or k == "من" and nxt in SONS
            elif k in ("بن", "ابن", "بنت", "ابنه"):
                ok = bool(nxt) and not (i and k == "ابن" and nxt in ("عم", "اخي", "اخت", "خال", "خاله", "عمه", "اخيه", "عمها"))
            elif k in ("ابو", "ام", "ابي", "ذو", "عبد", "عبيد", "ست") and nxt and (k != "ام" or nxt != "ولد"):
                ok = True
            elif i and k.startswith("و") and k not in self.words and nxt not in SONS:
                ok = False
            elif nxt in ("بن", "بنت") and not stopped and k not in ("من", "عن", "وهو", "هو", "حدثنا", "اخبرنا", "قال", "وقال", "سمع", "ان", "يعني", "انه", "قاله", "ذكره", "روي", "عنه", "وعنه", "اسمه", "واسمه", "حدثني", "حدث", "له", "وقيل", "ويقال", "ثم", "هي", "منهم", "او", "لان", "كان", "نسبه", "وعن", "جده", "ابنه", "بني", "ذكر", "وذكر", "مولي", "بنو", "فيه", "وفيه", "تبع", "لقب", "ايضا", "وكان", "فقال"):
                ok = True
            elif nxt == "الدين" and k not in ("في", "من", "وفي"):
                ok = True
            elif k in STOP and not (i and k in lemma) or k in NOT_AL and k not in TITLES:
                ok = False
            elif k in KIN:
                ok = False
            elif k in lemma or k in self.words or k in TITLES:
                ok = True
            elif k.startswith("ال") and len(k) > 4:
                ok = True
            elif i == 0 and nxt.startswith("ال") and len(nxt) > 4 and nxt not in NOT_AL and nxt[-1] in "ينره" and not stopped and k not in ABOUT and joined:
                ok = nxt[-1] == "ي"
            if not ok:
                end = a
                break
            out.append(word)
            linked = k in LINK and (k != "عبيد" or nxt == "الله")
            titled = titled and k in TITLES
            end = b
            if stopped and not linked:
                break
        # a name does not end in a linking word
        while out and (fold(out[-1]) in LINK):
            out.pop()
        if not out or titled and len(out) > 0 and all(fold(x) in TITLES for x in out):
            return "", "", 0
        rest = s[end:]
        after = key(re.sub(r"^[\s،:؛\-_\[\]]+", "", rest).split(" ")[0]) if rest.strip() else ""
        name = " ".join(out)
        if re.search(r"،$", s[:end].strip()):
            name = self.more(name, rest, lemma)
        return name, after, end

    def more(self, name: str, rest: str, lemma: set[str]) -> str:
        """"محمد بن زيد ، أبو عبد الله البغدادي ، سمع": a kunya or a nisba
        between commas still belongs to the name."""
        for _ in range(2):
            m = re.match(r"\s*([^،.:؛()%\-_]{3,70})([،.])", rest)
            if not m:
                break
            piece = m.group(1).strip(" []")
            k = [key(w) for w in piece.split()]
            if not k or len(name.split()) > 16:
                break
            if not (k[0] in ("ابو", "ابن", "ام") or k[0].startswith("ال") and k[0][-1] == "ي" or k[0] in self.words and len(k) > 2 and k[1] == "بن" and not re.search(r"\sبن\s", name)):
                break
            good = all(w in LINK or w in self.words or w.startswith("ال") and w not in NOT_AL or w in lemma or i and k[i - 1] in LINK for i, w in enumerate(k))
            if not good or k[-1] in LINK or any(w in STOP for i, w in enumerate(k) if not i or k[i - 1] not in LINK):
                break
            name += " " + re.sub(r"[\[\]]", "", piece)
            rest = rest[m.end():]
        return re.sub(r"\s+", " ", name)


def no_titles(name: str) -> str:
    """The name from the kunya or the ism on: without الشيخ, فخر الدين …"""
    w = name.split()
    i = 0
    while i < len(w) - 1:
        if fold(w[i]) in TITLES:
            i += 1
        elif fold(w[i + 1]) == "الدين" and i + 2 < len(w):
            i += 2
        else:
            break
    return " ".join(w[i:])


def lineage(name: str) -> tuple[str, str]:
    """(from the ism on, from the father on) of a name."""
    w = no_titles(name).split()
    k = [fold(x) for x in w]
    if k and k[0] in ("ابو", "ام") and "بن" in k:
        i = 2 + (k[1] in ("عبد", "عبيد") if len(k) > 1 else 0)
        while i < len(w) and k[i].startswith("ال"):
            i += 1
        if i < len(w) and k[i] != "بن":
            w, k = w[i:], k[i:]
    if "بن" in k:
        j = k.index("بن")
        return " ".join(w), " ".join(w[j + 1:])
    return " ".join(w), ""


def with_kin(kin: str, name: str, base: str) -> str:
    """"وابنه عمر" after "عبد الرحمن بن حسين" → "عمر بن عبد الرحمن بن حسين"."""
    if re.search(r"(?:^|\s)(?:بن|بنت|ابن)\s", name) or not base:
        return name
    self_, father = lineage(base)
    self_, father = (re.sub(r"^أبو ", "أبي ", x) for x in (self_, father))
    if kin in SON | DAUGHTER and self_:
        return f"{name} {'بن' if kin in SON else 'بنت'} {self_}"
    if kin in BROTHER | SISTER and father:
        return f"{name} {'بن' if kin in BROTHER else 'بنت'} {father}"
    if kin in FATHER and father:
        father = re.sub(r"^أبي ", "أبو ", father)
        w = name.split()
        if fold(w[-1]) == fold(father.split()[0]):
            return " ".join(w[:-1] + [father])
        if fold(w[0]) == "ابو" and len(w) <= 2 + (fold(w[1]) == "عبد") and not father.startswith("أبو "):
            return f"{name} {father}"
    return name


def unbar(t: str) -> list[tuple[str, bool]]:
    """The paragraphs of a run-together stretch. A bar marks the end of a printed
    line where the paragraphs are kept, but the end of a paragraph where they
    are not; there nearly every bar has "قال", "قلت", "و…" or "[" after it."""
    u = re.sub(r"PageV\d+P\d+|\bms\d+", " ", t)
    bars = [m.end() for m in re.finditer(r"\|", u)]
    new = sum(bool(re.match(r"\s*(?:\[|قال|قلت|و|%|$)", u[b:])) for b in bars)
    if len(bars) < 4 or len(u) < 600 or new < 0.75 * len(bars):
        return [(t, False)]
    return [(x.strip(), True) for x in t.split("|") if x.strip()]


def load() -> tuple[list[dict], int]:
    """Paragraphs: the clean text, and at which character each page ends."""
    lines = next(SRC.glob(FILE)).read_text(encoding="utf-8").split("#META#Header#End#")[1].splitlines()
    raw: list[str] = []
    for l in lines:
        if l.startswith("~~") and raw:
            raw[-1] += " " + l[2:]
        elif l.startswith("#"):
            raw.append(l.lstrip("#").strip())
    raw = [(x, barred) for t in raw for x, barred in unbar(t)]
    marks = [(int(v), int(p)) for t, _ in raw for v, p in PAGE.findall(t)]
    out, m = [], 0
    for t, barred in raw:
        text, ends = "", []
        parts = PAGE.split(t)
        for i in range(0, len(parts), 3):
            s = clean(re.sub(r"[|%]|\bms\d+", " ", parts[i]))
            if s:
                s = re.sub(r"^([،.:؛])", r"\1", s)
                text += ("" if not text or s[0] in "،.:؛" else " ") + s
            if i + 1 < len(parts):
                ends.append(len(text))
                m += 1
        out.append({"text": text, "ends": ends, "mark": m - len(ends), "verse": t.startswith("%"), "barred": barred})
    for p in out:
        p["pages"] = marks
    return out, len(marks)


# "قال:" without a full stop before it is a new speech only if a spelling or a man follows
CUT = re.compile(r"(?<=[.؟!'\])])\s+(?=\S)|(?<=انتهى)\s(?=قال:)|\s(?=قال: (?:و ?)?\[)|\s(?=قال: و?(?:[ء-ي]+ ){1,3}قلت ?:)|\s(?=قال: و?(?:[ء-ي]+ ){1,4}(?:بن|عن) )|\s(?=قال: و?[ء-ي]+: )|\s(?=\[?\s?قلت\s?:)|\s(?=(?:قال: )?و? ?\[ [ء-ي]+(?: [ء-ي]+)? \] (?:ب(?!ن )|على|مثل|:|ك))")


def pieces(p: dict) -> list[tuple[int, int, bool]]:
    """(start, end, opens the paragraph or a speech) of the pieces of a paragraph."""
    t = p["text"]
    at = [0]
    for m in CUT.finditer(t):
        a = m.end()
        before = t[: m.start()].rstrip()[-1:]
        nxt = t[a:]
        if before in "'])" and not re.match(r"\[?\s?(?:و?قال\s?:|قلت\s?:)|و? ?\[ ", nxt):
            continue
        if re.search(r"(?:^|\s)(?:قال:|و|قال: و)$", t[at[-1]: m.start()].strip()):
            continue  # "قال: و [ الرزقي ]" is one piece
        if re.search(r"\[$", t[: m.start()]):
            continue
        if nxt.startswith("قال:") and before not in ".؟!'])" and not re.match(r"قال: و? ?\[", nxt) and not t[: m.start()].rstrip().endswith(("انتهى", "]:", "] :")) and (p["barred"] or len(t) < 1500):
            continue  # "لكنه قال: محمد بن …": inside a sentence
        if a > at[-1]:
            at.append(a)
    return [(a, b, a == 0) for a, b in zip(at, at[1:] + [len(t)])]


def words(s: str) -> list[str]:
    return [k for k in (key(w) for w in s.split()) if k]


class Splitter:
    def __init__(self, names: Names) -> None:
        self.n = names
        self.letter = ""
        self.lemma = ""
        self.keys: set[str] = set()
        self.near: list[set[str]] = []  # the last spellings, without dots
        self.cur: dict | None = None
        self.pending: list = []
        self.out: list[dict] = []
        self.dropped = 0
        self.raw = ""

    # what a piece can be -------------------------------------------------
    def spelling(self, s: str, speaker: str, opens: bool, run: bool) -> tuple[str, int] | None:
        """The spelling a piece sets, and where the rest begins."""
        m = re.match(r"^و?\s?(?:كذا )?\[\s?([^\]\[]{2,40}?)\s?\](?=[\s:.،]|$)\s*", s) or re.match(r"^و\s?[\[(]\s?([ء-ي]+)\s?[\])]?\s", s)
        if m and not re.search(r"\sبن\s", m.group(1)) and "،" not in m.group(1) and key(m.group(1)) not in {"قلت", "قال"} | MANY and (s.startswith("و") or key(m.group(1)) not in STOP | ABOUT) and (
                speaker == "قال" and (key(m.group(1)) not in {"قام", "جاء", "كنت", "لي"}) or s.startswith("و") or re.match(r"(?:ب(?!ن )|على|مثل|ك|نسبة|إلى|:|\.|،)", s[m.end():])) and not re.match(r"^\[ (?:بن|و)", s):
            return m.group(1).strip(" :"), m.end()
        if speaker == "قلت" and self.cur and not s.startswith("و"):
            m = re.match(r"^([ء-ي]{3,}): (?=(?:بفتح|بضم|بكسر) )", s)  # a spelling the commentator adds
            if not m or key(m.group(1)) in self.keys | STOP | KIN | ABOUT | MANY | NOT_AL or skel(key(m.group(1))) in self.near[-1:][0] or not opens:
                return None
            return m.group(1), m.end()
        m = re.match(r"^((?:و\s)?(?:أبو |أبي |ابن |أم |بنو |عبد )?[ء-ي]+(?:،? و[ء-ي]+)?)\s*([:.،]?)\s*(.*)$", s, re.S)
        if not m:
            return None
        x, mark, rest = m.group(1), m.group(2), m.group(3)
        kx = [key(w) for w in x.split()]
        k0 = self.n.bare(kx[0])
        if k0 in STOP | KIN | ABOUT | MANY | {"قلت", "قلتك", "قال", "انتهي", "قوله", "نسبته", "قولهم", "الظاهر", "منها", "منهم", "نسبه", "مدينه", "والله", "الاول", "الثاني", "احدهما", "بالضم", "بالفتح", "حرف"} or SPELL.match(kx[0]) or k0 in NOT_AL or LEAD.match(x + " x"):
            return None
        nx = words(rest)[:3]
        if run and not speaker and not opens:
            # in the run-together parts a new spelling may follow a mere full stop
            told = nx and (SPELL.match(nx[0]) and nx[0] not in ("موحد", "ساكن") or nx[0] in MANY and len(nx) < 3 or nx[0] == "نسبه")
            if mark == ":" and told or not mark and nx and SPELL.match(nx[0]) and k0.startswith("ال") or mark == "." and not rest and re.match(r"ال.+ي$", k0):
                return x, m.start(3)
            return None
        if not rest and (mark == "." and (opens or speaker == "قال") or not mark and opens and len(k0) > 2):
            return x, len(s)
        if mark == ":" and (speaker != "قلت" or not self.cur) and (opens or speaker) and not (nx and nx[0] in ("ان", "انه")):
            return x, m.start(3)
        if nx and SPELL.match(nx[0]) and nx[0] not in ("موحد", "ساكن") and (opens or speaker) and mark != ".":
            return x, m.start(3)
        if nx and nx[0] == "نسبه" and re.match(r"ال.+ي$", k0) and speaker == "قال" and mark != ".":
            return x, m.start(3)  # "والحجازي نسبة إلى الحجاز"
        if nx and nx[0] in MANY and (opens or speaker) and len(nx) < 3 and nx[0] not in ("مشهور", "معروف"):
            return x, m.start(3)
        return None

    def person(self, s: str, strong: bool, speaker: str, run: bool) -> tuple[str, int, str] | None:
        """(name, where it begins, kin) if the piece opens with a man."""
        toks = s.split()
        if not toks:
            return None
        k0 = key(toks[0])
        b0 = k0[1:] if k0.startswith("و") and k0[1:] in KIN else k0
        if b0 in KIN and "ة" not in toks[0]:  # "وقريبة بنت عبد الله" is a name
            off = s.index(toks[0]) + len(toks[0])
            rest = s[off:]
            if re.match(r"\s*[،.:]?\s*(?:المذكور|هذا|هو|الأعلى)\s", rest):
                off += re.match(r"\s*[،.:]?\s*(?:المذكور|هذا|هو|الأعلى)\s", rest).end()
            name, after, _ = self.n.read(re.sub(r"^[\s:،]+", "", s[off:]), self.keys)
            first = words(s[off:])[:1]
            m = re.match(r"[\s:،]*([ء-ي]{3,})(?=\s?[،.](?:\s|$)|\s([ء-ي]+))", s[off:])
            if not name and m and strong and key(m.group(1)) not in STOP | ABOUT | MANY | NOT_AL | KIN and (not m.group(2) or TELLS.match(key(m.group(2)))) and not m.group(1).startswith("ال") and key(m.group(1))[1:] not in KIN:
                return m.group(1), off + m.start(1), b0
            if name and first and not (first[0] in STOP and first[0] not in self.n.words) and after not in {"هذا", "قال", "ذكره_"}:
                return name, off + len(s[off:]) - len(s[off:].lstrip(" :،")), b0
            return None
        m = re.match(r"^و?(?:ابن|بنت) (?:عمه|أخيه|أخته|ابنه|ابنته|أخيها|عمها|خاله|أخيهما|عمهما|أختها)[،:]? |^و?ابن (?:ذا|هذا الشيخ|هذا|الأول|الثاني|المذكور) ", s)
        if m:
            name, after, _ = self.n.read(s[m.end():], self.keys)
            return (name, m.end(), "") if name and after != "هذا" else None
        m = re.match(r"^و?(?:والد|ولد|أخو|عم|جد|ابن أخي|ابن أخيه|ابن عمه|ابن ابنه|ابن أخته|بنت أخيه|أبو أبيه|عم أبيه|جد أبيه|شيخه)\s(?:[^،.:]{0,40}?(?:المذكور|المذكورة|هذا|هذه)\s)?[:،]?\s?", s)
        if m and (m.group(0).strip().endswith(("المذكور", "هذا", "المذكورة", "ه", ":"))) and k0 not in {"وابن", "ابن"} | self.n.words:
            name, after, _ = self.n.read(s[m.end():], self.keys)
            if name and re.search(r"\sبن\s", name):
                return name, m.end(), ""
        # "وفقيه الأندلس محمد بن أحمد …", "وأخو موسى عمر بن …"
        m = re.match(r"^و?(?:قاضي|فقيه|خطيب|مقرئ|إمام|محدث|مسند|شيخ|مفتي|أمير|صاحب|وزير|مؤرخ|عالم|[أا]خو|والد|عم|خال|ابن عم|جد|حافد|حفيد|(?P<own>شيخنا|صاحبنا|خطيبها|قاضيها|أميرها|مولاهم|عصريه|رفيقه|تلميذه|شيخه))"
                     r"(?P<of>(?(own)|\s[ء-ي]+(?:\s[ء-ي]+)?))\s(?=(?:[ء-ي]+ الدين )?(?:[ء-ي]+|أبو [ء-ي]+ [ء-ي]+|عبد [ء-ي]+|عبيد الله|أبو [ء-ي]+ عبد [ء-ي]+) بن\s)", s)
        if m and (strong or run) and not set(words(m.group("of"))) & (LINK | STOP):
            name, after, _ = self.n.read(s[m.end():], self.keys)
            if name and fold(name.split()[0]) in self.n.words | LINK | self.keys and after != "هذا":
                return name, m.end(), ""
        if k0 in STOP and not (len(toks) > 1 and key(toks[1]) in ("بن", "الدين")):
            return None
        if self.n.bare(k0) in STOP | ABOUT | MANY and not (len(toks) > 1 and key(toks[1]) in ("بن", "الدين")):
            return None
        name, after, end = self.n.read(s, self.keys)
        if not name and speaker == "قال" and (m := re.match(r"^و?([ء-ي]{3,} ال[ء-ي]+ي)، (?=عن |له |لها |روى |حدث |سمع |شاعر|صحابي|تابعي|شيخ )", s)):
            name, after, end = m.group(1), words(s[m.end():])[0], m.end()  # "نقيرة الخزاعي، له صحبة"
        if not name:
            return None
        kn = [fold(w) for w in name.split()]
        if AUTHORITY.match(" ".join(kn)) and after not in ("له", "عن", "حدث", "مات", "توفي"):
            return None
        has_father = "بن" in kn or "بنت" in kn or "ابن" in kn
        holds = any(w in self.keys or any(skel(w) in n for n in self.near) for w in kn)
        joined = s.lstrip(" [").startswith("و")
        comma = bool(re.search(r"[،.:؛]\s*$", s[:end]))
        told = " ".join(words(s[end:])[:6])
        if re.match(r"(?:بطن|قبيله)(?:\s|$)", told) or re.search(r"\sبطن$", name):
            return None
        if kn[0] == "بن" or kn[0] in NOT_NAME or kn[-1] in ("حدث", "سمع", "روي") or len(kn) == 2 and kn[1] == "الذين" or len(kn) < 4 and "بن" not in kn \
                and re.match(r"(?:بطن|قبيله|جماعه|عده|كثير)(?:\s|$)", told):
            return None
        if len(kn) > 1 and (re.sub("^ال", "", kn[0]) in PLACE and kn[1] != "بن" or kn[0].endswith("ه") and AUTHORITY.match(" ".join(kn[1:]))):
            return None  # "والقصر الحسني", "وخرجه البخاري"
        fresh = joined and has_father and holds and after in ("كذا", "قيده", "ذكره", "ضبطه", "تقدم", "قاله", "جد", "ايضا", "ذكر", "قال") and not (self.cur and fold(name) == self.cur["k"])
        if after in ABOUT and not fresh and not (comma and after not in ("هذا", "هو", "هي", "فهو")) and not (after in ("جد", "ذكره") and "بن" in kn):
            return None
        if len(kn) == 1 and (not TELLS.match(told.split(" ")[0]) or THING.match(told)):
            return None
        if len(kn) == 1 and (not strong or after in ("", "بفتح", "بضم") or not (holds or speaker == "قال") or kn[0] in ("محمد", "احمد", "علي") and not after):
            return None
        if speaker == "قلت" and self.cur and not joined and not holds:
            return None
        if self.cur and speaker == "قلت" and not joined and fold(name) in self.cur["k"]:
            return None
        if not strong:
            if not has_father and not holds:
                return None
            if not run and not holds and not ("بن" in kn and after in OWN):
                return None
            if not joined and self.cur:
                return None
        return name, len(s) - len(s.lstrip(" [")), ""

    def after_lead(self, s: str, lemma: bool) -> tuple[str, int, str] | None:
        """A man named further on: after "منهم", or after the vowels of a spelling."""
        spots = {m.end() for m in LEAD.finditer(s)}
        if m := OPEN_LEAD.match(s):
            spots.add(m.end())
            if key(s.split()[0]) in ("وفي", "في", "ومن", "وممن"):  # "وفي الأزد حدان بن شمر"
                at = [(key(t.group(0)), t.start()) for t in re.finditer(r"\S+", s[:120])]
                spots |= {i for (w, i), (x, _) in zip(at, at[1:]) if w in self.keys and x == "بن"}
        if not self.cur or lemma:
            spots |= {m.end() for m in re.finditer(r":\s(?=[ء-ي\[])", s)}
            spots |= {m.end() for m in re.finditer(r"(?:^|\s)[وف]?هو\s(?=[ء-ي\[])", s)}
        if lemma:
            spots |= {m.end() for m in re.finditer(r"[،؛]\s(?=[ء-ي\[])", s)} | {0}
        if (m := TOPIC.match(s)) and not CITED.search(m.group(1)):
            spots.add(m.end())
        if m := re.match(r"^و?من ولد [ء-ي]+ (?!بن\s)(?=[ء-ي])", s):
            spots.add(m.end())
        for i in sorted(spots):
            t = s[i:]
            if re.search(r"(?:^|\s)(?:بني|ولد|آل|بطن|بن)\s$", s[:i]) or re.search(r"أيضا\s?:?\s$", s[:i]) and re.search(r"ذكر|قيد|كذا|ضبط|روى|سمع|توفي|الفتن|'", s[:i]):
                continue
            k = words(t)[:2]
            if not k or SPELL.match(k[0]) or k[0] in STOP and k[1:] != ["بن"] or k[0] in (NOT_AL - TITLES) | MANY | KIN or k[0].startswith("و") and not (k[0] in self.n.words):
                continue
            if k[0] not in self.n.words | self.keys | LINK | TITLES and k[1:] not in (["بن"], ["بنت"], ["الدين"]) \
                    and not (k[0].startswith("ال") and k[1:] and k[1] in self.n.words | {"ابو", "عبد"} and not k[1].startswith("ال")):
                continue
            name, after, end = self.n.read(t, self.keys)
            kn = [fold(w) for w in name.split()]
            told = " ".join(words(t[end:])[:6])
            if len(kn) == 1 and (not TELLS.match(told.split(" ")[0]) or THING.match(told)):
                continue
            if kn[:1] and (kn[0] in ("بطن", "قبيله", "فخذ") or kn[0] in ("جبل", "قريه", "بلد") and kn[1:2] != ["بن"]):
                continue  # "بطن بن بجيلة"
            if not name or AUTHORITY.match(" ".join(kn)) or after in ("قال", "فقال", "قيده", "ضبطه", "جزم"):
                continue
            if re.search(r"(?:^|\s)و?منهم(?: أيضا)?\s?:?\s$", s[:i]) and len(kn) > 1 and after not in ("بن", "") and (kn[0] in ("ابو", "ام") and len(kn) > 2 or kn[-1].startswith("ال")):
                return name, i, ""
            if "بن" in kn or "بنت" in kn or "ابن" in kn[1:] or any(w in self.keys for w in kn) and (len(kn) > 1 or after) or lemma and len(kn) > 1:
                return name, i, ""
        return None

    def own_name(self) -> bool:
        return " " not in self.lemma and not re.match(r"ال.+ي$", self.lemma)

    # building --------------------------------------------------------------
    def close(self) -> None:
        self.cur = None

    def start(self, piece: tuple, name: str, at: int, kin: str) -> None:
        if kin and self.out:
            prev = self.out[-1]
            full = with_kin(kin, name, prev["name"]) if prev["lemma"] == self.lemma else name
        else:
            full = name
        full = re.sub(r"^(?:أبي|أبا) (?!بن |أيضا)", "أبو ", full)
        if full.startswith("ابن ") and not kin and not self.raw[at:].lstrip(" [").startswith("و"):  # "أعز … : ابن عمر", "وزميرة هو ابن حريج"
            m = re.search(r"(?:^|\s)(?<!في )و?((?:عبد )?[ء-ي]{3,}):? ?[وف]?(?:هو|هي) $", self.raw[:at])
            if m and not re.match(r"ال.+ي$|صوابه", m.group(1)) and self.n.bare(key(m.group(1).split()[-1])) in (self.n.words | self.keys) - NOT_AL:
                full = f"{m.group(1)} بن {full[4:]}"
            elif self.cur is None and self.own_name() and self.lemma and not self.keys & {key(w) for w in full.split()} \
                    and re.search(r"(?:هو|فهو|وهو|:|،)\s*$", self.raw[:at]):
                full = f"{self.lemma} بن {full[4:]}"
        female = kin in WOMAN or bool(re.match(r"^(?:\S+\s){1,3}?بنت\s", full + " ")) or bool(re.match(r"^(?:أم|ست|الشيخة|شيختنا|المسندة)\s", full))
        self.cur = {"name": full, "k": fold(full), "parts": self.pending + [piece], "head": len(self.pending), "at": at,
                    "section": [x for x in (self.letter, self.lemma) if x], "lemma": self.lemma, "female": female}
        self.pending = []
        self.out.append(self.cur)

    def go_on(self, piece: tuple) -> None:
        if self.cur is not None:
            self.cur["parts"].append(piece)
        elif self.lemma:
            self.pending.append(piece)
        else:
            self.dropped += 1

    def unstopped(self, t: str) -> int | None:
        """Where the next man begins in a piece of the two stretches that have
        lost their full stops as well (vol. 1 from page 350, vol. 5 from page
        350): at a joined name that holds the spelling and of which something
        is said, or that has a father and is followed by "عن", outside a list
        of teachers or students."""
        m = SPEAKER.match(t)
        sp = self.spelling(t[m.end() if m else 0:], m.group(1).lstrip("و") if m else "", True, True)
        near = self.near + ([{skel(key(x)) for x in sp[0].split() if key(x) not in LINK}] if sp else [])
        toks = self.n.split_tokens(t)
        ks = [key(x[0]) for x in toks]
        listed = ""
        for i, k in enumerate(ks):
            if i and k.startswith("و") and i > 2:
                b = k[1:] if k[1:] in KIN else self.n.bare(k)
                if b != k and ks[i - 1] not in LINK | {"عن", "من", "بين", "سمع", "قال", "وقال"} and not (b in STOP | ABOUT | MANY) and not toks[i - 1][0].endswith(":"):
                    kin = b in KIN and "ة" not in toks[i][0] and b not in ("ابوه", "جده", "عمه", "امه", "خاله", "ولده")
                    name, after, _ = self.n.read(t[toks[i + 1][1]:] if kin and i + 1 < len(toks) else t[toks[i][1]:], self.keys)
                    kn = [fold(w) for w in name.split()]
                    holds = any(skel(w) in n for w in kn for n in near)
                    if name and not AUTHORITY.match(" ".join(kn)):
                        if holds and not kin and (len(kn) > 1 or after in OWN) and (TELLS.match(after) or not listed) and after not in ("قال", "ذكر") \
                                and not (listed and after in ("توفي", "مات", "وعنه", "وعنها", "كان")):
                            return toks[i][1]
                        if after in ("عن", "سمع", "حدث", "يروي", "له", "شيخ") and not listed and (kin or "بن" in kn):
                            return toks[i][1]
            if k in ("عنه", "وعنه", "عنها", "وعنها", "عن", "سمع", "وسمع", "عنهم"):
                listed = k
            elif k in ("وغيره", "وغيرهما", "وغيرهم", "وجماعه", "وطائفه", "واخرون", "وخلق", "سنه", "قال", "انتهي", "قلت", "مئه", "ذكره", "قاله", "في", "الامير"):
                listed = ""
        return None

    def feed(self, p: dict, pi: int, a: int, b: int, opens: bool, run: bool) -> None:
        raw = self.raw = p["text"][a:b]
        piece = (pi, a, b)
        if (m := LETTER.match(raw)) and len(raw) < 45:
            self.letter, self.lemma, self.keys, self.pending = "حرف ال" + m.group(1).strip(), "", set(), []
            self.close()
            return
        m = SPEAKER.match(raw)
        speaker = m.group(1).lstrip("و") if m else ""
        skip = m.end() if m else 0
        s = raw[skip:]
        if not s.strip() or p["verse"] and opens:
            return self.go_on(piece)
        strong = opens or bool(speaker)
        sp = self.spelling(s, speaker, opens, run)
        if sp:
            self.close()
            self.lemma = re.sub(r"^و\s", "", sp[0]).split(":")[0].strip()
            w = self.lemma.split()
            if not s.lstrip().startswith(("[", "و [", "و [")) and w[0].startswith("و") and self.n.bare(key(w[0])) != key(w[0]):
                w[0] = w[0][1:]
            self.lemma = " ".join(w)
            ks = {key(x) for x in w} - LINK
            ks |= {k[1:] for k in ks if k.startswith("و") and len(k) > 3}
            self.keys = ks | {re.sub("^ال", "", k) for k in ks if len(k) > 4} | {"ال" + k for k in ks}
            self.pending = []
            self.near = self.near[-3:] + [{skel(k) for k in ks if len(k) > 1}]
            rest = s[sp[1]:]
            hit = self.after_lead(rest, True) if words(rest) and words(rest)[0] not in MANY - {"بين"} else self.after_lead(rest, False)
            if ":" in rest and IS_KIN.match(rest.split(":", 1)[1]) and self.own_name():
                hit = (self.lemma, skip_to(s, self.lemma) - sp[1], "")
            if hit:
                self.start(piece, hit[0], skip + sp[1] + hit[1], hit[2])
            else:
                self.pending = [piece]
            return
        if re.match(r"^و?منها ?:? أن(?:ه|ها)?\s", s):
            return self.go_on(piece)  # "ومنها : أن …": one of a list of mistakes
        if words(s)[:1] and words(s)[0] in MANY and len(words(s)) < 4:
            # "وآخرون ." names nobody, but the men after it are new ones
            return None if self.cur else self.go_on(piece)
        hit = self.person(s, strong, speaker, run)
        m = re.match(r"^\W*و?(?:ال)?[ء-ي]+(?: ال[ء-ي]+)?[،:؛]? (?=[ء-ي])", s)
        if not hit and self.cur and m and (strong or run and words(s)[0].startswith("و")) and words(s)[0] not in STOP | ABOUT | KIN \
                and speaker != "قلت" and THING.match(" ".join(words(s[m.end():])[:6])):
            self.close()  # a place or a tribe: not about the man before it
            hit = self.after_lead(s, False)
            stem = re.sub("^و?(?:ال)?", "", key(s.split()[0]))[:3]
            if not hit and not speaker and stem not in fold(self.lemma):
                return None
        if not hit and (m := OPEN_LEAD.match(s)) and (strong or run):
            hit = self.after_lead(s, False)
            if hit and (hit[1] > 90 or self.cur and fold(hit[0]) == self.cur["k"]):
                hit = None
        if not hit and (strong or run) and (m := TOPIC.match(s)) and not CITED.search(m.group(1)):
            hit = self.after_lead(s, False)
            if hit and (hit[1] != m.end() or not re.search(r"\s(?:بن|بنت)\s", hit[0])):
                hit = None
        if self.cur is None and self.pending and speaker == "قال" and IS_KIN.match(s) and self.own_name():
            hit = (self.lemma, 0, "")
        if not hit and self.cur is None:
            hit = self.after_lead(s, False)
        if not hit and self.cur and strong and re.search(r"(?:قرية|قرى|محلة|موضع|مدينة|بلدة|بليدة|بطن|قبيلة|نسبة|موضعان|ثلاثة|ناحية|جماعة|وآخرون)", s[:120]):
            if words(s)[0] not in STOP or words(s)[0] in ("نسبه", "قريه", "جماعه", "بطن", "موضع"):
                hit = self.after_lead(s, False)
        if hit:
            return self.start(piece, hit[0], skip + hit[1], hit[2])
        if self.cur and strong and re.match(r"^(?:و|ف)?[ء-ي]+(?: [ء-ي]+){0,3}? بن [^.:]{2,120}?[ ،](?:بطن|قبيلة)(?:[ .،]|$)", s):
            self.close()  # "وأمية بن زيد بطن من الأنصار"
        self.go_on(piece)


def skip_to(s: str, w: str) -> int:
    return max(s.find(w), 0)


BY_ISM = re.compile(r"(?:^|\s)(?:[وف]?هو|[وف]?هي|و?اسمه|و?اسمها)\s+(?:هو\s+)?")


def better(names: Names, name: str, body: str, keys: set[str]) -> str:
    """A man called by one word ("الزريقي ، شاعر مشهور"): his name from "هو … بن …"."""
    if re.search(r"\s(?:بن|بنت)\s", name) or len(name.split()) > 3:
        return name
    for m in BY_ISM.finditer(body[:700]):
        got, _, _ = names.read(body[m.end():], keys)
        g = got.split()
        if len(g) < 2:
            continue
        if fold(g[0]) in SONS and len(name.split()) <= 2 and fold(name.split()[0]) not in ("ابو", "ابن") and not name.startswith("ال"):
            return name + " بن " + " ".join(g[1:]) if fold(g[0]) != "بنت" else name + " " + got
        if re.search(r"\s(?:بن|بنت)\s", got):
            last = name.split()[-1]
            return got if last in g or not name.startswith("ال") or len(name.split()) > 1 else f"{got} {name}"
    return name


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    paras, _ = load()
    letters = lambda s: len(re.findall(r"[ء-ي]", s))  # noqa: E731
    whole = sum(letters(p["text"]) for p in paras)
    names = Names(" ".join(p["text"] for p in paras))
    sp = Splitter(names)
    begun = done = end = False
    for pi, p in enumerate(paras):
        if not begun:
            begun = p["text"].startswith("قال: وأجمد بالجيم")
            if not begun:
                continue
            sp.letter = "حرف الهمزة"
        ps = pieces(p)
        run = p["barred"] or p["verse"] or len(p["text"]) > 1500 or sum(bool(SPEAKER.match(p["text"][a:b])) for a, b, _ in ps) > 1
        for a, b, opens in ps:
            if END in p["text"][a:b]:
                done = True
            if done and re.search(r"ومن المتأخرين الأمير فخر الدين عثمان", p["text"][a:b]):
                sp.feed(p, pi, a, b, opens, run)
                end = True
                break
            bare = not p["barred"] and b - a > 60 and "." not in p["text"][a:b - 1] and len(p["text"]) > 300 and p["text"].count(".") * 300 < len(p["text"])
            while bare and (cut := sp.unstopped(p["text"][a:b])):
                sp.feed(p, pi, a, a + cut, opens, run)
                a, opens, run = a + cut, False, True
            sp.feed(p, pi, a, b, opens, run)
        if end:
            break

    out, seen, used = [], Counter(), 0
    lately: list[str] = []
    for r in sp.out:
        chunks: list[tuple[int, str]] = []
        for pi, a, b in r["parts"]:
            t = paras[pi]["text"][a:b].strip()
            if chunks and chunks[-1][0] == pi:
                chunks[-1] = (pi, chunks[-1][1] + " " + t)
            else:
                chunks.append((pi, t))
        text = "\n".join(t for _, t in chunks if t)
        text = re.sub(r"(?:\s+(?:\[\s?)?و?(?:قال|قلت|ذكر بعده|قال بعده)(?:\s?:(?:\s?\])?|\s{0,2}\])?)+\s{0,2}$", "", text)
        if len(text) > 40 and text in lately:
            continue  # a leaf that stands twice in the file
        lately = lately[-150:] + [text]
        pi, a, _ = r["parts"][r["head"]]
        p = paras[pi]
        begin = a + r["at"]
        vol, page = p["pages"][min(p["mark"] + bisect_right(p["ends"], begin), len(p["pages"]) - 1)]
        own = " ".join(paras[i]["text"][x:y].strip() for i, x, y in r["parts"][r["head"]:])
        own = own[r["at"]:].strip(" [،:")
        name = better(names, r["name"], own, set())
        # the run-together parts have few full stops: a clause starts at each "died"
        clauses = [c for c in re.split(rf"(?<=[.؛\n])\s*|\s(?=و?{DEATH_RE.pattern}|و?{BIRTH_RE.pattern})", own) if c]
        rec = {"id": "", "work": WORK, "num": None, "vol": vol, "page": page, "female": r["female"], "sigla": [],
               "name": name, "header": own[:300], "section": r["section"], "nazil": None,
               "deaths": dated(clauses, DEATH_RE)[:8], "births": dated(clauses, BIRTH_RE)[:4], "chars": len(text), "text": text}
        base = f"{WORK}-v{vol:02d}-p{page}"
        seen[base] += 1
        rec["id"] = base + (f"-{seen[base]}" if seen[base] > 1 else "")
        out.append(rec)
        used += letters(text)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="\n") as fh:
        for r in out:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    size = sorted(r["chars"] for r in out)
    print(f"{len(out):,} people under {len({tuple(r['section']) for r in out}):,} spellings, women {sum(r['female'] for r in out)}; "
          f"one-word names {sum(len(r['name'].split()) < 2 for r in out)}; death year {sum(bool(r['deaths']) for r in out)}, birth {sum(bool(r['births']) for r in out)}; "
          f"length median {size[len(size) // 2]}, longest {size[-1]}; share of the text {used / whole:.3f}")


if __name__ == "__main__":
    main()
