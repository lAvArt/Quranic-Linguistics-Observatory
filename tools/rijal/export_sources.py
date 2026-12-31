# -*- coding: utf-8 -*-
"""
The books behind the codes in entry ids ("tarikhislam-v05-313"), for the interface.

Titles and authors come from the headers of the OpenITI files and OpenITI's own
catalogue, the edition from the headers or, where they are silent, the catalogue's note; what they do not say stays out. `how` an id is numbered is
counted from the ids themselves.

Output: .rijal-sources/derived/export/sources.json

Usage:
    python -X utf8 tools/rijal/export_sources.py [--list]
"""

from __future__ import annotations

import csv
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from split_works import D, EXTRA, MENTIONS, SRC, SUPPORT, WORKS  # noqa: E402

CORE = {"tk": "0742Mizzi.TahdhibKamal.", "siyar": "0748Dhahabi.SiyarAclamNubala.", "taqrib": "0852IbnHajarCasqalani.TaqribTahdhib."}
EMPTY = {"", "NODATA", "NOTGIVEN", "NOCODE", "غير محدد", "بدون", "بلا", "لا يوجد"}
FIELDS = {"editor": "EdEDITOR", "edition": "EdNUMBER", "publisher": "EdPUBLISHER", "place": "EdPLACE", "year": "EdYEAR"}


def file_of(code: str) -> Path:
    if code in CORE:
        pattern = CORE[code] + "*"
    elif code in EXTRA:
        t = (Path(__file__).parent / "books" / f"{code}.py").read_text(encoding="utf-8")
        pattern = re.search(r'"(\d{4}[A-Za-z]+(?:\.[A-Za-z]+)?)[.*A-Za-z0-9-]*"', t).group(1) + "*"
    else:
        pattern = WORKS[code]["file"]
    found = [p for p in SRC.glob(pattern)]
    if len(found) != 1:
        raise SystemExit(f"{code}: {pattern} fits {len(found)} files")
    return found[0]


def header(f: Path) -> dict:
    h = {}
    with f.open(encoding="utf-8", errors="replace") as fh:
        for l in fh:
            if l.startswith("#META#Header#End#"):
                break
            m = re.match(r"#META#\s*(?:\d+\.)?(\S+?)\s*::\s*(.*)", l)
            if m and m.group(2).strip() not in EMPTY:
                h.setdefault(m.group(1), " ".join(m.group(2).split()))
    return h


def first(t: str) -> str:
    """The first of several forms " :: " apart, without line marks."""
    return " ".join(t.split(" :: ")[0].replace("¶", " ").split())


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    csv.field_size_limit(10_000_000)
    with (SRC.parent / "catalog" / "openiti-meta.csv").open(encoding="utf-8", newline="") as fh:
        cat = {r["versionUri"]: r for r in csv.DictReader(fh, delimiter="\t")}
    ids: dict[str, Counter] = defaultdict(Counter)
    with (D / "map-people.jsonl").open(encoding="utf-8") as fh:
        for l in fh:
            for e, _ in json.loads(l)["entries"]:
                m = re.match(r"(.+?)-v(\d+)-(p?)\d+", e)
                code = m.group(1) if m else e.split("-")[0]
                ids[code]["entries"] += 1
                if m:
                    ids[code]["page" if m.group(3) else "number"] += 1
                    ids[code]["no volume"] += m.group(2) == "00"
    out = {}
    for code in [*CORE, *WORKS, *EXTRA]:
        f = file_of(code)
        uri = re.sub(r"\.(mARkdown|completed|inProgress)$", "", f.name)
        h, c, n = header(f), cat.get(uri, {}), ids[code]
        title = h.get("BookTITLE") or first(c.get("title_ar") or "")
        names = [n.strip() for n in (c.get("author_ar") or "").split(" :: ")]
        lat, known = first(c.get("title_lat") or ""), c.get("author_lat_shuhra")
        # plain letters are only the file's name taken apart ("Jarh Wa Tacdil"), "_" a broken sign
        lat = None if lat.isascii() or "_" in lat else lat
        x = {"title": re.sub(r"\s*\(.*", "", title), "title_lat": lat,
             "author_short": names[0] if known and len(names) > 1 and not names[0].startswith("بن ") else None,
             "author_short_lat": known,
             "author": names[-1] or h.get("AuthorAKA") or h.get("AuthorNAME"),
             "author_full": h.get("AuthorNAME"), "author_died": int(uri[:4]), "volumes": h.get("BookVOLS")}
        x["author"] = x["author"].replace("أبيالكرم", "أبي الكرم")
        x.update({k: h.get(v) for k, v in FIELDS.items()})
        if "الطبعة: 0" in (x["year"] or ""):  # a list of printings volume by volume with 0 and 1900 for "unknown"
            x["year"] = None
        if not x["editor"] and not x["publisher"]:  # the header says nothing: what the catalogue notes
            x["edition_note"] = " · ".join(p for p in (c.get("ed_info") or "").split(" :: ") if not p.startswith("http"))
        x.update({"openiti": uri, "openiti_url": c.get("url") or None, "digital_id": uri.split(".")[2].split("-")[0],
                  "licence": "CC BY-NC-SA 4.0", "entries": n["entries"],
                  "locator": "number" if code in ("tk", "siyar", "taqrib") or n["number"] and not n["page"] else "page" if not n["number"] else "mixed",
                  "volume_unknown": 0 if code == "khalifa" else n["no volume"],  # one volume, its pages are real
                  "mentions_only": code in MENTIONS, "names_only": code in SUPPORT})
        out[code] = {k: v for k, v in x.items() if v not in (None, "", False, 0)}
    if "--list" in sys.argv:
        for k, x in out.items():
            print(k, "|", x.get("title"), "|", x.get("author"), "|", (x.get("author_full") or "")[:70], "|", x["author_died"], "|", " · ".join(x[f] for f in FIELDS if f in x), "|", x["locator"], x.get("volume_unknown", ""), x["digital_id"])
        return
    (D / "export").mkdir(exist_ok=True)
    (D / "export" / "sources.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
    print(f"{len(out)} books; without a title {sum('title' not in x for x in out.values())}, an author {sum('author' not in x for x in out.values())}, "
          f"an editor or publisher {sum('editor' not in x and 'publisher' not in x for x in out.values())}, a link {sum('openiti_url' not in x for x in out.values())}")
    lost = sorted(set(ids) - set(out))
    print("codes in the ids without a book:", lost)


if __name__ == "__main__":
    main()
