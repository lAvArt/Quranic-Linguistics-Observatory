# The towns as real places

What the dive of the journey shows once the paper town has given way. Made by the scripts in `scripts/rijal/real`. Nothing here comes from the narrator data.

Everything from others is from Poly Haven, https://polyhaven.com, and is CC0 1.0 (https://polyhaven.com/license, https://creativecommons.org/publicdomain/zero/1.0/). No credit is asked for; it is given all the same. Each was taken at 1K or 2K, in December 2026.

| File here | From | What | Terms |
| --- | --- | --- | --- |
| `bark`, on all trees but the palm | https://polyhaven.com/a/jacaranda_tree | model | CC0 |
| the trunk and boughs of the olive before the eye (`hero` in `near.bin`) | https://polyhaven.com/a/island_tree_02 | model | CC0 |
| `leaf-scrub`, scrub | https://polyhaven.com/a/wild_rooibos_bush | model | CC0 |
| `rock1` | https://polyhaven.com/a/namaqualand_boulder_02 | model | CC0 |
| `rock2` | https://polyhaven.com/a/namaqualand_boulder_03 | model | CC0 |
| `rock3` | https://polyhaven.com/a/namaqualand_boulder_04 | model | CC0 |
| `rock4` | https://polyhaven.com/a/namaqualand_boulder_05 | model | CC0 |
| `stones` | https://polyhaven.com/a/namaqualand_rocks_01 | model | CC0 |
| `log` | https://polyhaven.com/a/dead_tree_trunk_02 | model | CC0 |
| `branch` | https://polyhaven.com/a/dry_branches_medium_01 | model | CC0 |
| `sand` | https://polyhaven.com/a/red_sand | texture | CC0 |
| `steps` | https://polyhaven.com/a/park_sand | texture | CC0 |
| `ripples` | https://polyhaven.com/a/aerial_beach_01 | texture | CC0 |
| `earth` | https://polyhaven.com/a/dirt_aerial_03 | texture | CC0 |
| `rock` | https://polyhaven.com/a/rock_face_03 | texture | CC0 |
| `gravel` | https://polyhaven.com/a/gravelly_sand | texture | CC0 |
| `plaster` | https://polyhaven.com/a/clay_plaster | texture | CC0 |
| `lime` | https://polyhaven.com/a/plaster_stone_wall_01 | texture | CC0 |
| `brick` | https://polyhaven.com/a/slumped_mortar_brick | texture | CC0 |
| `worn` | https://polyhaven.com/a/rough_plaster_broken | texture | CC0 |
| `stone` | https://polyhaven.com/a/large_sandstone_blocks_01 | texture | CC0 |
| `planks` | https://polyhaven.com/a/weathered_planks | texture | CC0 |
| `mat` | https://polyhaven.com/a/reed_roof_03 | texture | CC0 |
| `trunk` | https://polyhaven.com/a/palm_tree_bark | texture | CC0 |
| `sky` | https://polyhaven.com/a/wasteland_clouds_puresky | sky | CC0 |
| `leaf-palm`, date palm | Drawn and modelled for this page by `textures.mjs` and `plants.mjs`; no free collection has one | | Ours |
| `twigs` | Drawn leaf by leaf for this page by `twigs.mjs` | | Ours |
| the other trees and bushes in `growth.bin` and `near.bin` | Grown for this page by `grow.mjs` and `plants.mjs`, and clothed in `twigs` | | Ours |
| `walls.bin` | Modelled for this page by `kit.mjs`: houses, walls, towers, gates, yards, what stands on roofs | | Ours |
| `great-*.bin` | The great buildings, modelled for this page by `great.mjs` from what `cities.json` tells of them; no plan or model of others was used | | Ours |
| `sea.bin` | The bridge of boats and the causeway of Alexandria, modelled for this page by `sea.mjs` | | Ours |
| `means.json` | The mean colour of each picture | | Ours |

A name with `-n` holds the tilt of the surface in red and green, and its height in blue. The plants are what they look like from a few steps away, not portraits of species: olive, tamarisk, acacia, broom, saltbush and dry thorn are told apart by their habit and leaf.

## Making them again

Download the files into a new folder that git ignores (`.rijal-sources/real`, with `models`, `tex` and `hdri` in it), then:

```bash
node scripts/rijal/real/textures.mjs .rijal-sources/real public/rijal/real        # all pictures but the sky and the twigs, means.json
node scripts/rijal/real/twigs.mjs public/rijal/real                               # twigs.webp, twigs-n.webp
node --max-old-space-size=12000 scripts/rijal/real/plants.mjs .rijal-sources/real public/rijal/real   # growth.bin, near.bin
node scripts/rijal/real/sky.mjs <the .hdr> public/rijal/real                      # sky.webp
node scripts/rijal/real/kit.mjs public/rijal/real                                 # walls.bin
node scripts/rijal/real/sea.mjs public/rijal/real                                 # sea.bin
node --max-old-space-size=12000 scripts/rijal/real/great.mjs public/rijal/real    # great-*.bin; name pieces after the folder for only these
```
