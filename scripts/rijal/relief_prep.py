"""Heights for the relief: one sheet for the whole map and one closer sheet for each town in towns.json.

usage: relief_prep.py <sources> <work folder> <public/rijal/world> --missing | --missing-real
       relief_prep.py <sources> <work folder> <public/rijal/world> <names...>

The first form only prints the names of what is not in public/rijal/world yet ("base" is the whole map);
--missing-real does so for the land without painted light, public/rijal/world/real (real_world.py).
A town's name is its place on the map in whole map pixels, x-y. To add a town, add a line to towns.json
(name, longitude, latitude; most are from the gazetteer); to make a sheet again, delete its file.

Writes <work>/<name>.npz with the height in metres (sea floor removed), what is land, water lines,
and where the sheet lies on the map (left, top, size in map pixels; k sheet pixels to one map pixel).
With the base it also writes roads.json for the page. The map is Web Mercator, 4096 x 2560 pixels at zoom 6.

<sources> holds, from the addresses in public/rijal/world/CREDITS.md:
  ne_10m_land.json, ne_10m_lakes.json, ne_10m_lakes_historic.json, ne_10m_rivers_lake_centerlines.json
  ne2/*.tif                     Natural Earth II, 1:10m, without relief or water (NE2_LR_LC)
  routes.json, places.geojson   al-Thurayya routes and towns
  dem/                          filled by this script
"""
import concurrent.futures as cf, json, math, os, sys, urllib.request
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

src, work, out, only = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4:]
X0, Y0, T, W, H, WORLD = 30, 22, 256, 4096, 2560, 64 * 256
HALF, MARGIN = 125, 14  # a town's sheet reaches this many map pixels to each side; the margin is for shadows from outside

def px(lon, lat):
    s = math.sin(math.radians(max(-80, min(80, lat))))
    return ((lon + 180) / 360 * WORLD - X0 * T, (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * WORLD - Y0 * T)

towns = {}
for _, lon, lat in json.load(open(Path(__file__).with_name("towns.json"))):
    x, y = map(round, px(lon, lat))
    towns[f"{x}-{y}"] = (x, y)
if only == ["--missing"]:
    print(*[n for n in ["base", *towns] if not (out / ("ground.webp" if n == "base" else f"near/{n}.webp")).exists()], sep="\n")
    sys.exit()
if only == ["--missing-real"]:
    print(*[n for n in ["base", *towns] if not all((out / f"real/{n}-{s}.webp").exists() for s in ("land", "form", "wet"))], sep="\n")
    sys.exit()
unknown = [n for n in only if n != "base" and n not in towns]
if unknown or not only: sys.exit(f"not in towns.json: {unknown}" if unknown else __doc__)
work.mkdir(parents=True, exist_ok=True)

def tile(z, x, y):
    f = src / f"dem/{z}-{x}-{y}.png"
    if not f.exists():
        for n in range(4):
            try:
                f.write_bytes(urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png", timeout=30).read())
                break
            except OSError:
                if n == 3: raise
    a = np.asarray(Image.open(f).convert("RGB"), np.float32)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768

def heights(z, left, top, w, h):
    k = 2 ** (z - 6)
    l, t, r, b = (left + X0 * T) * k, (top + Y0 * T) * k, (left + w + X0 * T) * k, (top + h + Y0 * T) * k
    xs, ys = range(l // T, (r - 1) // T + 1), range(t // T, (b - 1) // T + 1)
    out = np.zeros((len(ys) * T, len(xs) * T), np.float32)
    with cf.ThreadPoolExecutor(20) as pool:
        for (x, y), a in zip([(x, y) for y in ys for x in xs], pool.map(lambda c: tile(z, *c), [(x, y) for y in ys for x in xs])):
            out[(y - ys[0]) * T:(y - ys[0] + 1) * T, (x - xs[0]) * T:(x - xs[0] + 1) * T] = a
    return out[t - ys[0] * T:b - ys[0] * T, l - xs[0] * T:r - xs[0] * T]

def mended(raw):
    """The source has a few lone points hundreds of metres off all but one or two of their neighbours."""
    around = np.array([[1, 1, 1], [1, 0, 1], [1, 1, 1]], bool)
    above = raw - nd.percentile_filter(raw, 80, footprint=around)
    below = nd.percentile_filter(raw, 20, footprint=around) - raw
    bad = np.maximum(above, below) > 250
    if bad.any(): print("mended", int(bad.sum()), "points", flush=True)
    return np.where(bad, nd.median_filter(raw, footprint=around), raw)

def polygons(name, keep=lambda f: True):
    for f in json.load(open(src / name))["features"]:
        g = f["geometry"]
        if g and keep(f):
            for part in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]):
                yield [np.array([px(*q[:2]) for q in ring]) for ring in part]

LAND = list(polygons("ne_10m_land.json"))
# Water that people made in the last centuries. Natural Earth marks most reservoirs as such, but not these.
MODERN = {"Lake Razazah", "Aydar Ko\u2018l", "Sarygamysh Köli", "Great Bitter Lake", "Koka Reservoir", "Suez Canal", "Ismailiya Canal", "Ferenc Csatorna"}
UNNAMED = [(-5.6, 39.85), (73.72, 33.22), (75.51, 24.83), (76.06, 32.02), (-5.14, 6.29), (30.35, 31.0)]  # Valdecañas, Mangla, Rana Pratap Sagar, Pong, Taabo; canal to Alexandria
# Drawn as they were before they dried up in the 20th century.
SHRUNK = {"South Aral Sea", "North Aral Sea", "Barsakelmes Lake", "Lake Chad"}
REMNANT = [(59.92, 46.0)]  # of the Aral Sea

def near(f, spots):
    if f["properties"]["name"]: return False
    q = np.array([c[:2] for part in f["geometry"]["coordinates"] for c in (part[0] if isinstance(part[0][0], list) else part if isinstance(part[0], list) else [part])])
    return any(math.dist((q.min(0) + q.max(0)) / 2, s) < .12 for s in spots)

def lake(f):
    p = f["properties"]
    return p["featurecla"] != "Reservoir" and p["name"] not in MODERN | SHRUNK and not near(f, UNNAMED + REMNANT)

LAKES = list(polygons("ne_10m_lakes.json", lake)) + list(polygons("ne_10m_lakes_historic.json", lambda f: f["properties"]["name"] in SHRUNK | {"Aral Sea"}))
RIVERS = []
for f in json.load(open(src / "ne_10m_rivers_lake_centerlines.json"))["features"]:
    g, p = f["geometry"], f["properties"]
    if g and p["featurecla"] in ("River", "Lake Centerline") and p["scalerank"] <= 8 and p["name"] not in MODERN and not near(f, UNNAMED):
        for part in (g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]):
            RIVERS.append((p["scalerank"], np.array([px(*q[:2]) for q in part])))

def curve(pts):
    """Corner cutting, twice: the source lines are coarser than a town's sheet."""
    for _ in range(2):
        if len(pts) < 3: return pts
        a, b = pts[:-1], pts[1:]
        pts = np.concatenate([pts[:1], np.stack([a * .75 + b * .25, a * .25 + b * .75], 1).reshape(-1, 2), pts[-1:]])
    return pts

def draw(polys, left, top, w, h, k):
    im = Image.new("L", (w * k * 2, h * k * 2), 0); d = ImageDraw.Draw(im)
    for rings in polys:
        lo, hi = rings[0].min(0), rings[0].max(0)
        if hi[0] < left or lo[0] > left + w or hi[1] < top or lo[1] > top + h: continue
        for i, ring in enumerate(rings):
            if len(ring) > 2: d.polygon([tuple(q) for q in (ring - (left, top)) * k * 2], fill=0 if i else 255)
    return np.asarray(im.resize((w * k, h * k), Image.BOX), np.float32) / 255

def sheet(name, z, left, top, w, h):
    k = 2 ** (z - 6)
    ground = np.clip(draw(LAND, left, top, w, h, k) - draw(LAKES, left, top, w, h, k), 0, 1)
    raw = heights(z, left, top, w, h)
    if name != "base":
        # The sea floor comes from the base: closer in, its surveys meet in visible steps.
        floor = nd.zoom(heights(7, left, top, w, h), k // 2, order=1, mode="nearest", grid_mode=True)
        raw = np.where(ground > .5, mended(raw), floor)
    else:
        # One row of the source, 70 km long east of Aqaba, lies 150 m too low.
        part = np.s_[2356, 4295:4385]; whole = (raw[2355, part[1]] + raw[2357, part[1]]) / 2
        raw[part] = np.where(whole - raw[part] > 40, whole, raw[part])
    im = Image.new("L", (w * k * 2, h * k * 2), 0); d = ImageDraw.Draw(im)
    for rank, pts in RIVERS:
        if pts[:, 0].max() < left or pts[:, 0].min() > left + w or pts[:, 1].max() < top or pts[:, 1].min() > top + h: continue
        d.line([tuple(q) for q in (curve(pts) - (left, top)) * k * 2], fill=255, width=int(max(2, (3.4 - .32 * rank) * k ** .6 * 1.5)), joint="curve")
    river = np.asarray(im.resize((w * k, h * k), Image.BOX), np.float32) / 255 * ground
    # As the light should see it: the broad shape calmed, the ridges kept, the land a little above the water.
    dry = np.where(ground > .5, np.maximum(raw, 0), 0)
    broad = nd.gaussian_filter(dry, 6 * k)
    fine = nd.gaussian_filter(dry, .35 * k ** .5)
    z = (.45 * broad + (fine - broad)) * np.clip(ground * 1.3, 0, 1) + 420 * nd.gaussian_filter(ground, .5) - 160 * nd.gaussian_filter(river, .8)
    np.savez(work / f"{name}.npz", z=z.astype(np.float32), raw=raw, ground=ground, river=river, box=np.array([left, top, w, h, k]))
    print(name, raw.shape, flush=True)

def roads():
    """Roads: node ids, then every line as metres, two node positions and points in map pixels."""
    feats = json.load(open(src / "routes.json"))["features"]
    names, lines = {}, []
    for f in feats:
        p = f["properties"]
        pts = [px(*c[:2]) for c in f["geometry"]["coordinates"]]
        keep = [pts[0]]
        for v in pts[1:-1]:
            if math.dist(v, keep[-1]) > 2.5:
                keep.append(v)
        keep.append(pts[-1])
        ends = [names.setdefault(p[k], len(names)) for k in ("sToponym", "eToponym")]
        lines.append([round(float(p["Meter"])), *ends, [round(c, 1) for v in keep for c in v]])
    json.dump({"nodes": list(names), "lines": lines}, open(out / "roads.json", "w"), separators=(",", ":"))

r = HALF + MARGIN
for name in only:
    if name == "base":
        roads()
        sheet(name, 7, 0, 0, W, H)
    else:
        x, y = towns[name]
        sheet(name, 9, x - r, y - r, 2 * r, 2 * r)
