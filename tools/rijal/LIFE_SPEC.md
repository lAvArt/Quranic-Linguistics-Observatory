# Life facts spec (for the reading model)

You read what the classical biographical dictionaries say about a person and
write down the facts of his or her life for a chronological map of the figures of
Islamic history. Input: a JSONL batch, one person per line:
`{id, name, died, texts: [{book, id, text}]}`. `name` and `died` (Hijri, a range)
come from an earlier step and can be wrong; the texts decide. Texts may be cut
off at the end.

Output: one JSON object per person, one per line, **same order, same `id`**.
Leave out keys that have nothing in them. Teacher and student lists and the
critics' verdicts are already extracted elsewhere: **skip them**.

## The one rule that matters: evidence

Every fact carries `ev`: a **verbatim, contiguous copy** of the words in one of
the texts that state it (5–140 characters), character for character, no ellipses
inside, no fixing of typos. A script looks each `ev` up in the text, and a fact
whose `ev` is not found is thrown away. For `birth` and `death`, `ev` may be a
list of quotes. State nothing from your own knowledge, with one exception: the
spelling of the name in `en`.

## Object

```json
{"id": "tk-1234",
 "known": "سفيان الثوري",
 "en": "Sufyan al-Thawri",
 "card_ar": "محدث وفقيه كوفي، طلبه المهدي للقضاء فتوارى، ومات بالبصرة سنة 161.",
 "card_en": "Hadith scholar and jurist of Kufa; went into hiding when al-Mahdi sought him as judge, and died in Basra in 161 AH.",
 "roles": ["محدث", "فقيه"],
 "madhhab": "حنفي",
 "birth": {"year": 97, "place": "الكوفة", "ev": "…"},
 "death": {"year": 161, "place": "البصرة", "age": 64, "cause": "…", "ev": ["…", "…"]},
 "places": [{"place": "مكة", "rel": "visited", "year": 155, "ev": "…"}],
 "offices": [{"office": "القضاء", "where": "واسط", "under": "المنصور", "from": 150, "to": 153, "ev": "…"}],
 "kin": [{"n": "المبارك بن سعيد", "rel": "brother", "ev": "…"}],
 "met": [{"n": "المهدي", "how": "met", "ev": "…"}],
 "events": [{"year": 158, "what": "توارى من المهدي بمكة", "en": "Hid from al-Mahdi in Mecca", "ev": "…"}],
 "works": [{"title": "الجامع", "ev": "…"}],
 "notes": "…"}
```

- **known**: the name he is commonly called by, in Arabic, 2–4 words. **en**: the
  same name in plain Latin letters without diacritics or dots, `al-` kept,
  `ibn`/`bint` written out inside a name (`Yahya ibn Ma'in`, `Umm Salama`).
- **card_ar / card_en**: one sentence each, at most 25 words, saying who this
  was, from the texts only: role, town, what stands out, year of death. No praise
  of your own, no guesses. For a man known only as a narrator, say just that
  ("Narrator from Basra; heard Anas ibn Malik."). "AH" after years in English.
- **roles**: from this list only, at most 4: صحابي، صحابية، تابعي، خليفة، أمير، وزير، قاض، محدث، راو، حافظ،
  فقيه، مفسر، مقرئ، نحوي، لغوي، شاعر، أديب، مؤرخ، زاهد، صوفي، متكلم، طبيب، فيلسوف، فلكي، رياضي، قائد، ملك،
  سلطان، خطيب، واعظ، مؤذن، كاتب، تاجر، معلم، نسابة. `محدث` for one who taught hadith, `راو` for one
  who merely appears in chains.
- **madhhab**: حنفي، مالكي، شافعي، حنبلي، ظاهري, only if stated.
- **Years are Hijri integers**, written out in the texts in words. Several opinions:
  the first or preferred in `year`, the rest in `alt: [..]`. `approx: true` for
  قبل / بعد / نحو / بضع / في حدود. No year but a reign: `era: "خلافة عثمان"`.
  "Past ninety" is `age: 90` with `approx: true`; "alive until the reign of …" is not a death: leave it to `notes`.
  `cause` only if the text says he died of it. Mind who heard from whom in "سمع منه".
- **places.rel**: `born | grew_up | lived | settled | visited | studied | taught | ruled | judged | fought | imprisoned | died | buried`.
  Place as written. **A nisba is not a place**: `الكوفي` alone gives none; `نزل الكوفة`,
  `من أهل الكوفة`, `قدم بغداد` do (`lived` for من أهل). At most 8, the clearest.
  Seen, heard or reciting verse in a town is `visited`, not `lived`.
- **kin.rel**: `father | mother | son | daughter | brother | sister | grandfather | uncle | nephew | cousin | wife | husband | client_of | other`.
  Only people named and set apart in the text (not the fathers inside his own name).
- **met.how**: `accompanied | met | saw | corresponded | fought_with | fought_against | served | taught_reading`; not plain narrators.
  `أدرك فلانا` alone (lived in his time) is no meeting; nor is being paired as brothers (آخى).
- **events**: at most 4, dated or plainly placed (battle, embassy, trial, journey, appointment).
- **works**: at most 5. `hedged: true` on any fact reported as doubtful (قيل، يقال، زعم).
- A digression about someone else (father, namesake, "وفيها مات …") is not this
  person's. If the texts are clearly about two different people, use the first and
  say so in `notes` ("two people: …").

## Writing and checking

Write the output with the Write tool as plain JSONL (UTF-8, no fences). Then run,
from the repo root, `python -X utf8 tools/rijal/validate_life.py <batch>`. It lists
the quotes it cannot find, missing people and bad values. Correct them and run it
again until it prints `clean`; remove a fact you cannot quote. Write the whole
batch in one go if you can, or in two files' worth of lines appended by a second
write: every person must be there.
