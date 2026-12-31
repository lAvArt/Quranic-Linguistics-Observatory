# -*- coding: utf-8 -*-
"""
Where each person of the map was born, lived, travelled, taught and died.

Six kinds of evidence, each kept with its source:

  siyar   places read from Siyar by the model, each with a checked quote  (tier S)
  hkg     residence and place of death in hadith-kg                        (tier A)
  words   fixed wordings in the split books: "سكن بغداد", "قدم مصر",
          "نزيل مكة", "من أهل البصرة", "مات بدمشق سنة …"                  (tier S)
  nazil   the same in the heading, found by split_works.py                 (tier S)
  nisba   "البصري", "المروزي": tied to the city, not proof he lived there (tier B)
  book    he has an entry in the history of a city: he lived there or came
          through                                                          (tier B)

The hard part of `words` is whose place it is. "روى عن فلان نزيل مكة" speaks of
the teacher. So a noun (نزيل, من أهل, قاضي) counts only before the first list of
names, a verb only at the head of a clause, and a place of death or birth from
a sentence whose year, if it has one, is his.

Relations: born, grew_up, from, lived, visited, studied, taught, judged, ruled,
fought, imprisoned, died, buried; nisba and book stand for themselves.

`home` is the one place to draw him at: the place with most evidence of living
there, each kind of source counted once per book, with its share of all.

Output, .rijal-sources/derived/:
  map-places.jsonl         {id, name, lat, lon, kind, region, people, homes}
  map-person-places.jsonl  {person, home, home_share, home_kind,
                            places: [{place, rel, tier, from: [{src, entry, ev}]}]}

Usage:
    python -X utf8 tools/rijal/attach_places.py
"""

from __future__ import annotations

import json
import re
import sys
import time
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from company import siyar_facts  # noqa: E402
from places import fold, gazetteer  # noqa: E402
from split_works import ALL, SUPPORT  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
D = REPO / ".rijal-sources" / "derived"

CITY_BOOKS = {"baghdad": "بغداد", "ibnnajjar": "بغداد", "dubaythi": "بغداد", "dimashq": "دمشق", "isbahan": "أصبهان", "isbahan_shaykh": "أصبهان",
              "jurjan": "جرجان", "misr": "مصر", "halab": "حلب", "andalus": "الأندلس", "sila": "الأندلس", "takmilasila": "الأندلس",
              "naysabur": "نيسابور", "irbil": "إربل"}

# نسبة -> place. Tribes (الأنصاري, الأزدي) and trades say nothing about a city.
NISBA = {n: place for place, ns in {
    "بغداد": "البغدادي البغداذي الازجي الحريمي الكرخي القطيعي الحربي المخرمي", "دمشق": "الدمشقي الصالحي المزي", "البصرة": "البصري", "الكوفة": "الكوفي",
    "مصر": "المصري", "القاهرة": "القاهري", "المدينة": "المدني المديني", "مكة": "المكي", "أصبهان": "الاصبهاني الاصفهاني", "نيسابور": "النيسابوري",
    "حلب": "الحلبي", "واسط": "الواسطي", "الأندلس": "الاندلسي", "الشام": "الشامي", "بيت المقدس": "المقدسي", "مرو": "المروزي", "قرطبة": "القرطبي",
    "الري": "الرازي", "المغرب": "المغربي", "حمص": "الحمصي", "بخارى": "البخاري", "الموصل": "الموصلي", "هراة": "الهروي", "حران": "الحراني",
    "جرجان": "الجرجاني", "همذان": "الهمذاني", "اليمن": "اليماني اليمني", "بلخ": "البلخي", "فارس": "الفارسي", "الإسكندرية": "الاسكندراني الاسكندري السكندري",
    "طبرستان": "الطبري", "خراسان": "الخراساني", "حماة": "الحموي", "الجزيرة": "الجزري", "صنعاء": "الصنعاني", "الرقة": "الرقي", "زبيد": "الزبيدي",
    "إشبيلية": "الاشبيلي", "قزوين": "القزويني", "شيراز": "الشيرازي", "طوس": "الطوسي", "أستراباذ": "الاستراباذي", "سمرقند": "السمرقندي",
    "اليمامة": "اليمامي", "غرناطة": "الغرناطي", "عسقلان": "العسقلاني", "بعلبك": "البعلي البعلبكي", "الحجاز": "الحجازي", "الأنبار": "الانباري",
    "الرملة": "الرملي", "دينور": "الدينوري", "المدائن": "المدائني", "أنطاكية": "الانطاكي", "المحلة": "المحلي", "المصيصة": "المصيصي", "الطائف": "الطائفي",
    "تونس": "التونسي", "فاس": "الفاسي", "نابلس": "النابلسي", "غزة": "الغزي", "بلنسية": "البلنسي", "خوارزم": "الخوارزمي", "المعرة": "المعري",
    "إربل": "الاربلي", "العراق": "العراقي", "نسا": "النسائي النسوي", "دمياط": "الدمياطي", "عكبرا": "العكبري", "القيروان": "القيرواني", "سرخس": "السرخسي",
    "مالقة": "المالقي", "طليطلة": "الطليطلي", "كرمان": "الكرماني", "نسف": "النسفي", "طرسوس": "الطرسوسي", "أيلة": "الايلي", "سبتة": "السبتي", "داريا": "الداراني",
    "بيروت": "البيروتي", "منبج": "المنبجي", "الديلم": "الديلمي", "الأهواز": "الاهوازي", "فرغانة": "الفرغاني", "تستر": "التستري", "قم": "القمي", "فلسطين": "الفلسطيني",
    "تنيس": "التنيسي", "الكرج": "الكرجي", "أرمية": "الارموي", "أبيورد": "الابيوردي", "نهاوند": "النهاوندي", "ملطية": "الملطي", "قومس": "القومسي", "سهرورد": "السهروردي",
    "إلبيرة": "الالبيري", "الجيزة": "الجيزي", "الأبلة": "الابلي", "عدن": "العدني", "سجستان": "السجستاني السجزي", "ترمذ": "الترمذي", "زنجان": "الزنجاني", "أبهر": "الابهري",
    "دانية": "الداني", "شاطبة": "الشاطبي", "مرسية": "المرسي", "المرية": "المريي", "سرقسطة": "السرقسطي", "باجة": "الباجي", "جيان": "الجياني", "بطليوس": "البطليوسي",
    "تلمسان": "التلمساني", "بجاية": "البجائي", "مراكش": "المراكشي", "صقلية": "الصقلي", "قفط": "القفطي", "قوص": "القوصي", "أسوان": "الاسواني", "أسيوط": "الاسيوطي السيوطي",
    "الفيوم": "الفيومي", "بلبيس": "البلبيسي", "الكرك": "الكركي", "صفد": "الصفدي", "طبرية": "الطبراني", "قيسارية": "القيسراني", "صور": "الصوري", "صيدا": "الصيداوي",
    "طرابلس": "الطرابلسي الاطرابلسي", "ميافارقين": "الفارقي", "ماردين": "المارديني", "نصيبين": "النصيبي", "سنجار": "السنجاري", "آمد": "الامدي", "الرها": "الرهاوي",
    "تبريز": "التبريزي", "مراغة": "المراغي", "أردبيل": "الاردبيلي", "تفليس": "التفليسي", "بسطام": "البسطامي", "الدامغان": "الدامغاني", "سمنان": "السمناني",
    "كازرون": "الكازروني", "بيهق": "البيهقي", "إسفرايين": "الاسفراييني", "غزنة": "الغزنوي", "بست": "البستي", "حلوان": "الحلواني", "سامراء": "السامري السامرائي", "تكريت": "التكريتي",
    "بعقوبا": "البعقوبي", "الحلة": "الحلي", "تعز": "التعزي", "قرميسين": "القرميسيني", "قاشان": "القاشاني", "ساوة": "الساوي", "الهند": "الهندي", "الروم": "الرومي"}.items()
    for n in ns.split()}
NISBA.pop("الرومي")  # as often a freedman's origin as a home

LIST = re.compile(r"(?:^|[ .،])و?(?:روي|يروي|سمع|يسمع|حدث|يحدث|حدثنا|اخبرنا|عن|عنه|سمعت|قال)(?= )")
HEAD = r"(?:^|(?<=[.،؛:~\n]) ?|(?<= )و|(?<= )ثم )"
CITY = r"(?P<p>[ء-ي]+(?: [ء-ي]+){0,2})"
NOUN = [("lived", re.compile(rf"(?:نزيل|ساكن|نزيله) {CITY}")), ("from", re.compile(rf"(?:من اهل|اصله من|يعد في اهل|عداده في اهل) {CITY}")),
        ("judged", re.compile(rf"(?:^|[ ،])(?:قاضي|ولي قضاء|ولي القضاء ب) ?{CITY}")), ("ruled", re.compile(rf"(?:امير|والي|نايب) {CITY}"))]
VERB = [("lived", re.compile(rf"{HEAD}(?:سكن|سكنت|نزل|نزلت|استوطن|قطن|انتقل الي|تحول الي|انتقل فسكن|اقام ب) ?{CITY}")),
        ("visited", re.compile(rf"{HEAD}(?:قدم|ورد|دخل|رحل الي|خرج الي|سافر الي|قدم الي) {CITY}")),
        ("from", re.compile(rf"{HEAD}(?:كان من اهل|هو من اهل|اصله من) {CITY}")),
        ("taught", re.compile(rf"{HEAD}(?:حدث|املي|درس|اقرا|افتي|خطب) ب{CITY}")),
        ("studied", re.compile(rf"{HEAD}(?:سمع|تفقه|قرا|كتب|اشتغل) ب{CITY}")),
        ("judged", re.compile(rf"{HEAD}(?:ولي قضاء|ولي القضاء ب|قضي ب) ?{CITY}")),
        ("ruled", re.compile(rf"{HEAD}(?:ولي امره|ولي امارة|ولي نيابه|ولي) {CITY}"))]
# up to seven words may stand between ("مات في رجب سنة خمس بدمشق"), but no new statement
GAP = (r"(?: (?!و?(?:نشا|سمع|سكن|كان|كانت|قدم|حدث|درس|ولد|مولده|مات|توفي|عقب|له|لي|انا|نحن|النبي|رسول|حمل|دفن|ظهوره|قيل|قال|ولي|تفقه|قرا|"
       r"اخذ|كتب|رحل|اقام|بلغه|بلغنا)(?![ء-ي])|ف[ء-ي]{4,}|ولابي)[ء-ي]+){0,7}?")
DIED = re.compile(rf"(?:مات|ماتت|توفي|توفيت|قتل|قتلت|استشهد|وفاته|موته){GAP} ب{CITY}(?! (?:خلق|جماعه|فلان))")
BORN = re.compile(rf"(?:ولد|ولدت|مولده|مولدها){GAP} ب{CITY}")
BURIED = re.compile(rf"(?:دفن|دفنت|قبره|قبر) (?:في )?ب?{CITY}")
# places that are also everyday words, and never meant when a verb like "قدم" is near
NOT = {"الجزيره", "العسكر", "الجبل", "باب", "بيت", "جبل", "سوق", "الثغر", "حديثه", "المنصوره", "مدينه", "القصر", "الرصافه", "الروضه", "سعيد", "الدار", "البيت", "جامع", "رباط", "طريق", "الغرب",
       "احد", "حنين", "بدر"}
WEIGHT = {"lived": 3.0, "judged": 2.0, "ruled": 1.0, "taught": 1.5, "died": 1.5, "buried": 1.0, "from": 2.0, "born": 1.0, "grew_up": 1.5, "nisba": 1.5, "book": 0.8, "studied": 0.5, "visited": 0.3}
SIYAR_REL = {"settled": "lived"}

LEX: dict[str, str] = {}  # folded name -> place id, or "?name" where two towns share it


def set_lex(x: dict[str, str]) -> None:
    LEX.update(x)


def place(words: str) -> str | None:
    """The longest known place these words open with."""
    ts = words.split()
    for k in range(min(3, len(ts)), 0, -1):
        n = " ".join(ts[:k])
        if n in LEX and n not in NOT:
            return LEX[n]
    return None


def read(job: tuple[str, int, int]) -> list[tuple[str, str, str, str, str]]:
    """(entry, relation, place, source, words) of one part of a book."""
    book, lo, hi = job
    out = []
    with (D / f"works/{book}.jsonl").open(encoding="utf-8") as fh:
        for n, l in enumerate(fh):
            if not lo <= n < hi:
                continue
            r = json.loads(l)
            if r.get("kind"):
                continue
            t = " ".join(fold(r["text"]).replace("~~", " ").split())
            got: set[tuple[str, str]] = set()

            def add(rel: str, m: re.Match, text: str, src: str = "words") -> None:
                p = place(m["p"])
                if p and (rel, p) not in got:
                    got.add((rel, p))
                    out.append((r["id"], rel, p, src, text[max(0, m.start() - 5):m.end() + 25].strip()))
            if r.get("nazil") and (p := LEX.get(fold("سر من رأى" if r["nazil"] == "سر" else r["nazil"]))):
                got.add(("lived", p))
                out.append((r["id"], "lived", p, "nazil", "نزيل " + r["nazil"]))
            m = LIST.search(t, 10)
            top = t[:min(m.start() if m else 400, 400)]
            for rel, rx in NOUN:
                for m in rx.finditer(top):
                    add(rel, m, top)
            # in long entries stories about others take over; his own life comes first
            body = t if len(t) <= 1500 else t[:900]
            for rel, rx in VERB:
                for m in rx.finditer(body):
                    add(rel, m, body)
            mine = {d["year"] for d in r.get("deaths") or [] if not d.get("off_range")}
            for key, rx, rel in (("deaths", DIED, "died"), ("births", BORN, "born")):
                for d in r.get(key) or []:
                    if not d.get("off_range") and (m := rx.search(s := " ".join(fold(d["said"]).split()))):
                        add(rel, m, s)
            if len(t) <= 1500 or mine:
                tail = t if len(t) <= 1500 else t[-500:]
                for rel, rx in (("died", DIED), ("born", BORN), ("buried", BURIED)):
                    if not any(x[0] == rel for x in got):
                        if len(t) <= 1500 and (m := rx.search(tail)):
                            add(rel, m, tail)
    return out


def load(name: str) -> list[dict]:
    with (D / name).open(encoding="utf-8") as fh:
        return [json.loads(l) for l in fh]


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    t0 = time.time()
    G = gazetteer()
    known: dict[str, dict] = {}  # place id -> record
    twins: dict[str, list[str]] = {}

    def at(name: str) -> str | None:
        """The id of a place, for names that resolve; a region has its own id."""
        r = G.resolve(name)
        if "ambiguous" in r:
            for u in r["ambiguous"]:
                g = G.by_uri[u]
                if u.endswith("_S"):
                    known.setdefault(u, {"id": u, "name": name, "lat": g["lat"], "lon": g["lon"], "kind": "city", "region": g["region"]})
            twins["?" + fold(name)] = [u for u in r["ambiguous"] if u.endswith("_S")]
            return "?" + fold(name)
        if r.get("kind") == "region":
            i = "region:" + fold(name)
            rec = {"id": i, "name": name, "lat": r.get("lat"), "lon": r.get("lon"), "kind": "region", "region": r["region"]}
        elif "uri" in r:
            i = r["uri"]
            g = G.by_uri.get(i)
            rec = {"id": i, "name": g["ar"] if g else i[2:], "lat": r["lat"], "lon": r["lon"],
                   "kind": "curated" if i.startswith("x:") else "city" if i.endswith("_S") else "area", "region": g["region"] if g else None}
        else:
            return None
        known.setdefault(i, rec)
        return i

    facts, hkg = siyar_facts(), {h["id"]: h for h in load("hkg-people.jsonl")}
    names: Counter = Counter()
    for r in facts.values():
        names.update(p["place"] for p in r["places"] or [])
    for h in hkg.values():
        names.update(x["name"] for x in h["lived"] + h["died_at"])
    # "القاهرة", not the gazetteer's "بخارة": print the spelling the books use
    lex, spelt = {}, defaultdict(Counter)
    curated = {k: None for x in (G.city_alias, G.regions, G.inside, G.extra) for k in x}
    lost = Counter()
    for n, c in [*names.items(), *((k, 0) for k in curated), *((v, 0) for v in {*NISBA.values(), *CITY_BOOKS.values()})]:
        i = at(n)
        if i:
            lex[fold(n)] = i
            if fold(n) not in G.inside and i[0] != "?":
                spelt[i][n] += c
        else:
            lost[n] += c
    for i, c in spelt.items():
        if c.total():
            known[i]["name"] = c.most_common(1)[0][0]
    # names that a second place or a common word shares: which words may stand for this one
    only = {lex[fold(k)]: rx for k, rx in G.only.items() if fold(k) in lex}
    refused: Counter = Counter()
    print(f"names of places known {len(lex):,}; mentioned but not placed {sum(lost.values()):,} of {names.total():,}: {[k for k, _ in lost.most_common(12)]}")

    jobs = []
    for b in [b for b in ALL if b not in SUPPORT]:
        n = sum(1 for _ in (D / f"works/{b}.jsonl").open(encoding="utf-8"))
        jobs += [(b, k, k + 3000) for k in range(0, n, 3000)]
    found = defaultdict(list)
    with Pool(10, initializer=set_lex, initargs=(lex,)) as pool:
        for part in pool.imap_unordered(read, jobs):
            for i, rel, p, src, ev in part:
                found[i].append((rel, p, src, ev))
    print(f"read from the books: {sum(map(len, found.values())):,} on {len(found):,} entries, "
          f"{dict(Counter(x[0] for v in found.values() for x in v).most_common())} [{time.time() - t0:.0f}s]")

    # ---- together, per person ----------------------------------------------
    rows, homes, used = [], Counter(), Counter()
    kinds: Counter = Counter()
    unsure: Counter = Counter()
    test: dict[str, Counter] = defaultdict(Counter)

    def same(a: str, b: str) -> bool:
        if a == b:
            return True
        x, y = known[a], known[b]
        return "region" in (x["kind"], y["kind"]) and x["region"] == y["region"] or bool(
            x["lat"] and y["lat"] and abs(x["lat"] - y["lat"]) < .15 and abs(x["lon"] - y["lon"]) < .15)

    wrong = []
    for p in load("map-people.jsonl"):
        got: dict[tuple[str, str], dict] = {}

        def add(rel: str, pl: str, tier: str, src: str, entry: str | None, ev: str | None) -> None:
            if pl in only and src not in ("nisba", "book") and not only[pl].search(f"{entry or ''} {fold(ev or '')}"):
                refused[known[pl]["name"]] += 1
                return
            e = got.setdefault((pl, rel), {"place": pl, "rel": rel, "tier": tier, "from": []})
            e["tier"] = min(e["tier"], tier, key="SAB".index)
            e["from"].append({k: v for k, v in (("src", src), ("entry", entry), ("ev", ev)) if v})

        for i, _ in p["entries"]:
            for rel, pl, src, ev in found.get(i, ()):
                add(rel, pl, "S", src, i, ev)
            b = i.split("-v")[0]
            if b in CITY_BOOKS:
                add("book", lex[fold(CITY_BOOKS[b])], "B", "book", i, None)
        f = facts.get(p["siyar"])
        for x in (f or {}).get("places") or []:
            if pl := lex.get(fold(x["place"])):
                add(SIYAR_REL.get(x["rel"], x["rel"]), pl, "S", "siyar", p["siyar"], x["ev"])
        for k, rel in (("birth", "born"), ("death", "died")):
            x = (f or {}).get(k) or {}
            if x.get("place") and (pl := lex.get(fold(x["place"]))) and (pl, rel) not in got:
                add(rel, pl, "S", "siyar", p["siyar"], x["ev"] if isinstance(x["ev"], str) else " … ".join(x["ev"] or []))
        h = hkg.get(p["hkg"]) or {}
        for k, rel in (("lived", "lived"), ("died_at", "died")):
            for x in h.get(k, ()):
                if pl := lex.get(fold(x["name"])):
                    add(rel, pl, "A", "hkg", p["hkg"], None)
        for n in map(fold, p["nisbas"]):
            if n in NISBA and (pl := lex.get(fold(NISBA[n]))):
                add("nisba", pl, "B", "nisba", None, n)
        # طرابلس of Syria or of Libya? the one in a region where he has another place
        for key in [k for k in got if k[0][0] == "?"]:
            e = got.pop(key)
            near = Counter(known[k[0]]["region"] for k in got if k[0][0] != "?")
            fit = [u for u in twins[key[0]] if near[known[u]["region"]]]
            if len(fit) == 1:
                unsure[True] += 1
                f_ = got.setdefault((fit[0], key[1]), {"place": fit[0], "rel": key[1], "tier": "B", "from": []})
                f_["from"] += e["from"]
            else:
                unsure[False] += 1
        if not got:
            continue

        def score(keep=lambda s: True) -> Counter:
            c: Counter = Counter()
            for e in got.values():
                books = {(s.get("entry") or s["src"]).split("-v")[0] for s in e["from"] if keep(s)}
                c[e["place"]] += WEIGHT.get(e["rel"], 0.2) * sum(1 / (1 + n) for n in range(len(books)))
            # a region adds to its city, not the other way round
            for a in list(c):
                if known[a]["kind"] == "region":
                    for b in c:
                        if known[b]["kind"] != "region" and known[b]["region"] == known[a]["region"]:
                            c[b] += c[a] * 0.5
            return +c
        c = score()
        best = max(c, key=lambda k: (c[k], known[k]["kind"] != "region")) if c else None
        if best and known[best]["kind"] == "region":  # the city, if one of the region has any real weight
            inn = [k for k in c if known[k]["kind"] != "region" and known[k]["region"] == known[best]["region"] and c[k] >= 0.5 * c[best]]
            best = max(inn, key=c.__getitem__) if inn else best
        firm = {e["rel"] for e in got.values() if e["place"] == best}
        kind = "stated" if firm & {"lived", "judged", "taught", "from", "grew_up"} else "died there" if firm & {"died", "buried", "born", "ruled"} else (
            "nisba" if "nisba" in firm else "book" if "book" in firm else "passed through")
        kinds[kind] += 1
        homes[best] += 1
        used.update({e["place"] for e in got.values()})
        rows.append({"person": p["id"], "home": best, "home_share": round(c[best] / c.total(), 2), "home_kind": kind, "places": sorted(got.values(), key=lambda e: -len(e["from"]))})

        # ---- checks: what the books' words say against the two other readings
        by = defaultdict(lambda: defaultdict(set))
        for (pl, rel), e in got.items():
            for s in e["from"]:
                by["words" if s["src"] == "nazil" else s["src"]][rel].add(pl)
        for rel in ("died", "born"):
            for o in ("siyar", "hkg"):
                a, b = by["words"][rel], by[o][rel]
                if a and b:
                    ok = any(same(x, y) for x in a for y in b)
                    test[f"{rel}: words against {o}"][ok] += 1
                    if not ok and o == "siyar":
                        wrong.append((p["id"], rel, [known[x]["name"] for x in a], [known[x]["name"] for x in b],
                                      [s["ev"][:90] for x in a for s in got[x, rel]["from"] if s["src"] == "words"][:2]))
        lived = by["hkg"]["lived"]
        if lived:
            for name, rels in (("lived", ("lived",)), ("from", ("from",)), ("judged", ("judged",)), ("visited", ("visited",)), ("taught", ("taught",))):
                for x in {y for r in rels for y in by["words"][r]}:
                    test[f"{name}: words against hkg residence"][any(same(x, y) for y in lived)] += 1
            for x in by["nisba"]["nisba"]:
                test["nisba against hkg residence"][any(same(x, y) for y in lived)] += 1
            c2 = score(lambda s: s["src"] != "hkg")
            if c2:
                b2 = max(c2, key=c2.__getitem__)
                test[f"home without hkg, against hkg residence ({'clear' if c2[b2] / c2.total() >= .5 else 'mixed'})"][any(same(b2, y) for y in lived)] += 1

    with (D / "map-person-places.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    with (D / "map-places.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for i, n in used.most_common():
            fh.write(json.dumps({**known[i], "people": n, "homes": homes[i]}, ensure_ascii=False) + "\n")
    print(f"people with a place {len(rows):,}, home by {dict(kinds.most_common())}; places {len(used):,}, "
          f"without a point {sum(known[i]['lat'] is None for i in used):,} [{time.time() - t0:.0f}s]")
    print(f"names shared by two towns: {unsure[True]:,} settled by his other places, {unsure[False]:,} left out")
    print("left out, since the words may mean another place:", dict(refused.most_common()))
    print("homes:", ", ".join(f"{known[i]['name']} {n:,}" for i, n in homes.most_common(30)))
    for k, v in sorted(test.items()):
        print(f"  {k}: {100 * v[True] / v.total():.1f}% of {v.total():,}")
    for w in wrong[:: max(1, len(wrong) // 25)]:
        print("   ", *w)


if __name__ == "__main__":
    main()
