"""The land as it would look from the air, for the travel map on a strong device. No light is in it: the page lights it by the hour.

usage: real_world.py <sources> <work folder> <public/rijal/world> <names...>     after relief_prep.py for the same names

Writes real/<name>-land.webp   the colour of the ground and, where there is sea, of the water
       real/<name>-form.webp   three grey sheets, one over the other: the slope from west to east, the slope from
                               north to south, and how open a place lies to the sky
       real/<name>-wet.webp    two grey sheets: how far it is to the shore (over half: land), and rivers
Slopes are metres of rise for one map pixel, pressed by a root so that flat land keeps its fine shape: see `press`.
"""
import math, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd

src, work, out, names = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]) / "real", sys.argv[4:]
out.mkdir(parents=True, exist_ok=True)
Image.MAX_IMAGE_PIXELS = None
X0, Y0, T, WORLD, MARGIN = 30, 22, 256, 64 * 256, 14
MOST, SHORE = 2600.0, 12.0  # the steepest slope kept, metres to a map pixel; the farthest shore, map pixels
def lin(c):
    v = np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255
    return np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4).astype(np.float32)
srgb = lambda v: np.where(v <= .0031308, v * 12.92, 1.055 * np.clip(v, 0, None) ** (1 / 2.4) - .055)
blur = lambda a, s: nd.gaussian_filter(a, s, mode="nearest")
step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
over = lambda under, colour, amount: under + (colour - under) * amount[..., None]
press = lambda s: np.sign(s) * np.sqrt(np.clip(np.abs(s) / MOST, 0, 1)) * .5 + .5
byte = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
def less(a, n): return a.reshape(a.shape[0] // n, n, a.shape[1] // n, n, *a.shape[2:]).mean((1, 3))

cover = Image.open(next(src.glob("ne2/*.tif"))).convert("RGB")
cw, ch = cover.size

def noise(shape, mx, my, size, seed):
    """Even unevenness that hangs on the map, so that a closer sheet has the same as the whole."""
    v, u = np.meshgrid(my, mx, indexing="ij"); out, much, turn = 0, 0, .6
    for o in range(4):
        rng = np.random.default_rng(seed * 10 + o); s = size / 1.93 ** o; n = int(6200 / s) + 9; net = rng.random((n, n), np.float32); c, d = math.cos(turn * o), math.sin(turn * o)
        out = out + .56 ** o * nd.map_coordinates(net, [(v * c + u * d) / s + 4, (u * c - v * d) / s + n / 2], order=1 if s < 1.5 else 2, mode="grid-wrap"); much += .56 ** o
        if s < 1.1 / 2: break
    return np.clip((out / much - .5) * 1.7 + .5, 0, 1).astype(np.float32)

def make(name):
    d = np.load(work / f"{name}.npz")
    raw, ground, river, (left, top, w, h, k) = d["raw"], d["ground"], d["river"], d["box"]
    H, W = raw.shape; left, top, k = int(left), int(top), int(k)
    dry = np.where(ground > .5, np.maximum(raw, 0), 0).astype(np.float32)
    mx, my = left + (np.arange(W) + .5) / k, top + (np.arange(H) + .5) / k
    calm = blur(dry, .55 if name == "base" else 1.1)
    gy, gx = np.gradient(calm); gx *= k; gy *= k; steep = np.hypot(gx, gy)

    # How much of the sky a place sees: valleys are dim, backs are bright. Three sizes of it.
    low = calm if name != "base" else less(calm, 2); kk = k if name != "base" else k // 2
    open_ = np.zeros_like(low)
    for size, much in ((1.2, .5), (3.5, .32), (10, .18)): open_ += much * np.clip((low - blur(low, size * kk)) / (70 * size), -1, 1)
    open_ = .5 + .5 * open_

    # What covers the land: Natural Earth II knows woods, steppe, desert, ice.
    lons, lats = (mx + X0 * T) / WORLD * 360 - 180, np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * (my + Y0 * T) / WORLD))))
    u, v = (lons + 180) / 360 * cw, (90 - lats) / 180 * ch
    box = (int(u[0]) - 2, int(v[0]) - 2, int(u[-1]) + 4, int(v[-1]) + 4)
    cut = np.asarray(cover.crop(box), np.float32) / 255; cut = np.where(cut <= .04045, cut / 12.92, ((cut + .055) / 1.055) ** 2.4)
    vv, uu = np.meshgrid(v - box[1] - .5, u - box[0] - .5, indexing="ij")
    wob = [(noise((H, W), mx, my, 3.1, s) - .5) * 1.6 + (noise((H, W), mx, my, .9, s + 5) - .5) * .8 for s in (11, 12)]
    seen = np.dstack([nd.map_coordinates(blur(cut[..., c], .7), [vv + wob[0], uu + wob[1]], order=1, mode="nearest") for c in range(3)])
    green = step((seen[..., 1] - seen[..., 0]) / (seen.sum(2) + 1e-3), -.07, .075)
    broad, mid, fine = noise((H, W), mx, my, 61, 1), noise((H, W), mx, my, 14, 2), noise((H, W), mx, my, 3.3, 3)
    speck = noise((H, W), mx, my, .8, 4)

    sand = over(np.zeros((H, W, 3), np.float32) + lin("#c99f6e"), lin("#b9794a"), step(broad * .6 + mid * .4, .3, .85) * .55)
    sand = over(sand, lin("#dcc09a"), step(mid * .6 + fine * .4, .35, .9) * .45)
    # Of the cover's own colour a part is kept, so that steppe and desert differ as they do.
    land = sand * .62 + seen * np.float32([.92, .80, .62]) * .44
    # Plains of gravel, and the dark skin of old lava and bare rock.
    land = over(land, lin("#8d7256"), step(mid * .5 + broad * .2 + fine * .3, .42, .85) * .34 * (1 - green))
    rock = step(steep, 130, 620)
    stone = over(np.zeros((H, W, 3), np.float32) + lin("#7d5f48"), lin("#5b4a41"), step(fine * .5 + broad * .5, .4, .7)); stone = over(stone, lin("#a28468"), step(mid * .5 + speck * .5, .52, .8) * .7)
    land = over(land, stone, rock * (1 - green * .55) * .82)
    wood = over(np.zeros((H, W, 3), np.float32) + lin("#5c6a35"), lin("#37481f"), step(fine * .5 + speck * .5, .38, .66))
    land = over(land, wood, green * (.66 + .34 * step(speck * .3 + fine * .7, .3, .7)) * .84)
    # Along rivers it is green where all else is dry.
    by = blur(river, 1.6 * k); by = by / max(1e-6, np.percentile(by[river > .5], 50) if (river > .5).any() else 1)
    land = over(land, lin("#5f7136"), np.clip(by, 0, 1) * (1 - rock) * (.45 + .4 * step(speck * .35 + fine * .65, .3, .7)))
    # Snow on what is high, more of it in the north.
    line = 3700 - np.clip((lats - 28) / 18, 0, 1)[:, None] * 1500
    snow = step(dry + (fine - .5) * 700 + (speck - .5) * 420 - steep * .22, line, line + 620)
    land = over(land, lin("#eef1f4"), snow * .94)
    land *= (.95 + .10 * speck)[..., None]
    # A wet rim at the sea.
    off = nd.distance_transform_edt(ground < .5) / k; on = nd.distance_transform_edt(ground >= .5) / k
    if name == "base":
        # Of inland seas the source knows the floor only here and there, in squares: they get the depth that their width lets one expect.
        deep = np.where(ground > .5, 0, np.maximum(-raw, 0)).astype(np.float32)
        part, n = nd.label(less((ground < .5).astype(np.float32), 4) > .5); size = nd.sum_labels(np.ones_like(part), part, np.arange(n + 1)); size[0] = 0
        inland = np.kron(~np.isin(part, [i for i in range(1, n + 1) if size[i] == size.max()] + [part[-1, x] for x in range(part.shape[1]) if part[-1, x]] + [part[0, 0]]), np.ones((4, 4), bool))
        deep = np.where(inland & (ground < .5), 420 * np.clip(off / 60, 0, 1) ** 1.3, deep)
        deep = blur(deep, 2.2 * k).astype(np.float32); np.save(work / "deep.npy", less(deep, 2))
    else:
        v1, u1 = np.meshgrid(my - .5, mx - .5, indexing="ij"); deep = nd.map_coordinates(np.load(work / "deep.npy", mmap_mode="r")[top:top + h + 1, left:left + w + 1], [v1 - top, u1 - left], order=1, mode="nearest")
    sea = over(np.zeros((H, W, 3), np.float32) + lin("#2c7f86"), lin("#0f4560"), step(deep, 8, 420)); sea = over(sea, lin("#082c47"), step(deep, 300, 3000))
    sea = over(sea, lin("#7fb5a6"), np.exp(-off / 1.5) * .8)
    img = sea * (1 - ground[..., None]) + land * ground[..., None]

    m = 0 if name == "base" else MARGIN * k
    cutm = lambda a, n=1: a[m // n:a.shape[0] - m // n, m // n:a.shape[1] - m // n]
    half = 2
    Image.fromarray(byte(srgb(less(cutm(img), half)))).save(out / f"{name}-land.webp", quality=80 if name == "base" else 72, method=6)
    form = np.vstack([press(less(cutm(gx), half)), press(less(cutm(gy), half)), cutm(open_, kk and (k // kk)) if name == "base" else less(cutm(open_), half)])
    Image.fromarray(byte(form), "L").save(out / f"{name}-form.webp", quality=78 if name == "base" else 70, method=6)
    shore = np.clip(.5 + (on - off) / (2 * SHORE), 0, 1)
    Image.fromarray(byte(np.vstack([less(cutm(shore), half), less(cutm(river), half)])), "L").save(out / f"{name}-wet.webp", quality=82, method=6)
    print(name, *[f"{(out / f'{name}-{s}.webp').stat().st_size // 1024}k" for s in ("land", "form", "wet")], flush=True)

for n in names: make(n)
