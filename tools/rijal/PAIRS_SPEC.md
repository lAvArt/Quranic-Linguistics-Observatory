# One person or two? (for the reading model)

Each line of a batch holds two entries `a` and `b` from classical Arabic
biographical dictionaries, grouped by a script because their names are alike:
`{k, a: {name, books, died?, texts, "heard from"?, "heard by"?}, b: {…}}`.
`died` is a Hijri range. The texts are cut off.
Some lines also have `both heard from` and `both heard by`: how many teachers (students) `a` has,
how many `b` has, how many they have in common, and the least known of those. Many in
common, set against the shorter list, speak for one person. A few do not: brothers, and
men of one town and time, share teachers too. Names may have been matched wrongly.

Decide for every pair whether `a` and `b` are the **same person**.

- **same**: the names fit (a shorter form of one line of descent, one kunya or
  nisba, a spelling variant) *and* something particular agrees: a teacher or
  student, a rare nisba, a year, an office, a story, or a name so full or so rare
  that two men will not share it.
- **different**: something contradicts: years a generation or more apart, fathers
  that cannot be one name, another kunya *and* another town, teachers of another
  age, or the text itself tells them apart.
- **unsure**: nothing particular either way. A common name (محمد بن أحمد) with
  nothing else shared is `unsure`, not `same`.

Books quote each other, so the same words in both are strong evidence. A copyist's
slip (سعد/سعيد, عمر/عمرو, الحسن/الحسين, a father left out) does not make two men
when the rest agrees closely. Year words may be misread by the script: trust the text.
You may use what you know of these people, but never guess: `same` and `different`
should each be right 97 times in 100.

Neighbouring lines can be about the same cluster of names; judge each on its own.

## Output

One JSON object per line, for every `k`, in order:
`{"k": 1, "v": "same", "why": "both heard from Ibn Jurayj; same nisba"}`
`why`: at most 12 words, in English. Write it with the Write tool (plain JSONL).
Judge by reading; do not write a script that compares names.
