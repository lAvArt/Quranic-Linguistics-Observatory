"""Colours the lit clay: bone and mist, a little rust where the ground is steep, grey teal water, hand-tinted borders.

usage: relief_colour.py <sources> <work folder> <public/rijal/world> [names...]
Writes ground.webp, ground-small.webp, height.png, near/<name>.webp and near.json.
A town's sheet is matched to ground.webp, so make the base first.
"""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree

src, work, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
root = Path(__file__).resolve().parents[2]
(out / "near").mkdir(parents=True, exist_ok=True)
Image.MAX_IMAGE_PIXELS = None
X0, Y0, T, WORLD, MARGIN = 30, 22, 256, 64 * 256, 14
def lin(c):
    v = np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
    return np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4).astype(np.float32)
srgb = lambda v: np.where(v <= .0031308, v * 12.92, 1.055 * np.clip(v, 0, None) ** (1 / 2.4) - .055)
blur = lambda a, s: nd.gaussian_filter(a, s, mode="nearest")
step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
over = lambda under, colour, amount: under + (colour - under) * amount[..., None]
def px(lon, lat):
    s = math.sin(math.radians(lat))
    return ((lon + 180) / 360 * WORLD - X0 * T, (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * WORLD - Y0 * T)

# The nearest known town decides a piece of land's province; far from any it stays plain.
PROVINCE = {k: v["color"] for k, v in json.load(open(root / "lib/rijal/provinces.json")).items()}
at, code = [], []
for f in json.load(open(src / "places.geojson"))["features"]:
    d = f["properties"].get("cornuData")
    if d and d["region_code"] in PROVINCE:
        at.append(px(float(d["coord_lon"]), float(d["coord_lat"]))); code.append(list(PROVINCE).index(d["region_code"]))
F = 8
yy, xx = np.mgrid[0:2560 // F, 0:4096 // F]
far, who = cKDTree(np.array(at)).query(np.dstack([xx, yy]).reshape(-1, 2) * F + F / 2)
who = np.array(code)[who].reshape(yy.shape); who[far.reshape(who.shape) > 96] = len(PROVINCE)
votes = np.stack([blur((who == n).astype(np.float32), 3.2) for n in range(len(PROVINCE) + 1)])
TINT = np.stack([lin(c) for c in PROVINCE.values()] + [lin("#ebe8df")])

cover = Image.open(next(src.glob("ne2/*.tif"))).convert("RGB")
cw, ch = cover.size

def match(img, left, top, w, h, k):
    """What to multiply a sheet by to give it the broad tone of the base: finer relief throws more shade."""
    base = Image.open(out / "ground.webp").convert("RGB").crop((left * 2, top * 2, (left + w) * 2, (top + h) * 2))
    a = np.asarray(base, np.float32).reshape(h, 2, w, 2, 3) / 255
    a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4).mean((1, 3))
    b = np.clip(img, 0, 1).reshape(h, k, w, k, 3).mean((1, 3))
    gain = np.dstack([blur(a[..., c], 14) / blur(b[..., c], 14) for c in range(3)])
    return nd.zoom(np.clip(gain, .75, 1.33), (k, k, 1), order=1, mode="nearest", grid_mode=True)

def colour(name):
    d = np.load(work / f"{name}.npz")
    raw, ground, river, (left, top, w, h, k) = d["raw"], d["ground"], d["river"], d["box"]
    H, W = raw.shape
    if name == "base":
        light = np.concatenate([np.concatenate([np.asarray(read(work / f"base-light-{n}-{m}.png")) for n in range(4)], 1) for m in range(2)], 0)
    else:
        light = read(work / f"{name}-light.png")
    # Flat ground in the open is 1. The sun's warmth is mostly taken out, or everything turns tan.
    open_ = np.median(light[ground > .9], axis=0)
    light = light / (open_ ** .8 * open_.mean() ** .2)
    dry = np.where(ground > .5, np.maximum(raw, 0), 0)
    mx, my = left + (np.arange(W) + .5) / k, top + (np.arange(H) + .5) / k
    rng = np.random.default_rng(7)

    # Bone low down, mist on the heights; a little rust where it falls away.
    land = np.zeros((H, W, 3), np.float32) + lin("#ebe8df")
    land = over(land, lin("#faf9f5"), step(dry, 900, 3800) * .85)
    gy, gx = np.gradient(blur(dry, .4 * k ** .5)); steep = np.hypot(gx, gy) * k / 2000
    land = over(land, lin("#ad8c70"), step(steep, .035, .16) * (1 - step(dry, 2600, 4300) * .75) * .46)
    land = over(land, lin("#7b6b5c"), step(steep, .15, .42) * (1 - step(dry, 2600, 4300) * .7) * .42)

    lons, lats = (mx + X0 * T) / WORLD * 360 - 180, np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * (my + Y0 * T) / WORLD))))
    u, v = (lons + 180) / 360 * cw, (90 - lats) / 180 * ch
    box = (int(u[0]) - 1, int(v[0]) - 1, int(u[-1]) + 3, int(v[-1]) + 3)
    cut = np.asarray(cover.crop(box), np.float32)
    green = blur(cut[..., 1], 1) - blur(cut[..., 0], 1)
    vv, uu = np.meshgrid(v - box[1] - .5, u - box[0] - .5, indexing="ij")
    green = step(nd.map_coordinates(green, [vv, uu], order=1, mode="nearest"), -4, 24)
    grain = blur(rng.standard_normal((H, W)).astype(np.float32), .8); grain /= grain.std()
    land = over(land, lin("#94a08c"), green * np.clip(.62 + .12 * grain, 0, 1) * .75)

    # Borders tinted by hand, strongest at the line.
    vy, vx = np.meshgrid(my / F - .5, mx / F - .5, indexing="ij")
    best, second, which = np.full((H, W), -1, np.float32), np.full((H, W), -1, np.float32), np.zeros((H, W), np.int16)
    for n, layer in enumerate(votes[:-1]):
        if layer[max(0, int(vy[0, 0]) - 1):int(vy[-1, 0]) + 3, max(0, int(vx[0, 0]) - 1):int(vx[0, -1]) + 3].max() < .01: continue
        a = nd.map_coordinates(layer, [vy, vx], order=1, mode="nearest")
        up = a > best
        second = np.where(up, best, np.maximum(second, a))
        which = np.where(up, n, which); best = np.where(up, a, best)
    near = 1 - np.clip(best - np.maximum(second, 0), 0, 1)
    # A border is drawn only between two known provinces, and it fades out where nobody described the land.
    known = step(best - nd.map_coordinates(votes[-1], [vy, vx], order=1, mode="nearest"), 0, .3)
    land = over(land, TINT[which], known * (.06 * step(best, .5, 1) + .28 * near ** 5 * step(second, .05, .35)))

    # Fine contours in sepia, let go where the ground is too steep to hold them.
    every, thick = (200, .8) if k > 2 else (500, .7)
    lev = blur(dry, .9 * k ** .5) / every
    ly, lx = np.gradient(lev); s = np.hypot(lx, ly) + 1e-5
    line = np.clip(thick + .5 - np.abs(lev - np.round(lev)) / s, 0, 1) * (lev > .5) * (1 - step(s, .09, .20)) * step(s, .004, .012)
    land = over(land, lin("#7d7269"), line * (.32 if k > 2 else .24))

    # Water: slate deeps, a pale shelf, and slow bands along the shore.
    off = nd.distance_transform_edt(ground < .5) / k
    deep = blur(np.where(ground > .5, 0, np.maximum(-raw, 0)), 2.5 * k)
    sea = over(np.zeros((H, W, 3), np.float32) + lin("#8aa6a6"), lin("#56757c"), step(deep, 0, 3000))
    sea = over(sea, lin("#bdd0cd"), np.exp(-off / 5) * .8)
    for reach in (4, 9, 16):
        sea = over(sea, lin("#eef3f1"), np.clip(1 - np.abs(off - reach) * k / 1.1, 0, 1) * (.30 - reach / 80))
    land = over(land, lin("#5c8f98"), np.clip(river * 1.25, 0, 1))

    img = sea * (1 - ground[..., None]) + land * ground[..., None]
    # Shadows are light and lean to slate: this is plaster in a bright room.
    lit = np.clip(light, 0, None); lit = np.where(lit < 1, .12 + .88 * lit ** .8, lit / (1 + np.clip(lit - 1.0, 0, None) * .55))
    dark = np.clip(1 - lit.mean(2), 0, 1)[..., None]
    img = img * (lit * (1 - dark) + lit.mean(2)[..., None] * np.float32([.955, 1.02, 1.03]) * dark) * .985
    if name != "base": img *= match(img, left, top, w, h, k)
    img *= (1 + .012 * grain)[..., None]
    pic = Image.fromarray((np.clip(srgb(np.clip(img, 0, 1)), 0, 1) * 255 + .5).astype(np.uint8))
    if name == "base":
        pic.save(out / "ground.webp", quality=80, method=6)
        pic.resize((4096, 2560), Image.LANCZOS).save(out / "ground-small.webp", quality=84, method=6)
        shape = blur(np.where(ground > .5, dry, 0), 2.2) * np.clip(ground * 1.4, 0, 1)
        q = np.clip(shape.reshape(H // 8, 8, W // 8, 8).mean((1, 3)) / 6000 * 65535, 0, 65535).astype(np.uint16)
        Image.fromarray(np.dstack([q >> 8, q & 255, np.zeros_like(q)]).astype(np.uint8)).save(out / "height.png", optimize=True)
        return None
    m = MARGIN * k
    pic.crop((m, m, W - m, H - m)).save(out / f"near/{name}.webp", quality=74, method=6)
    return [int(left + MARGIN), int(top + MARGIN), int(w - 2 * MARGIN)]

def read(p):
    import subprocess
    # Pillow drops 16-bit colour to 8; go through raw numbers.
    raw = subprocess.run(["magick", str(p), "-alpha", "off", "-set", "colorspace", "RGB", "-depth", "16", "RGB:-"], capture_output=True, check=True).stdout
    w, h = Image.open(p).size
    return np.frombuffer(raw, "<u2").reshape(h, w, 3).astype(np.float32) / 65535

names = sys.argv[4:] or [p.stem for p in sorted(work.glob("*.npz"))]
table = json.load(open(out / "near.json")) if (out / "near.json").exists() else {}
for n in names:
    b = colour(n)
    if b: table[n] = b
    print("coloured", n, flush=True)
json.dump(table, open(out / "near.json", "w"), separators=(",", ":"))
