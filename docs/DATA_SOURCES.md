# Data Sources

This project combines canonical linguistic data, runtime verse APIs, and normalized PostgreSQL derivatives.

## Primary Linguistic Source

### Quranic Arabic Corpus

- Provider: University of Leeds
- Website: <https://corpus.quran.com/>
- Repository: <https://github.com/kaisdukes/quranic-corpus>
- Usage: morphology, roots, lemmas, and part-of-speech data
- Bundled file: `public/data/quranic-corpus-morphology-0.4.txt`
- Retrieval date for bundled file: 2026-02-06
- License note from source header: verbatim redistribution is allowed, modifications are not

### Quran text (Tanzil)

- Provider: Tanzil project, Uthmani text 1.0.2, website <http://tanzil.info>
- It reaches this project inside the morphology file above, which spells each word
  segment by segment in Buckwalter transliteration.
- License: Creative Commons BY-ND 3.0. The text may not be changed, so the build
  keeps every mark and stops on a character it cannot map.
- The source has no pause marks, and shadda comes before the vowel, as in the file.

## Corpus file

`npm run data:corpus` (`scripts/build-corpus.ts`) turns the morphology file into
`public/data/corpus.<hash>.json` and writes its name to `lib/corpus/corpusAsset.ts`.
Charts, search and the two routes under `app/api/corpus/` all read this one file, so
word numbers and text always agree. No database is involved. Commit both outputs. The
build refuses to write unless word, ayah and surah totals are exact and every root count
equals `root-stats.json`, so rebuild `root-stats.json` first when the source changes.

Part of speech: each word keeps the raw tag of its content segment (`CorpusToken.tag`).
`QAC_TAG_POS` in `lib/corpus/posLabel.ts` maps it to one of five classes, following
<https://corpus.quran.com/documentation/tagset.jsp>. Show it through `posTagKey()`.

The copyright notices of both sources are inside the file, under `source.notice`.

## Runtime Text Source

### Quran.com API

- API docs: <https://api-docs.quran.com/>
- Usage in repo: single verses with word translations, on request, through `lib/api/quranApi.ts`
- Role: runtime display and enrichment source, not the internal UI contract

## Canonical Quran Text for Checking Quotations

### Tanzil

- Website: <https://tanzil.net/>
- Usage: quotations of the Quran found in books are compared with it word by word, and
  printed references with the verse the words stand in (`tools/lexicon/quran_canonical.py`)
- Editions: Simple (Ḥafṣ, modern spelling) for the comparison, Uthmani to accept a word
  spelled as in the mushaf
- Where: `.lexicon-cache/tanzil/`, fetched with `--fetch`; not committed and not shipped
- Terms: the text may not be changed, and an app that shows it must name Tanzil and link to it

## Lexical Books (local work only)

### al-ʿAskarī, al-Furūq al-lughawiyya (ed. Salīm, Dār al-ʿIlm wa-l-Thaqāfa)

- What: differences between near-synonyms; the author's preface and first chapter (pp. 21-28,
  `front.jsonl`) and pp. 29-314 read from the scan into entries with
  each term, its root, its sense and every Quran quotation
- How: `tools/lexicon/FURUQ_READING_SPEC.md` (reading), `check_furuq_reading.py` (against two
  OpenITI copies the reader never saw, and the canonical text), `second_look_furuq.py` (blind
  second look wherever the copies disagree with the reading), `build_furuq.py` (one file)
- Not read: the modern editor's introduction (pp. 1-20) and the index (from p. 315)
- Vowel marks inside Quran quotations are not evidence of the print: they are too faint in
  the scan to be read everywhere
- Not published: the edition's rights and the OpenITI licence (CC BY-NC-SA 4.0) are open, so
  no text of the book is in this repository or on the site

## Storage and Derivatives

Normalized corpus data is stored in Supabase/PostgreSQL and provisioned through `supabase/migrations/`.

The database currently contains:

- normalized token and ayah tables
- root embeddings for semantic search
- materialized collocation and cross-reference views
- user-state tables for tracked roots and quiz attempts

Derived analytics include:

- full-text search vectors
- trigram similarity indexes
- vector semantic search
- PMI-based collocation scores

### Precomputed files under `public/data/`

Built from the bundled QAC morphology file by scripts in `scripts/`, committed, and
read at build time. They are derived straight from the morphology source, so they do
**not** inherit the word-alignment drift that affects database-backed views.

| File | Built by | Used by |
| --- | --- | --- |
| `corpus.<hash>.json` | `npm run data:corpus` | Charts, search, `/api/corpus/*` |
| `parts.<hash>.json` | `npm run data:parts` | Search by word parts ([SEARCH.md](SEARCH.md)) |
| `topics.<hash>.json` | `npm run data:topics` | Search by meaning; AI-written topics, not from the morphology ([SEARCH.md](SEARCH.md)) |
| `root-stats.json` | `npm run data:roots` | Landing page search and "today's root" |
| `root-frequency.json` | `npm run data:root-dist` | `/frequency` — tiers, leaderboard, coverage, charts |
| `name-stats.json` | `npm run data:names` | Proper-noun search |
| `form-index.json` | `npm run data:forms` | Surface-form lookup |
| `lemma-form-stats.json` | `npm run data:lemma-form` | Root → word → form drill-down |

`npm run data:root-dist` also regenerates `docs/ROOT-GLOSS-GAPS.md`, the worklist of
roots still missing an English gloss. Do not hand-edit either output.

## Search and AI-Assisted Helpers

Some product utilities may use model-backed helpers such as semantic search or image-assisted root extraction. These are convenience layers over canonical corpus data, not new source-of-truth content.

## Source Handling Policy

- Normalize upstream data into internal schema before UI consumption.
- Do not bind frontend components directly to upstream payload shapes.
- Preserve attribution in repository docs and product surfaces where source-derived data is rendered.
- Treat model-generated assistance as non-canonical unless backed by source data.

## Licensing and Redistribution

- Verify source terms before redistributing raw upstream payloads.
- Prefer shipping adapters, normalized schema code, and migration logic over repackaged raw exports.
- Include attribution and license context anywhere a raw source file is bundled.

## Citation Standard

Every source-backed feature should preserve:

- source name
- source URL
- version or retrieval date
- transformation notes when normalization or derivation occurs
