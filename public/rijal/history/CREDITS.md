# The world around a life

Made by `scripts/rijal/build-history.py`. Nothing here comes from the narrator data.

## realms.json: who held which lands

From **Cliopatria**, Seshat Global History Databank, https://github.com/Seshat-Global-History-Databank/cliopatria (v0.2.2, commit `04b4e06b`; described in https://doi.org/10.1038/s41597-025-04516-9; archive https://doi.org/10.5281/zenodo.13363121). Licence: Creative Commons Attribution 4.0 International, https://creativecommons.org/licenses/by/4.0/, as stated in the `LICENSE.md` of that repository.

The shapes are approximate, and so are their years. The source calls them one version of the territory held by past polities. Frontiers of that time were seldom lines, and a ruler named here often governed through others. Say so wherever they are shown.

Changes made:

- Only the powers that matter to this map between 1 and 950 AH; names in Arabic and English are ours.
- Years turned into AH. The source moves in steps of several years; where a beginning or an end is well known (such as 41, 132, 297, 567, 656 and 922), that year is used instead.
- Clipped to the map, put in its pixels, simplified by up to 4.5 pixels (about 9 km at the equator), pieces under 200 square pixels left out, and neighbouring shapes in time joined where they hardly differ.
- The Caliphate is drawn whole until 40 AH; the source divides it during the conflict of 35 to 40.
- Egypt, Syria and the Hijaz between 335 and 358 are named after the Ikhshidids, who ruled them; the source goes on calling them Abbasid.
- Between 648 and 658 Egypt is given to the Mamluks and Syria to the Ayyubids; the source has shapes for this, under the other name.
- Egypt returns to the Abbasids in 293, after the Tulunids; the source is some years later.
- Left out as plainly wrong for their years: Yemen as Sasanian from 8 AH, Sivas as Ottoman before 797, Austria as part of Spain.

Known gaps: the source has no shape for the Tahirids (inside the Abbasid lands here), the early Ikhshidids or most of inner Arabia. The Arabian side of the Gulf stays Sasanian until about 12 AH.

`rings` holds x, y and then the steps from point to point; `unfold` in `lib/rijal/history.ts` undoes it.

## events.json: what happened

Chosen and worded for this page, in our own words. Each event names the source its year was checked in, with a link; `build-history.events.json` also has the CE year and, for most, a second page. Where sources differ, `disputed` says so. Places are approximate. The years come from:

- *The Encyclopaedia of Islam*, first edition, Leiden 1913 to 1936, volumes I to IV, scanned text at the Internet Archive
- *Encyclopædia Britannica*, eleventh edition, 1911, at Wikisource
- S. Lane-Poole, *The Mohammadan Dynasties*, 1894, and G. Le Strange, *The Lands of the Eastern Caliphate*, 1905, at the Internet Archive
- For five events, one scholarly or reference page each, named in the event
- Wikipedia, only as a second page; no text is copied

These books are a century old. Where newer work prefers another year, `disputed` should say so.

### For a reviewer: held back

An event in `build-history.events.json` with a `"hold"` line is left out of `events.json`; the line says why. **Nothing is held at present.** Twelve events once rested on Wikipedia alone. Each now cites a passage in one of the books above, and six of them changed:

| Event | Now rests on | Changed |
| --- | --- | --- |
| `umayyad-mosque` | EI IV | Now the start of the work, 87, not its completion in 96, for which only Wikipedia was found |
| `umar2` | EB 1911, "Mahommedan Religion" | |
| `crete` | EI I | 210, was 212 |
| `zanj` | EI II for 255, EI III and IV for the end in 270 | |
| `yemen-hadi` | EI IV | 288, was 284; other sources 280 or 284 |
| `shahnama` | EI II | |
| `marrakesh` | EI I | 454, was 462, which many now prefer: worth a look |
| `palermo-lost` | EI IV | The CE year is 1071 in this source, early 1072 in others |
| `nishapur-1221` | EI III | Note shortened to what the source says |
| `mansura` | EI III | |
| `battuta` | EB 1911, "Ibn Batuta" | |
| `damascus-1401` | EI IV | |

Six more got a clearer source than before: `abu-muslim`, `mihna`, `constantinople-717` (now 98, was 98 to 100), `basra` (now 17, was 15), `rustamids` (now the founding of Tahert, 144, was 160) and `safavids`.
