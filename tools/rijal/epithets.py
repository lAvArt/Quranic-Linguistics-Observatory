"""Nisbas, trades and bynames to print beside a person.

join_people.py keeps every word with ال near the name, which is what comparing
needs but not what a reader should see: "النسائي" stands in the entry of Ahmad b.
Salih only because al-Nasaʾi speaks about him there, and "الماضي" or "المهملة"
name nobody. Here a word is kept if it has the shape of a nisba, or is a known
trade or byname, and if enough of his entries say it; the most frequent first, in
the books' own spelling.
"""
from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor

from join_people import D, names_of
from resolve_tahdhib_links import fold

# words in ي that are no nisba
NOT_NISBA = set("""الماضي الاتي الحادي الثاني المولي الاولي الاعمي الكني الذي التي الاخري الصغري الكبري الوسطي العظمي الدنيا المتولي المصلي القاضي
الهادي النبي الوالي المسمي المكني الراوي الغازي الرضي الزكي التقي النقي الولي العلي الاعلي القوي الوصي الصبي الراضي المقتفي المكتفي المتقي المستكفي
المستعلي الانثي المدعي الزاي الراي المهدي الساقي الوادي المفتي القارئ المقري المقرئ المقريء القاري المستملي المكاري الجاني الحاوي الباري الثقفيي المغني
القراي الموالي الليالي المعاني المغازي الاماني الاقصي الادني القري الشوري الفتاوي الدعاوي المساوي العالي التالي الماشي الشافي الكافي الوافي الباقي
المعافي المصطفي المرتضي المجتبي المنتقي المقتضي الهوي التقوي الدعوي المنادي الملتقي المنتهي المذي الحي الاحدي النحوي اللغوي المقرى الوحي""".split())
# trades, callings and bynames, as printed
TRADES = {}
for _w in """البزاز التاجر المؤدب العطار المقرئ المعدل الوراق المؤذن القطان الخياط الطبيب الصفار الصيرفي الدقاق الشاهد الجوهري اللغوي النحوي الفرضي الصائغ المفتي
المكتب المتكلم المعلم التمار النجار السمسار القارئ الحداد الخزاز الحاجب المفسر الطحان الوكيل القزاز الحذاء الشروطي الصيدلاني الزيات الفراء الخلال الناسخ
الدلال الخباز الأخباري النقيب الخفاف الخشاب القصار الأصولي المزكي الحكيم القائد القاص الرحال البقال الدباس العلاف الوزان الإسكاف المحتسب الدهان السمان
الخادم القصاب الصواف الحناط الرفاء المذكر البناء النسابة المطرز النحاس الحاسب النقاش المؤرخ السفار الرزاز القواس الدوادار الخازن الفراش النساج المنجم
الدهقان البواب الدباغ العسال اللبان الحمال البراد النجاد الزجاج الضراب الجصاص الصباغ المدرس الذارع الكحال النخاس الحجام البندار السواق الأستادار الموقت
السقاء الخراط الفيلسوف الحجار الحفار الكيال الجزار الصايغ النبال اللباد المستملي الساقي المجود الناقد الجوال الغزال الطواشي الخراز البزار الفقيه الخطيب
الواعظ الزاهد الأديب الكاتب الشاعر الصوفي القاضي المحدث الوزير الأمير الراهب العابد""".split():
    TRADES[fold(_w)] = _w
BYNAMES = {}
for _w in """الضرير الأعرج الأكبر الأصغر الأعور الأزرق الطويل الأصم الأسود الأحول الأعمى الأعمش الأغر الأشقر المكفوف القصير الأحمر الأحدب الأشج الأطروش الأحنف
الأفطس الأثرم الأبرص الشهيد المعمر الصديق الفاروق المقعد الأشتر البكاء النبيل""".split():
    BYNAMES[fold(_w)] = _w
RAW = re.compile(r"[ء-ْٰ-ۓ]+")
MARKS = re.compile(r"[ً-ْٰـ]")


def kind(w: str, female: bool) -> str | None:
    if w in TRADES:
        return "trades"
    if w in BYNAMES:
        return "bynames"
    if w in NOT_NISBA or len(w) < 5:
        return None
    if w.endswith("ي") or female and w.endswith("يه"):
        return "nisbas"
    return None


def _read(book: str) -> tuple[list[tuple[str, tuple[str, ...]]], Counter]:
    """The words with ال of every entry, and how the book spells each."""
    out, spelled = [], Counter()
    for l in (D / f"works/{book}.jsonl").open(encoding="utf-8"):
        r = json.loads(l)
        if r.get("kind") or not r["name"]:
            continue
        _, _, nis, _ = names_of(r["name"], r["header"])
        words = set(nis)
        for raw in RAW.findall(r["header"][:260]):
            raw = MARKS.sub("", raw)
            f = fold(raw)
            raw = re.sub("ى$", "ي", raw)
            if f in nis:
                spelled[f, raw] += 1
        # the callings join_people.py leaves out as titles
        for f in fold(r["name"]).split():
            if f in TRADES:
                words.add(f)
        if words:
            out.append((r["id"], tuple(words)))
    return out, spelled


def read(books: list[str], procs: int = 8) -> tuple[dict[str, tuple[str, ...]], dict[str, str]]:
    words, spelled = {}, defaultdict(Counter)
    with ProcessPoolExecutor(procs) as ex:
        for got, sp in ex.map(_read, books):
            words.update(got)
            for (f, raw), n in sp.items():
                spelled[f][raw] += n
    return words, {f: c.most_common(1)[0][0] for f, c in spelled.items()}


def of_person(entries: list[str], female: bool, words: dict[str, tuple[str, ...]], spelled: dict[str, str]) -> dict[str, list[str]]:
    count = Counter()
    told = 0
    for e in entries:
        w = words.get(e)
        if w:
            told += 1
            count.update(w)
    need = 1 if told < 4 else max(2, 0.12 * told)
    out: dict[str, list[str]] = {"nisbas": [], "trades": [], "bynames": []}
    for w, n in sorted(count.items(), key=lambda x: (-x[1], x[0])):
        k = kind(w, female)
        if k and n >= need:
            out[k].append(TRADES.get(w) or BYNAMES.get(w) or spelled.get(w, w))
    if "النجاري" in out["nisbas"] and "النجار" in out["trades"]:  # the clan, not the carpenter
        out["trades"].remove("النجار")
    return out
