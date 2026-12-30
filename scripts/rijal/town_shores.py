"""Reads from the painted map where the water lies about each city of lib/rijal/cities.json, and writes lib/rijal/shores.json.
The scene keeps houses, walls and trees off it. Run it again whenever ground.webp is made anew.

usage: python -I town_shores.py [--show]
A city is a square of 44 x 44 cells, each a twentieth of a unit of the scene (25.6 map pixels to the unit), row by row from the north-west, four cells to a hex digit.
"""
import json, pathlib, sys
import numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
root = pathlib.Path(__file__).resolve().parents[2]
ground = Image.open(root / "public/rijal/world/ground.webp").convert("RGB"); fine = ground.width / 4096 * 25.6
N, STEP, out = 44, .05, {}
for city in json.load(open(root / "lib/rijal/cities.json"))["cities"]:
    x, y = (v * ground.width / 4096 for v in city["at"]); half = N * STEP / 2 * fine
    a = np.asarray(ground.resize((N * 6, N * 6), Image.BILINEAR, (x - half, y - half, x + half, y + half)), np.int16)
    blue = a[..., 2] - a[..., 0]
    # A thin river is a little of its own colour and much of the land's.
    wet = (blue > max(-2, np.median(blue[blue < 0]) + 11)).reshape(N, 6, N, 6).mean((1, 3)) > .3
    if not wet.any(): continue
    out[city["id"]] = "".join(f"{int(''.join('01'[c] for c in map(int, row[i:i + 4])), 2):x}" for row in wet for i in range(0, N, 4))
    if "--show" in sys.argv: print(city["id"], *("".join(".#"[int(c)] for c in row) for row in wet[::2]), sep="\n")
json.dump(out, open(root / "lib/rijal/shores.json", "w"), separators=(",", ":"), ensure_ascii=False)
print(len(out), "cities by water")
