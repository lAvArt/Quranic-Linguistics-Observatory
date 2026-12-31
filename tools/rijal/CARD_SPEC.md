# Names and cards (for the reading model)

Each input line is a person of Siyar Aʿlam al-Nubala with facts already taken
from the book, and the opening words of the entry. Write one JSON object per
person, one per line, same order, same `id`:

`{"id": "tk-1234", "known": "سفيان الثوري", "en": "Sufyan al-Thawri", "card_ar": "…", "card_en": "…"}`

- **known**: the name he is commonly called by, in Arabic, 2–4 words
  (`البخاري`, `أبو هريرة`, `سفيان الثوري`, `ابن سينا`).
- **en**: the same name in plain Latin letters, no diacritics or dots, `al-` kept,
  `ibn`/`bint` written out (`Yahya ibn Ma'in`, `al-Bukhari`, `Ibn Sina`). Where English has
  a settled spelling of this kind, use it.
- **card_ar / card_en**: one sentence each, at most 25 words, for a visitor who
  has never heard of the person: who it was, where, what stands out (an office, an
  event, a book, a turn of fate), the year of death. Only from the facts given;
  nothing from your own knowledge, no praise of your own, no guesses. Prefer the
  concrete ("Judge of Basra who refused his salary") to the general ("a great scholar").
  "AH" after years in English. Do not begin every card the same way.

Write the output with the Write tool as plain JSONL, then run, from the repo root,
`python -X utf8 tools/rijal/make_card_batches.py --check <batch>` until it prints `clean`.
