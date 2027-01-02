#!/usr/bin/env bash
# Makes what is missing in public/rijal/world: heights, light (Blender 5), colour, and the pieces of the towns.
# Delete a file there to have it made again. The towns with a closer sheet are listed in towns.json.
# usage: scripts/rijal/make-world.sh <sources> <work folder> <blender> <python with numpy, scipy, pillow>
set -euo pipefail
src=$(realpath "$1") work=$(realpath -m "$2") blender=$(realpath "$3") python=$4
here=$(cd "$(dirname "$0")" && pwd); root=$(realpath "$here/../.."); out=$root/public/rijal/world
mkdir -p "$work" "$out/near"
missing=$("$python" -I "$here/relief_prep.py" "$src" "$work" "$out" --missing)
mapfile -t names < <(printf '%s' "$missing" | tr -d '\r' | sed '$a\')
# A few at a time: each town takes about 100 MB on the way. The base comes first, the towns are matched to it.
make() {
  "$python" -I "$here/relief_prep.py" "$src" "$work" "$out" "$@"
  for n in "$@"; do rm -f "$work/$n-light"*.png; done
  "$blender" -b --factory-startup --python-exit-code 1 -P "$here/relief_light.py" -- "$work" "$@"
  "$python" -I "$here/relief_colour.py" "$src" "$work" "$out" "$@"
  for n in "$@"; do rm -f "$work/$n.npz" "$work/$n-light"*.png; done
}
if [[ ${names[0]:-} == base ]]; then make base; names=("${names[@]:1}"); fi
for ((i = 0; i < ${#names[@]}; i += 8)); do make "${names[@]:i:8}"; done
# The same land without light or paint in it, for strong devices. The towns take the depth of the sea from the base.
missing=$("$python" -I "$here/relief_prep.py" "$src" "$work" "$out" --missing-real)
mapfile -t names < <(printf '%s' "$missing" | tr -d '\r' | sed '$a\')
real() {
  "$python" -I "$here/relief_prep.py" "$src" "$work" "$out" "$@"
  "$python" -I "$here/real_world.py" "$src" "$work" "$out" "$@"
  for n in "$@"; do rm -f "$work/$n.npz"; done
}
if [[ -n ${names[0]:-} ]]; then
  if [[ ${names[0]} == base || ! -f $work/deep.npy ]]; then real base; fi
  if [[ ${names[0]} == base ]]; then names=("${names[@]:1}"); fi
  for ((i = 0; i < ${#names[@]}; i += 8)); do real "${names[@]:i:8}"; done
fi
# And once more at half the size, for small screens.
if [[ ! -f $out/real/small-land.webp || $out/real/base-land.webp -nt $out/real/small-land.webp ]]; then "$python" -I "$here/real_small.py" "$(dirname "$out")"; fi
# Where the water lies about each city, read from the finished map.
"$python" -I "$here/town_shores.py"
# Named .bin at the end so that proxy.ts lets it through.
if [[ ! -f $out/kit.gz.bin ]]; then
  # Real hills for the towns that lie among them, then the pieces.
  "$python" -I "$here/town_hills.py" heights "$src" "$work"
  "$blender" -b --factory-startup --python-exit-code 1 -P "$here/town_hills.py" -- light "$work"
  "$python" -I "$here/town_hills.py" colour "$src" "$work" "$out"
  "$blender" -b --factory-startup --python-exit-code 1 -P "$here/town_kit.py" -- "$work/kit.bin" "$work/hills.bin"
  gzip -9 -n -c "$work/kit.bin" > "$out/kit.gz.bin"
fi
