# The ground of the journey

Made by `scripts/rijal/make-world.sh`. Nothing here comes from the narrator data, except the choice of the 65 towns that have a closer sheet: their names and positions are in `scripts/rijal/towns.json`.

| File | From | Terms |
| --- | --- | --- |
| `roads.json`, province tints in `ground*.webp` and `near/` | al-Ṯurayyā Gazetteer Project, https://github.com/althurayya/althurayya.github.io (`master/routes.json`, `master/places.geojson`) | CC BY 4.0. Lines simplified, colours ours |
| `height.png`, relief in `ground*.webp` and `near/` | Terrain Tiles, https://registry.opendata.aws/terrain-tiles (terrarium, zoom 7 and 9), lit in Blender | ETOPO1: U.S. National Oceanic and Atmospheric Administration. GMTED2010 and SRTM: courtesy of the U.S. Geological Survey |
| Coasts, lakes, rivers and woods | Natural Earth and Natural Earth II, https://www.naturalearthdata.com (1:10m) | Public domain. Changed as told below |
| `kit.gz.bin` | Modelled for this page by `scripts/rijal/town_kit.py`; the heights of the hills in it are from Terrain Tiles, as below | Ours |
| `real/` | The same land, coasts, rivers and woods from the same sources as above, without light or paint: colour, slopes and shores, by `scripts/rijal/real_world.py`. The colours of sand, rock, woods, snow and sea are ours, chosen by height, slope, dryness and land cover; they are not a photograph | As the sources above |
| `real/small-*` | The same sheets at half the size, for phones, and `ground-small.webp` and the rock of `public/rijal/real` made smaller, by `scripts/rijal/real_small.py`. | As the sources above |
| `hills/` | The hills about Mecca and Medina: Terrain Tiles, zoom 13, by `scripts/rijal/town_hills.py`. True places and shapes, two and three times their height, with a fine grain of rock of our own in the shading | As `height.png` |

The gazetteer lists towns, not borders: each piece of land takes the tint of the nearest listed town, and land far from any is left plain. The woods follow Natural Earth II's idealised land cover, which leaves out most human change; they are not a record of the 3rd century AH. The light exaggerates heights so that ranges can be read. A few lone points in the zoom 9 heights, hundreds of metres off their neighbours, are replaced by the middle value around them, and each closer sheet is brought to the broad tone of `ground.webp`.

## Water that was changed

The map is of the centuries of the narrators, so water that people made in the last centuries is left out, and lakes that dried up in the 20th century are drawn as they were. Dates were checked on Wikipedia, December 2026.

| Left out | Why |
| --- | --- |
| Every reservoir marked as one in Natural Earth (Tharthar, Habbaniyya, Assad, Nasser, Mingachevir and others) | Behind modern dams, or filled by modern works |
| Suez Canal, Great Bitter Lake | Canal opened in 1869; the lake was a dry salt basin before it |
| Ismailia Canal | Dug 1861 to 1863. An older canal from the Nile to the Red Sea took a similar way and was closed in 767 CE; its line is not in our source, so it is not drawn |
| Unnamed canal from the Nile to Alexandria | Today's line. Alexandria had canals before, but not known to be on this course |
| Lake Razazza | Made in the 1970s to take Euphrates floods |
| Lake Aydar | Filled from the Shardara dam since 1969 |
| Lake Sarygamysh | Today's lake is drainage water let in since the 1960s. It also held water in some earlier centuries, up to the 17th, with a shore we do not know |
| Valdecañas (Tagus), Koka (Awash), Taabo (Bandama), Mangla (Jhelum), Pong (Beas), Rana Pratap Sagar (Chambal) | Reservoirs of the 20th century that Natural Earth lists as lakes or without a name |
| Ferenc canal (Danube) | Dug from 1794 |

Restored from Natural Earth's historic lakes: the Aral Sea before it began to shrink in the 1950s (its islands are not in the source), and Lake Chad at its wider extent. Lake shores of the 3rd century AH are not known; these are the nearest thing to them.

One row of the zoom 7 heights east of Aqaba lay 150 m too low, and is mended.

## Known limits

- Rivers follow today's beds. The Tigris, the Euphrates, the lower Amu Darya and others have moved since; the Euphrates' Hindiyya branch carries more water today than it did.
- The head of the Gulf and the river deltas have today's coast.
- Some smaller lakes and marshes that were drained in the 20th century are missing, because our source does not have them: the Lake of Antioch (Amik), Lake Hula, the full marshes of southern Iraq. The Hamun lakes of Sistan, which come and go, are missing too.
