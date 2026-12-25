# -*- coding: utf-8 -*-
"""
Ahmad ibn Hanbal (d. 241), al-ʿIlal wa-maʿrifat al-rijal, told by his son
ʿAbd Allah — one record per statement about a person. No model.

The book is some 6,200 numbered statements in no order: verdicts on narrators,
names and kunyas, dates, who heard from whom, and among them hadiths, fiqh and
flaws of chains that are about nobody. The number cuts the statement; nothing
in the file says whom it is about. This script finds that out:

  1. the frame is stepped over: "حدثني أبي قال حدثنا وكيع قال …", "سمعت أبي
     يقول …", "وجدت في كتاب أبي بخط يده …";
  2. what follows must have one of the forms in which the book speaks about a
     person: a question ("سألته عن X فقال"), a name and a predicate ("X ثقة",
     "X اسمه …", "X لم يسمع من …"), a verb and a name ("مات X", "كان X …",
     "لم يسمع X من", "رأيت X"), "وذكر X فقال", "X وكان …", "… يعني X", or a
     chain that stops at the name it wants to explain ("عن عياش بن عمرو يعني
     العامري");
  3. the name is read word by word with a list of names, nisbas and kunyas
     learned from the other split works.

A number holding several statements ("… سألت أبي عن …") is cut at each opening;
a list of kunyas ("رجاء بن حيوة أبو المقدام ونوف البكالي أبو يزيد …") gives one
record to each person in it. Where a statement compares two people the record
is for the first. The name is as the book writes it, except: "أبي/أبا" and "بن"
opening a name become "أبو" and "ابن", an accusative alif goes, "يعني" is left
out. The text is the book's own words, untouched.

Left out: statements in none of these forms (hadith, fiqh, flaws of a chain,
"لم يسمعه هشيم من مغيرة", which is about one hadith and not the man, practices and
sayings), people without a name ("شيخ"), and the copyists' notes between parts.
The page marks of this file are empty (PageV00P000) but for a few that no
record falls under: "page" is null, and the id is made of the book's number.

The text is third-party (OpenITI, CC BY-NC-SA 4.0) and stays outside git.

Usage:
    python -X utf8 tools/rijal/books/ahmad_cilal.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parse_tahdhib_kamal import BIRTH_RE, DEATH_RE, clean, dated  # noqa: E402
from split_works import D, NAZIL, SRC, digits  # noqa: E402

WORK = "ahmad_cilal"
FILE = "0241IbnHanbal.CilalWaMacrifa.*"
OUT = D / "works" / f"{WORK}.jsonl"
LEARN = ["kashif", "tahdhib", "jarh", "kabir", "ibnhibban_thiqat", "mizan", "baghdad", "ibnsaad"]
VOL = {"الأول": 1, "الثاني": 1, "الثالث": 2, "الرابع": 2, "الخامس": 2, "السادس": 3, "السابع": 3, "الثامن": 3}

W = lambda s: set(s.split())  # noqa: E731
KUNYA = W("أبو أبي أبا أأبي ابو ابي ابا")
# People known by one word.
KNOWN = W("الأعمش الزهري الثوري الأوزاعي الشعبي المسعودي السدي الحسن القواريري الحجاج الحكم الدراوردي الحماني الواقدي البكائي "
          "الجريري الشيباني الفريابي الأشجعي المقبري النخعي الحميدي العمري الكلبي الحارث الضحاك القاسم الأسود الربيع الوليد "
          "الأشعث الأحنف العوام المغيرة النعمان الهيثم الفضل الفضيل المعتمر المختار النضر المسيب العلاء المعلى الشافعي الأشيب "
          "المحاربي الأبح الأفريقي الإفريقي الأنصاري الطفاوي الأسلمي المنهال المقدام البراء العباس الزبير الأجلح الأغر الأعرج "
          "الوصافي الحوطي النفيلي الليث التيمي الشاذكوني الجعفي الزنجي الأصمعي")
# Words that are names somewhere but mostly plain words here.
NOT_NAME = W("في من عن على إلى الى قال كان ثقة شيخ رجل ليس لم ما لا هو هي هذا هؤلاء حديث أحاديث أصحاب ذكر سمع سمعت روى يروي حدث ثم أو أن إن إنه أنه "
             "صالح_ له لها به فيه منه عنه قد كل بعض غير أهل كتاب باب يوم سنة أول آخر عند بعد قبل مع بين رأى رأيت كنا كنت كانت مثل نحو حين إذا إذ "
             "ولد مات قتل أخبرنا حدثنا حدثني أخبرني قلت قيل يقول يقال يحدث فقال وقال اسمه كنيته يعني يريد أي بل حتى رسول النبي نبي الله رب أمير "
             "عم خال جد أخ أخو أخي ابنة بنت امرأة مولى مولي صاحب والد كوفي بصري مكي مديني مدني شامي مصري واسطي بغدادي خراساني حمصي ضعيف صدوق "
             "صدق عدل خير شر حي ميت رضي عليه عنهما أبيه أبوه أبي أبو أبا أمه جده أخيه عمه نعم أسمع أخطأ ذاك ذلك تلك أنا أنت نحن هم مرة أخرى يا ويقال "
             "مقدم جدي غريب ابنه كاتب كتب كتاب عرض سماع قراءة إسناد مرسل منكر مرفوع موقوف قوم ناس رجال مشايخ شيء بشيء شيئا حسن_ عشر عشرة مائة ألف ستة سبعة أربعة خمسة ثلاثة")
# Of these, the given names: after another name they open a new one.
GIVEN = W("الحسن الحجاج الحكم الحارث الضحاك القاسم الربيع الوليد الأشعث العوام المغيرة النعمان الهيثم الفضل الفضيل المعتمر المختار النضر "
          "المسيب العلاء المعلى المنهال المقدام البراء العباس الزبير الليث")
NUMBER = re.compile(r"(?:إحدى|اثنتي|اثنتين|ثنتين|ثلاث|أربع|خمس|ست|سبع|ثمان|ثماني|تسع|عشر|بضع|نيف|مائة|كم|(?:عشر|ثلاث|أربع|خمس|ست|سبع|ثمان|تسع)ين)$")
STOP_AL = W("القضاء البصريون الكوفيون المدنيون المشاهد الذي التي الذين الناس الحديث الأحاديث الله الرجل المرأة الشيخ الكتاب الإسناد الآن اليوم الصواب الصحيح الخطأ المسجد الجمعة العلم السنة الصلاة "
            "الكوفة البصرة المدينة مكة الشام اليمن بغداد القاضي_ الثقات الثقة النبي الأول الآخر الأولى المسألة القرآن الوضوء الطلاق الجمل الخطاب_ القدر الإرجاء "
            "الصائم القصار النبيذ الغناء العبد الأمير السلطان الناسخ المسح التفسير المناسك الحج العصر الظهر الفجر المغرب الدنيا الجنة النار الموت الإيمان الإسلام "
            "السلام الرحمن الرحيم المسلمين الكوفيين البصريين المدنيين النساء الرجال الأشياء الشيء الليل النهار البيت السوق")

SAY = W("قال يقول يذكر فقال وقال قلا ال قالا يقولان")
TELL = W("حدثني حدثنا حدثناه حدثنيه حدثت حدثنيها حدثناها أخبرنا أخبرني أخبرناه أنبأنا أنبأني سمعت سمعنا سمع حدثهم حدثه أخبره أخبرهم ثنا نا أنا دثنا عن")

KUFI = W("كوفي بصري مكي مديني مدني شامي مصري واسطي بغدادي خراساني حمصي يماني يمامي حراني دمشقي حجازي جزري مروزي رازي طائفي أيلي "
         "بصرى كوفى مدنى تيمي هذلي أنصاري قرشي ضبي أسدي سلمي همداني تميمي فزاري خزاعي عنبري عبدي")
VERDICT = W("ثقة ضعيف صدوق صالح متروك كذاب كذابا مجهول مضطرب مقارب ثبت ثبتا حافظ منكر مرجئ مرجىء قدري رافضي شيعي شيخ رجل ضعفه يضع حسن معروف مشهور مأمون "
            "ضعفوه وثقه يضعف متقارب مستقيم وهو مرجئا قدريا")
BETTER = W("أثبت أوثق أحب أحفظ أكبر أصغر أعلم أفقه أصح خير أقدم أكثر أقوى أضعف أسن أقل أروى أصلح أحسن أعجب أشد أعلى فوق أتقن أفضل أرفع أرضى أثبتهم أوثقهم دون أمثل أبصر أبطن أيقظ أكيس أشبه أسند")
PRED = VERDICT | BETTER | W(
    "يكنى يكني ويكنى كنيته وكنيته اسمه واسمه لقبه يلقب نسبه ليس لم لا ما كان كانت وكان روى يروي يروى روي وروى حدث يحدث سمع أدرك لقي رأى مات توفي قتل ولد مولده "
    "هو هذا رجل من قد أخو أخوه عم خال جد ابنه أبوه حديثه أحاديثه كأنه رحمه أعرفه سماعه ثقتان ترك تركه اختلط تغير أحد إنما ولي حدثنا_ له كتبت قدم سكن نزل الذي تركت تركنا تركوا "
    "يخطئ يخطىء كثير قليل بخ وثقته يقال ويقال يعد ينقص يخالف ينكر يخطئ يضعف يدلس يحفظ يصحف يتشيع يغلط أصله جده جدته قتله مولى مولي صاحب نا_ جائز أيضا فقال_ أسلم شهد خرج في لين ولم وليس بن_")
STRONG = VERDICT - {"وهو", "شيخ", "حسن", "صالح", "رجل", "معروف", "حافظ"} | W("اسمه كنيته يكنى")

VERB1 = W("كان وكان كانت مات ومات توفي وتوفي ولد وولد قتل استشهد أدرك وأدرك سمع وسمع حج قدم وقدم ولي اختلط عاش بلغ اسم واسم كنية وكنية لقيت ولقيت رأيت ورأيت أدركت "
          "جلس لزمنا لزمت هو هذا ليس وليس رحم خرج تغير كبر عمي ذهب ضعف ترك تركوا حبس ضرب ذكروا ذكر_ أسلم شهد جالست وجالست سئل_ ولقي لقي ليته أثنى")
VERB2 = [s.split() for s in (
    "لم يسمع|ولم يسمع|لم يلق|ولم يلق|لم يدرك|لم يرو|لم يكن|ولم يكن|لم ير|لم يحدث|لم يشهد|ما كان|وما كان|ما سمع|قد سمع|قد أدرك|قد رأى|قد كان|لم ألق|لم أر مثل|"
    "قد رأيت|ما رأيت مثل|ما رأيت أحدا مثل|ما رأينا مثل|كان اسم|كانت كنية|كان كنية|رحم الله|رحمة الله على|كتبت عن|كتبنا عن|كتبت من|لم أكتب عن|أول من لقيت|بلغني أن|بلغني عن|"
    "إنما هو|إنما كان|ذكروا عند|ذكرنا عند يحيى بن سعيد|ذكرت ليحيى بن سعيد|ذكر عند يحيى بن سعيد|ذكر عند|ذكر له|ذكرت له|ذكر أبي|يذكر أن|ذكر أن|أخبرت أن|زعم أن|زعموا أن|أن|إن|كان يقال ل|لا يكتب حديث|"
    "كان عند|كنا عند|لا يعجبني|لا يعجبني حديث|كان أصحاب|ترك حديث|تركنا حديث|تركت حديث|حدثنا عن|كان يضعف|يضعف|يوثق|ما حال|كيف حديث|كيف|ما اسم|إيش اسم|أيش اسم|ما تقول في|فما تقول في|"
    "سمعت من|سمعنا من|كان في|أحاديث|حديث|جاءنا|جاء|رأينا|كنت أجالس|جالسنا|جالست|أتيت|أتينا|دخلت على|قرأ|قلت من|من").split("|")]
VERB2.sort(key=len, reverse=True)
SKIP2 = {("كان", "عند"), ("كنا", "عند"), ("قرأ",), ("أتيت",), ("أتينا",), ("جاءنا",), ("جاء",), ("حدثنا", "عن"), ("دخلت", "على"), ("كان", "أصحاب"),
         ("بلغني", "عن"), ("ذكر", "عند"), ("ذكروا", "عند"), ("كتبت", "من"), ("كان", "يقال", "ل"), ("من",)}
# "كان X يقول …": a saying or a practice, not a statement about the man.
HABIT = W("يقول قال قالت يقولان يقرأ يقرؤها يقرئ يكره يفتي يصلي يأمر إذا_ يقنت يصوم يرفع يسجد يمسح يتوضأ يوتر يكبر يسلم يطوف يغتسل يقصر فقال وقال صلى عن "
          "يخلل يتربع يتربعان يصحح فأتاه فسأله يستحب ينهى يضحي يعتكف يجمع يخضب_ أن يجهر يستحبون يجعل يجعلان يجيز يجيزان يحيز يورث")


JOINED = re.compile(r"[وف](?:كان|كانت|قال|قد|هو|هي|ليس|لم|حدث\S*|روى|سمع\S*|ما|لا|أنا|قلت|بن|ابن|أبو|أبي|سأل\S*|ذكر\S*|عن|في|من|أما|إنما|هذا|مات|له|جدي|عمي|أمي)$")


WOMEN = W("عائشة صفية معاذة فاطمة حفصة زينب خديجة ميمونة سودة عمرة كريمة شميسة أميمة سلمى خولة")


class Reader:
    """Reads a name from a list of words."""

    def __init__(self) -> None:
        first: Counter = Counter()
        after: Counter = Counter()
        nisba: Counter = Counter()
        for w in LEARN:
            for line in (D / "works" / f"{w}.jsonl").open(encoding="utf-8"):
                t = re.sub(r"[^ء-ي ]", " ", json.loads(line)["name"]).split()
                if not t:
                    continue
                first[t[0]] += 1
                for a, b in zip(t, t[1:]):
                    if a in ("بن", "ابن"):
                        after[b] += 1
                    if b.startswith("ال"):
                        nisba[b] += 1
        self.ism = {w for w, k in first.items() if (k >= 3 or (k >= 1 and after[w] >= 2)) and len(w) > 2} - NOT_NAME - KUNYA - {"عبد", "عبيد_"}
        self.ism = {w for w in self.ism if not w.startswith("ال")}
        self.rare = {w for w in set(first) | set(after) if len(w) > 2} - NOT_NAME - KUNYA
        self.nisba = {w for w, k in nisba.items() if k >= 2} - STOP_AL

    def plain(self, w: str) -> str:
        """"سعيدا" -> "سعيد"."""
        if w.endswith("ا") and w not in self.ism and w[:-1] in self.ism:
            return w[:-1]
        return w

    def is_nisba(self, w: str) -> bool:
        return w.startswith("ال") and w not in STOP_AL and (w in self.nisba or bool(re.search(r"[يى]$", w)))

    def one(self, t: list[str], i: int) -> int:
        """Length of what may follow بن or أبو: a name of one or two words."""
        if i >= len(t) or JOINED.match(t[i]) or NUMBER.match(t[i]):
            return 0
        if t[i] in KUNYA or t[i] in ("أم", "ام"):
            n = self.one(t, i + 1) if i + 1 < len(t) and t[i + 1] not in KUNYA else 0
            return 1 + n if n else 0
        if t[i] in ("عبد", "عبيد", "عبدالله") and i + 1 < len(t) and (t[i + 1].startswith("ال") or t[i + 1] in ("لله", "ربه", "رب", "مناف", "شمس", "خير", "يزيد", "عمرو", "قيس", "ياليل", "يغوث", "كلال", "نهم", "مناة", "يا")):
            return 3 if t[i + 1] in ("رب", "يا") else 2
        if t[i] in ("سعد", "تيم", "زيد", "وهب", "هبة") and i + 1 < len(t) and t[i + 1] in ("الله", "اللات", "مناة"):
            return 2
        if t[i] in ("ذي", "ذو") and i + 1 < len(t):
            return 2
        if t[i] in NOT_NAME - {"حي", "ميت", "عدل", "خير", "شيخ", "عشر", "حديث_", "أبيه", "صدقة", "أبي", "باب", "مرة"} or t[i] in SAY | TELL:
            return 0
        return 1

    def take(self, t: list[str], i: int, alone: bool = False) -> tuple[str, int, dict] | None:
        """The name that starts at t[i]: (name, next word, what it holds). With
        `alone`, a nisba by itself will do ("سئل عن الطرائفي")."""
        n = len(t)
        if i >= n:
            return None
        s, info = i, {"kunya": False, "bin": False, "nisba": False, "ism": False, "lead": ""}
        w = self.plain(t[i])
        parts: list[str] = []
        if t[i] == "أبي" and t[i + 1: i + 2] == ["بن"] and self.one(t, i + 2):
            parts, i, info["lead"] = ["أبي"], i + 1, "ism"  # Ubayy
        elif t[i] in KUNYA or t[i] in ("أم", "ام"):
            k = self.one(t, i + 1) if t[i + 1: i + 2] and t[i + 1] not in KUNYA else 0
            if not k:
                return None
            parts = [("أبو" if t[i] in KUNYA else "أم")] + t[i + 1: i + 1 + k]
            i += 1 + k
            info["lead"] = "kunya"
        elif t[i] in ("بن", "ابن"):
            k = self.one(t, i + 1)
            if not k:
                return None
            parts = ["ابن"] + t[i + 1: i + 1 + k]
            i += 1 + k
            info["lead"] = "ibn"
        elif t[i] in ("عبد", "عبيد") and self.one(t, i) >= 2:
            k = self.one(t, i)
            parts, i = t[i: i + k], i + k
            info["lead"] = "ism"
        elif w in self.ism or t[i] in KNOWN or alone and re.fullmatch(r"ال[ء-ي]{3,}ي", w) and w not in STOP_AL or (w in self.rare and not w.startswith("ال") and i + 1 < n and (t[i + 1] == "بن" or self.is_nisba(t[i + 1]))) \
                or (len(w) > 2 and w not in NOT_NAME | SAY | TELL | PRED and re.fullmatch(r"[ء-ي]+", w) and i + 2 < n and t[i + 1] == "بن" and self.one(t, i + 2)
                    and not re.match(r"(?:و|ف|ل|ك|ب)?(?:قال|سمع|حديث|كتاب|روى|رأى|حدث)|[وفلبك]", w)):
            if self.one(t, i) == 2:
                parts, i = t[i: i + 2], i + 2
            else:
                parts, i = [w], i + 1
            info["lead"] = "known" if parts[0].startswith("ال") else "ism"
        else:
            return None
        while i < n:
            w, nx = t[i], t[i + 1] if i + 1 < n else ""
            if w == "يعني" and nx in ("أبا", "أبو") and info["lead"] == "ism" and info["bin"] and not info["kunya"] and self.one(t, i + 2):
                i += 1  # "حفص بن سليمان يعني أبا عمر القارىء"
                continue
            if w == "يعني" and (nx in ("بن", "ابن") or self.is_nisba(nx) or nx in KNOWN) and info["lead"]:
                if nx in ("بن", "ابن") and not self.one(t, i + 2):
                    break
                i += 1
                continue
            if w in ("بن", "ابن", "بنت", "ابنة"):
                k = self.one(t, i + 1)
                if not k:
                    break
                parts += [w.replace("ابن", "بن")] + t[i + 1: i + 1 + k]
                i += 1 + k
                info["bin"] = True
            elif w in KUNYA:
                k = self.one(t, i + 1)
                if not k or info["kunya"]:
                    break
                parts += ["أبو"] + t[i + 1: i + 1 + k]
                i += 1 + k
                info["kunya"] = True
            elif (self.is_nisba(w) or w in KNOWN and info["lead"] != "known") and w not in GIVEN and w not in parts[:1]:
                parts.append(w)
                i += 1
                info["nisba"] = True
            elif w in ("مولى", "مولي") and nx and not nx.startswith("ل"):
                j = i + 1
                if t[j] in ("بني", "آل", "بنى") and j + 1 < n:
                    k = 2
                else:
                    r = self.take(t, j) if t[j] not in ("مولى", "مولي") else None
                    k = r[1] - j if r else (1 if nx.startswith("ال") else 0)
                if not k:
                    break
                parts += t[i: j + k]
                i = j + k
                info["nisba"] = True
            elif info["lead"] in ("kunya", "known", "ibn") and not info["bin"] and not info["ism"] and w in self.ism | {"عبد", "عبيد"} \
                    and (k := self.one(t, i)) and t[i + k: i + k + 1] and (t[i + k] == "بن" or self.is_nisba(t[i + k])):
                parts += t[i: i + k]  # "أبو الطفيل عامر بن واثلة"
                i += k
                info["ism"] = True
            elif w == "صاحب" and nx.startswith("ال"):
                parts += [w, nx]
                i += 2
                info["nisba"] = True
            else:
                break
        info["words"] = i - s
        return " ".join(parts), i, info


R: Reader


def full(info: dict) -> bool:
    """More than one bare word."""
    return info["bin"] or info["nisba"] or info["kunya"] or info["lead"] in ("kunya", "ibn")


def names_man(t: list[str], i: int) -> bool:
    """A man's name stands at t[i], and not an adjective ("وكان صالحا")."""
    return i < len(t) and (t[i] in R.ism | KNOWN | {"ابن", "بن"} and t[i] not in PRED | {"سيد"}) and R.take(t, i) is not None


def habit(t: list[str], j: int) -> bool:
    """From t[j] on a practice or a hadith is told, not the man."""
    if t[j: j + 1] and t[j] in ("لا", "ربما") and t[j + 1: j + 2]:
        j += 1
    if j >= len(t):
        return False
    if t[j] in HABIT or t[j: j + 2] in (["ينكر", "حديث"], ["يرى", "بأسا"]):
        return True
    if t[j: j + 2] == ["يحدث", "عن"] and (r := R.take(t, j + 2)):
        return t[r[1]: r[1] + 1] == ["عن"]  # a chain follows
    return False


def said(t: list[str], i: int) -> int:
    return i + 1 if i < len(t) and t[i] in SAY | {"قالت"} else i


def step(t: list[str], i: int) -> tuple[int, tuple | None]:
    """Over one link of the frame. Returns the new place, and the name the
    chain stopped at when nothing follows it."""
    n = len(t)
    if i >= n:
        return i, None
    w = re.sub(r"^و(?=حدث|سمعت|قال|قرأ|وجد|أخبر)", "", t[i])
    if t[i] == "أبي" and i and t[i - 1] in SAY and t[i - 2: i - 1] != ["أبي"]:
        return i + 1, None
    if t[i: i + 2] == ["وجدت", "في"] or w == "وجدت":
        m = i + 2
        while m < n and t[m] in ("كتاب", "أبي", "بخط", "يده", "كتابه", "في"):
            m += 1
        return said(t, m), None
    if w == "كتب" and t[i + 1: i + 2] == ["إلي"]:
        r = R.take(t, i + 2)
        j = r[1] if r else i + 2
        if t[j: j + 2] == ["يذكر", "أن"]:
            return j, None
        return (said(t, j), None) if r else (i, None)
    if w == "قرأت" and t[i + 1: i + 3] == ["على", "أبي"]:
        return chain(t, i + 3, i)
    if w == "سمعته" and i + 1 < n:
        return (i + 2 if t[i + 1] in SAY else i + 1), None
    if w in TELL and w != "عن":
        if t[i + 1: i + 2] == ["أبي"] and not (w in ("سمعت", "حدثنا") and False):
            j = i + 2
            if j < n and t[j] in SAY:
                return said(t, j), None
            if j < n and t[j] == "رحمه" and "قال" in t[j: j + 4]:
                return said(t, t.index("قال", j)), None
            if j < n and t[j] in ("عن", "أن"):
                return chain(t, j + 1, i) if t[j] == "عن" else (j, None)
            return j, None
        if t[i + 1: i + 2] == ["عبد"] and t[i + 2: i + 4] == ["الله", "قال"]:
            return said(t, i + 3), None
        return chain(t, i + 1, i)
    if w in SAY:
        j = said(t, i)
        if j < n and t[j] == "أبي":
            return j + 1, None
        if t[j: j + 2] == ["أبو", "عبد"] and t[j + 2: j + 3] in (["الرحمن"], ["الله"]) and (j + 3 >= n or t[j + 3] != "بن"):
            return said(t, j + 3), None
        if t[j: j + 1] == ["لي"]:
            j += 1
        r = R.take(t, j)
        if r and r[1] < n:
            if r[2]["kunya"] and r[2]["lead"] in ("ism", "known") and j + 1 < n and t[j + 1] in ("أبو", "ابو"):
                return j + 1, None  # "قال سفيان أبو يعفور اسمه": speaker, then subject
            return r[1], None
        return j, None
    return i, None


def chain(t: list[str], i: int, back: int) -> tuple[int, tuple | None]:
    """حدثنا X عن Y وZ قال …"""
    n, last = len(t), None
    for _ in range(14):
        r = R.take(t, i)
        if not r:
            return back, None
        last, i = r, r[1]
        if i >= n:
            return n, last
        if t[i] == "عن":
            i += 1
        elif t[i] in SAY:
            return said(t, i), None
        elif t[i] in TELL:
            return i, None
        elif t[i].startswith("و") and R.take([t[i][1:]] + t[i + 1:], 0) and len(t[i]) > 3:
            t = t[:i] + [t[i][1:]] + t[i + 1:]
        elif t[i] in ("أن", "أنه"):
            return i, None
        else:
            return i, last  # the word after the name decides: "وكان", "ثقة"
    return back, None


NAMED = "سألت سألته سئل وسألت وسألته وسئل سألنا سألتهما".split()


def question(t: list[str], i: int) -> tuple[str, str] | None:
    """سألت أبي عن X فقال …"""
    n = len(t)
    if t[i] not in NAMED:
        return None
    j = i + 1
    if j < n and t[j] == "أبي":
        j += 1
    elif j < n and t[j] != "عن":
        r = R.take(t, j)
        if not r:
            return None
        j = r[1]
    while j < n and t[j] in ("وأنا", "أسمع", "شاهد", "وهو", "يسمع", "حاضر", "عنده", "مرة"):
        j += 1
    if j >= n:
        return None
    if t[j] in ("هل", "أين", "سماك") or t[j] not in ("عن", "قلت", "فقلت") and R.take(t, j):
        return asked(t, j + (t[j] in ("هل", "أين")))
    if t[j] in ("عن", "قلت", "فقلت"):
        by = t[j]
        j += 1
        while j < n and t[j] in ("له", "اسم", "كنية", "سماع", "هؤلاء", "لأبي", "حال", "ابنه"):
            j += 1
        if by != "عن":
            return asked(t, j)
        r = R.take(t, j, True)
        if not r:
            return None
        k = r[1]
        nx = t[k] if k < n else ""
        if nx in ("عن",) or nx in TELL - {"سمع"}:
            return who(t, k)
        if t[k + 1: k + 2] and t[k + 1] in ("فقال", "قال") and re.fullmatch("[ء-ي]{4,}", nx) and not re.match("[ويف]|ال", nx) and nx not in PRED | NOT_NAME | SAY | {"شيئا"}:
            return r[0] + " " + nx, "question"  # a by-name: "أبي هشام دلويه فقال"
        return r[0], "question"
    return None


def who(t: list[str], i: int) -> tuple[str, str] | None:
    """The man asked about at the end of a chain: "بن المبارك عن يعقوب بن
    القعقاع فقال خراساني ثقة", "… قلت من يزيد بن عمران هذا"."""
    k = i
    while k < len(t) and t[k] == "عن" and (r := R.take(t, k + 1)):
        k = r[1]
        if t[k: k + 1] and t[k] in ("فقال", "قال") and k + 1 < len(t) and (t[k + 1] in VERDICT - {"حسن", "وهو", "شيخ"} | KUFI | W("ليس اسمه هو روى") or t[k + 1: k + 3] in (["لا", "أعرفه"], ["ما", "أعرفه"], ["لا", "أدري"], ["ليس", "به"])):
            return r[0], "who"
    for j in range(i, len(t) - 2):
        if t[j] == "اسم" and t[j - 1] in ("ما", "إيش", "أيش") and (r := R.take(t, j + 1)):
            return r[0], "who"
        if t[j - 1] in ("قلت", "فقلت", "له"):
            if t[j] in ("من", "اسم", "عن"):
                r = R.take(t, j + 1)
                if r and full(r[2]):
                    return r[0], "who"
        if t[j] == "من" and t[j - 1] not in ("هو", "ليس") and (r := R.take(t, j + 1)) and full(r[2]) and r[1] < len(t) and t[r[1]] in ("هذا", "هو"):
            return r[0], "who"
    return None


def asked(t: list[str], j: int) -> tuple[str, str] | None:
    """What follows "قلت لأبي"."""
    n = len(t)
    if j >= n:
        return None
    if t[j].startswith("ف") and len(t[j]) > 3 and R.take([t[j][1:]] + t[j + 1:], 0) and t[j] not in R.ism:
        t = t[:j] + [t[j][1:]] + t[j + 1:]
    r = R.take(t, j)
    if r:
        nx = t[r[1]] if r[1] < n else ""
        if nx.startswith("و") and (q := R.take([nx[1:]] + t[r[1] + 1:], 0)) and t[r[1] + q[1]: r[1] + q[1] + 1] == ["عن"]:
            return who(t, r[1] + q[1])  # "حصين والسدي عن أبي مالك ما اسم أبي مالك"
        if nx == "عن" or nx in TELL - {"سمع"} or nx in SAY and "عن" in t[r[1]: r[1] + 6]:
            return who(t, r[1])
        if nx in HABIT - {"فقال", "قال"} or nx in SAY and t[r[1] + 1: r[1] + 2] and t[r[1] + 1] in TELL - {"سمع"}:
            return None  # "قلت لأبي وكيع قال حدثنا أبو يونس": he only tells it
        return r[0], "question"
    w = t[j]
    if w in ("سمع", "أسمع", "يسمع", "لقي", "أدرك", "رأى", "كان", "أكان", "مات"):
        r = R.take(t, j + 1)
        if r and not (r[1] < n and t[r[1]] in HABIT):
            return r[0], "question"
    if w in ("كيف", "ما", "من", "إيش", "أيش", "تعرف", "رأيت", "كتبت", "أليس", "إن", "هو"):
        for k in (1, 2, 3):
            if t[j + k - 1: j + k] and t[j + k - 1] in W("كيف ما من إيش أيش اسم في تقول حال هو تعرف رأيت كتبت عن سماع حديث كنية كان إن أليس"):
                r = R.take(t, j + k)
                if r and full(r[2]) and not (r[1] < n and t[r[1]] in TELL | HABIT):
                    return r[0], "question"
            else:
                break
    return who(t, j)


def target(t: list[str], j: int) -> tuple[str, str] | None:
    """"كان بن مهدي ترك حديث أبي اليقظان": it is about the one who was left."""
    for v in (["لا", "يحدث", "عن"], ["لم", "يحدث", "عن"], ["ترك", "حديث"], ["ترك"], ["يضعف"], ["ضعف"], ["يوثق"], ["يكذب"], ["يفضل"], ["يثني", "على"],
              ["يحمل", "على"], ["يضعف", "حديث"], ["لا", "يرضى"], ["لا", "يحدثنا", "عن"], ["يتكلم", "في"], ["يذم"]):
        if t[j: j + len(v)] == v and (r := R.take(t, j + len(v), True)) and not (t[r[1]: r[1] + 1] and t[r[1]] in TELL and v[-1:] != ["حديث"]):
            return r[0], "verb"
    for v in (["إذا", "وقف", "على", "حديث"], ["إذا", "أتى", "على", "حديث"], ["إذا", "أتى", "على"], ["إذا", "ذكر", "عنده"], ["إذا", "ذكر"]):
        if t[j: j + len(v)] == v and (r := R.take(t, j + len(v), True)) and t[r[1]: r[1] + 1] and (t[r[1]] in SAY or v[1] == "وقف"):
            return r[0], "verb"  # "كان وكيع إذا أتى على الحسن بن دينار قال أجز"
    return None


def core(t: list[str], i: int) -> tuple[str, str] | None:
    """Whom does the statement that starts at t[i] speak about?"""
    n = len(t)
    if i >= n:
        return None
    if t[i] == "أبي" and i and t[i - 1] in SAY and t[i - 2: i - 1] != ["أبي"]:
        return None  # "قال أبي": the father, not a kunya
    if q := question(t, i):
        return q
    if t[i] in NAMED:
        return None
    if t[i] in ("قلت", "وقلت", "قيل", "وقيل") and i + 1 < n and i <= 4:
        j = i + 1
        if t[j] in ("له", "لأبي", "لأبى", "لأي"):
            j += 1
        elif t[i] == "قلت" and (r := R.take(t, j)) and r[1] < n and t[r[1]] in STRONG and full(r[2]):
            return r[0], "question"
        elif t[j].startswith("ل") and t[j][1:] in R.ism:
            r = R.take([t[j][1:]] + t[j + 1:], 0)
            if t[j] != "ليحيى":
                return None
            j += 1
            if t[j: j + 2] in (["بن", "معين"], ["بن", "سعيد"]):
                j += 2
        else:
            return None
        return asked(t, j)
    if t[i] in ("وذكر", "ذكر", "وذكرت", "ذكرت", "وذكروا", "وذكرنا", "ذكرنا"):
        j = i + 1
        while j < n and t[j] in ("له", "عنده", "لأبي", "لأبى", "أبي", "ليحيى", "يوما"):
            j += 1
        if t[j: j + 1] == ["عند"]:  # "ذكرنا عند يحيى بن سعيد عقيل بن خالد"
            r = R.take(t, j + 1)
            j = r[1] if r else n
        elif t[j - 1] in ("لأبي", "لأبى") and (r := R.take(t, j)) and R.take(t, r[1]):
            j = r[1]  # "ذكرت لأبي معاوية عبيد بن نضيلة"
        r = R.take(t, j, True)
        if r and t[i] in ("ذكر", "وذكر") and (q := R.take(t, r[1])):
            r = q  # "ذكر شعبة داود بن فراهيج فقصبه"
        if r and (r[1] >= n or t[r[1]] not in {"الفطر", "زيارة"} | TELL | HABIT - {"فقال", "قال", "وقال"}):
            return r[0], "mention"
        return None
    r = R.take(t, i, i + 1 < n and t[i + 1] in STRONG)
    if not r and t[i].startswith("و") and len(t[i]) > 3:
        t = t[:i] + [t[i][1:]] + t[i + 1:]
        r = R.take(t, i)
    if r:
        name, j, info = r
        nx = t[j] if j < n else ""
        if i == 0 and nx in ("قال", "فقال") and full(info) and t[j + 1: j + 2] and t[j + 1] not in TELL - {"نا"}:
            return name, "question"  # a page of names, each with his answer
        if i > 3 and t[i - 1] == "قال" and set(name.split()) - {"أبو", "ابن", "بن", "أم"} <= set(t[:i - 1]) and "عن" not in t[max(0, i - 4): i - 1][-1:]:
            return None  # one of the chain is speaking: "… قال سفيان لم أحفظ عنه"
        if i and t[i - 1] in SAY and nx == "لم" and t[j + 1: j + 2] and re.match("[نأ]", t[j + 1]) and t[j + 1] != "أعرفه":
            return None  # "قال الزهري لم نكن نقدر منه …": he is speaking
        if nx in ("كان", "وكان") and names_man(t, j + 1) and info["words"] < 5 or nx == "لم" and t[j + 1: j + 2] == ["يسمع"] and (q := R.take(t, j + 2)) and t[q[1]: q[1] + 1] == ["من"]:
            return core(t, j)  # "قال شعبة لم يسمع أبو بشر من حبيب"
        if nx in ("كان", "وكان") or nx in W("لا لم") | {"يضعف", "ضعف", "ترك", "يوثق", "يكذب", "يفضل"}:
            if o := target(t, j + (nx in ("كان", "وكان"))):
                return o
        if not nx:
            return (name, "name") if full(info) and info["words"] >= 3 else None
        if nx in HABIT or nx in TELL and nx != "سمع":
            return None
        if info["kunya"] and info["lead"] != "kunya" or nx in PRED or nx in KUFI or t[j: j + 2] in (["بن", "أخي"], ["بن", "أخت"], ["قلت", "كيف"], ["قلت", "هو"]):
            if nx in ("كان", "وكان") and habit(t, j + 1):
                return None
            if nx in ("في", "له", "من", "ما", "لا", "هذا") and not full(info):
                return None
            return name, "predicate"
        if info["lead"] in ("ism", "known") and full(info) and (q := R.take(t, j)) and q[0].split()[0] == name.split()[0]:
            return name, "predicate"  # "أيوب السختياني أيوب بن كيسان"
        if nx.startswith("و") and R.take([nx[1:]] + t[j + 1:], 0) and info["lead"]:
            q = R.take([nx[1:]] + t[j + 1:], 0)
            k = j + q[1]
            if k < n and (t[k] in (PRED - {"في", "له", "ما"} if full(info) else BETTER) or t[k] in W("ثقات ثقتان ضعفاء ضعيفان إخوة أخوان هؤلاء جميعا سواء")):
                return name, "predicate"
        return None
    for v in VERB2:
        if t[i: i + len(v)] == v:
            if tuple(v) in SKIP2:
                break
            r = R.take(t, i + len(v))
            if r and not (r[1] < n and (t[r[1]] in HABIT | {"رسول"} or t[r[1]] in TELL or t[r[1]] in ("كان", "كانت") and t[r[1] + 1: r[1] + 2] and t[r[1] + 1] in HABIT)):
                if v in (["أحاديث"], ["حديث"]) and not (r[1] < n and t[r[1]] in VERDICT | W("أحاديث مناكير")):
                    return None
                if v in (["أن"], ["إن"], ["ذكر", "أن"], ["يذكر", "أن"], ["أخبرت", "أن"], ["زعم", "أن"], ["بلغني", "أن"], ["زعموا", "أن"]):
                    nx = t[r[1]] if r[1] < n else ""
                    if not (nx in PRED or r[2]["kunya"] and r[2]["lead"] != "kunya"):
                        return None
                return r[0], "verb"
            break
    if t[i: i + 2] in (["ما", "رأيت"], ["ما", "رأينا"], ["لم", "أر"], ["ما", "كان"]) and t[i + 2: i + 3] and t[i + 2] in ("أحدا", "أحد", "بالكوفة", "بالبصرة", "رجلا", "قط"):
        for j in range(i + 3, min(i + 13, n - 1)):
            if t[j] == "من" and t[i + 3: j] and set(t[i + 3: j]) & BETTER and (r := R.take(t, j + 1)):
                return r[0], "verb"
    if t[i] in VERB1:
        r = R.take(t, i + 1)
        if t[i] in ("رأيت", "ورأيت") and t[i + 1: i + 2] == ["أبي"] and t[i + 2: i + 3] != ["بن"]:
            return None  # the father
        if r:
            nx = t[r[1]] if r[1] < n else ""
            if nx.startswith("و") and (q := R.take([nx[1:]] + t[r[1] + 1:], 0)) and (habit(t, r[1] + q[1]) or t[r[1] + q[1]: r[1] + q[1] + 1] == ["فجعل"]):
                return None  # "كان عمر وعبد الله يجعلان …"
            if o := target(t, r[1]):
                return o
            if t[i] in ("ترك", "تركوا") and (o := R.take(t, r[1], True)):
                return o[0], "verb"  # "ترك شعبة المنهال"
            if nx == "وذكر":
                return core(t, r[1])  # "سمع مسعرا وذكر جعفر بن عون فقال"
            if habit(t, r[1]) or nx in TELL or nx in ("رسول", "النبي") or r[0] == "أمي" or t[i: i + 2] == ["شهد", "بدرا"] or (t[i] in ("هو", "هذا", "ليس", "وليس", "ذهب", "خرج", "ترك", "تركوا", "ضرب") and not full(r[2])):
                return None
            if t[i] in ("رأيت", "ورأيت") and len(t) > i + 45:
                return None
            return r[0], "verb"
    return None


PRONOUN = re.compile(r"^(?:و?ما رأيت|و?ما رأينا|و?ما أدركنا|و?ما أدركت|لم أر|و?كان|و?ليس|رأيته|لقيته|مات|هو|ثقة|و?ما كان|ذاك|ذلك|لا أعلم|ما أعلم|كنا|أدركته|لم يكن|لم يسمع|سمع|حديثه|وكان)\b")


def loose(t: list[str], i: int) -> tuple[str, str] | None:
    """Where the statement does not open with its subject."""
    n = len(t)
    # "… يقال له حفص بن مجاهد وكان عالما"
    for j in range(n - 1):
        if t[j] == "وكان" and t[j + 1] not in HABIT | W("بن هذا ذلك أبي_ إذا يومئذ النبي رسول الناس آخر أول يقال اسمه لا_ لها ممن_ أحدهما أصحاب أهل لي ينكر عمر أبو قد أبوه في على عند بين مع"):
            for s in range(max(0, j - 9), j):
                if t[s] in KUNYA | {"بن", "ابن"} and s and (t[s - 1] in KUNYA | {"بن"} or R.take(t, s - 1) and R.take(t, s - 1)[1] > s):
                    continue
                r = R.take(t, s)
                if r and r[1] == j and full(r[2]) and s and (t[s - 1] in TELL | {"له"}) and (t[s - 1] != "عن" or j < 45):
                    return r[0], "was"
    if PRONOUN.match(" ".join(t[i:])):
        for j in range(i + 1, n):
            if t[j] == "يعني":
                r = R.take(t, j + 1)
                if t[j + 1: j + 2] == ["بن"] and R.plain(t[j - 1]) in R.ism:
                    continue
                if r and full(r[2]) and (r[1] >= n or t[r[1]] in {"قال"}) and j - i <= 22:
                    return r[0], "meant"
    # Ahmad's own word on a man of the chain: "… قال أبي الهيثم بن جميل ثقة"
    for j in range(1, n - 1):
        if t[j] == "أبي" and t[j - 1] in ("قال", "وقال", "فقال") or t[j] == "يقول" and "أبي" in t[max(0, j - 2): j]:
            r = R.take(t, j + 1)
            if r and r[1] < n and (t[r[1]] in STRONG or t[r[1]] == "ليس" or t[r[1]: r[1] + 2] == ["لم", "يسمع"]) and (full(r[2]) or r[2]["lead"] == "ism"):
                return r[0], "comment"
        if t[j] in ("لم", "ولم") and t[j + 1: j + 2] and t[j + 1] == "يسمع" and (r := R.take(t, j + 2)) and t[r[1]: r[1] + 1] == ["من"]:
            return r[0], "comment"
    return None


def whole(name: str, text: str) -> str:
    """One bare word, where the statement has just given the name in full:
    "سمعت هارون بن أبي إبراهيم … قال أبي هارون ثقة"."""
    if (m := re.search(r"قال أبي و?إنما هو (.+)$", text)) and (r := R.take(m.group(1).split(), 0)) and sorted(r[0].split()) == sorted(name.split()):
        return r[0]  # the names were turned round, and Ahmad puts them right
    if " " in name or name.startswith("ال") or name in ("علي", "عمر"):  # these two are the caliphs
        return name
    t = re.sub(r"[^ء-ي ]", " ", text).split()
    full_names = {r[0] for i in range(len(t) - 2) if t[i] in (name, name + "ا") and t[i - 1: i] not in (["بن"], ["ابن"], ["أبي"], ["أبو"], ["أبا"]) and t[i + 1] in ("بن", "يعني") and t[max(0, i - 2): i] != ["ليس", "هو"]
                  and (r := R.take(t, i)) and r[2]["bin"]}
    return full_names.pop() if len(full_names) == 1 else name


def subject(text: str) -> tuple[str, str] | None:
    t = re.sub(r"[^ء-ي ]", " ", text).split()
    i, stopped = 0, None
    for _ in range(12):
        if hit := (core(t, i) if stopped is None else None):
            # "قال أبي ..." is the frame even where "أبي X" could be a kunya
            return hit
        j, stopped = step(t, i)
        if stopped:
            nx = t[j] if j < len(t) else ""
            name, _, info = stopped
            if not nx:
                told = info["kunya"] or info["nisba"] or info["ism"]  # it says more than a chain needs
                return (name, "chain end") if told and info["words"] >= 3 and "أحمد بن حنبل" not in name else None
            if nx in W("مات قتل ولد توفي كان لم أدرك مات استشهد يضعف يفضل") and (hit := core(t, j) or target(t, j)):
                return hit
            if nx in ("وكان", "كان") and names_man(t, j + 1):
                return core(t, j)
            if nx in ("وكان", "كان") and (habit(t, j + 1) or t[j + 1: j + 2] == ["في"]) or t[j: j + 2] == ["ليس", "عند"]:
                return None
            if nx in STRONG | KUFI | {"ليس", "وأثنى"} or nx in ("وكان", "كان") and t[j + 1: j + 2] and t[j + 1] not in HABIT | {"أبو", "إذا", "النبي", "رسول"}:
                return (name, "in chain") if full(info) or info["lead"] in ("ism", "known") else None
            break
        if j <= i:
            break
        i = j
    return loose(t, i)


def kunya_list(text: str) -> list[tuple[str, str]]:
    """"رجاء بن حيوة أبو المقدام ونوف البكالي أبو يزيد …": each person with
    his own stretch of the text; empty when the statement is no such list."""
    raw = text.split(" ")
    t = [re.sub(r"[^ء-ي]", "", w) or "،" for w in raw]
    i = 0
    for _ in range(8):
        r = R.take(t, i)
        if r and r[2]["kunya"] and r[2]["lead"] in ("ism", "known"):
            break
        j, stopped = step(t, i)
        if stopped or j <= i:
            break
        i = j
    if t[i] in ("أن", "إن"):
        i += 1
    cuts: list[tuple[str, int]] = []
    s = i
    while s < len(t):
        q = t[:]
        if cuts:
            if t[s].startswith("و") and len(t[s]) > 3 and t[s] not in R.ism:
                q[s] = t[s][1:]
        r = R.take(q, s)
        if not r:
            break
        name, k, info = r
        ok = info["kunya"] and info["lead"] in ("ism", "known") or bool(cuts) and info["lead"] == "kunya" and info["ism"]
        if not ok and k + 1 < len(t) and t[k] in ("يكنى", "كنيته", "ويكنى", "اسمه") and (z := R.take(q, k + 1)):
            ok, k = True, z[1]
        if not ok:
            break
        cuts.append((name, s))
        while k < len(t) and t[k] in ("أيضا", "كنيته", "أيضا"):
            k += 1
        s = k
    if len(cuts) < 2:
        return []
    out, rest = [], []
    if t[s: s + 2] == ["قال", "أبي"]:  # the list goes on
        rest = kunya_list(" ".join(raw[s:]))
        raw = raw[:s] if rest else raw
    for c, (name, a) in enumerate(cuts):
        b = cuts[c + 1][1] if c + 1 < len(cuts) else len(raw)
        out.append((name, " ".join(raw[0 if c == 0 else a: b])))
    return out + rest


OPEN = re.compile(
    r"\s(?=(?:و?سألت أبي (?:عن|قلت)|و?سألته عن|و?سئل أبي عن|سألت يحيى (?:بن معين )?عن|و?وجدت في كتاب أبي|قرأت على أبي|سمعت أبي (?:يقول|وذكر)|"
    r"سمعته يقول|سمعت يحيى (?:بن معين )?يقول|حدثني أبي (?:قال|عن)|حدثنا عبد الله قال)\s)")
NOTE = re.compile(r"\s*(?:آخر الأ?جازة|آخر الجزء|والحمد لله وحده|يتلوه في الجزء).*$")


def statements(text: str) -> list[str]:
    out: list[str] = []
    for p in OPEN.split(text):
        if out and (len(out[-1].split()) < 5 or re.search(r"(?:قال|يقول|و|عن|قلت|الرحمن)$", out[-1])):
            out[-1] += " " + p
        else:
            out.append(p)
    return out


def items() -> tuple[list[dict], int]:
    path = next(SRC.glob(FILE))
    out: list[dict] = []
    cur, vol, section, total, waiting = None, 1, "", 0, []
    opened = False
    for line in path.read_text(encoding="utf-8").splitlines():
        line = re.sub(r"\s*\bms\d+\b", "", line)
        if m := re.match(r"^# PageV(\d+)P(\d+)", line):
            for it in waiting:
                it["page"] = int(m.group(2)) or None
            waiting = []
            continue
        if line.startswith("### "):
            section, cur = clean(line.strip("#| ")), None
            if m := re.match(r"الجزء (\S+) من", section):
                vol = VOL[m.group(1)]
            continue
        if m := re.match(r"^# (\d+)\s*-\s*$", line):
            cur = {"num": int(m.group(1)), "vol": vol, "page": None, "section": [section] if section else [], "text": "", "paras": 0}
            out.append(cur)
            waiting.append(cur)
            continue
        if cur is None:
            continue
        if line.startswith("# "):
            cur["paras"] += 1
        if cur["paras"] == 1:  # a second paragraph is a copyist's note
            cur["text"] += " " + re.sub(r"^(?:#|~~)\s*", "", line)
    for it in out:
        it["text"] = NOTE.sub("", clean(it["text"]))
        total += len(it["text"])
    return out, total


def main() -> None:
    global R
    R = Reader()
    book, total = items()
    recs, stats, seen = [], Counter(), Counter()
    for it in book:
        found: list[list[str]] = []
        for s in statements(it["text"]):
            if ks := kunya_list(s):
                found += [[n, "kunya list", x] for n, x in ks]
            elif hit := subject(s):
                hit = (whole(hit[0], s), hit[1])
                if found and found[-1][0] == hit[0]:
                    found[-1][2] += " " + s
                else:
                    found.append([hit[0], hit[1], s])
            elif found and found[-1][1] != "kunya list":
                found[-1][2] += " " + s  # goes with what was just said
        for name, how, text in found:
            base = f"{WORK}-v{it['vol']:02d}-{it['num']}"
            seen[base] += 1
            stats[how] += 1
            nz = NAZIL.search(text)
            rec = {"id": base + (f"-{seen[base]}" if seen[base] > 1 else ""), "work": WORK, "num": it["num"], "vol": it["vol"], "page": it["page"],
                   "female": bool(re.match(r"أم\s", name) or re.search(r"^\S+ (?:بنت|بنة) ", name) or name.split()[0] in WOMEN), "sigla": [], "name": name, "header": text[:300],
                   "section": it["section"], "nazil": nz.group(1) if nz else None,
                   "deaths": dated([text], DEATH_RE)[:8], "births": dated([text], BIRTH_RE)[:4]}
            for side, rx in (("deaths", DEATH_RE), ("births", BIRTH_RE)):
                have = {d["year"] for d in rec[side]}
                rec[side] += [d for d in digits([text], rx, False) if d["year"] not in have]
            rec["chars"], rec["text"] = len(text), text
            if "--how" in sys.argv:
                rec["how"] = how
            recs.append(rec)
    out = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else OUT
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8", newline="\n") as f:
        for r in recs:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"{WORK}: {len(book)} numbers, {len(recs)} records, {sum(r['chars'] for r in recs) / total:.1%} of the text")
    print("  " + ", ".join(f"{k} {v}" for k, v in stats.most_common()))


if __name__ == "__main__":
    main()
