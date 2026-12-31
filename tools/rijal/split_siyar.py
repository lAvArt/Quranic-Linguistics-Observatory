# -*- coding: utf-8 -*-
"""
Split al-Dhahabi's `سير أعلام النبلاء` (OpenITI mARkdown) into one record per
biography.

Source: OpenITI `0748Dhahabi.SiyarAclamNubala.Shamela0010906-ara1.mARkdown`,
the PRIMARY_VERSION of the Risala edition (ed. Shuʿayb al-Arnaʾūṭ et al., 3rd
ed. 1985). It is digital text derived from al-Maktaba al-Shamela and
human-reviewed by the OpenITI team, so no OCR is involved.

Structure we rely on (all typographic tags, not guesses):

  ### $  N - <name header> * (sigla)   one biography (man)
  ### $$ N - <name header>             one biography (woman)
  ### $ * N - …                        numbering irregular in the print edition
  ### | / || / |||                     section headers (e.g. الطبقة الأولى)
  # …                                  paragraph start
  ~~…                                  paragraph continuation (soft line wrap)
  PageVxxPyyy                          end of page yyy in volume xx

Entry numbers restart in every volume, so the stable id is `v{vol}-{num}`.
The volume of an entry is read from the first page marker after its header.

Output (JSONL, one entry per line) goes outside git, because the text itself is
third-party (OpenITI, CC BY-NC-SA). What we eventually publish is extracted
facts with their citations, not the prose.

Usage:
    python -X utf8 tools/rijal/split_siyar.py
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
SRC = (
    REPO
    / ".rijal-sources"
    / "openiti"
    / "0748Dhahabi.SiyarAclamNubala.Shamela0010906-ara1.mARkdown"
)
OUT = REPO / ".rijal-sources" / "derived" / "siyar-entries.jsonl"

ENTRY_RE = re.compile(r"^### (\${1,2}) ?(\*)? ?(.*)$")
SECTION_RE = re.compile(r"^### (\|+) ?(.*)$")
PAGE_RE = re.compile(r"PageV(\d+)P(\d+)")
# OpenITI milestone tokens (`ms6916`), inserted every ~300 words.
MILESTONE_RE = re.compile(r" ?\bms\d+\b ?")
NUM_RE = re.compile(r"^\s*(\d+)\s*-\s*(.*)$")
# Footnote call-outs of the print edition: "(2)", "(12)". Sigla like "(ع)" and
# "(م، ق)" are letters and must survive.
FOOTNOTE_RE = re.compile(r"\s?\(\d{1,3}\)")
# Six-books sigla after the name: (ع) (خ م) (م، ق) (د ت س ق) …
SIGLA_RE = re.compile(r"\(([خمدتسقعبفكلي ،,]+)\)\s*\.?\s*$")


def clean_text(raw: str) -> str:
    text = MILESTONE_RE.sub(" ", raw)
    text = PAGE_RE.sub("", text)
    text = FOOTNOTE_RE.sub("", text)
    text = text.replace("~~", "")
    text = re.sub(r"^# ", "", text, flags=re.M)
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


def join_paragraphs(lines: list[str]) -> str:
    """`# ` opens a paragraph, `~~` continues it: rebuild real paragraphs."""
    paras: list[str] = []
    for line in lines:
        if line.startswith("~~") and paras:
            paras[-1] += " " + line[2:].strip()
        else:
            paras.append(line.rstrip())
    return "\n".join(p for p in paras if p.strip())


def parse(path: Path) -> list[dict]:
    lines = path.read_text(encoding="utf-8").splitlines()
    sections: dict[int, str] = {}
    entries: list[dict] = []
    cur: dict | None = None
    last_page: tuple[int, int] | None = None

    def close() -> None:
        nonlocal cur
        if cur is None:
            return
        body = join_paragraphs(cur.pop("_lines"))
        pages = [(int(v), int(p)) for v, p in PAGE_RE.findall(body)]
        # A marker ends its page, so the entry starts on the page whose marker
        # comes first after the header (or the page after the last one seen).
        if pages:
            cur["vol"], cur["page_start"] = pages[0]
            cur["page_end"] = pages[-1][1] + (0 if body.rstrip().endswith(
                f"PageV{pages[-1][0]:02d}P{pages[-1][1]:03d}") else 1)
        elif cur.get("_prev_page"):
            v, p = cur["_prev_page"]
            cur["vol"], cur["page_start"], cur["page_end"] = v, p + 1, p + 1
        cur.pop("_prev_page", None)
        cur["text_raw"] = body
        cur["text"] = clean_text(body)
        cur["chars"] = len(cur["text"])
        entries.append(cur)
        cur = None

    for lineno, line in enumerate(lines, 1):
        m = ENTRY_RE.match(line)
        if m:
            close()
            marks, irregular, rest = m.groups()
            rest = MILESTONE_RE.sub(" ", rest).strip()
            n = NUM_RE.match(rest)
            num = int(n.group(1)) if n else None
            header = n.group(2).strip() if n else rest
            sig = SIGLA_RE.search(header)
            cur = {
                "num": num,
                "female": marks == "$$",
                "irregular_number": bool(irregular),
                "header": header,
                "sigla": sig.group(1).strip() if sig else None,
                "section": [sections[k] for k in sorted(sections)],
                "line": lineno,
                "_lines": [],
                "_prev_page": last_page,
            }
            continue
        s = SECTION_RE.match(line)
        if s:
            level = len(s.group(1))
            if level <= 2:
                close()
            sections = {k: v for k, v in sections.items() if k < level}
            sections[level] = s.group(2).strip()
            if cur is not None:
                cur["_lines"].append("# [" + s.group(2).strip() + "]")
            continue
        for v, p in PAGE_RE.findall(line):
            last_page = (int(v), int(p))
        if cur is not None and line.strip():
            cur["_lines"].append(line)
    close()

    seen: Counter[str] = Counter()
    for e in entries:
        base = f"v{e.get('vol', 0):02d}-{e['num'] if e['num'] is not None else 'x'}"
        seen[base] += 1
        e["id"] = "siyar-" + base + (f"-{seen[base]}" if seen[base] > 1 else "")
    return entries


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--src", type=Path, default=SRC)
    ap.add_argument("--out", type=Path, default=OUT)
    args = ap.parse_args()

    entries = parse(args.src)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with args.out.open("w", encoding="utf-8", newline="\n") as fh:
        for e in entries:
            order = ["id", "vol", "num", "page_start", "page_end", "female",
                     "irregular_number", "header", "sigla", "section", "line",
                     "chars", "text", "text_raw"]
            fh.write(json.dumps({k: e.get(k) for k in order},
                                ensure_ascii=False) + "\n")

    chars = sorted(e["chars"] for e in entries)
    vols = Counter(e.get("vol") for e in entries)
    dup = sum(1 for e in entries if e["id"].count("-") > 2)
    print(f"entries: {len(entries)}  (women: {sum(e['female'] for e in entries)})")
    print(f"volumes: {dict(sorted(vols.items(), key=lambda kv: kv[0] or 0))}")
    print(f"chars: total {sum(chars):,}  median {chars[len(chars)//2]:,}  "
          f"p95 {chars[int(len(chars)*.95)]:,}  max {chars[-1]:,}")
    print(f"no volume: {sum(1 for e in entries if not e.get('vol'))}  "
          f"duplicate ids: {dup}  with sigla: {sum(1 for e in entries if e['sigla'])}")
    print(f"-> {args.out}")


if __name__ == "__main__":
    main()
