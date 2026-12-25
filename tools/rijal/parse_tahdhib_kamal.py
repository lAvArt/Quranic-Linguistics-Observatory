# -*- coding: utf-8 -*-
"""
Parse al-Mizzi's تهذيب الكمال into structured narrator records — no model.

This is the main "who heard from whom" source: for each of the ~8,000
narrators of the Six Books, al-Mizzi gives a full list of teachers
("روى عن:") and students ("روى عنه:"), each name followed by the sigla of the
books that hold the link, and notes such as "ولم يسمع منه" (did not hear from
him) or "مرسل" (a gap in the chain). The lists are written in a fixed format,
so a script reads them exactly; every relation stays tied to a printed page.

Output: .rijal-sources/derived/tahdhib-kamal.jsonl, one line per narrator:
  id, num, female, tamyiz, sigla, name, header, page (vol, page),
  teachers / students: [{n, books, rel?, flags?}]
  deaths / births: [{year, approx, words, said}] — every year reported, in
  book order. Al-Mizzi often quotes several scholars who disagree, so none is
  picked here.

Source: OpenITI `0742Mizzi.TahdhibKamal.Shamela0003722-ara1.mARkdown`
(ed. Bashshar ʿAwwad Maʿruf, Muʾassasat al-Risala, 35 vols).

Usage:
    python -X utf8 tools/rijal/parse_tahdhib_kamal.py
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from arabic_numbers import _norm as YEAR_NORM, years_in  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
SRC = REPO / ".rijal-sources" / "openiti" / "0742Mizzi.TahdhibKamal.Shamela0003722-ara1.mARkdown"
OUT = REPO / ".rijal-sources" / "derived" / "tahdhib-kamal.jsonl"

ENTRY_RE = re.compile(r"^### (\${1,2}) \(?(\d+)\)?\s*[-–]?\s*(.*)$")
# Volume 3 writes "(415)", and a few of its headers lost their `###` tag.
UNTAGGED_RE = re.compile(r"^# \((\d{3})\)\s*[-–]\s*(.*)$")
PAGE_RE = re.compile(r"PageV(\d+)P(\d+)")
NOISE_RE = re.compile(r"PageV\w+?P\d+|\bms\d+\b|\(\d{1,3}\)|\[\d{1,3}\]")
SIG = r"(?:خت|خد|خ|مد|مق|م|د|تم|ت|سي|س|ص|عس|عخ|ع|كن|كد|ق|فق|بخ|ر|ي|ل|ف|صد|4)"
SIGLA_HEAD_RE = re.compile(rf"^((?:{SIG}\s*[،,]?\s*)+)\s*[:-]\s*")
BOOKS_RE = re.compile(rf"\(\s*((?:{SIG}\s*[،,]?\s*)+)\)")
TEACH_RE = re.compile(r"^(?:و?(?:روى|يروي|حدث|سمع)\s+عن|عن)\s*:\s*")
STUD_RE = re.compile(r"^(?:و?(?:روى|يروي|حدث)\s+عن(?:ه|ها|هما)|عن(?:ه|ها))\s*:\s*")
STOP_RE = re.compile(r"^(?:و?(?:قال|ذكر|روى|حكى|زاد)\b|له\b|أخبرنا\b)")

REL = {
    "ابي": "father", "ابو": "father", "ابن": "son", "ابنا": "son", "ابنت": "daughter", "اخي": "brother", "اخو": "brother",
    "اخت": "sister", "عم": "paternal uncle", "عمت": "paternal aunt", "خال": "maternal uncle",
    "خالت": "maternal aunt", "جد": "grandfather", "جدت": "grandmother", "ام": "mother",
    "مولا": "patron/client", "مولي": "patron/client", "زوج": "spouse", "زوجت": "wife", "امرات": "wife",
}
REL_RE = re.compile(
    r"^((?:ابن |بنت |ابن ابن |ابني |بني )?)(ابي|ابو|ابنا|ابنت|ابن|اخي|اخو|اخت|عمت|عم|خالت|خال|جدت|جد|ام|مولا|مولي|زوجت|زوج|امرات)"
    r"(?:ه|ها|هما)(?=\s|$|:)")
FLAGS = [
    ("not_heard", re.compile(r"(?:لم|ولم)\s+يسمع|(?:لم|ولم)\s+يلق|غير سماع|ما سمع")),
    ("not_met", re.compile(r"(?:لم|ولم)\s+يدرك")),
    ("mursal", re.compile(r"مرسل|منقطع")),
    ("doubtful", re.compile(r"إن كان محفوظا|والصحيح|وفيه نظر|إن كان محفوظ|يقال|على خلاف|فيما قيل")),
    ("saw", re.compile(r"رآه|رؤية|رأى|ورآه")),
    ("through_another", re.compile(r"بينهما|عن رجل عنه")),
]
# An item that opens like this describes the previous person.
DESC_RE = re.compile(
    r"^و?(?:هو|هي|هم|هما|يقال|قيل|يعرف|المعروف|كان|كانت|لم|له|ليس|في|من|إن|على|اسمه|اسمها|لا|ما|الصحيح|المحفوظ|قال)\b")
CROWD_RE = re.compile(r"^و?(?:طبقته|طبقتهم|طبقتهما|طبقتها|الناس|الكبار|جماعة|غيره|غيرهم|غيرهما|آخرون|آخرين|خلق|جمع|طائفة|عدة)\b")
DEATH_RE = re.compile(r"(?:مات|ماتت|توفي|توفيت|قتل|قتلت|استشهد|هلك|وفاته|موته)\b")
BIRTH_RE = re.compile(r"(?:ولد|ولدت|مولده|مولدها|مولدي)\b")

_DIAC = re.compile(r"[\u0610-\u061a\u064b-\u065f\u0670\u0640]")


def fold(s: str) -> str:
    s = _DIAC.sub("", s or "")
    s = re.sub("[أإآٱ]", "ا", s).replace("ى", "ي").replace("ة", "ه")
    return " ".join(s.split())


def clean(s: str) -> str:
    s = NOISE_RE.sub(" ", s.replace("<span>", " ").replace("</span>", " "))
    s = re.sub(r"\s+", " ", s)
    return re.sub(r"\s+([،.:؛])", r"\1", s).strip()


def split_items(text: str, first: set[str] | None = None) -> list[str]:
    """Names in a list: separated by commas, every one after the first opening
    with a joined `و`. A piece without it goes on describing the person before.

    `first` holds the common opening words of names, learned from the lists that
    do have commas. Some volumes print lists without them, so inside a piece a
    `و` joined to such a word also starts a new name. It also protects names
    that begin with و themselves (وكيع, وهب) where the joining و is missing."""
    text = text.strip().rstrip(".").strip()
    items: list[str] = []
    # commas inside sigla "(م، ق)" do not separate names
    guarded = re.sub(r"\(([^)]*)\)", lambda m: "(" + m.group(1).replace("،", " ") + ")", text)
    for piece in guarded.split("،"):
        piece = piece.strip()
        if not piece:
            continue
        if first:
            toks = piece.split()
            cut = [0]
            for i in range(1, len(toks)):
                if i == 1 and toks[0] not in first:
                    continue
                if toks[i].startswith("و") and toks[i][1:] in first and toks[i] not in first \
                        and toks[i - 1] not in ("عليه", "بن", "ابن", "بنت", "أبي", "أبو", "أم", "عبد", "آل"):
                    cut.append(i)
            if len(cut) > 1:
                cut.append(len(toks))
                parts = [" ".join(toks[a:b]).rstrip(".") for a, b in zip(cut, cut[1:])]
                piece = parts[0]
                extra = [x[1:] for x in parts[1:]]
            else:
                extra = []
        else:
            extra = []
        if not items:
            items.append(piece)
        elif not piece.startswith("و") or DESC_RE.match(piece):
            items[-1] += "، " + piece
        else:
            head = piece.split()[0]
            own = first and head in first and head[1:] not in first
            items.append(piece if own else piece[1:].strip())
        items += extra
    return items


def parse_item(raw: str) -> dict | None:
    raw = re.sub(r"^(?:عن|من)\s*:?\s+", "", raw).strip()
    if not raw or CROWD_RE.match(raw):
        return None
    if re.match(r"(?:النبي|رسول الله)\b", raw):
        raw = "النبي" + "".join(re.findall(r"\s*\([^)]*\)", raw)[:1])
    books = [b for m in BOOKS_RE.finditer(raw) for b in re.findall(SIG, m.group(1))]
    flags = [k for k, rx in FLAGS if rx.search(raw)]
    name = re.sub(r"\([^)]*\)", " ", raw)
    name = re.split(r"،|:|\s-\s|\s(?=(?:ولم|مرسل|وهو|وهي|وقيل|ويقال|يقال|إن كان|فيما)\b)", name)[0]
    name = re.sub(r"\s+و(?:غيره|غيرهم|غيرهما|جماعة|طائفة|آخرون|آخرين|خلق|عدة|طبقتهم|طبقته)\b.*$", "", name)
    name = re.sub(r"\s+", " ", name).strip(" .-[]\"")
    if len(name) < 2:
        return None
    rec: dict = {"n": name}
    if books:
        rec["books"] = list(dict.fromkeys(books))
    f = fold(name)
    r = REL_RE.match(f)
    if r:
        pre, base = r.group(1).strip(), REL[r.group(2)]
        rec["rel"] = f"{pre}:{base}" if pre else base
        rest = f[r.end():].strip()
        if rest:
            rec["n_only"] = " ".join(name.split()[-len(rest.split()):])
    if flags:
        rec["flags"] = flags
    if raw != name:
        rec["raw"] = raw[:200]
    return rec


def paragraphs(lines: list[str]) -> list[str]:
    out: list[str] = []
    for l in lines:
        if l.startswith("~~") and out:
            out[-1] += " " + l[2:]
        else:
            out.append(re.sub(r"^#\s?", "", l))
    return out


def dated(paras: list[str], rx: re.Pattern) -> list[dict]:
    found = []
    for p in paras:
        for sent in re.split(r"(?<=[.؛])\s", p):
            m = rx.search(sent)
            if not m:
                continue
            tail = sent[m.start(): m.start() + 170]
            other = (BIRTH_RE if rx is DEATH_RE else DEATH_RE).search(tail, m.end() - m.start())
            if other:
                tail = tail[: other.start()]
            for v, approx, words in years_in(tail)[:2]:
                rec = {"year": v, "approx": approx, "words": words, "said": clean(sent)[:160]}
                # "سنة سبع، أو ثمان عشرة ومئتين": the first number borrows its
                # tens and hundreds from the second, so alone it is no year.
                if v < 100 and re.search(re.escape(words) + r"\s*،?\s*(?:او|ويقال|وقيل|وقال)\b", YEAR_NORM(tail)):
                    rec["partial"] = True
                found.append(rec)
    return found


def repair_numbers(entries: list[dict]) -> int:
    """A printed number that breaks the sequence while its neighbours keep it is
    a digit error in the source (1556 between 1595 and 1597). It is put right,
    and the number as written is kept in `num_written`."""
    fixed = 0
    for i in range(1, len(entries) - 1):
        want, here, nxt = entries[i - 1]["num"] + 1, entries[i]["num"], entries[i + 1]["num"]
        if here != want and (nxt == want + 1 or
                             i + 2 < len(entries) and entries[i + 2]["num"] == want + 2):
            entries[i]["num_written"], entries[i]["num"] = here, want
            fixed += 1
    return fixed


def parse(path: Path, first: set[str] | None = None) -> tuple[list[dict], Counter]:
    stats: Counter = Counter()
    entries: list[dict] = []
    cur: dict | None = None
    page = (1, 0)
    for line in path.read_text(encoding="utf-8").splitlines():
        m = ENTRY_RE.match(line)
        if m:
            cur = {"marks": m.group(1), "num": int(m.group(2)), "head": m.group(3), "lines": [], "page": page}
            entries.append(cur)
        elif cur is not None and (u := UNTAGGED_RE.match(line)) and int(u.group(1)) == cur["num"] + 1:
            cur = {"marks": "$", "num": int(u.group(1)), "head": u.group(2), "lines": [], "page": page}
            entries.append(cur)
        elif cur is not None and line.startswith("### $$$") and re.fullmatch(rf"(?:{SIG}|تمييز|[\W\d_])*", cur["head"]):
            # the number stands alone, his name in a heading of its own
            cur["head"] += (" - " if "تمييز" in cur["head"] else " : ") + re.sub(r"^[\W\d_]+", "", line[7:])
            cur["head"] = re.sub(r"[.:]\s*(?=[-:])", "", cur["head"])
            cur["lines"] = []
        elif line.startswith("### "):
            cur = None  # section headings and $$$ cross-references close an entry
        elif cur is not None and line.strip():
            cur["lines"].append(line)
        for v, p in PAGE_RE.findall(line):
            page = (int(v), int(p))

    stats["numbers repaired"] = repair_numbers(entries)
    out = []
    for e in entries:
        paras = paragraphs(e["lines"])
        head = e["head"]
        # `~~` lines right after the header, and short lines up to the first
        # list, are the rest of a header the source broke over two lines.
        if e["lines"] and e["lines"][0].startswith("~~"):
            head += " " + paras.pop(0).lstrip("~")
        while paras and not clean(head).endswith(".") and len(clean(paras[0])) < 260 \
                and not TEACH_RE.match(clean(paras[0])) and not STUD_RE.match(clean(paras[0])) \
                and not STOP_RE.match(clean(paras[0])):
            head += " " + paras.pop(0)
        head = clean(head).lstrip("،, ")
        tamyiz = "تمييز" in head[:14]
        head = re.sub(r"^\W*(?:تمييز\)?|ومن الأوهام)\s*[-:]?\s*", "", head)
        lead = head.split(":")[0]
        if len(lead) < 30 and re.fullmatch(rf"(?:{SIG}|عن|ز|[\s،,()\-])*", lead):
            head = re.sub(r"[()\-]|^\s*(?:عن|ز)\b", " ", lead).strip() + ":" + head[len(lead) + 1:]
            head = head.lstrip(": ")
        s = SIGLA_HEAD_RE.match(head)
        sigla = re.findall(SIG, s.group(1)) if s else []
        if s:
            head = head[s.end():]
        name = head.split("،")[0].strip(" .")
        rec: dict = {
            "id": f"tk-{e['num']}", "num": e["num"], "female": e["marks"] == "$$", "tamyiz": tamyiz,
            "sigla": sigla, "name": name, "header": head[:400],
            "page": [e["page"][0], e["page"][1] + 1], "num_written": e.get("num_written"), "teachers": [], "students": [],
        }
        rest = []
        mode, buf = None, ""

        def flush() -> None:
            nonlocal mode, buf
            if mode:
                for it in split_items(clean(buf), first):
                    r = parse_item(it)
                    if r:
                        rec[mode].append(r)
            mode, buf = None, ""

        for p in paras:
            c = clean(p)
            if not c:
                continue
            s_m, t_m = STUD_RE.match(c), TEACH_RE.match(c)
            if s_m or t_m:
                flush()
                mode = "students" if s_m else "teachers"
                buf = c[(s_m or t_m).end():]
            elif mode and not STOP_RE.match(c):
                buf += " " + c  # a page break split the list
            else:
                flush()
                rest.append(c)
                continue
            if c.endswith("."):
                flush()
        flush()
        rec["deaths"] = dated(rest, DEATH_RE)
        rec["births"] = dated(rest, BIRTH_RE)
        out.append(rec)
        stats["teachers"] += len(rec["teachers"])
        stats["students"] += len(rec["students"])
        stats["no lists"] += not rec["teachers"] and not rec["students"]
    return out, stats


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    # First pass: learn how names open. Second pass: use it to split lists.
    recs, _ = parse(SRC)
    opening = Counter(i["n"].split()[0] for r in recs for i in r["teachers"] + r["students"])
    recs, stats = parse(SRC, {w for w, k in opening.items() if k >= 12 and len(w) > 2})
    seen: Counter = Counter()
    for r in recs:
        seen[r["id"]] += 1
        if seen[r["id"]] > 1:
            r["id"] += f"-{seen[r['id']]}"
    OUT.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in recs) + "\n", encoding="utf-8")
    nums = sorted({r["num"] for r in recs})
    missing = sorted(set(range(1, nums[-1] + 1)) - set(nums))
    print(f"{len(recs):,} narrators (women {sum(r['female'] for r in recs)}, tamyiz {sum(r['tamyiz'] for r in recs)}), "
          f"numbers 1..{nums[-1]}, missing {len(missing)}: {missing[:25]}; repeated {sum(v > 1 for v in seen.values())}")
    print(dict(stats), "| with a death year", sum(bool(r["deaths"]) for r in recs), "| birth", sum(bool(r["births"]) for r in recs))
    items = [i for r in recs for i in r["teachers"] + r["students"]]
    print("with book sigla", sum("books" in i for i in items), "| kin", sum("rel" in i for i in items),
          "| flags", Counter(f for i in items for f in i.get("flags", [])))
    print("longest names (split errors show here):", sorted((i["n"] for i in items), key=len)[-6:])


if __name__ == "__main__":
    main()
