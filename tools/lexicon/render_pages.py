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


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--pdf", required=True, help="jabal | furuq | path")
    ap.add_argument("--pages", required=True)
    ap.add_argument("--dpi", type=int, default=150)
    ap.add_argument("--out", type=Path, default=None)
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
        doc[page_no - 1].get_pixmap(dpi=args.dpi, colorspace=fitz.csGRAY).save(str(path))
        n += 1
    print(f"{n} page(s) rendered -> {out}")


if __name__ == "__main__":
    main()
