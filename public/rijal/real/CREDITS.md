# The towns as real places

What the dive of the journey shows once the paper town has given way. Made by the scripts in `scripts/rijal/real`. Nothing here comes from the narrator data.

Everything from others is from Poly Haven, https://polyhaven.com, and is CC0 1.0 (https://polyhaven.com/license, https://creativecommons.org/publicdomain/zero/1.0/). No credit is asked for; it is given all the same. Each was taken at 1K or 2K, in December 2026.

| File here | From | What | Terms |
| --- | --- | --- | --- |
| `bark`, the wood and shape of the acacia in the `.bin` files | https://polyhaven.com/a/jacaranda_tree | model | CC0 |
| `leaf-olive`, `clump-olive`, olive, round bushes | https://polyhaven.com/a/island_tree_02 | model | CC0 |
| `clump-tamarisk`, tamarisk, round bushes, the leaves of the acacia | https://polyhaven.com/a/tree_small_02 | model | CC0 |
| `leaf-thicket`, thickets | https://polyhaven.com/a/searsia_burchellii | model | CC0 |
| `leaf-bush`, bushes | https://polyhaven.com/a/searsia_lucida | model | CC0 |
| `leaf-saltbush`, saltbush | https://polyhaven.com/a/othonna_cerarioides | model | CC0 |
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
| `walls.bin` | Modelled for this page by `kit.mjs`: houses, walls, towers, gates, mosques, yards, what stands on roofs | | Ours |
| `means.json` | The mean colour of each picture | | Ours |

A name with `-n` holds the tilt of the surface in red and green, and its height in blue. A `clump-` holds four sprays, each a branch end of the tree with all its leaves, drawn from the model by `clumps.mjs`; the trees and round bushes are built of them. The plants are what they look like from a few steps away, not the species: the free collections have no acacia, olive, tamarisk or saltbush of the region, so trees and shrubs of the same habit stand for them.

## Making them again

Download the files into a new folder that git ignores (`.rijal-sources/real`, with `models`, `tex` and `hdri` in it), then:

```bash
node scripts/rijal/real/textures.mjs .rijal-sources/real public/rijal/real        # all pictures but the sky and the sprays, means.json
node --max-old-space-size=12000 scripts/rijal/real/plants.mjs .rijal-sources/real public/rijal/real   # growth.bin, near.bin, clump-*
node scripts/rijal/real/sky.mjs <the .hdr> public/rijal/real                      # sky.webp
node scripts/rijal/real/kit.mjs public/rijal/real                                 # walls.bin
```
