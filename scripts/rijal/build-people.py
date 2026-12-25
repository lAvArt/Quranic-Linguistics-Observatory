"""Builds a journey for everyone whose record allows one, and what each town remembers.

usage: build-people.py <folder with map/ and export/> <journeys folder>     (after build-journey.py)

Writes, in the shapes of lib/rijal/journey.ts:
  <person>.json   a journey; one made by hand (build-journey.py) is kept, and only its roads are told
  people.json     everyone who can be travelled with
  at-<n>.json     who is recorded in place n of world.json, with the words that say so

What may be claimed (docs/RIJAL_DATA.md, Journeys, has the reasons):
- Every quotation is copied from the record as it stands, and the words of a stop name the place.
- A year is given only when the record or the quoted words have it, and never against the words.
- Undated stops follow the order of the telling, unless the words themselves say earlier or later.
- How someone travelled is told only when one clause has a verb of travel, the place reached, and the manner.
- A road is drawn only where nothing in the words speaks against it. Otherwise `guess`.
- Someone was met only when the words name him, by a name that fits one alone of the traveller's teachers and students.
"""
import collections, heapq, json, math, os, re, shutil, sys, tempfile, unicodedata
from pathlib import Path

import gazetteer
from harsh import EXTRA, harsh, summary

src, out = Path(sys.argv[1]), Path(sys.argv[2])
root = Path(__file__).resolve().parents[2]
lines = lambda name: map(json.loads, open(src / f"map/{name}.jsonl"))
world = json.load(open(out / "world.json"))
P = world["places"]; at = {p["id"]: i for i, p in enumerate(P)}
# English names: the usual one where English has one, else the gazetteer's letters made plain.
ENGLISH = dict(x.split("=") for x in """المنصورة=al-Mansura|مشكان=Mushkan|وادي السباع=Wadi al-Siba|الأندلس=al-Andalus|اليمن=Yemen|خراسان=Khurasan|العراق=Iraq|المغرب=the Maghrib|الحجاز=Hijaz|فارس=Fars|إربل=Irbil|طبرستان=Tabaristan|الجزيرة=al-Jazira|سجستان=Sijistan|خوارزم=Khwarazm|المحلة=al-Mahalla|مراكش=Marrakesh|دانية=Denia|كرمان=Kirman|إفريقية=Ifriqiya|الديار المصرية=Egypt|فلسطين=Palestine|صفد=Safad|صقلية=Sicily|إسفرايين=Isfarayin|ما وراء النهر=Transoxiana|ميورقة=Mallorca|أجنادين=Ajnadayn|تعز=Taizz|أذربيجان=Azerbaijan|عمان=Oman|اليرموك=Yarmuk|الصعيد=Upper Egypt|بلاد فارس=Fars|القسطنطينية=Constantinople|قرميسين=Qirmisin|بوشنج=Bushanj|أرمينية=Armenia|خوزستان=Khuzistan|يابرة=Evora|دابق=Dabiq|بلاد الشام=Syria (al-Sham)|قونية=Konya|جماعيل=Jammail|الحميمة=al-Humayma|قديد=Qudayd|أغمات=Aghmat|المنكب=Almunecar|سخا=Sakha|دير سمعان=Dayr Siman|سرف=Sarif|عذراء=Adhra|بلاد المغرب=the Maghrib|صعيد مصر=Upper Egypt|كاشغر=Kashgar|قلعة جعبر=Qalat Jabar|حنين=Hunayn|السواد=the Sawad|أحد=Uhud|ارض مصر=Egypt|جزيرة صقلية=Sicily|الصعيد الأعلى=Upper Egypt|فيروزآباد=Firuzabad|تينملل=Tinmel|المحلة الكبرى=al-Mahalla al-Kubra|حلب=Aleppo|القاهرة=Cairo|أصبهان=Isfahan|قرطبة=Cordoba|القدس=Jerusalem|الإسكندرية=Alexandria|الموصل=Mosul|حمص=Homs|هراة=Herat|إشبيلية=Seville|حماة=Hama|غرناطة=Granada|طليطلة=Toledo|بلنسية=Valencia|مالقة=Malaga|سر من رأى=Samarra|سرقسطة=Zaragoza|مرسية=Murcia|المرية=Almeria|القيروان=Kairouan|أنطاكيا=Antioch|طرسوس=Tarsus|تونس=Tunis|فاس=Fez|غزة=Gaza|شاطبة=Jativa|دمياط=Damietta|صور=Tyre|سبتة=Ceuta|جيان=Jaen|بيروت=Beirut|عدن=Aden|طبرية=Tiberias|تلمسان=Tlemcen|بجاية=Bejaia|الرها=Edessa|بطليوس=Badajoz|صيدا=Sidon|أستجة=Ecija|الجزيرة الخضراء=Algeciras|طرطوشة=Tortosa|الأردن=Jordan|أسوان=Aswan|قيسارية=Caesarea|أطرابلس=Tripoli (Syria)|طرابلس الغرب=Tripoli (Libya)|تطيلة=Tudela|وادي الحجارة=Guadalajara|شريش=Jerez|لبلة=Niebla|تفليس=Tiflis|الخليل=Hebron|مدينة سالم=Medinaceli|عكا=Acre|لاردة=Lleida|طنجة=Tangier|كابل=Kabul|اللاذقية=Latakia|شنترين=Santarem|تدمر=Palmyra|يافا=Jaffa|لشبونة=Lisbon|نينوى=Nineveh|بابل=Babylon|وهران=Oran|ماردة=Merida|بونة=Bona|ترمذ=Tirmidh|إلبيرة=Elvira|الحلة=al-Hilla|خلاط=Akhlat|الرحبة=al-Rahba|الجبال=al-Jibal|عرض=Urd|زرا=Zura|دير سمعان=Dayr Siman""".split("|"))
PLAINER = str.maketrans({"Ǧ": "J", "ǧ": "j", "Š": "Sh", "š": "sh", "Ḫ": "Kh", "ḫ": "kh", "Ġ": "Gh", "ġ": "gh", "Ḏ": "Dh", "ḏ": "dh", "Ṯ": "Th", "ṯ": "th", "ʿ": None, "ʾ": None, "ŧ": None, "á": "a"})
for p in P:
    en = ENGLISH.get(p["ar"]) or "".join(c for c in unicodedata.normalize("NFD", p["en"].translate(PLAINER)) if not unicodedata.combining(c))
    p["en"] = en[:1].upper() + en[1:] if en[:3] not in ("al-", "the") else en
people = {p["id"]: p for p in json.load(open(src / "export/graph.json"))["people"]}
home_of = gazetteer.homes(src, people.values(), at)
lives = {d["person"]: d for d in lines("map-lives")}

MARKS = re.compile("[\u064b-\u0652\u0670\u0640]")
def plain(s):
    s = MARKS.sub("", str(s))
    for a, b in (("أ", "ا"), ("إ", "ا"), ("آ", "ا"), ("ى", "ي"), ("ة", "ه")): s = s.replace(a, b)
    return " ".join(re.sub("[^\u0621-\u064a0-9]+", " ", s).split())

named = {}
for p in P: named.setdefault(plain(p["ar"]), p["id"])  # of two with one name, the better known
for other, name in (("بيت المقدس", "القدس"), ("البيت المقدس", "القدس"), ("إصبهان", "أصبهان"), ("بخارا", "بخارى"), ("بغداذ", "بغداد"), ("سامراء", "سر من رأى"), ("سامرا", "سر من رأى"), ("أنطاكية", "أنطاكيا"),
                    ("المدينة النبوية", "المدينة"), ("إسكندرية", "الإسكندرية"), ("همدان", "همذان"), ("مراغة", "المراغة"), ("معرة النعمان", "المعرة"), ("إسفراين", "إسفرايين"), ("أستراباذ", "إستراباذ"), ("إستجة", "أستجة"), ("البيرة", "إلبيرة"), ("البيره", "إلبيرة"), ("الحلة السيفية", "الحلة"), ("الحلة المزيدية", "الحلة"), ("أخلاط", "خلاط"), ("رحبة مالك بن طوق", "الرحبة"), ("رحبة", "الرحبة"), ("قرقيسياء", "قرقيسيا"),
                    ("الديار المصرية", "مصر"), ("ديار مصر", "مصر"), ("بلاد الشام", "الشام"), ("بلاد فارس", "فارس")):
    if plain(name) in named: named[plain(other)] = named[plain(name)]
# Where the same name is two places, these words, or this age, say it is not the one on the map.
OTHER = {k: re.compile(v) for k, v in {"حلوان": "مصر", "أطرابلس": "المغرب|افريقيه", "الكرك": "البقاع", "صنعاء": "دمشق", "المنصورة": "السند|خوارزم", "الرصافة": "بغداد", "عمان": "البلقاء", "همذان": "بطن|قبيله|اليمن", "بلد": "البلد", "الجزيرة": "الخضراء|الاندلس|الامير الحكم"}.items()}
OTHER = {named[plain(k)]: v for k, v in OTHER.items() if plain(k) in named}
def elsewhere(place, text, src, died):
    if place in OTHER and OTHER[place].search(text): return True
    west = re.match("andalus|takmila|sila|madarik", src)
    if place == named.get(plain("إلبيرة")) and not west or place == named.get(plain("المنصورة")) and died < 616: return True
    return bool(west and place in (named.get(plain("الجزيرة")), named.get(plain("أطرابلس")))) or (place == named.get(plain("قيسارية")) and 500 < died < 660) or (place == named.get(plain("الرصافة")) and died > 135)
names = collections.defaultdict(set)
for n, i in named.items(): names[i].add(n)
spelled = names.__getitem__
said_of = {}
def says(text, place, before=""):
    """The place by name, alone or after a joined ب / ل / و."""
    if (place, before) not in said_of:
        said_of[place, before] = re.compile("|".join([rf"(?:^| ){before}(?:و|ف)?(?:ب|ل)?{re.escape(n)}(?: |$)" for n in spelled(place)] + [rf"(?:^| ){before}(?:و|ف)?لل{re.escape(n[2:])}(?: |$)" for n in spelled(place) if n.startswith("ال")]) or "$^")
    return bool(said_of[place, before].search(text))
def nisba(text, place):
    """«الإسكندراني المولد»: the place as an adjective, with what happened there."""
    return any(len(n) > 4 and re.search(rf"(?:^| )[وف]?ال{re.escape(n.removeprefix('ال')[:4])}\w*ي (?:المولد|المنشا|الدار|الوفاه)", text) for n in spelled(place))

# ---- years in words
ONES = {"احدي": 1, "احد": 1, "واحد": 1, "واحده": 1, "اثنتين": 2, "اثنين": 2, "ثنتين": 2, "اثنتي": 2, "اثني": 2, "ثلاث": 3, "اربع": 4, "خمس": 5, "ست": 6, "سبع": 7, "ثمان": 8, "ثماني": 8, "تسع": 9}
TENS = {"عشر": 10, "عشره": 10, "عشرين": 20, "ثلاثين": 30, "اربعين": 40, "خمسين": 50, "ستين": 60, "سبعين": 70, "ثمانين": 80, "تسعين": 90}
HUND = {"مائه": 100, "مئه": 100, "ميه": 100, "مايه": 100, "مائتين": 200, "مئتين": 200, "ميتين": 200, "مايتين": 200}
def years(text):
    """Every year named after «سنة» or «عام»: (year, whether the hundreds are said). Words like «بعد» and «نيف» make it no year at all."""
    out_, w = [], text.split()
    for i, t in enumerate(w):
        if t.lstrip("وفبل") not in ("سنه", "عام") or (i and w[i - 1] in ("قبل", "بعد", "نحو", "حدود", "قبيل", "بعيد", "دون", "كل", "ابن", "بضع", "وبعد", "وقبل")): continue
        j = i + 1; total, full = 0, False
        if j < len(w) and w[j].isdigit(): out_.append((int(w[j]), int(w[j]) > 99)); continue
        while j < len(w):
            t = w[j][1:] if w[j].startswith("و") and w[j] != "واحد" and w[j] != "واحده" else w[j]
            joined = re.fullmatch("(ثلاث|اربع|خمس|ست|سبع|ثمان|ثماني|تسع)(مائه|مئه|ميه|مايه)", t)
            if t in ("نيف", "بضع"): total = 0; break
            if joined: total += ONES[joined[1]] * 100; full = True
            elif t in HUND:
                unit = ONES.get(w[j - 1].removeprefix("و"), 0) if HUND[t] == 100 and not w[j].startswith("و") else 0
                total += unit * 99 if unit > 2 else HUND[t]; full = True   # «ثلاث مائة», but «ثلاث ومائة»
            elif t in TENS: total += TENS[t]
            elif t in ONES: total += ONES[t]
            else: break
            j += 1
        if total: out_.append((total, full))
    return out_
VAGUE = re.compile("(?:^| )[وفب]?(?:بعد|قبل|نحو|حدود|قبيل|بعيد|قريبا من|دون) (?:من )?(?:سنه|عام|ال\\w+ين)(?: |$)|(?:^| )(?:سنه|عام) (?:\\S+ ){1,6}او |(?:^| )و?(?:نيف|بضع)(?: |$)")
ABOUT = re.compile("(?:^| )[وفب]?(?:بعد|قبل|نحو|حدود|قبيل|بعيد|قريبا من) (?:من )?(?:سنه|عام|ال\\w+ين)(?: |$)|(?:^| )(?:سنه|عام) (?:نيف|بضع|(?:\\S+ ){1,6}او )|(?:^| )(?:تقريبا|تقديرا|ظنا|تخمينا)(?: |$)")
def the_year(text, born, died):
    """The one year the words give, made whole from his life when they leave out the hundreds, as the books do."""
    found = set()
    for y, full in years(text):
        if full or died < 100: found.add(y if full or y > 9 else None)
        elif y > 9:
            can = [c + y for c in range(0, died + 1, 100) if (born or died - 70) <= c + y <= died]
            found.add(can[0] if len(can) == 1 else None)
        else: found.add(None)
    return found.pop() if len(found) == 1 else None

GO = re.compile("(?:^| )[وف]?(?:خرج|خرجت|خرجنا|خرجوا|رحل|رحلت|رحلنا|ارتحل|ارتحلت|ارتحلنا|قدم|قدمت|قدمنا|ورد|وردت|وردنا|دخل|دخلت|دخلنا|سافر|سافرت|سافرنا|سرنا|توجه|توجهت|انصرف|انصرفت|رجع|رجعت|رجعنا|عاد|سار|انتقل|انتقلت|تحول|تحولت|هاجر|حج|حججت|حمل|حملت|اتي|اتيت|اتينا|مضي|مضيت|قصد|قصدت|ركب|ركبت|وفد|وصل|وصلت|نفي|هرب|فر|نزل|انحدر|انحدرت|اصعد|اصعدت|جلب|اشخص)(?: |$)")
HOW = [("foot", "ماشيا|ماشيه|ماشيين|مشاه|راجلا|راجلين|علي رجليه|علي قدميه|علي رجلي|علي قدمي"), ("sea", "[وف]?ركب البحر|[وف]?ركبت البحر|[وف]?ركبنا البحر|في البحر|في سفينه|في السفينه|في مركب|في المركب"), ("donkey", "علي حمار|علي حماره"), ("mule", "علي بغل|علي بغله"),
       ("camel", "علي ناقه|علي جمل|علي بعير|علي ناقته"), ("caravan", "[وبل]?قافله|في القافله|مع القافله|في قافله"), ("bound", "مقيدا|مقيدين|في الحديد|بالحديد|في القيد|في القيود|مكبلا|مثقلا بالحديد")]
HOW = [(k, re.compile(f"(?:^| )(?:{v})(?: |$)")) for k, v in HOW]
# Who was on the road with him. A bare «معه» does not say who, so it does not count.
KIN = "ابي|ابيه|ابيها|والده|والدي|والدته|امي|امه|اخيه|اخي|اخوته|اخوتي|اهله|اهلي|عمه|عمي|خاله|جده|ابنه|ولده|ولديه|زوجها|زوجته|اقربائي|جماعه|رفيقه|رفيقي|رفيق"
WITH = re.compile(f"(?:^| )(?:[وف]?مع (?:{KIN})|و?معه (?:{KIN}|ولداه|رفيق)|(?:في |ب)?(?:صحبه|مرافقه|رفقه) \\w+|و?(?:رافقه|زامله|رافقت|زاملت|زاملني) \\w+|انا و\\w+)(?: |$)")
SKY = [("night", "ليلا|بالليل|في الليل"), ("wind", "ردته الريح|ردتنا الريح|القتنا الريح|القته الريح|هاجت الريح|هبت الريح"), ("rain", "في المطر|في مطر|مطرنا|اصابنا مطر"), ("snow", "الثلج|ثلج"), ("cold", "البرد الشديد|برد شديد|شده البرد|في البرد"), ("heat", "الحر الشديد|حر شديد|شده الحر|في الحر"), ("winter", "في الشتاء"), ("summer", "في الصيف")]
SKY = [(k, re.compile(f"(?:^| )[وف]?(?:{v})(?: |$)")) for k, v in SKY]

# ---- roads
roads = json.load(open(root / "public/rijal/world/roads.json"))
node = {n: i for i, n in enumerate(roads["nodes"])}
near, spot = collections.defaultdict(list), {}
for metres, a, b, pts in roads["lines"]:
    spot.setdefault(a, pts[:2]); spot.setdefault(b, pts[-2:])
    near[a].append((b, metres, pts))
    near[b].append((a, metres, [c for k in range(len(pts) - 2, -1, -2) for c in pts[k:k + 2]]))
joins = {}
def join(place):
    """The road junction for a place: its own, or the nearest within about 60 km."""
    if place not in joins:
        x, y = P[at[place]]["at"]
        joins[place] = node.get(place) if node.get(place) in near else None
        if joins[place] is None:
            d, n = min((math.dist((x, y), q), n) for n, q in spot.items())
            joins[place] = n if d < 30 else None
    return joins[place]
trees = {}
def tree(a):
    if a not in trees:
        best, queue = {a: (0, None, None)}, [(0, a)]
        while queue:
            cost, u = heapq.heappop(queue)
            if cost > best[u][0]: continue
            for v, w, pts in near[u]:
                if cost + w < best.get(v, (math.inf,))[0]: best[v] = (cost + w, u, pts); heapq.heappush(queue, (cost + w, v))
        trees[a] = best
    return trees[a]
WORLD = 64 * 256
def lonlat(p): return (p[0] + 30 * 256) / WORLD * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (p[1] + 22 * 256) / WORLD))))
def apart(p, q):
    (a, b), (c, d) = lonlat(p), lonlat(q); b, d = math.radians(b), math.radians(d)
    return 6371 * math.acos(min(1, math.sin(b) * math.sin(d) + math.cos(b) * math.cos(d) * math.cos(math.radians(a - c))))
big = [p for p in P if not p["region"]]
legs = {}
def arc(a, b):
    """No road is claimed: a plain arc, and the page says it is only that."""
    p, q = P[at[a]]["at"], P[at[b]]["at"]
    bow = 0.12; mx, my = (p[0] + q[0]) / 2 + (q[1] - p[1]) * bow, (p[1] + q[1]) / 2 - (q[0] - p[0]) * bow
    line = [round(c, 1) for k in range(25) for c in ((1 - k / 24) ** 2 * p[0] + 2 * k / 24 * (1 - k / 24) * mx + (k / 24) ** 2 * q[0], (1 - k / 24) ** 2 * p[1] + 2 * k / 24 * (1 - k / 24) * my + (k / 24) ** 2 * q[1])]
    return {"km": round(apart(p, q)), "line": line}
def leg(a, b, sea=False):
    if (a, b, sea) in legs: return legs[a, b, sea]
    p, q, u, v = P[at[a]]["at"], P[at[b]]["at"], join(a), join(b)
    if not sea and u is not None and v is not None and u != v and v in tree(u):
        best, parts, n = tree(u), [], v
        while best[n][1] is not None: parts.append(best[n][2]); n = best[n][1]
        line = [c for part in reversed(parts) for c in part]; km = best[v][0] / 1000
        if math.dist(p, line[:2]) > 1.5: line = p + line; km += apart(p, line[2:4])
        if math.dist(q, line[-2:]) > 1.5: km += apart(line[-2:], q); line = line + q
        made = {"km": round(km), "line": line}
        # The known towns he would have come through, in order, by name.
        way, seen, total = [], 0, sum(math.dist(line[i:i + 2], line[i + 2:i + 4]) for i in range(0, len(line) - 2, 2)) or 1
        for i in range(0, len(line) - 2, 2):
            for t in big:
                if t["id"] not in (a, b) and math.dist(t["at"], line[i:i + 2]) < 2.2 and t["id"] not in [w[1] for w in way]: way.append((seen / total, t["id"], t["people"]))
            seen += math.dist(line[i:i + 2], line[i + 2:i + 4])
        way = [w for w in way if .06 < w[0] < .94]
        keep = []
        for w in sorted(way, key=lambda w: -w[2]):
            if len(keep) < 6 and all(abs(w[0] - k[0]) > .09 for k in keep): keep.append(w)
        if keep: made["via"] = [[round(f, 3), i] for f, i, _ in sorted(keep)]
    else:
        made = {**arc(a, b), "guess": True}
    legs[a, b, sea] = made
    return made

CUT = re.compile("[،؛:.!؟]| (?=ثم )")
def clauses(raw):
    """The words cut where a new act begins, so that what is said of one road is not read onto the next."""
    out_ = []
    for part in CUT.split(raw):
        words = []
        for w in plain(part).split():
            if words and w[0] in "وف" and GO.fullmatch(f" {w} ") and w[1:] and GO.fullmatch(f" {w[1:]} "): out_.append(" ".join(words)); words = []
            words.append(w)
        if words: out_.append(" ".join(words))
    return out_
LOOSE = {"منها", "منه", "بلده", "عنده", "عندهم", "الحج", "الطريق", "سفره", "حجه", "هناك", "ثم", "ساعته", "غير", "طريق", "الرحله", "اصحابه"}
def source_of(clause, b):
    """Where a clause that reaches b says he set out from: a place, "?" for one not on the map, or None."""
    m = re.search(r"(?:^| )من ((?:\S+ ){1,2})(?:الي|يريد) ", clause + " ")
    if m and m[1].split()[0] not in LOOSE:
        return named.get(m[1].strip()) or named.get(m[1].split()[0]) or "?"
    w = clause.split()
    for k, x in enumerate(w):
        for size in (3, 2, 1) if x == "من" else ():
            i = named.get(" ".join(w[k + 1:k + 1 + size]))
            if i and i != b: return i
    return None
PLAIN = {"الي", "من", "علي", "علينا", "عليهم", "عليه", "في", "مع", "به", "بها", "هو", "حاجا", "راجلا", "ماشيا", "مقيدا", "رسولا", "صحبه", "ثم", "بعد", "سنه", "هذا", "مره", "ايضا", "قديما", "معه", "البحر", "هاربا", "منها", "عنها", "يوم", "اولا", "ثانيا"}
def his(who, clause, b):
    """Whether the one who travels in these words is he: the verb names nobody else."""
    if re.search(rf"(?:^| )[وف]?(?:علي|الي|عند|مع) {re.escape(known[who])}(?: |$)", clause): return False
    w = clause.split(); mine = set(f"{known[who]} {whole[who]}".split())
    for i, x in enumerate(w[:-1]):
        if GO.fullmatch(f" {x} ") and not x.endswith(("ت", "نا")):
            n = w[i + 1]; return n in PLAIN or n in mine or any(p.split()[0] in (n, n[1:]) or n == f"لل{p[2:]}" for p in spelled(b))
    return True
def tell(a, b, said, more=(), who=None):
    """The words for a road from a to b, how it was travelled, and where they say it began."""
    best = None
    for q in [*said, *more]:
        cl = clauses(q["ar"])
        for i, t in enumerate(cl):
            if not GO.search(t) or not says(t, b) or says(t, b, "من ") or says(t, b, "من بطن ") or DENIED.search(t) or re.search("تابوت|ميتا|جنازته|نعش", t) or (q in more and not his(who, t, b)): continue
            how = next((k for k, r in HOW if r.search(t)), None)
            if not how and i and (re.search("(?:^| )[وف]?رك(?:ب|بت|بنا) البحر$", cl[i - 1]) and re.match("[وف]?(?:قدم|دخل|قصد|وصل)", t) or re.match("حتي ", t)):
                how = next((k for k, r in HOW if r.search(cl[i - 1])), None)
            found = (q, how, source_of(t, b), bool(WITH.search(t)), [k for k, r in SKY if r.search(t)])
            if best is None or (bool(found[1]), found[3], bool(found[4])) > (bool(best[1]), best[3], bool(best[4])): best = found
    return best
def listed(a, b, quotes, others):
    """Both places stand in one plain list («بالشام والعراق ومصر»): which came first is not said."""
    for q in quotes:
        if q not in others: continue
        t = plain(q["ar"]); x, y = [min((m.start() for n in spelled(p) for m in re.finditer(rf"(?:^| )[وف]?(?:ب|ل)?{re.escape(n)}(?= |$)", t)), default=None) for p in (a, b)]
        if x is None or y is None: continue
        between = t[min(x, y):max(x, y)].split()
        if all(w[0] in "وب" or i == 0 or w in named or w in ("ال", "الي") for i, w in enumerate(between)) and not any(GO.fullmatch(f" {w} ") or re.fullmatch("[وف]?(?:سكن|اقام|نزل|سمع|حدث|اخذ|مات|توفي|دفن)", w) for w in between): return True
    return False

def within(a, b):
    """One is a land and the other a town in it."""
    return b in LANDS.get(a, ()) or a in LANDS.get(b, ())
def road(a, b, told, guess):
    how = told[1] if told else None
    start = told[2] if told else None
    # Said to come from elsewhere, or travelled in a way the words do not tie to this road: no road is claimed.
    other = start is not None and start != a and not within(start, a)
    made = dict(leg(a, b, how == "sea"))
    if other or guess or ((how or told and told[4]) and start is None and not says(plain(told[0]["ar"]), a)): made.pop("via", None); made = {**arc(a, b), "guess": True}
    if told:
        made["words"] = told[0]
        if how and not other: made["how"] = how
        if told[3]: made["with"] = told[0]
        if told[4]: made["sky"] = told[4]
    return made

LOOK = {"BUKHARA_644E398N_S": "citadel", "BASRA_477E304N_S": "garrison", "KUFA_443E320N_S": "garrison", "FUSTAT_312E300N_S": "garrison", "MAKKA_398E213N_S": "makka", "MADINA_396E244N_S": "madina"}
def look(place, died):
    if place == "BAGHDAD_443E333N_S": return "round" if died >= 146 else "village"  # al-Mansur began it in 145
    p = P[at[place]]
    return LOOK.get(place) or ("open" if p["region"] else "town" if p["people"] > 40 else "village")

PROVINCE = {"الشام": "Sham", "العراق": "Iraq", "خراسان": "Khurasan", "اليمن": "Yemen", "الأندلس": "Andalus", "المغرب": "Maghrib", "إفريقية": "Maghrib", "الجزيرة": "Aqur", "فارس": "Faris", "خوزستان": "Khuzistan", "طبرستان": "Daylam", "الجبال": "Jibal", "ما وراء النهر": "Transoxiana", "سجستان": "Sijistan", "أذربيجان": "Rihab"}
LANDS = {named[plain(k)]: {p["id"] for p in P if p["province"] == v and not p["region"]} for k, v in PROVINCE.items() if plain(k) in named}
for land, towns_ in (("الحجاز", ("مكة", "المدينة", "الطائف")), ("مصر", ("الفسطاط", "القاهرة", "الجيزة"))): LANDS[named[plain(land)]] = {named[plain(t)] for t in towns_ if plain(t) in named}

NEED = {"born": "ولد|مولد|مولود|ولاد|المولد|مسقط", "died": "مات|موت|توف|وفا|قتل|استشهد|الاجل|اجله|قبر|دفن|هلك|قضي نحبه|قبض|اغتيل|جناز|مشهد|صلوا|صلي عليه|شهيد|اخترم|ذبح|صلب|ادركه|حتف|حمامه|انتقل الي رحمه", "buried": "دفن|قبر|مشهد|تربه|تربت|نقل|جناز|ضريح"}
NEED = {k: re.compile(v) for k, v in NEED.items()}
HEDGE = re.compile("^(?:و|ف)?(?:قيل|يقال|زعم|زعموا|قيل ان|يقال ان|حكي|روي)(?: |$)| (?:و|ف)?(?:قيل|يقال)(?: |$)")
DENIED = re.compile("(?:^| )[وف]?(?:لم|لا|لن) (?:يدخل|يقدم|يرحل|يخرج|يسمع|يحج|يصل|يات|يلق|يرد)(?: |$)|(?:^| )[وف]?ما (?:دخل|قدم|رحل|حج|سمع|راي|لقي)(?= |$)(?! علينا)|(?:^| )(?:يريد|اراد|المسير الي|عزم|عزمت|هممت|كاد|فات|اذهب|عليك ب\\S+)(?: |$)")
DIES, BORN = re.compile("(?:^| )[وف]?(?:مات|توفي|وفاته|قتل|دفن|موته)(?: |$)"), re.compile("(?:^| )[وف]?(?:ولد|ولدت|مولده|ولادته)(?: |$)")
FROM = lambda n: rf"(?:^| )(?:من اهل|اصله من) (?:مدينه |قريه )?{re.escape(n)}(?: |$)"
clip = lambda text: text if len(text) < 420 else None
PROPHET = re.compile("(?:^| )[وفل]?(?:رسول الله|النبي)(?: |$)")
NOT_THEN = re.compile("(?:قبر|مسجد|مدينه|مدينة|حرم|توفي|وفاه|موت|قبض|بعد|عن|حديث|قال|سنه) (?:رسول الله|النبي)|يوم بدر سنه")
# When well-known days fell and who ruled. Used only to put undated words in order, and never shown.
DAYS = {"بدر": 2, "احد": 3, "خيبر": 7, "مؤته": 8, "موته": 8, "حنين": 8, "تبوك": 9, "اليمامه": 12, "اجنادين": 13, "اليرموك": 15, "القادسيه": 15, "تستر": 20, "نهاوند": 21, "صفين": 37, "النهروان": 38, "نهروان": 38, "كربلاء": 61}
MENTION = {"بدر": 2, "احد": 3, "خيبر": 7, "حنين": 8, "تبوك": 9, "اليمامه": 12, "اليرموك": 15, "القادسيه": 15, "نهاوند": 21, "الجمل": 36, "صفين": 37}
SINCE = {"الكوفه": 17, "البصره": 14, "المدائن": 16, "الاهواز": 17, "مصر": 20, "الاسكندريه": 21, "اصبهان": 21, "خراسان": 22, "مرو": 22, "افريقيه": 27}
FOUGHT = {"مكه": 8, "الحيره": 12.5, "كاظمه": 12.5, "العراق": 12.5, "الدينور": 21, "مرو": 31, "هراه": 31, "مرو الروذ": 31, "الشام": 13, "دمشق": 14, "حمص": 15, "القدس": 16, "قيساريه": 19, "مصر": 20, "الاسكندريه": 21, "اذربيجان": 22, "افريقيه": 27, "خراسان": 31}
RULE = [("(?:^| )(?:المقوقس|الجاهليه|تاجرا)(?: |$)", 0, 6), ("(?:^| )[وف]?هاجر الي المدينه(?: |$)", 1, 1), ("(?:توفي|وفاه|قبض) (?:رسول الله|النبي)", 11, 11), ("(?:^| )قتل علي(?: |$)", 40, 41), ("(?:^| )[وف]?(?:جمع|ولي|استعمل|بعث|امر|عزل|كتب|استخلف|مع) عمر(?: |$)", 13, 23), ("(?:^| )[وف]?(?:من|ولي|استعمل|بعث|امر|عزل|استخلف|مع) عثمان(?: |$)", 24, 35), ("(?:^| )(?:ابو بكر|لابي بكر|ابي بكر)(?: |$)", 11, 13), ("(?:^| )(?:ولاه|استعمله|بعثه|امره|عزله|كتب|ارسله|وجهه|سيره|فجلاه|لعمر|زمن|خلافه|خطبه|ايام) ?(?:عمر)?(?= |$)(?=.*عمر)|(?:^| )لعمر(?: |$)", 13, 23), ("(?:^| )(?:لعثمان|(?:ولاه|استعمله|عزله|خلافه|ايام|زمن) عثمان)(?: |$)", 24, 35), ("(?:^| )(?:(?:ولاه|استعمله|خلافه|ايام|مع|زمن) علي)(?: |$)", 35, 40), ("(?:^| )(?:لمعاويه|معاويه)(?: |$)", 36, 60)]
RULE = [(re.compile(a), b, c) for a, b, c in RULE]

known = {i: plain(p.get("known") or p["name"]) for i, p in people.items()}
whole = {i: plain(p["name"]) for i, p in people.items()}
kunya = {p["id"]: {plain(k) for k in p.get("kunyas") or ()} for p in lines("map-people")}
ties, called = collections.defaultdict(dict), collections.defaultdict(lambda: collections.defaultdict(set))
for r in lines("map-relations"):
    t, u = r["teacher"], r["student"]
    if t not in people or u not in people or r["dates"] is False: continue
    ties[u][t] = "teacher"; ties[t].setdefault(u, "student")
    if t in lives or u in lives:
        # How each is named in the other's own record, so that a shorter name can be known again.
        for s in r["sources"]:
            if s["side"] == "teachers": called[u][t].add(plain(s["n"]))
            elif s["side"] == "students": called[t][u].add(plain(s["n"]))
LINK = {"بن", "ابن", "بنت", "ابو", "ابي", "ابا", "ام", "عبد", "اخو", "اخي", "اخا", "مولي", "صاحب", "صاحبه", "اصحاب", "اصحابه", "حديث", "كتاب", "مثل", "قبر", "جنازه", "مسجد", "دار", "بني", "زمن", "ايام", "خلافه", "امام", "كتب", "ولد", "نزيل", "درب"}
CASE = {"ابو": "ابي", "ابا": "ابي", "وابو": "وابي", "وابا": "وابي", "ابن": "بن"}
same = lambda name: " ".join(CASE.get(w, w) for w in name.split())
HEARD = {"من", "عن", "علي", "سمع", "لقي", "الي", "صحب", "لازم", "حدث", "سمعت", "لقيت"}
index_of = {}
def variants(who):
    """Every way his teachers and students are named, and who is meant by it. A name two of them share means nobody."""
    if who not in index_of:
        ways, full = collections.defaultdict(set), {}
        for i in ties[who]:
            w = whole[i].split()
            sure = set(f"{same(known[i])} {same(whole[i])} {' '.join(map(same, kunya.get(i, ())))}".split())
            mine = {known[i], *(x for x in called[who][i] if all(y in sure or y.startswith("ال") and y.endswith("ي") for y in same(x).split()))}
            if len(w) > 2 and w[1] == "بن": mine.add(" ".join(w[:3 if w[2] not in ("ابي", "عبد") else 4]))
            full[i] = {f" {same(x)} " for x in (*mine, whole[i])}
            for name in map(same, mine):
                if len(name.split()) > 1 or re.fullmatch(r"ال\w{3,}ي", name): ways[name].add(i)
        words = collections.defaultdict(set)
        for i, forms in full.items():
            for x in forms:
                for y in x.split(): words[y].add(i)
        for name, who_ in ways.items():
            if len(who_) == 1:
                near_ = set.intersection(*(words[y] for y in name.split()))
                if any(f" {name} " in x for j in near_ - who_ for x in full[j]): ways[name] = set()
        index_of[who] = ({n: next(iter(i)) for n, i in ways.items() if len(i) == 1}, {i: set(" ".join(x).split()) for i, x in full.items()})
    return index_of[who]
found_in = {}
def known_there(i, place):
    """Whether anything puts him there: his home or a place told of him. Nothing told at all rules nothing out."""
    seen = {home_of.get(i), *towns(i)} - {None}
    return not seen or any(x == place or within(x, place) or P[at[x]]["province"] == P[at[place]]["province"] for x in seen if x in at)
short = {}
def named_in(who, text):
    """People of his that the words name, by a name that among all his teachers and students fits one alone."""
    if (who, text) in found_in: return found_in[who, text]
    ways, about = variants(who)
    w, found, k = text.split(), [], 0
    bare = lambda x: x[1:] if len(x) > 3 and x[0] in "وفلب" else x
    while k < len(w):
        step = 1
        for size in range(min(8, len(w) - k), 0, -1):
            part = w[k:k + size]
            i = ways.get(same(" ".join(part))) or ways.get(same(" ".join([bare(part[0]), *part[1:]])))
            if not i: continue
            before, after = w[k - 1].lstrip("وف") if k else "", w[k + size] if k + size < len(w) else ""
            # A part of a longer name is another person's.
            if before in LINK or w[k - 1:k] and w[k - 1] in LINK or after in ("بن", "ابن", "بنت") or (after.startswith("ال") and after.endswith("ي") and after not in about[i] and after not in named): break
            if size == 1 and before not in HEARD: break
            if k > 1 and size > 1 and same(w[k - 2]) in ("ابي", "وابي") and same(part[0]) != "ابي" and f"ابي {before}" not in set(map(same, kunya.get(i, ()))) and f" ابي {before} " not in f" {same(known[i])} {same(whole[i])} ": break
            # «أبو زرعة» alone may be anybody; and in «أبي محمد بن فارس» the son of Faris must be the Abu Muhammad.
            if size == 2 and same(part[0]) in ("ابي", "وابي", "بابي"): break
            if part[0] == "بن" and not (before == whole[i].split()[0] or k > 1 and f"{same(w[k - 2].lstrip('وفبل'))} {before}" in map(same, kunya.get(i, ()))): break
            if known[i] != known[who] and i not in found: found.append(i); short[who, text, i] = size < 3
            step = size; break
        k += step
    found_in[who, text] = found
    return found
# Words held back (harsh.py), kept in a list for a person to look over.
by_hand = {plain(words): why for words, why in EXTRA}
held = {}
def hold(words, who, place=""):
    why = harsh(plain(words), by_hand)
    if why: held.setdefault((why, words), set()).add(f"{who}@{place}")
    return bool(why)
no_card = {}
def card(who):
    life = lives.get(who); about = summary(life)
    if life and life.get("card_en") and about["en"] is None: no_card[who] = life["card_en"]
    return about
def note_of(note, who):
    """The model's note beside a stop, unless it is as harsh as the words that were held back."""
    return {"ar": note.get("what"), "en": note.get("en")} if note and not (note.get("what") and hold(note["what"], who, "note")) else None
def alive_together(i, who_born, who_died, year):
    g = people[i]
    if not g.get("died"): return year is None
    lo, hi = g.get("born") or g["died"][1] - 100, g["died"][1]
    return (hi >= year and lo + 5 <= year) if year else hi >= (who_born or who_died - 95) + 5 and lo + 5 <= who_died

doubts = {}
def birth_of(who, d, g, died):
    """The year of birth, unless something else in the same record speaks against it: then there is none."""
    rec = d["birth"] or {}
    own = rec.get("year") if not rec.get("hedged") else None
    born = own or g.get("born")
    if not born or born >= died or died - born > 125: return None
    why, age = None, (d["death"] or {}).get("age")
    if not own and "النبي" in str(rec.get("era") or "") and born > 11: why = "born in the Prophet's lifetime"
    elif isinstance(age, int) and died == (d["death"] or {}).get("year"):
        # An age in tens is often «eighty odd». A birth the record gives in plain words weighs more than an age.
        words = rec.get("ev") if isinstance(rec.get("ev"), list) else [rec.get("ev")]
        plainly = own and any(w and the_year(plain(w), None, died) == own and not VAGUE.search(plain(w)) for w in words)
        gap = died - born - age
        if not plainly and not (-3 <= gap <= (9 if age % 10 == 0 else 3)): why = f"age {age} at death"
    for x in d["places"]:
        if why or x.get("hedged") or not isinstance(x["ev"], str): continue
        t = plain(x["ev"]); y = None if x.get("approx") else x.get("year")
        if y and VAGUE.search(t): y = None
        least = {"ruled": 12, "judged": 15, "taught": 12, "fought": 12, "visited": 0, "studied": 3, "lived": 0, "settled": 0, "imprisoned": 10}.get(x["rel"])
        if least is None: continue
        if y and y <= died and y - born < least: why = f"{x['rel']} in {y}"
        elif x["rel"] in ("ruled", "judged", "fought", "taught") and died < 100:
            lo, hi = bounds(who, d, {"t": t, "kind": x["rel"], "place": named.get(plain(x["place"]))}, None, died)
            if 0 < hi < 100 and hi - born < 12: why = f"{x['rel']} by {hi:g}"
        if not why and x["rel"] == "studied" and not DENIED.search(t):
            for i in named_in(who, t):
                if ties[who][i] == "teacher" and people[i].get("died") and people[i]["died"][1] < born + 3: why = f"heard {i}, dead in {people[i]['died'][1]}"
    for e in d["events"]:
        if not why and e.get("year") and not e.get("hedged") and not e.get("approx") and e["year"] < born and not own and not VAGUE.search(plain(e["ev"])): why = f"an act in {e['year']}"
    if why: doubts[who] = (born, died, bool(own), why)
    return None if why else born
def events(who, d, g):
    """Everything placed that may be claimed, each a dict: place, kind, year, words, source, what, main."""
    lo_d, hi_d = g["died"]
    rec = d["death"] or {}
    died = gazetteer.death(g, d)["died"]
    born = birth_of(who, d, g, died)
    told, what = {}, {}
    for e in d["events"]:
        if e.get("year") and not e.get("hedged"): told[plain(e["ev"])] = e
        what[plain(e["ev"])] = e
    main = (d["from"] or [None])[0]
    raw = [(x["place"], x["rel"], x.get("year") if not x.get("approx") else None, x["ev"], x["src"]) for x in d["places"] if not x.get("hedged")]
    for part, kind in ((d["birth"], "born"), (d["death"], "died")):
        if part and part.get("place") and not part.get("hedged"):
            for ev in part["ev"] if isinstance(part["ev"], list) else [part["ev"]]: raw.append((part["place"], kind, part.get("year") if not part.get("approx") else None, ev, part["src"]))
    raw = [(*r[:3], ev, r[4]) for r in raw for ev in (r[3] if isinstance(r[3], list) else [r[3]])]
    # The record may state the place in one sentence and the death in the next. Both are then shown.
    joint = set()
    for kind, part in (("born", d["birth"]), ("died", d["death"])):
        i = named.get(plain((part or {}).get("place") or ""))
        if not i or part.get("hedged"): continue
        said = [r for r in raw if r[1] == kind and named.get(plain(r[0])) == i and r[3] and not HEDGE.search(plain(r[3])) and not DENIED.search(plain(r[3]))]
        t = [plain(r[3]) for r in said]
        named_, told_ = [r for r, x in zip(said, t) if says(x, i) or i == named["مكه"] and "الكعبه" in x], [r for r, x in zip(said, t) if NEED[kind].search(x)]
        if named_ and told_ and not {r[3] for r in named_} & {r[3] for r in told_}:
            joint |= {(kind, r[3]) for r in (*named_, next((r for r in told_ if the_year(plain(r[3]), born, died) == part.get("year")), told_[0]))}
    rows, met = [], {named.get(plain(x["place"])) for x in d["places"] if named.get(plain(x["place"])) and says(plain(x["ev"]), named[plain(x["place"])])}
    for n, (name, kind, year, ev, source) in enumerate(raw):
        i, t = named.get(plain(name)), plain(ev or "")
        if not i or not ev or not clip(ev) or HEDGE.search(t) or DENIED.search(t) or elsewhere(i, t, source, died): continue
        both = (kind, ev) in joint
        if kind in NEED and not both and not NEED[kind].search(t): continue
        # The words must name the place, or be of a birth or death «there» in a place other words name.
        clear = says(t, i) or nisba(t, i)
        if not clear and not both and not (kind in NEED and i in met and re.search("(?:^| )[وف]?(?:بها|به|هناك|هنالك)(?: |$)", t)): continue
        if hold(ev, who, i): continue
        year = year or (told.get(t) or {}).get("year")
        mine = the_year(t, born, died); full = [y for y, f in years(t) if f]
        if kind not in ("died", "buried") and DIES.search(t) or kind != "born" and BORN.search(t): mine = None if mine != year or year == died else mine; year = year if year != died and (mine or not years(t)) or kind == "died" else None
        if mine and year and mine != year: year = mine if full else None
        elif not year: year = mine
        if kind not in ("born", "died") and VAGUE.search(t): year = None
        if kind == "died":
            other = [y for y, _ in years(t) if y > 9]
            if other and died % 100 not in [y % 100 for y in other] or full and died not in full and year != died: continue   # another book's year for the same death
            year = died if year == died else None
        if kind == "born":
            if full and born and born not in full: continue
            year = year if year == born else None
        if year and ((born and year < born) or year > died): year = None
        rows.append({"place": i, "kind": kind, "year": year, "words": ev, "entry": source, "what": what.get(t), "main": source == main, "n": n, "t": t, "clear": clear})
    shared = collections.Counter(r["words"] for r in rows if r["year"])
    dated = set()
    for r in rows:
        if r["year"] and shared[r["words"]] > 2:  # one year for a whole list: it is that of the setting out
            if r["words"] in dated: r["year"] = None
            dated.add(r["words"])
    # One birth and one death. The record's own statement of the place decides between two.
    for kind, part in (("born", d["birth"]), ("died", d["death"])):
        mine = [r for r in rows if r["kind"] == kind]
        best = named.get(plain((part or {}).get("place") or "")) or next((r["place"] for r in mine if r["main"]), None) or (mine[0]["place"] if mine else None)
        if mine and best not in [r["place"] for r in mine]: best = mine[0]["place"]
        rows = [r for r in rows if r["kind"] != kind or r["place"] == best]
    # In the life of a man of al-Andalus «al-Jazira» may well be Algeciras.
    if named[plain("الأندلس")] in {r["place"] for r in rows}: rows = [r for r in rows if r["place"] != named[plain("الجزيرة")]]
    # A land is left out when a town in it is told: it is the same stay.
    here = {r["place"] for r in rows}
    rows = [r for r in rows if r["year"] or r["kind"] in ("ruled", "judged", "fought", "died", "born", "buried") or not (LANDS.get(r["place"], set()) & here)]
    # The record's own year of birth or death belongs to that stop, with the words that give it, unless the stop's words name another.
    for kind, part, year in (("born", d["birth"] or {}, born), ("died", rec, died)):
        if part.get("year") != year or part.get("hedged") or part.get("approx"): continue
        for r in [r for r in rows if r["kind"] == kind]:
            if not r["year"] and not any(f and y != year for y, f in years(r["t"])): r["year"] = year
        proof = next((v for v in (part["ev"] if isinstance(part.get("ev"), list) else [part.get("ev")]) if v and clip(v) and not HEDGE.search(plain(v)) and the_year(plain(v), born, died) == year and not hold(v, who)), None)
        r = next((r for r in rows if r["kind"] == kind), None)
        if r and proof and not any(the_year(x["t"], born, died) == year for x in rows if x["kind"] == kind):
            rows.append({**r, "words": proof, "entry": part["src"], "t": plain(proof), "clear": False, "n": 9999})
    for r in rows:  # «about the year…» is no year
        if r["kind"] in ("born", "died") and ABOUT.search(r["t"]): r["year"] = None
    return rows, born, died

ARABIA = {p["id"] for p in P if p["province"] in ("Jazirat al-Arab", "Yemen", "Badiyat al-Arab")} | {named[plain(n)] for n in ("الحجاز", "اليمن")}
def companion(d, died): return died <= 110 and bool({"صحابي", "صحابية"} & set(d["roles"]))
def bounds(who, d, r, born, died):
    """The years between which undated words must fall, where something in them says so."""
    t, lo, hi = r["t"], 0, 9999
    first = companion(d, died)
    if first and died > 11 and PROPHET.search(t) and not NOT_THEN.search(t): hi = 11
    if died < 100:
        for w, y in DAYS.items():
            if named.get(w) == r["place"] and r["kind"] == "fought": lo, hi = y, y
        if r["kind"] == "fought" and plain("الطائف") in t and first: lo, hi = 8, 8
        if r["kind"] == "fought" and first and re.search("فتح مكه(?: |$)", t) and r["place"] == named["مكه"]: lo, hi = 8, 8
        if hi == 9999 and (first and died < 65 or died < 75 and r["place"] not in ARABIA) and (r["kind"] in ("fought", "ruled") and (r["kind"] == "fought" or "خراسان" in t) or r["place"] == named.get("الحيره")): lo = next((y for n, y in FOUGHT.items() if named.get(n) == r["place"]), 0); hi = lo or 9999
        if first and r["place"] == named["المدينه"] and re.search("(?:^| )[وف]?(?:قدم|قدمت|وفد|وفدت)(?: |$)", t) and r["kind"] == "visited" and hi == 9999 and not re.search("عمر|عثمان|معاويه|خلاف", t): hi = 11
        if hi == 9999:
            for rule, a, b in RULE:
                if rule.search(t) and a <= died: lo, hi = a, min(b, died); break
        # Before the conquests no Companion lived beyond Arabia as one.
        if first and hi == 9999 and r["place"] not in ARABIA and died > 14: lo = 13
    if died < 100:
        day = re.search("(?:^| )[وفب]?(?:يوم|عام|وقعه|غزوه|غزاه|الي|كانت|مضت|شهد) (" + "|".join(MENTION) + ")(?: |$)", t)
        if day and r["kind"] != "fought" and died >= MENTION[day[1]] and not (MENTION[day[1]] < 12 and not first): lo = hi = MENTION[day[1]]
        elif lo >= 13 and hi != lo or first and "فتح" in t.split() and r["place"] not in ARABIA: lo = max([lo, *(SINCE.get(n, 0) for n in spelled(r["place"]))]); hi = max(hi, lo)
    m = re.search("(?:وهو|وانا|وله|ولي) (?:ابن )?(.*?)(?: سنه| عاما)", t)
    if m and born:
        n = years("سنه " + m[1])
        if n and 4 < n[0][0] < 100: lo = hi = born + n[0][0]
    if re.search("(?:^| )(?:(?:و?هو|وانا) (?:صبي|طفل|صغير|غلام)|صبيا|طفلا|صغيرا|صغره|صباه)(?: |$)", t): hi = -1  # before all else
    if re.search("(?:به|بها) (?:ابوه|والده)", t) and died > 60: hi = -1
    if re.search("باخره|بالاخره|اخر عمره|اخر امره|في الاخر|اخيرا", t): lo = died
    for i in named_in(who, t):
        if r["kind"] != "died" and ties[who][i] == "teacher" and people[i].get("died"): hi = min(hi, people[i]["died"][1])
    return lo, hi

def open_year(d, g, kind, rows, born, died):
    """A birth or death without a year in its own words: whether the year of the life may not be put there either."""
    rec = d["birth" if kind == "born" else "death"] or {}; year = born if kind == "born" else died
    if any(ABOUT.search(r["t"]) or any(y > 9 and y % 100 != (year or 0) % 100 for y, _ in years(r["t"])) for r in rows): return True
    if rec.get("hedged") or rec.get("approx"): return True
    return kind == "died" and g["died"][0] != g["died"][1] and rec.get("year") != died

AGAIN = re.compile("(?:^| )[وف]?(?:اخر (?:قدماته|قدمه|رحلاته|مره|مقدمه|دخوله)|(?:القدمه|المره|الدفعه|الرحله) (?:الثانيه|الثالثه|الرابعه|الاخيره|الاخره)|(?:قدمها|دخلها|وردها|قدم|دخل|ورد|رحل|حج|عاد)(?: \\S+){0,3} (?:ثانيا|ثانيه|مره اخري|في الاخير))(?: |$)")
BACK = re.compile("(?:^| )[وف]?(?:رجع|رجعت|عاد|عدت|انصرف)(?: \\S+)? (?:الي|ل)")
def order(who, d, rows, born, died):
    kinds = lambda *k: [r for r in rows if r["kind"] in k]
    first, last = kinds("born") + kinds("grew_up"), kinds("died") + kinds("buried")
    mid = [r for r in rows if r not in first and r not in last]
    end = last[0]["place"] if last else None
    if not first:
        home = [r for r in mid if not r["year"] and r["kind"] == "lived" and any(re.search(FROM(n), r["t"]) for n in spelled(r["place"]))]
        first = home[:1]; mid = [r for r in mid if r not in first]
    begun = {r["place"] for r in first}
    # He settled, lived or taught where he died, and it is not where he began: that is the end of the telling.
    late = [r for r in mid if not r["year"] and r["clear"] and (re.search("نزيل", r["t"]) and r["place"] not in begun or
            r["place"] == end and (r["kind"] == "settled" or (r["kind"] in ("lived", "taught") and re.search("استوطن|سكن|الي ان (?:مات|توفي)|حتي (?:مات|توفي)", r["t"]))))]
    if end and any(r["place"] != end for r in late): late = [r for r in late if r["place"] != end] + [r for r in late if r["place"] == end]
    if companion(d, died):  # where a Companion settled last is told last
        rest = [r for r in mid if r["kind"] == "settled" and not r["year"] and r["place"] not in (named["المدينه"], named["مكه"]) and "فتح" not in r["t"].split() and r not in late]
        late = rest[-1:] + late
    # A last visit is another one than the first, and comes after the rest.
    late = [r for r in mid if not r["year"] and AGAIN.search(r["t"]) and r not in late] + late
    late = [r for r in late if not re.search("(?:^| )[وف]?هاجر(?: |$)", r["t"])]
    mid = [r for r in mid if r not in late]
    key, keyed = born or 0, []
    for r in mid:
        if not (r["main"] or r["year"]): continue
        if r["year"]: key = k = r["year"]
        else:
            lo, hi = bounds(who, d, r, born, died); k = min(max(key, lo), hi)
            if lo > key and lo < died: key = lo
            if k == key >= died - 1 and lo < died: k -= .5  # nobody goes on travelling after his last year
        keyed.append([k, r["n"], r])
    keyed.sort(key=lambda k: k[:2]); mid = [r for *_, r in keyed]
    # Nobody returns before he has left: such words follow the next undated stop.
    back = lambda r: re.search(r"(?:^| )[وف]?(?:رجع|رجعت|عاد|عدت|انصرف)(?: \S+)? (?:الي|ل)|(?:^| )[وف]?قفل(?: |$)", r["t"])
    if len(mid) > 1 and not first and mid[0]["t"].startswith("ثم ") and not back(mid[0]): mid[:2] = mid[1::-1]
    elif len(mid) > 1 and not first and back(mid[0]):
        n = 1
        while n < len(mid) and (mid[n]["place"] == mid[0]["place"] or not mid[n]["year"]) and mid[n]["entry"] == mid[0]["entry"]: n += 1
        n = max(n, 2); mid = mid[1:n] + mid[:1] + mid[n:]
    chain, stops = first + mid + late + last, []
    for r in chain:
        s = stops[-1] if stops else None
        # A dated act does not lend its year to a death, nor a death to it.
        clash = s and (len({x["year"] for x in s + [r] if x["year"]}) > 1 or r["kind"] == "died" and any(x["year"] for x in s if x["kind"] not in ("died", "born")))
        # «He came back»: a second visit is not one with the first.
        clash = clash or s and r["kind"] not in ("died", "buried") and bool(AGAIN.search(r["t"]) or BACK.search(r["t"])) != any(AGAIN.search(x["t"]) or BACK.search(x["t"]) for x in s)
        if s and s[0]["place"] == r["place"] and not clash: s.append(r)
        else: stops.append([r])
    # Words from other books, with no year, join a stop at the same place or are left to the town.
    for r in rows:
        if not any(r in s for s in stops):
            s = next((s for s in stops if s[0]["place"] == r["place"]), None)
            if s and not AGAIN.search(r["t"]) and not BACK.search(r["t"]): s.append(r)
    kept, latest = [], 0
    for s in stops:
        year = next((r["year"] for r in s if r["year"]), None)
        if not any(r["clear"] or r["kind"] in NEED for r in s) or (year and year < latest): continue   # two books that contradict each other
        latest = year or latest; kept.append(s)
    return kept

haunts = {}
def towns(i):
    if i not in haunts:
        c = collections.Counter(named.get(plain(x["place"])) for x in (lives.get(i) or {"places": []})["places"] if not x.get("hedged") and named.get(plain(x["place"])) and says(plain(x["ev"]), named[plain(x["place"])]))
        haunts[i] = [t for t, _ in c.most_common(8)]
    return haunts[i]
def met_there(who, r):
    """People named in the part of the words that speaks of this place («by X in Wasit, by Y in Mecca»)."""
    parts = [plain(c) for c in re.split("[،؛.]", r["words"])]; parts = [c for c in parts if c]
    where = [{i for i in at if i in names and says(c, i)} for c in parts]
    first = bool(where and where[0])  # «in X: A, and B», or «A, and B in X»
    out_ = []
    for k, c in enumerate(parts):
        near_by = where[k] or next((w for w in (reversed(where[:k]) if first else where[k + 1:]) if w), set())
        if near_by and r["place"] not in near_by and not any(within(r["place"], x) for x in near_by): continue
        out_ += [i for i in named_in(who, c) if i not in out_]
        for i in named_in(who, c): short[who, r["t"], i] = short[who, c, i]
    return out_
def meets(who, stops, born, died):
    """For each stop, who was met there. Someone told of at two stops is counted at the likelier one."""
    all_ = []
    for n, s in enumerate(stops):
        year = next((r["year"] for r in s if r["year"]), None)
        for r in s:
            if r["kind"] in ("born", "died", "buried") or DENIED.search(r["t"]): continue
            for i in met_there(who, r):
                if alive_together(i, born, died, year) and (not short[who, r["t"], i] or known_there(i, r["place"])): all_.append((r["place"] in (home_of.get(i), *towns(i)), n, i, r))
    out_, seen = [[] for _ in stops], set()
    for _, n, i, r in sorted(all_, key=lambda x: (not x[0], x[1])):
        if i in seen or len(out_[n]) == 5: continue
        seen.add(i); g = people[i]
        out_[n].append({"id": i, "ar": g.get("known") or g["name"], "en": g.get("en") or g.get("known") or g["name"], **gazetteer.death(g, lives.get(i)), "home": home_of.get(i),
                        "relation": ties[who][i], "placeStated": True, "quote": {"ar": r["words"], "entry": r["entry"]}, "about": card(i), "towns": towns(i)})
    return out_

def write(name, what): json.dump(what, open(tmp / name, "w"), ensure_ascii=False, separators=(",", ":"))
def onroad(d):
    """All his words that may tell of a road, with the year of each."""
    for part in ("places", "events", "met"):
        for x in d[part]:
            for ev in x["ev"] if isinstance(x.get("ev"), list) else [x.get("ev")]:
                if ev and clip(ev) and not x.get("hedged") and not HEDGE.search(plain(ev)) and not harsh(plain(ev), by_hand): yield x.get("year"), {"ar": ev, "entry": x["src"]}

tmp = Path(tempfile.mkdtemp(dir=out.parent, prefix=".journeys-"))
index, tally, hows = [], collections.Counter(), collections.Counter()
hand = "tk-5059"
j = json.load(open(out / f"{hand}.json"))
for a, b in zip(j["stops"], j["stops"][1:]):
    if not b["leg"]: continue
    for k in ("via", "words", "how", "with", "sky"): b["leg"].pop(k, None)
    fresh = leg(a["place"], b["place"]); told = tell(a["place"], b["place"], b["quotes"] + a["quotes"])
    if "via" in fresh and not fresh.get("guess"): b["leg"]["via"] = fresh["via"]
    if told: b["leg"].update({"words": told[0], **({"how": told[1]} if told[1] else {}), **({"with": told[0]} if told[3] else {})})
write(f"{hand}.json", j)
index.append([hand, j["ar"], j["en"], j["born"], j["died"], len(j["stops"]), sum((s["leg"] or {}).get("km", 0) for s in j["stops"]), people[hand]["books"], at[j["stops"][0]["place"]]])

WEIGHT = {"died": 9, "born": 8, "imprisoned": 7, "ruled": 6, "judged": 6, "fought": 5, "buried": 5, "studied": 4, "taught": 3}
for who, d in lives.items():
    g = people.get(who)
    if who == hand or not g or not g.get("died") or d.get("mixed") or not re.fullmatch(r"[\w-]{1,80}", who): continue
    rows, born, died = events(who, d, g)
    stops = order(who, d, rows, born, died)
    if len({s[0]["place"] for s in stops}) < 3: continue
    stops = stops[:18] if len(stops) <= 18 else stops[:17] + stops[-1:]
    # The words may give the town he set out from: he was there, so it is a stop.
    said, visits = list(onroad(d)), collections.Counter(s[0]["place"] for s in stops)
    def more(s):
        """His other words about reaching this place: of the very year if the stop has one, and undated if it has none."""
        year, use = next((r["year"] for r in s if r["year"]), None), []
        for y, q in said:
            t = plain(q["ar"]); y = y or the_year(t, born, died)
            if q["ar"] not in [r["words"] for r in s] and y == year and (year or visits[s[0]["place"]] == 1 and not years(t)) and not re.search("بعد ال\\w+ين(?: |$)", t) and not re.search(rf"[،.] ?[وف]?نزل على", q["ar"]): use.append(q)
        return use
    full = stops[:1]
    for s in stops[1:]:
        a, b = full[-1][0]["place"], s[0]["place"]
        told = tell(a, b, [{"ar": r["words"], "entry": r["entry"]} for r in s], more(s), who) if a != b else None
        if told and (told[1] or told[3]) and told[2] in at and told[2] != a and not within(told[2], a) and s[0]["kind"] not in ("died", "buried"):
            q = told[0]; full.append([{"place": told[2], "kind": "visited", "year": None, "words": q["ar"], "entry": q["entry"], "what": None, "main": True, "n": -1, "t": plain(q["ar"]), "clear": True}])
        full.append(s)
    stops = full
    made, last, met = [], None, meets(who, stops, born, died)
    for s, there in zip(stops, met):
        place = s[0]["place"]
        lead = max(s, key=lambda r: (r["kind"] == "died", bool(r["year"]), r["clear"], WEIGHT.get(r["kind"], 1)))
        quotes = []
        for r in sorted(s, key=lambda r: r is not lead):
            if r["words"] not in [q["ar"] for q in quotes]: quotes.append({"ar": r["words"], "entry": r["entry"]})
        year, note = next((r["year"] for r in s if r["year"]), None), lead["what"] or next((r["what"] for r in s if r["what"] and r["year"] == lead["year"]), None)
        km = {"km": 0, "line": []}
        if last and last["place"] != place:
            km = road(last["place"], place, tell(last["place"], place, quotes, more(s), who), listed(last["place"], place, quotes, last["quotes"]))
            if lead["kind"] == "buried":  # he was carried there
                for k in ("how", "with", "sky"): km.pop(k, None)
        made.append({"place": place, "look": look(place, died), "year": year, "kind": lead["kind"],
                     "title": None, "text": note_of(note, who), "quotes": quotes[:5], "people": there, "leg": km if last else None,
                     **({"yearOpen": True} if year is None and lead["kind"] in ("born", "died") and open_year(d, g, lead["kind"], [r for r in s if r["kind"] == lead["kind"]], born, died) else {})})
        last = made[-1]
        if km["line"]: hows[km.get("how", "words" if "words" in km else "-")] += 1; hows.update(k for k in ("with", "guess", "sky") if k in km)
    km = sum((s["leg"] or {}).get("km", 0) for s in made)
    write(f"{who}.json", {"id": who, "ar": g.get("known") or g["name"], "en": g.get("en") or g.get("known") or g["name"], "born": born, "died": died, **({"female": True} if g.get("female") else {}),
               "about": card(who), "stops": made})
    index.append([who, g.get("known") or g["name"], g.get("en") or "", born or 0, died, len(made), km, g["books"], at[made[0]["place"]]])
    tally[len(made)] += 1
index[1:] = sorted(index[1:], key=lambda r: (-r[7], -r[5]))
write("people.json", index)
world.pop("people", None)  # nobody reads it, and it is half the file
write("world.json", world)

# ---- what each town remembers
can = {r[0] for r in index}
here = collections.defaultdict(list)
for who, d in lives.items():
    g = people.get(who)
    if not g or not g.get("died") or d.get("mixed"): continue
    rows, born, died = events(who, d, g); mine = {}
    for r in rows:
        if r["kind"] != "buried" and r["clear"] and (r["place"] not in mine or (r["year"] and not mine[r["place"]]["year"])): mine[r["place"]] = r
    for r in mine.values(): here[at[r["place"]]].append([who, g.get("known") or g["name"], g.get("en") or "", born or 0, died, r["kind"], r["year"] or 0, r["words"], r["entry"], int(who in can), g["books"]])
for n, rows in here.items():
    # The best known of every quarter century, so that no age of a great city is left empty.
    rows.sort(key=lambda r: -r[10]); count, keep = collections.Counter(), []
    for r in rows:
        if count[r[4] // 25] < 36: count[r[4] // 25] += 1; keep.append(r[:10])
    write(f"at-{n}.json", keep)

# People whose id is no more: another record now holds them. Addresses and saved progress may still carry the old id.
seen_ids = json.load(open(out / "aliases.json")) if (out / "aliases.json").exists() else {}
for f in (root / "data/rijal/local/journeys/aliases.json", root / "data/rijal/local/export/graph.json"):
    if f.exists():
        kept = json.load(open(f)); seen_ids.update(dict.fromkeys((p["id"] for p in kept["people"]) if "people" in kept else kept))
gone, now = {i for i in seen_ids if i not in people}, {}
for p in lines("map-people"):
    for i in {*(p.get("also") or ()), *(e[0] for e in p.get("entries") or ())} & gone: now.setdefault(i, set()).add(p["id"])
write("aliases.json", {i: next(iter(to)) for i, to in sorted(now.items()) if len(to) == 1})

# For a person to read: what was held back.
with open(tmp / "held.tsv", "w") as f:
    f.write("what\treason\twords\twhere (person@place)\n")
    for (why, words), where in sorted(held.items()): f.write(f"held\t{why}\t{words}\t{' '.join(sorted(where))}\n")
    for who, words in sorted(no_card.items()): f.write(f"held\tsummary\t{words}\t{who}\n")
os.replace(tmp / "held.tsv", out.parent / "held-quotes.tsv")
# The page may be reading, and positions in `places` may have changed: the whole folder is changed at once.
os.chmod(tmp, 0o755); old = Path(f"{tmp}-old")
os.rename(out, old); os.rename(tmp, out); shutil.rmtree(old)
print(len(doubts), "births left out;", len(held), "quotes or notes and", len(no_card), "summaries held back;", len(index), "journeys;", sorted(tally.items()), "\nlegs", hows, "\ntowns", len(here), "largest", max(map(len, here.values())))

if os.environ.get("RIJAL_DOUBTS"): json.dump(doubts, open(os.environ["RIJAL_DOUBTS"], "w"), ensure_ascii=False)
