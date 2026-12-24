# -*- coding: utf-8 -*-
"""
Download the rijal shelf from OpenITI (CC BY-NC-SA 4.0) into
.rijal-sources/openiti/ - the primary version of each book in OpenITI's own
catalogue. Files already there are left alone; uncorrected OCR is refused.

Usage:
    python -X utf8 tools/rijal/fetch_openiti.py [--list]
"""

from __future__ import annotations

import argparse
import csv
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
SRC = REPO / ".rijal-sources"
CATALOG = SRC / "catalog" / "openiti-meta.csv"
CATALOG_URL = ("https://raw.githubusercontent.com/OpenITI/kitab-metadata-automation/master/output/"
               "OpenITI_Github_clone_metadata_light.csv")
SHELF = {
    "grading (جرح وتعديل)": """
        0233YahyaIbnMacin.MacrifatRijal 0241IbnHanbal.CilalWaMacrifa 0261AbuHasanCijli.MacrifatThiqat
        0275AbuDawudSijistani.SualatAjurri 0292SacidBardhaci.SualatLiAbiZurca 0322AbuJacfarCuqayli.DucafaKabir
        0354IbnHibbanBusti.Thiqat 0354IbnHibbanBusti.Majruhin 0365IbnCadiJurjani.KamilFiDucafa
        0385IbnShahin.TarikhAsmaThiqat 0597IbnJawzi.DucafaWaMatrukin 0748Dhahabi.MizanIctidal
        0748Dhahabi.MughniFiDucafa 0748Dhahabi.DiwanDucafa 0852IbnHajarCasqalani.LisanMizan
        0879IbnQutlubugha.Thiqat 0774IbnKathir.Takmil""",
    "narrators of the hadith books": """
        0748Dhahabi.Kashif 0748Dhahabi.TadhhibTahdhib 0762MughultayIbnQilij.IkmalTahdhib
        0852IbnHajarCasqalani.TacjilManfaca 0398AbuNasrKalabadhi.HidayaWaIrshad
        0428IbnManjuwayhIsbahani.RijalSahihMuslim 0629IbnNuqta.TaqyidLiMacrifa 0832TaqiFasi.DhaylTaqyid
        0923IbnCabdAllahKhazraji.KhulasatTadhhibTahdhibKamal""",
    "broken chains (مراسيل)": "0761IbnKaykaldiCalai.JamicTahsil 0826IbnCiraqi.TuhfatTahsil",
    "early layers and histories": """
        0240IbnKhayyatCusfuri.Tabaqat 0240IbnKhayyatCusfuri.Tarikh 0256Bukhari.TarikhSaghir
        0277IbnSufyanFasawi.MacrifaWaTarikh 0281AbuZurcaDimashqi.Tarikh 0379IbnZabrRabci.TarikhMawlidCulama
        0446AbuYaclaKhalili.IrshadFiMacrifaCulama""",
    "Companions": """
        0317AbuQasimBaghawi.MucjamSahaba 0351IbnQanic.MucjamSahaba 0395IbnMandaMuhammad.MacrifatSahaba
        0430AbuNucaymIsbahani.MacrifatSahaba""",
    "cities and regions": """
        0347IbnYunusSadafi.Tarikh 0369AbuShaykhIsbahani.TabaqatMuhaddithin 0403IbnFaradi.TarikhCulamaAndalus
        0427Sahmi.TarikhJurjan 0430AbuNucaymIsbahani.TarikhIsbahan 0578IbnBashkuwal.Sila
        0637IbnDubaythi.DhaylTarikhBaghdad 0637IbnMustawfi.TarikhIrbil 0641Sarifini.MuntakhabSiyaq
        0643IbnNajjar.DhaylTarikhBaghdad 0658IbnAbbar.TakmilaLiSila 0660IbnCadim.BughyatTalab""",
    "names, kunyas, nisbas": """
        0261Muslim.KunaWaAsma 0310IbnAhmadDulabi.KunaWaAsma 0463KhatibBaghdadi.MuttafiqWaMuftariq
        0475IbnMakula.IkmalFiRafcIrtiyab 0562Samcani.Ansab 0630IbnAthirCizzDin.LubabFiTahdhibAnsab
        0842IbnNasirDinDimashqi.TawdihMushtabih 0852IbnHajarCasqalani.TabsirMuntabih
        0852IbnHajarCasqalani.NuzhatAlbab""",
    "schools and disciplines": """
        0526IbnAbiYacla.TabaqatHanabila 0795IbnRajabHanbali.DhaylTabaqatHanabila 0544QadiCiyad.TartibMadarik
        0799IbnFarhun.DibajMudhahhab 0771TajDinSubki.TabaqatShaficiyyaKubra 0775IbnAbiWafa.JawahirMudiya
        0748Dhahabi.MacrifaQurraKibar 0833IbnJazari.GhayatNihaya 0945ShamsDinDawudi.TabaqatMufassirin
        0430AbuNucaymIsbahani.HilyatAwliya""",
    "later centuries": """
        0656IbnCabdQawiMundhiri.TakmilaLiWafayatNaqala 0748Dhahabi.CibarFiKhabar 0748Dhahabi.MucjamShuyukh
        0764IbnShakirKutubi.FawatWafayat 0764Safadi.WafiBiWafayat 0852IbnHajarCasqalani.DurarKamina
        0902Sakhawi.DawLamic 1089IbnCimad.Shadharat 1255Shawkani.BadrTalic""",
}


def get(url: str, path: Path) -> int:
    with urllib.request.urlopen(url, timeout=300) as r:
        data = r.read()
    tmp = path.with_name(path.name + ".part")
    tmp.write_bytes(data)
    tmp.replace(path)
    return len(data)


def fetch(row: dict) -> str:
    path = SRC / "openiti" / row["url"].rsplit("/", 1)[1]
    if path.exists():
        return f"  have {path.name}"
    try:
        n = get(row["url"], path)
    except OSError as e:
        return f"  FAILED {row['url']}: {e}"
    ok = path.open(encoding="utf-8-sig").readline().startswith("######OpenITI#")
    return f"  {n/1e6:6.1f} MB {path.name}" + ("" if ok else "  NOT AN OPENITI FILE")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--list", action="store_true", help="show the shelf, download nothing")
    args = ap.parse_args()
    if not CATALOG.exists():
        CATALOG.parent.mkdir(parents=True, exist_ok=True)
        get(CATALOG_URL, CATALOG)
    csv.field_size_limit(10**8)
    books: dict[str, list[dict]] = {}
    with CATALOG.open(encoding="utf-8-sig") as fh:
        for r in csv.DictReader(fh, delimiter="\t"):
            books.setdefault(r["book"], []).append(r)
    todo = []
    for group, names in SHELF.items():
        print(group)
        for b in names.split():
            rows = [r for r in books.get(b, []) if r["uncorrected_OCR"] != "True"]
            rows.sort(key=lambda r: (r["status"] != "pri", -int(r["tok_length"] or 0)))
            if not rows:
                print(f"  not in the catalogue: {b}")
                continue
            r = rows[0]
            print(f"  {int(r['tok_length'] or 0):>9,} words  {r['title_ar'].split(' :: ')[0][:60]}")
            todo.append(r)
    print(f"{len(todo)} books, {sum(int(r['tok_length'] or 0) for r in todo):,} words")
    if not args.list:
        with ThreadPoolExecutor(6) as pool:
            for line in pool.map(fetch, todo):
                print(line, flush=True)


if __name__ == "__main__":
    main()
