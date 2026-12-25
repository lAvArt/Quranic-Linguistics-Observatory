"""Real hills about Mecca and Medina, from the elevation tiles, at the scale of the town models.

usage: town_hills.py heights <sources> <work folder>            reads dem/13-*.png (fetched when missing), writes <work>/hill-<name>.npz and hills.bin
       blender -b --factory-startup -P town_hills.py -- light <work folder>      writes <work>/hill-<name>-light.png
       town_hills.py colour <sources> <work folder> <public/rijal/world>         writes hills/<name>.webp

The hills lie in their true directions and at one scale (`km`: from the middle to the edge of the piece). The town set
among them is wider than the true one was, so the ground under it is held level (`hold`). The valley floor is brought
level too, heights are raised `up` times, and all of it sinks to the land of the map at the edge (radius 1.06).
hills.bin holds for each town 97 x 97 heights in bytes, north-west first; town_kit.py puts it into the kit.
"""
import json, math, sys
from pathlib import Path
import numpy as np
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
PX, GRID, HALF = 1536, 97, 1.1; K = PX / 1024
# where: longitude and latitude of the middle of the model; hold: ellipses (x, z, rx, rz) that stay level for the town
HILLS = {
    "MAKKA": dict(where=(39.8262, 21.4225), km=3.9, up=2.3, floor=1.2, hold=[(0, 0, .19, .19)]),
    "MADINA": dict(where=(39.6112, 24.4686), km=10.5, up=3.4, floor=3.5, hold=[(0, 0, .42, .42)]),
}

if args[0] == "light":
    import runpy
    here = Path(__file__).resolve().parent; work = Path(args[1])
    sys.argv = ["", "--", str(work)]
    light = runpy.run_path(str(here / "relief_light.py"))["light"]
    for name in (args[2:] or HILLS):
        z = np.load(work / f"hill-{name}.npz")["lit"] * PX / (2 * HALF) * 1.7
        light(z.astype(np.float32), 0, PX, 0, PX, work / f"hill-{name}-light.png", 0)
        print("lit", name, flush=True)
    sys.exit()

import struct, urllib.request
from PIL import Image
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None
root = Path(__file__).resolve().parents[2]; SHORES = {k.split("_")[0]: v for k, v in json.load(open(root / "lib/rijal/shores.json")).items()}
step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
v = (np.arange(PX) + .5) / PX * 2 * HALF - HALF; X, Y = np.meshgrid(v, v); far = np.hypot(X, Y)

def heights(src, name):
    h = HILLS[name]; lon, lat = h["where"]; Z = 13; n = 2 ** Z * 256
    k = h["km"] / HALF
    deg = 1 / 111.32; s = lat - Y * k * deg; e = lon + X * k * deg / math.cos(math.radians(lat))
    gx = (e + 180) / 360 * n; si = np.sin(np.radians(s)); gy = (.5 - np.log((1 + si) / (1 - si)) / (4 * math.pi)) * n
    x0, x1, y0, y1 = int(gx.min()) // 256, int(gx.max()) // 256, int(gy.min()) // 256, int(gy.max()) // 256
    big = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            f = src / f"dem/{Z}-{x}-{y}.png"
            if not f.exists(): f.write_bytes(urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png", timeout=30).read())
            a = np.asarray(Image.open(f).convert("RGB"), np.float32); big[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    pixel = 40075 * math.cos(math.radians(lat)) / n  # km
    # The floor of the valley, wherever it runs: the lowest ground about each point, evened out.
    size = max(3, int(h["floor"] / pixel)); floor = nd.gaussian_filter(nd.percentile_filter(big[::4, ::4], 12, size=max(3, size // 4)), size / 10); floor = nd.zoom(floor, 4, order=1)[:big.shape[0], :big.shape[1]]
    rise = nd.gaussian_filter(big, .8) - floor
    m = nd.map_coordinates(rise, [gy - y0 * 256 - .5, gx - x0 * 256 - .5], order=3, mode="nearest")
    m = np.maximum(m - 5, 0); m = m * step(m, 0, 30); z = m / 1000 / k * h["up"]
    for x, y, rx, ry in h["hold"]: z = z * step(np.hypot((X - x) / rx, (Y - y) / ry), .92, 1.3)
    if name in SHORES:  # nothing hangs over the water of the map
        wet = np.array([[int(b) for q in SHORES[name][r * 11:r * 11 + 11] for b in f"{int(q, 16):04b}"] for r in range(44)], np.float32)
        z = z * step(nd.zoom(nd.distance_transform_edt(wet < .5) * .05, PX / 44, order=1, mode="nearest", grid_mode=True), .06, .24)
    z = z * step(-far, -1.06, -.82); z = nd.gaussian_filter(z, 1.2 * K)
    print(name, "metres above the floor", round(float(m.max())), "in the model", round(float(z.max()), 3), flush=True)
    return z.astype(np.float32)

if args[0] == "heights":
    src, work = Path(args[1]), Path(args[2]); work.mkdir(parents=True, exist_ok=True); table, blob = {}, b""
    for name in HILLS:
        z = heights(src, name); 
        # As the light should see it: ridges and gullies cut a little deeper than the broad shape, and on the slopes the
        # grain of bare rock, which the tiles are too coarse to hold. The grain is ours, and only shades the picture.
        blur = lambda a, k: nd.gaussian_filter(a, k * K); cut = z + 1.0 * (z - blur(z, 11)) + .5 * (z - blur(z, 4)); rng = np.random.default_rng(3)
        gy, gx = np.gradient(blur(z, 2) * PX / (2 * HALF)); slope = step(np.hypot(gx, gy), .04, .35); grain = np.zeros_like(z)
        for wide, high in ((9, 1.0), (4.5, .62), (2.2, .4), (1.1, .22)): n = blur(rng.standard_normal(z.shape).astype(np.float32), wide); grain += high * (1 - np.abs(n / n.std()))
        np.savez(work / f"hill-{name}.npz", z=z, lit=np.maximum(cut, 0) * step(z, 0, .006), grain=grain * slope)
        g = np.linspace(0, PX - 1, GRID); s = nd.map_coordinates(z, np.meshgrid(g, g, indexing="ij"), order=1); top = float(max(s.max(), 1e-4))
        table[name] = [len(blob), GRID, 0, top]; blob += np.round(s / top * 255).astype(np.uint8).tobytes()
    head = json.dumps(table).encode(); (work / "hills.bin").write_bytes(struct.pack("<I", len(head)) + head + blob)
elif args[0] == "colour":
    src, work, out = map(Path, args[1:4]); (out / "hills").mkdir(exist_ok=True); sys.argv = ["", str(src), str(work), str(out), "none"]
    lin = lambda c: np.array([(lambda v: v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4)(int(c[i:i + 2], 16) / 255) for i in (1, 3, 5)], np.float32)
    srgb = lambda v: np.where(v <= .0031308, v * 12.92, 1.055 * np.clip(v, 1e-6, None) ** (1 / 2.4) - .055); over = lambda u, c, a: u + (c - u) * a[..., None]
    ground = Image.open(out / "ground.webp").convert("RGB"); at = {c["id"].split("_")[0]: c["at"] for c in json.load(open(Path(__file__).resolve().parents[2] / "lib/rijal/cities.json"))["cities"]}
    import subprocess
    for name in args[4:] or HILLS:
        z = np.load(work / f"hill-{name}.npz")["z"]; cut = np.load(work / f"hill-{name}.npz")["lit"]; p = work / f"hill-{name}-light.png"
        raw = subprocess.run(["magick", str(p), "-alpha", "off", "-set", "colorspace", "RGB", "-depth", "16", "RGB:-"], capture_output=True, check=True).stdout; light = np.frombuffer(raw, "<u2").reshape(PX, PX, 3).astype(np.float32) / 65535
        flat = np.median(light[(z < 1e-4) & (far < 1.0)], axis=0); light = light / (flat ** .8 * flat.mean() ** .2)
        gy, gx = np.gradient(nd.gaussian_filter(cut, 1.0 * K) * PX / (2 * HALF)); steep = np.hypot(gx, gy); steep = .75 * nd.gaussian_filter(steep, 9 * K) + .25 * nd.gaussian_filter(steep, 2.5 * K); crest = np.clip((z - nd.gaussian_filter(z, 7 * K)) * 160, -1, 1)
        # As relief_colour.py paints the land: bone, mist on the heights, a little rust where it falls away.
        x, y = (c * 2 for c in at[name]); r = 60; near = np.asarray(ground.crop((int(x - r), int(y - r), int(x + r), int(y + r))), np.float32) / 255; near = np.where(near <= .04045, near / 12.92, ((near + .055) / 1.055) ** 2.4).reshape(-1, 3)
        bone = np.median(near[near[:, 0] > near[:, 2]], axis=0).astype(np.float32)
        bone = np.clip(bone * 1.07, 0, 1); land = np.zeros((PX, PX, 3), np.float32) + bone; land = over(land, lin("#ad8c70"), step(steep, .06, .42) * .44); land = over(land, lin("#7b6b5c"), step(steep, .28, .8) * .30); land = over(land, lin("#7b6b5c"), np.clip(-crest, 0, 1) * .16); land = over(land, lin("#faf9f5"), np.clip(crest, 0, 1) * .22)
        lit = np.clip(light, 0, None); lit = np.where(lit < 1, .12 + .88 * lit ** .8, lit / (1 + np.clip(lit - 1, 0, None) * .55)); lit = np.where(lit < 1, .16 + .84 * lit, 1 + .35 * (lit - 1)); rock = np.load(work / f"hill-{name}.npz")["grain"]; ry, rx = np.gradient(rock); tilt = rx + ry; lit = lit * (1 + np.clip(tilt / tilt.std() * .055, -.24, .15))[..., None]; dark = np.clip(1 - lit.mean(2), 0, 1)[..., None]
        img = land * (lit * (1 - dark) + lit.mean(2)[..., None] * np.float32([.955, 1.02, 1.03]) * dark)
        # Level ground stays the map's own: only hills, and the shade they throw, are painted.
        seen = np.maximum(step(nd.gaussian_filter(z, 4 * K), .001, .012), np.clip(dark[..., 0] * 2.4, 0, 1)) * (1 - step(far, .92, 1.06)); rgb = np.clip(srgb(np.clip(img, 0, 1)), 0, 1)
        pic = Image.fromarray((np.dstack([rgb, nd.gaussian_filter(seen, 2 * K)]) * 255 + .5).astype(np.uint8)); file = out / f"hills/{name}.webp"; pic.save(file, quality=78, alpha_quality=80, exact=True, method=6); print("coloured", name, file.stat().st_size, flush=True)
