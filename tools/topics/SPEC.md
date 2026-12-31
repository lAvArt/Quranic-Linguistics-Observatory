# Topics of the verses: how to read a batch

The site's search finds words. This index lets a reader find a verse by what it
is about, in English or Arabic, when they do not know its words: "backbiting",
"بر الوالدين", "mountains as pegs".

You get one file with one verse a line: `2:155<TAB>verse text`. Write one file with one
line for every verse, in the same order, five fields separated by TABs:

    ref <TAB> topics EN <TAB> topics AR <TAB> words EN <TAB> words AR

Inside a field, separate items with `; `. No header, no blank lines, no notes.

## Topics (fields 2 and 3)

- 1 to 4 for each verse, most central first. The same topics in both languages, in
  the same order and number.
- Short noun phrases of 1 to 5 words, lower case in English except names:
  `patience in hardship`, `الصبر على البلاء`. The words people use for the
  subject, not a sentence and not a translation of the verse.
- Say the particular thing, not only the general one: `ransom for a missed fast`, not
  just `worship`. A verse that continues a story or a ruling names that story or
  ruling, since readers look for it: `Moses and Khidr`, `inheritance shares`.
- Use the usual name of a subject every time it comes back in the batch, spelled the
  same way.

## Words (fields 4 and 5)

- 2 to 8 in each language: other words a reader might type for this verse that are
  not already in the topics. Everyday words, religious terms, modern spelling:
  `gossip; slander`, `الغيبة; النميمة`. Things, animals, people, places and numbers
  the verse mentions belong here too, by their common names.
- English and Arabic need not match here.
- For Arabic words the verse itself uses, give the modern spelling or the plain
  modern word for it, not the verse's own spelling.

## What not to write

- Only what the verse says plainly, or what the verses around it make plain. No
  interpretation that schools or commentators differ on, no names the text does not
  give unless they are universally agreed (the father of Abraham's story, the people of
  the elephant), no reasons of revelation unless the verse is known by them (the
  change of the qibla).
- No modern rulings or applications people disagree on: `interest` is a fair word for
  riba, `bank interest` is not.
- Never quote a translation or a commentary, even in part. Write your own short terms.
- No judgement, no advice, no praise.
- Letters that open a surah (الم): topic `disjointed letters` / `الحروف المقطعة`, with
  whatever else is in the verse.
- If a verse is only a connecting phrase, give the topic of the passage it belongs to.

## Before you finish

Run the check named in your task and fix everything it reports. Then answer with one
line for each file: its name, the number of verses, and any verse you were unsure about.
