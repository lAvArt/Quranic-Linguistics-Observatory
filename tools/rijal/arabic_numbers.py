# -*- coding: utf-8 -*-
"""
Parse Arabic number words as used for Hijri years in rijal books.

    ثمان وعشرين ومائتين  -> 228
    ثلاث عشرة ومائتين     -> 213
    إحدى وستين            -> 61
    سنة مائة              -> 100
    بضع وثمانين           -> 80 with approx=True (بضع/نيف = 3..9, unknown)

Deterministic and conservative: an unknown token makes the whole phrase
unparsed (None), never a partial number.
"""

from __future__ import annotations

import re

_DIAC = re.compile(r"[\u0610-\u061a\u064b-\u065f\u0670\u0640]")

UNITS = {
    "واحد": 1, "واحده": 1, "احدي": 1, "احد": 1,
    "اثنين": 2, "اثنتين": 2, "ثنتين": 2, "اثنتي": 2, "اثني": 2, "اثنان": 2, "اثنتان": 2,
    "ثلاث": 3, "ثلاثه": 3, "اربع": 4, "اربعه": 4, "خمس": 5, "خمسه": 5,
    "ست": 6, "سته": 6, "سبع": 7, "سبعه": 7, "ثمان": 8, "ثماني": 8, "ثمانيه": 8,
    "تسع": 9, "تسعه": 9,
}
TEN = {"عشر", "عشره"}
TENS = {"عشرين": 20, "ثلاثين": 30, "اربعين": 40, "خمسين": 50, "ستين": 60,
        "سبعين": 70, "ثمانين": 80, "تسعين": 90}
HUNDREDS = {"مائه": 100, "ميه": 100, "مئه": 100, "مايه": 100, "ماءه": 100,
            "مائتين": 200, "مئتين": 200, "ميتين": 200, "مايتين": 200}
VAGUE = {"بضع", "نيف", "بضعه", "نيفا"}


def _norm(s: str) -> str:
    s = _DIAC.sub("", s)
    s = re.sub("[أإآٱ]", "ا", s).replace("ى", "ي").replace("ة", "ه").replace("ئ", "ي")
    return s


def parse_number(phrase: str) -> tuple[int | None, bool]:
    """Return (value, approx). value None if any token is not a number word."""
    s = _norm(phrase)
    # "ثلاثمائة" / "ثلاث مائة" -> units × 100
    s = re.sub(r"(ثلاث|اربع|خمس|ست|سبع|ثمان|تسع)\s*(مائه|مئه|ميه|مايه)", r"\1_مائه", s)
    tokens = [t for t in re.split(r"\s+", s) if t]
    total = 0
    approx = False
    pending_unit = 0
    seen = False
    for raw in tokens:
        t = raw[1:] if raw.startswith("و") and raw[1:] in (
            set(UNITS) | TEN | set(TENS) | set(HUNDREDS) | VAGUE) or raw.startswith("و") and "_مائه" in raw else raw
        if "_مائه" in t:
            u = UNITS.get(t.split("_")[0])
            if u is None:
                return None, False
            total += u * 100
            seen = True
        elif t in UNITS:
            pending_unit += UNITS[t]
            seen = True
        elif t in TEN:
            pending_unit += 10
            seen = True
        elif t in TENS:
            total += TENS[t]
            seen = True
        elif t in HUNDREDS:
            total += HUNDREDS[t]
            seen = True
        elif t in VAGUE:
            approx = True
            seen = True
        else:
            return None, False
    total += pending_unit
    return (total if seen else None), approx


_YEAR_RE = re.compile(r"سن[ةه]\s+((?:[و]?[ء-ي]+\s*){1,6})")


def years_in(text: str) -> list[tuple[int, bool, str]]:
    """Every `سنة <number words>` in text: (value, approx, matched words)."""
    out = []
    for m in _YEAR_RE.finditer(_norm(text)):
        words = m.group(1).split()
        # take the longest prefix that parses
        for k in range(len(words), 0, -1):
            v, approx = parse_number(" ".join(words[:k]))
            if v is not None:
                out.append((v, approx, " ".join(words[:k])))
                break
    return out


if __name__ == "__main__":
    tests = {
        "ثمان وعشرين ومائتين": 228, "ثلاث عشرة ومائتين": 213, "إحدى وستين": 61,
        "مائة": 100, "ست وثلاثين": 36, "ثنتين وستين": 62, "عشر ومائتين": 210,
        "ثلاث مائة": 300, "ثمان وعشرين وثلاث مائة": 328, "خمس وتسعين ومائة": 195,
        "أربع وثمانين وأربعمائة": 484, "تسع وأربعين وسبع مائة": 749,
    }
    bad = {k: (parse_number(k)[0], v) for k, v in tests.items() if parse_number(k)[0] != v}
    print("ok" if not bad else bad)
    print(years_in("مات سنة ثمان وعشرين أو بعدها بسنة"))
