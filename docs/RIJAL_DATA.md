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
| OpenITI, further reviewed texts (downloaded, not yet processed) | Tahdhib al-Kamal (11.5k entries, exhaustive teacher/student lists), Taqrib al-Tahdhib (12k formulaic one-liners), al-Isaba / Usd al-Ghaba / al-Istiʿab (Companions), Tabaqat Ibn Saʿd, Tarikh Baghdad, Tarikh Dimashq, al-Jarh wa-l-Taʿdil, al-Tarikh al-Kabir, Wafayat al-Aʿyan, Tadhkirat al-Huffaz, Tarikh al-Islam | digital text | OpenITI CC BY-NC-SA 4.0 |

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
the cited surah and ayah hold the row's words. On 572 pages (2026-12-24): 38,161
rows, 38,023 right (99.6 %). The 138 others are in
`concordance-ref-issues.jsonl`, 96 with a likely verse; a wrong number can be a
misread digit or a misprint in the book, so look at the page before correcting.
40 verses carry both ك and م across their rows (51 minority marks): settle those
too before publishing the verse-level Makki/Madani set.

### Jabal → entries

`render_pages.py` renders pages; the model reads them per
`JABAL_READING_SPEC.md` (with the scan addendum for vols 3–4, checked against
the PDF's own bookmark list). `check_jabal_reading.py` confirms the words of
each vol. 1 reading occur in that page's text layer. Vol. 1 is read (Opus 5.6,
2026-12-24): 947 entries, all 919 text-layer headings found except (إنارة),
which is a side note, not a root. 95.9 % of words are confirmed, which is a
minimum: the text layer loses some ligatures (524 of 597 words with شر are
absent from it), so a miss is usually the PDF's gap. Ten entries longer than
their page group are cut off (`continues: true`); `pending_jobs.py` lists them
to be re-read whole into `long-pNNNN.jsonl`, which then replaces them. Nine have
no core meaning (تسع, تين, جبت, أحد, حلقم, دنر, زمهرير, سردق, سندس), not yet reviewed.
Vols 3–4 (scan, ص → هـ) are done: 1,001 entries, 966 / 967 bookmarked roots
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
all cases. Jabal vols 1, 3 and 4 read, ten long entries to redo. Concordance
572 / 784 pages; 212 left when the weekly limit ran out at about 23:30.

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

- Finish the extraction in the weekly windows: 212 concordance pages and ten
  long Jabal entries (`pending_jobs.py --summary` has the count).
- Entity resolution, next step: resolve the teacher/student *names* inside
  Siyar facts to people (Siyar ↔ hadith-kg ↔ Taqrib links exist, see above).
- Process the other OpenITI rijal works (Tahdhib al-Kamal for who-heard-whom,
  al-Isaba for Companions).
- Jabal coverage: ب–ش come from the born-digital vol. 1 (2019, بوب → شهق),
  ص–هـ and أوي from scan vols 3–4. Scan vols 1–2 (also ب–ش) are optional: read
  them only to cross-check vol. 1, keeping entries where the editions agree.
- Source quirks seen so far: one empty entry header in Siyar vol. 1
  (`siyar-v01-70`), stray `</span>` markup in a few OpenITI entries, entries
  ending with a stub that introduces the next one (the extraction spec handles it).
