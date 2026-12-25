# -*- coding: utf-8 -*-
"""
Pack the people who are not in Siyar into batches for the reading model
(LIFE_SPEC.md). Everyone gets the best telling of his life among his entries,
and a second one when the first is short; the people whom most books know come first.

Output: .rijal-sources/derived/life/batches/l0001.jsonl …  {id, name, died, texts}

Usage:
    python -X utf8 tools/rijal/make_life_batches.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
D = REPO / ".rijal-sources" / "derived"
OUT = D / "life" / "batches"
# how much a book tells about a life rather than about chains and verdicts
TELLS = {"tarikhislam": 5, "ibnsaad": 5, "wafi": 5, "daw": 5, "durar": 5, "istiab": 5, "badrtalic": 5, "wafayat": 5, "fawat": 5,
         "tadhkira": 5, "isaba": 4, "usd": 4, "halab": 4, "shadharat": 4, "madarik": 4, "dibaj": 4, "sila": 4, "takmilasila": 4, "andalus": 4,
         "misr": 4, "dubaythi": 4, "mundhiri": 4, "irbil": 4, "qurra": 4, "ghaya": 4, "shaficiyya": 4, "dhaylhanabila": 4, "hanabila": 4,
         "hanafiyya": 4, "mufassirin": 4, "dhahabi_shuyukh": 4, "dhayltaqyid": 3, "baghdad": 3, "dimashq": 3, "naysabur": 3, "jurjan": 3,
         "tahdhib": 3, "isbahan": 2, "ibnnajjar": 3, "irshad": 3}
CUT, SECOND, BUDGET, MOST = 2600, 1000, 42_000, 45


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    text = {}
    for f in (D / "works").glob("*.jsonl"):
        for l in f.open(encoding="utf-8"):
            r = json.loads(l)
            t = re.sub(r"<[^>]{1,40}>", " ", r["text"])
            text[r["id"]] = re.sub(r"[ \t]+", " ", t).strip()
    todo = []
    for l in (D / "map-people.jsonl").open(encoding="utf-8"):
        p = json.loads(l)
        if p["siyar"]:
            continue
        es = [(min(len(text[e]), 1500) * (1 + TELLS.get(e.split("-")[0], 1)), e) for e, _ in p["entries"] if e in text]
        es.sort(reverse=True)
        if not es or len(text[es[0][1]]) < 250:
            continue
        use = [(es[0][1], CUT)]
        if len(text[es[0][1]]) < 900 and len(es) > 1:
            use.append((es[1][1], SECOND))
        todo.append((p["books"] * 3 + min(p["teachers"] + p["students"], 150) / 10,
                     {"id": p["id"], "name": p["name"], "died": p["died"], "texts": [{"book": e.split("-")[0], "id": e, "text": text[e][:n]} for e, n in use]},
                     p["books"]))
    todo.sort(key=lambda x: (-x[0], x[1]["id"]))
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
    for i, b in enumerate(batches, 1):
        with (OUT / f"l{i:04d}.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
            fh.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r, _ in b)
    two = sum(b[-1][1] >= 2 for b in batches)
    print(f"{len(todo):,} people in {len(batches)} batches; the first {two} hold people of two books or more")


if __name__ == "__main__":
    main()
