# Rijal & lexicon data: sources, pipeline, trust

Status: data-gathering phase (December 2026). Nothing here is published on the
site yet. This document records where every datum comes from, how it was
produced, how much it can be trusted, and how public corrections will work.

## 1. Sources

### Rijal (people, dates, places, who-heard-whom)

| Source | What it gives | Form | Licence |
| --- | --- | --- | --- |
| al-Dhahabi, **سير أعلام النبلاء** (Risala ed., al-Arnaʾūṭ et al., 1985) via OpenITI `0748Dhahabi.SiyarAclamNubala.Shamela0010906-ara1` | 5,943 biographies (92 women), each tagged, with print volume/page markers | digital text, human-reviewed (no OCR) | OpenITI CC BY-NC-SA 4.0 |
| **hadith-kg** (`emadjumaah/hadith-kg`, Hugging Face) | 49,844 narrators: grade, ṭabaqa, birth/death year, residence, death place; 577k isnad chains → 271,779 teacher→student edges | SQLite | CC BY 4.0 |
| **al-Ṯurayyā gazetteer** (Seydi & Romanov) | 2,520 places with coordinates, regions, route network | GeoJSON | CC BY 4.0 |
| al-Mizzi, **تهذيب الكمال** (OpenITI `0742Mizzi.TahdhibKamal.Shamela0003722-ara1`) | 8,645 narrators of the Six Books; 158,511 listed teachers and students with the books that hold each link | digital text | OpenITI CC BY-NC-SA 4.0 |
| al-Dhahabi, **تاريخ الإسلام** (OpenITI) | 30,537 biographies, each under the decade or year of death; marked teacher/student lists | digital text | OpenITI CC BY-NC-SA 4.0 |
| OpenITI, twelve more works | Taqrib (8,522), Tahdhib al-Tahdhib (12,281), al-Isaba (12,303, in Ibn Hajar's four classes), Usd al-Ghaba (7,715), al-Istiʿab (3,612), Tabaqat Ibn Saʿd (4,724), al-Jarh wa-l-Taʿdil (18,097), al-Tarikh al-Kabir (13,958), Tarikh Baghdad (7,838), Tarikh Dimashq (9,641), Tadhkirat al-Huffaz (1,176), Wafayat al-Aʿyan (946) | digital text | OpenITI CC BY-NC-SA 4.0 |
| OpenITI, 79 more works (`fetch_openiti.py --list`) | grading (Mizan, Lisan, Mughni, Diwan, Ibn ʿAdi, ʿUqayli, Ibn Hibban's Thiqat and Majruhin, ʿIjli …), narrators of the hadith books (Kashif, Tadhhib, Mughultay …), city histories (Isbahan, Jurjan, Misr, Halab, al-Andalus …), schools (Hanafi, Maliki, Shafiʿi, Hanbali, readers, exegetes), later centuries (Wafi, Durar, Dawʾ, Shadharat, Badr al-Taliʿ); 24.2 M words, 56 split into 201,692 entries | digital text | OpenITI CC BY-NC-SA 4.0 |

Left out on purpose: modern works still in copyright (al-Zirikli, Kahhala,
al-Khuʾi) and texts OpenITI marks as uncorrected OCR. The Shiʿi rijal works
(al-Najashi, al-Tusi, al-Kashshi, al-ʿAllama al-Hilli, Ibn Dawud) are in OpenITI
but left out of this project (decided 2026-12-25).

Not used: the Shamela desktop installer ISO (`shamela-win-1448.11.iso`). It
holds the application and catalog, its data archive is encrypted, and the book
texts it would add are the same lineage OpenITI already cleaned and reviewed.
Anything specific we need from Shamela should come from shamela.ws or OpenITI.

### Lexicons

| Source | Coverage | Form |
| --- | --- | --- |
| Jabal, المعجم الاشتقاقي المؤصل, 4th ed. 2019, vol. 1 (publisher PDF) | ب → ش (919 entries) | born-digital; text layer is exact per glyph but line order inside columns is scrambled, so pages are read visually and the text layer is a check |
| Jabal, same work, complete 4 volumes (image scan, 2,415 pp.) | all roots; 1,893 PDF bookmarks, one per root | scan; vols 3–4 (ص → هـ, أوي; 967 roots) read visually |
| Abd al-Bāqī, المعجم المفهرس لألفاظ القرآن الكريم | every Quranic word occurrence, grouped root → headword | 1-bit scan, 796 pp. |

Copyright: Jabal (d. 2015) and the Arnaʾūṭ edition's apparatus are in
copyright; Abd al-Bāqī d. 1968. Extracted facts (dates, relations, verse
references) are not prose; the verbatim evidence quotes are short excerpts of
a 14th-century text. Publishing still needs a licensing decision per source;
OpenITI-derived data must carry attribution, stay non-commercial, and be
shared alike.

## 2. Pipeline

All raw sources live in `.rijal-sources/` and `.lexicon-cache/` (gitignored,
regenerable). Tools are in `tools/rijal/` and `tools/lexicon/`.

### Siyar → facts

1. `python -X utf8 tools/rijal/split_siyar.py` — one record per biography
   (`siyar-v{vol}-{num}`), page range, Six-Books sigla, ṭabaqa section.
2. `python -X utf8 tools/rijal/make_batches.py --budget 45000` — 242 batches.
3. A language model (Fable 5.2) extracts facts per `tools/rijal/EXTRACTION_SPEC.md`.
   Every fact carries `ev`, a verbatim quote from the entry.
4. `python -X utf8 tools/rijal/validate_extraction.py --all` — drops any fact
   whose quote is not found in the source (folded match: diacritics, alef
   forms, punctuation). Pilot + first batches: 4,409 / 4,409 facts verified.

### hadith-kg → narrators, edges, places

`python -X utf8 tools/rijal/export_hadith_kg.py` → `hkg-people.jsonl`,
`hkg-edges.tsv` (teacher, student, number of distinct chains), `hkg-places.json`.
Places resolve through `tools/rijal/places.py`: curated aliases and regions
(`tools/rijal/place_aliases.json`), then exact and loose gazetteer matches;
ambiguous names are reported, never guessed. 93.3 % of 40,185 place mentions
resolve.

### Taqrib al-Tahdhib → narrator records (no model)

`python -X utf8 tools/rijal/parse_taqrib.py` parses Ibn Hajar's formulaic
entries: grade, ṭabaqa (12 layers), `نزيل`, death year, Six-Books sigla. 8,522
entries; 8,141 with ṭabaqa, 7,875 with grade, 2,506 with death year. Number
words are parsed by `tools/rijal/arabic_numbers.py` (incl. `إحدى أو اثنتين
وثلاثين` → 131, alt. 132). Taqrib omits the century; Ibn Hajar's own rule
(ṭabaqa 1–2 → before 100, 3–8 → 100s, 9+ → 200s) is applied as a fallback only:
it has unflagged exceptions (al-Nakhaʿi, ṭabaqa 5, d. 96).

### Linking people across sources (tier B)

`python -X utf8 tools/rijal/link_taqrib_hkg.py`: nasab-chain candidates scored
on ṭabaqa, death year, nisbas, grade family and Six-Books sigla vs the
dataset's Bukhari/Muslim flags; accepted only with a clear margin. A Taqrib
year whose century came from the ṭabaqa rule is scored on its last two digits
(a candidate exactly a century off still agrees, at +2), so the rule's own
exceptions don't cost a true link. 5,400 of 8,522 Taqrib narrators link to
hadith-kg; where a linked year has the same last two digits, it settles
Taqrib's century (90 corrected, all at the ṭabaqa 3–5 / 9–10 boundaries,
spot-checked against known dates). Death years then agree on 94.9 % of the
1,744 linked pairs that both date; the rest are mostly genuine differences of
1–5 years between sources, to be shown side by side.

### Siyar → hadith-kg / Taqrib

`python -X utf8 tools/rijal/link_siyar.py` (after `validate_extraction.py
--all`): the same nasab-chain candidates, with the Siyar name from the
verified facts, scored on death year (any of Siyar's alternative years
counts), shared nisbas, kunya and Companion status. A link is *triangulated*
when Siyar → Taqrib → hadith-kg lands on the same person as Siyar →
hadith-kg directly. On all 5,943 biographies: 3,290 link to at least one source, 743
triangulate, 7 conflict (left for review). Taqrib only covers the Six Books'
narrators, so people after about 300 AH can link to hadith-kg only. Death
year is part of the score, so its agreement on linked pairs is not an
independent check. Links follow different spellings of one person (عمارة بن أبي حفصة
= عمارة بن نابت, his father's name). Caliphs, kings and poets were never
narrators, so for them no link is expected. Output: `links-siyar.jsonl`.

### Tahdhib al-Kamal → who heard from whom (no model)

`parse_tahdhib_kamal.py` reads the fixed lists ("روى عن:", "روى عنه:") with the
book sigla and the notes that matter for a chain (لم يسمع منه, لم يدركه, مرسل).
27 entry numbers with a digit error are put right from their neighbours
(`num_written` keeps the source's). The print itself falls back by 600 numbers
in vol. 18, so a number can occur twice: the second gets the id suffix `-2`.

`resolve_tahdhib_links.py` turns names into people. Al-Mizzi usually lists a
relation twice, under the student and under the teacher, so a relation is
**`both`** only when each side names the other. 69,274 relations: 34,508 `both`
(tier S), 34,766 `one_sided` (one person fits, no mirror listing: tier B). About
16 % of listed names stay ambiguous and 20 % fit nobody in the book (mostly
people with no entry in it). Two checks the matching never sees:

| | teacher 2+ layers later than student | pair also in hadith-kg's isnads |
| --- | --- | --- |
| `both`, with Six Books sigla | 0.7 % | 94 % |
| `both` | 0.9 % | 79 % |
| `one_sided` | 2.7 % | 54 % |
| random pairs | 21.6 % | 4 % |

(A relation without sigla is not in the Six Books, so its absence from the
isnads says little.) 7,403 entries link to Taqrib, which abridges this book in
the same order; where both give a death year, 1,717 of 1,950 agree within a year
and another 79 in the last two digits.

### The other works → people

`split_works.py` splits the twelve works (10 s) into one record per person:
name, volume and page, stated birth and death years, نزيل, al-Isaba's class
(4 = listed as a Companion by mistake), marked lists where they exist.
Tarikh al-Islam often writes only "سنة إحدى وستين"; the heading 261–270 gives the
century (`century_source: "layer heading"`). A year outside its heading is
marked `off_range` and not used: it is often someone else's death, or a report
al-Dhahabi rejects.

`link_works.py` links them to a backbone of 13,112 people (Tahdhib al-Kamal +
Siyar; 225 pairs whose short names hid that they were one person were joined by
their shared teachers and students). Names alone were tested first against death
years held back from the matching: long, specific names (score 8+) agree in
96 %, middling ones 67 %, short ones 34 %. So every link carries a grade: 10,496
`dated` (years agree too), 4,409 `name` (score 8+), 16,571 `weak` (short name, no year to compare:
tier C, a proposal for review, **not** to be shown as fact). A year that agrees
only with a decade is softer evidence than an exact one. 26 `dated` and `name`
links read by eye (2026-12-25) were all right.

`link_by_company.py` settles 4,921 of the weak or open links of Tarikh al-Islam
and al-Jarh by the teachers and students the entry shares with one candidate and
not with his namesakes, a rare name counting for more. On entries with a year,
which the score never saw, strong matches are right in 98.6 %, middling ones in
about 95 %.

**Lives and grades on the wrong man (2027-01-01).** The record of an obscure Kufan carried the life of
Ibn Maja: the script had given the Siyar life to a namesake two entries earlier. All 1,504 links between
Siyar and Tahdhib al-Kamal were then checked by shared teachers and students, nisba, kunya and year, and
all 7,454 links to Taqrib against the neighbouring entries. 36 lives and 23 lines of Taqrib stood on the
wrong man, among them Qunbul, Ibn Kullab, Muhammad b. Nasr al-Marwazi and ʿUbayd Allah b. ʿAbd Allah, one of the seven
jurists. Other books had followed the wrong year, so whole records were mixed. `backbone_fixes.tsv` names the
right man for each, with the reason; `link_works.py` reads it, and no script may give these lives away again.
Without the table the backbone comes out exactly as before, so nothing else changed. A name of two words
("محمد بن أحمد القرشي") draws such lives: look there first.

After this the links of these men alone were made anew. A full rerun of `link_works.py` and the shelf step today
would change about 2,600 other links too, because of years read since, and take a few well-known men
apart; that needs a round of its own, with the texts read. Answers the reader had once given about the wrong man under
one of these ids now name the right one (`was` keeps the old id). What still stood alone, such as six short
entries on al-Muqri of Mecca, or was mixed, was settled in `checked_pairs.tsv` after all entries of these lives were read: Qunbul
still had the books of Abu al-Asbagh al-Qarqasani, Ibn al-Mawwaz those of a man of Isfahan, Ibn Asim of Rayy
those of three namesakes. The cards of these lives were filed under the wrong man's id and now carry the id of the life.
Other lives whose heading in Siyar is as short may be mixed in the same way; they have not been read one by one.

### The rest of the shelf → entries, people

`split_works.py --shelf` (27 s) splits 56 more books. Entries that are not
people are marked in `kind`: `gloss` (lists of nisbas and titles), `ref` (one name
pointing to another), `event`. The year-books (al-Mundhiri, Shadharat) take the
death year from their heading (`death_range`); years in figures are read too.
Books without a mark per person each have their own script (below).

`link_shelf.py` links them with the same matcher, plus the years each book
covers, plus **order**: Tahdhib al-Tahdhib, al-Kashif, al-Tadhhib and Mughultay
follow Tahdhib al-Kamal's order, so an entry between two linked neighbours can
only be someone who stands between them. Name and position alone, tested on
death years held back, agree in 93–97 % (Mughultay 89 %: he quotes many years
that belong to others); 26 of 26 read by eye were right. Links: 13,455 `dated`,
4,894 `name`, 14,599 `order`, 23,712 `weak` (review only). 10,429 of the backbone's
people are found with a usable grade. Books on the 8th century AH onward (Durar,
Dawʾ, al-Badr al-Taliʿ) hardly touch the backbone, which ends with al-Dhahabi:
their people are new; `join_people.py` joins them to each other (below).

### Books without a mark per person

22 more books say nowhere where one man ends and the next begins. Each got its own
script, `books/<name>.py`, written by an Opus agent and checked by a second one,
which compared 40 random records with the source, repaired what repeated, and drew
a new sample. 21 of them ended at 38 to 40 right of 40. `tawdih` stayed at 35 and is
used only to recognise people (`SUPPORT` in `split_works.py`): no years, places or
teachers come from it. No model output is in these records, only cut text.

| Kind | Books |
| --- | --- |
| one entry per person | `ibnshahin`, `ibnqanic`, `khulasa`, `muttafiq`, `muslim_kuna`, `ansab`, `cibar` |
| critics answering questions | `bardhaci` (Abu Zurʿa), `ajurri` (Abu Dawud), `ibnmacin_mihraz` (Ibn Maʿin), `ahmad_cilal` (Ahmad) |
| histories that mention people | `bukhari_saghir`, `fasawi`, `abuzurca_dimashqi`, `khalifa_tarikh`, `ibnzabr` |
| names, kunyas and nisbas | `dulabi`, `lubab`, `ikmal`, `tawdih`, `tabsir`, `nuzha` |

The last three kinds are `MENTIONS`: one man may stand in several of their records,
so two records of one book can be joined, and a record that nobody else explains
makes no new person but goes to `mentions-open.tsv`.

### Reading the name of an entry

Joining rests on the name, and the books hide it in several ways. `split_works.py`
handles these (found 2026-12-25; before that Ibn Masʿud, Ibn Khuzayma and Muslim
himself were not joined across books):

| In the book | Read as |
| --- | --- |
| "ابن خزيمة الحافظ الكبير … أبو بكر محمد بن إسحاق" (Tadhkira, al-Wafi, Shadharat, al-ʿIbar) | the real name; the byname goes to `known_as` |
| "الخوافي" as title, "أبو المظفر أحمد بن محمد" below (Wafayat) | the same |
| "محمد بن يعقوب" as title, "ابن الحجاج التيمي" on the next line (al-Qurraʾ, Halab, al-Hilya, Irbil …) | one name |
| "ابن القاضي الأجل أبي نصر محمد" | father: محمد. A kunya with no title before it stays, since early books know such a father by it alone |
| "ع الستة مسلم بن إبراهيم" (Tahdhib) | the last "book" is the man's own name |
| "ابن وارة هو محمد بن مسلم" | `kind: ref`, a pointer and not a person (1,300 of them) |

### Names → people: who heard from whom, beyond Tahdhib al-Kamal

`resolve_names.py` (45 s) resolves the 375,122 names in the lists of Tahdhib
al-Kamal, Siyar, Tarikh al-Islam and al-Jarh. Result: 157,452 relations
(`relations.jsonl`), 88,176 of them not in Tahdhib al-Kamal, 45,509 in two or
more works. Each says how it was settled; each rule was run alone and compared
with the person the isnads or Tahdhib al-Kamal point to:

| `how` | relations | rule | right | tier |
| --- | --- | --- | --- | --- |
| `both` | 46,576 | each side names the other | 98.1 % | S |
| `known` | 12,037 | fits exactly one person already linked by the isnads or Tahdhib al-Kamal | (is the yardstick) | S |
| `name` | 66,244 | full enough name, one person fits | 95.6 % | B |
| `fuller` | 7,838 | short in Siyar, spelled out by the model that read it | 96.1 % | B |
| `usual` | 24,757 | short name that means one person in 90 % or more of settled cases | 98.7 % | B |

Not settled: 27 % of the names in Tarikh al-Islam and al-Jarh, 20 % in Siyar
(several people fit, or nobody has an entry); `names-open.tsv` lists them by
frequency.

In the source, one marker ("teachers/students") opens either kind of list in Tarikh
al-Islam. Until 2026-12-25 it was read as teachers, so in 4,700 entries the students
stood as teachers; now the words decide ("روى عن", "روى عنه"), also in the middle of a
block. That removed 2,065 wrong relations and found 6,533 new ones. It came to light
through pairs that pointed both ways, so look there first when something seems off.

### Verdicts: who graded whom (الجرح والتعديل)

`extract_verdicts.py` (30 s, no model) takes only fixed wordings: "وثقه ابن معين",
"قال أبو حاتم: صدوق", "سألت أبي عنه فقال …", the author's own word in al-ʿIjli,
al-Kashif, al-Mughni and al-Diwan, and Ibn Hibban's listing in his Thiqat (no
step: he lists men he does not know). In the books of questions (al-Ajurri to Abu
Dawud, al-Bardhaʿi to Abu Zurʿa, Ibn Muhriz to Ibn Maʿin, ʿAbd Allah to Ahmad) the
answer belongs to the man asked, unless he quotes somebody. 89,144 verdicts from 35
books, each with critic, wording, quote and a step from 4 (ثقة ثبت) to -5 (كذاب).
The step is ours, the words are the critic's; show the words.

- 40 random verdicts read against their context: all right.
- One critic on one person, quoted in two books: same side in 97.5 % of 23,571
  pairs. The differences looked at were real: Ibn Maʿin and al-Nasaʾi gave more
  than one opinion, or an abridgement kept half of "يكتب حديثه ولا يحتج به".
- Against Ibn Hajar's own grade in Taqrib, the mean step of the critics falls
  steadily: ثقة ثبت 3.00, ثقة 2.74, صدوق 1.65, صدوق له أوهام 0.95, لين الحديث -0.57,
  ضعيف -1.89, متروك -3.03.

It does not read verdicts in free prose, and a book quoting an earlier one is
not a second witness: count critics, not quotations.

### One person, many books

`join_people.py` (about 2 min) joins the entries of all split works to each other,
also where nobody in the backbone stands behind them. It starts from the usable
links and the Companion links, then weighs pairs: how many namesakes to expect,
rare words both texts share, death years, nisbas, kunyas, titles such as شهاب الدين.
A pair stays open if somebody else fits almost as well; the reader's answers (next
section) come last.

422,874 entries become 169,192 people (`persons.jsonl`): 12,832 with a person of the
backbone, 45,984 new ones in two or more books, 110,376 in one book only. 283,828 entries
stand with another. Every entry says how it got there: `backbone`, `companions`,
`joined`, `read` (the reader's answer), `line` (five or more fathers in common),
`name` (a mention placed by its name alone) or `alone`. All joins are tier B. The id is the backbone's, or else the first of his
entries; any id used before still leads to him through `entries` and `also`.

| Test | Result |
| --- | --- |
| every known link hidden, then compared | 118,600 joined pairs, 99.66 % right; 88.3 % of the 133,784 true pairs found |
| unlinked people, death years held back | within 2 years: 86.5 % at score 5–6, 88.1 % at 6–8, 92.6 % at 8+ |
| the same, died after 700 AH | 95.7 % |
| people with an entry whose father contradicts most of the others (`check_mixed.py`) | 656 of 52,311 (1.3 %; 492 before round `x`, 552 before `y`, 629 before `z`); the joins of rounds `y`, `z` and `n` whose names, fathers or years differ were all read: slips and misspelt fathers, no wrong join seen |
| one critic on one man, quoted in two books that only joining brought together | same side in 96.2 % (books linked before: 95.9 %) |

Most years that differ in the second test are books disagreeing about one man, so it
understates the joins. Rules that came from famous men who were in pieces, or mixed:

- Fathers may differ further back if three names and the death year agree:
  al-Bukhari's ancestor is بذدزبه in one book and بردزبه in the next.
- `order` links that rest on position alone, or that the kunya, nisba, fathers or the
  reader speak against, are not taken as known; the evidence decides. They had mixed
  Bilal with a nameless narrator of the Tahdhib.
- A man from Tahdhib al-Kamal and one from Siyar may be one person whom the backbone
  has twice, among them Abu Saʿid al-Khudri.
- Of several lines of fathers, the one that contains most of the others is his: the
  longest may skip a generation, as in "أحمد بن حنبل بن هلال بن أسد".
- Where the lines differ, the books vote (`by_vote`): his is the one that most books bear out. Before,
  one faulty heading ("زيد بن الخطاب" over the life of Zayd b. Aslam) could rename a famous man, and
  then every list that names him lost him. The vote also put right old slips, such as جريح for Ibn
  Jurayj, and settled about 4,000 more names in the lists.
- A son whose life one book heads with his father's name does not compete for the mentions of the father.
- Praise before a name hid the most famous: "شيخ الإسلام علم الأعلام … أحمد بن علي" is Ibn
  Hajar. An opening that is no name is skipped, unless a word on the way ("مولى", "عمة",
  "أخبرنا") says that the name after it is somebody else's.
- Two lines of five names or more that agree to the end of the shorter are one man (`line`),
  if books, years, kunya and nisba allow it and nobody else fits.
- al-Mundhiri and his time give nearly every father a kunya and a name ("علي بن أبي
  الفرج المبارك"); there the kunya goes. Early books know some fathers by it alone, so
  there it stays: dropping it everywhere made the relations worse.

Still weak: about one true pair in eight is missed by the script, so 169,192 is not a
count of people. If a book lists a man twice, its two entries can block everyone else.
Letting such pairs stop blocking was tried and dropped: 2 of 22 new joins read were
wrong. `persons-open.tsv` holds what was left open.

### Open pairs, judged by a reader

Where the evidence of `join_people.py` was not enough, a model (Fable, then Opus 5.6)
read both texts and said same, different or unsure (`PAIRS_SPEC.md`,
`make_pair_batches.py`, `score_pairs.py`). Twelve rounds (`p` to `z`, then `n`), 49,597 answers. Pairs with a known
answer were hidden among the questions:

| Hidden pairs | Fable | Opus |
| --- | --- | --- |
| known to be two men | 893: 98.4 % different, 2 called the same | 1,376: 99.3 %, 2 called the same |
| known to be one man | 1,060: 99.3 % the same, 3 called different | 1,349: 99.3 %, 6 called different |
| namesakes with two to four names in common | 140: 123 different, 15 unsure; the 2 called the same are one man whom the book lists twice | |

Of the open pairs, 96.6 % of the likely ones and 94.7 % of those with a rival are the same
man. The last rounds asked about dates. People born in one year whose names or death
years made them look like one (`dates`) were one in 80 % of 1,351. People who died in one
year, with fathers that fit and a shared kunya or nisba (`died`), were one in only 36 % of
721: never join on that alone. People who share their first four names and little
else against them (`line`) were one in 31.6 % of 2,245. `join_people.py` applies the answers
last and refuses a "same" that would unite two people whom Tahdhib al-Kamal lists apart, a man
and a woman, two death years more than 12 years apart, or two entries of one book with
different years. The answers are kept in `pairs/answers.jsonl`, so nothing is read twice.

**Pieces of well-known people (round `x`, 2027-01-01).** Of the people too thinly attested for the map,
325 had ten teachers and students or more; a second Abu Saʿid al-Khudri had 305.
`make_pair_batches.py --round x --pieces` showed each beside the up to three people who fit best by
name, year and shared teachers and students, with those counts: 532 pairs on 269 people (the
other 56 resemble nobody). Opus found 370 the same, 146 different, 16 unsure, and had all 52
hidden controls right, among them 26 pairs of namesakes who share teachers. The rules refused 13 of
the 370, mostly for a year 10 or 20 off; after reading the texts they went into `checked_pairs.tsv`, with four
refused in earlier rounds. Nobody came apart; 232 of the 325 are now part of
somebody on the map, 93 stay beside it. Shared teachers and students are the best sign of a piece.

**Small namesakes of well-known people (round `y`, 2027-01-01).** `make_pair_batches.py --round y
--namesakes` asks about every record with a written life and fewer than ten teachers and students that
goes by the short name of somebody with fifty or more: 458 pairs on 448 records. Opus found 329 the same, 122
different, 7 unsure, and had all 44 hidden controls right. 325 of the 448 are now part of the
well-known man. Seven were refused for a misprinted year or a woman not marked as one; after reading
the texts they went into `checked_pairs.tsv`. Ikrima, who had been two people, has 632
teachers and students now. Four mentions of one line, which two men fit equally, were let go.

**The remaining small namesakes (rounds `z` and `n`, 2027-01-01).** `namesakes()` now also takes the
heading of the entry where no life is written. Round `z` asked about 1,799 pairs: 1,184 the
same, 533 different, 82 unsure; of 178 hidden controls 177 right, 1 unsure. Round `n` (`--large`)
asked about the records with ten links or more: 108 pairs, 67 the same, 41 different, all 30 controls
right. Abu Bakr, Muʿawiya, Abu al-Darda, Abu Musa al-Ashʿari and Zayd b. al-Hubab had each been
two people. Every "same" of these rounds is applied. All answers of `n`, and of `z` those with a
risk (years, fathers or a common name), were read again: no wrong join seen.

- These answers are applied after all others, so that a small record cannot block an older join. Where
  that was not enough, 18 pairs went into `checked_pairs.tsv`.
- A man goes by more than one line of fathers: "إسحاق بن راهويه" is Ishaq b. Ibrahim. `persons.jsonl`
  keeps the other lines in `lines` (303 of them, each from three books or more, unless another man is
  called so). Without them Ibn Rahawayh lost 104 of his teachers and students.
- A kunya or nisba that one entry alone gives to a man of six books or more is kept in `once` and
  settles no name: one entry had made Sufyan al-Thawri a Saymari.

**Pairs settled by looking** are in `tools/rijal/checked_pairs.tsv`, each with its reason and no
book text. They go before every other rule: "same" joins in spite of the years (al-Baji died in
474, one book has 494), "different" keeps apart in every round. Add a line there when a
wrong join or a man in two pieces turns up.

**Facts that had come to the wrong man (2026-12-30).** Lives are read per person and point at
entries. When a later join parted two records that had counted as one at the time of reading,
the facts stayed with the first and cited the other's entry: 1,014 facts on 179 people.
Round `w` (`make_pair_batches.py --round w --lives`) asked about these pairs: 149 the same,
10 different, 3 unsure, and all 30 hidden pairs right. So nearly all were one man whom the join had
split. The rest are kept apart, and `attach_lives.py` no longer uses a life that cites
another person's entry (22 lives); `make_life_batches.py --again` packs those people for a new
reading (batch `y0001`, 16 people). Left are 8 facts on 3 people that cite an entry which
belongs to nobody; the names agree.

### Teachers and students in running text

Most books write "روى عن … روى عنه …" as prose. `read_lists.py` (8 s) cuts these
passages out of all split books and into names: 681,448 names. `resolve_lists.py` (80 s)
finds the person meant, by five rules, each tried alone on relations that Tahdhib
al-Kamal already settles:

| `how` | rule | right |
| --- | --- | --- |
| `both` | each side names the other | 97.8 % |
| `known` | fits one person already tied to him | (is the yardstick) |
| `fame` | one man of that name is far better known than the rest | 99.2 % |
| `name` | full enough name, one person fits, nobody better known nearly fits | 98.5 % |
| `usual` | a short name that means one man in 90 % or more of settled cases | 98.8 % |

A person is refused if the name gives a father, grandfather or byname he lacks, or
skips his father while another man fits directly: "أحمد بن حنبل" may skip one, "عمرو بن
دينار" is not عمرو بن عثمان بن دينار. About seven names in ten are settled (475,955);
`lists-open.tsv` has the rest by frequency.

- A kunya with a nisba ("أبو إدريس الخولاني", "أبو أيوب الأنصاري") is read as just that, and the nisba must
  fit. Before, the nisba was taken for a name, and the best known men lost most of these mentions: Abu
  Umama al-Bahili had 98 teachers and students and has 264, Abu al-Darda 67 and 246. If one man has 45
  times the relations of any other who fits, the name is his (`fame`). For such names a mutual mention (`both`) counts
  only after the usual meaning, unless the two are already known to be linked.
- If a far better-known man is out by his dates, an undated namesake does not get the name: more often a
  date or the list is read wrongly.
- Still weak: Abu Idris al-Khawlani (`siyar-v04-99`) went from 125 to 81; those names are open.

### Everything on one id

`connect_people.py` (40 s) hands relations and verdicts to these people. The site
should read these files, those of the next sections, and nothing before them:

| File | Content |
| --- | --- |
| `map-people.jsonl` | 169,334 people: name to print, kunyas, nisbas, trades, bynames, born, died, all years given, entries, ids in the sources, number of teachers, students and critics |
| `map-relations.jsonl` | 273,867 teacher → student pairs between 76,536 people, with the rule, the isnad count and every source |
| `map-verdicts.jsonl` | 44,543 pairs of critic and person, for 21,284 people (4,812 with three critics or more); each wording with the books that quote it. All 55 critics are people of the map themselves |

171 people carry `unnamed`: the cut of a book left a sentence where the name should
be ("في شعبان"). Do not show them.

A book that writes "سنة أربع عشرة" for 114 puts a man a century too early. Where he could
have met hardly any of his teachers and students, they decide the century (24 people,
`died_from: century`), or he has no year if none fits (11).

Checks: nobody became his own teacher. Where both death years are known, 0.79 % of the
relations could not have happened, 3.0 % where a year came only by joining: these
carry `dates: false`. `attach_lives.py` judges all relations once more with every year known, births
included: a teacher who died before his student was born is impossible (`false`), or
unknown (`null`) if it is only by a year or two, which is how far books differ. That makes
1,170 impossible, 132,616 possible and 140,081 unknown. 668 pairs point both ways (`mutual`): peers did hear from each other, but some
are wrong names, so treat them as open. A direction that rests on one name in one book is
dropped if the opposite stands in two books, in a chain of the isnads, or is the only one
the death years allow easily (1,364 dropped; about 50 of 55 read were wrong).

A verdict is dropped if its critic is the man himself, died before he was ten, or died 70
years or more before him (28 pairs, listed in `verdicts-dropped.tsv`): a quote about
somebody else in his entry, an entry that is not his, or another critic of the same short
name. A birth year from one book is dropped if two or more of his teachers and students,
and most of them, rule it out. A wrong man of the right time passes both checks.

`export_map.py` (15 s) makes the smaller files for the interface in `export/`: `graph.json`
with the 57,230 people of two books or more and the 83,189 relations among them that three
books state, `more.json` with the 25,347 people of one book whose life was read, `places.json`,
and 2,048 files in `detail/` with everything on a person of either list.
Run `export_sources.py` after it, since it empties the folder: `sources.json` names the 94
books behind the entry ids, from the OpenITI headers and catalogue.

### Years

A time line needs both ends of a life. 15,757 people have a birth year, 50,608 a death
year, 13,135 both. Where a year does not come from the backbone, `born_from` or `died_from`
says what it rests on:

| Source | Script | Checked against years known from elsewhere |
| --- | --- | --- |
| "ولد سنة …" in the books | `births.py` | 94 % the same year as the backbone (3,929), 94 % the same as the reader (4,788); 98 % and 99 % where two books agree |
| killed on a dated day ("قتل يوم أحد") | `battle_deaths.py` | 89 % within a year (228); 94 % and more with two books |
| the reader of the lives | `attach_lives.py` | death years 96.9 % within a year of the scripts' (13,696) |

A book that writes only "سنة سبع وستين" leaves out the century; the death year decides it
(`century`). The years of the battles are entered by hand in `battle_deaths.py`, some as a
span (اليرموك 13–15). A one-book battle death is right in about four of five cases, so show
it as probable; it is not used for بدر, where the books also name the dead of Quraysh.

### Places

`attach_places.py` (18 s, no model) gives 85,305 people their places, 500 in all.
Six kinds of evidence, each kept with its words and entry: the Siyar facts read
by the model, residence and place of death in hadith-kg, fixed wordings in the
books ("سكن بغداد", "من أهل البصرة", "مات بدمشق"), the heading (نزيل), nisbas
that name a town, and an entry in the history of a city. Relations: born, from,
lived, visited, studied, taught, judged, ruled, died, buried and a few more.

| Check | Agree |
| --- | --- |
| place of death in the books' words against the model's reading of Siyar | 96.7 % of 728 |
| the same against hadith-kg | 95.4 % of 981 |
| place of birth against Siyar | 98.9 % of 190 |
| "from" against residence in hadith-kg | 91.4 % of 2,667 |
| nisba against residence in hadith-kg | 92.7 % of 5,978 |
| `home` without hadith-kg, against its residence | 93.5 % where one place is clearly ahead, 78.7 % where not |

`home` is the one point to draw a person at. `home_kind` says what it rests on:
`stated` 27,882, `died there` 10,020, `nisba` 32,902 (a family may have left the
town long before), `book` 13,476 (he may only have come through), `passed through`
1,035. Show the last three as weaker. A region (مصر, الأندلس) is drawn at its
chief town and marked `kind: region`; towns al-Ṯurayyā lacks have coordinates
entered by hand (`kind: curated`); طرابلس and other names of two towns are placed
only if his other places decide it.

On 2026-12-25 the session that builds the map checked every place against the quotes behind
it and found 44 of 528 wrong or no place at all: "دفن في داره" (in his house) had put 128
people in the town of Dara, and Elvira stood on the Euphrates. They are corrected in
`place_aliases.json`, where rebuilds find them: better positions, a list of words that are
never placed (`not_places`), and for names that two places share the wording that counts
(`only`), and pairs of towns told apart by his other places (`twins`). Dropping a place loses less than drawing a man in the wrong land.

| File | Content |
| --- | --- |
| `map-places.jsonl` | the places: name, point, kind, region, how many people |
| `map-person-places.jsonl` | per person: home, its share of the evidence, every place with relation, tier and source |

### Lives and cards

What the scripts cannot take from prose, a model (Opus 5.6, the first batches Fable)
reads per person from up to six of the books' entries: places, offices, kin, whom he met,
events, works, madhhab, birth and death, the name he is known by, an English name, and one
sentence in Arabic and in English (`LIFE_SPEC.md`, `make_life_batches.py`). People of
Siyar already have facts, so they only got names and cards (`CARD_SPEC.md`,
`make_card_batches.py`). `validate_life.py` drops every fact whose quote is not in the
text; none had to be dropped so far. `attach_lives.py` writes `map-lives.jsonl`.

State on 2027-01-01: 61,625 people have a life, each with an English name and a card:
85,763 places, 21,990 offices, 40,112 kin, 26,149 meetings, 38,738 events, 12,805 works. Death
years are within one year of the scripts' in 96.9 % of 21,016; 4,643 people have a death year and
1,047 a birth year that only the reader found. Read are everyone in two books or more whose books
tell enough, and of the people of one book 726 of 927 batches. **Unread: 201 batches** of those
(`pending_reading.py life`). They are not poor in facts, as was thought before: 14,937 of the
23,556 people read on 2027-01-01 have three facts or more.

**On the map and beside it.** The map draws people of two books or more (57,230, of whom 36,234
have a life). Since 2027-01-01 the people of one book with a life (25,347; 42 more have no name of
their own) can be searched and opened too, but are not drawn: one book is thin ground for a link,
and two in three of them have no teacher or student recorded. People of one book without a life
are only counted. `books` leaves out the backbone (Tahdhib al-Kamal, Siyar, Taqrib, hadith-kg):
371 of the 25,347 have 0, and about 240 are in two sources or more once it is counted. The page
therefore says "too few books", not "one book".

2,097 people were read twice, mostly because joining brought two records together after the
batches were made. Their facts are pooled: a town counts once per relation (settled in Mecca
and died in Mecca are two facts), an office once per town, and a birth or death with a year goes before one
without. Up to 2026-12-28 the second of two facts about one town was dropped.

**The check of 100 lives (2026-12-28).** `audit_lives.py` drew 100 of the then 35,872 lives at random
and numbered their 992 statements; fresh readers (Opus 5.6, `AUDIT_SPEC.md`) held each one against
the text the first reader had. Then everything serious they objected to was read once more, and
16 lives they had passed (nothing new found).

| | right |
| --- | --- |
| statements that are not wrong | 991 of 992 (99.9 %; 95 % range 99.4–100) |
| statements exact in every detail | 971 of 992 (97.9 %; 96.8–98.6) |
| lives without a wrong statement | 99 of 100 (94.6–99.8) |
| lives exact in every detail | 83 of 100 |

The one error turned round who heard the Maqamat from whom (corrected). The 20 inexact ones: a role a
little too strong (5), a death with its "about" or "past" lost or a cause read into it (4), "lived" where he was only
seen (3), a meeting made of "lived in his time" or "paired as brothers" (3), wording of names, cards and one event (5). `LIFE_SPEC.md`
now names these cases; m0663–m0742 were read with them in it. 24 further lives carried a planted error (year,
town, kin, role, relation, a death left out): 23 were caught, and the 24th was planted badly, the
year still stood in the card.

What this does not show: it is a model checking a model, no scholar has looked; planted errors are
cruder than real ones; texts were cut at a length, so a fact may be missing because neither reader
saw it; and whether an entry belongs to this person at all is measured elsewhere (joins, 99.65 %).

**The same check on the one-book lives (2027-01-01).** 100 lives of the batches from m0743 on
(`audit_lives.py make --since m0743 --into audit-2027`), 1,022 statements: one wrong (a card that let a man die in
Aleppo instead of Constantinople; corrected), 14 inexact; 99.9 % not wrong (99.4–100), 99 of 100 lives without a
wrong statement. All 18 planted errors were caught. The checkers also objected to 19 statements because a death
year was not in the text. In the books ordered by year ("وفيها …") it stands in the chapter heading, which the reader was
given as `died`; looked up in the sources for four of these men, and right. The quote of such a death proves the man and the day, not the year.

The reader also noticed 304 people whose texts tell of two men, mostly an entry that
runs on into the next one. Their lives carry `mixed` with the reason, and
`review-people.tsv` lists them with the death years that disagree and 14 lives of an impossible
span (born 105, died 250, as the book has it): the first material for
the public correction tool.

The work is ordered by how many books know a person: batches m0001–m0642 hold the
people of two books or more, m0643–m1569 those of one (201 of these unread). `pending_reading.py` lists
what is left. Do not run `make_life_batches.py` again while they are partly read: the
numbers would no longer match the files.

**Years written in words** (`arabic_numbers.py`, run it for its tests). Until 2027-01-01 words were
only added up, so "ست وأربعين وخمس", 546 with the word for hundred lost, became 51. Now 248 years in
422,874 entries read differently: lost or detached hundreds, two years in one phrase ("ثلاث وأربع
وستين": 63, about), "ستين وخمسين" for 56. What can mean two things ("سبع وثلاث ومائة": 137 or 307)
gives no year. In `connect_people.py` a man who could have met none of four or more teachers has
somebody else's year, and gets the right century or none. 34 death years of people on the map or
beside it were put right, and 16 people whom a wrong year had kept in two came together.

Run order: `parse_tahdhib_kamal` → `resolve_tahdhib_links` → `split_works`, `books/*` →
`link_works` → (`link_by_company`, `link_companions`, `link_shelf`) → `resolve_names` →
`join_people` → `read_lists`, `extract_verdicts` → `resolve_lists` → `connect_people` →
`attach_places` → `attach_lives` → `corrections apply`. From `join_people` on it takes about 5 minutes.

### The three Companion dictionaries → each other

`link_companions.py` links al-Isaba, Usd al-Ghaba and al-Istiʿab, since most of
their people are in no other work: 14,844 people, 1,836 of them in all three
books and 3,156 in two. "See under …" pointers in al-Isaba are left out. Two
tests from outside the matching: Ibn al-Athir marks the entries he found in
al-Istiʿab with ب, and 96 % of the Usd entries linked to it carry the sign (51 %
of all signed entries do); going round the three books returns to the same person in
98.7 % of cases. 519 people rest on an `only` link (a short name that is unique
in both books), which is weaker: 87.6 % on the first test. The linker finds
about two thirds of the entries marked ب, so many people counted in one book are
in another under a different spelling. Do not read 14,844 as a count of
Companions: al-Isaba's classes 3 and 4 are people who were not.

### Concordance → rows

`tile_mufahras.py` cuts each page into a header strip + 4 column tiles;
the model transcribes per `MUFAHRAS_OCR_SPEC.md`; `ingest_fable_ocr.py` loads
the result into the OCR cache; `validate_concordance.py --model fable`
resolves every row against the corpus. First 15 pages: 1,006 / 1,007 rows
resolved (98.5 % strong); the previous Mistral pipeline reached 96.3 %. The
book marks Makkan/Madinan **per verse** (e.g. al-Muzzammil 20 as Madinan), so
its ك/م column is a new verse-level dataset, not noise.

Headword **vowels** are not reliable from the scan. On pages 45–47 (2026-12-24)
Opus 5.6 and Fable agreed on all 220 rows once vowel marks are ignored, but on
only 37 of 64 headwords with them: mostly marks one reader left out, once a
real conflict (أَرْضُكُمْ / أَرْضِكُم). Take a headword's vowels from the corpus
word in the row's resolved verse, never from the transcription.
`tools/extraction/compare_readers.py` runs this comparison (letters only).

`tools/lexicon/check_concordance_refs.py` (3 s for the whole book) checks that
the cited surah and ayah hold the row's words. All 784 pages are read (two hold
no rows: a title page and a blank): 52,144 rows, of which 99.6 % cite a verse
that holds their words (Fable 14,924 / 14,990, Opus 37,018 / 37,154). The 202
others are in `concordance-ref-issues.jsonl`, 136 with a likely verse. Some are
false alarms (a row quoting two or three short verses), and the four looked up
on the page were printed that way (50 without its zero, يوسف 62 for 12, 129 for
119, 243 for 143): the reading was faithful, the book wrong. Keep both, the
number as printed and the corrected one.

Nothing seems to have been skipped, by two checks that do not depend on each
other:

- `check_concordance_counts.py`: the book prints a count, "(18)", under each
  headword cited more than once. 5,177 of 5,190 such lists have exactly that
  many rows. The other 13 are mostly combined rows (the سورة الرحمن refrain is
  one row for 31 verses), lists split under two spellings, or counts the book
  has wrong (بعض says 57 for 85 rows, أنفق 3 for 2; both seen on the page).
  عليم (139 of 140) and ربنا (110 of 111) are one row short and not explained;
  the corpus check finds no verse missing for either.
- `check_concordance_complete.py`: 44,323 of the corpus's 44,431 root-in-verse
  pairs are found (99.8 %). Of the 108 missing, 60 sit at a verse suggested for
  a wrong printed number and 30 are the refrain. The rest are mostly verses the
  book itself leaves out: يهتدون lists 16:15 where it means 16:16, and القرى
  omits 7:101, each with a printed count that matches its rows.

**Second look (2027-01-01).** `second_look_concordance.py` gave fresh readers the 355 rows that did not fit (wrong
citation or no matching word) and 71 sound ones, without the first reading's numbers. All 71 came back the
same, and 347 of the 355: the print really says so. Of the other eight, three were misread the first time
(now 9:62, 11:96, 33:37), three are worn digits, one is read 40 or 4, and one question fitted two rows. Rows without a word
were mostly a gap in the matching, where a page's heading does not name the root.

`tools/lexicon/build_concordance.py` (13 s, no model) puts the concordance in its
final form, three files in `.lexicon-cache/`:

- `concordance-final.jsonl`: each row tied to the word of the Quran it cites. 97.0 %
  match by letters, 2.0 % by consonants, 0.6 % by root only, 0.3 % by nearest spelling (`near`); 72 rows (0.1 %) find no
  word. 93 wrong citations are corrected because only one verse holds their words; 106
  stay doubtful. `seen_twice`: a second reader saw the same print.
- `concordance-headwords.jsonl`: 12,133 headwords with the vowels of the corpus words
  they stand for, and the case endings met. All rows agree for 11,556, most for 365;
  177 are split (often the book prints one heading for several endings) and 35 have no
  vowels.
- `concordance-places.json`: one ك/م mark for 6,219 of the 6,236 verses. 47 have a mark
  against the majority. Two were ties, settled by the verses beside them (99:3 م,
  107:2 ك). The exceptions inside a surah fall in runs (8:30–36 Makkan, 17:73–80 and
  18:83–101 Madinan), which speaks for the marks. The book itself changes its mind on
  22:52–55: no mark up to page 187, م from page 223 (seen on the scans of pages 61 and
  395); they are kept as م with `unmarked`.

### Jabal → entries

**Read twice (2027-01-01, `compare_jabal_editions.py`).** Scan volumes 1–2 against the born-digital vol. 1: of 925
entries 809 have the same core meaning to the letter, 67 nearly or with more of the sentence, 43 differ. Most of
these the author reworded between the editions; four are roots on pages missing from the scan (after pages 844 and 865).
Volumes 3–4, which exist only as a scan, were read a second time without sight of the first
(`--late`): in 1,001 entries the two readings part in the words of seven core meanings, in 391 one only copies further into the
examples. Three slips of the first reading are corrected. Results: `jabal/editions.jsonl`, `jabalscan/readings.jsonl`.

`render_pages.py` renders pages; the model reads them per
`JABAL_READING_SPEC.md` (with the scan addendum for vols 3–4, checked against
the PDF's own bookmark list). `check_jabal_reading.py` confirms the words of
each vol. 1 reading occur in that page's text layer. Vol. 1 is read (Opus 5.6,
2026-12-24): 947 entries, all 919 text-layer headings found except (إنارة),
which is a side note, not a root. 95.9 % of words are confirmed, which is a
minimum: the text layer loses some ligatures (524 of 597 words with شر are
absent from it), so a miss is usually the PDF's gap. Ten entries longer than
their page group were cut off (`continues: true`); they were re-read whole into
`long-pNNNN.jsonl`, and `load_entries()` in the checker puts those in their place. Nine have
no core meaning (تسع, تين, جبت, أحد, حلقم, دنر, زمهرير, سردق, سندس), not yet reviewed.
Of the verses cited, about 97 % hold the entry's root; ten do not exist (e.g.
فصلت 81). Four of those ten were looked up on the page and all four are the
book's own misprints. Vols 3–4 (scan, ص → هـ) are done: 1,001 entries, 966 / 967 bookmarked roots
found on their page — the one miss is a typo in the PDF bookmark (نقف for the
page's نفف). Three entries have no محوري meaning by design (ياقوت, قسطاس,
هو/هي).

### Weekly extraction window

The model work runs only in the night before the weekly usage limits reset
(Thursday midnight → Friday ~09:30; limits reset Friday 10:00), so it spends
leftover limits and never next week's. Each window:

1. `python -X utf8 tools/extraction/pending_jobs.py` lists the jobs with no
   output yet (done = its output file exists, one line per input for Siyar).
2. `tools/extraction/weekly-extraction.workflow.js` runs them with that JSON
   as `args`. Since 2026-12-25: Opus only, a few agents at a time (about ten in
   all), so that a limit reached in the middle costs one batch and not the night. Every output records its model
   (`_reader` in JSONL, `reader:` in concordance pages), so Opus readings can
   be checked against Fable's on the same validators.
3. Stop before 10:00, then run the validators above.

A file `.rijal-sources/derived/life/STOP` makes the workflows start nothing new and finish what is being
read. 64 agents at once (four workflows of 16) worked on 2027-01-01 until the weekly limit was reached; no
finished batch was lost.

Always name the model in `args.models`: an agent launched without one gets the
user's default subagent model (Sonnet), whatever the session runs on.

State on 2026-12-24: **Siyar complete**, 5,943 / 5,943 biographies and 74,246
facts, each with a quote found in its biography (batches 1–171 Fable, 172–242
Opus 5.6, tagged `_reader`). The quote check proves the words are there, not
that the fact reads them correctly; parsed years match their quotes in nearly
all cases, and eight random biographies read against their full text held no
wrong fact (one "ناهز السبعين" stored as exactly 70). Eleven entries in vol. 16
contain a second printing of someone else's biography ("مكرر"); each of those
people has a full entry of their own, so nobody is missing.

State on 2026-12-25: **everything is read.** The concordance (784 pages) and the
ten long Jabal entries were finished that day, and `pending_jobs.py --summary`
shows 0 in every category. The weekly window is only needed again for new model
work, such as the free-prose works in §5.

## 3. Trust model

Every datum shown on the site carries its tier and its citation.

| Tier | Meaning | Examples |
| --- | --- | --- |
| **S — sourced** | stated in a named edition; verbatim quote and volume/page held and machine-verified | Siyar facts that passed `validate_extraction.py` |
| **A — dataset** | taken from a curated structured dataset, attributed | hadith-kg grades/dates, isnad edges (weight = chains), gazetteer coordinates |
| **B — inferred** | produced by matching or by the model's knowledge, not by a quote | `full` name expansions; links between a Siyar person and a hadith-kg narrator (scored by name similarity, death-year proximity, shared teachers/students); region-level place points |
| **C — proposed** | a public correction not yet reviewed | see §4 |

Conflicts are shown, not resolved silently: if Siyar says d. 36 and hadith-kg
says d. 35, both appear with their sources. `hedged` facts (`قيل`) are labelled
as reported opinions.

## 4. Public corrections

Anyone signed in can propose a correction; nobody can write to the data. Built on 2026-12-29
for the people of the map. Two things keep it closed:

- `lib/corrections/access.ts`: the routes answer 404 and the page shows "not found" (with
  status 200, because the loading screen is sent first) whenever `VERCEL_ENV` is
  `production`, whatever else is set. Other builds need `CORRECTIONS_ENABLED=1`.
- `correction_settings.open` in the database, `false` until someone changes it. Only
  maintainers can submit while it is closed, which lets them try the tool.

Migration 008 was run on the live project on 2026-12-29. Do not use `supabase db push` there:
the project is shared, its migration history belongs to another app, and that app has its own 0008.
Run one file at a time, `supabase db query --linked -f <file>`, wrapped in `BEGIN; … COMMIT;`,
after a trial that rolls back. The history table does not list our files.

**From a fact to the map**

1. The pencil beside a fact (`components/corrections/SuggestCorrection.tsx`) or a link
   (`correctionHref`) opens the form with the person, field, value and source filled in.
   To change or add a value one must quote a book. To remove one, or to say that a record
   mixes two people, an argument is enough, since "he was not his teacher" is seldom written.
2. The proposal becomes a row of `correction_proposals`. Facts have no id of their own, so it
   points at person + field + a hash of value and entry (`factId.ts`), which survives a rebuild.
   A person's id may change when records are joined; old ids resolve through `entries` and `also`.
3. `corrections.py check` looks the quote up in the 94 books. This runs locally: the
   books are not on the server. It says where the quote stands, and whether that is an entry of
   this very person, because a short quote ("مات سنة مائة") is in hundreds of lives. In a trial
   it found all of 138 real quotes from eight books and none of 28 with an invented word.
4. A maintainer accepts or rejects. Rejecting needs a reason, which the author sees, and so
   does accepting what the check did not confirm. A decision can be taken back.
5. `corrections.py release` writes everything accepted to `corrections.jsonl` and puts it on the
   map files. The person then carries `corrected`: value before and after, source, quote,
   proposal id. What could not be applied is listed in `corrections-open.tsv`.

After a rebuild run `corrections.py apply` after `attach_lives` and before `export_map`.
To take back a released correction, reopen it, rebuild from `connect_people` on, and release again.

**Who may do what** is decided in the database (`supabase/migrations/008_corrections.sql`),
because the browser can reach it past our routes:

| | |
| --- | --- |
| user | inserts own proposals, reads own, withdraws open ones; 30 a day, 100 open |
| trusted reviewer (trust 0.60) | also sees the open proposals of others and votes; votes only sort the queue |
| maintainer | also decides; sees votes and trust, never who the author is |

Trust is computed when asked and stored nowhere. It is the mean of a Beta distribution that starts
at 1 to 4, so 0.20; one acceptance makes 0.33, five without a rejection 0.60. A vote that the
decision bore out counts half. What someone decided on his own proposal never counts.
Maintainers may decide their own proposals; the log marks these. The log (`correction_decisions`)
only grows, for the service role too.

**Splitting** moves the named entries and everything that cites them (life facts, places,
relations, verdicts) to a new person. The entry the record is named after stays. It does not help
where one single entry tells of two men, which is so in many of the 291 cases: there only the
wrong facts can be removed.

`corrections.py seed --write` loads the 532 doubtful cases of `review-people.tsv` (291 mixed
records, 241 disputed years) as a separate list for maintainers.

**Before it opens:** the licences; the migration, with the first maintainer entered by hand
(`INSERT INTO correction_maintainers …`); BotID on the submit route; the pencil on the map; more
fields by adding rows to `correction_targets` and a case in `validate.ts` and `corrections.py`.

Tests: `lib/corrections/database.test.ts` and `app/api/corrections/routes.test.ts` run the
migration in an in-memory Postgres (PGlite) with Supabase's default grants;
`tools/rijal/test_corrections.py`; `tests/e2e/corrections.spec.ts`.

## 5. Open items

- Concordance: 106 doubtful citations, 72 rows without a word, 35 headwords without
  vowels.
- Joining people: those in `persons-open.tsv`, and men listed
  twice in one book.
- Relations: about one name in three of the running text is still open
  (`lists-open.tsv`), and 669 pairs point both ways.
- A backbone for the later scholars of Tarikh al-Islam who are in neither
  Tahdhib al-Kamal nor Siyar. The Companions now have theirs (`companions.jsonl`);
  the third of ب entries still unlinked needs spelling variants.
- Lives still unread: 201 batches of people of one book, for the weekly window.
- About 790 pairs in `persons-open.tsv` have never been judged; the new birth and death years will raise
  more. Next round: a new letter, for example
  `make_pair_batches.py --round o` (add it to the patterns in `score_pairs.py` and `pending_reading.py`).
- Jabal coverage: ب–ش come from the born-digital vol. 1 (2019, بوب → شهق),
  ص–هـ and أوي from scan vols 3–4. All four scan volumes were read a second time on 2027-01-01, see §2.
- Source quirks seen so far: one empty entry header in Siyar vol. 1
  (`siyar-v01-70`), stray `</span>` markup in a few OpenITI entries, entries
  ending with a stub that introduces the next one (the extraction spec handles it).
