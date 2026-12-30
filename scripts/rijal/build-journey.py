"""Builds data/rijal/local/journeys/ from the narrator pipeline's files.

usage: build-journey.py <folder with map/ and export/> <al-Thurayya places.geojson> <output folder>

The page only knows the shape in lib/rijal/journey.ts. When a better source
arrives, write another builder for the same shape and nothing else changes.

The stops are planned by hand in data/rijal/local/first-journey.json. A quote is
found in the record by its opening words and copied from there. One
that is not found stops the build, so no quotation can be made up here. The
short sentences beside the quotes are ours, and are shown as unreviewed.
"""
import collections, heapq, json, math, sys, zlib
from pathlib import Path

import gazetteer
from harsh import summary

src, names_file, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
root = Path(__file__).resolve().parents[2]
# The plan holds opening words of the sources, so it is never in the repository.
PLAN = root / "data/rijal/local/first-journey.json"
if not PLAN.exists():
    sys.exit(f"Missing {PLAN}: the stops of the first journey, planned by hand. It is not in the repository because it holds words of the sources. "
             "Copy it from the machine or the backup that has it. Its form: id, born, died, on_road {place: road node}, and stops [{place, look, year, title, text, quotes: [opening words], people: [{id, quote, placeStated, relation}]}].")
plan = json.load(open(PLAN, encoding="utf-8"))
out.mkdir(parents=True, exist_ok=True)
T, X0, Y0, WORLD = 256, 30, 22, 64 * 256

def px(lon, lat):
    s = math.sin(math.radians(lat))
    return [round((lon + 180) / 360 * WORLD - X0 * T, 1), round((0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * WORLD - Y0 * T, 1)]

places = gazetteer.places(src)
latin = {f["properties"]["cornuData"]["cornu_URI"]: f["properties"]["cornuData"]["toponym_translit"]
         for f in json.load(open(names_file))["features"] if f["properties"].get("cornuData")}
KNOWN = {"BUKHARA_644E398N_S": "Bukhara", "BALKH_668E367N_S": "Balkh", "MARW_621E376N_S": "Marw", "NAYSABUR_587E361N_S": "Nishapur",
         "RAYY_515E356N_S": "Rayy", "BAGHDAD_443E333N_S": "Baghdad", "BASRA_477E304N_S": "Basra", "KUFA_443E320N_S": "Kufa",
         "MAKKA_398E213N_S": "Mecca", "MADINA_396E244N_S": "Medina", "FUSTAT_312E300N_S": "Fustat", "DIMASHQ_363E335N_S": "Damascus",
         "SAMARQAND_670E396N_S": "Samarkand", "region:مصر": "Egypt", "region:الشام": "Syria (al-Sham)", "x:خرتنك": "Khartank"}
latin.update(KNOWN)
towns = [(f["properties"]["cornuData"]["region_code"], *px(float(f["properties"]["cornuData"]["coord_lon"]), float(f["properties"]["cornuData"]["coord_lat"])))
         for f in json.load(open(names_file))["features"] if f["properties"].get("cornuData") and f["properties"]["cornuData"]["region_code"] != "NoRegion"]
def province(p):
    x, y = px(p["lon"], p["lat"])
    return min(towns, key=lambda t: (t[1] - x) ** 2 + (t[2] - y) ** 2)[0]
graph = json.load(open(src / "export/graph.json"))["people"]
by_id = {p["id"]: p for p in graph}

def detail(i):
    return json.load(open(src / f"export/detail/{zlib.crc32(i.encode()) % 2048:04}.json"))[i]

# ---- the world: every person with a home town and a year of death
order = list(places); home_of = gazetteer.homes(src, graph, places)
at = {i: n for n, i in enumerate(order)}
lights = []
lives = {d["person"]: d for d in map(json.loads, open(src / "map/map-lives.jsonl"))}
for p in graph:
    if p["id"] in home_of and p.get("died"): lights += [at[home_of[p["id"]]], p.get("born") or 0, gazetteer.death(p, lives.get(p["id"]))["died"]]
json.dump({
    "places": [{"id": i, "ar": places[i]["name"], "en": latin.get(i) or places[i]["name"], "at": px(places[i]["lon"], places[i]["lat"]),
                "region": places[i]["kind"] == "region", "province": province(places[i]), "people": places[i]["people"]} for i in order],
    "lights": lights,
}, open(out / "world.json", "w"), ensure_ascii=False, separators=(",", ":"))

# ---- roads
roads = json.load(open(root / "public/rijal/world/roads.json"))
node = {n: i for i, n in enumerate(roads["nodes"])}
near = collections.defaultdict(list)
for metres, a, b, pts in roads["lines"]:
    near[a].append((b, metres, pts))
    near[b].append((a, metres, [c for k in range(len(pts) - 2, -1, -2) for c in pts[k:k + 2]]))

def road(a, b):
    best, queue = {a: (0, None, None)}, [(0, a)]
    while queue:
        cost, u = heapq.heappop(queue)
        if u == b:
            break
        if cost > best[u][0]:
            continue
        for v, w, pts in near[u]:
            if cost + w < best.get(v, (math.inf,))[0]:
                best[v] = (cost + w, u, pts)
                heapq.heappush(queue, (cost + w, v))
    legs, u = [], b
    while best[u][1] is not None:
        legs.append(best[u][2]); u = best[u][1]
    return best[b][0] / 1000, [c for leg in reversed(legs) for c in leg]

# ---- the first journey, planned by hand
WHO = plan["id"]
record = detail(WHO)
life = lives[WHO]
said = []
def collect(x):
    if isinstance(x, dict):
        for q in ([x["ev"]] if isinstance(x.get("ev"), str) else x.get("ev") or []):
            said.append((q, x.get("src") if str(x.get("src", "")).startswith("siyar-v") else x.get("entry") or x.get("src")))
        for v in x.values(): collect(v)
    elif isinstance(x, list):
        for v in x: collect(v)
collect(life)
def quote(opening):
    for q, entry in said:
        if q.startswith(opening):
            return {"ar": q, "entry": entry}
    sys.exit(f"not in the record: {opening}")

def person(i, opening, stated=True, relation="teacher"):
    g, d = by_id[i], detail(i)
    l = lives.get(i) or {}
    towns = collections.Counter()
    for p in d.get("places") or []:
        if p["place"] in at: towns[p["place"]] += len(p["from"])
    return {"id": i, "ar": g.get("known") or g["name"], "en": g.get("en") or g["name"], **gazetteer.death(g, l),
            "home": home_of.get(i), "relation": relation, "placeStated": stated, "quote": quote(opening),
            "about": summary(l), "towns": [t for t, _ in towns.most_common(8)]}

# Two people whose years rule each other out never met, whatever the plan says.
apart = {r["student"] if r["teacher"] == WHO else r["teacher"] for r in map(json.loads, open(src / "map/map-relations.jsonl")) if r["dates"] is False and WHO in (r["teacher"], r["student"])}
find = lambda text: next(p["id"] for p in graph if text in (p.get("known") or "") or text in p["name"])
ON_ROAD, stops = plan["on_road"], plan["stops"]
built, last = [], None
for s in stops:
    here = places[s["place"]]
    leg = None
    if last:
        km, pts = road(node[ON_ROAD.get(last, last)], node[ON_ROAD.get(s["place"], s["place"])])
        leg = {"km": round(km), "line": pts + (px(here["lon"], here["lat"]) if s["place"].startswith("x:") else [])}
    met = []
    for p in s["people"]:
        who = find(p["id"][1:]) if p["id"].startswith("?") else p["id"]
        assert who in by_id, who
        if who in apart: sys.exit(f"{who}: the years of the two rule out a meeting")
        met.append(person(who, p["quote"], p["placeStated"], p["relation"]))
    built.append({"place": s["place"], "look": s["look"], "year": s["year"], "title": s["title"], "text": s["text"],
                  "quotes": [quote(q) for q in s["quotes"]], "people": met, "leg": leg})
    last = s["place"]
me = by_id[WHO]
json.dump({"id": WHO, "ar": me["known"], "en": me["en"], "born": plan["born"], "died": plan["died"], "about": summary(life), "stops": built},
          open(out / f"{WHO}.json", "w"), ensure_ascii=False, separators=(",", ":"))
print(len(lights) // 3, "lights;", len(built), "stops;", sum(s["leg"]["km"] for s in built if s["leg"]), "km")
for s in built:
    print(s["year"], s["title"]["en"], s["leg"] and s["leg"]["km"], [(p["id"], p["ar"], p["died"], len(p["towns"]), bool(p["about"]["ar"])) for p in s["people"]])
