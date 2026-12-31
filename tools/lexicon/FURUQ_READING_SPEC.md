# Reading al-ʿAskarī's `الفروق اللغوية` into structured entries (for the reading model)

You get page images of Abū Hilāl al-ʿAskarī's book on the differences between
near-synonyms (ed. Muḥammad Ibrāhīm Salīm, Dār al-ʿIlm wa-l-Thaqāfa, Cairo).
Image scan, single column. The printed page number at the bottom equals the
number in the file name (`p0098.png` → 98). Footnotes stand below a short rule,
in smaller type; their numbers appear in the text as `(١)`.

## An entry

Starts with **الفرق بين X وY :** in bold at the start of a paragraph, and runs
until the next such heading, chapter title (الباب …) or linking line
(`ومما يجري مع ذلك`, `ومن قبيل القول …`). It may have several paragraphs and may
run on to the next page. Sometimes the book compares three or more words, two
phrases (`قولنا … وقولنا …`), or writes `والفرق بين`.

A line that starts with a star and has no text of its own is a linking line, not an
entry, even when it says الفرق بين (`* الفرق بين ما يخالف ذلك :`).

Now and then a linking line goes on to state a difference itself, without a heading
(`ومما يجري مع هذا التنافي والتضاد ، والفرق بينهما أن …`). That is an entry too: add
`"unheaded": true`, take as `heading` the printed words that name the terms
(`التنافي والتضاد ، والفرق بينهما`), and as `text` what follows them.

## Your job

Output **every entry whose heading is printed on your pages**, in the order of
the book. Pages named as *continuation* are only for finishing the last entry:
do not output entries that begin there. Text at the top of a page that belongs
to an entry begun on an earlier page you were not given: skip it.

## Output: JSONL, one object per entry

```json
{
  "page": 31,
  "page_end": 31,
  "heading": "الفرق بين الوصف والصفة",
  "text": "أن الوَصف مصدر ، والصفة فِعْلَة. …",
  "terms": [
    {"word": "الوصف", "root": "وصف", "sense": "اسم جنس يقع على كثيره وقليله", "said_by": null, "earlier": false},
    {"word": "الصفة", "root": "وصف", "sense": "ضرب من الوصف", "said_by": null, "earlier": false}
  ],
  "difference": ["فهي أخص من الوَصف ، لأن الوصف اسم جنس يقع على كثيره وقليله"],
  "quran": [{"text": "فأحيينا به الأرض بعد موتها", "printed_ref": null}],
  "poetry": [],
  "cites": ["المبرد"],
  "footnotes": [{"n": 1, "text": "جاء في المعجم الوسيط : …"}],
  "unsure": []
}
```

Rules:
- `heading`: the words of the heading as printed, vowel marks included, without the
  colon that closes it. A colon inside the heading stays (`قولك: تركت الشيء ، وقولك : لهيت عنه`).
- `text`: everything after the heading's colon to the end of the entry, copied
  **exactly as printed**, with the vowel marks and punctuation that are printed.
  Leave out page numbers, footnote numbers and footnote text. Join lines with a
  space; separate paragraphs with `\n`.
- A line of verse stands in `text` on its own line, its halves joined by a space.
  Quran brackets and a reference printed in the line (`﴿ … ﴾ [يوسف : ٢٤]`) stay in `text`.
- Copy what is printed even when it looks like a misprint. Do not correct, do not
  complete from memory, do not add vowel marks. The print writes final yāʾ
  without dots (`فى`, `التى`): write normal yāʾ (`في`, `التي`) where the word has a
  yāʾ, and `ى` only for alif maqṣūra.
- `terms`: each word or phrase the heading compares, in heading order.
  - `word`: as in the heading, without vowel marks.
    `قولك أبطل` compares the word `أبطل`; `تركت الشيء` is a phrase.
    A heading may name a word only by a pronoun (`الفرق بين ذلك وبين …`, `بينها وبين …`):
    give the word meant, with `"earlier": true` and `"printed"`: the pronoun. The heading
    itself stays as printed.
  - `root`: its root letters without spaces, a hamza as `ء`, a doubled letter twice
    (`ظنن`), a weak letter as the wāw or yāʾ it comes from (`خوف`). `null` for a
    phrase, a particle, or a word without an Arabic root.
  - `sense`: what the entry says this word means or is used for: **one continuous
    piece copied from `text`**, the shortest that states it. `null` if the entry
    does not say it for this word. Never fill it from your own knowledge. When the entry
    gives several senses, take the author's own before one he reports.
  - `said_by`: who says so, as printed, when the sense is one the author only reports
    (`بعضهم`, `علي بن عيسى`); else `null`.
  - `earlier`: `true` when the entry sends the reader back for this word (`ما ذكرناه`).
- `difference`: the statement of the difference itself, as a list of one or more short
  pieces copied from `text`. Usually one; two when the two sides stand far apart (leave
  out the examples and quotations between them). `[]` if the entry states none.
- `quran`: each quotation the book presents as Quran, copied as printed. `printed_ref`:
  the sūra and verse if the book or its footnote prints them, as printed, else `null`.
  Add `"in_heading": true` when the quotation stands only in the heading.
- `poetry`: each line of verse quoted, the two halves joined with ` … `.
- `cites`: persons or books named in `text` as the source of a statement, as printed;
  not unnamed ones (`بعضهم`, `الفقهاء`), not those named only in a footnote.
- `footnotes`: the footnotes whose number stands in this entry.
- `unsure`: words you could not read with certainty, as you wrote them in `text`.
- Empty lists `[]`, unknown scalars `null`. No commentary, no markdown fences.
