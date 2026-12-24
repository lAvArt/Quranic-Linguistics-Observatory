# -*- coding: utf-8 -*-
"""
Split the other rijal works (OpenITI) into one record per person — no model.

Each work marks its entries in its own way; WORKS below holds the differences.
Common output, .rijal-sources/derived/works/<work>.jsonl:
  id, work, num, vol, page, female, name, header, section, chars, text
  deaths / births   years stated in the entry [{year, approx, words, said}]
  nazil             "نزيل X": the town the person settled in
and where the work gives them in a fixed form:
  death_range       Tarikh al-Islam's own layer, "[الوفاة: 261 - 270 ه]"
  qism              al-Isaba's four classes: 1 Companion by report, 2 child in
                    the Prophet's lifetime, 3 alive then but never met him,
                    4 listed as a Companion by mistake
  teachers/students marked lists (Tarikh al-Islam) and the fixed sentence
                    "روى عن … روى عنه …" (al-Jarh wa-l-Taʿdil)

The text is third-party (OpenITI, CC BY-NC-SA 4.0) and stays outside git.

Usage:
    python -X utf8 tools/rijal/split_works.py            # all, in parallel
    python -X utf8 tools/rijal/split_works.py --work isaba
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from multiprocessing import Pool
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from parse_tahdhib_kamal import (  # noqa: E402
    BIRTH_RE, DEATH_RE, SIG, clean, dated, fold, paragraphs, parse_item, split_items,
)

REPO = Path(__file__).resolve().parents[2]
SRC = REPO / ".rijal-sources" / "openiti"
D = REPO / ".rijal-sources" / "derived"
OUT = D / "works"

# head: where the name is. "line" = on the ### line and running on into the
# text; "title" = the ### line is a title, the text repeats the name;
# "below" = the ### line is empty or a bare number, the name opens the text.
WORKS = {
    "isaba": {"file": "0852IbnHajarCasqalani.IsabaFiTamyiz*", "head": "line"},
    "istiab": {"file": "0463IbnCabdBarr.Isticab*", "head": "line"},
    "usd": {"file": "0630IbnAthirCizzDin.UsdGhaba*", "head": "title"},
    "ibnsaad": {"file": "0230IbnSacd.TabaqatKubra*", "head": "title"},
    "jarh": {"file": "0327IbnAbiHatimRazi.JarhWaTacdil*", "head": "below"},
    "kabir": {"file": "0256Bukhari.TarikhKabir*", "head": "line"},
    "baghdad": {"file": "0463KhatibBaghdadi.TarikhBaghdad*", "head": "line"},
    "dimashq": {"file": "0571IbnCasakir.TarikhDimashq*", "head": "line"},
    "tarikhislam": {"file": "0748Dhahabi.TarikhIslam*", "head": "below"},
    "tadhkira": {"file": "0748Dhahabi.TadhkiratHuffaz*", "head": "line"},
    "wafayat": {"file": "0681IbnKhallikan.Wafayat*", "head": "title"},
    "tahdhib": {"file": "0852IbnHajarCasqalani.TahdhibTahdhib*", "head": "line"},
}
ENTRY = re.compile(r"^### (\$BIO_(?:MAN|WOM)\$|\${1,2}(?!\$|B))\s*(.*)$")
HEAD_NUM = re.compile(r"^\W*(\d+)\s*[-–]?\s*")
RANGE = re.compile(r"\[\s*الوفاة\s*:\s*(\d+)\s*(?:-\s*(\d+))?\s*ه?ـ?\s*\]")
QISM = {"الاول": 1, "الثاني": 2, "الثالث": 3, "الرابع": 4}
NAZIL = re.compile(r"نزيل\s+([ء-ي]+(?:\s+(?:المقدس|النهر))?)")
# Where a name stops and the sentence about the person starts.
STOP = re.compile(
    r"\s(?=(?:ذكر[هت]?|ذكرها|قال|قالت|وقال|روى|روي|روت|سمع|سمعت|سكن|شهد|شهدت|يأتي|تأتي|تقدم|تقدمت|حدث|استدركه|أدرك|"
    r"أسلم|أسلمت|له|لها|كان|كانت|وكان|وكانت|مات|توفي|قتل|بايع|بايعت|وهو|وهي|هو|هي|من أهل|عداده|يروي|عن|كذا|"
    r"أحد|إحدى|ولد|قدم|كتب|حكى|وفد|صحابي|تابعي|مجهول|ثقة|اختلف|وحدث|ولي|في الصحابة|قلت|رأى|أورده|أخرجه|جاء|يعد|"
    r"ويقال|وقيل|يقال|قيل|يعرف|المعروف|صاحب)\s)")
JARH = re.compile(r"روى\s+عن\s+(?!ه\b)(.+?)(?=\sروى\s+عنه|\sسمعت|\sسئل|\sسألت|\sنا\s|\sحدثنا|\sقال|\sيعد|$)")
JARH_S = re.compile(r"روى\s+عنه\s+(.+?)(?=\sسمعت|\sسئل|\sسألت|\sنا\s|\sحدثنا|\sأنا\s|\sقال|\sوقال|\sيعد|$)")


# Sigla before a name: "خ د ت: محمد …" (Tarikh al-Islam) and, in Tahdhib
# al-Tahdhib, sigla followed by the same books written out.
BOOK = (r"(?:البخاري|مسلم|أبي داود|أبو داود|الترمذي|النسائي|ابن ماجة|بن ماجة|ابن ماجه|بن ماجه|الأربعة|الستة|الجماعة|"
        r"التعاليق|التعليق|الأدب المفرد|الأدب|القدر|المراسيل|الشمائل|اليوم والليلة|عمل اليوم والليلة|التفسير|خصائص علي|"
        r"مسند مالك|مسند علي|خلق أفعال العباد|جزء القراءة|رفع اليدين|المقدمة|الناسخ والمنسوخ|التفرد|المسائل|فضائل الأنصار)")
SIGLA_LEAD = re.compile(rf"^\W*(?:{SIG}|تمييز|ن|سن|\d)(?:[\s،,()]+(?:{SIG}|تمييز|ن|سن|\d))*\s*[):\-]*\s+(?=[ء-ي])")
BOOKS_LEAD = re.compile(rf"^(?:(?:و\s?|في\s|وفي\s|في كتاب\s)*{BOOK}\s+)+")


def bare_name(full: str) -> tuple[str, list[str]]:
    """Drop leading sigla; return them with the rest of the header."""
    m = SIGLA_LEAD.match(full)
    if not m:
        return full, []
    rest = full[m.end():]
    return BOOKS_LEAD.sub("", rest), re.findall(SIG, m.group(0))


def with_century(d: dict, rng: list[int]) -> None:
    """"سنة إحدى وستين" under the heading 261-270: the heading gives the
    century. Filled in only if exactly one century fits; the words stay as is."""
    if d["year"] >= 100:
        d["off_range"] = not rng[0] - 1 <= d["year"] <= rng[1] + 1
        return
    fit = [c + d["year"] for c in range(0, 1000, 100) if rng[0] <= c + d["year"] <= rng[1]]
    if not fit and d["year"] < 10 and rng[1] - rng[0] < 10:
        # "توفي سنة ست أيضا" under 291-300: only the unit is written
        fit = [y for y in range(rng[0], rng[1] + 1) if y % 10 == d["year"]]
    if len(fit) == 1:
        d["written"], d["year"], d["century_source"] = d["year"], fit[0], "layer heading"
    else:
        d["off_range"] = True


def first_words() -> set[str]:
    """How names open, learned from Tahdhib al-Kamal's comma-separated lists."""
    c: Counter = Counter()
    for l in (D / "tahdhib-kamal.jsonl").read_text(encoding="utf-8").splitlines():
        r = json.loads(l)
        c.update(i["n"].split()[0] for i in r["teachers"] + r["students"])
    return {w for w, k in c.items() if k >= 12 and len(w) > 2}


def names(text: str, first: set[str]) -> list[dict]:
    return [r for it in split_items(clean(text), first) if (r := parse_item(it))]


def marked_lists(raw: list[str], first: set[str]) -> dict[str, list[dict]]:
    """Tarikh al-Islam: `# --- teachers/students #` opens the block and
    `#~:students:` switches; the block ends at the next plain paragraph."""
    text = {"teachers": "", "students": ""}
    mode = None
    for l in raw:
        if re.match(r"^# --- teachers", l):
            mode = "teachers"
        elif re.match(r"^#~:(teachers|students):", l):
            mode = re.match(r"^#~:(\w+):", l).group(1)
        elif l.startswith("# ") or l.startswith("#~:"):
            mode = None
        elif mode and l.startswith("~~"):
            text[mode] += " " + l[2:]
    out = {}
    for side, t in text.items():
        t = re.sub(r"^\s*و?(?:روى|حدث|سمع|يروي|أخذ|تفقه)?\s*(?:عنهما|عنها|عنه|عن|من)?\s*:?\s*", "", clean(t))
        cut = re.search(r"\.\s", t)  # what follows the full stop is comment
        out[side] = names(t[: cut.start()] if cut else t, first) if t else []
    return out


def split(work: str) -> str:
    cfg = WORKS[work]
    path = next(SRC.glob(cfg["file"]))
    first = first_words()
    entries: list[dict] = []
    cur = None
    page = (1, 0)
    sections: dict[int, str] = {}
    qism = None
    for line in path.read_text(encoding="utf-8").splitlines():
        m = ENTRY.match(line)
        if m:
            cur = {"female": m.group(1) in ("$$", "$BIO_WOM$"), "head": m.group(2), "lines": [],
                   "page": page, "section": [sections[k] for k in sorted(sections)], "qism": qism}
            entries.append(cur)
        elif line.startswith("### "):
            cur = None
            s = re.match(r"^### (\|+)\s*(.*)$", line)
            if s:
                lv, title = len(s.group(1)), clean(s.group(2)).strip(" ()")
                sections = {k: v for k, v in sections.items() if k < lv}
                sections[lv] = title
                if work == "isaba":
                    q = re.search(r"القسم\s+(الاول|الثاني|الثالث|الرابع)", fold(title).replace("القسم الأول", "القسم الاول"))
                    if q and "خالي" not in title:
                        qism = QISM[q.group(1)]
                    elif "حرف" in title:
                        qism = 1  # every letter opens with the first class
        elif cur is not None and line.strip():
            cur["lines"].append(line)
        for v, p in re.findall(r"PageV(\d+)P(\d+)", line):
            page = (int(v), int(p))

    out = []
    seen: Counter = Counter()
    stats: Counter = Counter()
    for e in entries:
        head = e["head"]
        lines = list(e["lines"])
        if cfg["head"] == "line":
            while lines and lines[0].startswith("~~"):
                head += " " + lines.pop(0)[2:]
        elif cfg["head"] == "below" and lines:
            head += " " + re.sub(r"^#\s*", "", lines.pop(0))
            while lines and lines[0].startswith("~~"):
                head += " " + lines.pop(0)[2:]
        head = clean(head)
        rng = RANGE.search(head)
        full = clean(RANGE.sub(" ", head))
        n = HEAD_NUM.match(full)
        num = int(n.group(1)) if n else None
        full = full[n.end():] if n else full
        full = re.sub(r"^[^ء-ي]+", "", full)
        if not full and lines:  # a number alone on the ### line
            full = re.sub(r"^[^ء-ي]+", "", clean(paragraphs(lines)[0]))
        full, sigla = bare_name(full) if work in ("tarikhislam", "tahdhib", "tadhkira", "jarh") else (full, [])
        if cfg["head"] == "title":
            # "جبير بن النعمان" as title, "بن أمية." opening the text
            for p in paragraphs(lines)[:4]:
                p = clean(p)
                if re.match(r"(?:بن|بنت|ابن)\s", p):
                    full = re.sub(r"\s+(?:بن|بنت)$", "", full.rstrip(" .")) + " " + re.split(r"[.،]", p)[0]
                    break
        full = re.sub(r"\s\d+(?=\s)", "", full)
        name = STOP.split(re.split(r"[.،:\[]", full)[0] + " ")[0].strip()
        paras = [clean(p) for p in paragraphs([l for l in lines if not re.match(r"^#( ---|~:)", l)])]
        body = "\n".join(p for p in ([full] if cfg["head"] != "title" else []) + paras if p)
        rec = {"id": "", "work": work, "num": num, "vol": e["page"][0], "page": e["page"][1] + 1,
               "female": e["female"], "sigla": sigla, "name": name, "header": full[:300], "section": e["section"]}
        nz = NAZIL.search(body[:600])
        rec["nazil"] = nz.group(1) if nz else None
        scan = body.split("\n")
        rec["deaths"], rec["births"] = dated(scan, DEATH_RE)[:8], dated(scan, BIRTH_RE)[:4]
        if rng:
            rec["death_range"] = [int(rng.group(1)), int(rng.group(2) or rng.group(1))]
            for d in rec["deaths"]:
                with_century(d, rec["death_range"])
        if work == "isaba":
            rec["qism"] = e["qism"]
        if work == "tarikhislam":
            rec.update(marked_lists(e["lines"], first))
        if work == "jarh":
            t, s = JARH.search(body), JARH_S.search(body)
            rec["teachers"] = names(t.group(1), first) if t else []
            rec["students"] = names(s.group(1), first) if s else []
        rec["chars"], rec["text"] = len(body), body
        base = f"{work}-v{rec['vol']:02d}-" + (str(num) if num is not None else f"p{rec['page']}")
        seen[base] += 1
        rec["id"] = base + (f"-{seen[base]}" if seen[base] > 1 else "")
        out.append(rec)
        for k in ("deaths", "births", "nazil", "death_range", "teachers", "students"):
            stats[k] += bool(rec.get(k))
        stats["relations"] += len(rec.get("teachers", [])) + len(rec.get("students", []))
        stats["women"] += rec["female"]
        stats["no name"] += not name
        stats["long name"] += len(name) > 120
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT / f"{work}.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
        for r in out:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    q = f" qism {dict(sorted(Counter(r['qism'] or 0 for r in out).items()))}" if work == "isaba" else ""
    return f"{work:12} {len(out):6,} people  " + "  ".join(f"{k} {v:,}" for k, v in stats.items() if v) + q


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--work", choices=list(WORKS))
    args = ap.parse_args()
    todo = [args.work] if args.work else list(WORKS)
    with Pool(min(5, len(todo))) as pool:
        for line in pool.imap_unordered(split, todo):
            print(line, flush=True)


if __name__ == "__main__":
    main()
