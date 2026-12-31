"""Checks one batch of root senses against its list. python -X utf8 tools/topics/check_roots.py r1"""
import re
import sys

name = sys.argv[1]
read = lambda side: [l.split("\t") for l in open(f".lexicon-cache/topics/{side}/{name}.tsv", encoding="utf-8").read().splitlines() if l]
wanted, got = read("in"), read("out")
bad = []
if [r[0] for r in wanted] != [r[0] for r in got]:
    w, g = {r[0] for r in wanted}, {r[0] for r in got}
    bad.append(f"roots differ from the list: missing {sorted(w - g)[:10]}, not asked {sorted(g - w)[:10]}, {len(got)} of {len(wanted)} lines")
for row in got:
    if len(row) != 3 or not all(f.strip() for f in row):
        bad.append(f"{row[0]}: needs three fields")
        continue
    root, english, arabic = row
    if re.search(r"[\u0600-\u06ff]", english): bad.append(f"{root}: Arabic in the English field")
    if re.search(r"[A-Za-z]", arabic): bad.append(f"{root}: Latin letters in the Arabic field")
    if re.search(r"[\u064b-\u0652\u0670]", arabic): bad.append(f"{root}: vowel signs")
    for field in (english, arabic):
        senses = [s.strip() for s in re.split(r"[;؛]", field)]
        if "؛" in field: bad.append(f"{root}: separate with ; and a space")
        if len(senses) > 4: bad.append(f"{root}: more than four senses")
        for sense in senses:
            if not sense or len(sense.split()) > 5: bad.append(f"{root}: empty or too long: {sense}")
print("\n".join(bad[:40]) if bad else f"{name}: {len(got)} roots, all right")
sys.exit(bool(bad))
