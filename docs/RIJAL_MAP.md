# Narrator data (علم الرجال)

The narrator map at `/{locale}/rijal` is built and tested on invented data. It is switched off, unlisted and never indexed. This page says how to bring in a real dataset.

## Rules the code keeps

- Every fact keeps the source's own wording and where it came from.
- Narrators are never merged, and links are never resolved, by name.
- Nothing computes, colours or orders by a grade.
- A path found through teacher and student links is labelled as that, never as an isnad.

## Modes

`RIJAL_DATA_MODE` is read on every request:

| Value | Reads |
|---|---|
| unset, or anything else | nothing: the page and the API answer "not found" |
| `fixture` | `tests/fixtures/rijal/bundle.json` (invented) |
| `static` | `data/rijal/local/bundle.json` (ignored by git) |
| `export` | `data/rijal/local/export/` (ignored by git), the narrator pipeline's own files, read by `lib/rijal/exportRepository.ts` |

All are forced off when `VERCEL_ENV` is `production`. The page is a soft 404 (HTTP 200 with `noindex`), like every other missing page under `[locale]`; the API returns a real 404.

The bundle is read once per process, so restart the server after a new import.

```bash
RIJAL_DATA_MODE=fixture npm run dev
RIJAL_DATA_MODE=fixture npx playwright test tests/e2e/rijal.spec.ts --project=chromium
```

Without the variable, that spec checks only that the feature stays hidden.

## The pipeline's export

The real data comes from a separate pipeline that reads the books. Its export is `graph.json`, `more.json`, `places.json`, `index.json` and 2,048 detail files, too large for one bundle, so `export` mode reads it directly and nothing below about mapping applies. Copy `export/` and `review-people.tsv` into `data/rijal/local/`, replace all files together, and restart. `export/sources.json` gives the books their names; without it the codes are shown.

- The pipeline joined mentions to people by name. The page says so, and marks the records the pipeline doubts.
- A link is ordered by the number of books that state it. It is drawn dashed when one book states it and `how` shows the person was matched by name alone (`name`, `fuller`, `usual`, `fame`).
- `more.json` holds people in too few books for the map, nearly all in one (`offMap` on a card). Search finds them after the people on the map, and each has a page with their record, teachers and students. They are never drawn, never counted among another person's teachers or students, and no path uses them. Without the file the map works as before.
- A link the years rule out is listed last with a warning, and no path uses it.
- The pipeline's own ordering of verdicts (`step`) is not read.
- The licences are not settled. `next.config.ts` keeps this folder out of every build; do not commit, deploy or publish any of it.

## The day the data arrives

1. Put the files in `data/rijal/local/`. They must be UTF-8; the importer refuses anything else. Export a database to CSV or NDJSON first. Do not commit any of it.
2. Look at each file. Nothing is written:
   ```bash
   npm run data:rijal -- --inspect data/rijal/local/narrators.csv
   ```
   For a list inside a JSON file add `--records-path data.rows`.
3. Answer from what you see:
   - Which column is the id? It must be unique.
   - Which values mean "missing"? «غير معروف» may be a critic's own statement, so check before treating it as blank.
   - Do the teacher and student columns hold ids or names? Names cannot be used; every one would be reported as `dangling-link`.
   - Which book does each opinion come from? Is there a critic, a volume and a page?
   - Are there chains taken from hadith texts, or only teacher and student lists?
   - In a chain, who is written first?
4. Find the licence of every source. Leave it `null` if none is stated.
5. Write `mapping.json`. Start from `tests/fixtures/rijal/source/mapping.json`.
6. Check each line of the mapping against the source, then set `"confirmed": true` by hand.
7. Import:
   ```bash
   npm run data:rijal -- --mapping data/rijal/local/mapping.json --out data/rijal/local/bundle.json
   ```
8. Read the report, also saved as `bundle.report.json`. Explain every excluded row before going on.
9. Run `RIJAL_DATA_MODE=static npm run dev` and compare at least 20 narrators with the source.
10. Before any release, a specialist in hadith should review the mapping, the Arabic wording and a sample of narrators. Release also needs a decision on hosting: there is no public mode yet.

## Mapping reference

| Key | Meaning |
|---|---|
| `confirmed` | Must be `true`. Only a person sets it. |
| `dataset` | `id` (a-z, 0-9, `-`), `title`, `version`, `synthetic` |
| `sources[]` | `id`, `title`, optional `author` and `edition`, `licence` or `null` |
| `schemes[]` | Ṭabaqāt schemes: `id`, `label`, `classes[]` of `{ordinal, label}` |
| `files[]` | One entry per file, below |

Each file:

| Key | Meaning |
|---|---|
| `path` | Relative to the mapping file |
| `format` | `csv`, `tsv`, `json` or `ndjson`; taken from the extension if left out |
| `recordsPath` | Dotted path to the list inside a JSON file |
| `entity` | `narrator`, `opinion`, `link`, `chain` or `chain-member` |
| `id` | The id column. Required for `narrator` and `chain`, optional for `opinion` |
| `defaultSource` | Source for rows that do not name one |
| `missing` | Values that mean "not stated". An empty cell always does |
| `listSeparators` | For list cells. `"json"` reads `[1, 2]`; anything else is a separator. Default `["json"]` |
| `order` | Chains only: `teacher-first` or `student-first` |
| `fields` | Column name to `{ "to": target, ... }` |

Nested JSON objects are named with dots, such as `death.year`. A list of objects inside a record is not read; export it as its own file.

Targets:

| Entity | Targets |
|---|---|
| `narrator` | `name.full`, `name.kunya`, `name.laqab`, `name.nasab`, `name.nisba`, `name.shuhra`, `name.variant`, `birth`, `death`, `place`, `tabaqa`, `note`, `opinion`, `teachers`, `students` |
| `opinion` | `narratorId`, `text`, `critic` |
| `link` | `teacherId`, `studentId`, `count` |
| `chain` | `order` (list of ids), `gaps` (JSON list of `{"index", "text"}`) |
| `chain-member` | `chainId`, `position`, `narratorId`, `gap` (a break stated after this member) |
| any | `source` (a source id or title), `locator` (volume, page), `ignore` |

Field options:

- `source`: the source of this column, when it differs from the rest of the row. The row's `locator` is then left out, because it is a place in the other book.
- `via`: the source that quotes `source`.
- `tabaqa` needs `scheme`, and `values` such as `{"الأولى": 1}`. A value that is not listed is kept and shown, but has no place in the order.
- `note` needs `topic`.
- `opinion` on a narrator file takes `critic` and `kind`. Use `"kind": "rank"` for a source's own rank column. On an `opinion` file, `kind` goes on the `text` column.

A gap's `index` counts from 0 in the order the source writes: `0` is between the first and second person. Record a gap only when the source states it.

In a `chain-member` file, `position` must count up by one from 0 or 1. A chain with a missing number is left out, because it would otherwise join two people the source keeps apart.

## Journeys

`/rijal/journey` shows one life in 3D. The page knows nothing about where the data came from: it reads files in the shape set out in `lib/rijal/journey.ts`.

| File | Holds |
|---|---|
| `world.json` | Every mapped town, and a light for each person recorded there |
| `people.json` | Everyone who can be travelled with, the best known first |
| `aliases.json` | Old id to new id, for people the pipeline has since joined to another record. The API answers an old id with the new journey |
| `at-<n>.json` | Who is recorded in place `n` of `world.json`, what each did there, and the words that say so |
| `<person id>.json` | One journey: its stops, who was met at each, and the source's words |

In `export` mode they are read from `data/rijal/local/journeys` (git-ignored), in `fixture` mode from `tests/fixtures/rijal/journeys` (invented people), and in production not at all. To use another database, write these kinds of file from it; no page code has to change.

What the page may claim:

- `year` is filled only when the source gives the year. Otherwise the page says "no later than", from the earliest recorded death among teachers met there, or says nothing.
- `placeStated` is false when the source has two people meet but does not say where. Such a meeting never dates a stop.
- Every `quote` is copied word for word. The builder stops if it cannot find one in the source.
- `leg` is the likely road from the gazetteer, not a recorded route, and the page says so.
- People are lights and emblems, never figures or faces.
- Town models are patterns, except for the features the histories describe (`look`).

- `leg.how`, `leg.with` (who was on the road with him) and `leg.sky` (hour, weather, season) are filled only from the source's words, which are always given in `leg.words`. They are rare. Everything else about hour and weather is atmosphere.
- `leg.guess` means that no road is claimed: none is known, the words name another starting point or none, or both places stand in one plain list, which does not say which came first. Such a leg has no `via`.

- `died` of someone met is the record's own unhedged year when it lies in the range the books give. When the range ends later, `diedBy` holds its last year, and "no later than" goes by that one.
- `yearOpen` marks a birth or death stop whose year the source leaves in doubt (the words differ, or are only approximate such as "about the year", or the year of the life is only the end of a range). The page must not fill in the year of the life there.

The first journey is planned by hand, the rest are made by rules. The plan holds words of the sources, so it is in `data/rijal/local/first-journey.json`, never in the repository; the builder stops without it:

```bash
python3 scripts/rijal/build-journey.py <pipeline export> <places.geojson> data/rijal/local/journeys
python3 scripts/rijal/build-people.py <pipeline export> data/rijal/local/journeys
```

The second takes about a minute and a half. It writes into a temporary folder beside the journeys and then swaps the whole folder in, so a running page never reads half a file, and `places` and the `at-<n>` files always belong together. To change places without a gap, run both builders on a new folder and swap that in. It keeps the journey made by hand and adds only what is known of its roads. Run it after every run of the first.

Both builders put the map's places right first, with `scripts/rijal/places-fixed.tsv` (read by `gazetteer.py`). It holds place names and reasons only, and only what the narrator map itself still has wrong. A place is left off when it cannot be placed for certain, or shown under the name the books use. A build stops when a row names a place that is no longer on the map. For names that two places share, a person is lit there only if the evidence fits the one shown.

Young people read these pages, so `scripts/rijal/harsh.py` holds back quotes that insult or curse a person or a group, or tell of cruelty in detail. A held quote is never changed or shortened. The stop uses another quote if it has one, or is left out; a life with fewer than three places left is left out too. Sober reports of a death, a battle or a prison stay. What was held is listed with the reason in `data/rijal/local/held-quotes.tsv` for a person to look over. To hold more, add lines of the words and a reason, separated by a tab, to `held-quotes-extra.tsv` beside it. Summaries (`about`) that are hard reading are written as `null` in both languages, and the page then shows nothing. The patterns themselves hold words of the sources, so they are in `data/rijal/local/harsh-patterns.tsv`, never in the repository; both builders stop if that file is missing.

The journeys and `export/` must come from the same build of the pipeline, or links from a journey to a full record break. After a new build: make the journeys in a new folder first (ids that are gone are found by comparing with the `export/` still in place), then swap both folders in together.

The rules of `build-people.py`, all of which leave a thing out when in doubt:

- **Place.** The words must name the place. Names that the gazetteer puts at another place of the same name are not used (the list is at the top of the script). A region is left out when a town in it is told. Hedged words ("it is said") and denials are left out.
- **Kind.** A birth, death or burial needs a word that says so. There is one birth and one death; the record's own statement decides between two.
- **Year.** From the record, or read from the quoted words. When the words leave out the hundreds, they are supplied only if his life leaves one possible century; a single digit is never completed. A year the words contradict, or call approximate, is dropped. One year for a list of places belongs to the setting out, so only the first place has it.
- **Death.** The record's own unhedged year when it lies in the range the books give, else the latest of the range.
- **Birth.** A birth that the same record speaks against (an office held as a child, a teacher who died before it, an age that does not fit) is left out.
- **Order.** By year, and between years by the telling. Words that say "in his youth", "at the end of his life", "returned", or that he settled where he died, move a stop. For the first century, well-known battles and reigns named in the words are used for the order only, never shown as a year.
- **Visits.** Words of a last, second or return visit are never joined with those of the first.
- **Road.** The manner must stand in the clause that reaches the place. If the words name another mapped starting point, it becomes a stop; if it is not mapped, the leg is a guess.
- **Met.** The name must fit one alone among his known teachers and students, not be part of a longer name, and both must have been alive. A bare kunya is never enough. The part of the words with the name must speak of that place. Someone told of at two stops is counted at one.

`map-person-places.jsonl` holds many more places, but its words are shortened and respelled for matching. They are not quotations, so no stop is made from them.

The order of undated stops stays the weakest part: a telling is not always in order. The page must go on marking them as undated. Check a random sample by hand after any change to the rules.

The land in `public/rijal/world` holds no narrator data. `scripts/rijal/make-world.sh` makes it with Blender from the open sources listed in `public/rijal/world/CREDITS.md`; the download names it expects are at the top of `relief_prep.py`. A new journey needs a closer sheet for each of its towns; without one the page shows the whole map's detail there.

### The real land and the painted sheet

The travel map is drawn in one of two ways, by the same scene (`scene.ts`):

- **The real land** (`earth.ts`), for computers with a graphics card and for phones: relief with the sun's shadows, sea, snow, dunes, clouds and haze, lit by the hour of the journey, and shown as a camera would show it (`Film`: depth of field, glow, film tones). On while `assets.earth` is there.
- **The painted sheet** (`painting.ts`), for data saving, phones with little memory (`carries` in `useScene.ts`), and machines that prove too slow: `keepPace` in `scene.ts` sends the event `paper`, and the scene is built anew as a sheet of paper. It asks for none of the files in `public/rijal/world/real`.

**On a phone** the same land is made lighter (`small` in `earth.ts` and `scene.ts`):

- Sheets of half the size, `public/rijal/world/real/small-*.webp`, made from the finished large ones by `scripts/rijal/real_small.py`. The closer sheets of the towns are the same for all.
- The shader looks less often: 11 steps to the sun instead of 30, one layer of rock and of bushes instead of two, fewer steps through the clouds, 7 points of blur instead of 16, and 1.5 dots to a point of the screen at most.
- **What lies under the panel is not drawn.** `covered` in `useScene.ts` says how much of the foot of the page is surely paper, and `scene.ts` leaves it out once the panel has stood still for 2.6 seconds. Whoever changes the shape of the panel, the dial or the round opening has to change `covered` too. To check: put a loud colour behind `.jr-stage` and look for it.
- A dive shows the model town, in the light of the real land. The town as a real place stays with computers.
- The land is laid in 40 tiles (`tiles.ts`), on both maps: tiles outside the picture are not drawn, and far ones take larger triangles. As one sheet it was 330,000 triangles, most a dot wide, and a phone's graphics chip pays the full price of the shader for each. `tiles.test.ts` checks that no gap opens between tiles.
- `keepPace` gives the real land up only when it stays under about 22 frames a second at the lowest sharpness, twice in a row: the painted sheet is hardly faster there.
- Measured on a Redmi Note 8 Pro (2019, Mali-G76 MC4), development build: opening 32 frames a second, then 38 to 40 at a stop, on the road and in a dive, with the real land throughout. With nothing drawn at all the same page reaches 40.

What to know before changing the real land:

- **No pattern may repeat in sight.** A picture that is laid many times goes through `strewn`, or is faded out by `dot_` (how much land one dot of the screen holds) before its repeats can be seen together. Check from high up over a sea.
- **Everything shares one air and one light.** `Daylight` holds the sun, sky and haze of each hour; `FAR` gives models and roads the haze of the land. Clouds and their shadows both ask `aloof`, so there is never one without the other.
- **Weather, realms, event rings, the lantern and the names of seas** are drawn by `MARKS`, the same text for both ways.
- **Colours are kept above 0** where they enter the glow. A single negative dot, made by the smoothing of edges, otherwise becomes a dark stain.
- Land, woods and colours are atmosphere, like the hour. The notes about roads and street patterns hold for both ways.

### The dive

The map shows a town as a model. A dive leaves it: the model washes out as before, and through the wash comes the same town as a real place in low sun (`components/rijal/journey/real`). It is on a canvas of its own over the map, and the map rests while it is covered. Nothing of it is downloaded before the first dive.

- **What stands where** comes from the same plan as on the paper (`planOf` in `cityplans.ts`), at 200 m to a unit. The land, the plants and the wear of the walls are atmosphere. The note that the streets are only a pattern holds for both. The Kaaba is the plain one of the paper town: a black cloth with a band, black in full sun too. No people, no figures.
- **Nothing stands in water** (`water.ts`, `water.test.ts`). The rivers of the plan are led in bends round whatever is built, narrower where walls are near, and on over the land; if a wall and the water still meet, the water gives way. The buildings stay where the plan has them. A city whose plan has a river takes no other water from the painted map.
- **Rock in the sea** (`isle.ts`). The island of the lighthouse of Alexandria and the rock of Tyre are part of the land in the real view, so the map's flat rocks (`tellstone`) are left out there. A town's `Isle` says how far each place is from its shore, what is level (under walls, houses and where people walk) and what is bare. The causeway has the measures of Ibn al-Shaykh, 600 cubits long or more, 20 wide and 3 over the sea, under water at high tide, with the lighthouse at the far end of the island ([translated in AramcoWorld, 2015](https://www.aramcoworld.com/articles/2015/travelers-of-alandalus-part-iii-ibn-alshaykh-and-the-lighthouse-of-alexandria)); it is drawn shorter, like the town. The outlines of both rocks are ours.
- **Bridges of boats** go from bank to bank on hulls 5.4 m apart, with a landing at each end (`boats` in `built.ts`). That such a bridge stood is recorded; the form of its boats is assumed.
- **Nothing floats.** Things rest on the land as it is drawn (`surface` in `ground.ts`), not on the exact formula (`height`), which differs from it between the corners of the sheet. Use `surface` for whatever is put down. `town.test.ts` holds every town to it.
- **Plants stand in groups.** Trees have growth at their foot (`skirt` in `growth.ts`), stones lie in outcrops on darker ground. Every kind needs a shape for far and for near, and every tree needs wood at all its levels, or the town does not load; `plants.test.ts` checks it.
- **The land** is given in `LANDS` in `town.ts`: how green, how many dunes, the colour of the soil, and whether rocky hills stand about the town. Makka has such hills, an open valley and almost no plants, and nothing is put down near the Kaaba. Al-Madina has the hills and its palms. Houses in hills stand on level places cut for them (`terrace` in `ground.ts`); those that touch share one.
- **Houses are only a pattern**, so they differ in height, clay, roof goods, yards and court trees. The great buildings of the record are not changed.
- **Great buildings** (mosques, palaces, domes, towers) have models of their own, made from what `cities.json` states of each in that period; see the table below. Where the record is silent they stay plain, and nothing later is added. Which model stands where, and from which year, is in `kinds` in `built.ts`.
- **Two views.** From the air, and from the ground at the edge of the town ("Down to the ground", or zooming in past the lowest point; "Back above the town", or zooming out). Where one stands is chosen in `eye.ts`: level ground, a gate in view if there is one, the sun on the near side, and above all a picture that the town fills (`filled`; `town.test.ts` holds every city to it). Where the middle is an open court, as in Makka, one looks to it along a lane.
- **The hour is fixed**, shortly before evening. The hour of the map does not change it.
- **Steps** (`QUALITY` in `place.ts`): `full` with a strong card, `even` with a weaker one, `light` with others and with WebGL 2. The device is judged once in `place.worker.ts`. If frames stay slow for two seconds it goes down a step by itself, and after the last one back to the paper town.
- **Threads.** The page only sends what the hand does and is told where things are on the screen. One worker draws (`place.worker.ts`), and two workers, which know nothing of the graphics card, make what is drawn (`shop.worker.ts`): one the pictures, one the towns. So the map goes on answering while a town is made. The page starts all three itself; a worker that starts another does not work in a production build.
- **In what order.** Land and houses first; as soon as these can be drawn the town may show. Plants follow, kind by kind. What only shows close by (`near.bin`, the houses in all their parts, the footprints) is brought when one goes down to the ground.
- **A second visit.** A town that was left is kept for two and a half minutes. The same town is then there at once; another one uses what is loaded and only has its own land and houses made. Leaving the journey lets go of everything.
- **Who keeps the paper town:** small screens, `prefers-reduced-motion`, data saving, no graphics card, no WebGL, browsers that cannot draw on another thread (Safari before 17), and anyone for whom loading fails.

| File | Does |
|---|---|
| `dive.ts` | The page's side: starts the workers, takes hold of pointer and wheel, keeps a town for a second visit, lets go |
| `place.worker.ts`, `place.ts` | The drawing thread. One town: light, shadows, the steps from light to picture |
| `shop.worker.ts`, `shop.ts`, `hand.ts` | The workshop and the line to it: the land, the crowds and their shapes, as plain arrays |
| `shape.ts` | What goes from thread to thread |
| `town.ts` | Works out a town before anything is drawn: plan, land, houses, plants, where one stands |
| `eye.ts` | Where one looks from, and how one moves |
| `land.ts` | Measures and noise |
| `water.ts` | Rivers, streams and coast: how far each place is from the shore |
| `isle.ts` | The rocks of Alexandria and Tyre: shore, level places, bare places |
| `ground.ts` | Height of the land, the land as drawn, hills, dunes, roads, what each spot sees of the sky |
| `growth.ts` | Groves, reeds, bushes, stones, dead wood, and the foreground where one stands |
| `built.ts` | Houses and walls, yards, what stands on the roofs. Pieces not modelled anew are taken from the map's kit (`kit.gz.bin`) |
| `stuff.ts` | Sand, walls, leaves, stone, water, sky, as shaders |
| `crowd.ts` | Many copies of one thing, each as fine as it is near |
| `pack.ts` | Reads the `.bin` files |

What the models of the great buildings add to the paper ones, and on what ground:

| Model | Where | From the record | Plain or assumed |
|---|---|---|---|
| `mosque-first` | al-Madina to 29 | Roof of palm leaves and clay on palm trunks | Clay walls, three doorways, hall to the south |
| `mosque-stone` | al-Madina from 29 | Walls and pillars of stone, roof of teak | Three rows of pillars, as on the map |
| `mosque` | al-Madina from 91, Basra, Kufa, Fustat and others | Only that it stood; four towers at the corners in al-Madina | Walled court, hall of arches on columns, flat roof. No dome, no towers but those recorded. The hall is towards Makka (see below) |
| `temple` | Damascus and Alexandria before the mosque | A walled temple ground | Bare walls and gates |
| `umayyad` | Damascus from 96 | Court with porticoes, three long aisles crossed by a higher nave with the dome | Lead roofs, windows, doors. No towers, no mosaics |
| `esplanade`, `rock`, `rock-lead`, `aqsa` | Jerusalem | An octagon under a dome (72), covered with gilded brass (writers of 290 to 375); it fell in 407 and was of lead when next described (438); a mosque at the south (96) | Four doors, windows; the gilding from the first year, the lead from 407; the hall of al-Aqsa as three plain roofs, no dome, its arcade to the north, towards the Rock |
| `palace`, `dome-green` | Baghdad, Wasit | Brick, a green dome | The great arch of its front |
| `dome-plain` | Marw, the chamber in al-Madina | A dome | Its colour |
| `towered`, `spiral` | Samarra | Wall with round towers, the winding tower | Halls on plain piers |
| `aisles`, `minaret4` | Cordoba; the towers also in Seville, Fez and Marrakesh | Eleven aisles (Cordoba only), square towers | The other three have the common `mosque`, its hall to the south; no lantern on any tower |
| `minaret3` | Qayrawan | Three stages | No dome |
| `pharos` | Alexandria | Square, then eight-sided, then round | |
| `porch`, `porch-marble` | Makka, markets | Porticoes (26), with columns of marble (169) | Low piers before 169. The Kaaba and its court are as they were |

**Which way the mosques face.** `faceMakka` in `cityplans.ts` turns every mosque of the plans towards Makka by the shortest line over the globe, from the place's own coordinates, or from the middle of its province where they are not known. Its towers turn with it, and houses it would then stand on are left out. This is today's reckoning: how each mosque was really laid out is mostly not recorded, and many old ones differ from it. These keep the direction they had: Makka, al-Madina, Jerusalem, Damascus and Cordoba, as recorded, and Seville, Fez and Marrakesh, whose halls are to the south.

The citadel, tomb, stone bridges and wheels are still those of the paper map.

The files in `public/rijal/real` are made by `scripts/rijal/real`; sources, terms and how to make them again are in `public/rijal/real/CREDITS.md`.

## Report codes

Left out of the bundle:

| Code | Meaning |
|---|---|
| `missing-id`, `duplicate-id` | No id, or an id already used; the first record is kept |
| `no-provenance` | No known source for the record, or a title that two sources share |
| `dangling-link`, `dangling-opinion`, `dangling-chain` | Refers to a narrator who is not in the data. For a chain, also a member who is missing or not identified |
| `self-link` | Someone listed as their own teacher |
| `empty-text` | An opinion with no words |
| `ragged-row` | More or fewer cells than the header |
| `unreadable-value` | One value that could not be read, such as a broken list |

Kept, but worth a look:

| Code | Meaning |
|---|---|
| `one-sided-link` | Only the teacher's or only the student's record states it |
| `mutual-link` | Each is recorded as the other's teacher |
| `count-conflict` | Two different counts for one link; neither is shown |
| `licence-missing` | A source with no licence |
| `opinion-without-critic` | Shown as «لم يُذكر القائل» |
| `tabaqa-unmapped` | A class with no ordinal in the mapping |
| `homonyms` | Different narrators with one name |
| `unmapped-column` | A column the mapping does not mention; map it or use `ignore` |

## Changing the test data

Edit `tests/fixtures/rijal/source/`, keep every name and quotation plainly invented, then run:

```bash
npm run data:rijal -- --mapping tests/fixtures/rijal/source/mapping.json --out tests/fixtures/rijal/bundle.json
rm tests/fixtures/rijal/bundle.report.json
```

A unit test fails if the committed bundle is not exactly what the importer writes.
