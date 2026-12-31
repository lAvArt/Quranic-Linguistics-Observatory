# Siyar extraction spec (for the extracting model)

You turn biographies from al-Dhahabi's **سير أعلام النبلاء** into structured facts.
Input: a batch file of JSONL lines `{id, vol, page_start, page_end, header, sigla, section, text}`.
Output: one JSON object per input entry, one per line (JSONL), **same order, same `id`**.

## The one rule that matters: evidence

Every fact carries `ev`: a **verbatim, contiguous copy** of the words in `text`
that state it (5–160 characters). Copy it exactly, character for character: same
spelling, same hamza and ta marbuta, no added or dropped diacritics, no fixing of
typos, no ellipses inside it. A script checks that each `ev` occurs in the source
text, and **any fact whose `ev` is not found is discarded**. If you cannot point
to words in the text, do not output the fact.

`ev` may cross a line break in the source: write a single space where the
break is. The source has stray spaces before punctuation (`حبيش ،`): copy, do
not retype. For `birth` and `death`, whose year, age, place and cause often sit
in different sentences, `ev` may be a **list** of quotes; every one must match.

Do not use your own knowledge to add facts the text does not state. Your
knowledge is allowed in exactly one place: `full` on a person reference (below),
and only when you are confident.

## Output object

(Illustrative values — the `ev` strings below are placeholders, not real quotes.)

```json
{
  "id": "siyar-v01-2",
  "name": {
    "header": "طلحة بن عبيد الله بن عثمان بن عمرو التيمي",
    "ism": "طلحة",
    "nasab": "بن عبيد الله بن عثمان بن عمرو",
    "kunya": "أبو محمد",
    "laqab": [],
    "nisba": ["القرشي", "التيمي", "المكي"],
    "known_as": null
  },
  "gender": "m",
  "roles": ["صحابي"],
  "madhhab": null,
  "birth": {"year": null, "alt": [], "place": null, "ev": null},
  "death": {"year": 36, "alt": [], "approx": false, "era": null, "place": "البصرة",
            "age": 64, "cause": "قتل يوم الجمل", "hedged": false,
            "ev": ["قتل يوم الجمل سنة ست وثلاثين", "وله أربع وستون سنة"]},
  "places": [
    {"place": "البصرة", "rel": "died", "ev": "…"}
  ],
  "teachers": [
    {"names": [{"n": "النبي صلى الله عليه وسلم", "full": "محمد رسول الله"}],
     "ev": "له عدة أحاديث عن النبي -صلى الله عليه وسلم-"}
  ],
  "students": [
    {"names": [{"n": "بنوه يحيى", "full": "يحيى بن طلحة بن عبيد الله"},
               {"n": "موسى", "full": "موسى بن طلحة بن عبيد الله"}],
     "ev": "حدث عنه: بنوه؛ يحيى، وموسى"}
  ],
  "kin": [
    {"n": "عبيد الله بن عثمان", "rel": "father", "ev": "…"}
  ],
  "met": [
    {"n": "…", "how": "accompanied|met|saw|corresponded|fought_with|fought_against|served", "ev": "…"}
  ],
  "offices": [
    {"office": "القضاء", "where": "بغداد", "under": "المأمون", "from": 210, "to": null, "ev": "…"}
  ],
  "grades": [
    {"critic": "أحمد بن حنبل", "says": "ثقة", "ev": "قال أحمد: ثقة"}
  ],
  "events": [
    {"year": 3, "what": "شهد أحدا ووقى النبي بيده", "ev": "…"}
  ],
  "works": [{"title": "…", "ev": "…"}],
  "notes": null
}
```

### Field rules

- **Years are Hijri integers.** The text writes them in words (`سنة ثمان وعشرين
  وثلاث مائة` → 328). If it gives several opinions, put the one al-Dhahabi prefers
  (or the first) in `year` and the others in `alt`. `approx: true` for "بضع"،
  "نيف"، "في حدود"، "قبل/بعد سنة". Never convert to CE.
- **Age** at death in years if stated (`عاش ثلاثا وستين سنة` → 63).
- `rel` for places: `born | grew_up | lived | settled | visited | studied | taught | ruled | judged | fought | imprisoned | died | buried`. Use the place name as written (البصرة، دمشق، مرو، الأندلس).
- **teachers** = people he narrated from / heard / studied under / read with
  (`حدث عن`, `روى عن`, `سمع من / سمع`, `أخذ عن`, `تفقه على/بـ`, `قرأ على`,
  `تلا على`, `لازم`). **students** = people who narrated from him / took from
  him (`حدث عنه`, `روى عنه`, `وعنه`, `أخذ عنه`, `تفقه به`, `قرأ عليه`). One list
  span = one object with all its names and the list as `ev`; if the list is
  longer than 160 characters, split it into several objects each with its own
  `ev` chunk. `وخلق كثير` / `وجماعة` are not names — skip them, keep `"more": true`
  on that object.
- **Person references**: `n` is the name **as written** in the text. `full` is
  your best expansion to a full, unambiguous name (`أبي هريرة` → `أبو هريرة
  الدوسي`; `سفيان` with Kufan context → `سفيان الثوري`) — only if you are
  confident; otherwise `null`. Write `n` in the nominative/base form if the
  text has it in a genitive (`أبي هريرة` → `n: "أبي هريرة"` is fine — do not
  rewrite it; `full` carries the normalised form).
- **kin**: `father | mother | son | daughter | brother | sister | grandfather | uncle | nephew | wife | husband | client_of (مولى) | other`.
- **met**: contacts that are not teacher/student relations: met, saw, accompanied
  (صحب), corresponded, fought with/against, served under.
- **grades**: jarh wa taʿdil statements, including al-Dhahabi's own verdict
  (`critic: "الذهبي"`). Short `says`.
- **events**: only dated or clearly sequenced life events (battles, appointments,
  travels, trials, imprisonment). At most 8 per entry, most important first.
- **roles**: short Arabic labels from the text: `صحابي`, `صحابية`, `تابعي`,
  `خليفة`, `أمير`, `وزير`, `قاض`, `محدث`, `حافظ`, `فقيه`, `مفسر`, `مقرئ`,
  `نحوي`, `لغوي`, `شاعر`, `أديب`, `مؤرخ`, `زاهد`, `صوفي`, `متكلم`, `طبيب`,
  `فيلسوف`, `قائد`, `ملك`, `سلطان`, `خطيب`, `واعظ`, `كاتب`.
- Empty lists stay `[]`, unknown scalars `null`. Do not invent placeholders.
- `notes`: one short sentence only if something structural is odd (entry is a
  cross-reference, merges two people, text is cut). Otherwise `null`.

- **teacher/student `via`**: `"ijaza"` for أجاز له / بالإجازة, `"qiraa"` for
  Quran reading (قرأ/تلا على), `"fiqh"` for تفقه, otherwise omit it.
- **`era`** (birth/death): a dating by reign or event when there is no year
  (`مات في خلافة عبد الملك` → `era: "خلافة عبد الملك"`, `year: null`).
- **`hedged: true`** on any fact the text reports as doubtful or as one opinion
  (`قيل`، `أظنه`، `يقال`، `زعم`). Several critics in one sentence
  (`كذبه: ابن معين، وصالح جزرة`) → one `grades` row per critic, same `ev`.
- **Nisbas are not places.** `الكوفي` in the name goes in `name.nisba`, not in
  `places`. Add a place only when the text states a relation (نزل، سكن، ولد
  بـ، مات بـ، رحل إلى، ولي قضاء …).
- **Not the subject**: digressions about an ancestor, a namesake or a relative
  (their dates, their mother, their death) are NOT the subject's facts — put
  them in `kin` at most. Trailing material that belongs to another person
  (`ومات معه في سنة …` lists, `وهو أخو:` stubs introducing the next entry) is
  not the subject's either.
- `name.ism`/`nasab` come from the header; if the body spells the name
  differently (عمر/عمرو), keep the header's and say so in `notes`.
- Polemical or legendary entries (e.g. claims about the awaited Mahdi) are
  extracted the same way, with the claims `hedged`. Do not editorialise.

### Long entries

Some entries run to tens of thousands of characters (major figures). Extract the
**core facts** (name, birth, death, places, main teachers and students, offices,
key grades, ≤ 8 events); do not try to capture every anecdote or every name in
every isnad. Isnads quoted inside anecdotes (`أخبرنا … عن … عن …`) are NOT
teacher lists of the subject — ignore them.

## Self-check (required)

After writing your output file, run
`python -X utf8 tools/rijal/validate_extraction.py <batch-name>` from the repo
root `d:\Development\Quranic-Linguistics-Observatory` (batch name = file name
without `.jsonl`). It prints, per fact kind, how many quotes were found in the
source. If anything is dropped, fix those `ev` quotes (copy them again from the
text) and re-run until nothing is dropped, or remove the fact.

## Output format

- Plain JSONL, UTF-8, one object per line, no markdown fences, no commentary.
- Write it with the Write tool to the output path you were given.
