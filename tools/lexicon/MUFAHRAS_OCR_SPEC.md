# Transcribing `المعجم المفهرس لألفاظ القرآن الكريم` tiles (for the reading model)

Each page of the scan is cut into 5 tiles: `pNNNN-0` is the header strip
(running heads of both columns and the root in parentheses in the middle);
then the body in reading order: `-1` right column top, `-2` right column
bottom, `-3` left column top, `-4` left column bottom. Read them in that order,
as one page. Take `root` and `running_head` from tile 0.

## What is on a tile

- Optional running head (page top, tiles 1 and 3): e.g. `الأرض — أرضهم`,
  and the root in parentheses `(ا ر ض)` or `(أ ر ض)`. Column captions
  `اللفظة / الآية / السورة / رقمها` are not data.
- **Data rows**, each one line:
  `[headword :] verse fragment … ayah-number  ك|م  surah-name|»  surah-number`
  - A **headword** in heavier type sometimes starts a row, followed by `:`
    (`الأرض :`, `أرضنا :`, `أرضكم :`). It applies to this row and every row
    after it until the next headword. A small count in parentheses may stand
    before a headword's continuation rows, e.g. `(2)` — record it as `count`.
  - Dotted leaders `… … …` are filler: leave them out of the fragment.
  - `»` (or `«`) in the surah-name slot means "same surah as the row above";
    write it as `»`.
  - `ك` = Makkan, `م` = Madinan.
- The folio number at the bottom (`— ٣٢ —`) is the printed page number.

## Output

One markdown file per page, written with the Write tool to the path you were given:

```
# page 45
root: ا ر ض
running_head: الأرض — أرضهم
folio: 32

| head | count | fragment | ayah | place | surah | surah_no |
|---|---|---|---|---|---|---|
| الأرض |  | يسبحون بحمد ربهم ويستغفرون لمن في الأرض | 5 | ك | الشورى | 42 |
|  |  | فاطر السموات والأرض جعل لكم من أنفسكم أزواجا | 11 | ك | » | 42 |
```

Rules:
- `root`: the letters in the parentheses, space-separated. If the page spans two
  roots (the two columns' heads differ), write both: `أ ر ض — أ س م`.
  `running_head`: right column's head, then ` | `, then the left column's.
- `head`: copy the headword with the vowel marks you can actually see; do not
  add vowels you infer from the fragment.
- `count`: a small number in parentheses printed before a continuation row or
  under/after a headword, e.g. `(2)`. Put it on the row it is printed beside.
- `place`: copy ك or م exactly as printed **for that row**. The book marks
  individual Madinan verses inside Makkan surahs (and vice versa), so a row may
  legitimately differ from its surah's usual classification. Never normalise it.
- One table row per printed row, in reading order (all of tile 1, then 2, 3, 4).
- `head` only on the row where the headword is printed; empty on the others.
- `fragment`: the Arabic words exactly as printed, **without** vowel marks
  unless they are printed, without the dotted leaders. Keep the book's spelling
  (`السموات`, `في` may be printed `فى` — write what you see).
- `ayah` and `surah_no` in **Western digits** (٤٢ → 42).
- `surah`: the name as printed, or `»`.
- A row that wraps onto two printed lines is **one** table row.
- If a character is unreadable, give your best reading; if a whole field is
  unreadable leave it empty. Never invent a row that is not on the tile.
- No commentary in the file, only the header lines and the table.
