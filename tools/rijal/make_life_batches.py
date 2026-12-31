# -*- coding: utf-8 -*-
"""
Pack the people who are not in Siyar into batches for the reading model
(LIFE_SPEC.md). Everyone gets the best telling of his life among his entries,
and a second one when the first is short; the people whom most books know come first.

Whoever has a life already (map-lives.jsonl) is left out, so after joining has moved
people the batches can be made anew: m0001 … (l0001 … was the first round).
`--long` packs the best-known 600 whose text was cut short, with the opening and
the end of two long tellings: x0001 …
`--again` packs only people whose life attach_lives.py had to leave out because it was read
while two records stood as one man, and those other records: y0001 … It touches no other batch.

Output: .rijal-sources/derived/life/batches/m0001.jsonl …  {id, name, died, texts}

Usage:
    python -X utf8 tools/rijal/make_life_batches.py [--long | --again]
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from attach_lives import others, owners  # noqa: E402
from split_works import SUPPORT  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
D = REPO / ".rijal-sources" / "derived"
OUT = D / "life" / "batches"
# how much a book tells about a life rather than about chains and verdicts
TELLS = {"tarikhislam": 5, "ibnsaad": 5, "wafi": 5, "daw": 5, "durar": 5, "istiab": 5, "badrtalic": 5, "wafayat": 5, "fawat": 5,
         "tadhkira": 5, "isaba": 4, "usd": 4, "halab": 4, "shadharat": 4, "madarik": 4, "dibaj": 4, "sila": 4, "takmilasila": 4, "andalus": 4,
         "misr": 4, "dubaythi": 4, "mundhiri": 4, "irbil": 4, "qurra": 4, "ghaya": 4, "shaficiyya": 4, "dhaylhanabila": 4, "hanabila": 4,
         "hanafiyya": 4, "mufassirin": 4, "dhahabi_shuyukh": 4, "dhayltaqyid": 3, "baghdad": 3, "dimashq": 3, "naysabur": 3, "jurjan": 3,
         "tahdhib": 3, "isbahan": 2, "ibnnajjar": 3, "irshad": 3, "cibar": 3, "ansab": 3, "lubab": 2, "fasawi": 2, "khalifa_tarikh": 2}
CUT, SECOND, BUDGET, MOST = 2600, 1000, 42_000, 45
LONG = 600


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    text = {}
    for f in (D / "works").glob("*.jsonl"):
        if f.stem in SUPPORT:
            continue
        for l in f.open(encoding="utf-8"):
            r = json.loads(l)
            t = re.sub(r"<[^>]{1,40}>", " ", r["text"])
            text[r["id"]] = re.sub(r"[ \t]+", " ", t).strip()
    long, again = "--long" in sys.argv, "--again" in sys.argv
    lives = {json.loads(l)["person"] for l in (D / "map-lives.jsonl").open(encoding="utf-8")}
    if again:
        of = owners([json.loads(l) for l in (D / "map-people.jsonl").open(encoding="utf-8")])
        read = [json.loads(l) for f in (D / "life" / "verified").glob("*.jsonl") for l in f.open(encoding="utf-8")]
        wanted = {p for r in read if r["id"] in of and (o := others(r, of)) for p in (of[r["id"]], *o)}
    todo = []
    for l in (D / "map-people.jsonl").open(encoding="utf-8"):
        p = json.loads(l)
        if p["siyar"] or not long and p["id"] in lives or again and p["id"] not in wanted:
            continue
        es = [(min(len(text[e]), 1500) * (1 + TELLS.get(e.split("-")[0], 1)), e) for e, _ in p["entries"] if e in text]
        es.sort(reverse=True)
        if not es or len(text[es[0][1]]) < 250:
            continue
        use = [(es[0][1], CUT)]
        if len(text[es[0][1]]) < 900 and len(es) > 1:
            use.append((es[1][1], SECOND))
        if long:
            if len(text[es[0][1]]) <= CUT:
                continue
            use = [(e, 6500) for _, e in es[:2]]
        elif not again and TELLS.get(es[0][1].split("-")[0], 1) < 2 and p["books"] < 3:
            continue  # only a critic's line or two about him
        todo.append((p["books"] * 3 + min(p["teachers"] + p["students"], 150) / 10,
                     {"id": p["id"], "name": p["name"], "died": p["died"], "texts": [
                         {"book": e.split("-")[0], "id": e, "text": text[e][:n] if not long or len(text[e]) <= n else text[e][:4500] + "\n[…]\n" + text[e][-2000:]} for e, n in use]},
                     p["books"]))
    todo.sort(key=lambda x: (-x[0], x[1]["id"]))
    todo = todo[:LONG] if long else todo
    OUT.mkdir(parents=True, exist_ok=True)
    batches, cur, size = [], [], 0
    for _, r, b in todo:
        n = sum(len(t["text"]) for t in r["texts"])
        if cur and (size + n > BUDGET or len(cur) >= MOST):
            batches.append(cur)
            cur, size = [], 0
        cur.append((r, b))
        size += n
    batches.append(cur)
    letter = "x" if long else "y" if again else "m"
    for f in OUT.glob(f"{letter}*.jsonl"):
        if not (D / "life" / "extracted" / f.name).exists():
            f.unlink()
    for i, b in enumerate(batches, 1):
        with (OUT / f"{letter}{i:04d}.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
            fh.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r, _ in b)
    two = sum(b[-1][1] >= 2 for b in batches)
    print(f"{len(todo):,} people in {len(batches)} batches; the first {two} hold people of two books or more")


if __name__ == "__main__":
    main()
