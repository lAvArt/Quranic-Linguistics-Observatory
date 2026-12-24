# -*- coding: utf-8 -*-
"""
Parse Ibn Hajar's تقريب التهذيب into structured narrator records — no model.

Every entry is one formulaic sentence:
    <name …> [نزيل <place>] <grade> من [صغار|كبار|أوساط]? <ṭabaqa ordinal>
    [مات سنة <number words> …] <sigla>

Death years: Ibn Hajar omits the century and states the rule in his
introduction — ṭabaqa 1–2 died before 100, 3–8 after 100, 9 onward after 200
("ومن ندر عن ذلك بينته"). So a written year below 100 is shifted by the
ṭabaqa's century; a year that already states its hundreds is kept. The raw
words are kept alongside.

Source: OpenITI `0852IbnHajarCasqalani.TaqribTahdhib.JK000121-ara1.completed`.

Usage:
    python -X utf8 tools/rijal/parse_taqrib.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from arabic_numbers import parse_number  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
SRC = REPO / ".rijal-sources" / "openiti" / "0852IbnHajarCasqalani.TaqribTahdhib.JK000121-ara1.completed"
OUT = REPO / ".rijal-sources" / "derived" / "taqrib.jsonl"

PAGE_RE = re.compile(r"PageV(\d+)P(\d+)")
MS_RE = re.compile(r"\bms\d+\b")

ORDINALS = {
    "الأولى": 1, "الثانية": 2, "الثالثة": 3, "الرابعة": 4, "الخامسة": 5,
    "السادسة": 6, "السابعة": 7, "الثامنة": 8, "التاسعة": 9, "العاشرة": 10,
    "الحادية عشرة": 11, "الثانية عشرة": 12,
}
TABAQA_RE = re.compile(
    r"(?:من|رأس)\s+(?:(صغار|كبار|أوساط|اوساط)\s+)?(?:الطبقة\s+)?"
    r"(الحادية عشرة|الثانية عشرة|الأولى|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة)")
# Ordered strongest-first: the first grade phrase found wins.
GRADES = [
    "صحابي", "صحابية", "له صحبة", "ثقة ثبت", "ثقة حافظ", "ثقة فقيه", "ثقة", "صدوق ربما وهم",
    "صدوق يهم", "صدوق يخطئ", "صدوق له أوهام", "صدوق سيئ الحفظ", "صدوق",
    "لا بأس به", "مقبول", "لين الحديث", "مستور", "مجهول الحال", "مجهول",
    "ضعيف", "منكر الحديث", "متروك", "متهم بالكذب", "كذاب", "وضاع",
]
DEATH_RE = re.compile(r"(?:مات|قتل|توفي|استشهد)\s+(?:[^.]{0,30}?)سنة\s+((?:و?[ء-ي]+\s*){1,6})")
NAZIL_RE = re.compile(r"نزيل\s+([ء-ي]+)")
SIGLA_RE = re.compile(r"((?:\s(?:خ|م|د|ت|س|ق|ع|عخ|بخ|خت|مد|تم|كن|قد|سي|فق|ل|ر|ي|كد|عس|ص|ز|مق|خد|جه|4|م4|ع)){1,8})\s*$")


def century_for(tabaqa: int | None) -> int:
    if tabaqa is None:
        return 0
    return 0 if tabaqa <= 2 else (100 if tabaqa <= 8 else 200)


def parse_entry(num: int, text: str) -> dict:
    rec: dict = {"id": f"taqrib-{num}", "num": num, "text": text}
    t = TABAQA_RE.search(text)
    rec["tabaqa"] = ORDINALS[t.group(2)] if t else None
    rec["tabaqa_part"] = t.group(1) if t and t.group(1) else None
    pre = text[: t.start()] if t else text
    rec["grade"] = next((g for g in GRADES if re.search(rf"(?<![ء-ي]){g}(?![ء-ي])", pre)), None)
    if rec["tabaqa"] is None and rec["grade"] in ("صحابي", "صحابية", "له صحبة"):
        rec["tabaqa"] = 1  # Ibn Hajar: the first ṭabaqa is the Companions
    rec["name"] = re.split(r"\s(?:نزيل|ثقة|صدوق|مقبول|صحابي|ضعيف|متروك|لا بأس|مجهول|مستور)", pre)[0].strip()
    n = NAZIL_RE.search(pre)
    rec["nazil"] = n.group(1) if n else None
    d = DEATH_RE.search(text)
    rec["death"] = None
    if d:
        words = d.group(1).split()
        alt = None
        for k in range(len(words), 0, -1):
            v, approx = parse_number(" ".join(words[:k]))
            if v is not None:
                # "إحدى أو اثنتين وثلاثين": the alternatives share the tens.
                rest = words[k + 1:] if k < len(words) and words[k] == "أو" else []
                for j in range(len(rest), 0, -1):
                    v2, _ = parse_number(" ".join(rest[:j]))
                    if v2 is not None:
                        if v < 10 <= v2:
                            v = v2 - v2 % 10 + v
                        alt = v2
                        break
                full = v if v >= 100 else v + century_for(rec["tabaqa"])
                alt_full = None if alt is None else (alt if alt >= 100 else alt + century_for(rec["tabaqa"]))
                rec["death"] = {"year": full, "alt": alt_full, "written": v, "approx": approx,
                                "words": " ".join(words[:k]),
                                "century_rule": v < 100 and century_for(rec["tabaqa"]) > 0}
                break
    s = SIGLA_RE.search(text)
    rec["sigla"] = s.group(1).split() if s else []
    return rec


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    lines = SRC.read_text(encoding="utf-8").splitlines()
    entries: list[tuple[int, list[str], tuple[int, int] | None]] = []
    last_page = None
    for line in lines:
        m = re.match(r"^### \$ (\d+)\s+(.*)$", line)
        if m:
            entries.append((int(m.group(1)), [m.group(2)], last_page))
        elif line.startswith("~~") and entries:
            entries[-1][1].append(line[2:])
        elif line.startswith("### "):
            entries.append((-1, [], None))  # cross-reference stubs ($$$) end an entry
        for v, p in PAGE_RE.findall(line):
            last_page = (int(v), int(p))
    out = []
    for num, parts, page in entries:
        if num < 0:
            continue
        text = MS_RE.sub(" ", PAGE_RE.sub(" ", " ".join(parts)))
        text = re.sub(r"\s+", " ", text).strip()
        rec = parse_entry(num, text)
        rec["page_after"] = page
        out.append(rec)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in out) + "\n",
                   encoding="utf-8")
    c = Counter
    print(f"{len(out):,} entries -> {OUT}")
    print(f"tabaqa: {sum(r['tabaqa'] is not None for r in out):,}  grade: "
          f"{sum(r['grade'] is not None for r in out):,}  death year: "
          f"{sum(r['death'] is not None for r in out):,}  nazil: "
          f"{sum(r['nazil'] is not None for r in out):,}  sigla: {sum(bool(r['sigla']) for r in out):,}")
    print("grades:", c(r["grade"] for r in out).most_common(12))
    print("tabaqat:", sorted(c(r["tabaqa"] for r in out).items(), key=lambda kv: kv[0] or 0))


if __name__ == "__main__":
    main()
