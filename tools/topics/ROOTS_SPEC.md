# The general sense of each root, in English and Arabic

You get a list of the roots of the Quran, one to a line:

    root <TAB> times in the Quran <TAB> its commonest words, with one verse for each

For every line write one line, in the same order, with three fields separated by tabs:

    root <TAB> English sense <TAB> Arabic sense

Copy the root exactly as given.

- The sense is what the root's words share **in the Quran**, as someone would search
  for it. Not a dictionary entry, not an etymology theory.
- One to three short senses (a fourth only if people would search for it), commonest first, separated by `; `. Each sense has 4 words
  or fewer. Only as many senses as the listed words really have.
- English: plain words a reader types: `patience`, `to forgive`, `she-camel`. No
  transliteration, except names. Add the everyday word when the usual translation is old
  or rare: `usury; interest`, `to rise; to increase`.
- Arabic: ordinary modern words that explain the root, without vowel signs. Do not
  repeat the root itself where another word can explain it (صبر: `تحمل; ثبات على الشدة`).
- A root used only in a name: say whose or what name it is.
- If a word is disputed, give the most widely accepted sense and report the root.
- Your own words. Copy no dictionary and no translation.

No script may produce the text: write it yourself. Save with a tool, then run

    python -X utf8 tools/topics/check_roots.py <batch>

and correct what it reports until it says `all right`.
