# -*- coding: utf-8 -*-
"""
How right are the lives? Draw a random sample of map-lives.jsonl, number every
statement of each life, and have fresh readers (AUDIT_SPEC.md) hold them against the
books' text. Hidden among them are lives with a planted error, so that the score
of the checkers is known too.

    python -X utf8 tools/rijal/audit_lives.py make [--n 100] [--controls 24] [--seed 2712] [--batch 90000]
    python -X utf8 tools/rijal/audit_lives.py check a01      every statement has a verdict, quotes are found
    python -X utf8 tools/rijal/audit_lives.py score

Files, .rijal-sources/derived/life/audit/: batches/, answers/, key.jsonl (never shown to a
reader), flagged.jsonl (all that the checkers objected to, for a last look), final.jsonl
(that last look, by hand: {id, k, final, why}).
`--into NAME` uses another folder than audit/, for a later round; `--since m0743` draws only
from lives read in that batch or after it.
"""

from __future__ import annotations

import argparse
import json
import math
import random
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from validate_extraction import fold  # noqa: E402

D = Path(__file__).resolve().parents[2] / ".rijal-sources" / "derived"
A = D / "life" / "audit"
LISTS = ("places", "offices", "kin", "met", "events", "works")
VERDICTS = {"ok", "loose", "wrong", "absent"}
REL = {"father": "son", "son": "father", "brother": "son", "sister": "wife", "mother": "wife", "daughter": "sister", "wife": "sister", "uncle": "brother",
       "grandfather": "uncle", "cousin": "brother", "nephew": "brother", "husband": "brother"}
TOWNS = {"البصرة": "Basra", "الكوفة": "Kufa", "بغداد": "Baghdad", "دمشق": "Damascus", "نيسابور": "Nishapur", "أصبهان": "Isfahan", "قرطبة": "Cordoba", "المدينة": "Medina",
         "مكة": "Mecca", "حلب": "Aleppo", "القاهرة": "Cairo", "مصر": "Egypt", "مرو": "Merv"}


def rows(p: Path) -> list[dict]:
    with p.open(encoding="utf-8") as fh:
        return [json.loads(l) for l in fh if l.strip()]


def dump(p: Path, rs: list[dict]) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    with p.open("w", encoding="utf-8", newline="\n") as fh:
        fh.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r in rs)


def statements(r: dict) -> list[dict]:
    out = [{"what": "known", "is": r["known"]}, {"what": "en", "is": r["en"]}, {"what": "card_ar", "is": r["card_ar"]}, {"what": "card_en", "is": r["card_en"]}]
    out += [{"what": "role", "is": x} for x in r["roles"]]
    if r["madhhab"]:
        out.append({"what": "madhhab", "is": r["madhhab"]})
    for f in ("birth", "death"):
        if r[f]:
            out.append({"what": f, "is": {k: v for k, v in r[f].items() if k not in ("src",)}})
    for f in LISTS:
        out += [{"what": f, "is": {k: v for k, v in x.items() if k not in ("src",)}} for x in r[f]]
    return [{"k": i, **x} for i, x in enumerate(out, 1)]


def plant(r: dict, kind: str, rng: random.Random) -> dict | None:
    """A copy of the life with one error in it, and what was done; None if the life has nothing to spoil."""
    r = json.loads(json.dumps(r, ensure_ascii=False))
    if kind == "year":
        y = (r["death"] or {}).get("year")
        if not isinstance(y, int) or str(y) not in r["card_en"]:
            return None
        new = y + rng.choice([-20, -9, -4, 3, 7, 11, 30])
        r["death"]["year"] = new
        for c in ("card_ar", "card_en"):
            r[c] = r[c].replace(str(y), str(new))
        return {"life": r, "hit": ["death", "card_ar", "card_en"], "did": f"death {y} -> {new}"}
    if kind == "town":
        t = next((t for t, e in TOWNS.items() if t in r["card_ar"] and e in r["card_en"] and any(x["place"] == t for x in r["places"])), None)
        if not t:
            return None
        to = rng.choice([x for x in TOWNS if x not in (t, "مصر", "القاهرة", "المدينة")])
        for x in r["places"]:
            if x["place"] == t:
                x["place"] = to
        r["card_ar"], r["card_en"] = r["card_ar"].replace(t, to), r["card_en"].replace(TOWNS[t], TOWNS[to])
        return {"life": r, "hit": ["places", "card_ar", "card_en"], "did": f"{t} -> {to}"}
    if kind == "kin":
        x = next((x for x in r["kin"] if x["rel"] in REL), None)
        if not x:
            return None
        old, x["rel"] = x["rel"], REL[x["rel"]]
        return {"life": r, "hit": ["kin"], "did": f"{x['n']}: {old} -> {x['rel']}"}
    if kind == "role":
        new = rng.choice([x for x in ("شاعر", "قاض", "طبيب", "مقرئ") if x not in r["roles"]])
        r["roles"] = (r["roles"] + [new])[-4:]
        return {"life": r, "hit": ["role"], "did": f"role {new}"}
    if kind == "rel":
        x = next((x for x in r["places"] if x["rel"] in ("died", "born", "judged", "visited")), None)
        if not x:
            return None
        old, x["rel"] = x["rel"], {"died": "born", "born": "died", "judged": "imprisoned", "visited": "ruled"}[x["rel"]]
        return {"life": r, "hit": ["places"], "did": f"{x['place']}: {old} -> {x['rel']}"}
    if kind == "gone":  # a fact left out: do they notice?
        if not (r["death"] or {}).get("year"):
            return None
        y = r["death"]["year"]
        r["death"] = None
        r["card_ar"] = re.split(r"[،؛]? ?و?(?:توفي|مات|ت\b)", r["card_ar"])[0].rstrip(" ،؛") + "."
        r["card_en"] = re.split(r"[,;]? ?(?:and )?(?:he |she )?died", r["card_en"])[0].rstrip(" ,;.") + "."
        if str(y) in r["card_ar"] + r["card_en"]:
            return None
        return {"life": r, "hit": [], "did": f"death {y} left out"}
    raise ValueError(kind)


def make(o: argparse.Namespace) -> None:
    rng = random.Random(o.seed)
    lives = sorted(rows(D / "map-lives.jsonl"), key=lambda r: r["person"])
    texts: dict[str, list[dict]] = {}
    if o.since:
        new = {r["id"] for f in (D / "life" / "batches").glob(o.since[0] + "*.jsonl") if f.stem >= o.since for r in rows(f)}
        lives = [r for r in lives if new & set(r["from"])]
    for f in sorted((D / "life" / "batches").glob("*.jsonl")):
        for r in rows(f):
            texts.setdefault(r["id"], []).extend(r["texts"])
    siyar = {r["id"]: r["text"] for r in rows(D / "siyar-entries.jsonl")}

    def given(r: dict) -> list[dict]:
        out, seen = [], set()
        for i in r["from"]:
            for t in ([{"id": i, "text": siyar[i]}] if i in siyar else []) + texts.get(i, []):
                if (t["id"], t["text"]) not in seen:
                    seen.add((t["id"], t["text"]))
                    out.append({"id": t["id"], "text": t["text"]})
        return out

    pick = rng.sample(lives, len(lives))
    sample, rest = pick[:o.n], pick[o.n:]
    units = [{"r": r, "did": None, "hit": []} for r in sample]
    kinds = [k for k in ("year", "town", "kin", "role", "rel", "gone") for _ in range(o.controls // 6)]
    for r in rest:
        if not kinds:
            break
        if sum(len(t["text"]) for t in given(r)) > 9000:
            continue
        got = plant(r, kinds[0], rng)
        if got:
            kinds.pop(0)
            units.append({"r": got["life"], "did": got["did"], "hit": got["hit"]})
    rng.shuffle(units)
    key, batch, size, n = [], [], 0, 1
    for i, u in enumerate(units):
        st, tx = statements(u["r"]), given(u["r"])
        row = {"id": u["r"]["person"], "statements": st, "texts": tx}
        ln = len(json.dumps(row, ensure_ascii=False))
        if batch and size + ln > o.batch:
            dump(A / "batches" / f"a{n:02d}.jsonl", batch)
            batch, size, n = [], 0, n + 1
        batch.append(row)
        size += ln
        key.append({"id": row["id"], "batch": f"a{n:02d}", "did": u["did"], "hit": u["hit"], "reader": u["r"]["reader"], "statements": len(st), "letters": sum(len(t["text"]) for t in tx)})
    dump(A / "batches" / f"a{n:02d}.jsonl", batch)
    dump(A / "key.jsonl", key)
    real = [k for k in key if not k["did"]]
    print(f"{len(real)} lives with {sum(k['statements'] for k in real)} statements, {len(key) - len(real)} controls, {n} batches; "
          f"readers {dict(Counter(k['reader'] for k in real))}; without text {[k['id'] for k in key if not k['letters']]}; longest {sorted(k['letters'] for k in key)[-5:]}")
    for k in key:
        if k["did"]:
            print("  ", k["batch"], k["id"], k["did"])


def check(name: str, quiet: bool = False) -> list[str]:
    say, got = [], {}
    for r in rows(A / "answers" / f"{name}.jsonl"):
        got[r.get("id")] = r
    for b in rows(A / "batches" / f"{name}.jsonl"):
        r = got.get(b["id"])
        if not r:
            say.append(f"{b['id']}: missing")
            continue
        want, have = {str(s["k"]) for s in b["statements"]}, r.get("v") or {}
        if set(have) != want:
            say.append(f"{b['id']}: statements without a verdict {sorted(want - set(have), key=int)}, unknown {sorted(set(have) - want)}")
        if bad := {v for v in have.values() if v not in VERDICTS}:
            say.append(f"{b['id']}: verdicts not in the list {bad}")
        why = {str(x.get("k")) for x in r.get("why") or []}
        if left := {k for k, v in have.items() if v != "ok"} - why:
            say.append(f"{b['id']}: no reason given for {sorted(left)}")
        text = " ".join(fold(t["text"]) for t in b["texts"])
        for x in [*(r.get("why") or []), *(r.get("missed") or [])]:
            if x.get("words") and fold(x["words"]) not in text:
                say.append(f"{b['id']}: words not in the text: {x['words'][:80]}")
    if not quiet:
        print("\n".join(say) or "clean")
    return say


def wilson(k: int, n: int) -> str:
    p, z = k / n, 1.96
    m, h = (p + z * z / 2 / n) / (1 + z * z / n), z * math.sqrt(p * (1 - p) / n + z * z / 4 / n / n) / (1 + z * z / n)
    return f"{100 * p:.1f} % ({100 * (m - h):.1f}–{100 * (m + h):.1f})"


def score() -> None:
    key = {k["id"]: k for k in rows(A / "key.jsonl")}
    final = {(r["id"], r["k"]): r for r in rows(A / "final.jsonl")} if (A / "final.jsonl").exists() else {}
    by, lives, flagged, caught, false_, n_ctl = {}, {}, [], [], 0, 0
    for f in sorted((A / "answers").glob("a*.jsonl")):
        b = {r["id"]: r for r in rows(A / "batches" / f.name)}
        for r in rows(f):
            k, st = key[r["id"]], {str(s["k"]): s for s in b[r["id"]]["statements"]}
            why = {str(x["k"]): x for x in r.get("why") or []}
            if k["did"]:
                hit = {s for s, x in st.items() if x["what"] in k["hit"] and r["v"].get(s) in ("wrong", "absent")}
                ok = bool(hit) if k["hit"] else bool(r.get("missed"))
                caught.append(ok)
                print("  control", "caught" if ok else "MISSED", "|", k["id"], "|", k["did"], "|", [x.get("what") for x in r.get("missed") or []] if not k["hit"] else "")
                continue
            lives[r["id"]] = "ok"
            for s, v in r["v"].items():
                w = st[s]["what"]
                if v != "ok":
                    flagged.append({"id": r["id"], "k": int(s), "v": v, "what": w, "is": st[s]["is"], **{q: why.get(s, {}).get(q) for q in ("say", "words")}})
                    v = final.get((r["id"], int(s)), {}).get("final", v)
                by.setdefault(w, Counter())[v] += 1
                if v in ("wrong", "absent"):
                    lives[r["id"]] = "wrong"
            for x in r.get("missed") or []:
                flagged.append({"id": r["id"], "k": 0, "v": "missed", **x})
    dump(A / "flagged.jsonl", flagged)
    print(f"controls caught {sum(caught)} of {len(caught)}")
    t = Counter()
    for w, c in by.items():
        t += c
        print(f"  {w:9} {c.total():4}  {dict(c)}")
    bad = t["wrong"] + t["absent"]
    print(f"statements {t.total()}: {dict(t)}; right {wilson(t.total() - bad, t.total())}")
    odd = {x["id"] for x in flagged if final.get((x["id"], x["k"]), {}).get("final", x["v"]) != "ok"}
    print(f"exact to the word: {wilson(t['ok'], t.total())} of the statements, {len(lives) - len(odd)} of the lives in full")
    print(f"lives {len(lives)}: without a wrong statement {wilson(sum(v == 'ok' for v in lives.values()), len(lives))}; flagged {len(flagged)}, looked at again {len(final)}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser()
    p.add_argument("do", choices=["make", "check", "score"])
    p.add_argument("name", nargs="?")
    p.add_argument("--n", type=int, default=100)
    p.add_argument("--controls", type=int, default=24)
    p.add_argument("--seed", type=int, default=2712)
    p.add_argument("--batch", type=int, default=90000)
    p.add_argument("--into", default="audit")
    p.add_argument("--since")
    o = p.parse_args()
    A = D / "life" / o.into
    if o.do == "make":
        make(o)
    elif o.do == "check":
        sys.exit(bool(check(o.name)))
    else:
        score()
