"""One sheet of paper for the picture and for what is written on it.

Writes two seamless tiles into public/rijal/textures: grain.webp, the tooth of the
sheet in grey, which the last pass of the scene lays its pigment on; and vellum.webp,
the same tooth in colour, for the leaf, the plates and the dial.
Needs numpy and Pillow: python3 scripts/rijal/make-paper.py
"""
from pathlib import Path

import numpy as np
from PIL import Image

N = 512
OUT = Path(__file__).resolve().parents[2] / "public/rijal/textures"
rng = np.random.default_rng(1168)
f = np.hypot(*np.meshgrid(np.fft.fftfreq(N), np.fft.fftfreq(N)))


def band(wave, wide=0.45):
    """Noise whose bumps are about `wave` pixels apart. Made from whole waves, so its edges meet."""
    ring = np.exp(-((np.log(np.maximum(f, 1e-6) * wave)) ** 2) / (2 * wide**2))
    n = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * ring).real
    return n / n.std()


def fibres(count, longest):
    sheet = np.zeros((N, N))
    for _ in range(count):
        x, y, way, bend = *rng.uniform(0, N, 2), rng.uniform(0, 2 * np.pi), rng.normal(0, 0.035)
        for _ in range(int(rng.uniform(0.3, 1) * longest)):
            sheet[int(y) % N, int(x) % N] += 1
            x, y, way = x + np.cos(way), y + np.sin(way), way + bend
    soft = np.exp(-((f * 3.2) ** 2))
    return np.fft.ifft2(np.fft.fft2(np.minimum(sheet, 1)) * soft).real


tooth = 0.62 * band(3.2) + 0.85 * band(6.5) + 0.30 * band(15)
threads = fibres(110, 46)
grain = 0.5 + 0.155 * tooth / tooth.std() - 0.30 * threads
Image.fromarray((np.clip(grain, 0, 1) * 255).astype(np.uint8)).save(OUT / "grain.webp", quality=72, method=6)

stain = 0.6 * band(210, 0.4) + 0.4 * band(90, 0.4)
light = 1 + 0.017 * tooth / tooth.std() + 0.005 * stain - 0.045 * threads
base = np.array([240, 233, 219])
warm = np.stack([light, light - 0.002 * abs(stain), light - 0.006 * abs(stain)], -1)
Image.fromarray(np.clip(base * warm, 0, 255).astype(np.uint8)).save(OUT / "vellum.webp", quality=88, method=6)
print(*(f"{p.name} {p.stat().st_size // 1024} KB" for p in (OUT / "grain.webp", OUT / "vellum.webp")))
