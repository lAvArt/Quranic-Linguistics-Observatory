"""The real land for small screens: the same sheets as real_world.py makes, at half the size. Read from the finished ones.

usage: real_small.py <public/rijal>

Writes world/real/small-land.webp, small-form.webp, small-wet.webp   the whole map, laid out as base-*.webp is
       world/real/small-sort.webp                                    the painted map, only to tell water and green apart
       world/real/small-rock.webp, small-rock-n.webp                 the photograph of broken ground
The closer sheets of the towns are small already: a phone takes the same ones.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

root = Path(sys.argv[1]); out = root / "world/real"
Image.MAX_IMAGE_PIXELS = None
read = lambda p, mode: np.asarray(Image.open(p).convert(mode), np.float32) / 255
byte = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
half = lambda a: a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, *a.shape[2:]).mean((1, 3))
light = lambda v: np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= .0031308, v * 12.92, 1.055 * np.clip(v, 0, None) ** (1 / 2.4) - .055)
# Slopes are kept pressed by a root, and have to be let out before they can be averaged: see `press` in real_world.py.
loose = lambda v: np.sign(v - .5) * (v * 2 - 1) ** 2
press = lambda s: np.sign(s) * np.sqrt(np.abs(s)) * .5 + .5

Image.fromarray(byte(srgb(half(light(read(out / "base-land.webp", "RGB")))))).save(out / "small-land.webp", quality=78, method=6)
we, ns, sky = np.split(read(out / "base-form.webp", "L"), 3)
Image.fromarray(byte(np.vstack([press(half(loose(we))), press(half(loose(ns))), half(sky)])), "L").save(out / "small-form.webp", quality=72, method=6)
Image.fromarray(byte(half(read(out / "base-wet.webp", "L"))), "L").save(out / "small-wet.webp", quality=82, method=6)
Image.fromarray(byte(half(half(read(root / "world/ground-small.webp", "RGB"))))).save(out / "small-sort.webp", quality=86, method=6)
Image.fromarray(byte(srgb(half(light(read(root / "real/rock.webp", "RGB")))))).save(out / "small-rock.webp", quality=78, method=6)
Image.fromarray(byte(half(read(root / "real/rock-n.webp", "RGB")))).save(out / "small-rock-n.webp", quality=78, method=6)
print(*[f"{p.name} {p.stat().st_size // 1024}k" for p in sorted(out.glob("small-*"))])
