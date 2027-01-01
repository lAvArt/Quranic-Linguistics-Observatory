# -*- coding: utf-8 -*-
"""
Parse Arabic number words as used for Hijri years in rijal books.

    ثمان وعشرين ومائتين  -> 228
    ثلاث عشرة ومائتين     -> 213
    إحدى وستين            -> 61
    سنة مائة              -> 100
    بضع وثمانين           -> 80 with approx=True (بضع/نيف = 3..9, unknown)
    ست وأربعين وخمس       -> 546 (the word for hundred is lost, or stands apart: "وخمس ومائة")
    ثلاث وأربع وستين      -> 63 with approx=True (63 or 64)
    تسع وثمانية ومائتين   -> 289 with approx=True (the ending of ثمانين is lost)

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
    """Return (value, approx). value None if any token is not a number word;
    (None, True) if it is a number, but what number cannot be told."""
    s = _norm(phrase)
    # "ثلاثمائة" / "ثلاث مائة" / "ثلاثة مائة" -> units × 100
    s = re.sub(r"(ثلاث|اربع|خمس|ست|سبع|ثمان|تسع)(?:ه|ي|يه)?\s*(مائه|مئه|ميه|مايه)", r"\1_مائه", s)
    s = re.sub(r"(ين|عشره?) و(ثلاث|اربع|خمس|ست|سبع|ثمان|تسع)ين (?:مائه|مئه|ميه|مايه)", r"\1 و\2_مائه", s)  # "وخمسين مائة" for وخمسمائة
    words = []  # (word, joined to the one before by "and")
    for raw in s.split():
        t = raw if raw in UNITS else raw.removeprefix("و")
        known = t in UNITS or t in TEN or t in TENS or t in HUNDREDS or t in VAGUE or "_مائه" in t
        if not known or "_مائه" in t and t.split("_")[0] not in UNITS:
            return None, False
        words.append((t, t != raw))
    if not words:
        return None, False
    unit = tens = hundreds = 0
    approx = False
    second = []  # more units before any ten: "ثلاث وأربع وستين", "تسع وثمانية ومائتين"
    loose = False  # "سبع وثلاث ومائة": 137 or 307
    i = 0
    while i < len(words):
        t, joined = words[i]
        then = words[i + 1][0] if i + 1 < len(words) else ""
        i += 1
        if "_مائه" in t:
            hundreds += UNITS[t.split("_")[0]] * 100
        elif t in HUNDREDS:
            loose = bool(second) and not hundreds and HUNDREDS[t] == 100
            hundreds += HUNDREDS[t]
        elif t in VAGUE:
            approx = True
        elif t in TENS or t in TEN:
            if tens > 20 and not unit and t in TENS:
                unit, tens, approx = tens // 10, TENS[t], True  # "ستين وخمسين" for ست وخمسين
            elif tens:
                approx = True  # a second year
            else:
                tens = TENS.get(t, 10)
        elif not unit and not tens:
            unit = UNITS[t]
        elif hundreds:
            return None, False  # the number was complete
        elif not tens:
            second.append(t)
            if not joined:
                return None, True
        elif then in TENS or then in TEN:
            i, approx = i + 1, True  # "ثمان وثمانين وتسع وثمانين": a second year
        elif UNITS[t] < 3 or not joined and HUNDREDS.get(then) != 100 or HUNDREDS.get(then) == 200:
            return None, False
        elif not unit and then in HUNDREDS:
            return None, True  # "أربعين وثمان ومائة": 148 or 840
        else:  # "ست وأربعين وخمس", "ست وأربعين وخمس ومائة": 546
            hundreds = UNITS[t] * 100
            i += bool(HUNDREDS.get(then))
    if second and tens:
        approx = True
    elif second:
        t, u = second[0], UNITS[second[0]]
        if not hundreds or loose or len(second) > 1 or t == "ثمان" and unit == 7:
            return None, True
        approx = True
        if u != unit + 1 or t in ("ثماني", "ثمانيه"):  # the ending of the ten is lost
            tens = u * 10
    return unit + tens + hundreds, approx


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
                if words[:k] != ["واحده"]:  # "in one year"
                    out.append((v, approx, " ".join(words[:k])))
                break
            if approx:
                break  # no part of it is the year either
    return out


if __name__ == "__main__":
    tests = {
        "ثمان وعشرين ومائتين": 228, "ثلاث عشرة ومائتين": 213, "إحدى وستين": 61,
        "مائة": 100, "ست وثلاثين": 36, "ثنتين وستين": 62, "عشر ومائتين": 210,
        "ثلاث مائة": 300, "ثمان وعشرين وثلاث مائة": 328, "خمس وتسعين ومائة": 195,
        "ثلاث وأربع وستين": 63, "إحدى واثنتين وستين وخمسمائة": 561, "ست وسبع ومائتين": 206, "خمس وست عشرة وأربعمائة": 415,
        "تسع وثمانية ومائتين": 289, "تسع وثماني وأربع مية": 489, "خمس وثلاثمائة": 305, "مائة وخمس": 105,
        "ست وأربعين وخمس": 546, "ست وأربعين وخمس ومائة": 546, "ثلاث عشرة وثماني مائة": 813, "سبع وثلاثين ثلاث ومائة": 337,
        "ثمان وستين وسبع وسبعين وثمان وسبعين": 68, "ستين وخمسين ومائتين": 256, "سبع وتسعين وثلاثين مائة": 397, "واحدة وستين": 61, "خمس وأربعين مائة": 145,
        "خمسين وأربع": 450, "تسع وسبعين وثلاثة مائة": 379,
        "سبع وثلاث ومائة": None, "ثمان وأربع": None, "خمس ومائتين وخمس": None, "أربعين وثمان ومائة": None, "سبع وستين أحد عشر": 67,
        "أربع وثمانين وأربعمائة": 484, "تسع وأربعين وسبع مائة": 749,
    }
    bad = {k: (parse_number(k)[0], v) for k, v in tests.items() if parse_number(k)[0] != v}
    print("ok" if not bad else bad)
    print(years_in("مات سنة ثمان وعشرين أو بعدها بسنة"), years_in("سنة ثلاث وخمسين أحد عشر"), years_in("سنة خمس وست"))
