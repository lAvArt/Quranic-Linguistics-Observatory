# -*- coding: utf-8 -*-
"""
Hand the relations and the verdicts over to the people of persons.jsonl, so that
everything known about a man hangs on one id, whichever book it comes from.

resolve_names.py and extract_verdicts.py speak of entries and of backbone
people; join_people.py says which of them are one person. Two relations that
turn out to be the same pair become one, with all their sources. One critic's
words on one person become one record, each wording with the books that quote it:
count critics, not quotations.

Output, .rijal-sources/derived/:
  map-people.jsonl     {id, name, also, kunyas, nisbas, trades, bynames, titles, female, born, died, born_from?, died_from?, unnamed?,
                        years, books, entries, score, tk, siyar, taqrib, hkg,
                        teachers, students, critics}   (the last three are counts)
  map-relations.jsonl  {teacher, student, how, tk, chains, sources, dates, mutual}
                       how: the strongest rule, see resolve_names.py; dates: false
                       when the death years speak against a meeting, null when
                       one of the two has none; mutual: the other direction is
                       there too (peers did hear from each other, but look at it)
  map-verdicts.jsonl   {person, critic, critic_id, said: [{words, step, how,
                        quotes: [{entry, quote}]}]}

Checks printed: relations of a person with himself and pairs that point both
ways (a wrong join makes both); death years against the relations, for pairs
whose years were known before and for pairs that got one by joining; the same
critic on one person in two books that only joining brought together.

Usage:
    python -X utf8 tools/rijal/connect_people.py
"""

from __future__ import annotations

import json
import re
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from extract_verdicts import side  # noqa: E402
from parse_tahdhib_kamal import fold  # noqa: E402
from resolve_names import RANK  # noqa: E402
import battle_deaths  # noqa: E402
import births  # noqa: E402
from epithets import of_person, read as read_epithets  # noqa: E402
from split_works import ALL  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
D = REPO / ".rijal-sources" / "derived"

# Who the critics are: ism and fathers as folded in persons.jsonl, death year.
CRITICS = {
    "أبو حاتم": ("محمد ادريس منذر", 277), "ابن معين": ("يحيي معين", 233), "ابن حبان": ("محمد حبان احمد", 354),
    "النسائي": ("احمد شعيب علي", 303), "الذهبي": ("محمد احمد عثمان قايماز", 748), "الدارقطني": ("علي عمر احمد مهدي", 385),
    "العجلي": ("احمد عبد الله صالح", 261), "أبو زرعة": ("عبيد الله عبد الكريم يزيد", 264), "أحمد بن حنبل": ("احمد محمد حنبل", 241),
    "البخاري": ("محمد اسماعيل ابراهيم مغيره", 256), "الأزدي": ("محمد حسين احمد", 374), "أبو داود": ("سليمان اشعث", 275),
    "الخطيب": ("احمد علي ثابت", 463), "ابن عدي": ("عبد الله عدي عبد الله", 365), "ابن سعد": ("محمد سعد منيع", 230),
    "ابن المديني": ("علي عبد الله جعفر", 234), "العقيلي": ("محمد عمرو موسي", 322), "الساجي": ("زكريا يحيي عبد الرحمن", 307),
    "مسلمة بن قاسم": ("مسلمه قاسم", 353), "أبو أحمد الحاكم": ("محمد محمد احمد اسحاق", 378), "الفسوي": ("يعقوب سفيان", 277),
    "عمرو بن علي الفلاس": ("عمرو علي بحر", 249), "الجوزجاني": ("ابراهيم يعقوب", 259), "ابن أبي حاتم": ("عبد الرحمن محمد ادريس", 327),
    "ابن القطان الفاسي": ("علي محمد عبد الملك", 628), "ابن خراش": ("عبد الرحمن يوسف سعيد", 283), "ابن نمير": ("محمد عبد الله نمير", 234),
    "ابن يونس": ("عبد الرحمن احمد يونس", 347), "يعقوب بن شيبة": ("يعقوب شيبه", 262), "صالح جزرة": ("صالح محمد عمرو", 293),
    "دحيم": ("عبد الرحمن ابراهيم عمرو", 245), "يحيى القطان": ("يحيي سعيد فروخ", 198), "الحاكم": ("محمد عبد الله محمد حمدويه", 405),
    "ابن قانع": ("عبد الباقي قانع", 351), "الخليلي": ("خليل عبد الله احمد", 446), "الترمذي": ("محمد عيسي سوره", 279),
    "البزار": ("احمد عمرو عبد الخالق", 292), "ابن حزم": ("علي احمد سعيد حزم", 456), "أحمد بن صالح المصري": ("احمد صالح", 248),
    "ابن الجنيد": ("علي حسين جنيد", 291), "ابن المبارك": ("عبد الله مبارك", 181), "مسلم": ("مسلم حجاج", 261),
    "ابن مهدي": ("عبد الرحمن مهدي", 198), "وكيع": ("وكيع جراح", 197), "شعبة": ("شعبه حجاج", 160), "ابن خزيمة": ("محمد اسحاق خزيمه", 311),
    "ابن عبد البر": ("يوسف عبد الله محمد", 463), "عثمان بن أبي شيبة": ("عثمان محمد ابراهيم", 239), "مالك": ("مالك انس", 179),
    "ابن عيينة": ("سفيان عيينه", 198), "أبو نعيم الأصبهاني": ("احمد عبد الله احمد اسحاق", 430), "البيهقي": ("احمد حسين علي", 458),
    "أبو مسهر": ("عبد الاعلي مسهر", 218), "أبو زرعة الدمشقي": ("عبد الرحمن عمرو عبد الله صفوان", 281), "ابن شاهين": ("عمر احمد عثمان", 385),
}


RANKS = {**RANK, "fame": RANK["name"]}


def load(name: str) -> list[dict]:
    with (D / name).open(encoding="utf-8") as fh:
        return [json.loads(l) for l in fh]


def save(name: str, rows: list[dict]) -> None:
    with (D / name).open("w", encoding="utf-8", newline="\n") as fh:
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")


def could_meet(t: list[int] | None, s: list[int] | None) -> bool | None:
    """The limits of resolve_names.py: a student may die 45 years before his
    teacher, or 100 after him."""
    return None if not t or not s else s[1] >= t[0] - 45 and s[0] <= t[1] + 100


def dates_fit(t: dict, s: dict) -> bool | None:
    """The same with the birth years: nobody hears a teacher who died before he was born.
    Books differ by a year or two about one man, so up to two years only make it unknown."""
    ok = could_meet(t["died"], s["died"])
    for late, end in ((s["born"], t["died"]), (t["born"], s["died"])):
        if late and end and end[1] < late:
            ok = False if ok is False or end[1] < late - 2 else None
    return ok


# printers' marks inside a name: "حفص 244 م 2 بن أبي صفية", "الكتاني1", "الفهري< span>"
MARKS = re.compile(r"<\s*/?\s*span\s*>|https?\S*|\d+\s*م\s*\d+|\d+|[\[\](){}<>~*|#%]")


# the cut of a book sometimes leaves a sentence where a name should be: "في شعبان", "قال المصنف"
SENTENCE = re.compile(r"(?:نا|ثنا|أنا|قال|وقال|حدثنا|أخبرنا|حدثني|روى|عن|في|من|وفيها|كان|وكان|هو|وهو|لم|إن|أن|فإن|هذا|كذا|ذكر|ذكره|وذكر|يروي|تقدم|يأتي|سمع|قلت|باب|فصل)(?: |$)")


def shown_name(p: dict, own: dict[str, str]) -> str:
    """The name to print: the backbone's, or the fullest that is still a name."""
    got = [own[i] for i in [p["id"], *p["also"]] if own.get(i)] or [own[i] for i, _ in p["entries"] if own.get(i)]
    got = [re.sub(r"\s+", " ", MARKS.sub(" ", n)).strip(" ،,.:-") for n in got]
    # not "بن مسعود", "قال ابن عدي وجدت"
    got = [n for n in got if n and not re.match(r"(?:بن|ابن|قال|وقال|كان|وكان|في|من|عن|وهو|هو|يقال|ويقال|وقيل|نا|ثنا|أنا|أنبأ|حدثنا|أخبرنا|حدثني|روى|وفيها) ", n)] or got
    if p["chain"]:  # the text of a mention may open with somebody else
        ism = p["chain"][0].split()[0]
        got = [n for n in got if ism in [t.removeprefix("ال") for t in fold(n).split()[:5]] + fold(n).split()[:5]] or got
    short = [n for n in got if len(n) <= 90]
    return max(short, key=len) if short else min(got, key=len, default="")


def wrong_births(rel: dict, row: dict[str, dict]) -> int:
    """A birth year that one book alone gives may be another man's ("ولد" of his son, of
    the next entry). It goes if two or more of his teachers died before it, or of his
    students while he was a child, and more of them than could have met him."""
    fits: dict[str, Counter] = defaultdict(Counter)
    for t, s in rel:
        a, b = row[t], row[s]
        if b["born"] and a["died"]:
            fits[s][a["died"][1] >= b["born"] + 3] += 1
        if a["born"] and b["died"]:
            fits[t][b["died"][1] >= a["born"] + 12] += 1
    n = 0
    for i, c in fits.items():
        if c[False] >= 2 and c[False] > c[True] and row[i].get("born_from", {}).get("books") == 1:
            row[i]["born"] = None
            del row[i]["born_from"]
            n += 1
    return n


def could_judge(critic: dict, p: dict) -> bool:
    """Nobody is graded by a man who died before he was ten, or seventy years before him;
    and a man's word on himself is somebody else's, quoted in his entry."""
    if critic["id"] == p["id"]:
        return False
    if not critic["died"]:
        return True
    return not (p["born"] and p["born"] > critic["died"][1] - 10 or p["died"] and p["died"][0] >= critic["died"][1] + 70)


def right_century(rel: dict, at: dict[str, dict]) -> tuple[set[str], set[str]]:
    """A book that writes "سنة أربع عشرة" for 114 puts a man a hundred years too early, and
    another, filled up wrongly, a hundred too late. If he could have met hardly any of his
    teachers and students, the century in which he could is his; if none fits, he has no year.
    The same if he could have met none of four teachers or more."""
    near = defaultdict(list)
    for (t, s), e in rel.items():
        near[t].append((s, True))
        near[s].append((t, False))

    def count(p: str, died: list[int]) -> Counter:
        return Counter(could_meet(died, at[o]["died"]) if teaches else could_meet(at[o]["died"], died) for o, teaches in near[p])

    def too_late(p: str) -> bool:
        teachers = [at[o]["died"] for o, teaches in near[p] if not teaches and at[o]["died"]]
        return len(teachers) > 3 and not any(could_meet(x, at[p]["died"]) for x in teachers)
    odd = []
    for p in near:
        if at[p]["died"]:
            c = count(p, at[p]["died"])
            if too_late(p) or c[False] >= max(2, c[True]) or c[False] and not c[True] and at[p]["died"][1] < 100:
                odd.append((c[False], p))
    moved, dropped = set(), set()
    for _, p in sorted(odd, reverse=True):
        d = at[p]["died"]
        if d[1] < 60 and len({e[0].split("-")[0] for e in at[p]["entries"]} & {"isaba", "usd", "istiab", "abunuaym_sahaba"}) > 1:
            continue  # a Companion who died early: men born later quote him all the same
        c = count(p, d)  # again: a neighbour may have been put right
        if not c[False] or c[False] < c[True] and not too_late(p):
            continue
        tries = [[y + k for y in d] for k in (100, -100) if d[0] + k > 0]
        fits = [(n[True] - n[False], x) for x in tries if (n := count(p, x))[True] >= max(1, 4 * n[False])]
        if fits:
            at[p]["died"] = max(fits)[1]
            moved.add(p)
        elif c[False] >= 2:
            at[p]["died"] = None
            dropped.add(p)
    for (t, s), e in rel.items():
        if {t, s} & (moved | dropped):
            e["dates"] = could_meet(at[t]["died"], at[s]["died"])
    return moved, dropped


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    t0 = time.time()
    people = load("persons.jsonl")
    of = {i: p["id"] for p in people for i in [p["id"], *p["also"], *(e[0] for e in p["entries"])]}
    joined = {e[0] for p in people for e in p["entries"] if e[1] == "joined"}
    at = {p["id"]: p for p in people}

    own: dict[str, str] = {}
    for b in ALL:
        for r in load(f"works/{b}.jsonl"):
            own[r["id"]] = r["name"] or ""
    base = {p["person"]: p for p in load("people.jsonl")}
    own.update({k: p["name"] for k, p in base.items() if p["tk"] or p["siyar"]})

    # ---- relations ---------------------------------------------------------
    rel: dict[tuple[str, str], dict] = {}
    lost, self_, merged = Counter(), [], 0
    dated: dict[str, Counter] = defaultdict(Counter)
    for r in load("relations.jsonl"):
        t, s = of.get(r["teacher"]), of.get(r["student"])
        if not t or not s:
            lost["no person"] += 1
            continue
        if t == s:
            self_.append((r["teacher"], r["student"]))
            continue
        ok = could_meet(at[t]["died"], at[s]["died"])
        before = could_meet((base.get(r["teacher"]) or {}).get("died"), (base.get(r["student"]) or {}).get("died"))
        dated["years known before" if before is not None else "a year came by joining"][ok] += 1
        e = rel.get((t, s))
        if e is None:
            rel[t, s] = {"teacher": t, "student": s, "how": r["how"], "tk": r["tk"], "chains": r["chains"], "sources": r["sources"], "dates": ok}
            continue
        merged += 1
        e["how"] = max(e["how"], r["how"], key=RANKS.__getitem__)
        e["tk"], e["chains"] = e["tk"] or r["tk"], max(e["chains"], r["chains"])
        e["sources"] = e["sources"] + [x for x in r["sources"] if x not in e["sources"]]
    # what the other books name in running text (resolve_lists.py), if it is there
    n_old, grown = len(rel), Counter()
    if (D / "lists-relations.jsonl").exists():
        for r in load("lists-relations.jsonl"):
            t, s = of.get(r["teacher"]), of.get(r["student"])
            if not t or not s or t == s:
                continue
            ok = could_meet(at[t]["died"], at[s]["died"])
            e = rel.get((t, s))
            if e is None:
                e = rel[t, s] = {"teacher": t, "student": s, "how": r["how"], "tk": None, "chains": 0, "sources": [], "dates": ok}
                grown[r["how"]] += 1
            elif RANKS[r["how"]] > RANKS[e["how"]]:
                e["how"] = r["how"]
            src = {"id": r["id"], "side": r["side"], "n": r["n"]}
            if src not in e["sources"]:
                e["sources"].append(src)
        print(f"relations from the orderly lists {n_old:,}; new from running text {sum(grown.values()):,} {dict(grown)}")
        books = Counter(len({x["id"].split("-")[0] for x in e["sources"]} | ({"tk"} if e["tk"] else set())) for e in rel.values())
        print(f"  stated in one book {books[0] + books[1]:,}, two {books[2]:,}, three or more {sum(v for k, v in books.items() if k > 2):,}")
    # three books or more say who taught whom, and one name in one book the opposite: of 22 such
    # opposites read in their books 21 were wrong. Also where the opposite is only better attested (two
    # books, or a chain of narrators in the isnads) or the only one that the death years allow easily:
    # of 33 such read in their books about 29 were wrong
    n_books = {k: len({x["id"].split("-")[0] for x in e["sources"]} | ({"tk"} if e["tk"] else set())) for k, e in rel.items()}

    def opposite(t: str, s: str, e: dict) -> bool:
        o = rel.get((s, t))
        if not o or n_books[t, s] > 1 or e["chains"]:
            return False
        a, b = at[t]["died"], at[s]["died"]
        return n_books[s, t] >= 2 or o["chains"] > 0 or bool(a and b and a[0] - b[1] >= 20)
    turned = [(t, s) for (t, s), e in rel.items() if opposite(t, s, e)]
    for k in turned:
        del rel[k]
    print(f"  dropped: the opposite of a well-known relation, on one name in one book {len(turned):,}")
    century, no_year = right_century(rel, at)
    print(f"  death years moved by a century, as his teachers and students show: {len(century):,}; left out, since no century fits them: {len(no_year):,}")
    both = sum((s, t) in rel for t, s in rel) // 2
    for (t, s), e in rel.items():
        e["mutual"] = (s, t) in rel
    save("map-relations.jsonl", [rel[k] for k in sorted(rel)])
    ends = Counter(x for k in rel for x in k)
    print(f"relations {len(rel):,} between {len(ends):,} people ({merged:,} were one pair in two shapes; {lost['no person']:,} without a person); "
          f"a person with himself {len(self_):,} {self_[:5]}; pairs that point both ways {both:,} [{time.time() - t0:.0f}s]")
    for k, c in dated.items():
        n = c[True] + c[False]
        print(f"  {k}: {n:,} with both death years, {100 * c[False] / max(n, 1):.2f}% could not have met; {c[None]:,} without")

    # ---- people ------------------------------------------------------------
    words, spelled = read_epithets(ALL)
    up, down = Counter(s for _, s in rel), Counter(t for t, _ in rel)
    rows = []
    born_in, killed = births.read(of), battle_deaths.read(of)
    for p in people:
        mine = [base[i] for i in [p["id"], *p["also"], *(e[0] for e in p["entries"])] if i in base]
        ref = {k: next((b[k] for b in mine if b.get(k)), None) for k in ("tk", "siyar", "taqrib", "hkg")}
        born = next((b["born"] for b in mine if b.get("born")), None)
        if born and p["died"] and not 9 < p["died"][1] - born < 120:
            born = None
        why: dict[str, dict] = {}
        if not born and (b := births.pick(born_in.get(p["id"], []), p["died"])):
            born, why["born_from"] = b.pop("year"), {k: v for k, v in b.items() if v}
        died = p["died"]
        if p["id"] in century:
            why["died_from"] = {"century": True}
        if not died and p["id"] not in no_year and (k := battle_deaths.pick(killed.get(p["id"], []))):
            # one book alone may mean his father; who narrated to others was not killed at Uhud
            if k["books"] > 1 or k["event"] not in ("بدر", "فتح مكة") and not (k["years"][1] < 13 and down[p["id"]] > 1):
                died, why["died_from"] = k.pop("years"), k
        rows.append({"id": p["id"], "name": shown_name(p, own), "also": p["also"], "kunyas": p["kunyas"], **of_person([e[0] for e in p["entries"]], p["female"], words, spelled),
                     "titles": p["titles"], "female": p["female"], "born": born, "died": died, **why, "years": p["years"], "books": p["books"], "entries": p["entries"],
                     "score": p["score"], **ref, "teachers": up[p["id"]], "students": down[p["id"]], "critics": 0})
        if not rows[-1]["name"] or SENTENCE.match(rows[-1]["name"]):
            rows[-1]["unnamed"] = True  # not to be shown
    row = {x["id"]: x for x in rows}
    false_births = wrong_births(rel, row)

    # ---- verdicts ----------------------------------------------------------
    who, open_ = {}, []
    for c, (line, y) in CRITICS.items():
        w = line.replace("عبد الله", "عبد_الله").replace("عبيد الله", "عبيد_الله")
        w = [x.replace("_", " ") for x in re.sub(r"عبد (?=[ء-ي])", "عبد_", w).split()]
        fits = [p for p in people if p["chain"][:len(w)] == w and any(abs(x - y) <= 3 for x in p["years"])]
        if fits:
            who[c] = max(fits, key=lambda p: (p["books"], bool(p["person"])))["id"]
        else:
            open_.append(c)
    print(f"critics found among the people {len(who)} of {len(CRITICS)}; not found: {open_}")
    said: dict[tuple[str, str], dict[tuple, dict]] = defaultdict(dict)
    steps: dict[tuple[str, str], list[tuple[str, str, int]]] = defaultdict(list)
    n = 0
    for v in load("verdicts.jsonl"):
        p = of.get(v["id"])
        if not p:
            lost["verdict without a person"] += 1
            continue
        n += 1
        x = said[p, v["critic"]].setdefault((v["words"], v["step"]), {"words": v["words"], "step": v["step"], "how": v["how"], "quotes": []})
        x["quotes"].append({"entry": v["id"], "quote": v["quote"]})
        if v["step"] is not None:
            steps[p, v["critic"]].append((v["book"], v["id"], v["step"]))
    # impossible ones: a quote about somebody else in his entry, or an entry that is not his
    gone = [k for k in said if k[1] in who and not could_judge(row[who[k[1]]], row[k[0]])]
    # but if no critic at all fits, it is the year that is wrong, unless the backbone has it
    count = Counter(p for p, _ in said)
    no_critic = {p for p, c in Counter(p for p, _ in gone).items() if c >= 2 and c == count[p] and not row[p]["tk"] and not row[p]["siyar"]}
    for p in no_critic:
        row[p]["died"] = None
        row[p].pop("died_from", None)
    gone = [k for k in gone if k[0] not in no_critic]
    with (D / "verdicts-dropped.tsv").open("w", encoding="utf-8", newline="\n") as fh:
        for k in sorted(gone):
            for x in said[k].values():
                for q in x["quotes"]:
                    fh.write("\t".join([k[1], k[0], row[k[0]]["name"], str(row[k[0]]["born"] or ""), str((row[k[0]]["died"] or [""])[0]), q["entry"], q["quote"]]) + "\n")
    for k in gone:
        n -= sum(len(x["quotes"]) for x in said.pop(k).values())
        steps.pop(k, None)
    print(f"verdicts nobody could have given dropped: {len(gone)} pairs ({sum(who[c] == p for p, c in gone)} of a man on himself); "
          f"birth years that his company denies dropped: {false_births}; death years that all his critics deny: {len(no_critic)} {sorted(no_critic)}")
    save("map-verdicts.jsonl", [{"person": p, "critic": c, "critic_id": who.get(c), "said": list(x.values())} for (p, c), x in sorted(said.items())])
    per = Counter(p for p, _ in said)
    print(f"verdicts {n:,} on {len(per):,} people: {len(said):,} pairs of critic and person; {sum(v >= 3 for v in per.values()):,} people with three "
          f"critics or more; {lost['verdict without a person']:,} without a person")
    twice: dict[str, Counter] = defaultdict(Counter)
    for g in steps.values():
        for i, (b, x, s) in enumerate(g):
            for c, y, z in g[i + 1:]:
                if b != c:
                    twice["brought together by joining" if x in joined or y in joined else "linked before"][side(s) == side(z)] += 1
    for k, c in twice.items():
        print(f"  one critic on one person in two books, {k}: same side {100 * c[True] / c.total():.1f}% of {c.total():,}")

    for x in rows:
        x["critics"] = per[x["id"]]
    save("map-people.jsonl", rows)
    print(f"people {len(rows):,}; without a name to print {sum(r.get('unnamed', False) for r in rows):,}; born and died {sum(bool(r['born'] and r['died']) for r in rows):,}; "
          f"with a relation {sum(bool(r['teachers'] or r['students']) for r in rows):,}, a verdict {sum(bool(r['critics']) for r in rows):,}, "
          f"both and a death year {sum(bool((r['teachers'] or r['students']) and r['critics'] and r['died']) for r in rows):,} [{time.time() - t0:.0f}s]")


if __name__ == "__main__":
    main()
