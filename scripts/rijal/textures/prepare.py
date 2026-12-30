"""Makes the web versions in public/rijal/textures from the originals in assets/rijal/textures.

usage: prepare.py [name ...]     (all without a name; needs numpy, scipy and pillow)
Materials are freed of broad light and dark, then cut along the least visible seam so that they repeat. Leaves are cut from their white ground.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd

root = Path(__file__).resolve().parents[3]
src, out = root / "assets/rijal/textures", root / "public/rijal/textures"
SIZE = {"paper": 768, "roof": 768, "wood": 768}  # the rest 1024
PHONE = {"plaster", "limestone", "roof", "olive", "plane", "palm", "paper", "umberwall"}  # also at 512, in small/
(out / "small").mkdir(exist_ok=True)

def seam(a, over):
    """Repeats along the first axis: finds the period that matches best, then the cheapest cut through the overlap."""
    n = a.shape[0]; small = a[::4, ::4].mean(2); o = over // 4
    best = min(range((n * 5 // 8) // 4, (n - over) // 4), key=lambda p: ((small[:o] - small[p:p + o]) ** 2).mean()) * 4
    head, tail = a[:over], a[best:best + over]
    cost = nd.gaussian_filter(((head - tail) ** 2).sum(2), 1.5)
    way = cost.copy()
    for x in range(1, way.shape[1]):
        up = np.pad(way[:, x - 1], 1, constant_values=np.inf); way[:, x] += np.minimum(np.minimum(up[:-2], up[1:-1]), up[2:])
    y = int(way[:, -1].argmin()); path = np.zeros(way.shape[1], int); path[-1] = y
    for x in range(way.shape[1] - 2, -1, -1):
        lo = max(0, y - 1); y = lo + int(way[lo:y + 2, x].argmin()); path[x] = y
    w = np.clip((np.arange(over)[:, None] - path[None]) / 10 + .5, 0, 1)[..., None]
    done = a[:best].copy(); done[:over] = head * w + tail * (1 - w)
    return done

for f in sorted(src.glob("*.webp")):
    if len(sys.argv) > 1 and f.stem not in sys.argv[1:]: continue
    if f.stem == "gesso": continue  # so even that nothing of it is left at this size; plaster serves instead
    a = np.asarray(Image.open(f).convert("RGB"), np.float32) / 255
    if f.stem in ("olive", "plane", "palm"):
        # Leaves are far from white in at least one colour; their soft grey shadows are not.
        alpha = np.clip((.80 - a.min(2)) / .16, 0, 1)
        rgb = np.where(alpha[..., None] > .5, a, 0); solid = (alpha > .5).astype(np.float32)
        spread = np.dstack([nd.gaussian_filter(rgb[..., c], 6) for c in range(3)]) / np.maximum(nd.gaussian_filter(solid, 6), 1e-3)[..., None]
        rgb = np.where(solid[..., None] > 0, a, np.clip(spread, 0, 1))  # no white rim when made smaller
        im = Image.fromarray((np.dstack([rgb, alpha]) * 255).astype(np.uint8), "RGBA").resize((1024, 1024), Image.LANCZOS)
    else:
        a = a[24:-24, 24:-24]
        light = a.mean(2); broad = nd.gaussian_filter(light, 260, mode="reflect")
        a = a * ((light.mean() / broad) ** .85)[..., None]  # brightness only: the colours stay as they are
        over = 340 if f.stem in ("limestone", "brick") else 200
        a = seam(a, over); a = seam(a.transpose(1, 0, 2), over).transpose(1, 0, 2)
        n = SIZE.get(f.stem, 1024); im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).resize((n, n), Image.LANCZOS)
    im.save(out / f.name, quality=82, method=6)
    if f.stem in PHONE: im.resize((512, 512), Image.LANCZOS).save(out / "small" / f.name, quality=80, method=6)
    print(f.stem, (out / f.name).stat().st_size // 1024, "KB")
