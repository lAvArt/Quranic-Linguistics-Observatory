# -*- coding: utf-8 -*-
"""
Cut concordance pages into high-resolution tiles for a vision model.

A whole page of `المعجم المفهرس` is two dense columns of ~45 rows each. Sent
whole, a vision model sees it downscaled to ~1100 px tall, where the ayah
numbers and the ك/م marker are a few pixels high. Cutting each page into four
tiles (right/left column × top/bottom half) keeps every tile near native
resolution (~310 dpi).

Cuts are never placed through a row: the column gutter and the mid-column cut
are both taken at the emptiest scanline/column near the nominal position
(projection profile), so each row lands whole in exactly one tile.

Tiles are numbered in reading order: 0 = header strip (running head + root),
1 = right column top, 2 = right bottom, 3 = left top, 4 = left bottom.

Usage:
    python -X utf8 tools/lexicon/tile_mufahras.py --pages 45-47
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import fitz
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from ocr_mistral import parse_ranges  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
PDF = REPO / "docs" / "Resources" / "المعجم المفهرس لألفاظ القرآن.pdf"
OUT = REPO / ".lexicon-cache" / "tiles"


def page_array(doc: fitz.Document, page_no: int) -> np.ndarray:
    """The page's own embedded scan, at native resolution, as 0..255 gray."""
    page = doc[page_no - 1]
    xref = page.get_images()[0][0]
    pix = fitz.Pixmap(doc, xref)
    if pix.n != 1:
        pix = fitz.Pixmap(fitz.csGRAY, pix)
    return np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width)


def emptiest(profile: np.ndarray, lo: int, hi: int) -> int:
    """Index of the lowest-ink position in [lo, hi), preferring the centre."""
    window = profile[lo:hi].astype(float)
    centre = (hi - lo) / 2
    penalty = np.abs(np.arange(hi - lo) - centre) / (hi - lo) * window.max() * 0.05
    return lo + int(np.argmin(window + penalty))


def tiles_for(img: np.ndarray, pad: int = 12, gutter_overlap: int = 40) -> list[np.ndarray]:
    """Header strip first (tile 0), then the four body tiles in reading order.

    Padding is added only on outer edges: padding across the mid-column cut
    put a sliver of the neighbouring row on the next tile, which reads as a
    phantom row.
    """
    ink = img < 128
    h, w = ink.shape
    # Running head + root (centred over the gutter, so the column tiles clip
    # it). The scan's top margin varies page to page, so find where the ink
    # starts first and cut below the head line, not in the blank margin.
    row_ink = ink.sum(axis=1)
    # Skip the scan-edge lines in the first rows: the head is the first band
    # at least 6 px tall below them. Under it come a rule and the column
    # captions; cut in the gap after the captions, before the first data row.
    busy = row_ink > w * 0.03
    top = 0
    for y in range(int(h * 0.01), int(h * 0.2)):
        if busy[y:y + 6].all():
            top = y
            break
    head_cut = emptiest(row_ink, top + int(h * 0.03), top + int(h * 0.05))
    out = [img[max(0, top - pad):head_cut, :]]
    # Body area: skip the running head and the folio line, which carry no rows.
    cols = ink[int(h * 0.08): int(h * 0.95)].sum(axis=0)
    gutter = emptiest(cols, int(w * 0.42), int(w * 0.58))

    for x0, x1 in ((gutter, w), (0, gutter)):  # right column first (RTL)
        col = ink[:, x0:x1]
        rows = col.sum(axis=1)
        cut = emptiest(rows, int(h * 0.44), int(h * 0.56))
        # Bold headwords spill into the gutter: overlap the columns there
        # (a sliver of the other column's edge is harmless; a clipped
        # headword is not).
        x0p = max(0, x0 - (pad if x0 == 0 else gutter_overlap))
        x1p = min(w, x1 + (pad if x1 == w else gutter_overlap))
        out.append(img[0:cut, x0p:x1p])
        out.append(img[cut:h, x0p:x1p])
    return out


def save_png(arr: np.ndarray, path: Path) -> None:
    pix = fitz.Pixmap(fitz.csGRAY, arr.shape[1], arr.shape[0],
                      np.ascontiguousarray(arr).tobytes(), False)
    pix.save(str(path))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--pages", required=True)
    ap.add_argument("--pdf", type=Path, default=PDF)
    ap.add_argument("--out", type=Path, default=OUT)
    args = ap.parse_args()

    doc = fitz.open(args.pdf)
    args.out.mkdir(parents=True, exist_ok=True)
    for page_no in parse_ranges(args.pages):
        img = page_array(doc, page_no)
        for i, tile in enumerate(tiles_for(img)):
            save_png(tile, args.out / f"p{page_no:04d}-{i}.png")
    print(f"tiles -> {args.out}")


if __name__ == "__main__":
    main()
