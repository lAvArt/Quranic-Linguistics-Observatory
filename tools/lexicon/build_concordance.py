# -*- coding: utf-8 -*-
"""
Put the transcribed concordance in its final form: every row tied to the word of
the Quran it cites, headwords with the corpus vowels, one ك/م mark per verse.

Rows      The headword is looked for in the cited verse: same spelling, then same
          consonants, then same root. Where the word stands more than once, the
          fragment decides. A row whose citation does not hold its words takes the
          one verse that does, when only one does (`fixed`).
          Where the page's heading does not name the root, the word spelt most like the
          headword is taken (`near`). `seen_twice`: a second reader saw the same print, so
          what is wrong there is the book's.
Headwords The scan's vowel marks are not reliable, so a headword takes the vowels
          of the corpus words its rows point at (`vowels`: how many rows agree, of those that show them).
          The transcription stays in `printed`.
Verses    The mark most rows give, checked against the rest of the surah. The book
          leaves 22:52-55 unmarked up to page 187 and prints م from page 223; they
          are kept as م with `unmarked`.

Output (.lexicon-cache/, the book's arrangement is not ours to publish):
    concordance-final.jsonl      rows
    concordance-headwords.jsonl  headwords
    concordance-places.json      verse -> mark, with the doubtful ones

Usage:
    python -X utf8 tools/lexicon/build_concordance.py [--show 15]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from check_concordance_refs import fit, skeleton, verdict  # noqa: E402
from corpus_ref import MORPHOLOGY, buckwalter_to_arabic, fold  # noqa: E402
from ingest_fable_ocr import ROWS  # noqa: E402

OUT = ROWS.parent
MARKS = re.compile("[ً-ْٰۖ-ۭـ]")
WEAK = re.compile("[اويىءآأإؤئٱ]")


def bare(text: str) -> str:
    return fold(re.sub(r"\((.)\)", r"\1", text)).replace(" ", "")


def bones(text: str) -> str:
    return WEAK.sub("", bare(text))


def root_key(text: str) -> str:
    return re.sub("[اأإآٱئؤء]", "ء", text.replace(" ", "")).replace("ى", "ي").replace("ءيء", "ءيي")


def words() -> dict[tuple[int, int], list[dict]]:
    """verse -> its words: vocalised form, the same without what is prefixed to it, root."""
    out: dict[tuple[int, int], dict[int, dict]] = defaultdict(dict)
    for line in MORPHOLOGY.open(encoding="utf-8"):
        m = re.match(r"\((\d+):(\d+):(\d+):\d+\)\t(\S+)\t\S+\t(\S+)", line)
        if not m:
            continue
        s, a, w = map(int, m.group(1, 2, 3))
        form, feats = buckwalter_to_arabic(m.group(4)).replace("#", "ء"), m.group(5)
        r = out[(s, a)].setdefault(w, {"w": w, "form": "", "rest": "", "tail": "", "noart": "", "roots": set()})
        r["form"] += form
        if not re.match(r"PREFIX\|[wf]:", feats):  # all but a joining wa- or fa-
            r["rest"] += form
        if not feats.startswith("PREFIX"):
            r["tail"] += form
            r["noart"] += form
        elif "Al+" in feats:
            r["tail"] += form
        k = re.search(r"ROOT:([^|]+)", feats)
        if k:
            r["roots"].add(root_key(buckwalter_to_arabic(k.group(1))))
    return {k: list(v.values()) for k, v in out.items()}


def seated(text: str) -> str:
    """One alif for hamza and alif together, one lam for two: آية / ءَايَة, الليل / ٱلَّيْل."""
    return re.sub("لل", "ل", re.sub("[اء]+", "ا", bare(text)))


def loose(text: str) -> str:
    """Letters without alif and hamza: the book writes both where the rasm has neither."""
    return re.sub("[اء]", "", bare(text))


def parts(w: dict) -> tuple[str, ...]:
    return w["rest"], w["tail"], w["noart"], w["form"]


def match(head: str, roots: set[str], ws: list[dict]) -> tuple[list[dict], str]:
    """The words of the verse that can be the headword, and how they were found.
    `roots`: those the page covers (its heading may run from one to another)."""
    if re.search("[،/]", head):  # one heading for two forms
        for one in re.split("[،/]", head):
            hit, how = match(one, roots, ws)
            if hit and how != "root":
                return hit, how
    h, l, b = bare(head), loose(head), bones(head)
    ours = lambda w: bool(roots & w["roots"])  # noqa: E731
    for how, test in (
        ("letters", lambda w: h in map(bare, parts(w))),
        ("letters", lambda w: seated(head) in map(seated, parts(w)) or re.sub("^ال", "", seated(head)) == seated(w["noart"])),
        ("letters", lambda w: (len(l) > 2 or ours(w)) and l in map(loose, parts(w))),
        ("consonants", lambda w: b and (len(b) > 2 or ours(w)) and b in map(bones, parts(w))),
        ("root", ours),
    ):
        hit = [w for w in ws if test(w)]
        if hit:
            return sorted(hit, key=lambda w: w["w"]), how
    return [], ""


def near_spelling(head: str, ws: list[dict], least: float) -> list[dict]:
    """Last resort, for a heading whose root the page does not name: the word written most
    like it, without article, alif and hamza, ة as ت. Only when one word is clearly ahead."""
    def norm(text: str) -> str:
        text = re.sub("ىٰ(?=.)", "ا", text).replace("ة", "ت")
        return re.sub("[ىئٱ]", lambda m: "ي" if m[0] == "ى" else "", loose(re.sub("^[اٱ]ل", "", bare(text))))
    heads = [norm(h) for h in re.split("[،/.]", head) if len(norm(h)) > 1]
    score = sorted(((max(SequenceMatcher(None, h, norm(p)).ratio() for h in heads for p in parts(w) if norm(p)), -w["w"], w)
                    for w in ws if heads and any(norm(p) for p in parts(w))), key=lambda t: t[:2], reverse=True)
    if not score or score[0][0] < least:
        return []
    others = [x for x in score[1:] if bare(x[2]["noart"]) != bare(score[0][2]["noart"])]
    return [score[0][2]] if not others or score[0][0] - others[0][0] >= 0.1 else []


def second_look() -> dict[tuple[int, int], dict]:
    """What a fresh reader saw on the scan (second_look_concordance.py); may not be there."""
    f = OUT / "concordance-look" / "second-look.jsonl"
    return {(r["page"], r["i"]): r for r in map(json.loads, f.open(encoding="utf-8")) if not r["control"]} if f.exists() else {}


def plain(form: str) -> str:
    """A word as it stands alone: without the doubling a word before it causes."""
    form = re.sub("^([ء-ي])ّ", r"\1", form)
    form = re.sub("^ٱ?لْ(?=[ء-يٱ])", "ٱلْ", form)
    return re.sub("(?<=[كهت]ُ)م$|(?<=[هك]ِ)م$", "مْ", form)


def stem(form: str) -> str:
    """Without the vowel of the last letter, which the sentence decides."""
    form = re.sub("[ۖ-ۭ]", "", form)
    form = re.sub("^(?:ٱ?لْ)(?=[ء-يٱ])", "ٱلْ", form)
    return re.sub("[ً-ِْ]+$", "", re.sub("(?<=[كهت])[ُِ]م[ُْ]?$", "ُم", form)).replace("ٰ", "")


def nearest(hits: list[dict], ws: list[dict], fragment: str, taken: Counter) -> dict:
    """Where the word stands more than once: the place whose neighbours are in the fragment."""
    if len(hits) == 1:
        return hits[0]
    frag = Counter(skeleton(fragment))
    at = {w["w"]: i for i, w in enumerate(ws)}

    def score(w: dict) -> tuple:
        i = at[w["w"]]
        near = [k for v in ws[max(0, i - 4): i + 5] for k in skeleton(v["form"])]
        return (sum(1 for k in near if k in frag) / max(len(near), 1) - taken[w["w"]] * 0.35, -i)
    return max(hits, key=score)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--show", type=int, default=15)
    args = ap.parse_args()

    corpus = words()
    rows, how_n, taken = [], Counter(), defaultdict(Counter)
    marks: dict[tuple[int, int], Counter] = defaultdict(Counter)
    group, last = 0, None
    seen = second_look()
    for line in ROWS.open(encoding="utf-8"):
        r = json.loads(line)
        if r.get("head") or (r["root"], r["headword"]) != last:
            if (r["root"], r["headword"]) != last:
                group += 1
            last = (r["root"], r["headword"])
        v, fits = verdict(r)
        fixed, look = False, seen.get((r["page"], r["i"]))
        if look and v != "right" and not look["same_ref"] and look["second"][3].startswith(("=", r["surah"][:3])):
            again = {**r, "ayah": look["second"][1], "surah_no": look["second"][4]}  # misread the first time
            if verdict(again)[0] == "right":
                r, v, fits = again, "right", []
        try:
            key = (int(r["surah_no"]), int(r["ayah"]))
        except ValueError:
            key = None
        if v == "right":
            marks[key][r["place"]] += 1
        elif len(fits) == 1:
            key, fixed = tuple(fits[0]), True
        ws = corpus.get(key, [])
        hits, how = match(r["headword"] or "", {root_key(x) for x in re.split("[—–-]", r["root"] or "") if x.strip()}, ws)
        if not hits and key:
            # A row can quote two verses; the one beside counts where it holds the row's words.
            held = {k: max(map(lambda s: fit(s, k), filter(None, map(skeleton, re.split("[.•۰٠]", r["fragment"])))), default=0)
                    for k in ((key[0], key[1] + 1), (key[0], key[1] - 1))}
            beside = [k for k in sorted(held, key=held.get, reverse=True) if held[k] >= 0.45]
            for k, least in [(key, 0.95), *((k, 0.95) for k in beside), (key, 0.85)]:
                hits = near_spelling(r["headword"] or "", corpus.get(k, []), least)
                if hits:
                    key, ws, how = k, corpus[k], "near"
                    break
        w = nearest(hits, ws, r["fragment"], taken[(group, key)]) if hits else None
        if w:
            taken[(group, key)][w["w"]] += 1
        how_n[how or "none"] += 1
        rows.append({"page": r["page"], "i": r["i"], "group": group, "root": r["root"], "printed": r["headword"],
                     "fragment": r["fragment"], "verse": list(key) if key in corpus else None, "word": w and w["w"],
                     "form": w and w["form"], "how": how or None, **({"fixed": True} if fixed else {}),
                     **({"doubt": v} if v != "right" and not fixed else {}),
                     **({"seen_twice": True} if look and look["same_ref"] else {}), "_w": w})

    heads = defaultdict(list)
    for r in rows:
        heads[r["group"]].append(r)
    out, agree = [], Counter()
    for g, rs in heads.items():
        printed = rs[0]["printed"] or ""
        vote, roots = Counter(), Counter()
        for r in rs:
            w = r["_w"]
            if not w:
                continue
            roots.update(w["roots"])
            if r["how"] == "root":
                continue
            for same in (bare, seated, loose, bones):
                part = next((p for p in parts(w) if same(p) == same(printed)), None)
                if part:
                    vote[plain(part)] += 1
                    break
        stems = Counter()
        for k, n in vote.items():
            stems[stem(k)] += n
        st, n = stems.most_common(1)[0] if stems else (None, 0)
        ends = [k for k, _ in vote.most_common() if stem(k) == st]
        said = sum(vote.values())  # a row whose verse has the word without its article says nothing
        state = "none" if not st else "all" if n == said else "most" if n * 2 > said else "split"
        agree[state] += 1
        out.append({"group": g, "root": roots.most_common(1)[0][0] if roots else rs[0]["root"], "printed": printed,
                    "headword": ends[0] if ends else None, "endings": ends[1:], "vowels": [n, said], "rows": len(rs),
                    "others": [k for k, _ in stems.most_common()[1:4]], "page": rs[0]["page"], "state": state})

    places, doubt = {}, []
    surah: dict[int, Counter] = defaultdict(Counter)
    for k, c in marks.items():
        named = Counter({p: n for p, n in c.items() if p})
        surah[k[0]][named.most_common(1)[0][0]] += 1 if named else 0
    for k, c in sorted(marks.items()):
        named = Counter({p: n for p, n in c.items() if p})
        top = named.most_common(2)
        mark = top[0][0]
        if len(top) == 2 and top[0][1] == top[1][1]:  # a tie goes with the verses beside it
            near = Counter(p for d in (-1, 1) for p in marks.get((k[0], k[1] + d), {}))
            mark = max(named, key=lambda p: (near[p], surah[k[0]][p]))
            doubt.append(k)
        places[f"{k[0]}:{k[1]}"] = {"mark": mark, "rows": named[mark], "against": sum(named.values()) - named[mark],
                                    **({"unmarked": c[""]} if c[""] else {}),
                                    **({"tie": True} if k in doubt else {})}

    def save(name: str, items: list[dict]) -> None:
        with (OUT / name).open("w", encoding="utf-8", newline="\n") as fh:
            fh.writelines(json.dumps({k: v for k, v in x.items() if k != "_w"}, ensure_ascii=False) + "\n" for x in items)
    save("concordance-final.jsonl", rows)
    save("concordance-headwords.jsonl", out)
    (OUT / "concordance-places.json").write_text(json.dumps(places, ensure_ascii=False, indent=0), encoding="utf-8")

    n = len(rows)
    print(f"{n:,} rows: " + ", ".join(f"{k} {v:,} ({100 * v / n:.2f}%)" for k, v in how_n.most_common()))
    print(f"citations fixed {sum('fixed' in r for r in rows)}, still doubtful {sum('doubt' in r for r in rows)}")
    print(f"{len(out):,} headwords; vowels: all rows agree {agree['all']:,}, most {agree['most']:,}, split {agree['split']:,}, none {agree['none']:,}")
    print(f"{len(places):,} verses marked, {sum(p['against'] > 0 for p in places.values())} with a mark against, ties {[f'{a}:{b}' for a, b in doubt]}")
    for state in ("none", "split", "most"):
        some = [x for x in out if x["state"] == state]
        print(f"-- {state}")
        for x in some[:: max(1, len(some) // args.show)][: args.show]:
            print(f"   p{x['page']} {x['root']} | {x['printed']} -> {x['headword']} {x['vowels']} {x['others']}")


if __name__ == "__main__":
    main()
