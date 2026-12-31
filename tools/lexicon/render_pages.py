# -*- coding: utf-8 -*-
"""
Render PDF pages to grayscale PNGs for a vision model to read.

For born-digital books (Jabal) the rendering is pixel-perfect, including the
Quranic verses whose fonts carry no usable Unicode; the model reads the image
and the text layer is used only to *check* its reading (check_jabal_reading.py).

Usage:
    python -X utf8 tools/lexicon/render_pages.py --pdf jabal --pages 54-763 --dpi 150
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import fitz

sys.path.insert(0, str(Path(__file__).parent))
from ocr_mistral import parse_ranges  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
BOOKS = {
    "jabal": REPO / "docs" / "Resources" / "المعجم الاشتقاقي المؤصل - محمد حسن جبل.pdf",
    # Complete 4-volume set, image scan (no text layer), with one PDF bookmark
    # per root entry. Used for volumes 3-4 (ص → هـ, أوي), which the
    # born-digital file above does not contain.
    "jabalscan": REPO / "docs" / "Resources" / "المعجم الاشتقاقي المؤصل - محمد حسن جبل - المجلدات 1-4 (مسح).pdf",
    "furuq": REPO / "docs" / "Resources" / "الفروق اللغوية - أبو هلال العسكري.pdf",
}


def ink_box(page: fitz.Page, margin: float = 10.0) -> fitz.Rect:
    """The part of a scanned page that carries print, plus a margin, in points."""
    pix = page.get_pixmap(dpi=36, colorspace=fitz.csGRAY)
    w, h, data = pix.width, pix.height, pix.samples
    rows = [y for y in range(h) if min(data[y * pix.stride:y * pix.stride + w]) < 128]
    cols = [x for x in range(w) if min(data[x:h * pix.stride:pix.stride]) < 128]
    if not rows or not cols:
        return page.rect
    k = 72 / 36
    box = fitz.Rect(cols[0] * k, rows[0] * k, (cols[-1] + 1) * k, (rows[-1] + 1) * k)
    return (box + (-margin, -margin, margin, margin)) & page.rect


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--pdf", required=True, help="jabal | furuq | path")
    ap.add_argument("--pages", required=True)
    ap.add_argument("--dpi", type=int, default=150)
    ap.add_argument("--out", type=Path, default=None)
    ap.add_argument("--trim", action="store_true",
                    help="cut the empty margins of a scan, so small vowel marks stay legible")
    args = ap.parse_args()

    pdf = BOOKS.get(args.pdf, Path(args.pdf))
    out = args.out or REPO / ".lexicon-cache" / args.pdf / "pages"
    out.mkdir(parents=True, exist_ok=True)
    doc = fitz.open(pdf)
    n = 0
    for page_no in parse_ranges(args.pages):
        path = out / f"p{page_no:04d}.png"
        if path.exists():
            continue
        page = doc[page_no - 1]
        clip = ink_box(page) if args.trim else None
        page.get_pixmap(dpi=args.dpi, colorspace=fitz.csGRAY, clip=clip).save(str(path))
        n += 1
    print(f"{n} page(s) rendered -> {out}")


if __name__ == "__main__":
    main()
