# Search

The search page answers in the browser. It downloads three files made from the
sources, and only when they are needed:

| File in `public/data` | What it holds | Built by | Downloaded |
| --- | --- | --- | --- |
| `corpus.<hash>.json` | every word: text, root, dictionary form, word class | `npm run data:corpus` | with the search box |
| `parts.<hash>.json` | every part of every word: prefixes, endings, pronouns, verb form, tense, case | `npm run data:parts` | for a search by word parts |
| `topics.<hash>.json` | what each ayah is about and the sense of each root, Arabic and English | `npm run data:topics` | for a search by meaning, or when the words find nothing |

The first two come from the Quranic Arabic Corpus morphology 0.4 by Kais Dukes
(corpus.quran.com) and the Tanzil text. The builders check their counts against the
source and stop if they differ.

## Ways to search

`All`, `Word`, `Root`, `Name`, `Meaning`, `Phrase`, `Letter` and `Word parts`. The code
is in `lib/search/engine` (words, letters), `lib/search/parts` and `lib/search/topics`.
A search is its address (`lib/search/engine/url.ts`), so it can be shared.

"All" tries the words first. It answers with topics only when the words find nothing,
only part of what was typed, or only a different spelling.

## Topics

- Written by Claude from the verses, by the rules in `tools/topics/SPEC.md`, then checked
  by `tools/topics/check.py`. Every page that shows them says they are AI-assisted.
- The source is `data/topics/*.tsv`, one line for each ayah: reference, topics in English,
  topics in Arabic, other search words in English, other search words in Arabic. The senses
  of the roots are in `data/root-senses.tsv`. To correct one, edit its line and run
  `npm run data:topics`.
- `tools/topics/REVIEW.md` lists the disputed words, with the sense that was chosen.
- To review a passage on the site: choose `Meaning` and type its verses, like `2:1-20`.
- `npx tsx scripts/eval-topics.ts` asks the questions in `tools/topics/questions.tsv` and
  counts how often a right verse is in the first ten.
- Quran.com's word meanings may not be stored or indexed, so they are no part of this.

## The same index in the database

Migration `009_search_index.sql` adds the parts, topics and root senses to Supabase.
`npm run db:search-index` compares the database with the files and writes nothing;
with `-- --apply` it writes what differs. It deletes nothing, and keeps rows that a
person has marked as reviewed. The site does not need the database to search.

State of the live project (2026-12-31): migration 009 is applied, and `corpus_parts`,
`ayah_topics` and `root_senses` are filled (`--only=corpus_parts,ayah_topics,root_senses`).
`corpus_tokens` still has its old rows: `text` holds page-font codes, and the new columns
`tag` and `part_codes` are empty, so `search_corpus_parts` finds nothing until
`--only=corpus_tokens --apply` is run. That overwrites 77,429 rows.
How to run a migration there: `docs/RIJAL_DATA.md`, "Migration 008".
