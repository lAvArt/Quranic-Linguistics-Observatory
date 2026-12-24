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
**`both`** only when each side names the other. 68,635 relations: 33,554 `both`
(tier S), 35,081 `one_sided` (one person fits, no mirror listing: tier B). About
16 % of listed names stay ambiguous and 20 % fit nobody in the book (mostly
people with no entry in it). Two checks the matching never sees:

| | teacher 2+ layers later than student | pair also in hadith-kg's isnads |
| --- | --- | --- |
| `both`, with Six Books sigla | 0.7 % | 94 % |
| `both` | 0.9 % | 79 % |
| `one_sided` | 2.7 % | 55 % |
| random pairs | 21.5 % | 4 % |

(A relation without sigla is not in the Six Books, so its absence from the
isnads says little.) 7,367 entries link to Taqrib, which abridges this book in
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

`link_works.py` links them to a backbone of 13,353 people (Tahdhib al-Kamal +
Siyar). Names alone were tested first against death years held back from the
matching: long, specific names (score 8+) agree in 96 %, middling ones 65 %,
short ones 33 %. So every link carries a grade: 9,460 `dated` (years agree
too), 4,760 `name` (score 8+), 15,979 `weak` (short name, no year to compare:
tier C, a proposal for review, **not** to be shown as fact). A year that agrees
only with a decade is softer evidence than an exact one. 26 `dated` and `name`
links read by eye (2026-12-25) were all right.

### The three Companion dictionaries → each other

`link_companions.py` links al-Isaba, Usd al-Ghaba and al-Istiʿab, since most of
their people are in no other work: 14,973 people, 1,785 of them in all three
books and 3,131 in two. "See under …" pointers in al-Isaba are left out. Two
tests from outside the matching: Ibn al-Athir marks the entries he found in
al-Istiʿab with ب, and 96 % of the Usd entries linked to it carry the sign (51 %
of all signed entries do); going round the three books returns to the same person in
98.7 % of cases. 506 people rest on an `only` link (a short name that is unique
in both books), which is weaker: 87.5 % on the first test. The linker finds
about two thirds of the entries marked ب, so many people counted in one book are
in another under a different spelling. Do not read 14,973 as a count of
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

59 verses carry both ك and م across their rows (73 minority marks): settle those
before publishing the verse-level Makki/Madani set.

### Jabal → entries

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
   as `args`: Fable first; once Fable is spent it moves to Opus, and when
   Opus is spent the rest wait for next week. Every output records its model
   (`_reader` in JSONL, `reader:` in concordance pages), so Opus readings can
   be checked against Fable's on the same validators.
3. Stop before 10:00, then run the validators above.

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

## 4. Public validation & corrections (design)

Goal: anyone can flag an error; nobody can write to the canonical data.

- **Proposals table, separate from canonical data.** A correction is a row:
  target fact id, proposed change, and a citation (source, volume, page, quote).
  Row-level security allows insert/read of one's own proposals only; canonical
  tables have no public write path at all. (Shared Supabase project: every auth
  flow must pass an explicit `redirectTo`.)
- **Automatic check first.** If the cited source is one we hold (Siyar, the
  OpenITI texts), the quote is verified with the same folded match as
  `validate_extraction.py`; a proposal whose quote is not in the source is
  marked so before any human sees it.
- **Reviewer trust score.** Per user, from the history of their proposals and
  reviews (accepted vs rejected, Beta-prior so new users start low and one
  lucky acceptance doesn't make anyone trusted). Votes are weighted by score.
- **Promotion rule.** A proposal becomes canonical only after a maintainer
  approves it, or when trusted reviewers' weighted agreement passes a
  threshold *and* the automatic check passed. Promotion is a new versioned
  release of the data, with the proposal id in its changelog.
- **Full audit trail.** Nothing is overwritten: every canonical value keeps its
  history (source, tier, the proposal that changed it, who approved it).
- **Abuse limits.** Rate limits per account, no anonymous submissions, and
  BotID on the submit endpoint.

## 5. Open items

- Concordance: take headword vowels from the corpus, and settle the 59 verses
  marked both ك and م.
- Resolve the teacher/student *names* in Siyar, Tarikh al-Islam (85,271) and
  al-Jarh wa-l-Taʿdil (48,057) to people, as done for Tahdhib al-Kamal.
- A backbone for the later scholars of Tarikh al-Islam who are in neither
  Tahdhib al-Kamal nor Siyar. The Companions now have theirs (`companions.jsonl`);
  the third of ب entries still unlinked needs spelling variants.
- Works in free prose (Tarikh Baghdad, Tarikh Dimashq, Tabaqat Ibn Saʿd): only
  names, pages and years are parsed. Relations and places need a model, in the
  weekly windows.
- Jabal coverage: ب–ش come from the born-digital vol. 1 (2019, بوب → شهق),
  ص–هـ and أوي from scan vols 3–4. Scan vols 1–2 (also ب–ش) are optional: read
  them only to cross-check vol. 1, keeping entries where the editions agree.
- Source quirks seen so far: one empty entry header in Siyar vol. 1
  (`siyar-v01-70`), stray `</span>` markup in a few OpenITI entries, entries
  ending with a stub that introduces the next one (the extraction spec handles it).
