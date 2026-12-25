"""The lands and events around a life, for public/rijal/history.

usage: build-history.py <cliopatria.geojson> <public/rijal/history>

Reads the Seshat project's Cliopatria (address and terms in public/rijal/history/CREDITS.md) and writes realms.json;
reads build-history.events.json beside this file (longitude, latitude) and writes events.json (map pixels).
Years become AH. Shapes are clipped to the map, simplified, and joined where they hardly change.
Needs numpy and pillow. The map is that of relief_prep.py: Web Mercator, 4096 x 2560 pixels at zoom 6.
"""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

X0, Y0, T, W, H, WORLD = 30, 22, 256, 4096, 2560, 64 * 256
FIRST, LAST = 1, 950
OFF = 4.5      # how far, in map pixels, a simplified line may stray
SMALL = 200    # pieces with less area than this, in map pixels, are left out
SAME = 0.91    # two shapes that share this much become one; less for the Christian north, which is only the edge of this picture
EDGE = {"byzantium": .86, "franks": .7, "aragon": .7, "castile": .75, "leon": .75, "khazar": .7, "spain": .7, "goldenhorde": .75}

def px(lon, lat):
    s = math.sin(math.radians(max(-80, min(80, lat))))
    return ((lon + 180) / 360 * WORLD - X0 * T, (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * WORLD - Y0 * T)

def ah(ce):
    """The AH year in which most of this CE year falls."""
    return max(FIRST, round((ce + .5 - 622.54) / .970224 + .5))

# name in the data: id, English, Arabic, first and last AH year where history is more exact than the data's steps.
REALMS = {
    "Eastern Roman Empire": ("byzantium", "Byzantine Empire", "الدولة البيزنطية", None, 11),
    "Byzantine Empire": ("byzantium", "Byzantine Empire", "الدولة البيزنطية", 12, 857),
    "Sasanian Empire": ("sasanian", "Sasanian Empire", "الدولة الساسانية", None, 31),
    "Rashidun Caliphate": ("rashidun", "Rashidun Caliphate", "الخلافة الراشدة", 11, 40),
    "Umayyad Caliphate": ("umayyad", "Umayyad Caliphate", "الخلافة الأموية", 41, 132),
    "Abbasid Caliphate": ("abbasid", "Abbasid Caliphate", "الخلافة العباسية", None, 656),
    "Abbasid Caliphate/Buyid Dynasty": ("buyid", "Buyids", "بنو بويه", None, None),
    "Buyid Dynasty": ("buyid", "Buyids", "بنو بويه", None, 447),
    "Emirate of Córdoba": ("cordoba", "Umayyads of Cordoba", "الدولة الأموية في الأندلس", 138, 316),
    "Caliphate of Córdoba": ("cordoba", "Umayyads of Cordoba", "الدولة الأموية في الأندلس", 317, 422),
    "(Taifas of Iberia)": ("taifas", "Taifa kingdoms", "ملوك الطوائف", None, None),
    "Idrisids": ("idrisid", "Idrisids", "الأدارسة", 172, 375),
    "Aghlabid Dynasty": ("aghlabid", "Aghlabids", "الأغالبة", 184, 296),
    "Rustamid Dynasty": ("rustamid", "Rustamids", "الرستميون", 160, 296),
    "Emirate of Sicily": ("sicily", "Muslim Sicily", "صقلية الإسلامية", None, None),
    "Emirate of Crete": ("crete", "Emirate of Crete", "إمارة إقريطش", None, 350),
    "Tulunids": ("tulunid", "Tulunids", "الطولونيون", 254, 292),
    "Hamdanid Emirates": ("hamdanid", "Hamdanids", "الحمدانيون", None, None),
    "Saffarid Dynasty": ("saffarid", "Saffarids", "الصفاريون", None, 287),
    "Samanid Empire": ("samanid", "Samanids", "السامانيون", None, 389),
    "Ziyarid Dynasty": ("ziyarid", "Ziyarids", "الزياريون", None, None),
    "Ziyadid Dynasty": ("ziyadid", "Ziyadids of Zabid", "بنو زياد في زبيد", None, None),
    "Qarmatians": ("qarmatian", "Qarmatians of al-Ahsa", "قرامطة الأحساء", None, None),
    "Fatimid Caliphate": ("fatimid", "Fatimids", "الدولة الفاطمية", 297, 567),
    "Zirid Dynasty": ("zirid", "Zirids", "الزيريون", None, None),
    "Hammadid Dynasty": ("hammadid", "Hammadids", "الحماديون", None, None),
    "Uqaylid Dynasty": ("uqaylid", "Uqaylids", "العقيليون", None, None),
    "Ghaznavid Empire": ("ghaznavid", "Ghaznavids", "الغزنويون", None, None),
    "Kara-Khanids": ("karakhanid", "Karakhanids", "القراخانيون", None, None),
    "Eastern Kara-Khanids": ("karakhanid-east", "Eastern Karakhanids", "القراخانيون الشرقيون", None, None),
    "Western Karakhanid Khanate": ("karakhanid-west", "Western Karakhanids", "القراخانيون الغربيون", None, None),
    "Seljuk Dynasty": ("seljuk", "Seljuks", "السلاجقة", 429, None),
    "Great Seljuk Empire": ("seljuk", "Seljuks", "السلاجقة", None, None),
    "Sultanate of Rum": ("rum", "Seljuks of Rum", "سلاجقة الروم", None, None),
    "Khwarezmid Dynasty": ("khwarazm", "Khwarazmshahs", "الخوارزميون", None, None),
    "Khwarezmid Empire": ("khwarazm", "Khwarazmshahs", "الخوارزميون", None, 628),
    "Kara-Khitans": ("karakhitay", "Qara Khitai", "القراخطائيون", None, None),
    "Ghurid Dynasty": ("ghurid", "Ghurids", "الغوريون", None, None),
    "Zengid Dynasty": ("zengid", "Zengids", "الزنكيون", None, None),
    "Ayyubid Sultanate": ("ayyubid", "Ayyubids", "الأيوبيون", 570, 658),
    "Kingdom of Jerusalem": ("jerusalem", "Kingdom of Jerusalem (Crusaders)", "مملكة بيت المقدس الصليبية", 492, 690),
    "County of Edessa": ("edessa", "County of Edessa (Crusaders)", "إمارة الرها الصليبية", 491, None),
    "Principality of Antioch": ("antioch", "Principality of Antioch (Crusaders)", "إمارة أنطاكية الصليبية", 491, 666),
    "County of Tripoli": ("tripoli", "County of Tripoli (Crusaders)", "إمارة طرابلس الصليبية", None, 688),
    "Armenian Kingdom of Cilicia": ("cilicia", "Armenian Cilicia", "أرمينية الصغرى في قيليقية", None, None),
    "Almoravid Dynasty": ("almoravid", "Almoravids", "المرابطون", None, 541),
    "Almohad Caliphate": ("almohad", "Almohads", "الموحدون", None, 668),
    "Marinid Sultanate": ("marinid", "Marinids", "المرينيون", None, 869),
    "Wattasid Dynasty": ("wattasid", "Wattasids", "الوطاسيون", None, None),
    "Zayyanid Dynasty": ("zayyanid", "Zayyanids of Tlemcen", "الزيانيون في تلمسان", None, None),
    "Hafsid Dynasty": ("hafsid", "Hafsids", "الحفصيون", None, None),
    "Emirate of Granada": ("granada", "Nasrids of Granada", "بنو نصر في غرناطة", 635, 897),
    "Kingdom of Asturias": ("asturias", "Kingdom of Asturias", "مملكة أشتورية", None, None),
    "Kingdom of León": ("leon", "Kingdom of León", "مملكة ليون", None, None),
    "Kingdom of Castile": ("castile", "Castile", "قشتالة", None, None),
    "Crown of Castile": ("castile", "Castile", "قشتالة", None, None),
    "Crown of Aragon": ("aragon", "Aragon", "أراغون", None, None),
    "Kingdom of Portugal": ("portugal", "Portugal", "البرتغال", None, None),
    "Kingdom of Spain": ("spain", "Spain", "إسبانيا", None, None),
    "Visigothic Kingdom": ("visigoth", "Visigothic Kingdom", "مملكة القوط الغربيين", None, 92),
    "Kingdom of the Franks": ("franks", "Kingdom of the Franks", "مملكة الفرنجة", None, None),
    "Mamluk Sultanate": ("mamluk", "Mamluks", "المماليك", 648, 922),
    "Mongol Empire": ("mongol", "Mongol Empire", "الدولة المغولية", None, None),
    "Ilkhanate": ("ilkhanid", "Ilkhanids", "الإيلخانيون", None, None),
    "Golden Horde": ("goldenhorde", "Golden Horde", "القبيلة الذهبية", None, None),
    "Chagatai Khanate": ("chagatai", "Chagatai Khanate", "خانية جغتاي", None, None),
    "Rasulid Dynasty": ("rasulid", "Rasulids of Yemen", "بنو رسول في اليمن", None, None),
    "Tahirid Sultanate": ("tahirid-yemen", "Tahirids of Yemen", "بنو طاهر في اليمن", None, None),
    "Jalayirid Sultanate": ("jalayirid", "Jalayirids", "الجلائريون", None, None),
    "Muzaffarids": ("muzaffarid", "Muzaffarids", "المظفريون", None, None),
    "Kartids": ("kartid", "Kartids of Herat", "آل كرت في هراة", None, None),
    "Timurid Empire": ("timurid", "Timurids", "التيموريون", None, 912),
    "Qara Qoyunlu": ("qaraqoyunlu", "Qara Qoyunlu", "القراقويونلو", None, None),
    "Aq Qoyunlu": ("aqqoyunlu", "Aq Qoyunlu", "الآق قويونلو", None, None),
    "Ottoman Empire": ("ottoman", "Ottomans", "الدولة العثمانية", None, None),
    "Safavid Dynasty": ("safavid", "Safavids", "الصفويون", 907, None),
    "Shaybanids": ("uzbek", "Shaybanid Uzbeks", "الأوزبك الشيبانيون", None, None),
    "Khanate of Bukhara": ("uzbek", "Shaybanid Uzbeks", "الأوزبك الشيبانيون", None, None),
    "(Delhi Sultanate)": ("delhi", "Delhi Sultanate", "سلطنة دلهي", None, 932),
    "Mughal Empire": ("mughal", "Mughals", "مغول الهند", 932, None),
    "Sind-Habbari Dynasty": ("habbari", "Habbarids of Sind", "الهباريون في السند", None, None),
    "Western Göktürks": ("goturk", "Western Turks", "الترك الغربيون", None, None),
    "Türgesh": ("turgesh", "Türgesh", "الترك التركش", None, None),
    "Turk Shahis": ("turkshahi", "Turk Shahis of Kabul", "شاهات كابل الترك", None, None),
    "Khazaria": ("khazar", "Khazars", "الخزر", None, None),
}
REALMS["Nicaean Empire"] = ("nicaea", "Byzantines of Nicaea", "بيزنطيو نيقية", None, 659)

# Pieces that are plainly wrong for their years, as (lon, lat) of their middle: Yemen and Oman were no longer Sasanian,
# Sivas not yet Ottoman, and Austria was only under the same king as Spain.
WRONG = {
    "sasanian": lambda lon, lat, year: year >= 8 and lat < 26,
    "ottoman": lambda lon, lat, year: year < 797 and lon > 34,
    "spain": lambda lon, lat, year: lat > 44.5,
}
# After 648 Egypt was the Mamluks' and Syria, until 658, still the Ayyubids'. The data has the two the other way round.
# Egypt went back to the Abbasids in 292, a few years before the data says so.
SWAP = {("Abbasid Caliphate", 900): ("Abbasid Caliphate", 900, 905), ("Abbasid Caliphate", 911): ("Abbasid Caliphate", 906, 921),
        ("Ayyubid Sultanate", 1241): ("Mamluk Sultanate", 1250, 1259), ("Mamluk Sultanate", 1241): ("Ayyubid Sultanate", 1251, 1260)}
SKIP = {("Mamluk Sultanate", 1250), ("Rashidun Caliphate", 656), ("Rashidun Caliphate", 661), ("Umayyad Caliphate", 656), ("Umayyad Caliphate", 661),
        ("Umayyad Caliphate", 751), ("Umayyad Caliphate", 755)}

def clip(ring):
    for axis, edge, more in ((0, 0, True), (0, W, False), (1, 0, True), (1, H, False)):
        out = []
        for a, b in zip(ring, ring[1:] + ring[:1]):
            ina, inb = ((a[axis] >= edge) == more or a[axis] == edge), ((b[axis] >= edge) == more or b[axis] == edge)
            if ina: out.append(a)
            if ina != inb:
                t = (edge - a[axis]) / (b[axis] - a[axis])
                q = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
                q[axis] = edge
                out.append(q)
        ring = out
        if len(ring) < 3: return []
    return ring

def thin(pts):
    """Douglas-Peucker on an open line."""
    keep, todo = {0, len(pts) - 1}, [(0, len(pts) - 1)]
    p = np.array(pts)
    while todo:
        i, j = todo.pop()
        if j - i < 2: continue
        d, q = p[j] - p[i], p[i + 1:j] - p[i]
        n = float(np.hypot(*d))
        far = np.abs(q[:, 0] * d[1] - q[:, 1] * d[0]) / n if n else np.hypot(q[:, 0], q[:, 1])
        k = int(far.argmax())
        if far[k] > OFF: keep.add(i + 1 + k); todo += [(i, i + 1 + k), (i + 1 + k, j)]
    return [pts[i] for i in sorted(keep)]

area = lambda r: abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:] + r[:1]))) / 2

def middle(r):
    x, y = sum(q[0] for q in r) / len(r) + X0 * T, sum(q[1] for q in r) / len(r) + Y0 * T
    return x / WORLD * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / WORLD))))

def shape(geometry):
    out = []
    for part in (geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]):
        for i, ring in enumerate(part):
            r = clip([list(px(*q[:2])) for q in ring[:-1]])
            if len(r) < 3 or area(r) < SMALL * (4 if i else 1): continue
            far = max(range(len(r)), key=lambda k: math.dist(r[0], r[k]))
            half = thin(r[:far + 1])[:-1] + thin(r[far:] + r[:1])[:-1]
            r = [[round(x), round(y)] for x, y in half]
            r = [q for k, q in enumerate(r) if q != r[k - 1]]
            if len(r) > 2: out.append(r)
    return out

def flat(ring):
    """x, y, then steps from one point to the next: half the size. history.ts undoes it."""
    return [*ring[0], *(b[i] - a[i] for a, b in zip(ring, ring[1:]) for i in (0, 1))]

def raster(rings):
    im = Image.new("L", (W // 4, H // 4)); d = ImageDraw.Draw(im)
    a = np.zeros((H // 4, W // 4), bool)
    for r in rings:
        im.paste(0, (0, 0, *im.size)); d.polygon([(x / 4, y / 4) for x, y in r], fill=1)
        a ^= np.asarray(im, bool)
    return a

def realms(source):
    rows = {}
    # The data goes on calling these lands Abbasid after the Buyids took Baghdad: Egypt, Syria and the Hijaz were the Ikhshidids'.
    REALMS["Ikhshidids"] = ("ikhshidid", "Ikhshidids", "الإخشيديون", 335, 358)
    for f in json.load(open(source))["features"]:
        p = f["properties"]
        if p["Name"] in REALMS and f["geometry"] and ah(p["ToYear"]) >= FIRST and ah(p["FromYear"]) <= LAST and p["ToYear"] >= 622 and (p["Name"], p["FromYear"]) not in SKIP:
            if (p["Name"], p["FromYear"]) in SWAP:
                name, a, b = SWAP[p["Name"], p["FromYear"]]
                rows.setdefault(name, []).append((a, b, f["geometry"])); continue
            rows.setdefault("Ikhshidids" if p["Name"] == "Abbasid Caliphate" and 947 <= p["FromYear"] < 1000 else p["Name"], []).append((p["FromYear"], p["ToYear"], f["geometry"]))
    missing = REALMS.keys() - rows.keys()
    if missing: sys.exit(f"not in the data: {missing}")
    out = []
    for name, (id, en, ar, first, last) in REALMS.items():
        spans = []
        for a, b, g in sorted(rows[name], key=lambda r: r[0]):
            rings = [r for r in shape(g) if id not in WRONG or not WRONG[id](*middle(r), ah(a))]
            if not rings: continue
            now = raster(rings)
            a, b = ah(a), min(LAST, ah(b))
            if spans:
                old = spans[-1]
                a = max(a, old["to"] + 1) if a <= old["to"] + 2 else a
                if a == old["to"] + 1 and (now & old["now"]).sum() >= EDGE.get(id, SAME) * (now | old["now"]).sum():
                    old["to"] = b; continue
                if a <= old["to"] + 2: old["to"] = a - 1
            if a <= b: spans.append({"from": a, "to": b, "rings": rings, "now": now})
        if first: spans = [s for s in spans if s["to"] >= first]; spans[0]["from"] = first
        if last: spans = [s for s in spans if s["from"] <= last]; spans[-1]["to"] = last
        out += [{"id": f"{id}-{s['from']}", "name": {"ar": ar, "en": en}, "from": s["from"], "to": s["to"], "rings": [flat(r) for r in s["rings"]]} for s in spans]
    ids = [r["id"] for r in out]
    if len(ids) != len(set(ids)): sys.exit(f"twice: {[i for i in ids if ids.count(i) > 1]}")
    return sorted(out, key=lambda r: (r["from"], r["id"]))

def events():
    out = json.load(open(Path(__file__).with_name("build-history.events.json")))
    held = [e["id"] for e in out if "hold" in e]  # "hold": why it may not be shown yet
    if held: print("held back:", *held)
    out = [e for e in out if "hold" not in e]
    for e in out:
        if "at" in e: e["at"] = [round(c) for c in px(*e["at"])]
        e.pop("ce"), e.pop("also", None)  # the CE year the source gives, and the second page it was checked against
    return sorted(out, key=lambda e: e["year"])

def write(path, rows):
    path.write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n")
    print(path, len(rows), path.stat().st_size)

if __name__ == "__main__":
    if len(sys.argv) != 3: sys.exit(__doc__)
    out = Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
    write(out / "realms.json", realms(sys.argv[1]))
    write(out / "events.json", events())
