"""Checks one file of verse topics against the verses it was read from.

    python -X utf8 tools/topics/check.py b05
"""
import re, sys, collections

name = sys.argv[1]
base = ".lexicon-cache/topics"
refs = [l.split("\t")[0] for l in open(f"{base}/in/{name}.tsv", encoding="utf-8") if l.strip()]
lines = open(f"{base}/out/{name}.tsv", encoding="utf-8").read().rstrip("\n").split("\n")
AR, LAT, MARK = re.compile(r"[\u0621-\u064A]"), re.compile(r"[A-Za-z]"), re.compile(r"[\u064B-\u0652\u0670\u0671\u06D6-\u06ED]")
bad = []
got = [l.split("\t")[0] for l in lines]
if got != refs:
    missing = [r for r in refs if r not in got]
    bad.append(f"verses differ: {len(refs)} asked, {len(got)} written; missing {missing[:10]}; extra {[g for g in got if g not in refs][:10]}")
for l in lines:
    f = l.split("\t")
    if len(f) != 5:
        bad.append(f"{f[0]}: {len(f)} fields"); continue
    ref, ten, tar, wen, war = f[0], *[[x.strip() for x in v.split(";") if x.strip()] for v in f[1:]]
    if not 1 <= len(ten) <= 4: bad.append(f"{ref}: {len(ten)} topics")
    if len(ten) != len(tar): bad.append(f"{ref}: {len(ten)} English topics, {len(tar)} Arabic")
    for what, items in (("words EN", wen), ("words AR", war)):
        if not 2 <= len(items) <= 8: bad.append(f"{ref}: {len(items)} {what}")
    for x in ten + wen:
        if AR.search(x) or not re.search(r"[A-Za-z0-9]", x): bad.append(f"{ref}: not English: {x}")
        if len(x.split()) > 6: bad.append(f"{ref}: too long: {x}")
    for x in tar + war:
        if LAT.search(x) or not AR.search(x): bad.append(f"{ref}: not Arabic: {x}")
        if len(x.split()) > 6: bad.append(f"{ref}: too long: {x}")
        if MARK.search(x.replace("\u064B", "").replace("\u0651", "")): bad.append(f"{ref}: leave the vowels off: {x}")
    for items in (ten, tar, wen, war):
        for x, n in collections.Counter(items).items():
            if n > 1: bad.append(f"{ref}: twice: {x}")
print("\n".join(bad[:60]) or f"{name}: {len(lines)} verses, all right")
if len(bad) > 60: print(f"... {len(bad)} in all")
sys.exit(bool(bad))
