# Reading Jabal's `المعجم الاشتقاقي المؤصل` into structured entries (for the reading model)

You get rendered page images (born-digital, clean) of Muhammad Hasan Jabal's
etymological dictionary of Quranic vocabulary. Layout per page: two columns,
**right column first**, footnotes below a short rule at the bottom of each
column, a running head at the top (book title), a bāb letter tab on the outer
margin, the folio number at the bottom centre.

## An entry

- Starts with a pink header bar: `• (برح):` — one root, or several
  (`(أوب - أيب):`).
- Then usually an epigraph verse in ﴿…﴾ with its reference `[الكهف:60]`.
- Then a bold quotation from the classical lexicons in «…».
- Then `❁ المعنى المحوري:` — the core meaning (the most important field).
- Sometimes `معنى الفصل المعجمي` (meaning of the bilateral core) and
  `معنى الحرف` statements, usually at the end of a group of roots.
- Then running discussion deriving each word's sense from the core meaning,
  citing verses `﴿…﴾ [سورة:آية]`.

An entry continues across columns and pages until the next header.

## Your job

For the pages you are given, output **every entry whose header is printed on
those pages**, in order. If the last entry continues onto the following page(s)
you were also given as "continuation pages", finish it from them; do not emit
entries whose header is on a continuation page. If an entry was already running
at the top of your first page (its header is on an earlier page), skip that
leading text.

## Output: JSONL, one object per entry

```json
{
  "header": "(برح):",
  "roots": ["برح"],
  "page": 86,
  "epigraph": {"text": "لا أبرح حتى أبلغ مجمع البحرين أو أمضي حقبا", "ref": "الكهف:60"},
  "lexicon_quote": "البوارح من الرياح: الشدائد التي تحمل التراب في شدة الهبوات …",
  "core_meaning": "زوال الشيء من مقره باتساع مع جفاف، أو شدة: …",
  "fasl_meaning": null,
  "harf_meanings": [],
  "derivatives": [
    {"word": "بَرِح", "pattern": "كتعب", "gloss": "زال عنه",
     "quran": ["الكهف:60", "يوسف:80"], "note": null}
  ],
  "quran_refs": ["الكهف:60", "يوسف:80", "طه:91"],
  "cross_roots": [],
  "footnotes": [],
  "continues": false
}
```

Rules:
- `page` = the image's page number (from the file name `pNNNN`), not the
  printed folio (which is one less).
- **The core meaning is printed in grey**: `core_meaning` is exactly the grey
  run after `المعنى المحوري:` — stop where the grey stops.
- `fasl_meaning`, `harf_meanings[]`: plain strings, verbatim, only when the book
  labels them (`معنى الفصل المعجمي`, `معنى الحرف`/`الحرف … يعبر عن`).
- `lexicon_quote`: the bold «…» quotation(s); if there are several, join them
  with ` … `. If there is no «…» quotation, use `null`.
- `cross_roots`: only Jabal's own pointers to other entries of this dictionary,
  not citations of other lexicons (المقاييس، اللسان …).
- `derivatives[].note`: Jabal's parenthetical tying the word back to the core
  meaning, if any.
- Verse ranges stay as printed: `"الواقعة:17-18"`.
- **Verbatim Arabic**: copy the book's words exactly, with the vowel marks that
  are printed (keep them in `word`; in long text fields you may drop vowel
  marks). Never paraphrase `core_meaning`, `fasl_meaning`, `gloss` — copy them.
  `core_meaning` = the full statement after `المعنى المحوري:` up to the end of
  its sentence(s) defining the meaning (usually ends before `ومنه` or the first
  illustration `كـ…`; include the illustrative tail only if it is part of the
  same sentence).
- `quran` / `quran_refs`: `"سورة:آية"` exactly as printed in the brackets,
  Western digits. Do not transcribe the verse text itself except in `epigraph`.
- `derivatives`: each word form the entry discusses with its sense. `pattern`
  is the weight Jabal gives in parentheses `(كتعب)`, `(فعال بمعنى مفعول)` or null.
- `cross_roots`: other roots the entry explicitly points to (`ينظر (برج)`,
  `وقد سبق في (…)`).
- `footnotes`: footnote text belonging to this entry (strip the number).
- `continues: true` only if the entry runs past the last page you were given.
- Empty lists `[]`, unknown scalars `null`. No commentary, no markdown fences.
- If a header covers several roots, list them all in `roots` and output one
  object for the whole entry.

## Addendum: the 4-volume image scan (`jabalscan`, volumes 3–4)

Same book, earlier edition, scanned. Everything above applies, except:

- **Single column** per page; no grey text. The header is `• (فقد):` in bold.
- The core meaning is labelled `□ المعنى المحوري:` (a hollow square). It runs
  to the end of the defining statement — normally before `ومنه`, before the
  first illustration introduced by `كـ…`/`:`, or before the first verse.
- `page` = the scan page number from the image file name (`p1700.png` → 1700),
  not the printed folio.
- **Checklist**: `.lexicon-cache\jabalscan\bookmarks.tsv` lists every root
  header with its scan page (the publisher's own PDF bookmarks). Every bookmark
  whose page is within your pages must appear in your output, in that order,
  with `header` matching the bookmark text. If a bookmarked root is genuinely
  not on the page, still emit it with `"missing": true` and nothing else filled,
  so the gap is visible.
