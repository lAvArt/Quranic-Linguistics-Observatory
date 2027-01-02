# -*- coding: utf-8 -*-
"""
Which batches of the rijal reading have no complete output yet (a stopped agent can
leave a short file). Prints JSON lists for the args of life-facts, same-person
and cards .workflow.js. (Life batches l0001 … were the first round; what they left
unread is in m0001 …)

Usage:
    python -X utf8 tools/extraction/pending_reading.py [life|pairs|cards] [first last]
"""

import json
import sys
from pathlib import Path

D = Path(__file__).resolve().parents[2] / ".rijal-sources" / "derived"
WHERE = {"life": (D / "life", "[mx]*.jsonl", 0), "cards": (D / "life" / "cards", "s*.jsonl", 0), "pairs": (D / "pairs", "[npqrstuvwxyz]*.jsonl", 1)}


def pending(kind: str) -> list[str]:
    root, pat, extra = WHERE[kind]
    out = []
    for b in sorted((root / "batches").glob(pat)):
        f = root / "extracted" / b.name
        want = sum(1 for l in b.open(encoding="utf-8") if l.strip()) + extra
        if not f.exists() or sum(1 for l in f.open(encoding="utf-8") if l.strip()) < want:
            out.append(b.stem)
    return out


if __name__ == "__main__":
    if len(sys.argv) > 1:
        names = pending(sys.argv[1])
        if len(sys.argv) > 3:
            names = [n for n in names if int(sys.argv[2]) <= int(n[1:]) <= int(sys.argv[3])]
        print(json.dumps(names))
    else:
        for k, (root, pat, _) in WHERE.items():
            print(k, "left", len(pending(k)), "of", len(list((root / "batches").glob(pat))))
